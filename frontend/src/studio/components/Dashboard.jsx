import { QrCode, ChefHat } from "lucide-react";
import { useStudio } from "../store.js";

// DASHBOARD: opened from "Go to your dashboard" on the files page (or the account menu).
// The things owners come back to every day: the QR code for their online menu, and their orders.
export default function Dashboard() {
  const s = useStudio();
  const g = s.goals;
  const hasMenu = s.menu.categories.length > 0;
  const card = (Icon, title, text, btn, onClick, disabled) => (
    <section className="dash-card">
      <span className="online-ico"><Icon aria-hidden="true" /></span>
      <h2>{title}</h2>
      <p>{text}</p>
      <button type="button" className="online-btn" onClick={onClick} disabled={disabled}>{btn}</button>
    </section>
  );

  return (
    <div id="tab-dashboard" className="animate-fade-in">
      <div className="page-head">
        <p className="eyebrow">Dashboard</p>
        <h1 className="display page-title">Your dashboard</h1>
        <p className="q-sub">Your online menu QR code and your orders.</p>
      </div>

      <div className="dash-grid">
        {card(QrCode, "QR online menu",
          !hasMenu ? "Add a menu first. Then customers can scan a QR code and see it on their phone."
            : g.onlineorder ? "Customers scan the QR code, browse your dishes and order from their table."
            : "Customers scan the QR code and see your full menu with photos and prices on their phone.",
          "Get QR code", () => s.openModal("qr"), !hasMenu)}
        {card(ChefHat, "Orders",
          "See and manage the orders from your tables. Open it on a tablet at the counter.",
          "Open orders", () => window.open("/orders.html", "_blank", "noopener"))}
      </div>

      <button type="button" className="btn-text dash-back" onClick={s.closeDashboard}>{s.step === "download" ? "← Back to my files" : "← Back"}</button>
    </div>
  );
}
