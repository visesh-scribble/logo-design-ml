import { PenTool, BookOpen, Smartphone, ShoppingBag, Check } from "lucide-react";
import { useStudio } from "../store.js";
import { ensurePremium, hasOnlineMenu } from "./Account.jsx";

// "What do you want to create?" — multi-select. The wizard only shows the steps for what is picked.
export const GOAL_OPTIONS = [
  ["logo", "Logo", "Design or upload", PenTool],
  ["menucard", "Menu card", "Print & TV", BookOpen],
  ["onlinemenu", "Online Menu", "QR menu on phones", Smartphone],
  ["onlineorder", "Online Order", "Order from the table", ShoppingBag, "Paid · ₹100/month"]
];

export default function GoalPicker({ big = false }) {
  const goals = useStudio(s => s.goals);
  const toggleGoal = useStudio(s => s.toggleGoal);
  const premium = useStudio(s => !!s.owner?.premium);
  const owner = useStudio(s => s.owner);
  // Free plan: 3 logos, 3 menu cards per account. A used-up one says so.
  const used = key => !!owner && !premium && (key === "logo" || key === "menucard")
    && ((owner.usage || {})[key] || []).length >= ((owner.limits || {})[key] ?? 3);
  // One online menu per account, Premium too
  const menuMade = !!hasOnlineMenu(owner);
  // Online Order is premium only: without premium, tapping it opens the Premium pop-up instead of selecting it.
  // It is selected only if premium gets activated there. Unselecting is always allowed.
  const pick = async key => {
    if (key !== "onlineorder" || premium || goals.onlineorder) { toggleGoal(key); return; }
    try {
      if (await ensurePremium(["ordering"], 0, 20, [], true) === "active") toggleGoal(key);
    } catch { /* closed the pop-up: stays unselected */ }
  };
  return (
    <div className={"goal-pick" + (big ? " goal-pick-big" : "")}>
      <p className={"goal-pick-q" + (big ? " sr-only" : "")} id="goalPickLabel">What would you like to create? <span>Pick one or more</span></p>
      <div className="goal-grid" role="group" aria-labelledby="goalPickLabel">
        {GOAL_OPTIONS.map(([key, label, sub, Icon, badge]) => {
          const on = !!goals[key];
          return (
            <button key={key} type="button" id={"goal-" + key} role="checkbox" aria-checked={on ? "true" : "false"}
              className={"goal-chip" + (on ? " on" : "")} onClick={() => pick(key)}>
              <span className="goal-ico"><Icon aria-hidden="true" /></span>
              <span className="goal-txt"><b>{label}</b><small>{sub}</small></span>
              {/* Price on the right: Free while free uses are left, the monthly price for the paid one */}
              {badge
                ? <span className={"goal-pill" + (premium ? " premium" : " paid")}>{premium ? "Premium active" : "₹100/month"}</span>
                : key === "onlinemenu" && menuMade
                  ? <span className="goal-pill used">Already made</span>
                  : used(key)
                    ? <span className="goal-pill used">{(owner.limits || {})[key] ?? 3} free used</span>
                    : !premium && <span className="goal-pill">Free</span>}
              {/* Always visible, so it's clear the card can be tapped: "○ Select" -> "✓ Selected" */}
              <span className="goal-check" aria-hidden="true">
                <span className="gc-box">{on && <Check />}</span>
                <span className="gc-txt">{on ? "Selected" : "Select"}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
