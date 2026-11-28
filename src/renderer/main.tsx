import { App } from "@/app";
import { shareAppKeys } from "@features/browser/components/appKeys";
import {
  installLibraryQueryBridge,
  libraryQuery,
} from "@features/browser/client/queries";
import { installFilesQueryBridge } from "@features/files/client/queries";
import { installGitQueryBridge } from "@features/git/client/queries";
import {
  installSettingsQueryBridge,
  settingsQuery,
  useSettings,
} from "@features/settings/client/queries";
import { preloadMarkdownPreview } from "@features/editor/components/EditorPanel/LazyMarkdownPreview";
import { TooltipProvider } from "@/ui/tooltip";
import { QueryClientProvider } from "@tanstack/react-query";
import { enableMapSet } from "immer";
import { createRoot } from "react-dom/client";
import { queryClient } from "./query";
import { cn } from "./utils";

// Enable Immer's Map and Set support for produce() on Map-valued atoms
enableMapSet();

import "./index.css";

installFilesQueryBridge(queryClient);
installGitQueryBridge(queryClient);
installSettingsQueryBridge(queryClient);
installLibraryQueryBridge(queryClient);
// Pages read the app's keys from main as they start, so main has them first
shareAppKeys();
// A blank page's address bar suggests history as soon as it's shown
void queryClient.prefetchQuery(libraryQuery);

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Missing #root element");
const root = createRoot(rootElement, {
  // A pane's error boundary caught this. React's own log of it is just the
  // message, so keep both stacks to show where it came from.
  onCaughtError: (error, { componentStack }) => {
    const stack = error instanceof Error ? error.stack : String(error);
    console.error(`${stack}\n\nIn:${componentStack ?? ""}`);
  },
});

function AppWrapper() {
  const useGradientBorders = useSettings((s) => s.useGradientBorders);

  return (
    <TooltipProvider delayDuration={200}>
      {/* Gradient canvas technique - creates synchronized animated borders */}
      <div className="relative w-full h-full overflow-hidden rounded-[18px]">
        {/* Animated gradient canvas - sits behind everything */}
        <div
          className={cn(
            "gradient-canvas z-0",
            !useGradientBorders && "gradient-canvas-muted",
          )}
        />

        {/* Muting overlay - dims gradient or provides solid color for inner borders */}
        <div
          className={cn(
            "absolute inset-[2px] pointer-events-none rounded-[18px]",
            useGradientBorders ? "bg-pane-divider-gradient" : "bg-pane-divider",
          )}
        />

        {/* Content layer - inset creates the outer border effect */}
        {/* No background here - let gradient show through gaps */}
        {/* No z-index to allow webviews (z-1 on body) to render on top */}
        <div className="absolute inset-[2px] flex flex-col overflow-hidden rounded-[18px]">
          <App />
        </div>
      </div>
    </TooltipProvider>
  );
}

// Everything that reads settings can count on them being loaded
void queryClient.ensureQueryData(settingsQuery).then(() =>
  root.render(
    <QueryClientProvider client={queryClient}>
      <AppWrapper />
    </QueryClientProvider>,
  ),
);

// The Markdown preview stays out of the startup bundle. Load it once startup
// has gone idle, so opening a Markdown file never waits on it
requestIdleCallback(() => void preloadMarkdownPreview());
