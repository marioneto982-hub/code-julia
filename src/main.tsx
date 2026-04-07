import { createRoot } from "react-dom/client";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import { initSentry } from "./lib/sentry";
import App from "./App.tsx";
import "./index.css";

// Inicializar monitoramento de erros ANTES de renderizar
initSentry();

createRoot(document.getElementById("root")!).render(<App />);
