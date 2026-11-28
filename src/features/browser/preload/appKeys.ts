/**
 * Hands the app its shortcuts while a page has focus.
 *
 * Keys pressed in a page go to the page's process, so the app's keybinding
 * dispatcher never sees them. Main keeps the keys that run something in the
 * app right now, and the page hands those back to its pane instead of handling
 * them. Everything else, including the keys pages need for editing, stays with
 * the page.
 */

import {
  clearPressedKeys,
  heldKeys,
  isModifierKey,
  matchesEvent,
  trackKeyDown,
  trackKeyUp,
} from "@/commands/keybindings/parser";
import { ipcRenderer } from "electron";
import type { AppKey, HandedKey } from "../model";

// As long as the app's dispatcher waits for a chord's second part
const CHORD_TIMEOUT_MS = 1000;

let appKeys: AppKey[] = [];
let chordStartedAt = Number.NEGATIVE_INFINITY;

function handOver(handed: HandedKey) {
  ipcRenderer.sendToHost("browser:app-key", handed);
  // The app may take focus, so the page might not see the key come up. The
  // app's dispatcher forgets held keys after a command too.
  clearPressedKeys();
}

export function handAppKeys(): void {
  // First, so keys that change while the page reads them aren't missed
  ipcRenderer.on("browser:app-keys", (_, keys: AppKey[]) => {
    appKeys = keys;
  });
  // From main rather than the window, which may be too busy to answer while
  // the page loads, so the page has them before the user can press one
  appKeys = ipcRenderer.sendSync("browser:get-app-keys") as AppKey[];

  window.addEventListener(
    "keydown",
    (event) => {
      // A page's own scripts can't run the app's commands
      if (!event.isTrusted) return;
      trackKeyDown(event);
      if (isModifierKey(event.key)) return;

      // A chord's second part is the app's, whatever it is, as in VS Code
      const isChordPart = performance.now() - chordStartedAt < CHORD_TIMEOUT_MS;
      const appKey = appKeys.find(({ chord }) => matchesEvent(chord, event));
      if (!isChordPart && !appKey) return;

      const { key, code, ctrlKey, shiftKey, altKey, metaKey } = event;
      const handed: HandedKey = {
        init: { key, code, ctrlKey, shiftKey, altKey, metaKey },
        held: heldKeys(event),
      };
      // Once every handler in the page has had it
      if (!isChordPart && appKey?.pageFirst) {
        setTimeout(() => {
          if (!event.defaultPrevented) handOver(handed);
        });
        return;
      }

      chordStartedAt =
        !isChordPart && appKey?.startsChord
          ? performance.now()
          : Number.NEGATIVE_INFINITY;
      event.preventDefault();
      event.stopImmediatePropagation();
      handOver(handed);
    },
    { capture: true },
  );
  window.addEventListener("keyup", trackKeyUp, { capture: true });
  window.addEventListener("blur", () => {
    clearPressedKeys();
    chordStartedAt = Number.NEGATIVE_INFINITY;
  });
}
