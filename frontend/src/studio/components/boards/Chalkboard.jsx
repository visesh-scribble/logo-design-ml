import { useBoardKit, Editable, Symbol, Logo, Announcement, Sections, ShopFooter } from "./parts.jsx";

// CHALKBOARD: handwriting on a green board, every section inside a wobbly chalk line
const LOOK = { paper: "#24352e", ink: "#f6f5ee", soft: "#c3cec5", dark: "#1a2722", accent: "#ffdf80" };

export default function Chalkboard() {
  const kit = useBoardKit(LOOK, 3);
  const { menu, brand, c, root } = kit;
  return (
    <div {...root} className="menu-board-container mbx mbx-chalk">
      <div className="inside">
        <div className="top">
          {menu.showLogo ? <Logo className="mark" /> : <div className="mark"><Symbol name={brand.icon} colour={c.accentText} /></div>}
          <Editable as="h1" value={brand.name} />
          <Editable as="p" className="tag" value={brand.tagline} />
          <Announcement kit={kit} className="note" />
        </div>
        <Sections kit={kit} title={h => <div className="sec-title">{h}</div>} />
        <ShopFooter />
      </div>
    </div>
  );
}
