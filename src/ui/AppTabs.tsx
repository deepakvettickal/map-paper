import { usePoster, type AppView } from "../store";

const TABS: [AppView, string][] = [
  ["build", "Build"],
  ["gallery", "Gallery"],
];

/** Top-left switch between making a poster and browsing everyone else's. */
export function AppTabs() {
  const view = usePoster((s) => s.appView);
  const setView = usePoster((s) => s.setAppView);
  return (
    <nav className="app-tabs" role="tablist" aria-label="View">
      {TABS.map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={view === id}
          className={view === id ? "on" : ""}
          onClick={() => setView(id)}
        >
          {label}
        </button>
      ))}
    </nav>
  );
}
