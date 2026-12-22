import { useEffect, useRef } from "react";
import { useStudio, cleanMenu } from "../store.js";

// The real online menu (m.html, the page customers open from the QR code), running inside a phone frame.
// It gets the menu being edited by postMessage and redraws on every change; it never loads from or sends to the server.
const MSG = "gs-phone-preview";

export default function PhonePreview() {
  const frameRef = useRef(null);
  const brand = useStudio(s => s.brand);
  const menu = useStudio(s => s.menu);
  const ready = useRef(false);

  const send = () => {
    const win = frameRef.current?.contentWindow;
    if (!win || !ready.current) return;
    win.postMessage({ type: MSG, brand, menu: cleanMenu(menu) }, location.origin);
  };

  // The page says when it is listening (it may load before or after this effect runs)
  useEffect(() => {
    const onMsg = e => {
      if (e.origin !== location.origin || e.source !== frameRef.current?.contentWindow || e.data?.type !== MSG + "-ready") return;
      ready.current = true;
      send();
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  });

  useEffect(send, [brand, menu]);

  return (
    <div className="pp-stage">
      <div className="pp-phone">
        <span className="pp-notch" aria-hidden="true" />
        <iframe ref={frameRef} src="/m.html?preview=1" title="Preview of your online menu on a phone" className="pp-screen" />
      </div>
      <p className="pp-note">This is what customers see when they scan your QR code. Changes show up here as you edit.</p>
    </div>
  );
}
