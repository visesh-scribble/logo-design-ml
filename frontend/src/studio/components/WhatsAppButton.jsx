// Send the logo / menu card / QR code on WhatsApp. The picture is made in the browser;
// the server sends it to the number given (or to the owner's login number).
import { useState } from "react";
import { MessageCircle, Check } from "lucide-react";
import { useStudio } from "../store.js";
import { getMe } from "../../shared/auth.js";
import { ensurePremium } from "./Account.jsx";

async function post(body) {
  const r = await fetch("/api/whatsapp/send", { method: "POST", credentials: "same-origin",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, res: await r.json().catch(() => ({})) };
}

// kind: "logo" | "menucard" | "qr". makeImage() -> JPEG data URL. to: phone number ("" = login number).
// Resolves { ok, text }.
export async function sendToWhatsApp(kind, makeImage, { link = "", to = "", toName = "" } = {}) {
  const st = useStudio.getState();
  const image = await makeImage();
  if (!image) return { ok: false, text: "Could not make the picture. Please try again." };
  const body = { kind, image, link, to, to_name: toName, name: st.brand.name, id: st.runId };
  let { status, res } = await post(body);
  if (status === 402 && res.premium_required) {
    // The free logo / menu card is used up: offer premium, then try once more
    try { await ensurePremium(res.reasons || [kind], 0, 0, res.used || []); }
    catch { return { ok: false, text: "Not sent. This needs the premium plan." }; }
    ({ status, res } = await post(body));
  }
  if (status === 401) { useStudio.setState({ owner: null }); return { ok: false, text: "Please log in again." }; }
  // Plain words only: the technical reason is in the server log
  if (!res.success) return { ok: false, text: res.error || "Could not send. Please try again." };
  getMe().then(me => { if (me) useStudio.setState({ owner: me }); });   // fresh free-plan counts
  return { ok: true, text: `Sent to ${res.phone}` };
}

// One button: sends to the owner's own login number (used in the QR pop-up)
export default function WhatsAppButton({ kind, makeImage, link, label = "Send to my WhatsApp" }) {
  const phone = useStudio(s => s.owner?.phone);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  if (!phone) return null;            // only accounts that log in with a WhatsApp number
  const send = async () => {
    setBusy(true); setMsg(null);
    try { setMsg(await sendToWhatsApp(kind, makeImage, { link })); }
    catch (e) { setMsg({ ok: false, text: e.message || "Could not send. Please try again." }); }
    finally { setBusy(false); }
  };
  return (
    <div className="wa-send">
      <button type="button" className="wa-btn" onClick={send} disabled={busy}>
        <MessageCircle aria-hidden="true" />{busy ? "Sending…" : label}
      </button>
      {msg && <p className={"wa-msg" + (msg.ok ? " ok" : "")} role="status">{msg.text}{msg.ok && " ✓"}</p>}
    </div>
  );
}

// End of the flow: type a WhatsApp number (the owner's login number is filled in), tick what to send, Send.
// items: [{ kind, label, makeImage(link), needsLink? }]. menuLink: { url, publish() } — publish() puts the menu
// online (link + premium pop-ups) and resolves with its link; it runs when an item needs the link and there is none.
export function WhatsAppSendPanel({ items, menuLink }) {
  const owner = useStudio(s => s.owner);
  const brandName = useStudio(s => s.brand.name);
  const [to, setTo] = useState(owner?.phone ? owner.label || "+" + owner.phone : "");
  const [toName, setToName] = useState(brandName || "");          // "Hello <name>," in the message
  const [picked, setPicked] = useState(() => Object.fromEntries(items.map(i => [i.kind, true])));
  const [status, setStatus] = useState({});       // kind -> { ok, text } | "busy"
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!items.length) return null;

  const digits = to.replace(/\D/g, "");
  const send = async e => {
    e.preventDefault();
    setError("");
    if (digits.length < 10 || digits.length > 15) { setError("Please enter a WhatsApp number with 10 digits, or with the country code."); return; }
    const chosen = items.filter(i => picked[i.kind]);
    if (!chosen.length) { setError("Tick at least one thing to send."); return; }
    setBusy(true); setStatus({});
    // The QR code needs the menu online: publish it first, so every message gets the live link too
    let link = menuLink?.url || "";
    let todo = chosen;
    if (!link && chosen.some(i => i.needsLink) && menuLink?.publish) {
      const waiting = chosen.filter(i => i.needsLink);
      setStatus(Object.fromEntries(waiting.map(i => [i.kind, { busy: true, text: "Putting your menu online…" }])));
      try { link = (await menuLink.publish()) || ""; }
      catch (err) {
        const cancelled = err.code === "LINK_CANCELLED" || err.code === "PREMIUM_CANCELLED";
        const text = "Not sent: menu isn't online" + (cancelled ? "" : " (" + err.message + ")");
        setStatus(Object.fromEntries(waiting.map(i => [i.kind, { ok: false, text }])));
      }
      if (!link) todo = chosen.filter(i => !i.needsLink);
    }
    // One after another: the menu card picture needs the page to itself while it is taken
    for (const it of todo) {
      setStatus(s => ({ ...s, [it.kind]: "busy" }));
      let r;
      try { r = await sendToWhatsApp(it.kind, () => it.makeImage(link), { link, to, toName: toName.trim() }); }
      catch (err) { r = { ok: false, text: err.message || "Could not send." }; }
      // Problems that stop every send (not set up, bad number, WhatsApp down, ...) show once, under the list,
      // so nobody waits a minute per item for the same answer
      const stopAll = !r.ok && /set up|log in|valid WhatsApp|wait an hour|try again in a few minutes/i.test(r.text);
      setStatus(s => ({ ...s, [it.kind]: stopAll ? { ok: false, text: "Not sent" } : r }));
      if (stopAll) { setError(r.text); break; }
    }
    setBusy(false);
  };

  return (
    <form className="wa-panel" onSubmit={send} aria-labelledby="waPanelHead">
      <h2 id="waPanelHead"><MessageCircle aria-hidden="true" />Send to WhatsApp</h2>
      <p className="wa-panel-sub">Send your files straight to a WhatsApp number: yours or your client's.</p>
      <label className="wa-label" htmlFor="waName">Name <span className="wa-hint">(the message starts "Hello …")</span></label>
      <input id="waName" className="wa-input" type="text" autoComplete="name" placeholder="e.g. Rahul" maxLength={60}
        value={toName} onChange={e => setToName(e.target.value)} disabled={busy} />
      <label className="wa-label" htmlFor="waTo">WhatsApp number</label>
      <input id="waTo" className="wa-input" type="tel" inputMode="tel" autoComplete="tel" placeholder="+91 98765 43210"
        value={to} onChange={e => setTo(e.target.value)} disabled={busy} />
      <fieldset className="wa-items" disabled={busy}>
        <legend className="wa-label">What to send</legend>
        {items.map(it => {
          const st = status[it.kind];
          return (
            <label key={it.kind} className="wa-item">
              <input type="checkbox" checked={!!picked[it.kind]} onChange={e => setPicked(p => ({ ...p, [it.kind]: e.target.checked }))} />
              <span className="wa-item-txt">{it.label}</span>
              {st === "busy" && <span className="wa-item-st">Sending…</span>}
              {st?.busy && <span className="wa-item-st">{st.text}</span>}
              {st && st !== "busy" && !st.busy && <span className={"wa-item-st " + (st.ok ? "ok" : "bad")}>{st.ok && <Check aria-hidden="true" />}{st.ok ? "Sent" : st.text}</span>}
            </label>
          );
        })}
      </fieldset>
      {error && <p className="wa-msg" role="alert">{error}</p>}
      <button type="submit" className="wa-btn" disabled={busy}>
        <MessageCircle aria-hidden="true" />{busy ? "Sending…" : "Send on WhatsApp"}
      </button>
    </form>
  );
}
