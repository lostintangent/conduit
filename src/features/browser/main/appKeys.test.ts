import { describe, expect, it, vi } from "vitest";
import type { AppKey } from "../model";

const electron = vi.hoisted(() => ({
  contents: [] as {
    getType: () => string;
    send: (...args: unknown[]) => void;
  }[],
  listeners: new Map<
    string,
    (event: { sender: object; returnValue?: unknown }) => void
  >(),
}));

vi.mock("electron", () => ({
  ipcMain: {
    on: (channel: string, listener: (event: object) => void) =>
      electron.listeners.set(channel, listener),
  },
  webContents: { getAllWebContents: () => electron.contents },
}));

import { serveAppKeys, setAppKeys } from "./appKeys";

const key = (key: string): AppKey => ({
  chord: { ctrl: false, shift: false, alt: false, meta: true, key },
  startsChord: false,
});

const contents = (type: string) => {
  const created = { getType: () => type, send: vi.fn() };
  electron.contents.push(created);
  return created;
};

describe("the app's keys in main", () => {
  it("tells every page when they change, and not the window or a popup", () => {
    const page = contents("webview");
    const popup = contents("window");

    setAppKeys([key("t")]);

    expect(page.send).toHaveBeenCalledWith("browser:app-keys", [key("t")]);
    expect(popup.send).not.toHaveBeenCalled();
  });

  it("gives a page that starts the keys it heard last, and a popup none", () => {
    serveAppKeys();
    setAppKeys([key("t")]);
    setAppKeys([key("y")]);

    const read = (sender: object) => {
      const event: { sender: object; returnValue?: unknown } = { sender };
      electron.listeners.get("browser:get-app-keys")!(event);
      return event.returnValue;
    };

    expect(read(contents("webview"))).toEqual([key("y")]);
    expect(read(contents("window"))).toEqual([]);
  });
});
