import { useEffect, useRef } from "react";
import { useStudio } from "../store.js";
import { STEP_DEFS, wizFlow, CHOICE_STEPS, nextLabel } from "../steps.js";
import { checkCreate, usedUp, hasOnlineMenu, KIND_LABEL } from "./Account.jsx";

export default function WizardFooter({ inline }) {
  const s = useStudio();
  const n = wizFlow(s).indexOf(s.step) + 1;
  const ref = useRef(null);
  // No Next button: choice screens, the downloads page, and the logo style screen (styles are chosen in their pop-up)
  // Step 1: every account has one online menu (Premium too), and the free plan 3 logos and 3 menu cards.
  // A second online menu is refused; another logo / menu card opens the Premium pop-up first.
  const next = async () => {
    if (s.step !== "goals") return s.nextStep();
    const menu = (s.goals.onlinemenu || s.goals.onlineorder) && hasOnlineMenu(s.owner);
    if (menu) return s.setError(`Your account already has its online menu (${menu.name}). Untick Online Menu${s.goals.onlineorder ? " and Online Order" : ""}, `
      + "or open the account menu → Your online menus → Edit menu to change it.");
    const limits = s.owner?.limits || {};
    const used = usedUp(s.goals).map(u => { const n = limits[u.kind] ?? 3; return `${n} free ${KIND_LABEL[u.kind]}${n === 1 ? "" : "s"}`; });
    if (await checkCreate(s.goals)) s.nextStep();
    else s.setError(`Your ${used.join(" and ")} ${used.length === 1 && used[0].startsWith("1 ") ? "is" : "are"} already made. Go Premium to make more, or untick ${used.length > 1 ? "them" : "it"}.`);
  };
  const hideNext = CHOICE_STEPS.includes(s.step) || s.step === "download" || (s.step === "design" && s.goals.logo);
  // The sticky footer's real height (it changes with screen size and error messages);
  // the menu editor's tool dock sits right on top of it.
  useEffect(() => {
    if (inline || !ref.current) return;
    const el = ref.current;
    const set = () => document.documentElement.style.setProperty("--foot-h", el.offsetHeight + "px");
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, [inline]);
  return (
    <footer id="wizardFooter" ref={ref} className={"app-foot" + (inline ? " inline" : "")}>
      <div className="app-foot-inner">
        <button id="wizBack" onClick={s.prevStep} className="btn-text" style={{ visibility: n === 1 ? "hidden" : "visible" }}>Back</button>
        <p id="wizError" className="foot-msg" role="alert">{s.error}</p>
        <span id="wizStepLabel" style={{ display: "none" }} />
        <div className="foot-actions">
          <button id="wizNext" onClick={next} className={"btn-next" + (hideNext ? " hidden" : "")}>{nextLabel(s.step, s)}</button>
        </div>
      </div>
    </footer>
  );
}

// "Step 3 of 10" line above every page title
export function Eyebrow() {
  const s = useStudio();
  const flow = wizFlow(s);
  const n = flow.indexOf(s.step) + 1;
  return <p className="eyebrow">{"Step " + n + " of " + flow.length}</p>;
}
