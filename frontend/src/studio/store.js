// One store for the whole studio (replaces the global `state` object + manual DOM updates).
// Components read from it with useStudio(selector) and re-render on their own when it changes.
import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import { persist, createJSONStorage } from "zustand/middleware";
import { REFERENCE_SAMPLES } from "../shared/logos.js";
import { CUISINE_PRESETS, iconForCustomCuisine, MY_LOGO_DEFAULTS, DEFAULT_LOGO, interpretStyleWords } from "../shared/brand.js";
import { STEP_DEFS, wizFlow, NO_GOALS, hasMenuGoal, afterMenuSource } from "./steps.js";

// Every dish gets a hidden id so the editor can remember which tags the AI added.
// The id is stripped before the menu leaves the browser (see cleanMenu).
let uidCounter = 0;
const withUids = (categories) => (categories || []).map(c => ({
  ...c,
  items: (c.items || []).map(it => ({ ...it, uid: it.uid || "d" + (++uidCounter) }))
}));
export const cleanMenu = (menu) => ({
  ...menu,
  categories: menu.categories.map(c => ({ ...c, items: c.items.map(({ uid, ...it }) => it) }))
});

const SAMPLE = REFERENCE_SAMPLES.veg_starters;

// The sample menus used to come with these stock photos. Drafts saved back then still hold them: take them out.
// Photos the owner added are kept.
const STOCK_PHOTO = /^https:\/\/images\.unsplash\.com\/photo-[\w-]+\?w=[34]00&auto=format&fit=crop&q=80$/;
const withoutStockPhotos = (categories) => (categories || []).map(c => ({
  ...c, items: (c.items || []).map(i => STOCK_PHOTO.test(i.photo || "") ? { ...i, photo: "" } : i)
}));

// Columns each menu design starts with (the Layout tab can change it afterwards)
export const DEFAULT_COLUMNS = { infographic: 3, photorow: 2, chinese: 3, editorial: 1, luxe: 2, chalkboard: 2, tv: 3 };
const setTemplate = (d, t) => { d.menu.template = t; d.menu.columns = DEFAULT_COLUMNS[t] || 2; };
// A colour theme picked by hand is used on the menu too, unless the owner already chose other menu colours
const useThemeOnMenu = (d) => { if (d.menu.colorMode === "template") d.menu.colorMode = "logo"; };

const initialState = {
  // wizard
  step: "goals",
  error: "",
  // what to create (first screen); shapes which steps the wizard shows
  goals: { ...NO_GOALS },
  // raw text in the three brand inputs (brand.* holds the value with defaults filled in)
  inputs: { name: "", tagline: "", estYear: "" },
  brand: {
    name: "Restaurant", tagline: "Good Food • Good Mood", estYear: "EST. 2024",
    cuisine: "veg", customCuisine: "",
    primaryColor: "#16a34a", bgColor: "#052e16", accentColor: "#f0fdf4", icon: "leaf"
  },
  brandTouched: false,
  cuisineSelect: "veg",        // value of the cuisine picker
  cuisinePicked: false,
  customCuisineInput: "",
  hasLogo: null,               // true | false; null = not answered yet
  reference: { image: null, notes: "", palette: null },   // a logo they like (optional, on the design step)
  styleText: "",               // "describe your own style" on the design step
  paletteManual: false,        // picked a colour theme by hand (wins over words / reference)
  styleManual: false,          // clicked a logo style card by hand (wins over words)
  myLogo: null,                // uploaded + customised logo settings
  wantMenu: null,
  hasMenu: null,
  menuUploaded: false,
  selectedStyles: [],          // indexes into BASE_LOGOS
  variantSeed: 0,
  selectedLogo: DEFAULT_LOGO,
  menu: {
    template: SAMPLE.template,
    orientation: "portrait",
    columns: DEFAULT_COLUMNS[SAMPLE.template] || 2,
    currency: SAMPLE.currency,
    priceStyle: "dots",
    colorMode: "template",       // "template" = design's own colours | "logo" = brand colour | "custom" = customColor
    customColor: "",
    photoStyle: "auto",
    showLogo: true,
    showVegBadges: true,
    showDesc: true,
    showDietary: true,
    showFooter: true,
    ordering: true,              // phone menu lets customers order (false = view-only online menu)
    headerSubtext: "Crispy, Cheesy & Absolutely Delicious! • Perfect for Parties & Cravings",
    categories: withUids(JSON.parse(JSON.stringify(SAMPLE.categories))),
    shop: { address: "", phone: "", hours: "", extra: "", locQr: false, mapLink: "", coords: "", menuQr: false, menuLink: "", instagram: "", facebook: "", website: "", whatsapp: "", orderLink: "" }
  },
  aiAdded: {},                 // dish uid -> "Veg 97%, Spicy 84%"
  // menu studio UI
  msTab: "style",
  menuZoom: 100,
  menuZoomMode: "fit",           // "fit" = scale the board to the screen; "manual" = use menuZoom
  boardExporting: false,         // true while the PNG is being taken: board shown at 100%
  modal: null,                 // "rawText" | "editor" | "qr" | "auth" | null
  dashboard: false,            // true: the dashboard screen (QR online menu + Orders) shows instead of the wizard step
  celebrate: false,            // "Your menu is ready!" popup, shown once the menu step is finished
  authChecked: false,          // true once we know whether someone is logged in (the Welcome page waits for it)
  editingSlug: "",             // editing an already published menu: republish keeps its link
  manageSlug: "",              // published menu open in the "Manage dishes" pop-up
  linkAsk: null,               // "Your online menu link" pop-up is open: { error, suggestion }
  photoRead: null,             // reading menu photos: { page, total, pct } (null = not reading)
  photoNote: "",               // after reading photos: "We read 24 dishes… please check them"
  qrLink: "",                  // QR pop-up for an already published menu (shows its link, never publishes)
  qrName: "",                  // ...and that menu's restaurant name, shown on the QR card
  upsellAsk: null,             // "Do you also want…?" pop-up: "menu" (after the logo) | "online" | "order" (after the menu)
  runId: "",                   // this trip through the studio: the free plan's one logo / menu card belongs to one trip
  upsellDone: {},              // upsell questions already answered this design run (each is asked once)
  premiumAsk: null,           // why the Premium pop-up is open: { reasons: ["dishes","ordering"], dishes } (empty = just upgrading)
  owner: null                  // logged-in restaurant owner { email, restaurants } (see components/Account.jsx)
};

// ---------- helpers that work on the immer draft ----------
function syncBrandFromInputs(d) {
  if (d.inputs.name.trim()) { d.brandTouched = true; d.error = ""; }
  d.brand.name = d.inputs.name.trim() || "Restaurant";
  d.brand.tagline = d.inputs.tagline.trim() || "Good Food • Good Mood";
  d.brand.estYear = d.inputs.estYear.trim() || "EST. 2024";
}

// "#fdf4ff" -> true: a light colour, so text on it must be dark
function isLightHex(hex) {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(String(hex || ""));
  if (!m) return false;
  const [r, g, b] = m.slice(1).map(x => parseInt(x, 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6;
}

function applyCuisine(d) {
  const c = d.cuisineSelect;
  d.brand.cuisine = c;
  const p = CUISINE_PRESETS[c];
  if (!p) return;
  d.brand.icon = p.icon;
  d.brand.primaryColor = p.color;
  d.brand.bgColor = p.bg;
  d.brand.accentColor = p.accent;
  if (!d.inputs.tagline.trim()) {      // never overwrite a tagline the user typed
    d.brand.tagline = p.tagline;
    d.inputs.tagline = p.tagline;
  }
}

function loadSample(d, key) {
  const sample = REFERENCE_SAMPLES[key];
  if (!sample) return;
  const fresh = !d.brandTouched;
  if (fresh) {
    d.brand.name = sample.brandName; d.brand.tagline = sample.tagline; d.brand.estYear = sample.estYear;
    d.inputs = { name: sample.brandName, tagline: sample.tagline, estYear: sample.estYear };
    d.cuisineSelect = sample.cuisine;
  }
  setTemplate(d, sample.template);
  d.menuUploaded = false;                    // these are not the owner's own dishes any more
  d.menu.currency = sample.currency;
  d.menu.categories = withUids(JSON.parse(JSON.stringify(sample.categories)));
  // Only re-apply the cuisine colours before the owner has set up their brand,
  // so loading a sample menu never wipes the colours they picked.
  if (fresh) applyCuisine(d);
}

function goTo(d, key, force) {
  if (!force && key !== "name" && key !== "goals" && !d.inputs.name.trim()) {
    key = "name";
    d.error = "Please enter your restaurant name first.";
  } else {
    d.error = "";
  }
  d.step = key;
  d.dashboard = false;                       // moving to any step leaves the dashboard
  if (key === "menu" && d.brand.tagline) d.menu.headerSubtext = d.brand.tagline;
}

function removeCustomLogo(d) {
  if (d.selectedLogo.kind === "custom") d.selectedLogo = DEFAULT_LOGO;
}

// Leaving "Choose your logo": turn the typed style into style, symbol, font and colours.
// Anything the person picked by hand wins. Returns false when no style could be chosen.
function applyDesignWords(d) {
  const text = d.styleText;
  const w = interpretStyleWords(text);
  if (!d.styleManual) {
    if (w.style != null) d.selectedStyles = [w.style];
    else if (!d.selectedStyles.length && text.trim()) d.selectedStyles = [3];   // words but no style word: Combination
  }
  if (!d.selectedStyles.length) return false;
  if (w.icon) d.brand.icon = w.icon;
  d.brand.fontPref = w.fontPref || "";
  if (w.colors && !d.paletteManual) {
    if (w.colors.primary) d.brand.primaryColor = w.colors.primary;
    if (w.colors.bg) { d.brand.bgColor = w.colors.bg; d.brand.accentColor = w.colors.accent; }
  }
  return true;
}

// Free plan: is this account's one logo / menu card / online menu already used? (premium: never)
function freeUsed(d, kind) {
  const o = d.owner;
  if (!o || o.premium) return false;
  return ((o.usage || {})[kind] || []).length >= ((o.limits || {})[kind] ?? 3);
}

function nextStep(d) {
  const k = d.step;
  const fail = (msg) => { d.error = msg; return false; };
  if (k === "goals" && !Object.values(d.goals).some(Boolean)) return fail("Please select at least one option to continue.");
  if (k === "name" && !d.inputs.name.trim()) return fail("Please enter your restaurant name first.");
  if (k === "goals") {                                 // the goals answer the old "want a menu?" question
    d.editingSlug = "";                                // a new design run = a new online menu (never overwrites the last one)
    d.runId = "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);   // a new trip = a new logo / menu card
    d.wantMenu = hasMenuGoal(d.goals);
    d.menu.ordering = !!d.goals.onlineorder;
    d.upsellDone = {};
  }
  if (k === "upload" && !d.myLogo) return fail("Upload your logo to continue, or go back and choose No.");
  if (k === "design" && d.goals.logo && !applyDesignWords(d)) return fail("Pick a logo style, or describe the style you want.");
  if (k === "logos" && d.selectedLogo.kind !== "variant") return fail("Click a logo to choose it.");
  if (k === "menuupload" && !d.menuUploaded) return fail("Upload your menu to continue, or go back and choose No.");
  if (k === "modify" && d.myLogo) d.selectedLogo = { kind: "custom" };
  // Logo finished but no menu picked: offer a menu (the step still moves on, the pop-up shows over the tagline)
  if ((k === "logos" || (k === "modify" && d.myLogo)) && d.goals.logo && !hasMenuGoal(d.goals) && !d.upsellDone.menu && !freeUsed(d, "menucard")) d.upsellAsk = "menu";
  if (k === "menu") {
    // Menu finished: offer the next step up first (online menu, then online ordering); answerUpsell moves on
    const g = d.goals;
    // (no offer for something the free plan has already used up)
    const menuMade = (d.owner?.restaurants || []).length >= (d.owner?.limits?.onlinemenu ?? 1);   // one online menu per account
    if (g.menucard && !g.onlinemenu && !d.upsellDone.online && !menuMade) { d.upsellAsk = "online"; return true; }
    if (g.onlinemenu && !g.onlineorder && !d.upsellDone.order) { d.upsellAsk = "order"; return true; }
    d.celebrate = true;
  }
  const f = wizFlow(d), i = f.indexOf(k);
  if (i === f.length - 1) { goTo(d, "goals", true); return true; }
  goTo(d, f[i + 1]);
  return true;
}

// ---------- keep the owner's work when the page is refreshed ----------
// Only their choices and their menu are saved, never pop-ups, errors or who is logged in (that comes from the server).
const SAVED_KEYS = [
  "step", "goals", "inputs", "brand", "brandTouched", "cuisineSelect", "cuisinePicked", "customCuisineInput",
  "hasLogo", "reference", "styleText", "paletteManual", "styleManual", "myLogo", "wantMenu", "hasMenu",
  "menuUploaded", "selectedStyles", "variantSeed", "selectedLogo", "menu", "aiAdded", "msTab", "menuZoom",
  "menuZoomMode", "dashboard", "editingSlug", "runId", "upsellDone"
];
const SAVE_KEY = "gs-studio-draft";
// A big uploaded logo or photo can fill the browser's storage: then the draft just isn't saved, the app keeps working
const safeLocalStorage = {
  getItem: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage full or blocked */ } },
  removeItem: (k) => { try { localStorage.removeItem(k); } catch { /* blocked */ } }
};
// Saved dishes keep their ids ("d17"): new dishes must count on from the highest one, not from 0 again
function continueUids(state) {
  for (const c of state?.menu?.categories || []) {
    for (const it of c.items || []) {
      const n = Number(String(it.uid || "").replace(/^d/, ""));
      if (n > uidCounter) uidCounter = n;
    }
  }
}

export const useStudio = create(persist(immer((set, get) => ({
  ...initialState,

  // ---------- wizard navigation ----------
  goTo: (key, force) => set(d => goTo(d, key, force)),
  nextStep: () => set(d => { nextStep(d); }),
  prevStep: () => set(d => { d.celebrate = false; const f = wizFlow(d), i = f.indexOf(d.step); goTo(d, f[Math.max(0, i - 1)], true); }),
  skipStep: () => set(d => {
    if (d.step === "tagline") d.inputs.tagline = "";
    if (d.step === "badge") d.inputs.estYear = "";
    syncBrandFromInputs(d);
    nextStep(d);
  }),
  setError: (msg) => set(d => { d.error = msg; }),
  // Online Order needs the online menu: picking Order adds Menu, dropping Menu drops Order
  toggleGoal: (key) => set(d => {
    const g = d.goals;
    g[key] = !g[key];
    if (key === "onlineorder" && g.onlineorder) g.onlinemenu = true;
    if (key === "onlinemenu" && !g.onlinemenu) g.onlineorder = false;
    d.error = Object.values(g).some(Boolean) ? "" : "Please select at least one option to continue.";
  }),

  // ---------- brand ----------
  setInput: (field, value) => set(d => { d.inputs[field] = value; syncBrandFromInputs(d); }),
  pickCuisine: (v) => set(d => {
    d.cuisineSelect = v;
    d.cuisinePicked = true;
    applyCuisine(d);
    d.error = "";
    if (v === "other" && d.customCuisineInput.trim()) {
      d.brand.customCuisine = d.customCuisineInput.trim();
      d.brand.icon = iconForCustomCuisine(d.brand.customCuisine);
    }
  }),
  setCustomCuisine: (v) => set(d => {
    d.customCuisineInput = v;
    d.brand.customCuisine = v.trim();
    if (d.brand.customCuisine) { d.error = ""; d.brand.icon = iconForCustomCuisine(d.brand.customCuisine); }
  }),
  // manual = false when the app sets colours itself (from a picture), so a later hand-pick still wins
  setPalette: (primary, bg, accent, manual = true) => set(d => {
    d.brand.primaryColor = primary; d.brand.bgColor = bg; d.brand.accentColor = accent;
    if (manual) { d.paletteManual = true; useThemeOnMenu(d); }
  }),
  setCustomColor: (hex) => set(d => { d.brand.primaryColor = hex; d.paletteManual = true; useThemeOnMenu(d); }),
  // Custom background: the logo's main background colour. The light/dark text colour follows it so text stays readable.
  setCustomBg: (hex) => set(d => {
    d.brand.bgColor = hex;
    d.brand.accentColor = isLightHex(hex) ? "#1f2937" : "#ffffff";
    d.paletteManual = true; useThemeOnMenu(d);
  }),
  setReference: (patch) => set(d => { Object.assign(d.reference, patch); d.error = ""; }),
  setStyleText: (v) => set(d => { d.styleText = v; d.error = ""; }),
  setIcon: (icon) => set(d => { d.brand.icon = icon; }),

  // ---------- "do you already have a logo?" ----------
  chooseHasLogo: (v) => set(d => {
    d.hasLogo = v;
    if (v !== true) removeCustomLogo(d);
    const f = wizFlow(d);
    goTo(d, f[f.indexOf("haslogo") + 1], true);
  }),
  setMyLogo: (logo) => set(d => { d.myLogo = logo; d.error = ""; }),
  updateMyLogo: (patch) => set(d => { if (d.myLogo) Object.assign(d.myLogo, patch); }),
  resetMyLogo: () => set(d => { if (d.myLogo) Object.assign(d.myLogo, MY_LOGO_DEFAULTS, { dataUrl: d.myLogo.original }); }),

  // ---------- logo styles + variations ----------
  // Style cards on "Choose your logo" open a pop-up; its "Use this style" picks the style and moves on
  pickStyle: (i) => set(d => { d.selectedStyles = [i]; d.styleManual = true; d.error = ""; }),
  // Clicking a logo picks it and moves straight on, no extra "Use this logo" click
  chooseVariant: (b, v) => set(d => {
    d.selectedLogo = { kind: "variant", b, v, seed: d.variantSeed };
    d.error = "";
    if (d.step === "logos") nextStep(d);
  }),
  newVariations: () => set(d => { d.variantSeed++; }),

  // ---------- menu questions ----------
  chooseWantMenu: (v) => set(d => { d.wantMenu = v; goTo(d, v ? "hasmenu" : "download", true); }),
  chooseHasMenu: (v) => set(d => { d.hasMenu = v; goTo(d, v ? "menuupload" : "menusample", true); }),
  chooseSampleMenu: (key) => set(d => { loadSample(d, key); goTo(d, afterMenuSource(d.goals), true); }),
  chooseMenuStyle: (template) => set(d => { setTemplate(d, template); goTo(d, "menu", true); }),
  setMenuTemplate: (template) => set(d => { setTemplate(d, template); }),
  // Answer to the "Do you also want…?" pop-up. choice: "yes" | "both" | "menu" (online menu only) | "no"
  answerUpsell: (choice) => set(d => {
    const kind = d.upsellAsk;
    if (!kind) return;
    const g = d.goals;
    if (kind === "menu" && choice === "yes") { g.menucard = true; d.wantMenu = true; }
    if (kind === "online" && (choice === "both" || choice === "menu")) g.onlinemenu = true;
    if ((kind === "online" && choice === "both") || (kind === "order" && choice === "yes")) { g.onlineorder = true; d.menu.ordering = true; }
    d.upsellDone[kind] = true;
    d.upsellAsk = null;
    if (kind !== "menu" && d.step === "menu") nextStep(d);   // carry on to "Your menu is ready!" + downloads
  }),
  dismissCelebrate: () => set(d => { d.celebrate = false; }),
  loadSampleMenu: (key) => set(d => { loadSample(d, key); }),
  // Called whenever a menu file or pasted text has been parsed
  // currency: the one named in the menu file, if any. Otherwise the owner's choice stays.
  menuLoaded: (categories, currency = "") => set(d => {
    d.menu.categories = withUids(categories);
    const rupees = ["Rs. ", "₹", "/-"];            // three ways to write the same money: keep the owner's
    if (currency && !(rupees.includes(currency) && rupees.includes(d.menu.currency))) d.menu.currency = currency;
    d.menuUploaded = true;
    if (d.step === "menuupload") { d.error = ""; goTo(d, afterMenuSource(d.goals), true); }
  }),

  // ---------- menu board design ----------
  setMenu: (patch) => set(d => { Object.assign(d.menu, patch); }),
  setShop: (patch) => set(d => {
    const s = d.menu.shop;
    if ("mapLink" in patch && patch.mapLink !== s.mapLink && patch.mapLink) s.coords = "";
    Object.assign(s, patch);
  }),
  setMsTab: (t) => set(d => { d.msTab = t; }),
  // delta 0 = back to "fit"; otherwise step from the zoom currently on screen (`from`)
  setMenuZoom: (delta, from) => set(d => {
    if (delta === 0) { d.menuZoomMode = "fit"; return; }
    d.menuZoomMode = "manual";
    d.menuZoom = Math.min(150, Math.max(20, Math.round(((from ?? d.menuZoom) + delta) / 10) * 10));
  }),
  openModal: (m) => set(d => { d.modal = m; }),
  openDashboard: () => set(d => { d.dashboard = true; d.celebrate = false; }),
  closeDashboard: () => set(d => { d.dashboard = false; }),
  openManage: (slug) => set(d => { d.manageSlug = slug; d.modal = "manage"; }),
  openSpecials: (slug) => set(d => { d.manageSlug = slug; d.modal = "specials"; }),
  // Logged out: back to a clean studio (the Welcome page shows)
  resetAfterLogout: () => {
    set({ ...JSON.parse(JSON.stringify(initialState)), authChecked: true, owner: null });
    useStudio.persist.clearStorage();   // the next person on this phone starts clean
  },
  // "Edit menu" on a published menu: load it into the studio and open the menu editor
  loadPublishedMenu: (slug, data) => set(d => {
    const brand = data.brand || {};
    const menu = data.menu || {};
    Object.assign(d.brand, brand);
    d.inputs = { name: brand.name || "", tagline: brand.tagline || "", estYear: brand.estYear || "" };
    d.brandTouched = true;
    Object.assign(d.menu, menu, { categories: withUids(menu.categories) });
    // Board QR codes can no longer be switched on in the editor, so older menus must not bring them back
    if (d.menu.shop) { d.menu.shop.menuQr = false; d.menu.shop.locQr = false; }
    if (data.selectedLogo) d.selectedLogo = data.selectedLogo;
    d.goals = { logo: false, menucard: true, onlinemenu: true, onlineorder: menu.ordering !== false };
    d.wantMenu = true; d.hasMenu = true; d.menuUploaded = true;
    d.editingSlug = slug;
    d.runId = "edit-" + slug;                                // editing a live menu isn't a new menu card
    d.upsellAsk = null; d.upsellDone = { menu: true, online: true, order: true };   // editing a live menu: no upsell
    d.modal = null; d.error = ""; d.celebrate = false;
    d.step = "menu";
  }),
  closeModal: () => set(d => { d.modal = null; d.qrLink = ""; d.qrName = ""; }),
  openQrFor: (url, name) => set(d => { d.qrLink = url; d.qrName = name || ""; d.modal = "qr"; }),

  // ---------- dish editor ----------
  updateCatName: (c, val) => set(d => { d.menu.categories[c].name = val; }),
  updateItem: (c, i, field, val) => set(d => { d.menu.categories[c].items[i][field] = val; }),
  updateItemTags: (c, i, val) => set(d => {
    const item = d.menu.categories[c].items[i];
    item.dietary = val.split(",").map(s => s.trim()).filter(Boolean);
    delete d.aiAdded[item.uid];
  }),
  addItem: (c) => set(d => {
    d.menu.categories[c].items.push({ name: "New Dish", price: "100", tagline: "Fresh & Delicious", photo: "", dietary: ["Veg"], uid: "d" + (++uidCounter) });
  }),
  deleteItem: (c, i) => set(d => { d.menu.categories[c].items.splice(i, 1); }),
  deleteCategory: (c) => set(d => { d.menu.categories.splice(c, 1); }),
  addCategory: (name) => set(d => { d.menu.categories.push({ name, items: [] }); }),

  // ML dietary tagger: only ever adds tags a dish is missing; never removes the owner's tags.
  applyAiTags: (predictions) => {
    let dishes = 0, tags = 0;
    set(d => {
      const cats = d.menu.categories;
      const all = cats.flatMap(c => c.items.flatMap(i => i.dietary || []));
      const useLong = all.filter(t => /^vegetarian$/i.test(t)).length > all.filter(t => /^veg$/i.test(t)).length;
      predictions.forEach(p => {
        const item = ((cats[p.c] || {}).items || [])[p.i];
        if (!item) return;
        item.dietary = item.dietary || [];
        const have = item.dietary.join(" ").toLowerCase();
        const hasDiet = /non[\s-]?veg|\bveg|vegan|vegetarian/.test(have);
        const isNonVeg = /non[\s-]?veg/.test(have) || ("Non-Veg" in p.predicted && !hasDiet);
        const added = [];
        Object.entries(p.predicted).forEach(([tag, conf]) => {
          if (tag === "Veg" || tag === "Non-Veg") {
            if (hasDiet || (tag === "Veg" && "Vegan" in p.predicted)) return;   // Vegan already implies Veg
          } else if (tag === "Vegan" && isNonVeg) return;
          else if (have.replace(/[^a-z]/g, "").includes(tag.toLowerCase().replace(/[^a-z]/g, ""))) return;
          const label = tag === "Veg" && useLong ? "Vegetarian" : tag;
          item.dietary.push(label);
          added.push(`${label} ${Math.round(conf * 100)}%`);
        });
        if (added.length) { d.aiAdded[item.uid] = added.join(", "); dishes++; tags += added.length; }
      });
    });
    return { dishes, tags };
  }
})), {
  name: SAVE_KEY,
  version: 1,
  storage: createJSONStorage(() => safeLocalStorage),
  partialize: (s) => Object.fromEntries(SAVED_KEYS.filter(k => k in s).map(k => [k, s[k]])),
  // New settings added in later versions of the app keep their defaults when an older draft is loaded
  merge: (saved, current) => {
    const s = { ...(saved || {}) };
    // Older drafts: "I have a logo reference" is now part of "No, create one for me"
    if (s.hasLogo === "reference") {
      s.hasLogo = false;
      if (s.reference && s.reference.notes && !String(s.styleText || "").trim()) s.styleText = s.reference.notes;
    }
    if (s.step === "reference") s.step = "design";
    return {
      ...current, ...s,
      goals: { ...current.goals, ...s.goals },
      inputs: { ...current.inputs, ...s.inputs },
      brand: { ...current.brand, ...s.brand },
      reference: { ...current.reference, ...s.reference },
      menu: s.menu ? { ...current.menu, ...s.menu, categories: withoutStockPhotos(s.menu.categories || current.menu.categories), shop: { ...current.menu.shop, ...s.menu.shop } } : current.menu
    };
  },
  onRehydrateStorage: () => (state) => continueUids(state)
}));

// Handy selectors
export const stepDef = (s) => STEP_DEFS[s.step];
