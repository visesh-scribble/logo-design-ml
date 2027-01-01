import { useBoardKit, Editable, Symbol, Logo, Announcement, Sections, ShopFooter } from "./parts.jsx";

// BIG MENU: a takeaway flyer for long menus. Small even rows in columns, a solid bar over every section
const LOOK = { paper: "#fff4cc", ink: "#2b1712", soft: "#6f564a", dark: "#2b1712", accent: "#b01e23" };

export default function BigMenu() {
  const kit = useBoardKit(LOOK);
  const { menu, brand, c, root } = kit;
  return (
    <div {...root} className="menu-board-container mbx mbx-big">
      <div className="inside">
        <div className="top">
          {menu.showLogo ? <Logo className="mark" /> : <Symbol name={brand.icon} colour={c.accentText} className="mark" />}
          <div className="top-text">
            <Editable as="h1" value={brand.name} />
            <Editable as="p" className="tag" value={brand.tagline} />
            <Announcement kit={kit} className="note" />
          </div>
        </div>
        <Sections kit={kit} title={h => <div className="sec-title">{h}</div>} />
      </div>
      <ShopFooter />
    </div>
  );
}
