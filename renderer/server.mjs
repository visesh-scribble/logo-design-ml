// D Menu drawing service: POST /render with a design -> a PNG, JPG or PDF. Called only by restaurant-studio/server.py.
//   node server.mjs        (build the website first: npm run build in frontend/)
// RENDER_SECRET  password shared with the main server (required)
// PORT, HOST     where it listens (8090, 127.0.0.1 = this computer only)
// CHROME_PATH    Chrome's location, when it isn't in the usual place
import { createHash, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BadDesign, FORMATS, checkDesign } from "./design.mjs";
import { Busy, Painter } from "./chrome.mjs";

const PUBLIC = fileURLToPath(new URL("../restaurant-studio/public/", import.meta.url));
const MAX_BODY = 512 * 1024;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const listen = (srv, port, host) => new Promise((yes, no) => { srv.once("error", no); srv.listen(port, host, () => yes(srv.address().port)); });
const digest = (s) => createHash("sha256").update(String(s)).digest();

// The built website's files, for the hidden browser only (a free port on this computer)
function pageServer() {
  return createServer(async (req, res) => {
    try {
      const file = normalize(join(PUBLIC, decodeURIComponent(new URL(req.url, "http://x").pathname)));
      if (!file.startsWith(PUBLIC.endsWith(sep) ? PUBLIC : PUBLIC + sep)) throw new Error("outside");
      const data = await readFile(file);
      res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream" }).end(data);
    } catch { res.writeHead(404).end(); }
  });
}

async function readBody(req) {
  const parts = []; let size = 0;
  for await (const p of req) { size += p.length; if (size > MAX_BODY) throw new BadDesign("this design is too big"); parts.push(p); }
  try { return JSON.parse(Buffer.concat(parts).toString("utf8")); } catch { throw new BadDesign("the design is not valid JSON"); }
}

export async function start({ secret, port = 8090, host = "127.0.0.1" }) {
  if (!secret || secret.length < 16) throw new Error("Set RENDER_SECRET to a password of at least 16 characters.");
  await readFile(join(PUBLIC, "render.html")).catch(() => { throw new Error("render.html is missing. Run `npm run build` in frontend/ first."); });
  const pages = pageServer();
  const painter = new Painter("http://127.0.0.1:" + await listen(pages, 0, "127.0.0.1"));
  const want = digest("Bearer " + secret);

  const api = createServer(async (req, res) => {
    const json = (status, data) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(data));
    if (req.method === "GET" && req.url === "/health") return json(200, { ok: true });
    if (req.method !== "POST" || req.url !== "/render") return json(404, { error: "Not found" });
    if (!timingSafeEqual(digest(req.headers.authorization || ""), want)) return json(401, { error: "Wrong password" });
    try {
      const design = checkDesign(await readBody(req));
      const file = await painter.draw(design);
      res.writeHead(200, { "Content-Type": FORMATS[design.format], "Content-Length": file.length }).end(file);
    } catch (e) {
      if (e instanceof BadDesign) return json(400, { error: e.message });
      if (e instanceof Busy) return json(503, { error: "Busy. Please try again in a minute." });
      console.error("drawing failed:", e.message);            // details stay in the log
      json(500, { error: "Could not draw this design." });
    }
  });
  const at = await listen(api, port, host).catch(e => { pages.close(); throw e; });
  return { port: at, stop: () => { painter.stop(); api.close(); pages.close(); api.closeAllConnections(); pages.closeAllConnections(); } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const s = await start({ secret: process.env.RENDER_SECRET, port: Number(process.env.PORT) || 8090, host: process.env.HOST || "127.0.0.1" });
    console.log("Drawing service is running on port " + s.port);
    const bye = () => { s.stop(); process.exit(0); };
    process.on("SIGINT", bye); process.on("SIGTERM", bye);
  } catch (e) { console.error(e.message); process.exit(1); }
}
