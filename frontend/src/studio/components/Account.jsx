// Restaurant owner account: log in / sign up form, the login pop-up, and the account button in the top bar.
// Owners must be logged in to publish their phone menu and to see their kitchen orders.
import { useEffect, useRef, useState } from "react";
import { UserRound, LogIn, LogOut, ChefHat, LayoutDashboard, ExternalLink, X, Crown, Check, List, Download, CircleHelp, ShieldCheck } from "lucide-react";
import { useCanInstall, installApp } from "../../shared/pwa.js";
import { useStudio } from "../store.js";
import { getMe, login, signup, logout, getServerStatus } from "../../shared/auth.js";

// A published menu ({ brand, menu, ... }) by its link name
// Load a live online menu into the editor (account menu + dashboard "Edit menu")
export async function editPublishedMenu(slug) {
  try {
    const data = await fetchPublished(slug);
    useStudio.getState().loadPublishedMenu(slug, data);
  } catch (ex) { alert(ex.message); }
}

async function fetchPublished(slug) {
  const r = await fetch("/api/published-menu?slug=" + encodeURIComponent(slug), { credentials: "same-origin" });
  const res = await r.json().catch(() => ({}));
  if (!res.success || !res.data) throw new Error(res.error || "Could not load this menu.");
  return res.data;
}

// ---- "make sure someone is logged in" (opens the pop-up when nobody is) ----
let pending = null;

export async function ensureLoggedIn() {
  const s = useStudio.getState();
  if (s.owner) return s.owner;
  const me = await getMe();
  if (me) { useStudio.setState({ owner: me }); return me; }
  if (pending) pending.reject(new Error("AUTH_CANCELLED"));
  return new Promise((resolve, reject) => {
    pending = { resolve, reject };
    s.openModal("auth");
  });
}

function finishLogin(me) {
  useStudio.setState({ owner: me });
  if (pending) { pending.resolve(me); pending = null; }
}

// ---- the form (used in the pop-up and inside the QR pop-up) ----
export function AuthForm({ onDone, intro }) {
  const [mode, setMode] = useState("signup");      // "signup" | "login"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const emailRef = useRef(null);
  useEffect(() => { emailRef.current?.focus(); }, []);

  const submit = async e => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const me = await (mode === "signup" ? signup : login)(email, password);
      onDone(me);
    } catch (ex) {
      setErr(ex.message);
      setBusy(false);
    }
  };

  const field = "w-full bg-[#fbfaf7] border border-[#d6d3cb] text-[#1c1917] rounded-xl px-3 py-2.5 text-[16px] sm:text-sm focus:outline-none focus:border-[#15803d]";
  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <p className="text-xs text-[#78716c]">{intro || "Your account keeps your menu and orders private. Only you can change your menu and see its orders."}</p>
      <div className="grid grid-cols-2 gap-1 p-1 bg-[#f5f4ef] rounded-xl" role="tablist">
        {[["signup", "Create account"], ["login", "Log in"]].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => { setMode(k); setErr(""); }}
            className={"py-2 rounded-lg text-xs font-bold " + (mode === k ? "bg-white text-[#1c1917] shadow-sm" : "text-[#78716c]")}>{l}</button>
        ))}
      </div>
      <div>
        <label htmlFor="authEmail" className="block text-xs font-bold text-[#44403c] mb-1">Email</label>
        <input id="authEmail" ref={emailRef} type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} className={field} placeholder="you@restaurant.com" />
      </div>
      <div>
        <label htmlFor="authPassword" className="block text-xs font-bold text-[#44403c] mb-1">Password</label>
        <input id="authPassword" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} required minLength={8}
          value={password} onChange={e => setPassword(e.target.value)} className={field} placeholder={mode === "signup" ? "At least 8 characters" : ""} />
      </div>
      <p className="text-xs text-[#b91c1c] min-h-[1em]" role="alert">{err}</p>
      <button type="submit" disabled={busy} className="w-full py-3 bg-[#15803d] hover:bg-[#166534] disabled:opacity-60 text-white font-bold rounded-xl text-sm">
        {busy ? "Please wait…" : mode === "signup" ? "Create account" : "Log in"}
      </button>
    </form>
  );
}

// ---- the pop-up ----
export function AuthModal() {
  const close = useStudio(s => s.closeModal);
  // Closing without logging in cancels whatever was waiting for the login
  useEffect(() => () => { if (pending) { pending.reject(new Error("AUTH_CANCELLED")); pending = null; } }, []);
  useEffect(() => {
    const onKey = e => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);
  return (
    <div className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="authTitle"
      onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="bg-white border border-[#e7e5e0] max-w-sm w-full rounded-2xl p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-[#f0eee6] pb-3">
          <div className="flex items-center space-x-2"><UserRound className="w-5 h-5 text-[#b45309]" /><h3 id="authTitle" className="font-serif text-lg font-bold text-[#1c1917]">Your restaurant account</h3></div>
          <button onClick={close} className="text-[#78716c] hover:text-[#1c1917] p-1 rounded-lg text-xl leading-none" aria-label="Close">×</button>
        </div>
        <AuthForm onDone={me => { finishLogin(me); close(); }} />
      </div>
    </div>
  );
}

// ---- top bar button ----
export function AccountButton() {
  const owner = useStudio(s => s.owner);
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const canInstall = useCanInstall();          // the browser offers "install this app"

  useEffect(() => {
    if (!open) return;
    const onDoc = e => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const onKey = e => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);

  if (!owner) {
    return (
      <button type="button" className="login-btn" onClick={() => ensureLoggedIn().catch(() => {})}>
        <LogIn aria-hidden="true" /><span>Log in</span>
      </button>
    );
  }
  const doLogout = async () => {
    setOpen(false);
    try { await logout(); } catch { /* already logged out */ }
    useStudio.getState().resetAfterLogout();          // back to the Welcome page with a clean studio
  };
  const label = owner.label || owner.email || owner.phone;
  return (
    <div className="acct" ref={ref}>
      <button type="button" className="theme-toggle acct-btn is-in" onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open}
        aria-label={"Account: " + label} title={label}>
        <UserRound aria-hidden="true" />
      </button>
      {open && (
        <div className="acct-menu" role="menu">
          <div className="acct-email">{label}</div>
          {owner.premium
            ? <div className="acct-plan on"><Crown aria-hidden="true" />Premium · active until {planDate(owner.plan_until)}</div>
            : <button type="button" role="menuitem" className="acct-plan" onClick={() => { setOpen(false); ensurePremium().catch(() => {}); }}>
                <Crown aria-hidden="true" />Free plan · <b>Upgrade</b></button>}
          {owner.restaurants?.length > 0 && (
            <button type="button" role="menuitem" onClick={() => { setOpen(false); useStudio.getState().openModal("menus"); }}>
              <List aria-hidden="true" />Your online menus<span className="acct-count">{owner.restaurants.length}</span></button>
          )}
          <button type="button" role="menuitem" onClick={() => { setOpen(false); useStudio.getState().openDashboard(); }}><LayoutDashboard aria-hidden="true" />Dashboard</button>
          <a role="menuitem" href="/orders.html" target="_blank" rel="noopener"><ChefHat aria-hidden="true" />Orders</a>
          <button type="button" role="menuitem" onClick={() => { setOpen(false); useStudio.getState().openModal("help"); }}><CircleHelp aria-hidden="true" />Help &amp; tutorial</button>
          <button type="button" role="menuitem" onClick={() => { setOpen(false); useStudio.getState().openModal("privacy"); }}><ShieldCheck aria-hidden="true" />Privacy</button>
          {canInstall && <button type="button" role="menuitem" onClick={() => { setOpen(false); installApp(); }}><Download aria-hidden="true" />Install app</button>}
          <button role="menuitem" type="button" onClick={doLogout}><LogOut aria-hidden="true" />Log out</button>
        </div>
      )}
    </div>
  );
}

// ---- "Dishes on/off": switch single dishes of a live online menu on or off (e.g. sold out today) ----
export function ManageMenuModal() {
  const slug = useStudio(s => s.manageSlug);
  const owner = useStudio(s => s.owner);
  const close = useStudio(s => s.closeModal);
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState("");          // "c-i" being saved
  const [saved, setSaved] = useState("");
  const rest = owner?.restaurants?.find(r => r.slug === slug);

  useEffect(() => { fetchPublished(slug).then(setData).catch(ex => setErr(ex.message)); }, [slug]);
  useEffect(() => {
    const onKey = e => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);

  const toggle = async (c, i, available) => {
    const key = c + "-" + i;
    setSaving(key); setErr(""); setSaved("");
    try {
      const r = await fetch("/api/menu/availability", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, c, i, available })
      });
      const res = await r.json().catch(() => ({}));
      if (!res.success) throw new Error(res.error || "Could not save. Please try again.");
      setData(d => {
        const next = JSON.parse(JSON.stringify(d));
        next.menu.categories[c].items[i].available = available;
        return next;
      });
      setSaved(key);
    } catch (ex) { setErr(ex.message); }
    setSaving("");
  };

  const cats = data?.menu?.categories || [];
  const off = cats.reduce((n, c) => n + (c.items || []).filter(it => it.available === false).length, 0);
  return (
    <div className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="mmTitle"
      onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="mm">
        <div className="mm-head">
          <div>
            <h3 id="mmTitle">Dishes on / off</h3>
            <p>{rest?.name || data?.brand?.name || slug} · changes show on the online menu straight away</p>
          </div>
          <button type="button" className="mm-x" onClick={close} aria-label="Close"><X /></button>
        </div>
        <div className="mm-body">
          {err && <p className="mm-err" role="alert">{err}</p>}
          {!data && !err && <p className="mm-empty">Loading menu…</p>}
          {cats.map((cat, c) => (
            <section key={c} className="mm-sec">
              <h4>{cat.name}</h4>
              {(cat.items || []).map((it, i) => {
                const on = it.available !== false;
                const key = c + "-" + i;
                return (
                  <label key={key} className={"mm-row" + (on ? "" : " off")}>
                    <span className="mm-name">{it.name}<small>{on ? (saved === key ? "Saved · available" : "Available") : (saved === key ? "Saved · not available" : "Not available")}</small></span>
                    <span className="ms-toggle"><input type="checkbox" checked={on} disabled={saving === key}
                      onChange={e => toggle(c, i, e.target.checked)} aria-label={(on ? "Turn off " : "Turn on ") + it.name} /><i /></span>
                  </label>
                );
              })}
            </section>
          ))}
        </div>
        <div className="mm-foot">
          <span>{data ? (off ? `${off} dish${off === 1 ? "" : "es"} turned off` : "All dishes are on") : ""}</span>
          {rest?.url && <a href={rest.url} target="_blank" rel="noopener" className="mm-open"><ExternalLink aria-hidden="true" />Open online menu</a>}
        </div>
      </div>
    </div>
  );
}

// ---- "Today's special": up to 3 dishes of a live online menu, shown at the top of it until the owner changes them ----
const MAX_SPECIALS = 3;      // same limit as server.py
export function SpecialsModal() {
  const slug = useStudio(s => s.manageSlug);
  const owner = useStudio(s => s.owner);
  const close = useStudio(s => s.closeModal);
  const [data, setData] = useState(null);
  const [picked, setPicked] = useState([]);          // ["c-i", ...]
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const rest = owner?.restaurants?.find(r => r.slug === slug);
  const cats = data?.menu?.categories || [];

  useEffect(() => {
    fetchPublished(slug).then(d => {
      setData(d);
      setPicked((d.menu?.categories || []).flatMap((cat, c) => (cat.items || []).flatMap((it, i) => (it.special ? [c + "-" + i] : []))));
    }).catch(ex => setErr(ex.message));
  }, [slug]);
  useEffect(() => {
    const onKey = e => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);

  const choose = next => { setPicked(next); setSaved(false); setErr(""); };
  const save = async () => {
    setSaving(true); setErr(""); setSaved(false);
    try {
      const items = picked.map(key => { const [c, i] = key.split("-").map(Number); return { c, i, name: cats[c].items[i].name }; });
      const r = await fetch("/api/menu/specials", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, items })
      });
      const res = await r.json().catch(() => ({}));
      if (!res.success) throw new Error(res.error || "Could not save. Please try again.");
      setSaved(true);
    } catch (ex) { setErr(ex.message); }
    setSaving(false);
  };

  const full = picked.length >= MAX_SPECIALS;
  return (
    <div className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="spTitle"
      onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="mm">
        <div className="mm-head">
          <div>
            <h3 id="spTitle">Today's special</h3>
            <p>{rest?.name || data?.brand?.name || slug} · choose up to {MAX_SPECIALS} dishes to show at the top of the online menu. They stay there until you change them.</p>
          </div>
          <button type="button" className="mm-x" onClick={close} aria-label="Close"><X /></button>
        </div>
        <div className="mm-body">
          {!data && !err && <p className="mm-empty">Loading menu…</p>}
          {cats.map((cat, c) => (
            <section key={c} className="mm-sec">
              <h4>{cat.name}</h4>
              {(cat.items || []).map((it, i) => {
                const key = c + "-" + i;
                const on = picked.includes(key);
                const locked = saving || (full && !on);
                return (
                  <label key={key} className={"mm-row" + (locked ? " locked" : "")}>
                    <span className={"mm-name" + (it.available === false ? " sold-out" : "")}>{it.name}{it.available === false && <small>Not available</small>}</span>
                    <input type="checkbox" className="mm-check" checked={on} disabled={locked}
                      onChange={e => choose(e.target.checked ? [...picked, key] : picked.filter(k => k !== key))} />
                  </label>
                );
              })}
            </section>
          ))}
        </div>
        {err && <p className="mm-err mm-err-foot" role="alert">{err}</p>}
        <div className="mm-foot">
          <span role="status">{saved ? (picked.length ? "Saved · on your online menu now" : "Saved · no specials shown") : `${picked.length} of ${MAX_SPECIALS} chosen`}</span>
          <span className="mm-actions">
            {picked.length > 0 && <button type="button" className="btn-text" disabled={saving} onClick={() => choose([])}>Clear all</button>}
            <button type="button" className="online-btn" disabled={!data || saving} onClick={save}>{saving ? "Saving…" : "Save"}</button>
          </span>
        </div>
      </div>
    </div>
  );
}

// ---- Premium plan (₹100/month): more than 20 dishes online, and online ordering ----
// Paid with Razorpay when the server has the keys (status.payments, see payments.py on the server).
// Otherwise, DEMO: "Activate" turns premium on without taking money (/api/plan/activate, needs DEMO_PREMIUM=1).
let premiumPending = null;

// Razorpay Checkout's script, loaded the first time someone pays
let razorpayLoading = null;
function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (!razorpayLoading) {
    razorpayLoading = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      s.async = true;
      s.onload = () => window.Razorpay ? resolve(window.Razorpay) : reject(new Error("Could not load the payment window."));
      s.onerror = () => { razorpayLoading = null; s.remove(); reject(new Error("Could not load the payment window. Check your internet and try again.")); };
      document.head.appendChild(s);
    });
  }
  return razorpayLoading;
}

const postJson = async (url, body) => {
  const r = await fetch(url, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}) });
  const res = await r.json().catch(() => ({}));
  if (r.status === 401) useStudio.setState({ owner: null });
  return res;
};

// Razorpay: order from our server -> Checkout -> our server checks the signature. Resolves the fresh owner,
// or null when the owner closed the payment window.
async function payWithRazorpay() {
  const [Razorpay, order] = await Promise.all([loadRazorpay(), postJson("/api/plan/order")]);
  if (!order.success) throw new Error(order.error || "Could not start the payment. Please try again.");
  return new Promise((resolve, reject) => {
    const rzp = new Razorpay({
      key: order.key_id, order_id: order.order_id, amount: order.amount, currency: order.currency,
      name: "D Menu", description: "Premium · 30 days", prefill: order.prefill || {},
      theme: { color: "#7A1E2E" },
      handler: async (resp) => {
        try {
          const res = await postJson("/api/plan/verify", resp);
          if (!res.success) throw new Error(res.error || "We could not confirm this payment.");
          resolve(res);
        } catch (ex) { reject(ex); }
      },
      modal: { ondismiss: () => resolve(null) },
    });
    // A failed try (e.g. card declined): Checkout stays open so the owner can try another way; just note why
    rzp.on("payment.failed", (resp) => { lastPayError = resp?.error?.description || "The payment failed."; });
    lastPayError = "";
    rzp.open();
  });
}
let lastPayError = "";

// Opens the Premium pop-up. Resolves "active" (premium is on) or "noorder" (publish without ordering);
// rejects with code PREMIUM_CANCELLED when the owner closes it.
// noAlt: hide "Publish without ordering" (e.g. when the pop-up comes from picking the Online Order goal).
export function ensurePremium(reasons = [], dishes = 0, limit = 20, used = [], noAlt = false) {
  if (useStudio.getState().owner?.premium) return Promise.resolve("active");
  if (premiumPending) premiumPending.reject(cancelled());
  return new Promise((resolve, reject) => {
    premiumPending = { resolve, reject };
    useStudio.setState({ premiumAsk: { reasons, dishes, limit, used, noAlt } });
  });
}
function cancelled() {
  const e = new Error("Not done. This needs the premium plan.");
  e.code = "PREMIUM_CANCELLED";
  return e;
}

// Free plan: 3 logos, 3 menu cards (per restaurant name) and 3 menu photo readings.
// Asks the server before a download / photo reading; when the free plan is used up it opens the Premium pop-up.
// Resolves when allowed (or premium was activated); rejects with PREMIUM_CANCELLED otherwise.
export async function requireFree(kind, name = "", undo = false) {
  const st = useStudio.getState();
  if (st.owner?.premium) return;
  let r, res;
  try {
    r = await fetch("/api/usage/claim", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, name: name || st.brand.name, id: st.runId, undo }) });
    res = await r.json().catch(() => null);
  } catch { return; }                       // server not reachable: don't block the person
  if (!res) return;
  if (r.status === 402 && res.premium_required) {
    await ensurePremium(res.reasons || [kind], 0, res.limit, res.used || []);   // throws PREMIUM_CANCELLED on cancel
    return;
  }
  if (r.status === 401) { useStudio.setState({ owner: null }); throw Object.assign(new Error("Please log in again."), { code: "AUTH_REQUIRED" }); }
  getMe().then(me => { if (me) useStudio.setState({ owner: me }); });   // fresh counts for the hints
}

// "Your files are ready": the logo / menu card of this trip now counts as made (no pop-up here;
// step 1 already checked, and the download buttons ask again if needed).
export async function noteMade(kinds) {
  const st = useStudio.getState();
  if (!st.owner || st.owner.premium || !kinds.length) return;
  await Promise.all(kinds.map(kind => fetch("/api/usage/claim", { method: "POST", credentials: "same-origin",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, name: st.brand.name, id: st.runId }) }).catch(() => {})));
  getMe().then(me => { if (me) useStudio.setState({ owner: me }); });
}

// One online menu per account (one email or phone number), Premium too: the one it already has, or null.
export function hasOnlineMenu(owner) {
  const rests = owner?.restaurants || [];
  return rests.length >= (owner?.limits?.onlinemenu ?? 1) ? rests[0] : null;
}

// Free plan: 3 logos and 3 menu cards per account.
// Which of the picked goals are already used up? -> [{ kind, names }]
const CREATE_KINDS = ["logo", "menucard"];
export function usedUp(goals) {
  const { owner } = useStudio.getState();
  if (!owner || owner.premium) return [];
  const usage = owner.usage || {}, limits = owner.limits || {};
  return CREATE_KINDS.filter(k => goals[k])
    .filter(k => (usage[k] || []).length >= (limits[k] ?? 3))
    .map(k => ({ kind: k, names: (usage[k] || []).map(e => e.name).filter(Boolean) }));
}
export const KIND_LABEL = { logo: "logo", menucard: "menu card", onlinemenu: "online menu" };

// Before a new logo / menu card / online menu is started: when the free ones are used up, ask for premium.
// Resolves true to go on, false when the Premium pop-up was closed.
export async function checkCreate(goals) {
  const used = usedUp(goals);
  if (!used.length) return true;
  try {
    await ensurePremium(used.map(u => u.kind), 0, 0, Object.fromEntries(used.map(u => [u.kind, u.names])));
    return true;
  } catch { return false; }
}

// Runs fn only when the free plan allows it (or premium is on). Closing the Premium pop-up just does nothing.
export const withFree = (kind, getName, fn) => async (...args) => {
  try { await requireFree(kind, typeof getName === "function" ? getName() : getName); }
  catch (e) { if (e.code === "PREMIUM_CANCELLED") return; alert(e.message); return; }
  return fn(...args);
};
function endPremiumAsk(result) {
  useStudio.setState({ premiumAsk: null });
  if (!premiumPending) return;
  if (result === "cancel") premiumPending.reject(cancelled()); else premiumPending.resolve(result);
  premiumPending = null;
}

export const planDate = iso => { try { return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }); } catch { return ""; } };

export function PremiumModal() {
  const ask = useStudio(s => s.premiumAsk);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const btnRef = useRef(null);
  const reasons = ask?.reasons || [];
  const onlyOrdering = reasons.length === 1 && reasons[0] === "ordering" && !ask?.noAlt;
  // used: names for every reason ([...]) or per reason ({ logo: [...], menucard: [...] })
  const usedFor = k => (Array.isArray(ask?.used) ? ask.used : (ask?.used || {})[k] || []).join(", ");
  const limits = useStudio(s => s.owner?.limits) || {};
  const freeN = k => limits[k] ?? 3;
  const [canActivate, setCanActivate] = useState(null);   // null = still asking the server
  const [canPay, setCanPay] = useState(false);              // Razorpay keys set on the server
  useEffect(() => { getServerStatus().then(s => { setCanPay(!!s.payments); setCanActivate(!!s.payments || !!s.demo_premium); }); }, []);

  useEffect(() => {
    btnRef.current?.focus();
    const onKey = e => { if (e.key === "Escape") endPremiumAsk("cancel"); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const activate = async () => {
    setBusy(true); setErr("");
    try {
      let res;
      if (canPay) {
        res = await payWithRazorpay();
        if (!res) { setErr(lastPayError ? lastPayError + " No money was taken." : ""); setBusy(false); return; }
      } else {
        const r = await fetch("/api/plan/activate", { method: "POST", credentials: "same-origin" });
        res = await r.json().catch(() => ({}));
        if (!res.success) throw new Error(res.error || "Could not activate. Please try again.");
      }
      useStudio.setState({ owner: res });
      endPremiumAsk("active");
    } catch (ex) { setErr(ex.message); setBusy(false); }
  };

  return (
    <div className="pm-overlay" role="dialog" aria-modal="true" aria-labelledby="pmTitle"
      onMouseDown={e => { if (e.target === e.currentTarget) endPremiumAsk("cancel"); }}>
      <div className="pm">
        <span className="pm-badge"><Crown aria-hidden="true" />Premium</span>
        <h3 id="pmTitle">Go Premium · ₹100<small>/month</small></h3>
        {reasons.length > 0 && (
          <ul className="pm-why">
            {reasons.includes("dishes") && <li>Your menu has <b>{ask.dishes} dishes</b>. The free plan allows up to {ask.limit || 20} on the online menu.</li>}
            {reasons.includes("ordering") && <li><b>Online ordering</b> is a premium feature.</li>}
            {reasons.includes("logo") && <li>The free plan includes <b>{freeN("logo")} logos</b>{usedFor("logo") ? <> and you already made them for <b>{usedFor("logo")}</b></> : ""}.</li>}
            {reasons.includes("menucard") && <li>The free plan includes <b>{freeN("menucard")} menu cards</b>{usedFor("menucard") ? <> and you already made them for <b>{usedFor("menucard")}</b></> : ""}.</li>}
            {reasons.includes("ocr") && <li>You've used your <b>{ask.limit || 3} free menu photo readings</b>.</li>}
          </ul>
        )}
        <ul className="pm-list">
          <li><Check aria-hidden="true" />Unlimited logos &amp; menu cards</li>
          <li><Check aria-hidden="true" />Unlimited menu photo reading</li>
          <li><Check aria-hidden="true" />Unlimited dishes on your online menu</li>
          <li><Check aria-hidden="true" />Customers order from the table</li>
          <li><Check aria-hidden="true" />Orders screen and daily reports</li>
        </ul>
        {err && <p className="pm-err" role="alert">{err}</p>}
        {canActivate !== false && <button ref={btnRef} type="button" className="btn-next pm-go" onClick={activate} disabled={busy || canActivate === null}>
          {busy ? (canPay ? "Paying…" : "Activating…") : (canPay ? "Pay ₹100 · Razorpay" : "Activate premium (demo)")}
        </button>}
        {onlyOrdering && <button type="button" className="pm-alt" onClick={() => endPremiumAsk("noorder")} disabled={busy}>Publish without ordering (free)</button>}
        <button type="button" className="pm-cancel" onClick={() => endPremiumAsk("cancel")} disabled={busy}>Cancel</button>
        {canActivate !== null && <p className="pm-note">{canPay ? "₹100 for 30 days by UPI, card or netbanking. Paying again adds 30 more days. No auto-renewal."
          : canActivate ? "Demo: no money is charged. Premium stays on for 30 days." : "Premium can't be bought here yet."}</p>}
      </div>
    </div>
  );
}

// ---- "Your online menu link": every new online menu gets its own link, e.g. /spice-garden-indiranagar ----
// Two restaurants with the same name can't share a link: the area/city tells them apart, and the server checks it.
let linkPending = null;

// Same rules as slugify() on the server: 'Spice Garden & Co.' -> 'spice-garden-co'
export function slugify(text) {
  const s = String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "menu";
  return ["index", "m", "orders", "api", "assets", "icons", "wa-media", "offline"].includes(s) ? s + "-menu" : s;
}

// Resolves with the chosen link; rejects with code LINK_CANCELLED when the pop-up is closed.
export function ensureLink(opts = {}) {
  if (linkPending) linkPending.reject(linkCancelled());
  return new Promise((resolve, reject) => {
    linkPending = { resolve, reject };
    useStudio.setState({ linkAsk: { error: opts.error || "", suggestion: opts.suggestion || "" } });
  });
}
function linkCancelled() {
  const e = new Error("Not published. Choose a link for your online menu to publish it.");
  e.code = "LINK_CANCELLED";
  return e;
}
function endLinkAsk(link) {
  useStudio.setState({ linkAsk: null });
  if (!linkPending) return;
  if (link) linkPending.resolve(link); else linkPending.reject(linkCancelled());
  linkPending = null;
}

// "42 MG Road, Indiranagar, Bengaluru" -> "Indiranagar"
const areaFromAddress = (addr) => {
  const parts = String(addr || "").split(",").map(p => p.trim()).filter(Boolean);
  return parts.length >= 2 ? parts[1] : "";
};

export function LinkModal() {
  const ask = useStudio(s => s.linkAsk);
  const name = useStudio(s => s.brand.name);
  const address = useStudio(s => s.menu.shop.address);
  const [area, setArea] = useState(() => areaFromAddress(address));
  const [link, setLink] = useState(() => ask?.suggestion || slugify(name + " " + areaFromAddress(address)));
  const [edited, setEdited] = useState(!!ask?.suggestion);      // typed by hand: stop following name + area
  const [check, setCheck] = useState({ state: "checking" });    // checking | ok | taken | error
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = e => { if (e.key === "Escape") endLinkAsk(null); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Link follows name + area until the owner edits it
  useEffect(() => { if (!edited) setLink(slugify(name + " " + area)); }, [area, name, edited]);

  // Live check, 300 ms after typing stops
  useEffect(() => {
    const clean = slugify(link);
    setCheck({ state: "checking" });
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const r = await fetch("/api/link-check?link=" + encodeURIComponent(clean), { credentials: "same-origin" });
        const res = await r.json();
        if (!alive) return;
        if (!res.success) throw new Error(res.error || "");
        setCheck(res.available ? { state: "ok", link: res.link } : { state: "taken", link: res.link, suggestion: res.suggestion });
      } catch { if (alive) setCheck({ state: "error" }); }
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [link]);

  const clean = slugify(link);
  const ok = check.state === "ok" && check.link === clean;
  const submit = e => { e.preventDefault(); if (ok) endLinkAsk(clean); };

  return (
    <div className="pm-overlay" role="dialog" aria-modal="true" aria-labelledby="lkTitle"
      onMouseDown={e => { if (e.target === e.currentTarget) endLinkAsk(null); }}>
      <form className="pm lk" onSubmit={submit} noValidate>
        <h3 id="lkTitle">Your online menu link</h3>
        <p className="lk-lead">Customers open this link when they scan your QR code. Add your area so it's unique, even if another restaurant has the same name.</p>
        {ask?.error && <p className="pm-err" role="alert">{ask.error}</p>}

        <label className="lk-lab" htmlFor="lkArea">Area or city <span>(optional)</span></label>
        <input id="lkArea" className="ms-field" placeholder="e.g. Indiranagar, Bengaluru" value={area} onChange={e => setArea(e.target.value)} />

        <label className="lk-lab" htmlFor="lkLink">Link</label>
        <div className="lk-link">
          <span aria-hidden="true">…/</span>
          <input id="lkLink" ref={inputRef} value={link} spellCheck={false} autoCapitalize="none"
            onChange={e => { setEdited(true); setLink(e.target.value.toLowerCase().replace(/\s+/g, "-")); }} />
        </div>
        <p className={"lk-status " + check.state} aria-live="polite">
          {check.state === "checking" && "Checking…"}
          {check.state === "ok" && <>✓ Available: <b>/{clean}</b></>}
          {check.state === "taken" && <>✗ <b>{check.link}</b> is already used by another menu.</>}
          {check.state === "error" && "Could not check the link. Is the server running?"}
        </p>
        {check.state === "taken" && check.suggestion && (
          <button type="button" className="pm-alt lk-sug" onClick={() => { setEdited(true); setLink(check.suggestion); }}>Use {check.suggestion}</button>
        )}

        <button type="submit" className="btn-next pm-go" disabled={!ok}>Publish with this link</button>
        <button type="button" className="pm-cancel" onClick={() => endLinkAsk(null)}>Cancel</button>
      </form>
    </div>
  );
}
