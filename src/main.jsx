import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { PreviewGate } from "./components/PreviewGate.jsx";
import { PREVIEW } from "./preview.js";
import "./styles.css";

createRoot(document.getElementById("root")).render(<StrictMode>{PREVIEW ? <PreviewGate><App/></PreviewGate> : <App/>}</StrictMode>);
