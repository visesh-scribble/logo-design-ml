// Run from the renderer folder:  node --test tests/design.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { checkDesign, urlAllowed } from "../design.mjs";

const brand = { name: "Raju's Hotel", tagline: "Fresh & Tasty", estYear: "", primaryColor: "#dc2626", bgColor: "#fbf8f1", accentColor: "#1c1917", icon: "chefhat" };
const logo = { style: 4, variant: 0, seed: 0 };
const menu = { template: "luxe", currency: "₹", categories: [{ name: "Drinks", items: [{ name: "Tea", price: "15", description: "", dietary: ["Veg"] }] }] };
const card = (patch) => ({ type: "menucard", format: "png", brand, logo, menu: { ...menu, ...patch } });

test("good designs pass", () => {
  assert.equal(checkDesign({ type: "logo", format: "png", brand, logo }).size, 1024);
  assert.equal(checkDesign(card({})).menu.categories[0].items[0].name, "Tea");
});

test("colours must be plain hex, so nothing can be hidden in the drawing", () => {
  for (const bad of ['red"/><script>', "#12", "url(http://x)", 5, undefined])
    assert.throws(() => checkDesign({ type: "logo", format: "png", logo, brand: { ...brand, primaryColor: bad } }), /primaryColor/);
});

test("unknown choices are refused", () => {
  assert.throws(() => checkDesign({ type: "poster", format: "png", brand, logo }), /type/);
  assert.throws(() => checkDesign({ type: "logo", format: "exe", brand, logo }), /format/);
  assert.throws(() => checkDesign(card({ template: "constructor" })), /template/);
  assert.throws(() => checkDesign({ type: "logo", format: "png", brand, logo: { style: 7, variant: 0 } }), /style/);
  assert.throws(() => checkDesign({ type: "logo", format: "png", logo, brand: { ...brand, icon: "constructor" } }), /icon/);
});

test("empty or huge menus are refused", () => {
  assert.throws(() => checkDesign(card({ categories: [] })), /dish/);
  const items = Array.from({ length: 201 }, (_, i) => ({ name: "Dish " + i, price: "1" }));
  assert.throws(() => checkDesign(card({ categories: [{ name: "All", items }] })), /200/);
  assert.throws(() => checkDesign(card({ categories: [{ name: "All", items: [{ name: "x".repeat(500) }] }] })), /too long/);
});

test("a page of logo choices needs 2 to 6 good ones", () => {
  const sheet = (options) => checkDesign({ type: "logosheet", format: "png", brand, logo, options });
  assert.equal(sheet([logo, { style: 1, variant: 2 }]).options[1].style, 1);
  for (const bad of [undefined, [], [logo], Array(7).fill(logo), [logo, { style: 99, variant: 0 }], [logo, null]]) assert.throws(() => sheet(bad));
});

test("veg marks are shown unless switched off", () => {
  assert.equal(checkDesign(card({})).menu.vegBadges, true);
  assert.equal(checkDesign(card({ vegBadges: false })).menu.vegBadges, false);
});

test("fields nobody asked for are dropped", () => {
  const d = checkDesign({ ...card({ onload: "x" }), secret: 1 });
  assert.equal(d.secret, undefined);
  assert.equal(d.menu.onload, undefined);
});

test("the hidden browser opens only its own page, the fonts and the stock photos", () => {
  const own = "http://127.0.0.1:5000";
  for (const ok of [own + "/render.html", "https://fonts.googleapis.com/css2?x", "https://fonts.gstatic.com/a.woff2", "https://images.unsplash.com/p", "data:image/png;base64,AA"])
    assert.equal(urlAllowed(ok, own), true, ok);
  for (const bad of ["http://127.0.0.1:5001/", "http://169.254.169.254/latest", "file:///c:/x", "https://fonts.gstatic.com.evil.com/", "http://fonts.gstatic.com/", "https://images.unsplash.com@evil.com/", "nonsense"])
    assert.equal(urlAllowed(bad, own), false, bad);
});
