// Installable app ("PWA"): registers the service worker (public/sw.js) and keeps the browser's
// "can install" signal, so the studio can show its own "Install app" button.
import { useSyncExternalStore } from "react";

let promptEvent = null;               // the browser's install offer, kept until it is used
const listeners = new Set();
const notify = () => listeners.forEach(fn => fn());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", e => {
    e.preventDefault();               // no automatic mini-bar: we offer it from the account menu
    promptEvent = e;
    notify();
  });
  window.addEventListener("appinstalled", () => { promptEvent = null; notify(); });
}

export function registerSW() {
  // Only in the built site (npm run dev has no sw.js caching rules to test against)
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => { /* the site still works without it */ });
  });
}

// true while the browser offers to install the app (not on iPhone, not once installed)
export function useCanInstall() {
  return useSyncExternalStore(fn => { listeners.add(fn); return () => listeners.delete(fn); }, () => !!promptEvent);
}

export async function installApp() {
  if (!promptEvent) return false;
  const e = promptEvent;
  promptEvent = null;                 // the offer can only be shown once
  notify();
  await e.prompt();
  const { outcome } = await e.userChoice;
  return outcome === "accepted";
}
