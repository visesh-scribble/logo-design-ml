import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, Maximize2, Check } from "lucide-react";
import { useStudio } from "../store.js";
import { STEP_DEFS } from "../steps.js";
import { Eyebrow } from "./WizardFooter.jsx";
import { MenuBoardPreview } from "./MenuBoard.jsx";
import { MENU_TEMPLATES, ScaledBoard, useStyleStates } from "./StylePreviews.jsx";
import { BOARD_WIDTH, PosterTitle } from "./ui.jsx";

// "PICK YOUR MENU STYLE": every menu design drawn with the owner's own dishes, logo and name, on one page.
// Tap a design to see it full screen, then "Use this style" opens the editor with it.

// A whole board scaled down to fit inside its box (width and height), centred.
// Scaled with transform, not zoom: the board is laid out once at full size, so its height never changes with the scale.
function ContainBoard({ state, className }) {
  const box = useRef(null);
  const board = useRef(null);
  const [fit, setFit] = useState({ scale: 0.2, x: 0, y: 0 });
  useLayoutEffect(() => {
    const b = box.current, i = board.current;
    if (!b || !i) return;
    const measure = () => {
      const pad = parseFloat(getComputedStyle(b).paddingLeft);
      const w = b.clientWidth - pad * 2, h = b.clientHeight - pad * 2, tall = i.offsetHeight;
      if (w <= 0 || h <= 0 || !tall) return;
      const scale = Math.min(w / BOARD_WIDTH, h / tall);
      setFit({ scale, x: pad + (w - BOARD_WIDTH * scale) / 2, y: pad + (h - tall * scale) / 2 });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(b); ro.observe(i);
    return () => ro.disconnect();
  }, []);
  return (
    <div className={className} ref={box} style={{ position: "relative" }} aria-hidden="true">
      <div ref={board} style={{ position: "absolute", left: 0, top: 0, width: BOARD_WIDTH, transformOrigin: "0 0", transform: `translate(${fit.x}px, ${fit.y}px) scale(${fit.scale})` }}>
        <MenuBoardPreview state={state} />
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
            {/* a div, not a <button>: a whole menu is drawn inside it */}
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
