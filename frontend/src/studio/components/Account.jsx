// Restaurant owner account: log in / sign up form, the login pop-up, and the account button in the top bar.
// Owners must be logged in to publish their phone menu and to see their kitchen orders.
import { useEffect, useRef, useState } from "react";
import { UserRound, LogIn, LogOut, ChefHat, ToggleRight, Pencil, ExternalLink, X } from "lucide-react";
import { useStudio } from "../store.js";
import { getMe, login, signup, logout } from "../../shared/auth.js";

// A published menu ({ brand, menu, ... }) by its link name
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
  const editMenu = async (slug) => {
    setOpen(false);
    try {
      const data = await fetchPublished(slug);
      useStudio.getState().loadPublishedMenu(slug, data);
    } catch (ex) { alert(ex.message); }
  };
  return (
    <div className="acct" ref={ref}>
      <button type="button" className="theme-toggle acct-btn is-in" onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open}
        aria-label={"Account: " + label} title={label}>
        <UserRound aria-hidden="true" />
      </button>
      {open && (
        <div className="acct-menu" role="menu">
          <div className="acct-email">{label}</div>
          {owner.restaurants?.length > 0 && (
            <div className="acct-rests">
              <span className="acct-h">My online menus</span>
              {owner.restaurants.map(r => (
                <div key={r.slug} className="acct-rest">
                  <a className="acct-rest-name" href={r.url} target="_blank" rel="noopener" title="Open the online menu">{r.name}</a>
                  <div className="acct-rest-btns">
                    <button type="button" role="menuitem" onClick={() => { setOpen(false); useStudio.getState().openManage(r.slug); }}><ToggleRight aria-hidden="true" />Dishes on/off</button>
                    <button type="button" role="menuitem" onClick={() => editMenu(r.slug)}><Pencil aria-hidden="true" />Edit menu</button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <a role="menuitem" href="/orders.html" target="_blank" rel="noopener"><ChefHat aria-hidden="true" />Kitchen orders</a>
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
