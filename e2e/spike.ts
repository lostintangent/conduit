// Thrush spike measurements, run against one packaged build. Not committed.
//   bun e2e/spike.ts <label>
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { launch, processTree, runCommand, until } from "./app";

const label = process.argv[2] ?? "build";
const out = `/tmp/wb-spike-out/${label}`;
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const results: Record<string, unknown> = {};
const errors: Record<string, string> = {};
const consoleLines: string[] = [];

const logLines = Array.from(
  { length: 220_000 },
  (_, i) =>
    `2026-11-16T04:${String(i % 60).padStart(2, "0")}:00.${String(i % 1000).padStart(3, "0")}Z INFO [worker-${i % 16}] GET /api/items?page=${i} 200 ${i % 90}ms`,
).join("\n");
const sample = Array.from(
  { length: 80 },
  (_, i) =>
    `function line${i}(value) { return value * ${i} + "text"; } // comment ${i}`,
).join("\n");

const app = await launch({
  name: `spike-${label}`,
  settings: { theme: "dark" },
  files: { "big.log": logLines, "sample.js": sample },
});
const { page, home } = app;
page.on("console", (m) => consoleLines.push(`${m.type()}: ${m.text()}`));
// The visible terminal surface in the active tab
const surface = () =>
  page
    .locator(label === "xterm" ? ".xterm-screen" : "canvas")
    .filter({ visible: true })
    .first();
const marker = (name: string) => path.join(home, `.m-${name}`);
const wait = (ms: number) => page.waitForTimeout(ms);
const type = async (text: string) => {
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
};
const focusTerminal = () =>
  surface().evaluate((element) =>
    (element.closest(".xterm") ?? element.parentElement!.parentElement!)
      .querySelector("textarea")!
      .focus(),
  );
const run = async (command: string, name: string, timeout = 60_000) => {
  fs.rmSync(marker(name), { force: true });
  await focusTerminal();
  await type(`${command}; touch ~/.m-${name}`);
  await until(() => fs.existsSync(marker(name)), name, timeout);
};
const shot = (name: string) =>
  page.screenshot({ path: path.join(out, `${name}.png`) });
async function section(name: string, fn: () => Promise<void>) {
  try {
    await fn();
  } catch (error) {
    errors[name] = String(error).slice(0, 400);
  }
}

function memory() {
  const tree = processTree(app.pid);
  const ps = execFileSync("ps", ["-o", "pid=,command=", "-p", tree.join(",")], {
    encoding: "utf8",
  });
  const mb: Record<string, number> = {};
  for (const line of ps.trim().split("\n")) {
    const [, pid, command] = line.trim().match(/^(\d+) (.*)$/)!;
    const kind = command.match(/--type=(renderer|gpu-process)/)?.[1];
    if (!kind) continue;
    const report = execFileSync("footprint", ["-f", "bytes", "-p", pid], {
      encoding: "utf8",
    });
    fs.appendFileSync(path.join(out, "footprint.txt"), report);
    const own = report.split("Shared with")[0];
    const add = (key: string, bytes: number) =>
      (mb[`${kind} ${key}`] = (mb[`${kind} ${key}`] ?? 0) + bytes / 2 ** 20);
    add("footprint", Number(own.match(/Footprint: (\d+) B/)?.[1] ?? 0));
    for (const [, bytes, category] of own.matchAll(
      /^\s*(\d+) B\s+\d+ B\s+\d+ B\s+\d+\s+(.*)$/gm,
    )) {
      if (/graphics|IOSurface|IOAccelerator/.test(category))
        add(category.trim(), Number(bytes));
    }
  }
  for (const key in mb) mb[key] = Math.round(mb[key] * 10) / 10;
  return mb;
}

function stats(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p: number) => sorted[Math.ceil((p / 100) * sorted.length) - 1];
  return {
    n: values.length,
    p50: Math.round(at(50) * 10) / 10,
    p95: Math.round(at(95) * 10) / 10,
    max: Math.round(at(100) * 10) / 10,
  };
}

try {
  await page.setViewportSize({ width: 1280, height: 800 }).catch(() => {});
  await surface().waitFor({ timeout: 30_000 });
  await run("true", "ready", 60_000);
  await wait(1000);
  results.memoryOneTerminal = memory();

  await section("echo", async () => {
    await page.evaluate(() => {
      const w = window as any;
      w.__lat = [];
      let pending: number | null = null;
      window.addEventListener(
        "keydown",
        (e) => {
          if (e.key === "a") pending = performance.now();
        },
        true,
      );
      w.conduit.terminal.on("data", () => {
        if (pending === null) return;
        const t0 = pending;
        pending = null;
        const t1 = performance.now();
        requestAnimationFrame(() =>
          setTimeout(() => w.__lat.push([t1 - t0, performance.now() - t0])),
        );
      });
    });
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press("a");
      await wait(80);
    }
    await page.keyboard.press("Control+u");
    const lat: [number, number][] = await page.evaluate(
      () => (window as any).__lat,
    );
    results.echoArrives = stats(lat.slice(5).map(([a]) => a));
    results.echoPainted = stats(lat.slice(5).map(([, b]) => b));
  });

  await section("throughputTimed", async () => {
    const seconds: Record<string, number[]> = {};
    for (const command of [
      "seq 1 2000000",
      "cat ~/big.log",
      "seq 1 2000000",
      "cat ~/big.log",
    ]) {
      fs.rmSync(path.join(home, ".t"), { force: true });
      await run(
        `clear; s=$(perl -MTime::HiRes=time -e 'printf "%.3f", time'); ${command}; perl -MTime::HiRes=time -e "printf '%.3f', time - $s" > ~/.t`,
        "tt",
        180_000,
      );
      (seconds[command] ??= []).push(
        Number(fs.readFileSync(path.join(home, ".t"), "utf8")),
      );
    }
    results.throughputSeconds = seconds;
  });

  await section("scroll", async () => {
    const box = (await surface().boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.evaluate(() => {
      const w = window as any;
      w.__frames = [];
      let last = performance.now();
      w.__frameLoop = true;
      const loop = () => {
        const now = performance.now();
        w.__frames.push(now - last);
        last = now;
        if (w.__frameLoop) requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
    for (let i = 0; i < 80; i++) {
      await page.mouse.wheel(0, -120);
      await wait(16);
    }
    await shot("scroll-mid");
    const frames: number[] = await page.evaluate(() => {
      const w = window as any;
      w.__frameLoop = false;
      return w.__frames.slice(2);
    });
    results.scrollFrames = stats(frames);
    results.scrollLongFrames = frames.filter((f) => f > 33).length;
  });

  await section("history", async () => {
    await run("clear; seq 1 5000", "seq");
    await wait(300);
    const box = (await surface().boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let i = 0; i < 60; i++) await page.mouse.wheel(0, -5000);
    await wait(500);
    await shot("history-top");
    await page.keyboard.press("Control+l");
  });

  await section("visual-dark", async () => {
    await run(
      `clear; printf '\\e[31mred \\e[32mgreen \\e[33myellow \\e[34mblue \\e[35mmagenta \\e[36mcyan \\e[1;91mbright red\\e[0m \\e[7mreverse\\e[0m \\e[4munderline\\e[0m\\n'; echo 'wide: 你好世界 | emoji: 👍🏽 🇺🇸 ✅ ⚡ | combining: é | box: ┌─┬─┐'; echo '0123456789012345678901234567890123456789'; ls -G /; echo https://example.com/thrush-link`,
      "vis",
    );
    await wait(500);
    await shot("dark");
  });

  await section("visual-light", async () => {
    fs.writeFileSync(
      path.join(home, ".conduit", "settings.json"),
      JSON.stringify({ theme: "light" }),
    );
    await until(
      () =>
        page.evaluate(() => document.documentElement.dataset.theme === "light"),
      "light theme",
      10_000,
    );
    await wait(800);
    await shot("light");
  });

  await section("vim", async () => {
    await focusTerminal();
    await type("vim -u NONE -c 'syntax on' ~/sample.js");
    await wait(1500);
    await shot("vim-light");
    await page.keyboard.type(":q!");
    await page.keyboard.press("Enter");
    await wait(300);
    fs.writeFileSync(
      path.join(home, ".conduit", "settings.json"),
      JSON.stringify({ theme: "dark" }),
    );
    await until(
      () =>
        page.evaluate(() => document.documentElement.dataset.theme === "dark"),
      "dark theme",
      10_000,
    );
    await focusTerminal();
    await type("top -o cpu");
    await wait(2500);
    await shot("top-dark");
    await page.keyboard.type("q");
    await wait(300);
  });

  await section("copy", async () => {
    const saved = execFileSync("pbpaste", { encoding: "utf8" });
    try {
      await run("clear; echo COPYME-123 second-word", "copy");
      await wait(300);
      const box = (await surface().boundingBox())!;
      await page.mouse.move(box.x + 4, box.y + 4);
      await page.mouse.down();
      await page.mouse.move(box.x + 300, box.y + 40, { steps: 8 });
      await page.mouse.up();
      await wait(200);
      await shot("selection");
      await page.keyboard.press("Meta+c");
      await wait(300);
      results.copied = execFileSync("pbpaste", { encoding: "utf8" });
    } finally {
      execFileSync("pbcopy", { input: saved });
    }
    // Cmd+C with no selection interrupts
    const box = (await surface().boundingBox())!;
    await page.mouse.click(box.x + box.width - 40, box.y + box.height - 40);
    fs.rmSync(marker("int"), { force: true });
    await type(
      `clear; sh -c 'trap "touch $HOME/.m-int; exit" INT; sleep 30'`,
    );
    await wait(800);
    await focusTerminal();
    await page.keyboard.press("Meta+c");
    results.cmdCInterrupts = await until(
      () => fs.existsSync(marker("int")),
      "interrupt",
      5_000,
    ).then(
      () => true,
      () => false,
    );
  });

  await section("links", async () => {
    await run("clear; echo https://example.com/thrush-link", "link");
    await wait(300);
    await page.evaluate(() => {
      const w = window as any;
      w.__clicks = [];
      window.addEventListener("click", (e) => {
        const a = (e.target as Element).closest?.("a");
        if (a)
          w.__clicks.push({
            href: a.href,
            meta: e.metaKey,
            shift: e.shiftKey,
            trusted: e.isTrusted,
            prevented: e.defaultPrevented,
          });
      });
    });
    const box = (await surface().boundingBox())!;
    // First row (the URL after clear), a few characters in, past Thrush's 12px padding
    const pad = label === "xterm" ? 0 : 12;
    const at = { x: box.x + pad + 60, y: box.y + pad + 8 };
    results.linkAnchor = await page.evaluate(() =>
      [...document.querySelectorAll("a")].map((a) => ({
        href: a.href,
        rect: a.getBoundingClientRect().toJSON(),
      })),
    );
    await page.mouse.move(at.x, at.y);
    await page.keyboard.down("Meta");
    await page.mouse.move(at.x + 2, at.y);
    await wait(200);
    results.linkAnchorMeta = await page.evaluate(() =>
      [...document.querySelectorAll("a")].map((a) => ({
        href: a.href,
        rect: a.getBoundingClientRect().toJSON(),
        style: a.getAttribute("style"),
      })),
    );
    results.linkCursor = await page.evaluate(
      ({ x, y }) => getComputedStyle(document.elementFromPoint(x, y)!).cursor,
      at,
    );
    await page.mouse.click(at.x + 2, at.y);
    await page.keyboard.down("Shift");
    await page.mouse.click(at.x + 2, at.y);
    await page.keyboard.up("Shift");
    await page.keyboard.up("Meta");
    await wait(500);
    results.linkClicks = await page.evaluate(() => (window as any).__clicks);
    results.panesAfterLinks = await page.locator("webview").count();
  });

  await section("split-focus", async () => {
    await runCommand(page, "Split Pane Right");
    await wait(1500);
    await run("echo right", "right");
    const surfaces = page
      .locator(label === "xterm" ? ".xterm-screen" : "canvas")
      .filter({ visible: true });
    const left = (await surfaces.nth(0).boundingBox())!;
    await page.mouse.click(left.x + left.width / 2, left.y + left.height / 2);
    await wait(300);
    results.focusAfterClickLeft = await page.evaluate(
      ({ x }) => {
        const r = document.activeElement?.getBoundingClientRect();
        return { tag: document.activeElement?.tagName, x: r?.x, leftX: x };
      },
      { x: left.x },
    );
    await run("echo left", "left");
    await shot("split");
  });

  await section("hidden-tab", async () => {
    fs.rmSync(marker("hidden"), { force: true });
    await focusTerminal();
    await type(
      "clear; for i in $(seq 1 300); do echo hidden line $i; sleep 0.005; done; touch ~/.m-hidden",
    );
    await page.keyboard.press("Meta+t");
    await until(() => fs.existsSync(marker("hidden")), "hidden", 30_000);
    await wait(300);
    await page.keyboard.press("Meta+1");
    await wait(800);
    await shot("hidden-tab-back");
    await page.keyboard.press("Meta+w");
    await wait(300);
  });

  await section("scale", async () => {
    // One terminal per tab, 30 in all (counting the split's two in tab 1)
    const startTabs = 2;
    const memoryByCount: Record<number, Record<string, number>> = {};
    for (let i = startTabs; i <= 30; i++) {
      await page.keyboard.press("Meta+t");
      await wait(400);
      await run(`seq 1 3000`, `scale${i}`, 60_000);
      if (i === 8 || i === 16 || i === 20 || i === 30) {
        await wait(1500);
        memoryByCount[i] = memory();
      }
    }
    results.memoryByTerminals = memoryByCount;
    if (label !== "xterm") {
      results.lostContexts = await page.evaluate(() =>
        [...document.querySelectorAll("canvas")].map((c) => {
          const gl = (c as HTMLCanvasElement).getContext("webgl2");
          return gl ? gl.isContextLost() : "none";
        }),
      );
    }
    await page.keyboard.press("Meta+1");
    await wait(1500);
    await shot("scale-tab1");
    await focusTerminal();
    await type("echo back in tab one");
    await wait(800);
    await shot("scale-tab1-typed");
    await page.keyboard.press("Meta+2");
    await wait(1000);
    await shot("scale-tab2");
    await page.keyboard.press("Meta+9");
    await wait(1000);
    await shot("scale-last");
  });
} finally {
  results.errors = errors;
  results.pageErrors = app.pageErrors;
  results.consoleWarnings = consoleLines.filter((l) =>
    /webgl|context|error|warn/i.test(l),
  );
  fs.writeFileSync(
    path.join(out, "results.json"),
    JSON.stringify(results, null, 2),
  );
  fs.copyFileSync(path.join(home, "app.log"), path.join(out, "app.log"));
  await app.close();
  console.log(JSON.stringify(results, null, 2));
}
