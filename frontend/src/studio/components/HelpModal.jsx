// HELP & TUTORIAL: the tutorial video and the FAQ for restaurant owners.
// Opened from the account menu ("Help & tutorial"), the Dashboard, and "Watch how it works" on the
// welcome page (before login), so it takes its own onClose instead of using the store's closeModal.
// The video is a static file: put it at frontend/public/tutorial/tutorial.mp4 (poster: poster.jpg).
import { useEffect, useRef, useState } from "react";
import { CircleHelp, X, PlayCircle } from "lucide-react";

const VIDEO_SRC = "/tutorial/tutorial.mp4";
const POSTER_SRC = "/tutorial/poster.jpg";

// Edit the questions and answers here
export const FAQ = [
  ["How do I log in?",
    "Enter your 10-digit mobile number on the first page. We send a 4-digit code on WhatsApp: type it in and you are in. No password needed."],
  ["How do I create my menu?",
    "Tap Get Started, choose what you want to make, then add your dishes. You can type them, paste your menu as text, upload a CSV / Excel file, or take a photo of your printed menu and we read it for you."],
  ["How do I make a logo and a menu card?",
    "Pick Logo and/or Menu card at the start, choose a style you like and adjust the colours and name. On the last step you can download them as high-quality PNG or SVG files for printing."],
  ["How do I put my menu online and get the QR code?",
    "On the Dashboard tap Publish & get QR code. You get a link for your restaurant (for example yoursite/your-cafe) and a QR code to print and keep on your tables."],
  ["How do customers order, and where do I see the orders?",
    "Customers scan the QR code, pick dishes, enter their table number and place the order. Open Orders (from the account menu or the Dashboard) on a phone or tablet at the counter: new orders appear there live."],
  ["How do I change prices or dishes after publishing?",
    "Open the account menu → Your online menus. Use Edit menu to change dishes and prices, or Dishes on/off to hide something that is sold out. Customers see the change right away; the QR code stays the same."],
  ["What is free, and what does Premium add?",
    "Every account (one email or phone number) has one online menu. The free plan includes 3 logos, 3 menu cards, up to 20 dishes on the online menu and 3 menu-photo readings. Premium (₹100 / month) removes the dish limit and turns on online ordering from the tables."],
  ["What is \"Goes well with your order\"?",
    "When a customer adds a dish, the cart suggests dishes that pair with it, like parotta with beef roast or coffee with cake. It learns from your real orders, so the suggestions get better over time."],
  ["Can I use it like an app on my phone?",
    "Yes. Open the account menu and tap Install app (on Chrome / Android), or use Add to Home Screen in your browser. Orders and the Studio then open like an app."],
  ["I need more help. Who do I contact?",
    "Contact the dmenus team and we will help you set up your menu."]   // TODO: add the support phone / WhatsApp number
];

export default function HelpModal({ onClose }) {
  const [noVideo, setNoVideo] = useState(false);
  const closeRef = useRef(null);

  useEffect(() => {
    const onKey = e => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div id="helpModal" className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4"
      role="dialog" aria-modal="true" aria-labelledby="helpTitle" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-white border border-[#e7e5e0] max-w-2xl w-full rounded-2xl p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[#f0eee6] pb-3">
          <div className="flex items-center space-x-2">
            <CircleHelp className="w-5 h-5 text-[#b45309]" aria-hidden="true" />
            <h3 id="helpTitle" className="font-serif text-lg font-bold text-[#1c1917]">Help &amp; tutorial</h3>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} className="text-[#78716c] hover:text-[#1c1917] p-1 rounded-lg" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <section aria-labelledby="helpVideoTitle" className="space-y-2">
          <h4 id="helpVideoTitle" className="font-bold text-[#1c1917]">Watch how it works</h4>
          {noVideo ? (
            <div className="aspect-video w-full rounded-xl bg-[#f5f5f4] border border-[#e7e5e0] flex flex-col items-center justify-center text-[#78716c]">
              <PlayCircle className="w-10 h-10 mb-2" aria-hidden="true" />
              <p className="text-sm font-semibold">Tutorial video coming soon</p>
            </div>
          ) : (
            <video className="w-full rounded-xl bg-black aspect-video" src={VIDEO_SRC} poster={POSTER_SRC}
              controls preload="metadata" playsInline onError={() => setNoVideo(true)}>
              Your browser cannot play this video.
            </video>
          )}
        </section>

        <section aria-labelledby="helpFaqTitle" className="space-y-2">
          <h4 id="helpFaqTitle" className="font-bold text-[#1c1917]">Frequently asked questions</h4>
          <div className="divide-y divide-[#f0eee6] rounded-xl border border-[#e7e5e0]">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group px-4 py-3">
                <summary className="cursor-pointer list-none flex items-center justify-between gap-3 font-semibold text-sm text-[#1c1917]">
                  {q}
                  <span className="text-[#b45309] text-lg leading-none transition-transform group-open:rotate-45" aria-hidden="true">+</span>
                </summary>
                <p className="mt-2 text-sm text-[#57534e] leading-relaxed">{a}</p>
              </details>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
