import { ChefHat, Upload, CircleHelp } from "lucide-react";
import { useStudio } from "../store.js";
import { hasMenuGoal } from "../steps.js";
import { PosterTitle } from "./ui.jsx";

// DASHBOARD: opened from "Go to your dashboard" on the files page (or the account menu).
// Publish / QR for the menu just made, and the orders screen. The editor menu starts as a sample, so it is
// only offered for publishing when the owner has just made it in the wizard or is editing a live menu.
// (Live menus are listed in the account menu: "My online menus".)
export default function Dashboard() {
  const s = useStudio();
  const madeMenu = s.menu.categories.length > 0 && ((s.step === "download" && hasMenuGoal(s.goals)) || !!s.editingSlug);

  return (
    <div id="tab-dashboard" className="animate-fade-in">
      <div className="page-head">
        <p className="eyebrow">Dashboard</p>
        <h1 className="display page-title"><PosterTitle text="Your dashboard" /></h1>
        <p className="q-sub">Your online menu QR code and your orders.</p>
      </div>

      <div className="dash-grid">
        {madeMenu && (
          <section className="dash-card">
            <span className="online-ico"><Upload aria-hidden="true" /></span>
            <h2>{s.editingSlug ? "Update your online menu" : "Publish the menu you just made"}</h2>
            <p>{s.editingSlug ? "Save your changes to the live menu and get its QR code."
              : s.goals.onlineorder ? "Put it online: customers scan the QR code, browse your dishes and order from their table."
              : "Put it online: customers scan the QR code and see your full menu on their phone."}</p>
            <button type="button" className="online-btn" onClick={() => s.openModal("qr")}>{s.editingSlug ? "Update & get QR code" : "Publish & get QR code"}</button>
          </section>
        )}

        <section className="dash-card">
          <span className="online-ico"><ChefHat aria-hidden="true" /></span>
          <h2>Orders</h2>
          <p>See and manage the orders from your tables. Open it on a tablet at the counter.</p>
          <button type="button" className="online-btn" onClick={() => window.open("/orders.html", "_blank", "noopener")}>Open orders</button>
        </section>

        <section className="dash-card">
          <span className="online-ico"><CircleHelp aria-hidden="true" /></span>
          <h2>Tutorial &amp; FAQ</h2>
          <p>Watch a short video on how it works, and find answers to common questions.</p>
          <button type="button" className="online-btn" onClick={() => s.openModal("help")}>Watch tutorial</button>
        </section>
      </div>

      <button type="button" className="btn-text dash-back" onClick={s.closeDashboard}>{s.step === "download" ? "Back to my files" : "Back"}</button>
    </div>
  );
}
