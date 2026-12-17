// Page opened by the drawing service (renderer/server.mjs), never by people.
// window.drawDesign(design) draws one checked design and says where it is on the page, so a picture can be taken of it.
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import "../studio/styles.css";
import "../studio/tailwind.css";
import "../studio/theme-dmenus.css";
import "./render.css";
import { MenuBoardPreview } from "../studio/components/MenuBoard.jsx";
import { DEFAULT_COLUMNS } from "../studio/store.js";
import { BOARD_WIDTH } from "../studio/components/ui.jsx";
import { variantSVG } from "../shared/brand.js";

const noop = () => {};
const root = createRoot(document.getElementById("root"));
const twoFrames = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

const MENU_LOOK = {
  priceStyle: "dots", colorMode: "template", customColor: "", photoStyle: "auto",
  showLogo: true, showVegBadges: true, showDesc: true, showDietary: true, showFooter: true
};
const SHOP = { address: "", phone: "", hours: "", extra: "", locQr: false, mapLink: "", coords: "", menuQr: false, menuLink: "" };

// Some logos bend text along a named curve. With several logos on one page each needs its own names.
const uniqueIds = (svg, n) => svg.replace(/\bid="([\w-]+)"/g, `id="$1-${n}"`).replace(/(href="#|url\(#)([\w-]+)/g, `$1$2-${n}`);

function Design({ d }) {
  if (d.type === "logo") {
    const svg = variantSVG(d.logo.style, d.logo.variant, d.logo.seed, d.brand);
    return <div id="design" className="rd-logo" style={{ width: d.size, height: d.size }} dangerouslySetInnerHTML={{ __html: svg }} />;
  }
  if (d.type === "logosheet") {
    return (
      <div id="design" className="rd-sheet">
        {d.options.map((o, i) => (
          <figure key={i}>
            <div className="rd-logo" dangerouslySetInnerHTML={{ __html: uniqueIds(variantSVG(o.style, o.variant, o.seed, d.brand), i) }} />
            <figcaption>{i + 1}</figcaption>
          </figure>
        ))}
      </div>
    );
  }
  const menu = {
    ...MENU_LOOK, ...d.menu, showVegBadges: d.menu.vegBadges,
    columns: d.menu.columns || DEFAULT_COLUMNS[d.menu.template],
    headerSubtext: d.brand.tagline,
    shop: { ...SHOP, ...d.menu.shop },
    categories: d.menu.categories.map((c, k) => ({ ...c, items: c.items.map((it, i) => ({ ...it, uid: k + "-" + i })) }))
  };
  const selectedLogo = { kind: "variant", b: d.logo.style, v: d.logo.variant, seed: d.logo.seed };
  return (
    <div id="design" style={{ width: BOARD_WIDTH }}>
      <MenuBoardPreview state={{ brand: d.brand, menu, selectedLogo, myLogo: null, updateItem: noop, updateCatName: noop, setMenu: noop }} />
    </div>
  );
}

// Long restaurant names and slogans are made smaller until they fit inside the logo, instead of being cut off.
const LOGO_ROOM = 420, BANNER_ROOM = 250, CURVE_ROOM = 420, INITIALS_ROOM = 160;      // the logo is 500 wide; the emblem's banner is 280 to 300
function fitLogoText() {
  for (const t of document.querySelectorAll('#design svg[viewBox="0 0 500 500"] text')) {
    const pill = t.previousElementSibling?.matches('rect[rx="13"]') ? t.previousElementSibling : null;
    const room = t.querySelector("textPath") ? CURVE_ROOM : t.getAttribute("font-size") === "86" ? INITIALS_ROOM : t.getAttribute("x") === "0" ? BANNER_ROOM : pill ? LOGO_ROOM - 30 : LOGO_ROOM;
    const long = t.getComputedTextLength();
    if (long > room) {
      for (const a of ["font-size", "letter-spacing"]) if (t.hasAttribute(a)) t.setAttribute(a, parseFloat(t.getAttribute(a)) * room / long);
    }
    const width = Math.min(long, room) + 30;
    if (pill && width > 180) { pill.setAttribute("x", 250 - width / 2); pill.setAttribute("width", width); }
  }
}

window.drawDesign = async (d) => {
  flushSync(() => root.render(<Design key={Math.random()} d={d} />));
  await twoFrames();                     // the browser now knows which fonts and photos it needs
  await document.fonts.ready;
  await Promise.all([...document.images].map(i => i.complete ? null : new Promise(r => { i.onload = i.onerror = r; })));
  fitLogoText();
  await twoFrames();
  const b = document.getElementById("design").getBoundingClientRect();
  const fonts = [...document.fonts];
  return {
    x: b.x + window.scrollX, y: b.y + window.scrollY, width: b.width, height: b.height,
    fontsOk: fonts.length > 0 && !fonts.some(f => f.status === "error")
  };
};
