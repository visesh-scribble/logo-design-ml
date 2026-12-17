// Draws real pictures with the Chrome on this computer. Needs the built website (npm run build in frontend/) and internet for the fonts.
// Run from the renderer folder:  npm test
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { start } from "../server.mjs";
import { TEMPLATES } from "../design.mjs";
import { jpegSize } from "../chrome.mjs";

const secret = "test-secret-1234567890";
const brand = { name: "Raju's <b>Hotel</b>", tagline: "Fresh & Tasty", primaryColor: "#dc2626", bgColor: "#fbf8f1", accentColor: "#1c1917", icon: "chefhat" };
const logo = { style: 4, variant: 0 };
const menu = { template: "luxe", currency: "₹", categories: [{ name: "Drinks", items: [{ name: "Tea", price: "15", dietary: ["Veg"] }] }] };
let svc;
before(async () => { svc = await start({ secret, port: 0 }); });
after(() => svc.stop());
const ask = (body, key = secret) => fetch(`http://127.0.0.1:${svc.port}/render`, { method: "POST", headers: { Authorization: "Bearer " + key }, body: typeof body === "string" ? body : JSON.stringify(body) });
const file = async (body) => { const r = await ask(body); assert.equal(r.status, 200, r.status === 200 ? "" : await r.text()); return Buffer.from(await r.arrayBuffer()); };
const pngSize = (b) => { assert.equal(b.toString("latin1", 1, 4), "PNG"); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

test("a service without a good password does not start", async () => {
  await assert.rejects(start({ secret: "", port: 0 }), /RENDER_SECRET/);
});
test("wrong password and bad designs are refused", async () => {
  assert.equal((await ask({}, "nope")).status, 401);
  assert.equal((await ask("{oops")).status, 400);
  assert.equal((await ask("x".repeat(600 * 1024))).status, 400);
});
test("logo as PNG in the size asked for", async () => {
  assert.deepEqual(pngSize(await file({ type: "logo", format: "png", size: 512, brand, logo })), [512, 512]);
});
test("logo as JPG and PDF", async () => {
  assert.deepEqual(jpegSize(await file({ type: "logo", format: "jpg", brand, logo })), [1024, 1024]);
  const pdf = (await file({ type: "logo", format: "pdf", brand, logo })).toString("latin1");
  assert.ok(pdf.startsWith("%PDF-1.4") && pdf.endsWith("%%EOF"));
});
test("all 7 menu designs are drawn, twice as sharp as the screen", async () => {
  for (const template of TEMPLATES) {
    const [w, h] = pngSize(await file({ type: "menucard", format: "png", brand, logo, menu: { ...menu, template } }));
    assert.equal(w, 1792, template);
    assert.ok(h > 300, template);
  }
});
test("a page of 4 logo choices, and a menu preview at half size", async () => {
  const options = [0, 1, 4, 6].map(style => ({ style, variant: 0 }));
  assert.deepEqual(pngSize(await file({ type: "logosheet", format: "png", brand, logo, options })), [824, 824]);
  assert.equal(pngSize(await file({ type: "menucard", preview: true, format: "png", brand, logo, menu }))[0], 896);
});
test("a very long name is made smaller, not cut off", async () => {
  // The name may not reach the left and right edge: with and without it, the outer 5% of the picture is the same
  const browserCheck = (name) => file({ type: "logo", format: "png", size: 256, brand: { ...brand, name }, logo: { style: 3, variant: 0 } });
  const { inflateSync } = await import("node:zlib");
  const edge = (png) => {
    let data = [], at = 8;
    while (at < png.length) { const n = png.readUInt32BE(at); if (png.toString("latin1", at + 4, at + 8) === "IDAT") data.push(png.subarray(at + 8, at + 8 + n)); at += n + 12; }
    const raw = inflateSync(Buffer.concat(data)), bpp = png[25] === 6 ? 4 : 3, stride = 256 * bpp;
    const rows = []; let prev = Buffer.alloc(stride);
    for (let y = 0; y < 256; y++) {
      const f = raw[y * (stride + 1)], row = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
      for (let x = 0; x < stride; x++) {
        const l = x >= bpp ? row[x - bpp] : 0, u = prev[x], ul = x >= bpp ? prev[x - bpp] : 0, p = l + u - ul;
        const pa = Math.abs(p - l), pb = Math.abs(p - u), pc = Math.abs(p - ul);
        row[x] += [0, l, u, (l + u) >> 1, pa <= pb && pa <= pc ? l : pb <= pc ? u : ul][f];
      }
      rows.push(Buffer.concat([row.subarray(0, 13 * bpp), row.subarray(stride - 13 * bpp)])); prev = row;
    }
    return Buffer.concat(rows);
  };
  assert.ok(edge(await browserCheck("Sree Krishna Vilas Vegetarian Restaurant")).equals(edge(await browserCheck("Tea"))));
});
test("the biggest menu still fits in one picture", async () => {
  const items = Array.from({ length: 200 }, (_, i) => ({ name: "Dish " + i, price: "100", description: "A tasty dish ".repeat(8) }));
  const [w, h] = pngSize(await file({ type: "menucard", format: "png", brand, logo, menu: { ...menu, columns: 1, categories: [{ name: "All", items }] } }));
  assert.ok(Math.max(w, h) <= 12001, `${w}x${h}`);
});
test("several requests at once each get their own drawing", async () => {
  const sizes = [200, 300, 400];
  const got = await Promise.all(sizes.map(size => file({ type: "logo", format: "png", size, brand, logo })));
  assert.deepEqual(got.map(b => pngSize(b)[0]), sizes);
});
