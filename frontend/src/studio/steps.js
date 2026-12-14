// ONE-QUESTION-PER-SCREEN WIZARD
// Flow: goals > name > haslogo ┬ yes:       upload > modify ─────────────┐
//                              ├ reference: reference > design > logos ─┤> tagline > [menu steps] > download
//                              └ no:                    design > logos ─┘
// No logo goal: goals > name > design (colours only) > tagline > [menu steps] > download
export const STEP_DEFS = {
  goals:    { panel: "goals", title: "What would you like to create?", sub: "Tap to select what you'd like to make. You can pick more than one.", phase: "Start" },
  name:     { panel: "q", q: 1, title: "What's your restaurant called?", sub: "This name appears on your logo and menus.", phase: "Brand" },
  haslogo:  { panel: "mylogo", sub2: "ask", title: "Do you have a logo?", sub: "Upload yours, share one you like, or let us design one.", phase: "Logo" },
  upload:   { panel: "mylogo", sub2: "upload", title: "Upload your logo", sub: "PNG, JPG or SVG.", phase: "Logo" },
  modify:   { panel: "mylogo", sub2: "modify", title: "Adjust your logo", sub: "Changes appear in the preview as you go.", phase: "Logo" },
  reference:{ panel: "mylogo", sub2: "reference", title: "Share a logo you like", sub: "We'll use its colours and your notes.", phase: "Logo" },
  design:   { panel: "design", title: "Choose a logo style", sub: "Pick colours and a style, or describe what you want.", phase: "Style" },
  logos:    { panel: "logos", title: "Choose your logo", sub: "Select the one you like best.", phase: "Logo" },
  tagline:  { panel: "q", q: 2, title: "Add a tagline", sub: "A short line under your name. Optional.", phase: "Brand" },
  hasmenu:  { panel: "menuask", sub2: "has", title: "Do you have a menu?", sub: "Upload your menu or start from a sample.", phase: "Menu" },
  menuupload: { panel: "menuask", sub2: "upload", title: "Upload your menu", sub: "A photo, PDF or Excel file, or paste the text.", phase: "Menu" },
  menusample: { panel: "menuask", sub2: "sample", title: "Choose a starting menu", sub: "You can edit every dish and price next.", phase: "Menu" },
  menustyle: { panel: "menustyle", title: "Choose a menu design", sub: "Tap a design to preview it.", phase: "Menu" },
  menu:     { panel: "menu", title: "Design your menu", sub: "Click any dish or price to edit it.", phase: "Menu" },
  download: { panel: "download", title: "Your files are ready", sub: "Download, print or share everything you made.", phase: "Download" }
};

// What the visitor wants to create (picked on the first screen). The flow only includes the steps they need.
export const NO_GOALS = { logo: false, menucard: false, onlinemenu: false, onlineorder: false };
export const hasMenuGoal = (g) => !!(g && (g.menucard || g.onlinemenu || g.onlineorder));

export function wizFlow(s) {
  const g = s.goals || NO_GOALS;
  const f = ["goals", "name"];
  if (g.logo) {
    f.push("haslogo");
    if (s.hasLogo === true) f.push("upload", "modify");
    else if (s.hasLogo === "reference") f.push("reference", "design", "logos");
    else f.push("design", "logos");
  } else {
    f.push("design");                       // colour theme for the menu
  }
  f.push("tagline");                        // asked after the logo, so it shows up on it
  if (hasMenuGoal(g)) {
    f.push("hasmenu");
    if (s.hasMenu === true) f.push("menuupload");
    else if (s.hasMenu === false) f.push("menusample");
    f.push("menustyle", "menu");
  }
  f.push("download");                       // every run ends on its own downloads page
  return f;
}

// These steps advance by clicking their big choice buttons, so they have no Next button
export const CHOICE_STEPS = ["haslogo", "hasmenu", "menusample", "menustyle", "logos"];

export function nextLabel(key, s) {
  const flow = wizFlow(s);
  const next = flow[flow.indexOf(key) + 1];
  return !next ? "Start over"
    : next === "download" ? "Show my files"
    : key === "design" && next === "logos" ? "Create logos"
    : key === "modify" ? "Use this logo"
    : "Continue";
}
