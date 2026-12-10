// FIRST PAGE: "Logo & Menu Designer" + log in with a WhatsApp number and OTP.
// Nobody reaches the studio without logging in. After login the studio opens on "Select everything you want to create".
import { useEffect, useRef, useState } from "react";
import { MessageCircle, ArrowLeft, CheckCircle2 } from "lucide-react";
import { useStudio } from "../store.js";
import { sendOtp, verifyOtp } from "../../shared/auth.js";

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
    if (digits.length !== 10) { setErr("Please enter your 10-digit WhatsApp number."); return; }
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
        <input id="wlPhone" ref={phoneRef} type="tel" inputMode="numeric" autoComplete="tel-national"
          placeholder="9876543210" value={phone} onChange={e => {
            let d = e.target.value.replace(/\D/g, "");
            // a pasted "+91 98765 43210" or "098765 43210" keeps just the 10-digit number
            if (d.length > 10 && (d.startsWith("91") || d.startsWith("0"))) d = d.slice(-10);
            setPhone(d.slice(0, 10)); setErr("");
          }} />
      </div>
      <p className="wl-err" role="alert">{err}</p>
      <button type="submit" className="btn-next wl-btn" disabled={busy}>
        <MessageCircle aria-hidden="true" />{busy ? "Sending…" : "Send OTP on WhatsApp"}
      </button>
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

const STEPS = ["Design your logo", "Add your menu", "Share your QR & take orders"];

// Phone mockup: a live online menu with a "New order" toast
function PhoneMock() {
  return (
    <div className="wl-mock" aria-hidden="true">
      <div className="wl-mock-phone">
        <span className="wl-mock-notch" />
        <div className="wl-mock-toast">
          <CheckCircle2 />
          <span><b>New order · Table 4</b><small>Paid via UPI · ₹1,240</small></span>
        </div>
        <div className="wl-mock-bar"><b>Today's specials</b><i /></div>
        <div className="wl-mock-tiles">
          <span className="t1" /><span className="t2" /><span className="t3" /><span className="t4" />
        </div>
      </div>
    </div>
  );
}

// Page 1. On phones the three parts are slides you swipe through (the page itself never scrolls);
// on larger screens they sit together: title on top, the 3 steps and the phone side by side.
function Intro({ onStart }) {
  const slidesRef = useRef(null);
  const [active, setActive] = useState(0);
  const onScroll = e => {
    const el = e.currentTarget;
    if (el.clientWidth) setActive(Math.round(el.scrollLeft / el.clientWidth));
  };
  const goTo = i => {
    const el = slidesRef.current;
    if (!el) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: i * el.clientWidth, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <div className="wl wl-home">
      <header className="wl-bar"><div className="brandmark"><Brandmark />Gourmet Studio</div></header>
      <main className="wl-main wl-intro">
        <div className="wl-slides" ref={slidesRef} onScroll={onScroll}>
          <section className="wl-slide wl-hero" aria-label="Welcome">
            <p className="eyebrow">For restaurants &amp; cafes</p>
            <h1 className="display wl-title">Create Free Logo, Menu Card &amp; Online Menu</h1>
            <p className="wl-lead">Design your restaurant logo, menu card and launch your online menu — completely free, without any payment</p>
          </section>
          <section className="wl-slide wl-how" aria-labelledby="wlHowTitle">
            <h2 id="wlHowTitle" className="wl-how-title">Online in minutes.<br /><mark className="wl-hl">Just 3 steps.</mark></h2>
            <p className="wl-how-lead">Your logo, menu card and online menu — ready to take orders.</p>
            <ol className="wl-steps">
              {STEPS.map((t, i) => <li key={t}><span className="wl-num">{i + 1}</span>{t}</li>)}
            </ol>
          </section>
          <section className="wl-slide wl-mockslide" aria-label="Orders arrive on your phone">
            <PhoneMock />
            <p className="wl-mock-cap">Orders reach you the moment customers place them.</p>
          </section>
        </div>
        <div className="wl-dots">
          {[0, 1, 2].map(i => (
            <button key={i} type="button" className={i === active ? "on" : ""} aria-label={`Slide ${i + 1}`}
              aria-current={i === active ? "true" : undefined} onClick={() => goTo(i)} />
          ))}
        </div>
        <button type="button" className="btn-next wl-start" onClick={onStart}>Get Started →</button>
      </main>
    </div>
  );
}

// Two pages: 1) the project title page with "Get started", 2) the login page on its own
export default function Welcome() {
  const [page, setPage] = useState("intro");        // "intro" | "login"

  if (page === "intro") return <Intro onStart={() => setPage("login")} />;

  return (
    <div className="wl">
      <header className="wl-bar">
        <button type="button" className="wl-back" onClick={() => setPage("intro")}><ArrowLeft aria-hidden="true" />Back</button>
      </header>
      <main className="wl-main wl-login">
        <section className="studio-card wl-card" aria-labelledby="wlCardTitle">
          <p className="wl-mini"><Brandmark />Logo &amp; Menu Designer</p>
          <h1 id="wlCardTitle" className="wl-card-title">Start with your WhatsApp Number</h1>
          <WhatsAppLogin />
        </section>
      </main>
    </div>
  );
}
