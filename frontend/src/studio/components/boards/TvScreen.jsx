import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useStudio } from "../../store.js";
import { useBoardKit, Editable, Symbol, Logo, Photo, Announcement, Sections, ShopFooter, priceText, readable } from "./parts.jsx";

// TV SCREEN: fills a 16:9 screen and is read from across the room. A colour strip with the name on top,
// dishes in wide columns, and three large photos on the right when the menu has them.
// The text is made as large as fits. Sizes below are for a board 896 px wide; they grow with the board (full screen).
const LOOK = { paper: "#1c1b1e", ink: "#ffffff", soft: "#cfcdd2", dark: "#1c1b1e", accent: "#ffc81f" };
const WIDTH = 896, NAME = [54, 30], DISH = [30, 12], DISH_WITH_TEXT = 16;      // [largest, smallest]

// Three dishes with different photos, or none
function photoDishes(categories) {
  const seen = new Set(), picks = [];
  for (const item of categories.flatMap(c => c.items)) {
    if (!item.photo || seen.has(item.photo)) continue;
    seen.add(item.photo);
    picks.push(item);
    if (picks.length === 3) return picks;
  }
  return [];
}

// The largest size from a range that passes the test, in half pixels; the smallest one when none does
function largest([max, min], fits) {
  let lo = min * 2, hi = Math.floor(max * 2);
  if (hi <= lo) { fits(min); return min; }
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fits(mid / 2)) lo = mid; else hi = mid - 1;
  }
  fits(lo / 2);                       // leaves the board at the chosen size
  return lo / 2;
}

export default function TvScreen() {
  const base = useBoardKit(LOOK);
  const { menu, brand, c, root } = base;
  const exporting = useStudio(s => s.boardExporting);        // downloads show the board at 100%: measure again
  const photos = photoDishes(menu.categories);
  const columns = photos.length ? Math.max(1, base.columns - 1) : base.columns;      // the photos take one column

  // Descriptions are left out when they would make the dish names too small (worked out again for every change)
  const [tooLong, setTooLong] = useState(null);
  const showText = !(tooLong && tooLong.menu === menu && tooLong.brand === brand);
  const kit = { ...base, columns, tight: false, menu: showText ? menu : { ...menu, showDesc: false, showDietary: false } };

  const board = useRef(null), name = useRef(null), list = useRef(null);
  const fit = () => {
    const el = board.current, h1 = name.current?.firstChild, body = list.current, inner = body?.firstChild;
    if (!el || !h1 || !inner || !el.clientWidth) return;
    const full = document.fullscreenElement === el;
    const px = n => n / 16 + "em";                            // the board's own text size is 16 at 896 px wide
    el.style.fontSize = 16 * el.clientWidth / WIDTH + "px";
    const screen = full ? el.clientHeight : el.clientWidth * 9 / 16;
    el.style.minHeight = "0";
    el.style.height = screen + "px";

    h1.style.whiteSpace = "nowrap";
    largest(NAME, n => { name.current.style.fontSize = px(n); return h1.scrollWidth <= h1.clientWidth; });
    if (h1.scrollWidth > h1.clientWidth) h1.style.whiteSpace = "normal";       // very long: two lines

    // no larger than lets the veg mark, the longest word and its price stand side by side in a column
    const room = (photos.length ? 600 : 840) / columns - 24;
    const widest = Math.max(6, ...menu.categories.flatMap(k => k.items).map(i =>
      Math.max(...String(i.name || "").split(/\s+/).map(w => Math.min(16, w.length))) * 0.66 + priceText(menu, i).length * 0.6 + 2.4));
    const top = Math.max(DISH[1], Math.min(DISH[0], room / widest));
    const size = largest([top, DISH[1]], n => { body.style.fontSize = px(n); return inner.offsetHeight <= body.clientHeight; });
    const fits = inner.offsetHeight <= body.clientHeight;

    el.style.height = "";                                     // from here on it may grow, so nothing is ever cut off
    el.style.minHeight = screen + "px";
    const hasText = menu.showDesc || menu.showDietary;
    if (showText && hasText && (!fits || size < Math.min(top, DISH_WITH_TEXT))) setTooLong({ menu, brand });
  };
  const latest = useRef(fit);
  latest.current = fit;
  useLayoutEffect(() => { latest.current(); }, [menu, brand, showText, exporting]);
  useEffect(() => {
    const again = () => latest.current();
    let width = board.current.clientWidth;
    const ro = new ResizeObserver(() => { const w = board.current?.clientWidth; if (w && w !== width) { width = w; again(); } });
    ro.observe(board.current);
    document.fonts.ready.then(again);
    document.fonts.addEventListener("loadingdone", again);
    return () => { ro.disconnect(); document.fonts.removeEventListener("loadingdone", again); };
  }, []);

  // A picked colour paints the strip and the bars; prices then stay white, so they can always be read
  const style = { ...root.style, "--bar": readable(c.accent, c.paper, 1.6), "--price": menu.colorMode === "template" ? c.accent : c.ink };
  return (
    <div {...root} ref={board} style={style} className="menu-board-container mbx mbx-tv">
      <div className="strip">
        {menu.showLogo ? <Logo className="mark" /> : <div className="mark"><Symbol name={brand.icon} colour={c.onAccent} /></div>}
        <div className="name" ref={name}><Editable as="h1" value={brand.name} /></div>
        <div className="strip-text">
          <Editable as="p" className="tag" value={brand.tagline} />
          <Announcement kit={base} className="note" />
        </div>
      </div>
      <div className="screen">
        <div className="list" ref={list}><div>
          <Sections kit={kit} title={h => <div className="sec-title">{h}</div>} />
        </div></div>
        {photos.length > 0 && (
          <div className="show">
            {photos.map(item => (
              <div key={item.uid} className="shot">
                <Photo kit={kit} item={item} />
                <p><span>{item.name}</span><b>{priceText(menu, item)}</b></p>
              </div>
            ))}
          </div>
        )}
      </div>
      <ShopFooter />
    </div>
  );
}
