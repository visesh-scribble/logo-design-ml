// Restaurant owner login: small wrappers around /api/auth/*. The session lives in an HttpOnly cookie.

async function post(path, body) {
  const r = await fetch(path, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
  const res = await r.json().catch(() => ({}));
  if (!r.ok || !res.success) throw new Error(res.error || "Something went wrong. Please try again.");
  return res;
}

// { email, phone, label, restaurants: [{ slug, name, url }] } when logged in, else null
export async function getMe() {
  try {
    const r = await fetch("/api/auth/me", { credentials: "same-origin" });
    if (!r.ok) return null;
    const res = await r.json();
    return res.success ? res : null;
  } catch {
    return null;
  }
}

// What this server has switched on: { phone_login, demo_premium }. Both count as off when it can't be reached.
export async function getServerStatus() {
  try { return await (await fetch("/api/status")).json(); } catch { return {}; }
}

export const login = (email, password) => post("/api/auth/login", { email, password });
export const signup = (email, password) => post("/api/auth/signup", { email, password });
export const logout = () => post("/api/auth/logout");

// WhatsApp number login (demo, only when the server has DEMO_LOGIN=1: no message is sent, the code is 1234)
export const sendOtp = (phone) => post("/api/auth/otp/send", { phone });
export const verifyOtp = (phone, otp) => post("/api/auth/otp/verify", { phone, otp });
