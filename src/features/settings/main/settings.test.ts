import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PANE_ACTIONS } from "@features/workbench/model";
import type { UserSettings } from "../model";
import { openSettings } from "./settings";

vi.mock("electron", () => ({ app: {} }));

describe("settings", () => {
  let home: string;
  let file: string;
  let settings: ReturnType<typeof openSettings>;
  const stops: (() => void)[] = [];

  const onDisk = async () => JSON.parse(await readFile(file, "utf-8"));

  beforeEach(async () => {
    home = await mkdtemp(path.join(tmpdir(), "conduit-settings-"));
    await mkdir(path.join(home, ".conduit"));
    file = path.join(home, ".conduit", "settings.json");
    settings = openSettings(() => home);
  });

  afterEach(async () => {
    stops.splice(0).forEach((stop) => stop());
    await rm(home, { recursive: true, force: true });
  });

  it("starts from the defaults and the home directory", () => {
    expect(settings.get()).toMatchObject({
      showTerminalRuler: false,
      terminalFontSize: 13,
      homeDirectory: home,
    });
  });

  it("saves only what differs from the defaults, for the next launch", async () => {
    await settings.update(() => ({ showTerminalRuler: true, theme: "dark" }));

    expect(await onDisk()).toEqual({ showTerminalRuler: true });
    expect(openSettings(() => home).get().showTerminalRuler).toBe(true);
  });

  // A renderer's change arrives as a copy, so it can't match by reference
  it("leaves a setting out once it's changed back to its default", async () => {
    const [agent] = DEFAULT_PANE_ACTIONS;
    await settings.update(() => ({ paneActions: [agent] }));
    expect(await onDisk()).toEqual({ paneActions: [agent] });

    await settings.update(() => ({
      paneActions: structuredClone(DEFAULT_PANE_ACTIONS),
    }));

    expect(await onDisk()).toEqual({});
  });

  it("runs writes one at a time, so none is lost", async () => {
    const enlarge = () =>
      settings.update(({ terminalFontSize }) => ({
        terminalFontSize: terminalFontSize + 1,
      }));

    await Promise.all([enlarge(), enlarge(), enlarge()]);

    expect((await onDisk()).terminalFontSize).toBe(16);
  });

  it("rejects a write that fails, and keeps the settings it had", async () => {
    await rm(path.join(home, ".conduit"), { recursive: true });

    await expect(
      settings.update(() => ({ showTerminalRuler: true })),
    ).rejects.toThrow("ENOENT");
    expect(settings.get().showTerminalRuler).toBe(false);
  });

  it("writes through a settings.json that links into the dotfiles repo", async () => {
    const kept = path.join(home, "dotfiles", "settings.json");
    await mkdir(path.dirname(kept));
    await writeFile(kept, "{}");
    await symlink(kept, file);

    await settings.update(() => ({ showTerminalRuler: true }));

    expect((await lstat(file)).isSymbolicLink()).toBe(true);
    expect(JSON.parse(await readFile(kept, "utf-8"))).toEqual({
      showTerminalRuler: true,
    });
  });

  it("keeps an edit made on disk when it next writes", async () => {
    settings.get();
    await writeFile(file, JSON.stringify({ theme: "light" }));

    await settings.update(() => ({ showTerminalRuler: true }));

    expect(await onDisk()).toEqual({ theme: "light", showTerminalRuler: true });
  });

  it("doesn't count its own writes as edits", async () => {
    const changed = vi.fn();
    stops.push(settings.watch(changed));

    await settings.update(() => ({ theme: "light" }));
    await settings.update(() => ({ showTerminalRuler: true }));

    expect(changed).not.toHaveBeenCalled();
  });

  it("keeps its settings when the file is deleted", async () => {
    await writeFile(file, JSON.stringify({ dotfilesRepo: "me/dotfiles" }));
    settings.get();
    await rm(file);

    await settings.update(() => ({ theme: "light" }));

    expect(await onDisk()).toEqual({
      dotfilesRepo: "me/dotfiles",
      theme: "light",
    });
  });

  it("won't overwrite a file that doesn't parse", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await writeFile(file, '{ "theme": "light", }');

    expect(settings.get().theme).toBe("dark");
    await expect(
      settings.update(() => ({ showTerminalRuler: true })),
    ).rejects.toThrow("settings.json doesn't parse");
    expect(await readFile(file, "utf-8")).toBe('{ "theme": "light", }');
  });

  it("uses the default for a setting of the wrong type, and keeps it in the file", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await writeFile(
      file,
      JSON.stringify({ agents: null, terminalFontSize: "14", theme: "light" }),
    );

    expect(settings.get()).toMatchObject({
      agents: [],
      terminalFontSize: 13,
      theme: "light",
    });
    expect(warn.mock.calls.map(([message]) => message)).toEqual([
      expect.stringContaining("agents"),
      expect.stringContaining("terminalFontSize"),
    ]);

    await settings.update(() => ({ terminalFontSize: 15 }));
    expect(await onDisk()).toEqual({
      agents: null,
      terminalFontSize: 15,
      theme: "light",
    });
  });

  it("uses the default pane actions when they aren't a list", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await writeFile(file, JSON.stringify({ paneActions: { oops: 1 } }));

    expect(settings.get().paneActions).toEqual(DEFAULT_PANE_ACTIONS);
  });

  it("tells the watcher when the file changes on disk", async () => {
    settings = openSettings(() => home, 10);
    settings.get();
    let changed: UserSettings | undefined;
    stops.push(settings.watch((next) => (changed = next)));

    // The watcher takes its first look at the file in the background, and an
    // edit that lands before that look is never a change to it. People edit
    // long after the app starts watching, so this edits until one counts.
    await waitFor(async () => {
      await writeFile(file, JSON.stringify({ theme: "light" }));
      expect(changed).toMatchObject({ theme: "light" });
    });
  });
});
