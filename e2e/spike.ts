// Thrush spike measurements, run against one packaged build. Not committed.
//   bun e2e/spike.ts <label>
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { launch, processTree, runCommand, until } from "./app";

const label = process.argv[2] ?? "build";
// Runs only these sections, to check a probe
const only = process.argv[3]?.split(",");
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

// Streams for 12 seconds, then writes how many lines it printed to ~/.n-$P. It
// pauses 1 ms every 10 lines, unless SPIKE_STREAM=flat lets it go as fast as
// the pane takes it.
const pause =
  process.env.SPIKE_STREAM === "flat"
    ? ""
    : "select(undef, undef, undef, 0.001) unless $i % 10;";
const stream = `$| = 1; my $end = time + 12; my $i = 0;
while (time < $end) { print "stream $i ", "x" x 50, "\\n"; $i++; ${pause} }
open my $f, ">", "$ENV{HOME}/.n-$ENV{P}"; print $f $i;`;

const app = await launch({
  name: `spike-${label}`,
  settings: { theme: "dark" },
  files: { "big.log": logLines, "sample.js": sample, "stream.pl": stream },
});
const { page, home } = app;
page.on("console", (m) => consoleLines.push(`${m.type()}: ${m.text()}`));
// The visible terminal surface in the active tab
const surfaces = () =>
  page
    .locator(label.startsWith("xterm") ? ".xterm-screen" : "canvas")
    .filter({ visible: true });
const surface = () => surfaces().first();
// The find bar that shows, whose label reads its matches
const findBar = () =>
  page.locator(
    'xpath=//div[@aria-hidden="false"][div/input[@placeholder="Find..."]]',
  );
const findLabel = async () => {
  await wait(400);
  return (await findBar().locator("xpath=div/span").textContent())?.trim();
};
const exists = (name: string) => fs.existsSync(path.join(home, name));
const read = (name: string) =>
  fs.readFileSync(path.join(home, name), "utf8").trim();
// Whether `fn` turns true within `ms`
const within = (fn: () => boolean | Promise<boolean>, ms = 5_000) =>
  until(fn, "condition", ms).then(
    () => true,
    () => false,
  );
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
  if (only && !only.includes(name)) return;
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

  await section("emoji", async () => {
    await run(
      `clear; printf '%s\\n' '|👍🏽|🇺🇸|👨‍👩‍👧|❤️|1️⃣|你|é|' '|ab|ab|ab|ab|ab|ab|e|' 'a👍🏽b 🇯🇵 👩🏾‍💻 🏳️‍🌈 ✅⚡'`,
      "emoji",
    );
    await wait(500);
    const box = (await surface().boundingBox())!;
    await page.screenshot({
      path: path.join(out, "emoji.png"),
      clip: { x: box.x, y: box.y, width: 360, height: 92 },
    });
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
    await type(`clear; sh -c 'trap "touch $HOME/.m-int; exit" INT; sleep 30'`);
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
    await page.keyboard.press("Meta+t");
    await wait(800);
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
    const pad = label.startsWith("xterm") ? 0 : 12;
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
    results.webviewsAfterClick = await within(
      async () => (await page.locator("webview").count()) === 1,
    ).then(() => page.locator("webview").count());
    await page.keyboard.down("Shift");
    await page.mouse.move(at.x + 4, at.y);
    await wait(200);
    await page.mouse.click(at.x + 4, at.y);
    await page.keyboard.up("Shift");
    await page.keyboard.up("Meta");
    results.webviewsAfterShiftClick = await within(
      async () => (await page.locator("webview").count()) === 2,
    ).then(() => page.locator("webview").count());
    results.linkClicks = await page.evaluate(() => (window as any).__clicks);
    results.focusModeAfterLinks = await page
      .getByRole("button", { name: "Exit focus mode" })
      .count();
    await shot("links");
    const box2 = (await surface().boundingBox())!;
    await page.mouse.click(box2.x + box2.width - 30, box2.y + box2.height - 30);
    await page.keyboard.press("Meta+w");
    await wait(800);
  });

  await section("find", async () => {
    await page.keyboard.press("Meta+t");
    await wait(800);
    await run(
      `clear; for i in $(seq 1 60); do echo "row $i needle"; done; echo NEEDLE upper`,
      "find",
    );
    await wait(300);
    await focusTerminal();
    await page.keyboard.press("Meta+f");
    await findBar().locator("input").waitFor({ timeout: 5_000 });
    results.findInputFocused = await within(() =>
      page.evaluate(
        () => document.activeElement?.getAttribute("placeholder") === "Find...",
      ),
    );
    const labels: Record<string, string | undefined> = {};
    await page.keyboard.type("needle");
    labels.typed = await findLabel();
    await shot("find");
    await page.keyboard.press("Enter");
    labels.enter = await findLabel();
    await page.keyboard.press("Enter");
    labels.enterAgain = await findLabel();
    await page.keyboard.press("Shift+Enter");
    labels.shiftEnter = await findLabel();
    await findBar().getByTitle("Match case").click();
    labels.matchCase = await findLabel();
    await findBar().locator("input").focus();
    await page.keyboard.press("Escape");
    labels.cleared = await findLabel();
    await shot("find-cleared");
    results.findBarAfterFirstEscape = await findBar().count();
    await page.keyboard.press("Escape");
    await wait(400);
    results.findBarAfterSecondEscape = await findBar().count();
    results.findLabels = labels;
    // Keys go back to the terminal once the bar closes
    fs.rmSync(marker("findfocus"), { force: true });
    await type("touch ~/.m-findfocus");
    results.focusAfterFindClose = await within(() => exists(".m-findfocus"));
    // Closing on a match leaves it selected in Thrush, so Cmd+C copies it
    const saved = execFileSync("pbpaste", { encoding: "utf8" });
    try {
      execFileSync("pbcopy", { input: "" });
      await page.keyboard.press("Meta+f");
      await findBar().locator("input").waitFor({ timeout: 5_000 });
      await page.keyboard.type("NEEDLE");
      labels.upper = await findLabel();
      await findBar().getByRole("button", { name: "Close find" }).click();
      await wait(400);
      await page.keyboard.press("Meta+c");
      await wait(300);
      results.copiedAfterFindClose = execFileSync("pbpaste", {
        encoding: "utf8",
      });
    } finally {
      execFileSync("pbcopy", { input: saved });
    }
  });

  await section("events", async () => {
    const workspaces = () =>
      fs.existsSync(path.join(home, ".conduit/workspaces.json"))
        ? fs.readFileSync(path.join(home, ".conduit/workspaces.json"), "utf8")
        : "";
    // The prompt sets its own title, so this reads it while a command runs
    fs.rmSync(marker("title"), { force: true });
    await focusTerminal();
    await type(
      `clear; printf '\\e]2;spike-title-42\\a'; sleep 4; touch ~/.m-title`,
    );
    const titled = await within(
      async () => (await page.getByText("spike-title-42").count()) > 0,
      3_500,
    );
    await until(() => exists(".m-title"), "title", 10_000);
    fs.mkdirSync(path.join(home, "dir with space"), { recursive: true });
    await run(
      `cd ~/"dir with space"; printf '\\e]7;file://%s%s\\a' "$(hostname)" "$(pwd | sed 's/ /%20/g')"`,
      "cwd",
    );
    const cwd = await within(
      () => workspaces().includes(`${home}/dir with space`),
      8_000,
    );
    const progress: Record<string, boolean> = {};
    const states: [string, string, string][] = [
      ["indeterminate", "3;0", ".animate-spin.text-blue-400"],
      ["error", "2;40", "span.bg-red-500"],
      ["paused", "4;40", 'span[class*="FFBD2E"]'],
      ["normal", "1;40", "span.bg-blue-400"],
    ];
    for (const [name, osc, selector] of states) {
      await run(`printf '\\e]9;4;${osc}\\a'`, `progress-${name}`);
      progress[name] = await within(
        async () => (await page.locator(selector).count()) > 0,
      );
    }
    await run(`printf '\\e]9;4;0;0\\a'; cd ~`, "progress-clear");
    progress.cleared = await within(
      async () => (await page.locator("span.bg-blue-400").count()) === 0,
    );
    results.events = { titled, cwd, progress };
  });

  await section("fonts", async () => {
    const size = async (name: string) => {
      await run(`stty size > ~/.${name}`, name);
      return read(`.${name}`);
    };
    const before = await size("size1");
    await page.getByRole("button", { name: "Settings" }).click();
    await page.locator("#terminalFontSize").fill("20");
    await wait(500);
    await shot("font-dialog");
    results.fontSettingsOnDisk = fs.readFileSync(
      path.join(home, ".conduit", "settings.json"),
      "utf8",
    );
    await page.keyboard.press("Escape");
    await wait(800);
    const after = await size("size2");
    await shot("font-20");
    await page.getByRole("button", { name: "Settings" }).click();
    await page.locator("#terminalFontSize").fill("13");
    await wait(500);
    await page.keyboard.press("Escape");
    await wait(800);
    results.fontSizeLive = { before, after, restored: await size("size3") };
  });

  await section("text", async () => {
    await focusTerminal();
    await run(
      `clear; seq 1 20000; printf '\\e[31mRED-MARK\\e[0m\\n'`,
      "seqtext",
    );
    // The CLI reads the tab's other terminal, so it runs in a split
    await runCommand(page, "Split Pane Right");
    await wait(1500);
    const right = (await surfaces().all()).at(-1)!;
    const rb = (await right.boundingBox())!;
    await page.mouse.click(rb.x + rb.width / 2, rb.y + rb.height / 2);
    await wait(300);
    fs.rmSync(marker("read"), { force: true });
    await type(
      `s=$(perl -MTime::HiRes=time -e 'printf "%.3f", time'); conduit read > ~/.read.txt 2> ~/.read.err; perl -MTime::HiRes=time -e "printf '%.3f', time - $s" > ~/.readt; touch ~/.m-read`,
    );
    await until(() => exists(".m-read"), "read", 30_000);
    results.textReadError = read(".read.err");
    const text = fs.readFileSync(path.join(home, ".read.txt"), "utf8");
    const numbers = text
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => /^\d+$/.test(line))
      .map(Number);
    results.textRead = {
      seconds: Number(read(".readt")),
      chars: text.length,
      lines: text.split("\n").length,
      hasAnsi: text.includes("\x1b"),
      hasRedMark: text.includes("RED-MARK"),
      oldestNumber: numbers[0],
      newestNumber: numbers.at(-1),
    };
    await page.keyboard.press("Meta+w");
    await wait(800);
  });

  await section("split-focus", async () => {
    await runCommand(page, "Split Pane Right");
    await wait(1500);
    await run("echo right", "right");
    const surfaces = page
      .locator(label.startsWith("xterm") ? ".xterm-screen" : "canvas")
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

  await section("many-views", async () => {
    await page.keyboard.press("Meta+t");
    await wait(800);
    await run("true", "mv0");
    const center = (b: {
      x: number;
      y: number;
      width: number;
      height: number;
    }) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
    const boxes = async () =>
      (await Promise.all((await surfaces().all()).map((s) => s.boundingBox())))
        .filter((b) => b !== null)
        .sort((a, b) => a.y - b.y || a.x - b.x);
    const split = async (title: string) => {
      await runCommand(page, title);
      await wait(1200);
    };
    // A 2x2 grid, then each quarter split in two, for 8 terminals
    await split("Split Pane Right");
    let grid = await boxes();
    for (const b of grid) {
      const c = center(b);
      await page.mouse.click(c.x, c.y);
      await wait(300);
      await split("Split Pane Bottom");
    }
    grid = await boxes();
    for (const b of grid) {
      const c = center(b);
      await page.mouse.click(c.x, c.y);
      await wait(300);
      await split("Split Pane Right");
    }
    const panes = await boxes();
    results.manyViewsCount = panes.length;
    // Number the shells in reading order, so a file names the pane typed in
    for (const [i, b] of panes.entries()) {
      const c = center(b);
      await page.mouse.click(c.x, c.y);
      await wait(200);
      fs.rmSync(marker(`p${i + 1}`), { force: true });
      await type(`export P=${i + 1}; clear; touch ~/.m-p${i + 1}`);
      await until(() => exists(`.m-p${i + 1}`), `pane ${i + 1}`, 30_000);
    }
    await shot("many-views-ready");

    // Every pane but the last streams, while the last takes typing
    for (const b of panes.slice(0, -1)) {
      const c = center(b);
      await page.mouse.click(c.x, c.y);
      await type("perl ~/stream.pl");
    }
    const last = center(panes.at(-1)!);
    await page.mouse.click(last.x, last.y);
    await wait(300);
    await page.evaluate(() => {
      const w = window as any;
      w.__loadLat = [];
      w.__loadFrames = [];
      w.__longTasks = [];
      let pending: number | null = null;
      window.addEventListener(
        "keydown",
        (e) => {
          if (e.key === "q") pending = performance.now();
        },
        true,
      );
      w.__loadSessions = {};
      w.conduit.terminal.on(
        "data",
        ({ sessionId, data }: { sessionId: string; data: string }) => {
          if (pending === null || !data.includes("q")) return;
          w.__loadSessions[sessionId] = JSON.stringify(data.slice(0, 40));
          const t0 = pending;
          pending = null;
          const t1 = performance.now();
          requestAnimationFrame(() =>
            setTimeout(() =>
              w.__loadLat.push([t1 - t0, performance.now() - t0]),
            ),
          );
        },
      );
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries())
          w.__longTasks.push(Math.round(entry.duration));
      }).observe({ type: "longtask" });
      let lastFrame = performance.now();
      w.__loadLoop = true;
      const loop = () => {
        const now = performance.now();
        w.__loadFrames.push(now - lastFrame);
        lastFrame = now;
        if (w.__loadLoop) requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("q");
      await wait(100);
    }
    await page.keyboard.press("Control+u");
    await shot("many-views-streaming");
    const load = await page.evaluate(() => {
      const w = window as any;
      w.__loadLoop = false;
      return {
        lat: w.__loadLat as [number, number][],
        frames: (w.__loadFrames as number[]).slice(2),
        longTasks: w.__longTasks as number[],
        sessions: w.__loadSessions,
      };
    });
    results.loadEchoSessions = load.sessions;
    results.loadEchoArrives = stats(load.lat.slice(3).map(([a]) => a));
    results.loadEchoPainted = stats(load.lat.slice(3).map(([, b]) => b));
    results.loadFrames = stats(load.frames);
    results.loadLongFrames = load.frames.filter((f) => f > 33).length;
    results.loadLongTasks = {
      count: load.longTasks.length,
      totalMs: load.longTasks.reduce((a, b) => a + b, 0),
      max: Math.max(0, ...load.longTasks),
    };
    await until(
      () => panes.slice(0, -1).every((_, i) => exists(`.n-${i + 1}`)),
      "streams",
      30_000,
    );
    const lines = panes.slice(0, -1).map((_, i) => Number(read(`.n-${i + 1}`)));
    results.streamLines = {
      total: lines.reduce((a, b) => a + b, 0),
      perPane: lines,
    };
    await wait(1000);
    results.memoryEightVisible = memory();

    // Keys follow the click, the pane keys and a trip to another tab
    for (const [i, b] of panes.entries()) {
      const c = center(b);
      await page.mouse.click(c.x, c.y);
      await wait(150);
      await type(`clear; touch ~/.f-$P-click`);
      await within(() => exists(`.f-${i + 1}-click`), 3_000);
    }
    results.focusByClick = panes.map((_, i) => exists(`.f-${i + 1}-click`));
    const first = center(panes[0]);
    await page.mouse.click(first.x, first.y);
    await wait(200);
    const landed: string[] = [];
    for (const [k, key] of [
      "Meta+Alt+ArrowRight",
      "Meta+Alt+ArrowDown",
      "Meta+Alt+ArrowLeft",
      "Meta+Alt+ArrowUp",
    ].entries()) {
      await page.keyboard.press(key);
      await wait(300);
      await type(`touch ~/.f-$P-nav${k}`);
      await within(
        () => fs.readdirSync(home).some((f) => f.endsWith(`-nav${k}`)),
        3_000,
      );
      landed.push(
        fs
          .readdirSync(home)
          .filter((f) => f.endsWith(`-nav${k}`))
          .join(",") || "none",
      );
    }
    results.focusByPaneKeys = landed;
    await page.keyboard.press("Meta+t");
    await wait(800);
    await page.keyboard.press("Meta+w");
    await wait(800);
    await type("touch ~/.f-$P-back");
    await within(
      () => fs.readdirSync(home).some((f) => f.endsWith("-back")),
      3_000,
    );
    results.focusAfterTabTrip = fs
      .readdirSync(home)
      .filter((f) => f.endsWith("-back"))
      .join(",");
    await page.keyboard.press("Meta+w");
    await wait(1000);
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
    await wait(5000);
    results.memoryThirtySettled = memory();
    if (!label.startsWith("xterm")) {
      // A canvas that already has a context of one kind gives null for the
      // other, so this reads the contexts without making any
      results.canvasContexts = await page.evaluate(() => {
        const kinds: Record<string, number> = {};
        for (const c of document.querySelectorAll("canvas")) {
          const gl = c.getContext("webgl2");
          const kind = gl
            ? gl.isContextLost()
              ? "webgl2 lost"
              : "webgl2"
            : c.getContext("2d")
              ? "2d"
              : "other";
          kinds[kind] = (kinds[kind] ?? 0) + 1;
        }
        return kinds;
      });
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
