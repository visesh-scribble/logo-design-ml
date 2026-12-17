// Checks a drawing request before it reaches the hidden browser. Only known fields are kept, everything else is dropped.

export const TEMPLATES = ["infographic", "photorow", "chinese", "editorial", "luxe", "chalkboard", "tv"];
export const ICONS = ["chefhat", "leaf", "cutlery", "cloche", "flame", "ramen", "burger", "wheat", "coffee", "pizza"];
export const FORMATS = { png: "image/png", jpg: "image/jpeg", pdf: "application/pdf" };
export const LOGO_STYLES = 7, LOGO_VARIANTS = 5;
const FONT_MOODS = ["", "classic", "modern", "condensed", "elegant"];
const MAX_DISHES = 200, MAX_SECTIONS = 40;

export class BadDesign extends Error {}
const fail = (msg) => { throw new BadDesign(msg); };
const obj = (v, what) => (v && typeof v === "object" && !Array.isArray(v) ? v : fail(what + " is missing"));

function text(v, what, max, fallback = "") {
  if (v === undefined || v === null) return fallback;
  if (typeof v !== "string" && typeof v !== "number") fail(what + " must be text");
  const s = String(v).replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  if (s.length > max) fail(`${what} is too long (at most ${max} characters)`);
  return s;
}
const logoPick = (l) => ({
  style: int(l.style, 0, LOGO_STYLES - 1, "style"), variant: int(l.variant, 0, LOGO_VARIANTS - 1, "variant"), seed: int(l.seed ?? 0, 0, 1000, "seed")
});
const oneOf = (v, list, what) => (list.includes(v) ? v : fail(`${what} must be one of: ${list.filter(Boolean).join(", ")}`));
const int = (v, min, max, what) => (Number.isInteger(v) && v >= min && v <= max ? v : fail(`${what} must be a number from ${min} to ${max}`));
// Colours go straight into the logo's SVG, so nothing but #rrggbb may pass
const colour = (v, what) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : fail(`${what} must be a colour like #16a34a`));

function dish(it) {
  it = obj(it, "a dish");
  const name = text(it.name, "dish name", 120) || fail("every dish needs a name");
  if (it.dietary !== undefined && !Array.isArray(it.dietary)) fail("dietary must be a list");
  const photo = text(it.photo, "photo", 300);
  if (photo && !photo.startsWith("https://images.unsplash.com/")) fail("photo address is not allowed");
  return {
    name, price: text(it.price, "price", 20), description: text(it.description, "description", 300),
    tagline: text(it.tagline, "dish tagline", 120), photo,
    dietary: (it.dietary || []).slice(0, 8).map(t => text(t, "dietary tag", 30)).filter(Boolean)
  };
}

export function checkDesign(body) {
  body = obj(body, "design");
  const type = oneOf(body.type, ["logo", "logosheet", "menucard"], "type");
  const format = oneOf(body.format, Object.keys(FORMATS), "format");
  const b = obj(body.brand, "brand"), l = obj(body.logo, "logo");
  const out = {
    type, format,
    brand: {
      name: text(b.name, "restaurant name", 80) || fail("restaurant name is missing"),
      tagline: text(b.tagline, "tagline", 100), estYear: text(b.estYear, "estYear", 30),
      primaryColor: colour(b.primaryColor, "primaryColor"), bgColor: colour(b.bgColor, "bgColor"), accentColor: colour(b.accentColor, "accentColor"),
      icon: oneOf(b.icon, ICONS, "icon"), fontPref: oneOf(b.fontPref ?? "", FONT_MOODS, "fontPref"),
      plain: b.plain === true            // only the owner's own words: no "AUTHENTIC CRAFT" next to the year
    },
    logo: logoPick(l)
  };
  if (type === "logosheet") {          // numbered choices in one picture
    if (!Array.isArray(body.options) || body.options.length < 2 || body.options.length > 6) fail("options must be a list of 2 to 6 logos");
    return { ...out, options: body.options.map(o => logoPick(obj(o, "a logo option"))) };
  }
  if (type === "logo") return { ...out, size: int(body.size ?? 1024, 128, 2048, "size") };

  const m = obj(body.menu, "menu"), shop = obj(m.shop ?? {}, "shop");
  if (!Array.isArray(m.categories) || m.categories.length > MAX_SECTIONS) fail(`a menu can have 1 to ${MAX_SECTIONS} sections`);
  let dishes = 0;
  const categories = m.categories.map(c => {
    const items = obj(c, "a section").items;
    if (!Array.isArray(items)) fail("every section needs a list of dishes");
    dishes += items.length;
    if (dishes > MAX_DISHES) fail(`a menu card can have at most ${MAX_DISHES} dishes`);
    return { name: text(c.name, "section name", 80, "Menu"), items: items.map(dish) };
  });
  if (!dishes) fail("the menu needs at least one dish");
  return {
    ...out,
    preview: body.preview === true,    // smaller picture, for showing in a chat
    menu: {
      vegBadges: m.vegBadges !== false, showLogo: m.showLogo !== false,
      template: oneOf(m.template, TEMPLATES, "template"), currency: text(m.currency, "currency", 8, "₹"), categories,
      ...(m.columns === undefined ? {} : { columns: int(m.columns, 1, 4, "columns") }),
      shop: { address: text(shop.address, "address", 200), phone: text(shop.phone, "phone", 40), hours: text(shop.hours, "hours", 80) }
    }
  };
}

// Addresses the hidden browser may open. Everything else is blocked, even if a design manages to ask for it.
const ALLOWED = ["https://fonts.googleapis.com", "https://fonts.gstatic.com", "https://images.unsplash.com"];
export function urlAllowed(url, own) {
  if (url.startsWith("data:image/") || url.startsWith("data:font/")) return true;
  try { return [own, ...ALLOWED].includes(new URL(url).origin); } catch { return false; }
}
