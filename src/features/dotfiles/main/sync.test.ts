import { afterEach, expect, it, vi } from "vitest";
import { startSync, stopSync } from "./sync";

const watcher = vi.hoisted(() => ({ modified: () => {} }));

vi.mock("../../files/main/ParcelFileWatcher", () => ({
  ParcelFileWatcher: class {
    onCreated() {}
    onDeleted() {}
    onRenamed() {}
    onModified(handler: () => void) {
      watcher.modified = handler;
    }
    async watch() {}
    async dispose() {}
  },
}));

afterEach(() => {
  vi.useRealTimers();
});

it("leaves no timers behind when it stops with an edit still waiting to push", async () => {
  vi.useFakeTimers();
  await startSync("/repo", "/home", vi.fn(), vi.fn());
  watcher.modified();
  expect(vi.getTimerCount()).toBe(2);

  await stopSync();
  expect(vi.getTimerCount()).toBe(0);
});
