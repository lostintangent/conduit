import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { type Conduit, isRunning, launch, until } from "./app";

/**
 * Where a click in the middle of each of an app's windows would land: on the
 * window itself, on one in front of it, or on one behind it. macOS answers
 * this without any permission, and says "nowhere" when the hit test failed.
 */
const whereClicksLand = `ObjC.import("AppKit");
function run([pid]) {
  // Connects to the window server, which the hit test needs.
  $.NSApplication.sharedApplication;
  // Front to back
  const windows = ObjC.deepUnwrap(ObjC.castRefToObject(
    $.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly, 0),
  ));
  const screenHeight = $.NSScreen.screens.objectAtIndex(0).frame.size.height;
  return JSON.stringify(windows.flatMap((window, index) => {
    if (window.kCGWindowOwnerPID !== Number(pid) || window.kCGWindowLayer !== 0) return [];
    const { X, Y, Width, Height } = window.kCGWindowBounds;
    // From the bottom left
    const middle = $.NSMakePoint(X + Width / 2, screenHeight - Y - Height / 2);
    const hit = Number($.NSWindow.windowNumberAtPointBelowWindowWithWindowNumber(middle, 0));
    const at = windows.findIndex((other) => other.kCGWindowNumber === hit);
    return [at === -1 ? "nowhere" : at === index ? "itself" : at < index ? "in front" : "behind"];
  }));
}`;

describe("a launch", () => {
  // Every test's input comes over CDP, and your pointer, or a window opening
  // under it, would hover things mid-test.
  it("lets your clicks through its window to what's under it", async () => {
    const app = await launch({ name: "launch-mouse" });
    try {
      const landed = await until(() => {
        const places: string[] = JSON.parse(
          execFileSync(
            "osascript",
            ["-l", "JavaScript", "-e", whereClicksLand, String(app.pid)],
            { encoding: "utf8" },
          ),
        );
        // A window in front that takes clicks hides whether this one would.
        return places.length > 0 && !places.includes("in front") && places;
      }, "the window to show with nothing that takes clicks over it");

      expect(landed).toEqual(["behind"]);
    } finally {
      await app.close();
    }
  });

  // CI uploads each launch's screenshot, trace and log when a run fails, and a
  // file's last launch can be one that a test quit, like quick-pane's.
  it("saves its window and log when a test fails before another quits it", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "conduit-artifacts-"));
    const artifacts = path.join(dir, "artifacts");
    const launched = path.join(dir, "home");
    const testFile = path.join(dir, "quit.test.ts");
    fs.writeFileSync(
      testFile,
      `import { afterAll, expect, test } from "bun:test";
import { launch } from ${JSON.stringify(path.join(import.meta.dirname, "app.ts"))};

let app: Awaited<ReturnType<typeof launch>>;
afterAll(() => app?.close());

test("fails", async () => {
  app = await launch({ name: "quit" });
  await Bun.write(${JSON.stringify(launched)}, app.home);
  expect("the window").toBe("as it should be");
}, 60_000);

test("quits", () => app.quit(), 30_000);
`,
    );
    // In e2e, like the suite, for its bunfig.toml.
    const run = spawn(process.execPath, ["test", testFile], {
      cwd: import.meta.dirname,
      env: { ...process.env, CONDUIT_E2E_ARTIFACTS: artifacts },
      stdio: ["ignore", "ignore", "pipe"],
    });
    let output = "";
    run.stderr!.on("data", (data) => (output += data));
    try {
      await new Promise((resolve) => run.once("exit", resolve));
      expect(output).toContain("(pass) quits");
      expect(fs.readdirSync(artifacts).sort()).toEqual([
        "quit.log",
        "quit.png",
        "quit.trace.zip",
      ]);
    } catch (error) {
      throw new Error(
        `${(error as Error).message}\nThe run's output:\n${output}`,
      );
    } finally {
      if (fs.existsSync(launched)) {
        fs.rmSync(fs.readFileSync(launched, "utf8"), {
          recursive: true,
          force: true,
        });
      }
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  // A file's last launch can be one that a test quit, like quick-pane's, and
  // a relaunch in its home can outlive the launch that quit.
  it.skipIf(!!process.env.CONDUIT_E2E_KEEP)(
    "removes its home once it quits and closes, unless a relaunch has it",
    async () => {
      const first = await launch({ name: "launch-quit" });
      let second: Conduit | undefined;
      try {
        await first.quit();
        second = await launch({ name: "launch-relaunched", home: first.home });
        await first.close();
        expect(fs.existsSync(first.home)).toBe(true);

        await second.quit();
        await second.close();
        expect(fs.existsSync(first.home)).toBe(false);
      } finally {
        await second?.close();
        await first.close();
      }
    },
  );

  // A run that ends without closing its app, like one where a test timed out
  // or afterAll threw, and one stopped with a Ctrl-C.
  it.each([
    ["ends", false],
    ["is interrupted", true],
  ])("stops its app when the test run %s", async (_, interrupt) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "conduit-launch-"));
    const launched = path.join(dir, "launched.json");
    const testFile = path.join(dir, "left-running.test.ts");
    fs.writeFileSync(
      testFile,
      `import { test } from "bun:test";
import { execFileSync } from "node:child_process";
import { launch, processTree } from ${JSON.stringify(path.join(import.meta.dirname, "app.ts"))};

test("leaves its app running", async () => {
  const app = await launch({ name: "left-running" });
  await app.terminal();
  const tree = processTree(app.pid);
  const commands = execFileSync("ps", ["-o", "comm=", "-p", tree.join(",")], {
    encoding: "utf8",
  });
  await Bun.write(${JSON.stringify(launched)}, JSON.stringify({ home: app.home, tree, commands }));
  ${interrupt ? "await new Promise(() => {});" : ""}
}, 60_000);
`,
    );
    // A group of its own, like a run in a terminal, which a Ctrl-C signals.
    const run = spawn(process.execPath, ["test", testFile], {
      cwd: dir,
      detached: true,
      stdio: ["ignore", "ignore", "pipe"],
    });
    let output = "";
    run.stderr!.on("data", (data) => (output += data));
    const ended = new Promise((resolve) => run.once("exit", resolve));
    let app: { home: string; tree: number[]; commands: string } | undefined;
    try {
      app = await until(
        () => JSON.parse(fs.readFileSync(launched, "utf8")),
        "the app to launch",
        30_000,
      );
      expect(app!.commands).toContain("/bin/zsh");

      if (interrupt) process.kill(-run.pid!, "SIGINT");
      await ended;
      await until(
        () => !app!.tree.some(isRunning),
        "the app's processes to exit",
        5_000,
      );
    } catch (error) {
      throw new Error(
        `${(error as Error).message}\nThe run's output:\n${output}`,
      );
    } finally {
      try {
        process.kill(-run.pid!, "SIGKILL");
      } catch {}
      for (const pid of app?.tree ?? []) {
        if (isRunning(pid)) process.kill(pid, "SIGKILL");
      }
      if (app) fs.rmSync(app.home, { recursive: true, force: true });
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
