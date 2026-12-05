import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { spawnTerminalProcess } = vi.hoisted(() => ({
  spawnTerminalProcess: vi.fn(),
}));

vi.mock("../pty", () => ({
  spawnTerminalProcess,
  resolveShell: () => "/bin/zsh",
}));
vi.mock("../events", () => ({ emit: vi.fn() }));

import { emit } from "../events";
import { getAllTerminals } from ".";
import {
  acknowledgeTerminalOutput,
  createTerminal,
  killTerminal,
  resizeTerminal,
  setTerminalVisible,
  writeTerminal,
} from "./actions";

/** What zsh prints at a prompt, ending as its line editor takes the terminal. */
const PROMPT = "\x1b]7;file://host/work\x07~ % \x1b[K\x1b[?2004h";

function fakePty() {
  return {
    pid: 1234,
    process: "zsh",
    cols: 80,
    rows: 24,
    onData: vi.fn(),
    onExit: vi.fn(),
    write: vi.fn(),
    resize: vi.fn(),
    kill: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
  };
}

// A running shell takes its new size on the loop's next turn, which shouldn't
// land in the next test
afterEach(async () => {
  vi.useRealTimers();
  await new Promise((resolve) => setImmediate(resolve));
});

describe("a terminal that waits for its size", () => {
  let pty: ReturnType<typeof fakePty>;

  beforeEach(() => {
    pty = fakePty();
    spawnTerminalProcess.mockReset();
    spawnTerminalProcess.mockReturnValue(pty);
  });

  afterEach(() => {
    getAllTerminals().clear();
  });

  // The sizes a full-window pane fits to at these font sizes, where starting
  // at 80 columns and shrinking leaves a stray line under the first prompt.
  it.each([
    { fontSize: 24, cols: 69, rows: 24 },
    { fontSize: 32, cols: 51, rows: 17 },
  ])(
    "starts its shell at the first fit's size at $fontSize pt",
    async ({ cols, rows }) => {
      const { id } = await createTerminal({
        cwd: os.tmpdir(),
        command: "npm run dev",
        waitForSize: true,
      });
      expect(spawnTerminalProcess).not.toHaveBeenCalled();

      resizeTerminal(id, cols, rows);
      pty.onData.mock.calls[0][0](PROMPT);

      expect(spawnTerminalProcess).toHaveBeenCalledTimes(1);
      expect(spawnTerminalProcess).toHaveBeenCalledWith(
        id,
        os.tmpdir(),
        cols,
        rows,
      );
      expect(pty.resize).not.toHaveBeenCalled();
      expect(pty.write).toHaveBeenCalledWith("npm run dev\r");
      expect(emit).toHaveBeenCalledWith("data", {
        sessionId: id,
        data: PROMPT,
      });
    },
  );

  it("keeps input sent before its first fit, like an agent's command", async () => {
    const { id } = await createTerminal({ waitForSize: true });

    writeTerminal(id, "claude");
    writeTerminal(id, "\r");
    expect(pty.write).not.toHaveBeenCalled();

    resizeTerminal(id, 69, 24);

    expect(pty.write).toHaveBeenCalledTimes(1);
    expect(pty.write).toHaveBeenCalledWith("claude\r");
  });

  it("never starts a shell when closed before its first fit", async () => {
    const { id } = await createTerminal({ waitForSize: true });

    await killTerminal(id);
    resizeTerminal(id, 69, 24);

    expect(spawnTerminalProcess).not.toHaveBeenCalled();
  });
});

describe("a new terminal", () => {
  beforeEach(() => {
    spawnTerminalProcess.mockReset();
    spawnTerminalProcess.mockReturnValue(fakePty());
  });

  afterEach(() => {
    getAllTerminals().clear();
  });

  it("starts in the home directory when its cwd is empty", async () => {
    const home = process.env.HOME;
    process.env.HOME = "/Users/me";
    try {
      const { id, cwd } = await createTerminal({ cwd: "" });

      expect(cwd).toBe("/Users/me");
      expect(spawnTerminalProcess).toHaveBeenCalledWith(
        id,
        "/Users/me",
        undefined,
        undefined,
      );
    } finally {
      process.env.HOME = home;
    }
  });
});

// Like a restored pane whose worktree was deleted. Its shell would exit at
// once and its pane would close without saying why.
describe("a terminal whose folder can't be used", () => {
  let pty: ReturnType<typeof fakePty>;
  let home: string | undefined;
  let file: string;

  beforeEach(async () => {
    pty = fakePty();
    spawnTerminalProcess.mockReset();
    spawnTerminalProcess.mockReturnValue(pty);
    vi.mocked(emit).mockReset();
    home = process.env.HOME;
    process.env.HOME = "/Users/me";
    file = path.join(
      await fs.mkdtemp(path.join(os.tmpdir(), "conduit-cwd-")),
      "notes.txt",
    );
    await fs.writeFile(file, "");
  });

  afterEach(async () => {
    process.env.HOME = home;
    getAllTerminals().clear();
    await fs.rm(path.dirname(file), { recursive: true, force: true });
  });

  it.each([
    {
      kind: "is gone",
      folder: () => "/no/such/worktree",
      why: "no longer exists",
    },
    { kind: "is a file", folder: () => file, why: "isn't a folder" },
  ])(
    "starts at home and says why when its folder $kind",
    async ({ folder, why }) => {
      const { id, cwd } = await createTerminal({
        cwd: folder(),
        cols: 80,
        rows: 24,
      });

      expect(cwd).toBe("/Users/me");
      expect(spawnTerminalProcess).toHaveBeenCalledWith(
        id,
        "/Users/me",
        80,
        24,
      );

      pty.onData.mock.calls[0][0](PROMPT);
      resizeTerminal(id, 80, 24);
      expect(emit).toHaveBeenCalledWith("data", {
        sessionId: id,
        data: `\x1b[2m${folder()} ${why}, so this shell started in your home folder.\x1b[0m\r\n${PROMPT}`,
      });
    },
  );

  it("says why once its pane fits when it waits for its size", async () => {
    const { id, cwd } = await createTerminal({
      cwd: "/no/such/worktree",
      waitForSize: true,
    });
    expect(cwd).toBe("/Users/me");

    resizeTerminal(id, 80, 24);
    expect(spawnTerminalProcess).toHaveBeenCalledWith(id, "/Users/me", 80, 24);
    // Its pane takes the size the shell started at before drawing the notice
    expect(vi.mocked(emit).mock.calls.map(([event]) => event)).toEqual([
      "resized",
      "data",
    ]);
    expect(emit).toHaveBeenCalledWith("data", {
      sessionId: id,
      data: expect.stringContaining(
        "/no/such/worktree no longer exists, so this shell started in your home folder.",
      ),
    });
  });
});

describe("a restored terminal", () => {
  let pty: ReturnType<typeof fakePty>;
  const output = (data: string) => pty.onData.mock.calls[0][0](data);

  beforeEach(() => {
    pty = fakePty();
    spawnTerminalProcess.mockReset();
    spawnTerminalProcess.mockReturnValue(pty);
    vi.mocked(emit).mockReset();
  });

  afterEach(() => {
    getAllTerminals().clear();
    vi.useRealTimers();
  });

  it("runs its command at the shell's first prompt, before its tab shows", async () => {
    const { id } = await createTerminal({ command: "npm run dev" });

    // zsh reports its cwd before its line editor takes the terminal.
    output("Last login: today\r\n\x1b]7;file://host/work\x07");
    expect(pty.write).not.toHaveBeenCalled();

    output(PROMPT);
    expect(pty.write).toHaveBeenCalledWith("npm run dev\r");

    resizeTerminal(id, 80, 24);
    expect(pty.write).toHaveBeenCalledTimes(1);
  });

  // Typed any earlier, the terminal echoes it, then zsh draws it again.
  it("waits for the shell's first prompt when its pane shows first", async () => {
    const { id } = await createTerminal({ command: "npm run dev" });

    resizeTerminal(id, 80, 24);
    expect(pty.write).not.toHaveBeenCalled();

    output(PROMPT);
    output(PROMPT);
    expect(pty.write).toHaveBeenCalledTimes(1);
    expect(pty.write).toHaveBeenCalledWith("npm run dev\r");
  });

  it("types its command ahead in a shell that never reports its prompt", async () => {
    vi.useFakeTimers();
    const { id } = await createTerminal({ command: "npm run dev" });

    resizeTerminal(id, 80, 24);
    output("bash-3.2$ ");
    vi.advanceTimersByTime(2_999);
    expect(pty.write).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    output(PROMPT);
    expect(pty.write).toHaveBeenCalledTimes(1);
    expect(pty.write).toHaveBeenCalledWith("npm run dev\r");
  });

  it("keeps only its latest output until a pane fits it", async () => {
    const { id } = await createTerminal({ command: "npm run dev" });

    const line = `${"x".repeat(99)}\n`;
    for (let i = 0; i < 30_000; i++) output(line);
    output("last\n");
    resizeTerminal(id, 80, 24);

    const sent = vi
      .mocked(emit)
      .mock.calls.filter(([event]) => event === "data");
    expect(sent).toHaveLength(1);
    const { data } = sent[0][1] as { data: string };
    expect(data.length).toBeGreaterThan(500_000);
    expect(data.length).toBeLessThanOrEqual(1_000_000);
    expect(data.startsWith("x")).toBe(true);
    expect(data.endsWith(`${line}last\n`)).toBe(true);
  });

  it("reports that its shell printed, at most every 500 ms, until it shows", async () => {
    vi.useFakeTimers();
    const { id } = await createTerminal({ command: "npm run dev" });
    const reports = () =>
      vi.mocked(emit).mock.calls.filter(([event]) => event === "activity");

    output("a");
    output("b");
    expect(reports()).toEqual([["activity", { sessionId: id }]]);

    // The rest of a burst is reported once the 500 ms are up.
    vi.advanceTimersByTime(499);
    expect(reports()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(reports()).toHaveLength(2);

    // After a quiet 500 ms, the next output is reported right away.
    vi.advanceTimersByTime(500);
    output("c");
    expect(reports()).toHaveLength(3);

    output("d");
    resizeTerminal(id, 80, 24);
    output("e");
    vi.advanceTimersByTime(1_000);
    expect(reports()).toHaveLength(3);
  });

  it("reports how its shell titles it until it shows, so its tab can say what's running", async () => {
    const { id } = await createTerminal({ command: "npm run dev" });
    const titles = () =>
      vi
        .mocked(emit)
        .mock.calls.filter(([event]) => event === "title")
        .map(([, payload]) => (payload as { title: string }).title);

    output(`\x1b]2;zsh\x07${PROMPT}`);
    output("\x1b]2;npm run dev\x07> dev\r\n");
    expect(titles()).toEqual(["zsh", "npm run dev"]);

    // A title can span two reads, and one the shell repeats isn't reported again.
    output("ready\r\n\x1b]0;z");
    output("sh\x1b\\~ % \x1b]2;zsh\x07");
    expect(titles()).toEqual(["zsh", "npm run dev", "zsh"]);

    // Once its pane shows, the pane's terminal reads the title itself.
    resizeTerminal(id, 80, 24);
    output("\x1b]2;vim\x07");
    expect(titles()).toEqual(["zsh", "npm run dev", "zsh"]);
  });
});

describe("a terminal's output", () => {
  let pty: ReturnType<typeof fakePty>;
  const output = (data: string) => pty.onData.mock.calls[0][0](data);
  const sent = () =>
    vi
      .mocked(emit)
      .mock.calls.filter(([event]) => event === "data")
      .map(([, payload]) => (payload as { data: string }).data);

  beforeEach(() => {
    vi.useFakeTimers();
    pty = fakePty();
    spawnTerminalProcess.mockReset();
    spawnTerminalProcess.mockReturnValue(pty);
    vi.mocked(emit).mockReset();
  });

  afterEach(() => {
    getAllTerminals().clear();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("sends a burst's first read right away and the rest every 5 ms as one message", async () => {
    const { id } = await createTerminal();
    resizeTerminal(id, 80, 24);

    output("a");
    output("b");
    output("c");
    expect(sent()).toEqual(["a"]);

    vi.advanceTimersByTime(5);
    expect(sent()).toEqual(["a", "bc"]);

    vi.advanceTimersByTime(5);
    output("d");
    expect(sent()).toEqual(["a", "bc", "d"]);
  });

  it("sends what it holds before its shell's exit", async () => {
    const { id } = await createTerminal();
    resizeTerminal(id, 80, 24);

    output("a");
    output("b");
    pty.onExit.mock.calls[0][0]({ exitCode: 0 });

    expect(vi.mocked(emit).mock.calls.map(([event]) => event)).toEqual([
      "data",
      "data",
      "exit",
    ]);
    expect(sent()).toEqual(["a", "b"]);
  });

  // zsh redraws its prompt for a new size from where it drew it for the old
  // one, so a view that drew that at the new size cleared the line above it.
  it("sends a new size after what its shell wrote for the old one", async () => {
    const { id } = await createTerminal();
    resizeTerminal(id, 62, 24);
    vi.advanceTimersByTime(0);
    vi.mocked(emit).mockClear();

    output("a");
    resizeTerminal(id, 127, 24);
    // Written before the resize, and read on the loop's next turn
    output("b");
    expect(pty.resize).not.toHaveBeenCalledWith(127, 24);

    vi.advanceTimersByTime(0);
    expect(pty.resize).toHaveBeenLastCalledWith(127, 24);
    expect(vi.mocked(emit).mock.calls).toEqual([
      ["data", { sessionId: id, data: "a" }],
      ["data", { sessionId: id, data: "b" }],
      ["resized", { sessionId: id, cols: 127, rows: 24 }],
    ]);

    // With nothing held, the size doesn't wait for the next 5 ms either
    resizeTerminal(id, 100, 30);
    vi.advanceTimersByTime(0);
    expect(vi.mocked(emit).mock.calls).toHaveLength(4);
    expect(emit).toHaveBeenLastCalledWith("resized", {
      sessionId: id,
      cols: 100,
      rows: 30,
    });
  });

  it("sends what it kept before its pane fit at the size its shell started at", async () => {
    const { id } = await createTerminal();
    output("x");
    vi.mocked(emit).mockClear();

    resizeTerminal(id, 127, 30);
    vi.advanceTimersByTime(0);
    expect(vi.mocked(emit).mock.calls).toEqual([
      ["resized", { sessionId: id, cols: 80, rows: 24 }],
      ["data", { sessionId: id, data: "x" }],
      ["resized", { sessionId: id, cols: 127, rows: 30 }],
    ]);
  });

  it("still sizes the pane of a shell that exited, or is exiting", async () => {
    const { id } = await createTerminal();
    resizeTerminal(id, 80, 24);

    // Its PTY closed before its exit was reported
    pty.resize.mockImplementation(() => {
      throw new Error("ioctl(2) failed, EBADF");
    });
    resizeTerminal(id, 90, 30);
    expect(() => vi.advanceTimersByTime(0)).not.toThrow();
    expect(emit).toHaveBeenLastCalledWith("resized", {
      sessionId: id,
      cols: 90,
      rows: 30,
    });

    pty.onExit.mock.calls[0][0]({ exitCode: 0 });
    resizeTerminal(id, 100, 30);
    expect(emit).toHaveBeenLastCalledWith("resized", {
      sessionId: id,
      cols: 100,
      rows: 30,
    });
  });

  it("pauses its shell 100,000 characters ahead of the renderer until the renderer catches up", async () => {
    const { id } = await createTerminal();
    resizeTerminal(id, 80, 24);

    const chunk = "x".repeat(1_000);
    for (let i = 0; i < 100; i++) output(chunk);
    vi.advanceTimersByTime(5);
    expect(pty.pause).not.toHaveBeenCalled();
    output(chunk);
    vi.advanceTimersByTime(5);
    expect(pty.pause).toHaveBeenCalled();

    acknowledgeTerminalOutput(id, 96_000);
    expect(pty.resume).not.toHaveBeenCalled();
    acknowledgeTerminalOutput(id, 1_000);
    expect(pty.resume).toHaveBeenCalled();
  });

  it("holds a hidden shell's output for 250 ms, and sends it once the shell shows", async () => {
    const { id } = await createTerminal();
    resizeTerminal(id, 80, 24);
    // The PTY takes its size on the loop's next turn
    vi.advanceTimersByTime(0);
    setTerminalVisible(id, false);

    output("a");
    output("b");
    vi.advanceTimersByTime(249);
    expect(sent()).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(sent()).toEqual(["ab"]);

    output("c");
    vi.advanceTimersByTime(100);
    setTerminalVisible(id, true);
    expect(sent()).toEqual(["ab", "c"]);

    vi.advanceTimersByTime(5);
    output("d");
    expect(sent()).toEqual(["ab", "c", "d"]);
  });

  it("sends a hidden shell's output early once it holds 100,000 characters", async () => {
    const { id } = await createTerminal();
    resizeTerminal(id, 80, 24);
    setTerminalVisible(id, false);

    const chunk = "x".repeat(1_000);
    for (let i = 0; i < 99; i++) output(chunk);
    expect(sent()).toEqual([]);
    output(chunk);
    expect(sent()).toEqual(["x".repeat(100_000)]);
  });

  // node-pty closes a pty 200 ms after its shell exits, read or not.
  it("reads a paused shell's pty to the end once the shell exits", async () => {
    const kill = vi.spyOn(process, "kill").mockReturnValue(true);
    const { id } = await createTerminal();
    resizeTerminal(id, 80, 24);
    output("x".repeat(100_001));
    expect(pty.pause).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(50);
    expect(kill).toHaveBeenCalledWith(1234, 0);
    expect(pty.resume).not.toHaveBeenCalled();

    kill.mockImplementation(() => {
      throw Object.assign(new Error("kill ESRCH"), { code: "ESRCH" });
    });
    vi.advanceTimersByTime(50);
    expect(pty.resume).toHaveBeenCalled();

    output("x");
    vi.advanceTimersByTime(5);
    expect(pty.pause).toHaveBeenCalledTimes(1);
  });

  // node-pty's `process` asks the kernel, which cost most of main's CPU in a flood.
  it("doesn't look up the shell's foreground process for each read", async () => {
    const foreground = vi.fn(() => "zsh");
    Object.defineProperty(pty, "process", { get: foreground });
    const { id } = await createTerminal();
    resizeTerminal(id, 80, 24);
    foreground.mockClear();

    for (let i = 0; i < 10; i++) output("x");
    expect(foreground).not.toHaveBeenCalled();
  });

  it("counts what it kept before its pane fit once it sends it", async () => {
    const { id } = await createTerminal();
    output("x".repeat(100_001));
    expect(pty.pause).not.toHaveBeenCalled();

    resizeTerminal(id, 80, 24);
    expect(pty.pause).toHaveBeenCalled();
  });
});
