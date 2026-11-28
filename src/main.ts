import { app, BrowserWindow } from "electron";
import { execFileSync } from "node:child_process";
import path from "node:path";
// "./main" on its own would resolve to this file, not the folder.
import {
  featuresArgument,
  initializeIpcHandlers,
  shutdownIpcHandlers,
} from "./main/index";
import { reloadAfterCrashes } from "./main/crashRecovery";
import {
  fitScreen,
  pageSavedBeforeClose,
  showWhenOpened,
} from "@features/workbench/main/service";
import { closeContextMenu } from "./main/ui/contextMenu";

// Build-time constants injected by build/bun.build.ts.
declare const RENDERER_DEV_SERVER_URL: string | undefined;

// GUI-launched builds often miss PATH; hydrate env so spawned terminals see user tools.
function hydrateEnvFromLoginShell() {
  const shell = process.env.SHELL ?? "/bin/zsh";

  try {
    const output = execFileSync(shell, ["-ilc", "printenv"], {
      encoding: "utf8",
    });

    output.split("\n").forEach((line) => {
      if (!line || !line.includes("=")) {
        return;
      }

      const index = line.indexOf("=");
      const key = line.slice(0, index);
      const value = line.slice(index + 1);

      if (key.length === 0 || value.length === 0) {
        return;
      }

      if (key === "PATH" || !(key in process.env)) {
        process.env[key] = value;
      }
    });
  } catch (error) {
    console.warn(
      "Failed to read login shell environment, continuing with defaults.",
      error,
    );
  }
}

hydrateEnvFromLoginShell();

// The e2e harness drives its windows over CDP, so it takes them off the real
// mouse. Otherwise your pointer, and windows opening and closing under it,
// hover things mid-test.
if (process.env.CONDUIT_E2E_IGNORE_MOUSE) {
  app.on("browser-window-created", (_event, window) =>
    window.setIgnoreMouseEvents(true),
  );
}

async function createWindow() {
  const mainWindow = new BrowserWindow({
    // The size for a first launch. After that, Electron reopens the window
    // where it was left, before its first shells start.
    ...fitScreen(1024, 768),
    name: "main",
    windowStatePersistence: true,
    // hiddenInset keeps the traffic lights inside the custom titlebar area
    titleBarStyle: "hiddenInset",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      additionalArguments: [featuresArgument],
    },
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    show: false,
  });

  showWhenOpened(mainWindow, 2_000);

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (e) => e.preventDefault());

  // Track whether we're in the process of closing to avoid duplicate close handling
  let isClosing = false;

  mainWindow.on("close", (event) => {
    // If already closing, don't prevent the close
    if (isClosing) {
      return;
    }

    // Prevent the window from closing immediately
    // so that we can give the renderer time to save state
    event.preventDefault();
    isClosing = true;

    void pageSavedBeforeClose(3000).then(() => {
      if (!mainWindow.isDestroyed()) mainWindow.destroy();
    });
  });

  // Whenever the window is closed, quit the app.
  mainWindow.on("closed", () => {
    app.quit();
  });

  reloadAfterCrashes(mainWindow);

  await initializeIpcHandlers(mainWindow);

  if (RENDERER_DEV_SERVER_URL) {
    await mainWindow.loadURL(RENDERER_DEV_SERVER_URL);
  } else {
    await mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
  }
}

// The DevTools pane's webview stays empty when Chromium gives a navigation a
// new frame, because Electron's InspectableWebContents::ReadyToCommitNavigation
// connects DevTools to the outgoing frame. RenderDocument does that for every
// navigation, so turn it off. Any other disabled feature has to join this
// value, since a second appendSwitch replaces it.
// TODO: Remove this, along with the reload in the browser service's
// showDevTools, once an Electron release shows a webview's DevTools with
// RenderDocument on. The "shows the page's elements in its dev tools" e2e
// checks it.
app.commandLine.appendSwitch("disable-features", "RenderDocument");

app.whenReady().then(async () => {
  const webviewPreloadPath = app.isPackaged
    ? path.join(process.resourcesPath, "webview-preload.js")
    : path.join(__dirname, "webview-preload.js");

  app.on("web-contents-created", (_event, contents) => {
    contents.on("will-attach-webview", (_attachEvent, webPreferences) => {
      webPreferences.preload = webviewPreloadPath;
      webPreferences.contextIsolation = true;
      webPreferences.nodeIntegration = false;
    });
  });

  await createWindow();
});

app.on("before-quit", closeContextMenu);

// Native callbacks that land while Node is tearing down abort the process,
// so hold the quit until PTYs have exited and watchers have unsubscribed.
let shutdown: Promise<void> | undefined;
let isShutDown = false;
app.on("will-quit", (event) => {
  if (isShutDown) {
    return;
  }

  event.preventDefault();
  shutdown ??= shutdownIpcHandlers().then(() => {
    isShutDown = true;
    app.quit();
  });
});
