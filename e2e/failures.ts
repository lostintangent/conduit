// Counts the tests that fail in a run, for a launch that a test quits or
// crashes to know whether to save its window first. bunfig.toml preloads this,
// so it counts every file's tests, and app.ts reads the count without importing
// it, since afterEach throws outside a test run like `bun run profile`.
import { afterEach } from "vitest";

declare global {
  var e2eFailures: number | undefined;
}

globalThis.e2eFailures = 0;

afterEach(({ task }) => {
  if (task.result?.state === "fail") globalThis.e2eFailures! += 1;
});
