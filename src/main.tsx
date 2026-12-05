import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { useEffect } from "react";
import { Poster } from "./poster/Poster";
import { Sidebar } from "./ui/Sidebar";
import { AppTabs } from "./ui/AppTabs";
import { Gallery } from "./gallery/Gallery";
import { usePoster } from "./store";
import { telemetry } from "./services/telemetry";
import "./app.css";
import { IS_PHONE } from "./config/device";

if (IS_PHONE) document.documentElement.classList.add("phone");

function App() {
  const uiTheme = usePoster((s) => s.uiTheme);
  const appView = usePoster((s) => s.appView);
  const water = usePoster((s) => s.spec.colors.water);
  const land = usePoster((s) => s.spec.colors.land);
  // The dark theme's backdrop fades between the current style's two main colours.
  useEffect(() => {
    const r = document.documentElement.style;
    r.setProperty("--style-top", water);
    r.setProperty("--style-bottom", land);
  }, [water, land]);
  useEffect(() => {
    document.documentElement.dataset.theme = uiTheme;
  }, [uiTheme]);
  useEffect(() => {
    const s = usePoster.getState();
    telemetry.visit(s.spec.id, s.uiTheme);
  }, []);
  return (
    // The editor stays mounted behind the gallery so the map keeps its place.
    <div className={`app view-${appView}`}>
      <AppTabs />
      <Sidebar />
      <Poster />
      {appView === "gallery" && <Gallery />}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
