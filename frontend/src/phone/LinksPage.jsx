// Link page: the first thing customers see after scanning the QR code.
// Logo + "Welcome to <name>", a pill View Menu button, then the call / maps / social icons in the footer.
import { Utensils, Phone, MapPin, Globe, Clock } from "lucide-react";
import { RESTAURANT_PHOTO, unsplash } from "../shared/photos.js";

// lucide has no brand icons, so these three are drawn here
const Svg = ({ children }) => <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true">{children}</svg>;
const Instagram = () => <Svg><path d="M12 7.3A4.7 4.7 0 1 0 12 16.7 4.7 4.7 0 0 0 12 7.3Zm0 7.7a3 3 0 1 1 0-6 3 3 0 0 1 0 6Zm6-7.9a1.1 1.1 0 1 1-2.2 0 1.1 1.1 0 0 1 2.2 0ZM12 3.8c2.7 0 3 0 4 .1 2.7.1 4 1.4 4.1 4.1.1 1 .1 1.3.1 4s0 3-.1 4c-.1 2.7-1.4 4-4.1 4.1-1 .1-1.3.1-4 .1s-3 0-4-.1c-2.7-.1-4-1.4-4.1-4.1-.1-1-.1-1.3-.1-4s0-3 .1-4C3.9 5.3 5.3 4 8 3.9c1 0 1.3-.1 4-.1ZM12 2c-2.7 0-3.1 0-4.1.1C4.2 2.2 2.2 4.2 2.1 7.9 2 8.9 2 9.3 2 12s0 3.1.1 4.1c.1 3.7 2.1 5.7 5.8 5.8 1 .1 1.4.1 4.1.1s3.1 0 4.1-.1c3.7-.1 5.7-2.1 5.8-5.8.1-1 .1-1.4.1-4.1s0-3.1-.1-4.1c-.1-3.7-2.1-5.7-5.8-5.8C15.1 2 14.7 2 12 2Z" /></Svg>;
const Facebook = () => <Svg><path d="M22 12a10 10 0 1 0-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.9 3.8-3.9 1.1 0 2.2.2 2.2.2v2.5h-1.3c-1.2 0-1.6.8-1.6 1.6V12h2.8l-.4 2.9h-2.3v7A10 10 0 0 0 22 12Z" /></Svg>;
const WhatsApp = () => <Svg><path d="M17.5 14.4c-.3-.1-1.8-.9-2-1-.3-.1-.5-.1-.7.1-.2.3-.8 1-.9 1.2-.2.2-.3.2-.6.1-.3-.1-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.4-.5c.2-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.1.2 2.1 3.2 5.1 4.5.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.8-.7 2-1.4.2-.7.2-1.3.2-1.4-.1-.1-.3-.2-.6-.3ZM12 21.8a9.8 9.8 0 0 1-5-1.4l-.4-.2-3.7 1 1-3.6-.2-.4A9.8 9.8 0 1 1 12 21.8Zm0-21.6A11.8 11.8 0 0 0 1.9 17.9L.2 24l6.3-1.6A11.8 11.8 0 1 0 12 .2Z" /></Svg>;

const withHttp = u => (/^https?:\/\//i.test(u) ? u : "https://" + u);
// "@spicegarden", "spicegarden" or a full link -> a full link
const social = (v, base) => {
  const t = String(v || "").trim();
  if (!t) return "";
  if (/^https?:\/\//i.test(t) || /\.(com|in|me)\//i.test(t)) return withHttp(t);
  return base + t.replace(/^@/, "");
};

export function buildLinks(shop, mapUrl) {
  const phone = (shop.phone || "").replace(/[^\d+]/g, "");
  const wa = (shop.whatsapp || "").replace(/[^\d]/g, "");
  return [
    { key: "menu", Icon: Utensils, label: "View Our Menu", menu: true },
    phone && { key: "call", Icon: Phone, label: "Call Us", href: "tel:" + phone },
    wa && { key: "wa", Icon: WhatsApp, label: "WhatsApp", href: "https://wa.me/" + wa },
    mapUrl && { key: "map", Icon: MapPin, label: "Find Us on Maps", href: mapUrl },
    shop.website?.trim() && { key: "web", Icon: Globe, label: "Visit Our Website", href: withHttp(shop.website.trim()) },
    shop.instagram?.trim() && { key: "ig", Icon: Instagram, label: "Instagram", href: social(shop.instagram, "https://instagram.com/") },
    shop.facebook?.trim() && { key: "fb", Icon: Facebook, label: "Facebook", href: social(shop.facebook, "https://facebook.com/") }
  ].filter(Boolean);
}

// Landing page in the D Menus style: full-screen photo under a dark overlay, a big outlined echo of the
// name behind the title, one pill "View Menu" button, and the contact/social icons in the footer.
export default function LinksPage({ brand, shop, mapUrl, onMenu }) {
  const others = buildLinks(shop, mapUrl).filter(l => !l.menu);
  const name = brand.name || "Our Restaurant";
  const initial = name.trim().charAt(0).toUpperCase();
  const photoUrl = unsplash(RESTAURANT_PHOTO, window.innerWidth > 900 ? 1800 : 900);

  return (
    <section className="lp">
      {/* Restaurant photo, softly blurred, under the dark overlay */}
      <div className="lp-bg" aria-hidden="true" style={{ backgroundImage: `url(${photoUrl})` }} />
      <div className="lp-overlay" aria-hidden="true" />
      <div className="lp-center">
        <div className="lp-content">
          <div className="lp-logo" aria-hidden="true">{initial}</div>
          <div className="lp-title">
            <h3 className="lp-echo" aria-hidden="true">Welcome to {name}</h3>
            <h1>Welcome to {name}</h1>
          </div>
          {brand.tagline && <p className="lp-tag">{brand.tagline}</p>}
          <a href="#menu" className="btn-pill lp-go" onClick={e => { e.preventDefault(); onMenu(); }}>View Menu</a>
        </div>
      </div>
      <footer className="lp-foot">
        {(shop.hours || shop.address) && (
          <div className="lp-info">
            {shop.hours && <span><Clock aria-hidden="true" />{shop.hours}</span>}
            {shop.address && <span><MapPin aria-hidden="true" />{shop.address}</span>}
          </div>
        )}
        {others.length > 0 && (
          <div className="lp-icons">
            {others.map(l => (
              <a key={l.key} href={l.href} target={l.key === "call" ? undefined : "_blank"} rel="noopener noreferrer" aria-label={l.label} title={l.label}><l.Icon /></a>
            ))}
          </div>
        )}
        <p>Copyright © {new Date().getFullYear()} {name}. All Rights Reserved.</p>
      </footer>
    </section>
  );
}
