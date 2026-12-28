// "Privacy" pop-up (account menu): which apps are connected to this account (Muse), disconnect them, or delete the account.
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useStudio } from "../store.js";
import { planDate } from "./Account.jsx";

async function send(path, body) {
  const r = await fetch(path, body ? { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { credentials: "same-origin" });
  const res = await r.json().catch(() => ({}));
  if (!res.success) throw new Error(res.error || "Something went wrong. Please try again.");
  return res;
}

export default function PrivacyModal() {
  const close = useStudio(s => s.closeModal);
  const [info, setInfo] = useState(null);           // { connections, designs, has_password }
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [deleting, setDeleting] = useState(false);  // the "Delete my account" form is open
  const [word, setWord] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => { send("/api/connections").then(setInfo).catch(ex => setErr(ex.message)); }, []);
  useEffect(() => {
    const onKey = e => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);

  const run = async (job) => {
    setBusy(true); setErr("");
    try { await job(); } catch (ex) { setErr(ex.message); }
    setBusy(false);
  };
  const disconnect = id => run(async () => {
    await send("/api/connections/remove", { id });
    setInfo(i => ({ ...i, connections: i.connections.filter(c => c.id !== id) }));
  });
  const deleteDesign = d => {
    if (!window.confirm(`Delete the ${d.type === "logo" ? "logo" : "menu card"} of ${d.name} for good?`)) return;
    run(async () => {
      await send("/api/designs/delete", { id: d.id });
      setInfo(i => ({ ...i, designs: i.designs.filter(x => x.id !== d.id) }));
    });
  };
  const deleteAccount = e => {
    e.preventDefault();
    run(async () => {
      await send("/api/account/delete", { confirm: word.trim(), password });
      useStudio.getState().resetAfterLogout();
    });
  };

  const field = "w-full mt-1 bg-[#fbfaf7] border border-[#9ca3af] text-[#1c1917] rounded-xl px-3 py-2.5 text-[16px] sm:text-sm";
  return (
    <div className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="pvTitle"
      onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="mm">
        <div className="mm-head">
          <div><h3 id="pvTitle">Privacy</h3><p>Connected apps and your account</p></div>
          <button type="button" className="mm-x" onClick={close} aria-label="Close" autoFocus><X /></button>
        </div>
        <div className="mm-body">
          {err && <p className="mm-err" role="alert">{err}</p>}
          <section className="mm-sec">
            <h4>Connected apps</h4>
            {!info && !err && <p className="mm-empty">Loading…</p>}
            {info && !info.connections.length && <p className="mm-empty">No apps are connected to your account.</p>}
            {info?.connections.map(c => (
              <div key={c.id} className="mm-row" style={{ cursor: "default" }}>
                <span className="mm-name">{c.name}<small>{c.can_change ? "Can make and change designs, and put your menu online" : "View only"} · since {planDate(c.since)}</small></span>
                <button type="button" className="px-3 py-2 rounded-xl border border-[#9ca3af] text-sm font-bold" disabled={busy}
                  onClick={() => disconnect(c.id)} aria-label={"Disconnect " + c.name}>Disconnect</button>
              </div>
            ))}
          </section>
          {info?.designs.length > 0 && (
            <section className="mm-sec">
              <h4>Designs made in connected apps</h4>
              <p className="mm-empty">They stay here after you disconnect, until you delete them.</p>
              {info.designs.map(d => (
                <div key={d.id} className="mm-row" style={{ cursor: "default" }}>
                  <span className="mm-name">{d.name}<small>{d.type === "logo" ? "Logo" : "Menu card"} · changed {planDate(d.changed)}</small></span>
                  <button type="button" className="px-3 py-2 rounded-xl border border-[#9ca3af] text-sm font-bold text-[#b91c1c]" disabled={busy}
                    onClick={() => deleteDesign(d)} aria-label={`Delete the ${d.type === "logo" ? "logo" : "menu card"} of ${d.name}`}>Delete</button>
                </div>
              ))}
            </section>
          )}
          {info && (
            <section className="mm-sec">
              <h4>Delete account</h4>
              {!deleting ? (
                <button type="button" className="text-sm font-bold text-[#b91c1c] underline py-2" onClick={() => { setDeleting(true); setErr(""); }}>Delete my account…</button>
              ) : (
                <form onSubmit={deleteAccount} className="space-y-3 text-sm" noValidate>
                  <p>This deletes your account, online menus, orders and saved designs <b>for good</b>. Printed QR codes will stop working.</p>
                  {info.has_password && <label className="block font-bold">Your password
                    <input type="password" autoComplete="current-password" className={field} value={password} onChange={e => setPassword(e.target.value)} /></label>}
                  <label className="block font-bold">Type DELETE to confirm
                    <input type="text" autoComplete="off" className={field} value={word} onChange={e => setWord(e.target.value)} /></label>
                  <div className="flex gap-2">
                    <button type="submit" disabled={busy || word.trim() !== "DELETE"} className="px-4 py-2.5 rounded-xl bg-[#b91c1c] disabled:opacity-50 text-white font-bold">Delete everything</button>
                    <button type="button" className="px-4 py-2.5 rounded-xl border border-[#9ca3af] font-bold" onClick={() => { setDeleting(false); setWord(""); setPassword(""); setErr(""); }}>Keep my account</button>
                  </div>
                </form>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
