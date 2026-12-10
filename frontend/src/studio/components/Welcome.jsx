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

const OTP_LEN = 4;
const RESEND_AFTER = 30;                            // seconds before "Resend code" can be tapped again
const EMPTY_OTP = Array(OTP_LEN).fill("");

// "9876543210" → "98765 43210" (display only; the state keeps plain digits)
const groupPhone = d => (d.length > 5 ? d.slice(0, 5) + " " + d.slice(5) : d);

const Spinner = () => <span className="wl-spin" aria-hidden="true" />;

function WhatsAppLogin() {
  const [step, setStep] = useState("phone");        // "phone" | "otp"
  const [phone, setPhone] = useState("");           // exactly the digits typed, at most 10
  const [shown, setShown] = useState("");           // number as the server formatted it
  const [otp, setOtp] = useState(EMPTY_OTP);        // one digit per box
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);          // code accepted: show "Verified" before the studio opens
  const [err, setErr] = useState("");
  const [left, setLeft] = useState(0);              // resend countdown
  const phoneRef = useRef(null);
  const boxRefs = useRef([]);
  const rowRef = useRef(null);
  const tried = useRef("");                         // last code auto-submitted, so it is not sent twice

  useEffect(() => { (step === "phone" ? phoneRef.current : boxRefs.current[0])?.focus(); }, [step]);

  useEffect(() => {
    if (step !== "otp" || left <= 0) return;
    const t = setTimeout(() => setLeft(l => l - 1), 1000);
    return () => clearTimeout(t);
  }, [step, left]);

  const send = async e => {
    e?.preventDefault();
    if (phone.length !== 10) { setErr("Please enter your 10-digit WhatsApp number."); return; }
    setBusy(true); setErr("");
    try {
      const res = await sendOtp(phone);
      setShown(res.phone || "+91 " + groupPhone(phone));
      setOtp(EMPTY_OTP); tried.current = "";
      setLeft(RESEND_AFTER);
      setStep("otp");
      boxRefs.current[0]?.focus();                  // a resend stays on this step: start again at box 1
    } catch (ex) { setErr(ex.message); }
    setBusy(false);
  };

  const wrongCode = msg => {
    setErr(msg);
    setOtp(EMPTY_OTP); tried.current = "";
    const row = rowRef.current;                     // replay the shake
    if (row) { row.classList.remove("shake"); void row.offsetWidth; row.classList.add("shake"); }
    boxRefs.current[0]?.focus();
  };

  const verify = async code => {
    if (code.length < OTP_LEN) { setErr("Enter the 4-digit code."); return; }
    setBusy(true); setErr("");
    try {
      const me = await verifyOtp(phone, code);
      setDone(true);
      setTimeout(() => useStudio.setState({ owner: me }), 600);   // the studio opens
    } catch (ex) { setBusy(false); wrongCode(ex.message); }
  };

  // Auto-verify once all 4 boxes are filled
  useEffect(() => {
    const code = otp.join("");
    if (step === "otp" && code.length === OTP_LEN && !busy && tried.current !== code) {
      tried.current = code;
      verify(code);
    }
  }, [otp, step, busy]);                            // eslint-disable-line react-hooks/exhaustive-deps

  const onPhone = e => {
    let d = e.target.value.replace(/\D/g, "");
    // Deleting just the display space removes the digit before it instead of doing nothing
    if (d === phone && e.target.value.length < groupPhone(phone).length) d = phone.slice(0, 4) + phone.slice(5);
    // a pasted "+91 98765 43210" or "098765 43210" keeps just the 10-digit number
    if (d.length > 10 && (d.startsWith("91") || d.startsWith("0"))) d = d.slice(-10);
    setPhone(d.slice(0, 10)); setErr("");
  };

  const onBox = (i, value) => {
    const d = value.replace(/\D/g, "");
    setErr("");
    const next = [...otp];
    if (!d) { next[i] = ""; setOtp(next); return; }
    // Several digits at once = a paste or autofill: spread them over the boxes from here
    const chars = d.slice(0, OTP_LEN - i).split("");
    chars.forEach((c, k) => { next[i + k] = c; });
    setOtp(next);
    boxRefs.current[Math.min(i + chars.length, OTP_LEN - 1)]?.focus();
  };

  const onBoxKey = (i, e) => {
    if (e.key === "Backspace" && !otp[i] && i > 0) {
      e.preventDefault();
      const next = [...otp]; next[i - 1] = ""; setOtp(next);
      boxRefs.current[i - 1]?.focus();
    } else if (e.key === "ArrowLeft" && i > 0) boxRefs.current[i - 1]?.focus();
    else if (e.key === "ArrowRight" && i < OTP_LEN - 1) boxRefs.current[i + 1]?.focus();
  };

  if (step === "phone") {
    const ok = phone.length === 10;
    return (
      <form key="phone" className="wl-step" onSubmit={send} noValidate>
        <label htmlFor="wlPhone" className="wl-lab">Your WhatsApp number</label>
        <div className={"wl-phone" + (ok ? " ok" : "")}>
          <span aria-hidden="true">+91</span>
          <input id="wlPhone" ref={phoneRef} type="tel" inputMode="numeric" autoComplete="tel-national"
            aria-describedby="wlPhoneHint" placeholder="98765 43210" value={groupPhone(phone)} onChange={onPhone} />
          {ok && <CheckCircle2 className="wl-phone-ok" aria-hidden="true" />}
        </div>
        <p id="wlPhoneHint" className={"wl-hint" + (ok ? " ok" : "")} aria-live="polite">
          {ok ? "Looks good" : phone ? `${phone.length} of 10 digits` : "10-digit mobile number, without +91"}
        </p>
        <p className="wl-err" role="alert">{err}</p>
        <button type="submit" className="btn-next wl-btn" disabled={busy}>
          {busy ? <><Spinner />Sending…</> : <><MessageCircle aria-hidden="true" />Send OTP on WhatsApp</>}
        </button>
      </form>
    );
  }

  return (
    <form key="otp" className="wl-step" onSubmit={e => { e.preventDefault(); verify(otp.join("")); }} noValidate>
      <button type="button" className="wl-back" onClick={() => { setStep("phone"); setErr(""); }} disabled={done}>
        <ArrowLeft aria-hidden="true" />Change number
      </button>
      <p className="wl-lab" id="wlOtpLab">Enter the 4-digit code we sent on WhatsApp to <b>{shown}</b></p>
      <div className="wl-otp-row" ref={rowRef} role="group" aria-labelledby="wlOtpLab">
        {otp.map((v, i) => (
          <input key={i} ref={el => { boxRefs.current[i] = el; }} className={"wl-otp-box" + (v ? " filled" : "")}
            type="text" inputMode="numeric" autoComplete={i === 0 ? "one-time-code" : "off"} aria-label={`Digit ${i + 1} of ${OTP_LEN}`}
            value={v} disabled={done} onFocus={e => e.target.select()}
            onChange={e => onBox(i, e.target.value)} onKeyDown={e => onBoxKey(i, e)} />
        ))}
      </div>
      <p className="wl-demo">Demo: use OTP <b>1234</b></p>
      <p className="wl-err" role="alert">{err}</p>
      <button type="submit" className={"btn-next wl-btn" + (done ? " done" : "")} disabled={busy}>
        {done ? <><CheckCircle2 aria-hidden="true" />Verified</> : busy ? <><Spinner />Checking…</> : "Verify & continue →"}
      </button>
      <button type="button" className="wl-link" onClick={send} disabled={busy || left > 0}>
        {left > 0 ? `Resend code in ${left}s` : "Resend code"}
      </button>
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
          <p className="wl-sub">We'll send a 4-digit code on WhatsApp. No password needed.</p>
          <WhatsAppLogin />
        </section>
      </main>
    </div>
  );
}
