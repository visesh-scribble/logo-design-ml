// Menu photos -> dishes, free and in the browser (Tesseract.js OCR, loaded only when a photo is uploaded).
// OCR text is messy ("Paneer Tikka ....... ₹220"), so parseOcrMenuText turns lines into sections, dishes,
// prices and descriptions with simple rules. It is never perfect: the owner checks the dishes afterwards.

export const MAX_MENU_PHOTOS = 5;
export const isImageFile = f => !!f && (/^image\//.test(f.type) || /\.(jpe?g|png|webp|bmp|gif|heic)$/i.test(f.name || ""));

// Reads up to 5 photos (pages of one menu) and returns menu categories.
// onProgress({ page, total, pct }) is called while reading.
export async function readMenuPhotos(files, onProgress = () => {}) {
  const photos = [...files].filter(isImageFile).slice(0, MAX_MENU_PHOTOS);
  if (!photos.length) throw new Error("Please choose a photo of your menu (JPG or PNG).");
  const { createWorker } = await import("tesseract.js");
  let page = 0;
  const worker = await createWorker("eng", 1, {
    logger: m => { if (m.status === "recognizing text") onProgress({ page, total: photos.length, pct: Math.round(m.progress * 100) }); }
  });
  const texts = [];
  try {
    for (const [i, file] of photos.entries()) {
      page = i + 1;
      onProgress({ page, total: photos.length, pct: 0 });
      const img = await prepareImage(file);
      const { data } = await worker.recognize(img);
      texts.push(data.text || "");
    }
  } finally {
    await worker.terminate();
  }
  const categories = parseOcrMenuText(texts.join("\n"));
  if (!categories.length) throw new Error("We couldn't find any dishes in the photo. Try a sharper, straight-on photo in good light, or paste your menu as text.");
  return categories;
}

// Grey-scale and scale the photo to a size OCR reads well (small phone crops get bigger, huge photos smaller)
async function prepareImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("Could not open " + file.name + ". Please use a JPG or PNG photo.")); i.src = url; });
    const long = Math.max(img.naturalWidth, img.naturalHeight);
    const scale = long < 1600 ? 1600 / long : long > 3200 ? 3200 / long : 1;
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
    const g = c.getContext("2d");
    g.filter = "grayscale(1) contrast(1.35)";
    g.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------- OCR text -> menu ----------
const NUM = String.raw`\d{1,3}(?:,\d{3})+|\d{1,5}(?:[.,]\d{1,2})?`;
const CUR = String.raw`(?:₹|rs\.?|inr|aed|dhs?\.?|\$|€|£|¥|%|&|[xXz](?=\d))?`;   // OCR reads ₹ as ¥ £ $ % & X or z
const PRICE_END = new RegExp(String.raw`(?:^|[\s.:\-_·…|])${CUR}\s*(${NUM})((?:\s*[\/|]\s*${CUR}\s*(?:${NUM}))*)\s*(?:\/-|-|aed|dhs?\.?)?\s*$`, "i");
const letters = s => (s.match(/[a-z]/gi) || []).length;

const cleanPrice = p => {
  if (/^\d{1,3}(,\d{3})+$/.test(p)) return p.replace(/,/g, "");
  return p.replace(",", ".");
};
const cleanName = s => s
  .replace(/^\s*(?:[•*·\-–—>]+|\d{1,2}[.)])\s*/, "")          // bullets, "1." numbering
  .replace(/[\s.\-_·…:|•]+$/, "")                              // dot leaders before the price
  .replace(/\s{2,}/g, " ")
  .trim();
const titleCase = s => s.toLowerCase().replace(/(^|[\s&(\/-])([a-z])/g, (m, a, b) => a + b.toUpperCase());

// Section names people type in lower or title case ("Drinks", "Main Course")
const SECTION_WORDS = /^(starters?|appetizers?|snacks?|soups?|salads?|mains?|main course|entrees?|curries|breads?|rice|biryani|noodles|pasta|pizzas?|burgers?|sandwiches|sides?|desserts?|sweets|drinks|beverages|cold drinks|hot drinks|juices|shakes|mocktails|cocktails|specials?|combos?|thalis?|breakfast|lunch|dinner)$/i;

function isHeading(line) {
  if (/^\s*\[[^\]]+\]\s*$/.test(line) || /^\s*#+\s*\S/.test(line)) return true;   // "[Main Course]", "# Desserts"
  const t = line.replace(/[:\-–—=*~_]+$/, "").trim();
  const words = t.split(/\s+/);
  if (!t || words.length > 5 || letters(t) < 3) return false;
  if (/:\s*$/.test(line)) return true;
  if (SECTION_WORDS.test(t)) return true;
  const up = (t.match(/[A-Z]/g) || []).length;
  return up / letters(t) > 0.7;                                // "STARTERS", "MAIN COURSE"
}

// OCR sometimes reads ₹ as a digit ("₹160" -> "3160"). A 4+ digit price far above the rest of the menu,
// that looks normal without its first digit, loses that digit.
function fixRupeeAsDigit(categories) {
  const items = categories.flatMap(c => c.items).filter(i => /^\d+$/.test(i.price));
  if (items.length < 3) return;
  const sorted = items.map(i => +i.price).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  for (const it of items) {
    const v = +it.price, rest = it.price.slice(1);
    if (it.price.length >= 4 && /^[2378]/.test(it.price) && v > median * 5 && +rest >= median / 5 && +rest <= median * 5) {
      it.price = String(+rest);
    }
  }
}

export function parseOcrMenuText(text) {
  const lines = String(text || "").split(/\r?\n/).map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const categories = [];
  let cur = { name: "Our Menu", items: [] };
  let last = null;        // last dish added (a following lowercase line is its description)
  let pending = "";       // a dish name whose price may come on the next line

  const addItem = (name, price = "", extra = "") => {
    let [n, ...rest] = name.split(/\s+[-–—]\s+/);
    const description = [rest.join(" - ").replace(/[\s.\-–—_·…:|]+$/, ""), extra].filter(Boolean).join(" ");
    n = cleanName(n);
    if (letters(n) < 2) return;
    last = { name: n, description, price };
    cur.items.push(last);
  };
  const flushPending = () => { if (pending) { addItem(pending); pending = ""; } };
  const startSection = (name) => {
    flushPending();
    if (cur.items.length) categories.push(cur);
    cur = { name: titleCase(cleanName(name.replace(/^\s*[\[#]+\s*|\s*\]\s*$/g, "").replace(/[:\-–—=*~_]+$/, ""))), items: [] };
    last = null;
  };

  for (const line of lines) {
    if (letters(line) < 2 && !/\d/.test(line)) continue;                // OCR noise
    const m = line.match(PRICE_END);
    const before = m ? line.slice(0, m.index + (/^[\s.:\-_·…|]/.test(m[0]) ? 1 : 0)) : line;

    if (m && letters(before) >= 2) {                                    // "Paneer Tikka .... 220" / "Dal 120/180"
      flushPending();
      const more = (m[2] || "").match(/\d[\d.,]*/g);
      addItem(before, cleanPrice(m[1]), more ? `(${[m[1], ...more].map(cleanPrice).join(" / ")})` : "");
      continue;
    }
    if (m && letters(line) < 2) {                                       // a price on its own line
      if (pending) { addItem(pending, cleanPrice(m[1])); pending = ""; }
      else if (last && !last.price) last.price = cleanPrice(m[1]);
      continue;
    }
    if (isHeading(line)) { startSection(line); continue; }
    if (last && !pending && (/^[a-z(]/.test(line) || line.split(" ").length >= 4)) {  // description under a dish (names are short)
      last.description = [last.description, line].filter(Boolean).join(" ");
      continue;
    }
    flushPending();
    pending = line;
  }
  flushPending();
  if (cur.items.length) categories.push(cur);

  fixRupeeAsDigit(categories);

  // Same section on two photos (pages) -> one section
  const merged = [];
  for (const c of categories) {
    const same = merged.find(x => x.name.toLowerCase() === c.name.toLowerCase());
    if (same) same.items.push(...c.items); else merged.push(c);
  }
  return merged;
}
