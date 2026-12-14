// Phone menu: what customers see after scanning the QR code. They add dishes to a cart and order to their table.
import { useEffect, useRef, useState } from "react";
import { Search, ShoppingCart } from "lucide-react";
import { CUISINE_PHOTOS as CUISINE_PHOTO, RESTAURANT_PHOTO, unsplash } from "../shared/photos.js";
import LinksPage from "./LinksPage.jsx";

// The first number in a price, as the server reads it: "Rs. 75" -> 75, "180/-" -> 180, no number -> 0
const num = p => { const m = String(p ?? "").replace(/,/g, "").match(/\d+(\.\d+)?/); return m ? parseFloat(m[0]) : 0; };
const hasPrice = it => num(it.price) > 0;
const STATUS_TEXT = { new: "Order received", preparing: "Being prepared 👨‍🍳", ready: "Ready! 🎉", done: "Served — enjoy your meal!", cancelled: "Your order was cancelled. Please ask staff." };

// Link name = hotel name, e.g. /spice-garden (or old /spice-garden.html) -> slug "spice-garden" (m.html = latest menu)
const SLUG = decodeURIComponent((location.pathname.split("/").filter(Boolean).pop() || "").replace(/\.html$/, ""));

// A photo for every dish: its own photo if it has one, else matched by the dish name, else the cuisine photo.
const DISH_PHOTOS = [
  [/soup|shorba|rasam/, "photo-1547592166-23ac45744acd"],
  [/momo|kothe|dim ?sum|dumpling/, "photo-1534422298391-e4f8c172dddb"],
  [/wonton/, "photo-1625220194771-7ebdea0b70b9"],
  [/garlic bread|bread roll|\bpav\b|\bbuns?\b/, "photo-1606491956689-2ea866880c84"],
  [/spring roll|\brolls?\b|wrap|frankie|kathi|burrito/, "photo-1626700051175-6818013e1d4f"],
  [/pasta|spaghetti|penne|tagliolini|pappardelle|risotto/, "photo-1563379926898-05f4575a45d8"],
  [/noodle|chow ?mein|hakka|ramen/, "photo-1585032226651-759b368d7246"],
  [/biryani|pulao/, "photo-1631515242808-497c3fbd3972"],
  [/fried rice|\brice\b/, "photo-1603133872878-684f208fb84b"],
  [/manchurian|chilli|chili|\b65\b|schezwan/, "photo-1604908176997-125f25cc6f3d"],
  [/paneer/, "photo-1588166524941-3bf61a9c41db"],
  [/tikka|tandoor|kebab|kabab|seekh/, "photo-1567188040759-fb8a883dc6d8"],
  [/chicken|lollipop|wings/, "photo-1532550907401-a500c9a57435"],
  [/fish|prawn|shrimp|seafood|crab|branzino|salmon/, "photo-1574484284002-952d92456975"],
  [/mutton|lamb|steak|beef|brisket|ossobuco|carpaccio/, "photo-1573225342350-16731dd9bf3d"],
  [/\bdal\b|curry|masala|kofta|korma|makhan|makhni|kadhai|kadai/, "photo-1596797038530-2c107229654b"],
  [/roti|naan|paratha|kulcha|chapati/, "photo-1567337710282-00832b415979"],
  [/thali|meal|combo|aloo|bhindi|sabzi|mixed veg/, "photo-1626777552726-4a6b54c97e46"],
  [/samosa|pakora|bhaji|vada|kachori/, "photo-1601050690597-df0568f70950"],
  [/idli|dosa|uttapam/, "photo-1589301760014-d929f3979dbc"],
  [/fries|chips|wedges|potato/, "photo-1573080496219-bb080dd4f877"],
  [/burger/, "photo-1568901346375-23c9450c58cd"],
  [/pizza/, "photo-1513104890138-7c749659a591"],
  [/sandwich|toast|tartine|brioche|bruschetta/, "photo-1619860860774-1e2e17343432"],
  [/salad|bowl|poke/, "photo-1512621776951-a57141f2eefd"],
  [/ice ?cream|gelato|kulfi|sundae|affogato/, "photo-1497034825429-c343d7c6a68f"],
  [/cake|pastry|brownie|cheesecake|tart|torta|babka|croissant|muffin/, "photo-1578985545062-69928b1d9587"],
  [/donut|doughnut|dessert|sweet|gulab|halwa|jamun|dolci/, "photo-1551024601-bec78aea704b"],
  [/pancake|waffle/, "photo-1567620905732-2d1ec7ab7445"],
  [/coffee|latte|cappuccino|espresso|cortado|mocha|pour-over|americano/, "photo-1509042239860-f550ce710b93"],
  [/\btea\b|\bchai\b/, "photo-1576092768241-dec231879fc3"],
  [/cocktail|mocktail|\bipa\b|beer|wine|brew|margarita/, "photo-1544145945-f90425340c7e"],
  [/juice|shake|smoothie|lassi|mojito|soda|lemonade|cola|drink|beverage/, "photo-1556679343-c7306c1976bc"],
  [/corn|cheese ball|nuggets|fritter|crispy/, "photo-1601050690117-94f5f6fa8bd7"]
];
function dishPhoto(it, cuisine) {
  if (it.photo) return it.photo;
  const t = String(it.name || "").toLowerCase() + " " + String(it.description || "").toLowerCase();
  const hit = DISH_PHOTOS.find(([re]) => re.test(String(it.name || "").toLowerCase())) || DISH_PHOTOS.find(([re]) => re.test(t));
  const id = hit ? hit[1] : (CUISINE_PHOTO[cuisine] || CUISINE_PHOTO.other);
  return `https://images.unsplash.com/${id}?w=240&h=240&q=65&auto=format&fit=crop`;
}

function VegDot({ item }) {
  const d = (item.dietary || []).join(" ").toLowerCase();
  if (/non[\s-]?veg/.test(d)) return <span className="dot nonveg" title="Non-Veg" />;
  if (/\bveg|vegan|vegetarian/.test(d)) return <span className="dot veg" title="Veg" />;
  return null;
}

const hideBroken = e => { e.currentTarget.style.visibility = "hidden"; };

function QtyControl({ q, onChange }) {
  if (!q) return <button className="add-btn" onClick={() => onChange(1)} aria-label="Add to cart">+</button>;
  return (
    <span className="qty">
      <button onClick={() => onChange(-1)} aria-label="Remove one">−</button><span>{q}</span><button onClick={() => onChange(1)} aria-label="Add one">+</button>
    </span>
  );
}

export default function PhoneMenu() {
  const [data, setData] = useState(null);      // { brand, menu }
  const [error, setError] = useState("");
  const [cart, setCart] = useState({});        // key "c-i" -> qty
  const [sheetOpen, setSheetOpen] = useState(false);
  const [form, setForm] = useState({ table: "", name: "", note: "" });
  const [placing, setPlacing] = useState(false);
  const [formErr, setFormErr] = useState("");
  const [placed, setPlaced] = useState(null);  // the order once placed
  const [orderStatus, setOrderStatus] = useState(null);
  const [recs, setRecs] = useState([]);
  const recsFor = useRef("");
  const tableRef = useRef(null);
  const [q, setQ] = useState("");              // dish search
  const [activeCat, setActiveCat] = useState(0);
  // "links" = the link page shown after scanning; "#menu" in the address opens the menu straight away
  const [view, setView] = useState(location.hash === "#menu" ? "menu" : "links");
  useEffect(() => {
    const onHash = () => { setView(location.hash === "#menu" ? "menu" : "links"); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const openMenu = () => { location.hash = "menu"; };   // phone Back button returns to the link page

  useEffect(() => {
    fetch("/api/published-menu" + (SLUG && SLUG !== "m" ? "?slug=" + encodeURIComponent(SLUG) : ""))
      .then(r => r.json())
      .then(res => {
        if (!res.success) throw new Error(res.error);
        const { brand = {}, menu = {} } = res.data;
        const root = document.documentElement.style;
        // The menu's own colour choice (Menu colours in the studio) wins over the brand colour
        const menuColour = menu.colorMode === "custom" && menu.customColor ? menu.customColor : brand.primaryColor;
        if (menuColour) root.setProperty("--brand", menuColour);
        if (brand.bgColor) root.setProperty("--bg", brand.bgColor);   // the page bars stay white (D Menus look)
        document.title = (brand.name || "Our") + " Menu";
        if (!(menu.categories || []).length) throw new Error("This menu has no items yet.");
        setData(res.data);
      })
      .catch(err => setError(err.message));
  }, []);

  const brand = data?.brand || {};
  const menu = data?.menu || {};
  const cats = menu.categories || [];
  const ordering = menu.ordering !== false;     // older menus have no flag: keep ordering on
  const itemAt = key => { const [c, i] = key.split("-").map(Number); return cats[c].items[i]; };
  const money = n => {
    const cur = menu.currency;
    const v = Number.isInteger(n) ? String(n) : n.toFixed(2);
    return cur === "/-" ? `${v}/-` : `${cur || ""}${v}`;
  };
  const change = (key, d) => setCart(c => {
    const next = { ...c, [key]: Math.max(0, Math.min(99, (c[key] || 0) + d)) };
    if (!next[key]) delete next[key];
    return next;
  });
  const keys = Object.keys(cart);
  let count = 0, total = 0;
  if (data) for (const k of keys) { count += cart[k]; total += cart[k] * num(itemAt(k).price); }

  // ML recommendations: learned from past orders, or from dish descriptions before there are any
  useEffect(() => {
    if (!sheetOpen || placed || !keys.length) return;
    const sig = keys.slice().sort().join(",");
    if (sig === recsFor.current) return;
    recsFor.current = sig;
    fetch("/api/ml/recommend", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: SLUG, cart: keys }) })
      .then(r => r.json())
      .then(res => { if (sig === recsFor.current) setRecs((res.success && res.items) || []); })
      .catch(() => {});
  });

  // Order status updates by itself when the kitchen changes it
  useEffect(() => {
    if (!placed || !sheetOpen || orderStatus === "cancelled") return;
    const t = setInterval(() => {
      fetch(`/api/orders/${placed.id}`).then(r => r.json()).then(res => { if (res.success) setOrderStatus(res.order.status); }).catch(() => {});
    }, 4000);
    return () => clearInterval(t);
  }, [placed, sheetOpen, orderStatus]);

  // Sidebar tile / pill of the category being read lights up while scrolling
  useEffect(() => {
    if (!data || view !== "menu") return;
    const secs = [...document.querySelectorAll("main section[data-ci]")];
    if (!secs.length || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(entries => {
      const hit = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (hit) setActiveCat(Number(hit.target.dataset.ci));
    }, { rootMargin: "-90px 0px -60% 0px" });
    secs.forEach(s => io.observe(s));
    return () => io.disconnect();
  }, [data, view, q]);

  // Keep the active pill in view in the sideways-scrolling strip (phones)
  useEffect(() => {
    document.querySelector(`#catNav [data-ci="${activeCat}"]`)?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [activeCat]);

  const goToCat = (ci, e) => {
    e?.preventDefault();
    setActiveCat(ci);
    document.getElementById("cat" + ci)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const openCart = () => { setPlaced(null); recsFor.current = ""; setSheetOpen(true); };
  const closeCart = () => setSheetOpen(false);

  const placeOrder = () => {
    const table = form.table.trim();
    if (!table) { setFormErr("Please enter your table number."); tableRef.current?.focus(); return; }
    setPlacing(true); setFormErr("");
    const items = keys.map(k => { const [c, i] = k.split("-").map(Number); return { c, i, qty: cart[k] }; });
    fetch("/api/orders", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug: SLUG, table, name: form.name, note: form.note, items })
    })
      .then(r => r.json())
      .then(res => {
        if (!res.success) throw new Error(res.error);
        setCart({});
        setPlaced(res.order);
        setOrderStatus(res.order.status);
        setPlacing(false);
      })
      .catch(e => { setFormErr(e.message); setPlacing("retry"); });
  };

  const shop = menu.shop || {};
  const mapUrl = shop.mapLink ? (/^https?:\/\//i.test(shop.mapLink) ? shop.mapLink : "https://" + shop.mapLink)
    : shop.coords ? "https://www.google.com/maps/search/?api=1&query=" + shop.coords
    : shop.address ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent((brand.name ? brand.name + ", " : "") + shop.address) : "";
  const priceText = it => hasPrice(it) ? money(num(it.price)) : "";

  if (data && view === "links") {
    return <LinksPage brand={brand} shop={shop} mapUrl={mapUrl} onMenu={openMenu} />;
  }

  // Search: dish name / description contains the typed text (case ignored); categories with no match are hidden
  const needle = q.trim().toLowerCase();
  const matches = it => !needle || `${it.name || ""} ${it.description || ""} ${it.tagline || ""}`.toLowerCase().includes(needle);
  const shown = cats.map((c, ci) => ({ c, ci, items: (c.items || []).map((it, ii) => ({ it, ii })).filter(({ it }) => matches(it)) }))
    .filter(g => g.items.length);

  return (
    <div className="pos">
      {/* Restaurant photo behind the menu, slightly blurred */}
      <div className="pos-bg" aria-hidden="true" style={{ backgroundImage: `url(${unsplash(RESTAURANT_PHOTO, window.innerWidth > 900 ? 1600 : 800)})` }} />
      {/* Category sidebar (laptops / tablets) */}
      <aside className="pos-side">
        {data && cats.map((c, ci) => (
          <a key={ci} href={"#cat" + ci} className={"cat-tile" + (ci === activeCat ? " active" : "")} onClick={e => goToCat(ci, e)}>
            <img src={dishPhoto((c.items || [])[0] || { name: c.name }, brand.cuisine)} alt="" loading="lazy" onError={hideBroken} />
            <span className="cat-name">{c.name}</span>
          </a>
        ))}
      </aside>

      <div className="pos-main">
        <div className="pos-head">
          {data && <a className="back-home" href="#" onClick={e => { e.preventDefault(); location.hash = ""; }} aria-label="Back to home">‹</a>}
          <label className="search-box">
            <Search aria-hidden="true" />
            <input type="search" placeholder="Search delicious food..." value={q} onChange={e => setQ(e.target.value)} aria-label="Search dishes" />
          </label>
          <div className="pos-brand">
            <div id="brandName">{brand.name || "Menu"}</div>
            {brand.tagline && <small id="tagline">{brand.tagline}</small>}
          </div>
        </div>

        {/* Category pills (phones) */}
        <nav id="catNav">{data && cats.map((c, ci) => (
          <a key={ci} data-ci={ci} href={"#cat" + ci} className={ci === activeCat ? "active" : ""} onClick={e => goToCat(ci, e)}>{c.name}</a>
        ))}</nav>

        <main id="menu">
          {error ? <p className="msg">Menu not available.<br />{error}</p>
            : !data ? <p className="msg">Loading menu…</p>
            : !shown.length ? <p className="msg">No dishes match “{q}”.</p>
            : shown.map(({ c, ci, items }) => (
              <section key={ci} id={"cat" + ci} data-ci={ci}>
                <h4 className="category-header">{c.name}</h4>
                <div className="recipe-grid">
                  {items.map(({ it, ii }) => {
                    const off = it.available === false;            // switched off by the owner (e.g. sold out today)
                    const key = `${ci}-${ii}`;
                    return (
                      <div key={ii} className={"recipe-card" + (off ? " unavailable" : "")}>
                        <div className="recipe-img-box">
                          <img src={dishPhoto(it, brand.cuisine)} alt={it.name} loading="lazy" onError={hideBroken} />
                          <VegDot item={it} />
                          {off && <div className="out-of-stock">Not available today</div>}
                        </div>
                        <div className="recipe-info">
                          <h5 className="recipe-title">{it.name}</h5>
                          {(it.description || it.tagline) && <p className="recipe-desc">{it.description || it.tagline}</p>}
                          <div className="recipe-bottom">
                            <span className="recipe-price">{priceText(it)}</span>
                            {!off && ordering && (hasPrice(it)
                              ? <QtyControl q={cart[key] || 0} onChange={d => change(key, d)} />
                              : <span className="na-tag">Ask staff</span>)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}

          {data && (shop.address || shop.phone || shop.hours || shop.extra) && (
            <aside id="shopInfo" className="shop">
              <h2 className="section-heading">Visit us</h2>
              {shop.address && <p>📍 {shop.address}</p>}
              {shop.phone && <p>📞 <a href={"tel:" + shop.phone.replace(/[^\d+]/g, "")}>{shop.phone}</a></p>}
              {shop.hours && <p>🕒 {shop.hours}</p>}
              {shop.extra && <p>ℹ️ {shop.extra}</p>}
              {mapUrl && <a className="btn-outline" href={mapUrl} target="_blank" rel="noopener noreferrer">Open in Google Maps</a>}
            </aside>
          )}
        </main>
      </div>

      {ordering && <button id="cartBar" className={count > 0 ? "show" : ""} onClick={openCart} aria-label={`View cart, ${count} items`}>
        <ShoppingCart aria-hidden="true" /><span>View Cart</span>
        <span className="cart-count">{count}</span>
        <span id="cartCount">{data ? money(total) : ""}</span>
      </button>}

      {ordering && <div id="sheetBg" className={"sheet-bg" + (sheetOpen ? " show" : "")} onClick={e => { if (e.target === e.currentTarget) closeCart(); }}>
        <div className="sheet" id="sheet">
          {placed ? (
            <>
              <h3><span /><button className="close" onClick={closeCart}>×</button></h3>
              <div className="done">
                <div className="tick">✓</div>
                <div style={{ fontWeight: 700 }}>Order placed!</div>
                <div className="num">#{placed.id}</div>
                <div style={{ color: "var(--muted)", fontSize: 14 }}>Table {placed.table} · {money(placed.total)}</div>
                <div id="orderStatus" className={"status" + (orderStatus === "ready" || orderStatus === "done" ? " ready" : orderStatus === "cancelled" ? " cancelled" : "")}>{STATUS_TEXT[orderStatus]}</div>
                <p className="hint">This screen updates by itself when the kitchen changes your order.</p>
                <button className="primary" onClick={closeCart}>Back to Menu</button>
              </div>
            </>
          ) : !keys.length ? (
            <>
              <h3>Your Cart <button className="close" onClick={closeCart}>×</button></h3>
              <p className="msg" style={{ padding: "30px 0" }}>Your cart is empty.</p>
            </>
          ) : (
            <>
              <h3>Your Cart <button className="close" onClick={closeCart}>×</button></h3>
              {keys.map(k => { const it = itemAt(k); return (
                <div key={k} className="cline">
                  <span className="n"><VegDot item={it} />{it.name}</span>
                  <span><QtyControl q={cart[k]} onChange={d => change(k, d)} /></span>
                  <span className="p">{money(cart[k] * num(it.price))}</span>
                </div>
              ); })}
              <div id="recs">
                {recs.length > 0 && (
                  <>
                    <div className="recs-h">✨ Goes well with your order</div>
                    <div className="recs">
                      {recs.map(r => { const key = `${r.c}-${r.i}`, it = itemAt(key); if (!it || !hasPrice(it) || it.available === false) return null; return (
                        <div key={key} className="rec">
                          <img src={dishPhoto(it, brand.cuisine)} alt="" loading="lazy" onError={hideBroken} />
                          <div className="rn"><VegDot item={it} />{it.name}</div>
                          <div className="rr">{r.reason}</div>
                          <div className="rp"><b>{priceText(it)}</b><button className="add" onClick={() => change(key, 1)}>+ ADD</button></div>
                        </div>
                      ); })}
                    </div>
                  </>
                )}
              </div>
              <div className="total"><span>Total</span><span>{money(total)}</span></div>
              <label htmlFor="table">Table number *</label>
              <input id="table" ref={tableRef} inputMode="numeric" placeholder="e.g. 5" value={form.table} onChange={e => setForm(f => ({ ...f, table: e.target.value }))} />
              <label htmlFor="cname">Your name (optional)</label>
              <input id="cname" placeholder="e.g. Rahul" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
              <label htmlFor="note">Cooking instructions (optional)</label>
              <textarea id="note" rows={2} placeholder="e.g. Less spicy, no onion" value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} />
              <div className="err" id="err">{formErr}</div>
              <button className="primary" id="placeBtn" disabled={placing === true} onClick={placeOrder}>
                {placing === true ? "Placing order…" : placing === "retry" ? "Try Again" : `Place Order · ${money(total)}`}
              </button>
              <p className="hint">Pay at the counter after your meal.</p>
            </>
          )}
        </div>
      </div>}
    </div>
  );
}
