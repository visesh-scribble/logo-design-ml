// "Send to my WhatsApp": makes the picture in the browser, the server sends it to the owner's login number.
import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { useStudio } from "../store.js";
import { getMe } from "../../shared/auth.js";
import { ensurePremium } from "./Account.jsx";

async function post(body) {
  const r = await fetch("/api/whatsapp/send", { method: "POST", credentials: "same-origin",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, res: await r.json().catch(() => ({})) };
}

// kind: "logo" | "menucard" | "qr". makeImage() -> JPEG data URL. Returns the text to show under the button.
export async function sendToWhatsApp(kind, makeImage, link = "") {
  const st = useStudio.getState();
  const image = await makeImage();
  if (!image) return "Could not make the picture. Please try again.";
  const body = { kind, image, link, name: st.brand.name, id: st.runId };
  let { status, res } = await post(body);
  if (status === 402 && res.premium_required) {
    // The free logo / menu card is used up: offer premium, then try once more
    try { await ensurePremium(res.reasons || [kind], 0, 0, res.used || []); }
    catch { return ""; }
    ({ status, res } = await post(body));
  }
  if (status === 401) { useStudio.setState({ owner: null }); return "Please log in again."; }
  if (!res.success) return res.error || "Could not send. Please try again.";
  getMe().then(me => { if (me) useStudio.setState({ owner: me }); });   // fresh free-plan counts
  return `Sent to your WhatsApp (${res.phone}) ✓`;
}

export default function WhatsAppButton({ kind, makeImage, link, label = "Send to my WhatsApp" }) {
  const phone = useStudio(s => s.owner?.phone);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  if (!phone) return null;            // only accounts that log in with a WhatsApp number
  const send = async () => {
    setBusy(true); setMsg("");
    try { setMsg(await sendToWhatsApp(kind, makeImage, typeof link === "function" ? link() : link)); }
    catch (e) { setMsg(e.message || "Could not send. Please try again."); }
    finally { setBusy(false); }
  };
  return (
    <div className="wa-send">
      <button type="button" className="wa-btn" onClick={send} disabled={busy}>
        <MessageCircle aria-hidden="true" />{busy ? "Sending…" : label}
      </button>
      <p className={"wa-msg" + (msg.includes("✓") ? " ok" : "")} role="status">{msg}</p>
    </div>
  );
}
