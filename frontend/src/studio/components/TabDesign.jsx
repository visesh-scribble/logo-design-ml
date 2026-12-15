import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Palette, Shapes, PenLine, X, Image as ImageIcon } from "lucide-react";
import { useMediaQuery, PosterTitle } from "./ui.jsx";
import { useStudio } from "../store.js";
import { STEP_DEFS } from "../steps.js";
import { BASE_LOGOS } from "../../shared/logos.js";
import { PALETTES, presetSVG, stripNum, interpretStyleWords, readImageFile, paletteFromImage } from "../../shared/brand.js";
import { Eyebrow } from "./WizardFooter.jsx";
import { UnderstoodChips, useDrop } from "./TabMyLogo.jsx";

// One logo style shown big. Arrows, ← → keys or a swipe move between the 7; "Use this style" picks it.
function StylePreview({ i, brand, selected, onClose, onMove, onUse }) {
  const closeRef = useRef(null);
  const touchX = useRef(null);
  const handlers = useRef({ onClose, onMove });
  handlers.current = { onClose, onMove };
  useEffect(() => {
    const onKey = e => {
      if (e.key === "Escape") handlers.current.onClose();
      if (e.key === "ArrowLeft") handlers.current.onMove(-1);
      if (e.key === "ArrowRight") handlers.current.onMove(1);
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
  }, []);

  const name = stripNum(BASE_LOGOS[i].title);
  return createPortal(
    <div className="mst-full" role="dialog" aria-modal="true" aria-label={name + " logo style"}>
      <div className="mst-full-bar">
        <div><b>{name}</b><small>{i + 1} of {BASE_LOGOS.length}{selected ? " · Chosen" : ""}</small></div>
        <button ref={closeRef} type="button" className="scm-close" onClick={onClose} aria-label="Close"><X /></button>
      </div>
      <div className="mst-full-body"
        onTouchStart={e => { touchX.current = e.touches[0].clientX; }}
        onTouchEnd={e => {
          if (touchX.current == null) return;
          const dx = e.changedTouches[0].clientX - touchX.current;
          touchX.current = null;
          if (Math.abs(dx) > 40) onMove(dx < 0 ? 1 : -1);
        }}>
        <div className="v-full-art" dangerouslySetInnerHTML={{ __html: presetSVG(i, brand) }} />
      </div>
      <div className="mst-full-foot">
        <button type="button" className="mst-nav" onClick={() => onMove(-1)} aria-label="Previous style">&#8249;</button>
        <button type="button" className="btn-next" onClick={onUse}>Use this style</button>
        <button type="button" className="mst-nav" onClick={() => onMove(1)} aria-label="Next style">&#8250;</button>
      </div>
    </div>,
    document.body
  );
}

// The logo style cards (name only). On phones they are one row you swipe sideways, with dots under it.
// Clicking a card picks it and opens it big in a pop-up.
function StyleCards({ shownStyle, onPick, onUse, brand }) {
  const phone = useMediaQuery("(max-width: 640px)");
  const rowRef = useRef(null);
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(null);          // index of the style shown in the pop-up
  const n = BASE_LOGOS.length;

  const cardAt = i => rowRef.current?.children[i];
  const centre = (i, smooth = true) => {
    const row = rowRef.current, card = cardAt(i);
    if (!row || !card) return;
    row.scrollTo({ left: card.offsetLeft - (row.clientWidth - card.offsetWidth) / 2, behavior: smooth ? "smooth" : "auto" });
  };
  const onScroll = () => {
    const row = rowRef.current;
    if (!row) return;
    const mid = row.scrollLeft + row.clientWidth / 2;
    let best = 0, dist = Infinity;
    Array.from(row.children).forEach((c, i) => {
      const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid);
      if (d < dist) { dist = d; best = i; }
    });
    setActive(best);
  };
  // Phones: open on the chosen style, and bring a style into view when it gets picked
  useEffect(() => { if (phone && shownStyle != null) centre(shownStyle, false); }, [phone]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (phone && shownStyle != null) centre(shownStyle); }, [shownStyle]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div ref={rowRef} className={"dz-styles" + (phone ? " dz-swipe" : "")} role="radiogroup" aria-labelledby="dzStyles" onScroll={phone ? onScroll : undefined}>
        {BASE_LOGOS.map((t, i) => {
          const on = shownStyle === i;
          return (
            <button key={i} type="button" role="radio" aria-checked={on ? "true" : "false"} onClick={() => { onPick(i); setOpen(i); }}
              className={"style-card" + (on ? " selected" : "")}>
              <div className="style-card-art" dangerouslySetInnerHTML={{ __html: presetSVG(i, brand) }} />
              <div><span className="style-card-title">{stripNum(t.title)}</span></div>
              <span className="style-card-check" aria-hidden="true">{on ? "✓" : ""}</span>
            </button>
          );
        })}
      </div>
      {phone && (
        <div className="dz-dots" aria-hidden="true">
          {BASE_LOGOS.map((_, i) => <button key={i} type="button" tabIndex={-1} className={i === active ? "on" : ""} onClick={() => centre(i)} />)}
        </div>
      )}
      {open !== null && (
        <StylePreview i={open} brand={brand} selected={shownStyle === open}
          onClose={() => setOpen(null)}
          onMove={d => setOpen(o => (o + d + n) % n)}
          onUse={() => { const i = open; setOpen(null); onUse(i); }} />
      )}
    </>
  );
}

// "A logo you like" (optional): its colours become a colour theme, and it goes in the design brief
function RefDrop() {
  const ref = useStudio(s => s.reference);
  const setReference = useStudio(s => s.setReference);
  const setPalette = useStudio(s => s.setPalette);
  const paletteManual = useStudio(s => s.paletteManual);
  const [msg, setMsg] = useState("");
  const onFile = file => {
    setMsg("");
    if (!file) return;
    readImageFile(file).then(({ dataUrl }) => {
      setReference({ image: dataUrl, palette: null });
      return paletteFromImage(dataUrl).then(pal => {
        setReference({ palette: pal });
        if (pal && !paletteManual) setPalette(pal.primary, pal.bg, pal.accent, false);
      });
    }).catch(e => setMsg(e.message));
  };
  const [over, dropProps] = useDrop(onFile);
  return (
    <div className="dz-ref">
      <label id="refDrop" htmlFor="refFile" {...dropProps} className={"ref-drop ref-drop-sm" + (over ? " over" : "") + (ref.image ? " has" : "")}>
        <input id="refFile" type="file" accept="image/*" className="hidden" onChange={e => { onFile(e.target.files && e.target.files[0]); e.target.value = ""; }} />
        {ref.image ? (
          <>
            <img src={ref.image} alt="A logo you like" />
            <span className="ref-drop-note">Click to change</span>
          </>
        ) : (
          <span className="ref-drop-empty">
            <ImageIcon className="w-6 h-6" aria-hidden="true" />
            <b>Upload a logo you like</b>
            <small>Click or drag a picture. We use its colours.</small>
          </span>
        )}
      </label>
      {ref.image && <button type="button" className="ref-remove" onClick={() => setReference({ image: null, palette: null })}>Remove picture</button>}
      {msg && <p className="form-err" role="alert">{msg}</p>}
    </div>
  );
}

// "CHOOSE YOUR LOGO": colour theme + sample logo styles + describe your own style, on one screen.
// Without a logo goal it is only the colour theme (used on the menu).
export default function TabDesign() {
  const s = useStudio();
  const def = STEP_DEFS.design;
  const logo = s.goals.logo;
  const ref = logo && s.reference.image ? s.reference : null;   // a logo they like, uploaded below
  const b = s.brand;
  const same = (p, bg) => p.toLowerCase() === String(b.primaryColor).toLowerCase() && bg.toLowerCase() === String(b.bgColor).toLowerCase();
  // Colours that match no ready-made theme = the owner's own (Custom tile shows as picked)
  const isCustom = !PALETTES.some(([p, bg]) => same(p, bg)) && !(ref && ref.palette && same(ref.palette.primary, ref.palette.bg));
  // A style the typed words point to (shown as a hint until a card is clicked)
  const words = interpretStyleWords(s.styleText);
  const shownStyle = s.styleManual ? s.selectedStyles[0] : (words.style ?? s.selectedStyles[0]);

  const swatch = (key, primary, bg, accent, title) => (
    <button key={key} type="button" className={"pal" + (same(primary, bg) ? " on" : "")} title={title} aria-pressed={same(primary, bg)}
      onClick={() => s.setPalette(primary, bg, accent)}>
      <span className="pal-sw" style={{ background: primary }} />
      <span className="pal-name">{title}</span>
    </button>
  );

  return (
    <div id="tab-design" className="animate-fade-in">
      <div className="page-head">
        <Eyebrow />
        <h1 className="display page-title"><PosterTitle text={logo ? def.title : "Choose your colours"} /></h1>
        <p className="q-sub">{logo ? def.sub : "These colours are used on your menu."}</p>
      </div>

      <section className="dz-sec" aria-labelledby="dzColours">
        <div className="dz-head"><span className="dz-ico"><Palette /></span><h2 id="dzColours">Colour theme</h2></div>
        <div className="pal-grid">
          {ref && ref.palette && swatch("ref", ref.palette.primary, ref.palette.bg, ref.palette.accent, "From your reference")}
          {PALETTES.map(([p, bg, a, t]) => swatch(p, p, bg, a, t))}
          {/* Custom: main colour + background colour, picked separately */}
          <div className={"pal pal-custom pal-custom2" + (isCustom ? " on" : "")} title="Pick your own colours">
            <label className="pc-pick">
              <input type="color" value={b.primaryColor} onChange={e => s.setCustomColor(e.target.value)} aria-label="Your own main colour" />
              <span>Main</span>
            </label>
            <label className="pc-pick">
              <input type="color" value={b.bgColor} onChange={e => s.setCustomBg(e.target.value)} aria-label="Your own background colour" />
              <span>Background</span>
            </label>
            <span className="pal-name">Custom color</span>
          </div>
        </div>
      </section>

      {logo && (
        <section className="dz-sec" aria-labelledby="dzStyles">
          <div className="dz-head"><span className="dz-ico"><Shapes /></span><h2 id="dzStyles">Logo style</h2>
            <span className="dz-note">Pick one, or describe it below</span></div>
          {/* "Use this style" in the pop-up picks the style and moves on to the logos (no separate Next button here) */}
          <StyleCards shownStyle={shownStyle} onPick={s.pickStyle} onUse={i => { s.pickStyle(i); s.nextStep(); }} brand={b} />
        </section>
      )}

      {logo && (
        <section className="dz-sec" aria-labelledby="dzOwn">
          <div className="dz-head"><span className="dz-ico"><PenLine /></span><h2 id="dzOwn">Describe your style, or share a logo you like</h2>
            <span className="dz-note">Optional</span></div>
          <div className="dz-own-grid">
            <RefDrop />
            <div>
              <textarea id="styleText" rows={4} className="ms-field" value={s.styleText} onChange={e => s.setStyleText(e.target.value)}
                placeholder="e.g. Round badge, gold on black, chef hat, elegant script" aria-labelledby="dzOwn" />
              <UnderstoodChips text={s.styleText} palette={ref && ref.palette} />
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
