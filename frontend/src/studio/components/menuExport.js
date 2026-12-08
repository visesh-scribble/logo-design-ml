import { useStudio, cleanMenu } from "../store.js";
import { fileBase, menuToCSV, saveBlobAs, canvasToPdfBlob, canvasToJpegDataUrl } from "../../shared/files.js";
import { getMe } from "../../shared/auth.js";
import { ensurePremium, ensureLink, withFree } from "./Account.jsx";

// High-res picture of the board (2x). html2canvas is only downloaded the first time someone exports.
// bg: null keeps transparency (PNG); a colour fills it (JPG, PDF).
async function captureMenuCanvas(bg = null) {
  if (!document.getElementById("captureBoardTarget")) return null;
  // Show the board at its true size while the picture is taken (the on-screen fit/zoom stands down)
  useStudio.setState({ boardExporting: true });
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  try {
    const target = document.getElementById("captureBoardTarget");
    const html2canvas = (await import("html2canvas")).default;
    return await html2canvas(target, { scale: 2, useCORS: true, backgroundColor: bg, logging: false, windowWidth: Math.max(window.innerWidth, 1280) });
  } catch (err) {
    alert("Could not create the image: " + err.message);
    return null;
  } finally {
    useStudio.setState({ boardExporting: false });
  }
}
const menuFile = ext => `${fileBase(useStudio.getState().brand.name)}_menu_board.${ext}`;

// Menu card downloads and printing count toward the free plan's one menu card (per restaurant name)
const brandName = () => useStudio.getState().brand.name;

export const exportMenuPNG = withFree("menucard", brandName, async () => {
  const c = await captureMenuCanvas();
  if (c) c.toBlob(bl => saveBlobAs(bl, menuFile("png")), "image/png");
});
export const exportMenuJPG = withFree("menucard", brandName, async () => {
  const c = await captureMenuCanvas("#ffffff");
  if (c) c.toBlob(bl => saveBlobAs(bl, menuFile("jpg")), "image/jpeg", 0.92);
});
export const exportMenuPDF = withFree("menucard", brandName, async () => {
  const c = await captureMenuCanvas("#ffffff");
  if (c) saveBlobAs(canvasToPdfBlob(c), menuFile("pdf"));
});

// Menu card picture for WhatsApp: JPEG, at most 2400 px on its long side (stays well under WhatsApp's 5 MB)
export async function menuCardDataUrl() {
  const c = await captureMenuCanvas("#ffffff");
  return c ? canvasToJpegDataUrl(c, 2400) : null;
}

export function exportMenuCSV() {
  const s = useStudio.getState();
  const csv = menuToCSV(cleanMenu(s.menu).categories);
  saveBlobAs(new Blob([csv], { type: "text/csv;charset=utf-8;" }), `${fileBase(s.brand.name)}_menu.csv`);
}

// Publishes the menu (owner must be logged in) and resolves with the phone-menu link.
// Not logged in -> error with code "AUTH_REQUIRED".
export async function publishMenu(brand, menu, link) {
  const down = "The app's server is not running, so the menu cannot be published. Start it (python server.py) and try again.";
  let r;
  try {
    const { editingSlug, selectedLogo } = useStudio.getState();
    // slug: republishing a menu loaded with "Edit menu" keeps its link; link: the link chosen for a new menu;
    // selectedLogo: so "Edit menu" can bring the logo back
    const body = { brand, menu: cleanMenu(menu), selectedLogo, ...(editingSlug ? { slug: editingSlug } : link ? { link } : {}) };
    r = await fetch("/api/publish-menu", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch (e) { throw new Error(down); }
  const res = await r.json().catch(() => null);
  // No JSON back at all = the dev proxy could not reach the Python server
  if (!res) throw new Error(r.status >= 500 ? down : "Publish failed (" + r.status + ")");
  if (r.status === 402 && res.premium_required) {
    const e = new Error(res.error || "Premium plan needed.");
    Object.assign(e, { code: "PREMIUM_REQUIRED", reasons: res.reasons || [], dishes: res.dishes, limit: res.limit, used: res.used || [] });
    throw e;
  }
  if (r.status === 409 && res.link_taken) {
    const e = new Error(res.error || "This link is already used.");
    Object.assign(e, { code: "LINK_TAKEN", suggestion: res.suggestion });
    throw e;
  }
  if (r.status === 401) { const e = new Error("Please log in to publish your menu."); e.code = "AUTH_REQUIRED"; useStudio.setState({ owner: null }); throw e; }
  if (!res.success) throw new Error(res.error || "Publish failed");
  if (res.slug) useStudio.setState({ editingSlug: res.slug });          // publishing again updates this same link
  getMe().then(me => { if (me) useStudio.setState({ owner: me }); });   // refresh "my restaurants"
  return res.url;
}

// The whole publish flow:
// 1. A new online menu first gets its link ("Your online menu link" pop-up). Editing a published menu keeps its link.
// 2. When the free plan isn't enough (more than 20 dishes, or online ordering) ask for premium:
//    activate it, publish without ordering (when ordering is the only reason), or cancel.
// 3. If someone took the link in the meantime, ask for the link again.
// Pop-ups reject with code LINK_CANCELLED / PREMIUM_CANCELLED when closed.
export async function publishWithPremium(brand, menu) {
  const isNew = !useStudio.getState().editingSlug;
  let link = isNew ? await ensureLink() : "";
  let current = menu;
  for (let tries = 0; tries < 5; tries++) {
    try {
      return await publishMenu(brand, current, link);
    } catch (e) {
      if (e.code === "LINK_TAKEN" && isNew) {
        link = await ensureLink({ error: "Someone just took that link. Please pick another.", suggestion: e.suggestion });
      } else if (e.code === "PREMIUM_REQUIRED") {
        let choice;
        try { choice = await ensurePremium(e.reasons, e.dishes, e.limit, e.used); }
        catch (c) {
          c.message = "Not published. The free plan includes 1 online menu with up to 20 dishes and a view-only menu. Activate premium to publish this menu.";
          throw c;
        }
        if (choice === "noorder") {
          useStudio.getState().setMenu({ ordering: false });
          current = { ...current, ordering: false };
        }
      } else throw e;
    }
  }
  throw new Error("Could not publish. Please try again.");
}

export const printMenu = withFree("menucard", brandName, () => window.print());

export function toggleFullScreenBoard() {
  const target = document.getElementById("captureBoardTarget");
  if (!target) return;
  if (!document.fullscreenElement) {
    target.requestFullscreen ? target.requestFullscreen() : target.webkitRequestFullscreen();
  } else {
    document.exitFullscreen();
  }
}
