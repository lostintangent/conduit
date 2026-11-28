import {
  getCommandRegistry,
  getContextKeyService,
  getKeybindingRegistry,
} from "@/commands";
import { quickPaneOpen } from "@/commands/contextKeys/appContextKeys";
import {
  clearPressedKeys,
  isSameChord,
  parseChord,
  trackKeyDown,
} from "@/commands/keybindings/parser";
import { isUserKeybinding } from "@/commands/keybindings/types";
import { keybindingsAtom } from "@features/workbench/client/atoms";
import type { AppKey, HandedKey } from "../model";

// Keys pages need, which stay with the page unless the user binds the key on
// its own: select all, copy, cut, paste, undo and redo, moving the caret or
// selecting to the edge of a line or the page, and the search many sites open
// with Cmd+K
const PAGE_KEYS = [
  "Cmd+K",
  "Cmd+A",
  "Cmd+C",
  "Cmd+X",
  "Cmd+V",
  "Cmd+Z",
  "Cmd+Shift+Z",
  ...["Left", "Right", "Up", "Down"].flatMap((arrow) => [
    `Cmd+${arrow}`,
    `Cmd+Shift+${arrow}`,
  ]),
].map(parseChord);

// Find, which a page with its own, like a document editor, keeps for itself.
// The page does nothing with them otherwise, so the app gets them then.
const PAGE_FIRST_KEYS = ["Cmd+F", "Cmd+G", "Cmd+Shift+G"].map(parseChord);

// A quick pane closes on an Escape its page doesn't use
const ESCAPE = parseChord("Escape");

// The keybinding dispatcher switches tabs with these itself
const TAB_KEYS = Array.from({ length: 9 }, (_, index) =>
  parseChord(`Cmd+${index + 1}`),
);

/**
 * The keys that run something in the app right now, picked the way the
 * keybinding dispatcher picks what a key does
 */
export function getAppKeys(): AppKey[] {
  const commands = getCommandRegistry();
  const keys: AppKey[] = TAB_KEYS.map((chord) => ({
    chord,
    startsChord: false,
  }));
  for (const {
    chord,
    binding,
    startsChord,
  } of getKeybindingRegistry().getFirstChords()) {
    const isUserKey = !!binding && isUserKeybinding(binding);
    const isPageKey = PAGE_KEYS.some((key) => isSameChord(key, chord));
    if (isPageKey && !isUserKey) continue;
    if (
      startsChord ||
      (binding && commands.isCommandEnabled(binding.commandId))
    ) {
      const pageFirst =
        !isUserKey && PAGE_FIRST_KEYS.some((key) => isSameChord(key, chord));
      keys.push(
        pageFirst ? { chord, startsChord, pageFirst } : { chord, startsChord },
      );
    }
  }
  if (quickPaneOpen.isTrue().evaluate(getContextKeyService().getAll())) {
    keys.push({ chord: ESCAPE, startsChord: false, pageFirst: true });
  }
  return keys;
}

/**
 * Runs a key a page handed over, as if it had been pressed in its pane. The
 * page's webview isn't in the pane, and a quick pane listens there.
 */
export function runHandedKey(pane: HTMLElement, { init, held }: HandedKey) {
  clearPressedKeys();
  for (const key of held) {
    trackKeyDown(new KeyboardEvent("keydown", { key }));
  }
  pane.dispatchEvent(
    new KeyboardEvent("keydown", { ...init, bubbles: true, cancelable: true }),
  );
  // The key comes up in the page, so the app wouldn't see it released
  clearPressedKeys();
}

/**
 * Keeps main up to date on the app's keys, which every page reads from it as
 * it starts and hears about as they change. Returns a function that stops.
 */
export function shareAppKeys(): () => void {
  let sent: string | undefined;
  const send = () => {
    const keys = getAppKeys();
    const json = JSON.stringify(keys);
    if (json === sent) return;
    sent = json;
    void window.conduit.browser.setAppKeys(keys);
  };

  // Many context keys change together, so send once they're done
  let isSendScheduled = false;
  const scheduleSend = () => {
    if (isSendScheduled) return;
    isSendScheduled = true;
    queueMicrotask(() => {
      isSendScheduled = false;
      send();
    });
  };

  const stopWatchingContext =
    getContextKeyService().onDidChangeContext(scheduleSend);
  const keybindings = keybindingsAtom.subscribe(scheduleSend);
  send();

  return () => {
    stopWatchingContext();
    keybindings.unsubscribe();
  };
}
