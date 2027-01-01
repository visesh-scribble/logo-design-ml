import { useEffect } from "react";
import { useStudio } from "../store.js";
import { readMenuFile } from "../../shared/files.js";
import { readMenuPhotos, isImageFile, MAX_MENU_PHOTOS } from "../../shared/menuPhoto.js";
import { requireFree } from "./Account.jsx";

// Photos of a printed menu (up to 5 pages): read in the browser, then shown on the menu board
export async function handleMenuPhotos(files) {
  const photos = [...(files || [])].filter(isImageFile);
  if (!photos.length || useStudio.getState().photoRead) return;
  // Free plan: 3 photo readings (one upload of 1-5 pages counts once); after that premium
  try { await requireFree("ocr"); }
  catch (e) { if (e.code !== "PREMIUM_CANCELLED") alert(e.message); return; }
  if (photos.length > MAX_MENU_PHOTOS) alert(`Up to ${MAX_MENU_PHOTOS} photos at a time. We'll read the first ${MAX_MENU_PHOTOS}.`);
  const set = patch => useStudio.setState(patch);
  set({ photoRead: { page: 1, total: Math.min(photos.length, MAX_MENU_PHOTOS), pct: 0 }, photoNote: "" });
  try {
    const categories = await readMenuPhotos(photos, p => set({ photoRead: p }));
    const dishes = categories.reduce((n, c) => n + c.items.length, 0);
    const noPrice = categories.reduce((n, c) => n + c.items.filter(i => !i.price).length, 0);
    set({ photoRead: null, msTab: "dishes", photoNote: `We read ${dishes} dishes from your photo${photos.length > 1 ? "s" : ""}${noPrice ? ` (${noPrice} without a price)` : ""}. Photo reading isn't perfect: please check the names and prices in "Edit dishes & prices".` });
    useStudio.getState().menuLoaded(categories);
  } catch (err) {
    set({ photoRead: null });
    requireFree("ocr", "", true).catch(() => {});      // a failed reading doesn't use up a free one
    alert(err.message);
  }
}

// Any file input / drop: photos go to the photo reader, everything else to the file reader
export function handleMenuFiles(files) {
  const list = [...(files || [])];
  if (list.some(isImageFile)) return handleMenuPhotos(list);
  return handleMenuFile(list[0]);
}

// Upload a menu (.xlsx, .csv, .json, .txt) from any file input on the studio
export async function handleMenuFile(file) {
  if (!file) return;
  try {
    const menu = await readMenuFile(file);
    if (menu?.categories) useStudio.getState().menuLoaded(menu.categories, menu.currency);
  } catch (err) {
    alert(err.message);
  }
}

// Dropping a menu file anywhere on the page loads it
export function useMenuFileDrop() {
  useEffect(() => {
    const over = e => e.preventDefault();
    const drop = e => {
      e.preventDefault();
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) handleMenuFiles(e.dataTransfer.files);
    };
    window.addEventListener("dragover", over, false);
    window.addEventListener("drop", drop, false);
    return () => { window.removeEventListener("dragover", over); window.removeEventListener("drop", drop); };
  }, []);
}
