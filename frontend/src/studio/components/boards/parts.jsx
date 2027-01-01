// Pieces shared by the menu designs in this folder.
// Downloads are made with html2canvas, which does not know object-fit, color-mix() or inherited SVG colours:
// photos are therefore background pictures, tints are worked out here, and symbols get their colour written in.
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useStudio } from "../../store.js";
import { selectedLogoInfo } from "../../../shared/brand.js";
import { dietMark } from "../../../shared/diet.js";
import { ICONS } from "../../../shared/logos.js";
import { locationUrl, qrDataUrl } from "../../../shared/files.js";
import "./boards.css";

// ---------- board data: the live store, or a fixed state when previewing ----------
// Previews are read-only and never carry the export id.
export const BoardContext = createContext(null);
export function useBoard(sel = (s) => s) {
  const override = useContext(BoardContext);
  const live = useStudio(sel);                  // always called, to keep hook order stable
  return override ? sel(override) : live;
}
export const usePreview = () => useContext(BoardContext) !== null;

export function useQr(text, opts) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let alive = true;
    qrDataUrl(text, opts).then(u => { if (alive) setUrl(u); });
    return () => { alive = false; };
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  return url;
}

// contentEditable text that React does not fight with: the DOM text is only replaced when the value changes.
export function Editable({ as: Tag = "span", className, value, onCommit }) {
  const ref = useRef(null);
  const preview = usePreview();
  useLayoutEffect(() => { if (ref.current && ref.current.textContent !== String(value ?? "")) ref.current.textContent = value ?? ""; }, [value]);
  return (
    <Tag ref={ref} className={className} contentEditable={!preview} suppressContentEditableWarning
      onBlur={onCommit && !preview ? e => { const t = e.currentTarget.textContent.trim(); if (t !== String(value ?? "").trim()) onCommit(t); } : undefined} />
  );
}

// FSSAI Veg/Non-Veg badges, only on dishes that are tagged
export function VegBadge({ dietary }) {
  const show = useBoard(s => s.menu.showVegBadges);
  const mark = dietMark(dietary);
  if (!show || !mark) return null;
  const isNonVeg = mark === "nonveg";
  const colour = isNonVeg ? "#dc2626" : "#16a34a";
  // a small drawing, because downloads leave out marks made with CSS ::after
  return (
    <span className="veg-mark"><svg width="14" height="14" viewBox="0 0 14 14" role="img" aria-label={isNonVeg ? "Non-vegetarian" : "Vegetarian"}>
      <rect x=".75" y=".75" width="12.5" height="12.5" rx="2.5" fill="#ffffff" stroke={colour} strokeWidth="1.5" />
      {isNonVeg ? <path d="M7 3.8 10.4 9.8H3.6Z" fill={colour} /> : <circle cx="7" cy="7" r="3" fill={colour} />}
    </svg></span>
  );
}

// ---------- colours ----------
const rgb = (hex) => {
  let h = String(hex || "").replace("#", "");
  if (h.length === 3) h = h.split("").map(c => c + c).join("");
  return /^[\da-f]{6}$/i.test(h) ? [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) : null;
};
// a mixed with b: amount 0 = all a, 1 = all b
export const mix = (a, b, amount) => {
  const [x, y] = [rgb(a), rgb(b)];
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * amount).toString(16).padStart(2, "0")).join("");
};
const luminance = (hex) => {
  const [r, g, b] = rgb(hex).map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
// The same colour, made darker or lighter just until it can be read on this paper
export function readable(colour, paper, min = 4.5) {
  const towards = luminance(paper) > 0.18 ? "#000000" : "#ffffff";
  for (let k = 0; k < 1; k += 0.05) { const c = mix(colour, towards, k); if (contrast(c, paper) >= min) return c; }
  return towards;
}

// The design's own palette, with its accent swapped for the logo's colour or the owner's own pick.
// accent = as picked (solid areas), onAccent = text on it, accentText = safe to write with on the paper
function paint(look, menu, brand) {
  const picked = menu.colorMode === "logo" ? brand.primaryColor : menu.colorMode === "custom" ? menu.customColor : null;
  const accent = rgb(picked) ? picked : look.accent;
  return {
    ...look, accent,
    onAccent: contrast("#ffffff", accent) >= 4.5 || contrast("#ffffff", accent) > contrast(look.dark, accent) ? "#ffffff" : look.dark,
    accentText: readable(accent, look.paper),
    wash: mix(look.paper, accent, 0.1),
    line: mix(look.paper, accent, 0.35)
  };
}

// ---------- photos that could not be loaded ----------
// Shared by every board on the page. A photo in this list is treated as missing, so a section where nothing loads
// becomes a plain list instead of empty boxes. It is tried again a few times, and when the internet comes back.
let failed = new Set();
const watchers = new Set();
const RETRY_AFTER = [3000, 10000, 30000, 60000];
function setFailed(url, bad) {
  if (failed.has(url) === bad) return;
  failed = new Set(failed);
  if (bad) failed.add(url); else failed.delete(url);
  watchers.forEach(f => f());
}
function tryAgain(url, turn = 0) {
  if (turn < RETRY_AFTER.length) setTimeout(() => failed.has(url) && probe(url, () => tryAgain(url, turn + 1)), RETRY_AFTER[turn]);
}
function probe(url, onFail) {
  const img = new Image();
  img.onload = () => setFailed(url, false);
  img.onerror = onFail;
  img.src = url;
}
function photoFailed(url) {
  if (failed.has(url)) return;
  setFailed(url, true);
  tryAgain(url);
}
window.addEventListener("online", () => failed.forEach(url => probe(url)));
const watch = (f) => { watchers.add(f); return () => watchers.delete(f); };

// The menu as it can be drawn now: photos that did not load are left out
function useDrawableMenu(menu) {
  const bad = useSyncExternalStore(watch, () => failed);
  return useMemo(() => !menu.categories.some(c => c.items.some(i => bad.has(i.photo))) ? menu : {
    ...menu, categories: menu.categories.map(c => ({ ...c, items: c.items.map(i => bad.has(i.photo) ? { ...i, photo: "" } : i) }))
  }, [menu, bad]);
}

// ---------- everything a design needs ----------
// tightFrom: with this many columns or more, the price goes under the dish name
export function useBoardKit(look, tightFrom = 4) {
  const s = useBoard();
  const preview = usePreview();
  const { brand } = s, menu = useDrawableMenu(s.menu);
  const c = paint(look, menu, brand);
  const columns = Math.min(4, Math.max(1, menu.columns || 2));
  return {
    menu, brand, c, columns, tight: columns >= tightFrom,
    // for the outermost element of the board
    root: {
      id: preview ? undefined : "captureBoardTarget",
      style: {
        "--paper": c.paper, "--ink": c.ink, "--soft": c.soft, "--accent-solid": c.accent, "--on-accent": c.onAccent,
        "--accent-text": c.accentText, "--wash": c.wash, "--rule": c.line, "--cols": columns
      }
    },
    edit: {
      item: (ci, ii, key) => (t) => s.updateItem(ci, ii, key, t),
      // "Rs. 180", "$9.50" or "100/-" -> just the number
      price: (ci, ii) => (t) => { const m = t.replace(/,/g, "").match(/\d+(\.\d+)?/); s.updateItem(ci, ii, "price", m ? m[0] : ""); },
      section: (ci) => (t) => s.updateCatName(ci, t),
      announcement: (t) => s.setMenu({ headerSubtext: t })
    }
  };
}

export function Symbol({ name, colour, className }) {
  const art = (ICONS[name] || ICONS.cutlery).replace(/currentColor/g, colour);
  return <svg className={className} viewBox="-1 -1 26 26" aria-hidden="true" dangerouslySetInnerHTML={{ __html: art }} />;
}

// The restaurant's symbol repeated like printed wrapping paper, as a background picture
export function symbolPattern(name, colour, opacity = 0.13) {
  const art = (ICONS[name] || ICONS.cutlery).replace(/currentColor/g, colour);
  const one = (x, y, turn) => `<g transform="translate(${x} ${y}) rotate(${turn} 12 12)">${art}</g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="112" height="112" viewBox="0 0 80 80"><g opacity="${opacity}">${one(8, 8, -14)}${one(48, 48, 14)}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, "%27")}")`;
}

// Dish photo. Without one, the restaurant's symbol is shown instead (other dishes in the section do have photos).
// The hidden <img> notices a broken photo, and lets the drawing service wait until the photo is there.
export function Photo({ kit, item }) {
  if (!item.photo) return <div className="photo none"><Symbol name={kit.brand.icon} colour={kit.c.line} /></div>;
  return (
    <div className="photo" role="img" aria-label={item.name} style={{ backgroundImage: `url("${item.photo}")` }}>
      <img src={item.photo} alt="" style={{ display: "none" }} onError={() => photoFailed(item.photo)} />
    </div>
  );
}

export function Logo({ className }) {
  const brand = useBoard(s => s.brand), picked = useBoard(s => s.selectedLogo), own = useBoard(s => s.myLogo);
  return <div className={"mbx-logo " + className} dangerouslySetInnerHTML={{ __html: selectedLogoInfo(picked, own).generate(brand) }} />;
}

// Announcement line: left out when it only repeats the slogan
export function Announcement({ kit, className }) {
  const text = (kit.menu.headerSubtext || "").trim();
  if (!text || text === (kit.brand.tagline || "").trim()) return null;
  return <Editable as="p" className={className} value={text} onCommit={kit.edit.announcement} />;
}

export const priceText = ({ currency }, item) => !item.price ? "" : currency === "/-" ? `${item.price}/-` : `${currency}${item.price}`;

// Dish name and price on one line; a long name wraps and is never cut off
export function DishLine({ kit, item, ci, ii }) {
  const { priceStyle } = kit.menu;
  const price = priceText(kit.menu, item);
  return (
    <div className={"mbx-line" + (kit.tight ? " tight" : "")}>
      <span className="mbx-name"><VegBadge dietary={item.dietary} /><Editable value={item.name} onCommit={kit.edit.item(ci, ii, "name")} /></span>
      {price && <>
        {!kit.tight && <span className={"mbx-lead" + (priceStyle === "dots" ? " dots" : "")} />}
        <Editable className={"mbx-price" + (priceStyle === "pill" ? " pill" : "")} value={price} onCommit={kit.edit.price(ci, ii)} />
      </>}
    </div>
  );
}

// Description, and the recipe when the owner wants it shown
export function DishText({ kit, item, ci, ii }) {
  const { showDesc, showDietary } = kit.menu;
  const about = item.description ? "description" : item.tagline ? "tagline" : "";
  return (
    <>
      {showDesc && about && <Editable as="p" className="mbx-desc" value={item[about]} onCommit={kit.edit.item(ci, ii, about)} />}
      {showDietary && ["ingredients", "method"].filter(k => item[k]).map(k => (
        <p key={k} className="mbx-recipe"><b>{k === "method" ? "How it is made" : "Ingredients"}</b> <Editable value={item[k]} onCommit={kit.edit.item(ci, ii, k)} /></p>
      ))}
    </>
  );
}

// Shares the dishes out over at most n columns of about the same height, in reading order.
// Tries to keep sections whole: cutting one in two, or leaving a later column the tallest, counts as extra height.
export function flowColumns(categories, n, menu, photos = false) {
  const size = (it) => {
    const about = menu.showDesc ? it.description || it.tagline || "" : "";
    const recipe = menu.showDietary ? (it.ingredients || "").length + (it.method || "").length : 0;
    return 1 + (about ? 0.5 + Math.ceil(about.length * n / 110) * 0.55 : 0) + recipe * n / 200 + ((it.name || "").length * n > 76 ? 0.7 : 0);
  };
  const HEAD = 2.4;
  // a photo beside the dish makes its row at least this tall
  const least = (cat) => photos && cat.items.some(it => it.photo) ? 3.6 : 0;
  const rows = categories.flatMap((cat, ci) => cat.items.length
    ? cat.items.map((item, ii) => ({ cat, ci, item, ii, left: cat.items.length - ii, h: Math.max(size(item), least(cat)) + (ii ? 0 : HEAD) }))
    : [{ cat, ci, ii: 0, left: 1, h: HEAD }]);
  const sum = [0];
  rows.forEach(r => sum.push(sum.at(-1) + r.h));
  const total = sum.at(-1);
  // may a column start at row k? and what does that cost
  const cost = (k) => rows[k].ii === 0 ? 0 : rows[k].ii < 2 || rows[k].left < 2 ? Infinity : total / n * 0.3;
  let best = rows.map((_, k) => ({ worst: sum[k + 1], cuts: [] }));            // best way to place rows 0..k
  for (let col = 1; col < n; col++) {
    best = best.map((old, k) => {
      let top = old;
      for (let from = 1; from <= k; from++) {
        const before = best[from - 1];
        const worst = Math.max(before.worst, sum[k + 1] - sum[from] + cost(from) + 0.01);
        if (worst < top.worst) top = { worst, cuts: [...before.cuts, from] };
      }
      return top;
    });
  }
  const cuts = rows.length ? [0, ...best.at(-1).cuts, rows.length] : [0];
  return cuts.slice(0, -1).map((from, k) => {
    const col = [];
    for (const r of rows.slice(from, cuts[k + 1])) {
      if (col.at(-1)?.ci !== r.ci) col.push({ cat: r.cat, ci: r.ci, first: r.ii === 0, dishes: [] });
      if (r.item) col.at(-1).dishes.push({ item: r.item, ii: r.ii });
    }
    return col;
  });
}

// Address, phone, hours, other details and QR codes, drawn in the design's own colours
export function ShopFooter() {
  const shop = useBoard(s => s.menu.shop), show = useBoard(s => s.menu.showFooter), name = useBoard(s => s.brand.name);
  const findQr = useQr(shop.locQr ? locationUrl(shop, name) : "");
  const menuQr = useQr(shop.menuQr ? (shop.menuLink || "").trim() : "");
  const lines = ["address", "phone", "hours", "extra"].map(k => (shop[k] || "").trim()).filter(Boolean);
  if (!show || (!lines.length && !findQr && !menuQr)) return null;
  return (
    <div className="mbx-shop">
      <div className="mbx-shop-lines">{lines.map((l, i) => <p key={i}>{l}</p>)}</div>
      {menuQr && <div className="mbx-qr"><img src={menuQr} alt="Online menu QR code" /><p>Scan for menu</p></div>}
      {findQr && <div className="mbx-qr"><img src={findQr} alt="Location QR code" /><p>Scan to find us</p></div>}
    </div>
  );
}

// Sections side by side in columns. A menu with one long section gets its title across the whole width.
export function Sections({ kit, photos = false, title }) {
  const { menu, columns, edit } = kit;
  const single = menu.categories.length === 1;
  const head = (cat, ci) => title(<Editable as="h2" value={cat.name} onCommit={edit.section(ci)} />);
  const cols = flowColumns(menu.categories, columns, menu, photos);
  return (
    <>
      {single && head(menu.categories[0], 0)}
      <div className={"mbx-flow" + (cols.length === 1 ? " one" : "")}>
        {cols.map((col, k) => (
          <div key={k} className="col">
            {col.map(({ cat, ci, first, dishes }) => {
              const withPhotos = photos && cat.items.some(it => it.photo);
              return (
                <section key={ci}>
                  {first && !single && head(cat, ci)}
                  {dishes.map(({ item, ii }) => (
                    <div key={item.uid} className={"dish" + (withPhotos ? " has-photo" : "")}>
                      {withPhotos && <Photo kit={kit} item={item} />}
                      <div className="dish-text">
                        <DishLine kit={kit} item={item} ci={ci} ii={ii} />
                        <DishText kit={kit} item={item} ci={ci} ii={ii} />
                      </div>
                    </div>
                  ))}
                </section>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}
