import { useBoardKit, Editable, Symbol, Logo, Announcement, Sections, ShopFooter } from "./parts.jsx";

// PHOTO LIST: a round photo beside each dish, on light paper with a rounded colour label over every section
const LOOK = { paper: "#f7f3fa", ink: "#2a1b33", soft: "#6c5c75", dark: "#2a1b33", accent: "#6a2c83" };

export default function PhotoList() {
  const kit = useBoardKit(LOOK, 3);
  const { menu, brand, c, root } = kit;
  return (
    <div {...root} className="menu-board-container mbx mbx-list">
      <div className="inside">
        <div className="top">
          {menu.showLogo ? <Logo className="mark" /> : <div className="mark plain"><Symbol name={brand.icon} colour={c.onAccent} /></div>}
          <div className="top-text">
            <Editable as="h1" value={brand.name} />
            <Editable as="p" className="tag" value={brand.tagline} />
            <Announcement kit={kit} className="note" />
          </div>
        </div>
        <Sections kit={kit} photos title={h => <div className="sec-title">{h}</div>} />
      </div>
      <ShopFooter />
    </div>
  );
}
