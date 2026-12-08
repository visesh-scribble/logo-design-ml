import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./kitchen.css";
import Orders from "./Orders.jsx";
import { registerSW } from "../shared/pwa.js";

createRoot(document.getElementById("root")).render(<StrictMode><Orders /></StrictMode>);
registerSW();   // installable app + opens offline
