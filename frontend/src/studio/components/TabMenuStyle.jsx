import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, Maximize2, Check } from "lucide-react";
import { useStudio, DEFAULT_COLUMNS } from "../store.js";
import { STEP_DEFS } from "../steps.js";
import { Eyebrow } from "./WizardFooter.jsx";
import { MenuBoardPreview } from "./MenuBoard.jsx";
import { MENU_TEMPLATES } from "./TabMenu.jsx";
import { useFitZoom, BOARD_WIDTH, PosterTitle } from "./ui.jsx";

// "PICK YOUR MENU STYLE": every menu design drawn with the owner's own dishes, logo and name, on one page.
// Tap a design to see it full screen, then "Use this style" opens the editor with it.

const noop = () => {};

// The live studio state, drawn with another design (read-only preview)
function useStyleStates() {
  const menu = useStudio(s => s.menu);
  const brand = useStudio(s => s.brand);
  const selectedLogo = useStudio(s => s.selectedLogo);
  const myLogo = useStudio(s => s.myLogo);
  return useMemo(() => MENU_TEMPLATES.map(([k]) => ({
    menu: { ...menu, template: k, columns: DEFAULT_COLUMNS[k] || 2 },
    brand, selectedLogo, myLogo,
    updateItem: noop, updateCatName: noop, setMenu: noop
  })), [menu, brand, selectedLogo, myLogo]);
}

// A board scaled to the width of its box
function ScaledBoard({ state, className, min = 5 }) {
  const ref = useRef(null);
  const zoom = useFitZoom(ref, BOARD_WIDTH, min);
  return (
    <div className={className} ref={ref} aria-hidden="true">
      <div style={{ zoom: zoom / 100, width: BOARD_WIDTH }}><MenuBoardPreview state={state} /></div>
    </div>
  );
}

// A whole board scaled down to fit inside its box (width and height), centred
function ContainBoard({ state, className }) {
  const box = useRef(null);
  const inner = useRef(null);
  const [zoom, setZoom] = useState(0.2);
  useLayoutEffect(() => {
    const b = box.current, i = inner.current;
    if (!b || !i) return;
    const last = { w: 0, ht: 0 };                  // box size at the previous measure
    const measure = () => {
      const h = i.scrollHeight;                    // board height at 100%
      const cs = getComputedStyle(b);
      const w = b.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const ht = b.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      if (w <= 0 || !h) return;
      const next = Math.min(w / BOARD_WIDTH, ht / h);
      const boxChanged = w !== last.w || ht !== last.ht;
      last.w = w; last.ht = ht;
      // Zooming re-wraps the board's text, which changes its height and so the zoom again, back and forth.
      // To settle: shrink whenever needed (so nothing is cut off), but grow only when the box itself got bigger,
      // never just because the smaller zoom made the text shorter.
      setZoom(z => (Math.abs(next - z) / z < 0.01 || (next > z && !boxChanged) ? z : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(b); ro.observe(i);
    return () => ro.disconnect();
  }, []);
  return (
    <div className={className} ref={box} aria-hidden="true">
      <div style={{ width: BOARD_WIDTH * zoom, height: "100%", display: "flex", alignItems: "center", margin: "0 auto" }}>
        <div style={{ zoom, width: BOARD_WIDTH, flex: "none" }}>
          <div ref={inner}><MenuBoardPreview state={state} /></div>
        </div>
      </div>
    </div>
  );
}

function FullScreen({ index, states, onClose, onUse, onMove }) {
  const closeRef = useRef(null);
  const [key, name, desc] = MENU_TEMPLATES[index];
  useEffect(() => {
    const onKey = e => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") onMove(-1);
      if (e.key === "ArrowRight") onMove(1);
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const prevFocus = document.activeElement;
    closeRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      prevFocus?.focus?.();
    };
  }, [onClose, onMove]);

  return createPortal(
    <div className="mst-full" role="dialog" aria-modal="true" aria-label={name + " menu design"}>
      <div className="mst-full-bar">
        <div><b>{name}</b><small>{desc} · {index + 1} of {MENU_TEMPLATES.length}</small></div>
        <button ref={closeRef} type="button" className="scm-close" onClick={onClose} aria-label="Close"><X /></button>
      </div>
      <div className="mst-full-body">
        <ScaledBoard key={key} state={states[index]} className="mst-full-board" min={10} />
      </div>
      <div className="mst-full-foot">
        <button type="button" className="mst-nav" onClick={() => onMove(-1)} aria-label="Previous design">&#8249;</button>
        <button type="button" className="btn-next" onClick={() => onUse(key)}>Use this style</button>
        <button type="button" className="mst-nav" onClick={() => onMove(1)} aria-label="Next design">&#8250;</button>
      </div>
    </div>,
    document.body
  );
}

export default function TabMenuStyle() {
  const def = STEP_DEFS.menustyle;
  const current = useStudio(s => s.menu.template);
  const chooseMenuStyle = useStudio(s => s.chooseMenuStyle);
  const states = useStyleStates();
  const [open, setOpen] = useState(null);          // index of the design shown full screen
  const n = MENU_TEMPLATES.length;
  const move = useMemo(() => d => setOpen(i => (i + d + n) % n), [n]);
  const close = useMemo(() => () => setOpen(null), []);

  return (
    <div id="tab-menustyle" className="animate-fade-in">
      <div className="page-head">
        <Eyebrow />
        <h1 className="display page-title"><PosterTitle text={def.title} /></h1>
        <p className="q-sub">{def.sub}</p>
      </div>

      <div className="mst-grid">
        {MENU_TEMPLATES.map(([key, name, desc], i) => (
          <figure key={key} className={"mst-tile" + (current === key ? " on" : "")}>
            {/* a div, not a <button>: some designs have a button drawn inside them */}
            <div role="button" tabIndex={0} className="mst-art-btn" onClick={() => setOpen(i)} aria-label={`See ${name} full screen`}
              onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(i); } }}>
              <ContainBoard state={states[i]} className="mst-art" />
              <span className="mst-zoom" aria-hidden="true"><Maximize2 /></span>
            </div>
            <figcaption>
              <span><b>{name}</b><small>{desc}</small></span>
              <button type="button" className="mst-use" onClick={() => chooseMenuStyle(key)}>
                {current === key ? <><Check aria-hidden="true" />Use</> : "Use"}
              </button>
            </figcaption>
          </figure>
        ))}
      </div>

      {open !== null && <FullScreen index={open} states={states} onClose={close} onMove={move} onUse={chooseMenuStyle} />}
    </div>
  );
}
