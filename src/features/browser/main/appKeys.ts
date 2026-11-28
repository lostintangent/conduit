import { ipcMain, type WebContents, webContents } from "electron";
import type { AppKey } from "../model";

/**
 * The keys that run something in Conduit's window right now, which its pages
 * hand back to it. Main keeps them so a page can have them as it starts,
 * however busy the window is.
 */
let appKeys: AppKey[] = [];

// A page's popups are windows of their own, with no pane to hand keys to
const isPage = (contents: WebContents) => contents.getType() === "webview";

/** Keeps the window's keys, and tells every page. */
export function setAppKeys(keys: AppKey[]): void {
  appKeys = keys;
  for (const contents of webContents.getAllWebContents()) {
    if (isPage(contents)) contents.send("browser:app-keys", keys);
  }
}

/** Gives each page the keys as it starts, before its own scripts run. */
export function serveAppKeys(): void {
  ipcMain.on("browser:get-app-keys", (event) => {
    event.returnValue = isPage(event.sender) ? appKeys : [];
  });
}
