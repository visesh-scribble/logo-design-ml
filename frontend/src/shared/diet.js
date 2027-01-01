// Veg / non-veg mark for a dish, from its tags only. A dish nobody tagged gets no mark:
// calling a meat dish vegetarian by mistake is worse than saying nothing.
export function dietMark(tags) {
  const t = (tags || []).join(", ").toLowerCase().replace(/\b(meat|egg|fish|chicken)[\s-]*(free|less)\b/g, "");
  if (/\bnon[\s\-_.]*veg|\b(meat|chicken|lamb|mutton|beef|fish|eggs?|prawns?)\b/.test(t)) return "nonveg";
  return /\b(veg|vegan|vegetarian)\b/.test(t) ? "veg" : "";
}
