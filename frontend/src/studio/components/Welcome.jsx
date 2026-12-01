// FIRST PAGE: "Logo & Menu Designer" + log in with a WhatsApp number and OTP.
// Nobody reaches the studio without logging in. After login the studio opens on "Select everything you want to create".
import { useEffect, useRef, useState } from "react";
import { PenTool, BookOpen, Smartphone, ShoppingBag, MessageCircle, ArrowLeft } from "lucide-react";
import { useStudio } from "../store.js";
import { sendOtp, verifyOtp } from "../../shared/auth.js";
import { AuthForm } from "./Account.jsx";

const FEATURES = [
  [PenTool, "Logo", "7 styles, ready in seconds"],
  [BookOpen, "Menu card", "Print, PDF and TV screens"],
  [Smartphone, "Online menu", "Customers scan a QR code"],
  [ShoppingBag, "Online order", "Orders from the table"]
];

const Brandmark = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 3v7a2 2 0 0 0 2 2v9M11 3v7a2 2 0 0 1-2 2M7 3v4M11 3v4" />
    <path d="M17 21V12c-2.5-1.2-3.5-4-3-7 3 .5 4.5 3 4.5 6 0 .6 0 1-.1 1.5" />
  </svg>
);

function WhatsAppLogin() {
  const [step, setStep] = useState("phone");        // "phone" | "otp"
  const [phone, setPhone] = useState("");
  const [shown, setShown] = useState("");           // number as the server formatted it
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const phoneRef = useRef(null);
  const otpRef = useRef(null);

  useEffect(() => { (step === "phone" ? phoneRef : otpRef).current?.focus(); }, [step]);

  const send = async e => {
    e?.preventDefault();
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 10) { setErr("Please enter your 10-digit WhatsApp number."); return; }
    setBusy(true); setErr("");
    try {
      const res = await sendOtp(digits);
      setShown(res.phone || "+91 " + digits);
      setOtp("");
      setStep("otp");
    } catch (ex) { setErr(ex.message); }
    setBusy(false);
  };

  const verify = async e => {
    e.preventDefault();
    if (otp.trim().length < 4) { setErr("Enter the 4-digit code."); return; }
    setBusy(true); setErr("");
    try {
      const me = await verifyOtp(phone.replace(/\D/g, ""), otp.trim());
      useStudio.setState({ owner: me });              // the studio opens
    } catch (ex) { setErr(ex.message); setBusy(false); }
  };

  if (step === "phone") return (
    <form onSubmit={send} noValidate>
      <label htmlFor="wlPhone" className="wl-lab">Your WhatsApp number</label>
      <div className="wl-phone">
        <span aria-hidden="true">+91</span>
        <input id="wlPhone" ref={phoneRef} type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={14}
          placeholder="98765 43210" value={phone} onChange={e => { setPhone(e.target.value.replace(/[^\d ]/g, "")); setErr(""); }} />
      </div>
      <p className="wl-err" role="alert">{err}</p>
      <button type="submit" className="btn-next wl-btn" disabled={busy}>
        <MessageCircle aria-hidden="true" />{busy ? "Sending…" : "Send OTP on WhatsApp"}
      </button>
      <p className="wl-note">New here? Your account is created when you verify the code.</p>
    </form>
  );

  return (
    <form onSubmit={verify} noValidate>
      <button type="button" className="wl-back" onClick={() => { setStep("phone"); setErr(""); }}><ArrowLeft aria-hidden="true" />Change number</button>
      <label htmlFor="wlOtp" className="wl-lab">Enter the code sent to {shown}</label>
      <input id="wlOtp" ref={otpRef} className="wl-otp" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={4}
        placeholder="• • • •" value={otp} onChange={e => { setOtp(e.target.value.replace(/\D/g, "")); setErr(""); }} />
      <p className="wl-demo">Demo: use OTP <b>1234</b></p>
      <p className="wl-err" role="alert">{err}</p>
      <button type="submit" className="btn-next wl-btn" disabled={busy}>{busy ? "Checking…" : "Verify & continue →"}</button>
      <button type="button" className="wl-link" onClick={send} disabled={busy}>Resend code</button>
    </form>
  );
}

// Two pages: 1) the project title page with "Get started", 2) the login page on its own
export default function Welcome() {
  const [page, setPage] = useState("intro");        // "intro" | "login"
  const [useEmail, setUseEmail] = useState(false);

  if (page === "intro") return (
    <div className="wl">
      <header className="wl-bar"><div className="brandmark"><Brandmark />Gourmet Studio</div></header>
      <main className="wl-main wl-intro">
        <section className="wl-hero">
          <p className="eyebrow">For restaurants &amp; cafes</p>
          <h1 className="display wl-title">Logo &amp; Menu Designer</h1>
          <p className="wl-lead">Create your restaurant logo, menu card, QR online menu and online ordering in minutes.</p>
          <ul className="wl-feats">
            {FEATURES.map(([Icon, t, s]) => (
              <li key={t}><span className="wl-ico"><Icon aria-hidden="true" /></span><span><b>{t}</b><small>{s}</small></span></li>
            ))}
          </ul>
          <button type="button" className="btn-next wl-start" onClick={() => setPage("login")}>Get started →</button>
        </section>
      </main>
    </div>
  );

  return (
    <div className="wl">
      <header className="wl-bar">
        <button type="button" className="wl-back" onClick={() => setPage("intro")}><ArrowLeft aria-hidden="true" />Back</button>
      </header>
      <main className="wl-main wl-login">
        <section className="studio-card wl-card" aria-labelledby="wlCardTitle">
          <p className="wl-mini"><Brandmark />Logo &amp; Menu Designer</p>
          <h1 id="wlCardTitle" className="wl-card-title">{useEmail ? "Log in with email" : "Log in or create your account"}</h1>
          {useEmail
            ? <AuthForm onDone={me => useStudio.setState({ owner: me })} intro="Use the email and password of your existing account." />
            : <WhatsAppLogin />}
          <button type="button" className="wl-link wl-switch" onClick={() => setUseEmail(v => !v)}>
            {useEmail ? "Log in with WhatsApp instead" : "Log in with email instead"}
          </button>
        </section>
      </main>
    </div>
  );
}
