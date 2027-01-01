import { useBoardKit, Editable, Logo, Announcement, DishLine, DishText, ShopFooter } from "./parts.jsx";

// SIMPLE: white space and type only. Section names stand in the left margin, dishes to their right
const LOOK = { paper: "#fbfcfd", ink: "#15181d", soft: "#626a75", dark: "#15181d", accent: "#2546b8" };

export default function Simple() {
  const kit = useBoardKit(LOOK, 3);
  const { menu, brand, edit, root } = kit;
  return (
    <div {...root} className="menu-board-container mbx mbx-simple">
      <div className="inside">
        <div className="top">
          <div className="top-text">
            <Editable as="h1" value={brand.name} />
            <Editable as="p" className="tag" value={brand.tagline} />
            <Announcement kit={kit} className="note" />
          </div>
          {menu.showLogo && <Logo className="mark" />}
        </div>
        {menu.categories.map((cat, ci) => (
          <section key={ci}>
            <Editable as="h2" value={cat.name} onCommit={edit.section(ci)} />
            <div className="dishes">
              {cat.items.map((item, ii) => (
                <div key={item.uid} className="dish">
                  <DishLine kit={kit} item={item} ci={ci} ii={ii} />
                  <DishText kit={kit} item={item} ci={ci} ii={ii} />
                </div>
              ))}
            </div>
          </section>
        ))}
        <ShopFooter />
      </div>
    </div>
  );
}
