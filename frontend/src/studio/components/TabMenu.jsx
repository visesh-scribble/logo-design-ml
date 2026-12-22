import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  LayoutGrid, List, Palette, SlidersHorizontal, Pencil, Upload, Clipboard,
  Maximize2, QrCode, Camera, X
} from "lucide-react";
import { useStudio } from "../store.js";
import { STEP_DEFS } from "../steps.js";
import { PALETTES } from "../../shared/brand.js";
import { Eyebrow } from "./WizardFooter.jsx";
import MenuBoard from "./MenuBoard.jsx";
import PhonePreview from "./PhonePreview.jsx";
import { handleMenuFiles } from "./menuFiles.js";
import { toggleFullScreenBoard } from "./menuExport.js";
import { useMediaQuery, useFitZoom, BOARD_WIDTH, PosterTitle } from "./ui.jsx";

export const MENU_TEMPLATES = [
  ["infographic", "Dish cards", "Photos and recipes", "#fff7ed", "#c2410c"],
  ["photorow", "Photo row", "Round dish photos", "#fffbeb", "#166534"],
  ["chinese", "Takeaway trifold", "Many sections", "#991b1b", "#fde68a"],
  ["editorial", "Minimal bistro", "Clean, light paper", "#fbf8f1", "#1c1917"],
  ["luxe", "Noir & gold", "Fine dining", "#111827", "#d4af37"],
  ["chalkboard", "Chalkboard", "Hand-written cafe", "#2b2f2c", "#f5f5f4"],
  ["tv", "TV display", "Wide 16:9 screen", "#0f172a", "#f59e0b"]
];

function TemplateThumb({ bg, fg }) {
  const bar = (l, t, w, h, o, k) => <i key={k} style={{ left: l + "%", top: t + "px", width: w + "%", height: h + "px", background: fg, opacity: o }} />;
  const bars = [bar(34, 8, 32, 6, 1, "t")];
  [22, 31, 38, 45].forEach((t, k) => { const h = k ? 2 : 3, o = k ? .35 : .7; bars.push(bar(10, t, 35, h, o, "a" + k), bar(55, t, 35, h, o, "b" + k)); });
  return <div className="ms-th" style={{ background: bg, boxShadow: "inset 0 0 0 1px rgba(0,0,0,.06)" }}>{bars}</div>;
}

// Only an online menu (no menu card): the editor shows the phone menu, and print-only settings are hidden
export const useOnlineOnly = () => useStudio(s => !s.goals?.menucard && !!(s.goals?.onlinemenu || s.goals?.onlineorder));
const PRINT_ONLY_TABS = ["details"];

const press = (on) => ({ "aria-pressed": on ? "true" : "false", className: on ? "sel" : "" });

const TOOL_TABS = [
  ["style", Palette, "Style", "Pick a design and colours for your menu"],
  ["layout", LayoutGrid, "Layout", "Columns and prices"],
  ["dishes", List, "Dishes", "Edit, upload or paste your dishes"],
  ["details", SlidersHorizontal, "Details", "Choose what shows on the board"],
  ["qr", QrCode, "Business details", "Shop details and links"]
];

// "Menu colours": the design's own colours, the logo's colours, a ready palette or any colour
function MenuColours() {
  const m = useStudio(s => s.menu);
  const brand = useStudio(s => s.brand);
  const setMenu = useStudio(s => s.setMenu);
  const logoGoal = useStudio(s => !!s.goals?.logo);
  const onlineOnly = useOnlineOnly();
  const custom = (m.customColor || "").toLowerCase();
  const chip = (key, on, onClick, sw, label) => (
    <button key={key} type="button" className={"pal" + (on ? " on" : "")} aria-pressed={on} onClick={onClick} title={label}>
      <span className="pal-sw" style={sw} /><span className="pal-name">{label}</span>
    </button>
  );
  return (
    <div className="ms-grp">
      <span className="ms-lab">Menu colours</span>
      <div className="pal-grid mc-grid">
        {!onlineOnly && chip("tpl", m.colorMode === "template", () => setMenu({ colorMode: "template" }),
          { background: "conic-gradient(#c2410c 0 25%, #166534 0 50%, #d4af37 0 75%, #111827 0)" }, "Design default")}
        {chip("logo", m.colorMode === "logo" || (onlineOnly && m.colorMode === "template"), () => setMenu({ colorMode: "logo" }),
          { background: `linear-gradient(135deg, ${brand.primaryColor} 50%, ${brand.bgColor} 50%)` }, logoGoal ? "Match my logo" : "My colour theme")}
        {PALETTES.map(([p, , , t]) => chip(p, m.colorMode === "custom" && custom === p.toLowerCase(),
          () => setMenu({ colorMode: "custom", customColor: p }), { background: p }, t))}
        <label className={"pal pal-custom" + (m.colorMode === "custom" && !PALETTES.some(([p]) => p.toLowerCase() === custom) ? " on" : "")} title="Pick any colour">
          <input type="color" value={m.customColor || brand.primaryColor} aria-label="Your own menu colour"
            onChange={e => setMenu({ colorMode: "custom", customColor: e.target.value })} />
          <span className="pal-name">Custom</span>
        </label>
      </div>
      <p className="ms-hint">{onlineOnly ? "Changes the buttons, prices and highlights on your online menu." : "Changes the name, section titles and prices on your menu."}</p>
    </div>
  );
}

// sheet = shown as a bottom sheet (tablet/phone) instead of a side panel (laptop)
function SettingsPanel({ sheet, open, onClose }) {
  const s = useStudio();
  const onlineOnly = useOnlineOnly();
  const m = s.menu;
  const cats = m.categories;
  const totalItems = cats.reduce((n, c) => n + c.items.length, 0);
  const panelRef = useRef(null);
  const tab = onlineOnly && PRINT_ONLY_TABS.includes(s.msTab) ? "style" : s.msTab;
  const [, , label, tabDesc] = TOOL_TABS.find(t => t[0] === tab) || TOOL_TABS[0];
  const desc = onlineOnly && tab === "style" ? "Colours for your online menu" : onlineOnly && tab === "layout" ? "How prices are written" : tabDesc;
  const pane = (key) => "ms-pane" + (tab === key ? " on" : "");

  // Sheet: focus moves in when it opens, Esc closes it (but not while a pop-up is open on top)
  useEffect(() => {
    if (!sheet || !open) return;
    panelRef.current?.focus({ preventScroll: true });
    const onKey = e => { if (e.key === "Escape" && !useStudio.getState().modal) onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sheet, open, onClose]);
  const toggle = (id, key, title, sub) => (
    <label className="ms-switch-row"><span><b>{title}</b><small>{sub}</small></span>
      <span className="ms-toggle"><input type="checkbox" id={id} checked={m[key]} onChange={e => s.setMenu({ [key]: e.target.checked })} /><i /></span></label>
  );
  const shopField = (Tag, id, key, placeholder, label, extra = {}) => (
    <Tag id={id} className="ms-field" placeholder={placeholder} aria-label={label} value={m.shop[key] ?? ""} onChange={e => s.setShop({ [key]: e.target.value })} {...extra} />
  );

  const body = (
    <>
    {sheet && open && <div className="ms-sheet-bg no-print" onClick={onClose} aria-hidden="true" />}
    <aside id="msPanel" ref={panelRef} tabIndex={-1} className={"ms-panel no-print" + (sheet ? " is-sheet" : "") + (open ? " open" : "")}
      role={sheet ? "dialog" : "tabpanel"} aria-modal={sheet ? "true" : undefined} aria-label={label + " settings"}>
      {sheet && <span className="ms-grab" aria-hidden="true" />}
      <div className="ms-panel-head">
        <div><b>{label}</b><small>{desc}</small></div>
        {sheet && <button type="button" className="ms-done" onClick={onClose}>Done</button>}
      </div>

      {/* DISHES */}
      <div className={pane("dishes")} id="ms-p-dishes" role="tabpanel">
        <div className="ms-grp">
          <div className="ms-summary"><span id="menuItemCount" className="ms-num">{totalItems}</span><div><b>dishes on your menu</b>
            <small id="menuSectionCount">{cats.length + (cats.length === 1 ? " section" : " sections") + (cats.length ? " · " + cats.slice(0, 2).map(c => c.name).join(", ") + (cats.length > 2 ? "…" : "") : "")}</small></div></div>
          {s.photoNote && (
            <p className="ms-hint" role="status">{s.photoNote}
              <button type="button" className="ml-1 align-middle" aria-label="Hide this note" onClick={() => useStudio.setState({ photoNote: "" })}><X className="inline w-3.5 h-3.5" /></button></p>
          )}
          {totalItems > 20 && !s.owner?.premium && (
            <p className="ms-hint ms-premium-hint">Free plan: up to 20 dishes on the online menu. Premium (₹100/month) is needed to publish this one online. Print and PDF stay free.</p>
          )}
        </div>
        <div className="ms-grp">
          <button type="button" className="ms-row ms-row-primary" onClick={() => s.openModal("editor")}><span className="ms-ico"><Pencil /></span><span><b>Edit dishes &amp; prices</b><small>Add, remove or change any dish and photo</small></span></button>
        </div>
        <div className="ms-grp">
          <span className="ms-lab">Replace the dishes</span>
          <div className="ms-stack">
            <label className="ms-row" htmlFor="menuFileInput">
              <input type="file" id="menuFileInput" accept=".csv,.xlsx,.xls,.json,.txt" className="hidden" onChange={e => { handleMenuFiles(e.target.files); e.target.value = ""; }} />
              <span className="ms-ico"><Upload /></span><span><b>Upload a file</b><small>Excel, CSV or JSON</small></span>
            </label>
            <label className={"ms-row" + (s.photoRead ? " opacity-60 pointer-events-none" : "")} htmlFor="menuPhotoInput">
              <input type="file" id="menuPhotoInput" accept="image/*" multiple className="hidden" disabled={!!s.photoRead} onChange={e => { handleMenuFiles(e.target.files); e.target.value = ""; }} />
              <span className="ms-ico"><Camera /></span><span><b>{s.photoRead ? `Reading photo ${s.photoRead.page} of ${s.photoRead.total}… ${s.photoRead.pct}%` : "Upload menu photos"}</b><small>Up to 5 photos of your printed menu</small></span>
            </label>
            <button type="button" className="ms-row" onClick={() => s.openModal("rawText")}><span className="ms-ico"><Clipboard /></span><span><b>Paste menu text</b><small>We sort it into dishes and prices</small></span></button>
            <select id="sampleSelect" className="ms-field" value="" onChange={e => s.loadSampleMenu(e.target.value)} aria-label="Start from a sample menu">
              <option value="" disabled>Start from a sample menu&hellip;</option>
              <option value="veg_starters">Veg Starters</option>
              <option value="indian_main">Indian Main Course</option>
              <option value="hongkong_chinese">Hong Kong Chinese</option>
              <option value="editorial_bistro">Salads &amp; Burgers</option>
            </select>
          </div>
        </div>
      </div>

      {/* STYLE */}
      <div className={pane("style")} id="ms-p-style" role="tabpanel">
        {!onlineOnly && <div className="ms-grp">
          <span className="ms-lab">Menu design</span>
          <div className="ms-tpls" id="msTemplates">
            {MENU_TEMPLATES.map(([k, n, d, bg, fg]) => (
              <button key={k} type="button" data-tpl={k} aria-pressed={m.template === k ? "true" : "false"} className={"ms-tpl" + (m.template === k ? " sel" : "")}
                onClick={() => s.setMenuTemplate(k)}><TemplateThumb bg={bg} fg={fg} /><b>{n}</b><small>{d}</small></button>
            ))}
          </div>
        </div>}
        <MenuColours />
      </div>

      {/* LAYOUT */}
      <div className={pane("layout")} id="ms-p-layout" role="tabpanel">
        {!onlineOnly && <div className="ms-grp">
          <span className="ms-lab">Columns</span>
          <div className="ms-seg">
            {[1, 2, 3, 4].map(i => <button key={i} type="button" id={"btnCol" + i} {...press(m.columns === i)} onClick={() => s.setMenu({ columns: i })}>{i}</button>)}
          </div>
        </div>}
        <div className="ms-grp">
          <span className="ms-lab">Prices</span>
          <select id="menuCurrencySelect" value={m.currency} onChange={e => s.setMenu({ currency: e.target.value })} className="ms-field" aria-label="Currency">
            <option value="Rs. ">Rs. (Rupees)</option>
            <option value="/-">100/- style</option>
            <option value="₹">₹ symbol</option>
            <option value="$">$ (USD)</option>
            <option value="€">€ (EUR)</option>
            <option value="£">£ (GBP)</option>
          </select>
          {!onlineOnly && <div className="ms-seg" style={{ marginTop: ".6rem" }}>
            {[["dots", "Dotted ...."], ["pill", "Pill"], ["clean", "Plain"]].map(([v, l]) => (
              <button key={v} type="button" data-price={v} {...press(m.priceStyle === v)} onClick={() => s.setMenu({ priceStyle: v })}>{l}</button>
            ))}
          </div>}
        </div>
      </div>

      {/* BUSINESS DETAILS: shop details and links (the online menu QR lives in the dashboard) */}
      <div className={pane("qr")} id="ms-p-qr" role="tabpanel">
        {/* SHOP ADDRESS & DETAILS */}
        <div className="ms-grp">
          <span className="ms-lab">Shop address &amp; details</span>
          <div className="ms-stack">
            {shopField("textarea", "shopAddress", "address", "Shop address, e.g. 42 MG Road, Indiranagar, Bengaluru 560038", "Shop address", { rows: 2 })}
            {shopField("input", "shopPhone", "phone", "Phone, e.g. +91 98765 43210", "Phone number", { type: "tel" })}
            {shopField("input", "shopHours", "hours", "Opening hours, e.g. 11 am – 11 pm, all days", "Opening hours", { type: "text" })}
            {shopField("input", "shopExtra", "extra", "Other details, e.g. Free home delivery · Instagram @yourshop", "Other details", { type: "text" })}
          </div>
          <p className="ms-hint">{onlineOnly ? "Shown under \"Visit us\" at the bottom of your online menu." : "Shown at the bottom of your menu board."}</p>
        </div>

        {/* LINKS (on the page customers open when they scan the online menu QR) */}
        <div className="ms-grp">
          <span className="ms-lab">Your links</span>
          <div className="ms-stack">
            {shopField("input", "shopInstagram", "instagram", "Instagram, e.g. @yourshop", "Instagram", { type: "text" })}
            {shopField("input", "shopFacebook", "facebook", "Facebook page link or name", "Facebook", { type: "text" })}
            {shopField("input", "shopWhatsapp", "whatsapp", "WhatsApp number, e.g. +91 98765 43210", "WhatsApp number", { type: "tel" })}
            {shopField("input", "shopWebsite", "website", "Website, e.g. yourshop.com", "Website", { type: "url" })}
          </div>
          <p className="ms-hint">Customers who scan your online menu QR (from your dashboard) see these buttons, plus View Menu, Call and Maps. Leave any blank to hide it.</p>
        </div>
      </div>

      {/* DETAILS */}
      <div className={pane("details")} id="ms-p-details" role="tabpanel">
        <div className="ms-grp">
          <span className="ms-lab">Show on the board</span>
          {toggle("toggleShowLogo", "showLogo", "Your logo", "At the top of the menu")}
          {toggle("toggleVegBadges", "showVegBadges", "Veg / non-veg marks", "Green and red dots")}
          {toggle("toggleShowDesc", "showDesc", "Dish descriptions", "Ingredients under each dish")}
          {toggle("toggleShowDietary", "showDietary", "Recipe tips", "How each dish is made")}
          {toggle("toggleShowFooter", "showFooter", "Shop address & details", "Strip at the bottom (fill it in under Business details)")}
        </div>
        <div className="ms-grp">
          <label className="ms-lab" htmlFor="menuHeaderSubtext">Announcement line</label>
          <input type="text" id="menuHeaderSubtext" className="ms-field" value={m.headerSubtext} placeholder="e.g. Party orders welcome"
            onChange={e => s.setMenu({ headerSubtext: e.target.value })} />
        </div>
      </div>
    </aside>
    </>
  );
  // On tablets/phones the sheet lives in <body>, so no animated page wrapper can move it
  return sheet ? createPortal(body, document.body) : body;
}

export function DownloadItem({ id, Icon, title, sub, onClick, hidden }) {
  return (
    <button type="button" id={id} className={"dl-item" + (hidden ? " hidden" : "")} onClick={onClick}>
      <span className="ms-ico"><Icon /></span><span><b>{title}</b><small>{sub}</small></span>
    </button>
  );
}

// The live board at its real (export) size, scaled to fit the space it is given.
// manual = allow the −/+ zoom from the store; otherwise it always fits.
export function BoardStage({ manual = false, stageClass = "ms-stage" }) {
  const stageRef = useRef(null);
  const fit = useFitZoom(stageRef);
  const mode = useStudio(s => s.menuZoomMode);
  const menuZoom = useStudio(s => s.menuZoom);
  const exporting = useStudio(s => s.boardExporting);
  const zoom = exporting ? 100 : manual && mode === "manual" ? menuZoom : fit;
  return (
    <div className={stageClass} ref={stageRef}>
      <div id="menuZoom" style={{ zoom: zoom / 100 }}>
        {/* WRAPPER TARGET FOR EXPORT AND DISPLAY */}
        <div id="menuBoardWrapper" style={{ width: BOARD_WIDTH }}><MenuBoard /></div>
      </div>
    </div>
  );
}

function ZoomTools() {
  const mode = useStudio(s => s.menuZoomMode);
  const menuZoom = useStudio(s => s.menuZoom);
  const setMenuZoom = useStudio(s => s.setMenuZoom);
  // "fit" shows the real fitted percentage, read from the board on screen
  const [shown, setShown] = useState(100);
  useEffect(() => {
    const el = document.getElementById("menuZoom");
    if (!el) return;
    const read = () => setShown(Math.round(parseFloat(el.style.zoom || 1) * 100));
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { attributes: true, attributeFilter: ["style"] });
    return () => mo.disconnect();
  }, []);
  const cur = mode === "manual" ? menuZoom : shown;
  return (
    <div className="ms-zoom" role="group" aria-label="Zoom">
      <button type="button" onClick={() => setMenuZoom(-10, cur)} aria-label="Zoom out">&minus;</button>
      <span id="menuZoomVal" aria-live="polite">{cur}%</span>
      <button type="button" onClick={() => setMenuZoom(10, cur)} aria-label="Zoom in">+</button>
      <button type="button" className={"ms-fit" + (mode === "fit" ? " on" : "")} onClick={() => setMenuZoom(0)} aria-pressed={mode === "fit" ? "true" : "false"}>Fit</button>
    </div>
  );
}

// MENU BOARD STUDIO: tools rail + panel + big live canvas (laptop); canvas + bottom dock + sheet (tablet/phone)
export default function TabMenu() {
  const def = STEP_DEFS.menu;
  const onlineOnly = useOnlineOnly();
  const isDesk = useMediaQuery("(min-width: 1024px)");
  const msTab = useStudio(s => s.msTab);
  const setMsTab = useStudio(s => s.setMsTab);
  const [sheetOpen, setSheetOpen] = useState(false);
  const closeSheet = useCallback(() => setSheetOpen(false), []);

  useEffect(() => { if (isDesk) setSheetOpen(false); }, [isDesk]);

  const pick = key => {
    if (isDesk) { setMsTab(key); return; }
    if (sheetOpen && key === msTab) { setSheetOpen(false); return; }
    setMsTab(key);
    setSheetOpen(true);
  };
  const tabs = cls => TOOL_TABS.filter(([key]) => !(onlineOnly && PRINT_ONLY_TABS.includes(key))).map(([key, Icon, label]) => (
    <button key={key} type="button" className={cls} role="tab" aria-selected={(onlineOnly && PRINT_ONLY_TABS.includes(msTab) ? "style" : msTab) === key && (isDesk || sheetOpen) ? "true" : "false"}
      aria-controls="msPanel" data-p={key} onClick={() => pick(key)}><Icon aria-hidden="true" /><span>{label}</span></button>
  ));

  return (
    <div id="tab-menu" className="animate-fade-in">
      <div className="ms-head no-print">
        <div className="ms-head-txt">
          <Eyebrow />
          <h1 id="menuTitle" className="display page-title"><PosterTitle text={def.title} /></h1>
          <p id="menuSub" className="q-sub">{onlineOnly ? "Edit dishes and prices in the Dishes tab. The phone shows your online menu." : def.sub}</p>
        </div>
        {!onlineOnly && <div className="ms-head-tools">
          <ZoomTools />
          <button type="button" className="ms-btn" onClick={toggleFullScreenBoard}><Maximize2 />Full screen</button>
        </div>}
      </div>

      <div className="ms-work">
        {isDesk && <nav className="ms-rail no-print" role="tablist" aria-label="Menu tools">{tabs("ms-rail-btn")}</nav>}
        <SettingsPanel sheet={!isDesk} open={isDesk || sheetOpen} onClose={closeSheet} />
        <section className={"ms-canvas" + (onlineOnly ? " is-phone" : "")} aria-label={onlineOnly ? "Live preview of your online menu" : "Live preview of your menu board"}>
          {onlineOnly ? <PhonePreview /> : <BoardStage manual />}
        </section>
      </div>

      {!isDesk && createPortal(<nav className="ms-dock no-print" role="tablist" aria-label="Menu tools">{tabs("ms-dock-btn")}</nav>, document.body)}
    </div>
  );
}
