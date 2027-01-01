import { useEffect, useRef, useState } from "react";
import { FileText, X, Edit3, Sparkles, Plus, QrCode, List, ToggleRight, Pencil, ExternalLink, Star } from "lucide-react";
import { useStudio, cleanMenu } from "../store.js";
import { publishWithPremium } from "./menuExport.js";
import { AuthForm, editPublishedMenu } from "./Account.jsx";
import { parseRawTextLocally, findCurrency, qrDataUrl, downloadQrCard, qrCardCanvas, canvasToJpegDataUrl, fileBase } from "../../shared/files.js";
import WhatsAppButton from "./WhatsAppButton.jsx";
import { parseOcrMenuText } from "../../shared/menuPhoto.js";

function ModalShell({ id, maxW, extra = "", children }) {
  const close = useStudio(s => s.closeModal);
  useEffect(() => {
    const onKey = e => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);
  return (
    <div id={id} className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className={`bg-white border border-[#e7e5e0] ${maxW} w-full rounded-2xl p-6 shadow-2xl ${extra}`}>{children}</div>
    </div>
  );
}

function ModalHead({ Icon, title }) {
  const close = useStudio(s => s.closeModal);
  return (
    <div className="flex items-center justify-between border-b border-[#f0eee6] pb-3">
      <div className="flex items-center space-x-2">
        <Icon className="w-5 h-5 text-[#b45309]" />
        <h3 className="font-serif text-lg font-bold text-[#1c1917]">{title}</h3>
      </div>
      <button onClick={close} className="text-[#78716c] hover:text-[#1c1917] p-1 rounded-lg" aria-label="Close"><X className="w-5 h-5" /></button>
    </div>
  );
}

const EXAMPLE_TEXT = `[Starters]
Crispy Cheese Corn Balls - Crunchy outside, cheesy inside - Rs. 160
Tandoori Mushroom Tikka - Smoky juicy full of flavor - Rs. 180
Crispy Honey Chilli Potatoes - Sweet and spicy - Rs. 150

[Main Course]
Dal Tadka - Yellow lentils with cumin garlic tadka - Rs. 59
Kadhai Paneer - Cottage cheese tossed with bell peppers - Rs. 115
Tawa Roti Butter - Fresh handmade flatbread - Rs. 10`;

// MODAL: PASTE RAW MENU TEXT
export function RawTextModal() {
  const close = useStudio(s => s.closeModal);
  const menuLoaded = useStudio(s => s.menuLoaded);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const t = text.trim();
    if (!t) return;
    setBusy(true);
    // The same reader as menu photos: it understands Indian prices ("₹ 70", "Rs.120", "180/-", half/full "280/450")
    let categories = parseOcrMenuText(t);
    if (!categories.length) {
      try {
        const res = await fetch("/api/parse-text", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: t }) });
        const data = await res.json();
        if (!(data.success && data.menu)) { setBusy(false); return; }
        categories = data.menu.categories;
      } catch {
        categories = parseRawTextLocally(t);   // server not reachable: sort it in the browser
      }
    }
    menuLoaded(categories, findCurrency([t]) === "AED " ? "AED " : "");   // other signs are left to the owner
    close();
  };

  return (
    <ModalShell id="rawTextModal" maxW="max-w-2xl" extra="space-y-4">
      <ModalHead Icon={FileText} title="Paste or Type Menu" />
      <p className="text-xs text-[#78716c]">Paste your unformatted menu text below. Sections, dishes, descriptions, and prices are automatically organized.</p>
      <textarea id="rawMenuTextArea" rows={10} autoFocus value={text} onChange={e => setText(e.target.value)}
        className="w-full bg-[#fbfaf7] border border-[#d6d3cb] rounded-xl p-3 text-xs font-mono text-[#1c1917] focus:border-[#c2410c] focus:outline-none"
        placeholder={"[Starters]\nCrispy Cheese Corn Balls - Crunchy outside, cheesy inside - Rs. 160\nTandoori Mushroom Tikka - Smoky juicy full of flavor - Rs. 180\n\n[Main Course]\nDal Tadka - Yellow lentils with cumin garlic tadka - Rs. 59\nPaneer Butter Masala - Rich creamy tomato gravy - Rs. 115\nTawa Roti Butter - Fresh handmade flatbread - Rs. 10"} />
      <div className="flex items-center justify-between pt-2">
        <button onClick={() => setText(EXAMPLE_TEXT)} className="text-xs text-[#b45309] font-bold hover:underline">Insert Sample Menu Text</button>
        <div className="flex space-x-2">
          <button onClick={close} className="px-4 py-2 bg-white hover:bg-[#f5f4ef] text-[#44403c] border border-[#d6d3cb] rounded-xl text-xs font-semibold">Cancel</button>
          <button onClick={submit} disabled={busy} className="px-5 py-2 bg-[#1c1917] hover:bg-[#292524] text-white font-bold rounded-xl text-xs shadow-sm">Organize &amp; Generate</button>
        </div>
      </div>
    </ModalShell>
  );
}

// MODAL: MANAGE ITEMS & PHOTOS
export function ItemEditorModal() {
  const s = useStudio();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const line = "bg-transparent border-b border-[#e7e5e0] focus:outline-none focus:border-[#c2410c]";

  // ML DIETARY TAGGER: a Naive Bayes model on the server (ml.py) reads each dish and suggests tags.
  const autoTagWithAI = async () => {
    setBusy(true); setStatus("Reading your dishes…");
    try {
      const r = await fetch("/api/ml/tag-menu", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ categories: cleanMenu(s.menu).categories }) });
      const res = await r.json();
      if (!res.success) throw new Error(res.error);
      const { dishes, tags } = s.applyAiTags(res.predictions);
      setStatus(tags ? `✨ Added ${tags} tag${tags > 1 ? "s" : ""} to ${dishes} dish${dishes > 1 ? "es" : ""}. Check them below; you can edit any tag.`
                     : "✨ Nothing to add: every dish already has the tags the model is confident about.");
    } catch (e) {
      setStatus("AI tagging failed: " + e.message);
    } finally { setBusy(false); }
  };
  const addSection = () => {
    const name = prompt("Enter new section name (e.g. Starters, Main Course):");
    if (name) s.addCategory(name);
  };

  return (
    <ModalShell id="itemEditorModal" maxW="max-w-5xl" extra="flex flex-col max-h-[90vh]">
      <ModalHead Icon={Edit3} title="Edit Menu Items & Photos" />
      <div className="flex items-center justify-between my-3">
        <p className="text-xs text-[#78716c]">Edit dish names, prices, descriptions, recipe steps, and custom photo URLs.
          <span id="aiTagStatus" className="block text-[#15803d] font-semibold">{status}</span>
        </p>
        <div className="flex items-center gap-2">
          <button id="aiTagBtn" onClick={autoTagWithAI} disabled={busy} title="A machine-learning model reads each dish and suggests Veg / Non-Veg, Vegan, Gluten-Free and Spicy tags"
            className="bg-[#f0fdf4] hover:bg-[#dcfce7] text-[#15803d] border border-[#86efac] font-bold px-3 py-1.5 rounded-xl text-xs flex items-center space-x-1 shadow-sm">
            <Sparkles className="w-3.5 h-3.5" /><span>Auto-tag with AI</span>
          </button>
          <button onClick={addSection} className="bg-[#1c1917] hover:bg-[#292524] text-white font-bold px-3 py-1.5 rounded-xl text-xs flex items-center space-x-1 shadow-sm">
            <Plus className="w-3.5 h-3.5" /><span>Add Section</span>
          </button>
        </div>
      </div>

      <div id="itemsEditorList" className="flex-1 overflow-y-auto space-y-4 pr-1">
        {s.menu.categories.map((cat, c) => (
          <div key={c} className="bg-[#fbfaf7] border border-[#e7e5e0] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#f0eee6] pb-2">
              <input type="text" value={cat.name} onChange={e => s.updateCatName(c, e.target.value)} aria-label="Section name"
                className="bg-transparent font-bold text-[#1c1917] text-sm focus:outline-none border-b border-transparent focus:border-[#c2410c]" />
              <div className="flex space-x-2">
                <button onClick={() => s.addItem(c)} className="text-xs bg-white hover:bg-[#f5f4ef] text-[#44403c] font-semibold border border-[#d6d3cb] px-2.5 py-1 rounded-lg">+ Add Item</button>
                <button onClick={() => s.deleteCategory(c)} className="text-xs text-rose-600 hover:text-rose-700 px-1 font-semibold">Delete Section</button>
              </div>
            </div>
            <div className="space-y-3">
              {cat.items.map((item, i) => (
                <div key={item.uid} className="bg-white p-3 rounded-lg text-xs space-y-2 border border-[#e7e5e0]">
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <input type="text" value={item.name || ""} onChange={e => s.updateItem(c, i, "name", e.target.value)} placeholder="Dish Name" className={"col-span-4 font-bold text-[#1c1917] " + line} />
                    <input type="text" value={item.tagline || ""} onChange={e => s.updateItem(c, i, "tagline", e.target.value)} placeholder="Tagline (e.g. Cheesy & Crispy!)" className={"col-span-4 text-[#b45309] " + line} />
                    <input type="text" value={item.price ?? ""} onChange={e => s.updateItem(c, i, "price", e.target.value)} placeholder="Price" className={"col-span-3 text-[#1c1917] font-bold " + line} />
                    <button onClick={() => s.deleteItem(c, i)} className="col-span-1 text-[#78716c] hover:text-rose-600 text-center text-sm font-bold" aria-label="Delete dish">&times;</button>
                  </div>
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <input type="text" value={item.photo || ""} onChange={e => s.updateItem(c, i, "photo", e.target.value)} placeholder="Photo URL (e.g. https://...)" className={"col-span-6 text-[#78716c] " + line} />
                    <input type="text" value={item.ingredients || item.description || ""} onChange={e => s.updateItem(c, i, "ingredients", e.target.value)} placeholder="Ingredients / Description" className={"col-span-6 text-[#78716c] " + line} />
                  </div>
                  <div className="flex items-center gap-2">
                    <TagsInput value={(item.dietary || []).join(", ")} onCommit={v => s.updateItemTags(c, i, v)} className={"flex-1 text-[#15803d] " + line} />
                    {s.aiAdded[item.uid] && (
                      <span className="text-[10px] font-bold text-[#15803d] bg-[#dcfce7] rounded-full px-2 py-0.5 whitespace-nowrap" title="Confidence of the tags the model added">✨ AI added: {s.aiAdded[item.uid]}</span>
                    )}
                    {/* Online menu: off = shown greyed out, customers can't order it */}
                    <label className="flex items-center gap-1.5 whitespace-nowrap font-bold text-[#44403c] cursor-pointer" title="On the online menu, customers can only order dishes that are available">
                      <span className="ms-toggle"><input type="checkbox" checked={item.available !== false} onChange={e => s.updateItem(c, i, "available", e.target.checked)} /><i /></span>
                      {item.available !== false ? "Available" : "Not available"}
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="border-t border-[#f0eee6] pt-3 mt-3 flex justify-end">
        <button onClick={s.closeModal} className="px-5 py-2 bg-[#1c1917] hover:bg-[#292524] text-white font-bold rounded-xl text-xs shadow-sm">Save &amp; Close</button>
      </div>
    </ModalShell>
  );
}

// Tags are typed as "Veg, Spicy": keep the raw text while typing, save the list when the field is left
function TagsInput({ value, onCommit, className }) {
  const [text, setText] = useState(value);
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(value); }, [value]);
  return (
    <input type="text" value={text} placeholder="Tags (e.g. Veg, Spicy, Gluten-Free)" className={className}
      onFocus={() => { focused.current = true; }}
      onChange={e => setText(e.target.value)}
      onBlur={() => { focused.current = false; if (text !== value) onCommit(text); }} />
  );
}

// QR CODE ONLINE MENU
// Publishes the current menu to the server, then shows a QR code that opens the phone menu.
// MODAL: "Your online menus" (from the account menu): every live menu with QR code / Dishes on/off / Edit menu
export function MyMenusModal() {
  const menus = useStudio(s => s.owner?.restaurants) || [];
  const { openQrFor, openManage, openSpecials, closeModal } = useStudio.getState();
  return (
    <ModalShell id="myMenusModal" maxW="max-w-lg" extra="space-y-4 max-h-[90vh] overflow-y-auto">
      <ModalHead Icon={List} title="Your online menus" />
      {!menus.length ? <p className="text-sm text-[#78716c]">You don't have an online menu yet.</p> : (
        <ul className="space-y-3">
          {menus.map(r => (
            <li key={r.slug} className="rounded-xl border border-[#e7e5e0] p-3">
              <a href={r.url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-bold text-[#1c1917] hover:text-[#c2410c]" title="Open the online menu">
                {r.name}<ExternalLink className="w-3.5 h-3.5" aria-hidden="true" /></a>
              <p className="text-xs text-[#78716c] truncate">{r.url.replace(/^https?:\/\//, "")}</p>
              <div className="flex flex-wrap gap-2 mt-2">
                {[[QrCode, "QR code", () => openQrFor(r.url, r.name)],
                  [ToggleRight, "Dishes on/off", () => openManage(r.slug)],
                  [Star, "Today's special", () => openSpecials(r.slug)],
                  [Pencil, "Edit menu", () => { closeModal(); editPublishedMenu(r.slug); }]].map(([Icon, label, onClick]) => (
                  <button key={label} type="button" onClick={onClick}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#d6d3cb] bg-white hover:border-[#c2410c] text-xs font-semibold text-[#1c1917]">
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />{label}</button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </ModalShell>
  );
}

export function QrMenuModal() {
  const editorBrand = useStudio(s => s.brand);
  const qrName = useStudio(s => s.qrName);
  const brand = qrName ? { ...editorBrand, name: qrName } : editorBrand;   // QR of a live menu: use its own name
  const menu = useStudio(s => s.menu);
  const qrLink = useStudio(s => s.qrLink);
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [qr, setQr] = useState("");
  const [needLogin, setNeedLogin] = useState(false);   // publishing needs the owner's account

  const publish = () => {
    setNote("Preparing your phone menu…");
    publishWithPremium(brand, menu)
      .then(link => {
        setUrl(link);
        setNote(/localhost|^http:\/\/(\d+\.){3}\d+/.test(link)
          ? "Demo mode: this link works only for phones on the same Wi-Fi as this computer, while the app is running."
          : "Your menu is live. Print this QR for your tables.");
      })
      .catch(err => {
        if (err.code === "AUTH_REQUIRED") { setNeedLogin(true); setNote(""); }
        else if (err.code === "PREMIUM_CANCELLED" || err.code === "LINK_CANCELLED") setNote(err.message);
        else setNote("Could not publish the menu: " + err.message);
      });
  };

  useEffect(() => {
    if (qrLink) { setUrl(qrLink); setNote("This is the QR code for your live online menu. Print it for your tables."); return; }
    if (!menu.categories.length) { setNote("Load or add a menu first, then open this again."); return; }
    const saved = menu.shop.menuQr && (menu.shop.menuLink || "").trim();
    if (saved) { setUrl(saved); setNote("Using the online menu link from your menu board settings."); return; }
    publish();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let alive = true;
    qrDataUrl(url, { width: 200, dark: "#1c1917" }).then(u => { if (alive) setQr(u); });
    return () => { alive = false; };
  }, [url]);

  const download = () => {
    if (!qr) { alert("No QR code to download yet."); return; }
    downloadQrCard({ qrUrl: qr, brand, title: "SCAN FOR MENU", lines: ["Point your phone camera at the code"], filename: `${fileBase(brand.name)}_menu_qr.png` });
  };

  return (
    <ModalShell id="qrMenuModal" maxW="max-w-md" extra="space-y-4 max-h-[95vh] overflow-y-auto">
      <ModalHead Icon={QrCode} title="QR Code Online Menu" />
      {needLogin ? (
        <AuthForm intro="Log in or create an account to publish your phone menu. Your orders will be private to your account."
          onDone={me => { useStudio.setState({ owner: me }); setNeedLogin(false); publish(); }} />
      ) : <>
      <p className="text-xs text-[#78716c]">Scan this with your phone camera. The menu opens on the phone.</p>
      <div id="qrCard" className="mx-auto w-64 rounded-2xl border border-[#e7e5e0] bg-white p-4 text-center">
        <p id="qrBrandName" className="font-serif font-bold text-base text-[#1c1917] mb-2">{brand.name}</p>
        <div id="qrCodeBox" className="flex justify-center">{qr && <img src={qr} alt="QR code for the phone menu" width={200} height={200} />}</div>
        <p className="text-[11px] font-bold tracking-widest text-[#b45309] mt-2">SCAN FOR MENU</p>
      </div>
      <div>
        <label className="block text-xs font-bold text-[#44403c] mb-1.5" htmlFor="qrUrlInput">Link inside the QR code</label>
        <input id="qrUrlInput" type="text" value={url} onChange={e => setUrl(e.target.value)}
          className="w-full bg-[#fbfaf7] border border-[#d6d3cb] text-[#1c1917] rounded-xl px-3 py-2 text-xs" placeholder="https://..." />
        <p className="text-[11px] text-[#a8a29e] mt-1">Already have an online menu (website, Zomato, Swiggy)? Paste that link here instead.</p>
      </div>
      <p id="qrNote" className="text-[11px] text-[#92400e] bg-amber-50 border border-amber-200 rounded-lg p-2">{note}</p>
      <div className="flex flex-wrap justify-end gap-2 border-t border-[#f0eee6] pt-3">
        {menu.ordering !== false && <button onClick={() => window.open("/orders.html", "_blank")} className="px-4 py-2 bg-[#15803d] hover:bg-[#166534] text-white font-bold rounded-xl text-xs shadow-sm">Orders</button>}
        <button onClick={() => window.open(url, "_blank")} className="px-4 py-2 bg-white border border-[#d6d3cb] hover:bg-[#f5f4ef] text-[#1c1917] font-semibold rounded-xl text-xs">Open Link</button>
        <button onClick={download} className="px-4 py-2 bg-[#1c1917] hover:bg-[#292524] text-white font-bold rounded-xl text-xs shadow-sm">Download QR (PNG)</button>
      </div>
      {qr && <WhatsAppButton kind="qr" link={url} label="Send QR to my WhatsApp"
        makeImage={async () => canvasToJpegDataUrl(await qrCardCanvas({ qrUrl: qr, brand, title: "SCAN FOR MENU", lines: ["Point your phone camera at the code"] }))} />}
      </>}
    </ModalShell>
  );
}

// "Your menu is ready!" popup with a confetti burst, shown when the menu step is finished
const CONFETTI_COLOURS = ["#c2410c", "#16a34a", "#d4af37", "#2563eb", "#db2777", "#f59e0b"];
export function CelebrateModal() {
  const dismiss = useStudio(s => s.dismissCelebrate);
  const name = useStudio(s => s.brand.name);
  const btnRef = useRef(null);
  // Random pieces, made once per popup
  const [pieces] = useState(() => Array.from({ length: 44 }, (_, i) => ({
    left: Math.random() * 100,
    delay: Math.random() * 0.6,
    dur: 1.8 + Math.random() * 1.4,
    rot: Math.round(Math.random() * 360),
    drift: Math.round((Math.random() - 0.5) * 160),
    colour: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
    round: i % 3 === 0
  })));
  useEffect(() => {
    btnRef.current?.focus();
    const onKey = e => { if (e.key === "Escape") dismiss(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [dismiss]);
  return (
    <div className="cel-overlay" onMouseDown={e => { if (e.target === e.currentTarget) dismiss(); }}>
      <div className="cel-confetti" aria-hidden="true">
        {pieces.map((p, i) => (
          <i key={i} className={p.round ? "round" : ""} style={{
            left: p.left + "%", background: p.colour, animationDelay: p.delay + "s", animationDuration: p.dur + "s",
            "--rot": p.rot + "deg", "--drift": p.drift + "px"
          }} />
        ))}
      </div>
      <div className="cel-card" role="dialog" aria-modal="true" aria-labelledby="celTitle">
        <div className="cel-emoji" aria-hidden="true">🎉</div>
        <h2 id="celTitle" className="cel-title">Your menu is ready!</h2>
        <p className="cel-sub">{name}'s menu looks great. Download it, print it or share it on the next screen.</p>
        <button ref={btnRef} type="button" className="btn-next" onClick={dismiss}>See my files</button>
      </div>
    </div>
  );
}

// ---- "Do you also want…?" pop-up: after the logo offer a menu, after the menu offer online menu / ordering ----
const UPSELL = {
  menu: {
    title: "Create a menu too?",
    body: "Turn your new logo into a matching menu card.",
    main: ["yes", "Yes, create a menu"]
  },
  online: {
    title: "Take your menu online?",
    body: "Customers scan a QR code to see your menu, and can order from the table.",
    main: ["both", "Online menu + online ordering"],
    alt: ["menu", "Online menu only"],
    note: "Online ordering is paid · ₹100/month. The online menu is free."
  },
  order: {
    title: "Add online ordering?",
    body: "Let customers order from the table, straight from your online menu.",
    main: ["yes", "Yes, add ordering"],
    note: "Online ordering is paid · ₹100/month."
  }
};

export function UpsellModal() {
  const kind = useStudio(s => s.upsellAsk);
  const answer = useStudio(s => s.answerUpsell);
  const btnRef = useRef(null);
  const c = UPSELL[kind];

  useEffect(() => {
    btnRef.current?.focus();
    const onKey = e => { if (e.key === "Escape") answer("no"); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [kind, answer]);

  if (!c) return null;
  return (
    <div className="pm-overlay" role="dialog" aria-modal="true" aria-labelledby="upTitle"
      onMouseDown={e => { if (e.target === e.currentTarget) answer("no"); }}>
      <div className="pm">
        <span className="pm-badge"><Sparkles aria-hidden="true" />One more thing</span>
        <h3 id="upTitle">{c.title}</h3>
        <p>{c.body}</p>
        <button ref={btnRef} type="button" className="btn-next pm-go" onClick={() => answer(c.main[0])}>{c.main[1]}</button>
        {c.alt && <button type="button" className="pm-alt" onClick={() => answer(c.alt[0])}>{c.alt[1]}</button>}
        <button type="button" className="pm-cancel" onClick={() => answer("no")}>No thanks</button>
        {c.note && <p className="pm-note">{c.note}</p>}
      </div>
    </div>
  );
}
