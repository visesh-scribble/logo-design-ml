import { useBoardKit, Editable, Symbol, Logo, Announcement, Sections, ShopFooter } from "./parts.jsx";

// ELEGANT: dark paper in a fine double frame; the logo (or the restaurant's symbol) sits on the top of the frame
const LOOK = { paper: "#17130f", ink: "#f5eee1", soft: "#b9ad9a", dark: "#17130f", accent: "#d6b678" };

export default function Elegant() {
  const kit = useBoardKit(LOOK, 3);
  const { menu, brand, c, root } = kit;
  return (
    <div {...root} className="menu-board-container mbx mbx-elegant">
      <div className="frame"><div className="frame-in">
        {menu.showLogo
          ? <Logo className="crest" />
          : <div className="crest plain"><Symbol name={brand.icon} colour={c.accentText} /></div>}
        <div className="top">
          <Editable as="h1" value={brand.name} />
          <Editable as="p" className="tag" value={brand.tagline} />
          <Announcement kit={kit} className="note" />
        </div>
        <Sections kit={kit} title={h => <div className="sec-title"><i />{h}<i /></div>} />
        <ShopFooter />
      </div></div>
    </div>
  );
}
