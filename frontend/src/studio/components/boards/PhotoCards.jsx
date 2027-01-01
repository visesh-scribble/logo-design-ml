import { useBoardKit, Editable, Symbol, Logo, Photo, symbolPattern, Announcement, DishLine, DishText, ShopFooter } from "./parts.jsx";

// PHOTO CARDS: a solid band with the name, then big dish photos under each section (a section without any photos is a plain list)
const LOOK = { paper: "#ffffff", ink: "#1d2523", soft: "#5a6663", dark: "#1d2523", accent: "#0f4c4a" };

export default function PhotoCards() {
  const kit = useBoardKit(LOOK);
  const { menu, brand, c, edit, root } = kit;
  return (
    <div {...root} className="menu-board-container mbx mbx-cards">
      <div className="band" style={{ backgroundImage: symbolPattern(brand.icon, c.onAccent) }}>
        <div className="band-text">
          <Editable as="h1" value={brand.name} />
          <Editable as="p" className="tag" value={brand.tagline} />
          <Announcement kit={kit} className="note" />
        </div>
        {menu.showLogo ? <Logo className="band-logo" /> : <Symbol name={brand.icon} colour={c.onAccent} className="band-logo" />}
      </div>
      <div className="inside">
        {menu.categories.map((cat, ci) => (
          <section key={ci}>
            <Editable as="h2" value={cat.name} onCommit={edit.section(ci)} />
            <div className="tiles">
              {cat.items.map((item, ii) => (
                <div key={item.uid} className="tile">
                  {cat.items.some(it => it.photo) && <Photo kit={kit} item={item} />}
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
