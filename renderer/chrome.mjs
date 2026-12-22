// The hidden browser. One Chrome with one tab, controlled over its DevTools connection; started when first needed,
// thrown away after an error so the next drawing begins clean.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { urlAllowed } from "./design.mjs";
import { jpegToPdfParts } from "../frontend/src/shared/pdf.js";

const PLACES = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/chromium", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
];
const DRAW_MS = 25_000, START_MS = 20_000;
const MAX_SIDE = 12_000;                  // longest side of a picture in pixels; very long menus are drawn a little smaller
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const within = (promise, ms, what) => {
  let t;
  return Promise.race([promise, new Promise((_, no) => { t = setTimeout(() => no(new Error(what + " took too long")), ms); })]).finally(() => clearTimeout(t));
};
async function until(check, ms, what) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await check();
    if (v) return v;
    if (Date.now() > end) throw new Error(what + " took too long");
    await sleep(100);
  }
}

export class Browser {
  async start(origin) {
    const exe = PLACES.find(p => p && existsSync(p));
    if (!exe) throw new Error("Chrome was not found. Set CHROME_PATH to its location.");
    this.profile = mkdtempSync(join(tmpdir(), "dmenu-renderer-"));
    const args = ["--headless=new", "--remote-debugging-port=0", "--user-data-dir=" + this.profile, "--no-first-run", "--no-default-browser-check",
      "--disable-extensions", "--disable-background-networking", "--hide-scrollbars", "--window-size=1280,1100"];
    // Some containers can't run Chrome's sandbox, and their shared memory is too small for Chrome
    if (process.env.CHROME_NO_SANDBOX === "1") args.push("--no-sandbox", "--disable-dev-shm-usage");
    this.proc = spawn(exe, [...args, "about:blank"], { stdio: "ignore" });
    this.dead = false;
    this.proc.on("error", () => { this.dead = true; });
    this.proc.on("exit", () => { this.dead = true; this.cleanup(); });

    const portFile = join(this.profile, "DevToolsActivePort");
    const port = await until(() => {
      if (this.dead) throw new Error("Chrome could not start");
      try { return readFileSync(portFile, "utf8").split("\n")[1] && readFileSync(portFile, "utf8").split("\n")[0]; } catch { return ""; }
    }, START_MS, "Starting Chrome");
    const tab = await until(async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === "page"), START_MS, "Opening a tab");

    this.ws = new WebSocket(tab.webSocketDebuggerUrl);
    this.waiting = new Map(); this.lastId = 0;
    await within(new Promise((yes, no) => { this.ws.onopen = yes; this.ws.onerror = () => no(new Error("No connection to Chrome")); }), START_MS, "Connecting");
    this.ws.onclose = () => { this.dead = true; for (const { no } of this.waiting.values()) no(new Error("Chrome closed")); this.waiting.clear(); };
    this.ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.method === "Fetch.requestPaused") {
        const { requestId, request } = m.params;
        const ok = urlAllowed(request.url, origin);
        if (!ok) console.warn("blocked:", request.url.slice(0, 120));
        this.send(ok ? "Fetch.continueRequest" : "Fetch.failRequest", ok ? { requestId } : { requestId, errorReason: "AccessDenied" }).catch(() => {});
      }
      const w = this.waiting.get(m.id);
      if (!w) return;
      this.waiting.delete(m.id);
      if (m.error) w.no(new Error(m.error.message)); else w.yes(m.result);
    };
    await this.send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
    await this.send("Page.navigate", { url: origin + "/render.html" });
    await until(() => this.run("document.readyState === 'complete' && typeof window.drawDesign === 'function'"), START_MS, "Loading the drawing page");
  }

  send(method, params = {}) {
    return new Promise((yes, no) => {
      const id = ++this.lastId;
      this.waiting.set(id, { yes, no });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async run(expression) {
    const r = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  }

  async draw(design) {
    // JSON is safe inside the call: "<" is escaped and the two line separators JavaScript dislikes are too
    const json = JSON.stringify(design).replace(/[<\u2028\u2029]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
    const box = await this.run(`window.drawDesign(${json})`);
    if (!box.width || !box.height) throw new Error("The drawing came out empty");
    if (!box.fontsOk) console.warn("Some fonts did not load: this drawing uses stand-in fonts");
    const png = design.format === "png";
    const scale = Math.min(design.type === "menucard" && !design.preview ? 2 : 1, MAX_SIDE / Math.max(box.width, box.height));
    await this.send("Emulation.setDefaultBackgroundColorOverride", { color: png ? { r: 0, g: 0, b: 0, a: 0 } : { r: 255, g: 255, b: 255, a: 1 } });
    const shot = await this.send("Page.captureScreenshot", {
      format: png ? "png" : "jpeg", ...(png ? {} : { quality: 92 }), captureBeyondViewport: true,
      clip: { x: box.x, y: box.y, width: box.width, height: box.height, scale }
    });
    const file = Buffer.from(shot.data, "base64");
    if (design.format !== "pdf") return file;
    const [w, h] = jpegSize(file);
    return Buffer.concat(jpegToPdfParts(file, w, h));
  }

  cleanup() { setTimeout(() => { try { rmSync(this.profile, { recursive: true, force: true, maxRetries: 3 }); } catch { /* temp folder */ } }, 500).unref(); }
  stop() { this.dead = true; try { this.ws?.close(); } catch { /* closed */ } this.proc?.kill(); }
}

// Width and height from a JPEG's frame header
export function jpegSize(b) {
  for (let i = 2; i + 9 < b.length;) {
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + b.readUInt16BE(i + 2);
  }
  throw new Error("Not a JPEG");
}

// One drawing at a time, in the order they came. More than MAX_WAITING at once = "busy".
const MAX_WAITING = 20;
export class Busy extends Error {}
export class Painter {
  constructor(origin) { this.origin = origin; this.line = Promise.resolve(); this.count = 0; this.browser = null; }
  draw(design) {
    if (this.count >= MAX_WAITING) return Promise.reject(new Busy("Too many drawings at once"));
    this.count++;
    const job = this.line.then(() => this.one(design)).finally(() => { this.count--; });
    this.line = job.catch(() => {});
    return job;
  }
  async one(design) {
    try {
      if (!this.browser || this.browser.dead) { this.browser = new Browser(); await this.browser.start(this.origin); }
      return await within(this.browser.draw(design), DRAW_MS, "Drawing");
    } catch (e) { this.stop(); throw e; }
  }
  stop() { this.browser?.stop(); this.browser = null; }
}
