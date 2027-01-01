// Small real pictures of every menu design, drawn with the owner's own dishes, logo and name.
// Used on the "Pick your menu style" page and in the menu editor's Style tab.
import { useMemo, useRef } from "react";
import { useStudio, DEFAULT_COLUMNS } from "../store.js";
import { MenuBoardPreview } from "./MenuBoard.jsx";
import { useFitZoom, BOARD_WIDTH } from "./ui.jsx";

// [key saved in the menu, name, short description]
export const MENU_TEMPLATES = [
  ["infographic", "Colour band", "Bold band with your name on top"],
  ["photorow", "Soft labels", "Light paper, rounded labels"],
  ["chinese", "Big menu", "Fits many dishes"],
  ["editorial", "Simple", "Clean and easy to read"],
  ["luxe", "Elegant", "Dark with a fine frame"],
  ["chalkboard", "Chalkboard", "Handwritten look"],
  ["tv", "TV screen", "Wide, for a display"]
];

const noop = () => {};

// At most this many dishes, for a small picture that only shows the top of the menu
function firstDishes(categories, max) {
  const out = [];
  for (const c of categories) {
    if (max <= 0) break;
    out.push({ ...c, items: c.items.slice(0, max) });
    max -= c.items.length;
  }
  return out;
}

// The live studio state, drawn with each design (read-only)
export function useStyleStates(maxDishes = Infinity) {
  const menu = useStudio(s => s.menu);
  const brand = useStudio(s => s.brand);
  const selectedLogo = useStudio(s => s.selectedLogo);
  const myLogo = useStudio(s => s.myLogo);
  return useMemo(() => {
    const categories = firstDishes(menu.categories, maxDishes);
    return MENU_TEMPLATES.map(([k]) => ({
      menu: { ...menu, categories, template: k, columns: DEFAULT_COLUMNS[k] || 2 },
      brand, selectedLogo, myLogo,
      updateItem: noop, updateCatName: noop, setMenu: noop
    }));
  }, [menu, brand, selectedLogo, myLogo, maxDishes]);
}

// A board scaled to the width of its box
export function ScaledBoard({ state, className, min = 5 }) {
  const ref = useRef(null);
  const zoom = useFitZoom(ref, BOARD_WIDTH, min);
  return (
    <div className={className} ref={ref} aria-hidden="true">
      <div style={{ zoom: zoom / 100, width: BOARD_WIDTH }}><MenuBoardPreview state={state} /></div>
    </div>
  );
}

// The picker in the editor's Style tab: the top part of every design
export function StylePicker() {
  const current = useStudio(s => s.menu.template);
  const setMenuTemplate = useStudio(s => s.setMenuTemplate);
  const states = useStyleStates(12);
  return (
    <div className="ms-tpls" id="msTemplates">
      {MENU_TEMPLATES.map(([k, name, desc], i) => (
        <button key={k} type="button" data-tpl={k} aria-pressed={current === k ? "true" : "false"} className={"ms-tpl" + (current === k ? " sel" : "")}
          onClick={() => setMenuTemplate(k)}>
          <ScaledBoard state={states[i]} className={"ms-th" + (k === "tv" ? " wide" : "")} /><b>{name}</b><small>{desc}</small>
        </button>
      ))}
    </div>
  );
}
