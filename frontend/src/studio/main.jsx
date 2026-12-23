import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";     // the studio's design (unchanged from the original styles.css)
import "./tailwind.css";   // Tailwind, compiled at build time instead of the CDN script
import "./theme-dmenus.css"; // D Menus look (restaurant.dmenus.com); delete this line for the green poster theme
import "./landing.css";      // page 1 (yellow landing page), after the themes so it wins
import App from "./App.jsx";
import { registerSW } from "../shared/pwa.js";

createRoot(document.getElementById("root")).render(<StrictMode><App /></StrictMode>);
registerSW();   // installable app + opens offline
