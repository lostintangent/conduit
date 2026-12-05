import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import { getTerminal, removeTerminal, storeTerminal } from ".";
import type { TerminalCreateOptions } from "../../model";
import { emit } from "../events";
import { resolveShell, spawnTerminalProcess } from "../pty";
import type { TerminalInstance } from "../types";

type UnsizedTerminal = {
  cwd: string;
  notice?: string;
  command?: string;
  input: string[];
};

/** Terminals whose shell waits for their pane's first fit to start. */
const unsizedTerminals = new Map<string, UnsizedTerminal>();

/**
 * Output for a pane that hasn't shown yet, like one in a background tab of a
 * restored workspace, keeps only about what Thrush's 1,000 lines of history
 * would. It's trimmed in batches, at a line break, so a flood doesn't copy it
 * on every read.
 */
const MAX_BUFFERED_OUTPUT = 1_000_000;

/**
 * A restored command is typed once the shell's line editor has the terminal,
 * which zsh, bash 5.1 and fish announce by turning on bracketed paste. Typed
 * any earlier, the terminal echoes it above the prompt and the shell draws it
 * again on the prompt line. A shell that never announces it, like macOS's
 * bash 3.2, gets the command typed ahead after a few seconds.
 */
const LINE_EDITOR_READY = "\x1b[?2004h";
const LINE_EDITOR_TIMEOUT_MS = 3_000;

/**
 * A shell whose output gets this many characters ahead of what the renderer
 * has parsed pauses until the renderer is within the low watermark, so a
 * keystroke's echo never waits behind a flood. These are VS Code's values.
 */
const HIGH_WATERMARK = 100_000;
const LOW_WATERMARK = 5_000;

/**
 * A paused pty is read once more, and node-pty drops that read if the shell
 * exits and the pty isn't resumed within 200 ms. So a paused shell is checked
 * on this often, and once it's gone, its pty is read to the end. What it
 * printed after that read waits in the pty (see `holdPty`).
 */
const EXIT_CHECK_MS = 50;

const COALESCE_MS = 5;

/**
 * Output nobody can see waits longer, since each message costs both
 * processes, but no longer than it takes to fill the high watermark.
 */
const HIDDEN_COALESCE_MS = 250;

/**
 * A pane that hasn't shown has no terminal to parse its shell's output, so
 * main tells the renderer the shell printed, at most this often, which is
 * enough for its tab to show it running.
 */
const ACTIVITY_MS = 500;

/** OSC 0 and 2 title a terminal, and end with BEL or ST. */
const TITLE_SEQUENCE = /\x1b\][02];([^\x07\x1b]*)(?:\x07|\x1b\\)/g;

export async function createTerminal(options?: TerminalCreateOptions) {
  const id = randomUUID();
  const { cwd, notice } = await startingFolder(options?.cwd);

  if (options?.waitForSize && !(options.cols && options.rows)) {
    unsizedTerminals.set(id, {
      cwd,
      notice,
      command: options.command,
      input: [],
    });
    return { id, cwd, title: path.basename(resolveShell()) };
  }

  const terminal = spawnTerminal(id, cwd, { ...options, notice });
  return { id, cwd, title: terminal.pty.process };
}

/**
 * A restored pane's folder may be gone, like a deleted worktree. Its shell
 * would exit at once and its pane would close, so it starts at home instead
 * and its pane says why.
 */
async function startingFolder(cwd: string | undefined) {
  const home = path.resolve(process.env.HOME ?? process.cwd());
  if (!cwd) return { cwd: home };

  const problem = await folderProblem(cwd);
  if (!problem) return { cwd };
  return {
    cwd: home,
    notice: `\x1b[2m${cwd} ${problem}, so this shell started in your home folder.\x1b[0m\r\n`,
  };
}

async function folderProblem(cwd: string) {
  try {
    if (!(await fs.stat(cwd)).isDirectory()) return "isn't a folder";
    await fs.access(cwd, fs.constants.X_OK);
    return undefined;
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    return code === "ENOENT" || code === "ENOTDIR"
      ? "no longer exists"
      : "can't be opened";
  }
}

function spawnTerminal(
  id: string,
  cwd: string,
  options?: Pick<TerminalCreateOptions, "command" | "cols" | "rows"> & {
    notice?: string;
  },
) {
  const pty = spawnTerminalProcess(id, cwd, options?.cols, options?.rows);

  let pendingCommand = options?.command;
  const shell = resolveShell();

  // If the command is the same as the shell, we don't need to run it
  // This happens when restoring a terminal that was just a shell
  if (
    pendingCommand &&
    (pendingCommand === shell || pendingCommand === path.basename(shell))
  ) {
    pendingCommand = undefined;
  }

  const terminal: TerminalInstance = {
    id,
    pty,
    isRendererReady: false,
    bufferedOutput: options?.notice ?? "",
    unacknowledged: 0,
    pendingCommand,
    cwd,
  };

  storeTerminal(terminal);
  setupTerminalListeners(terminal);

  if (pendingCommand) {
    setTimeout(() => {
      if (getTerminal(id) === terminal) runPendingCommand(terminal);
    }, LINE_EDITOR_TIMEOUT_MS);
  }

  return terminal;
}

function setupTerminalListeners(terminal: TerminalInstance) {
  const { id, pty } = terminal;

  // A pty reads at most 1 KB at a time, so a burst of output is thousands of
  // reads. The first read goes out right away, like a keystroke's echo, and
  // the rest of a burst goes out every few milliseconds as one message.
  let pending = "";
  let coalescing: NodeJS.Timeout | undefined;
  const flush = () => {
    clearTimeout(coalescing);
    if (!pending) {
      coalescing = undefined;
      return;
    }
    emitOutput(terminal, pending);
    pending = "";
    coalescing = setTimeout(
      flush,
      terminal.isHidden ? HIDDEN_COALESCE_MS : COALESCE_MS,
    );
  };
  terminal.flushOutput = flush;

  // The last output of a burst is reported too, so its tab doesn't go idle
  // early.
  let reporting: NodeJS.Timeout | undefined;
  let printedSinceReport = false;
  const reportActivity = () => {
    if (reporting) {
      printedSinceReport = true;
      return;
    }
    emit("activity", { sessionId: id });
    reporting = setTimeout(() => {
      reporting = undefined;
      if (printedSinceReport && !terminal.isRendererReady) reportActivity();
      printedSinceReport = false;
    }, ACTIVITY_MS);
  };

  // A pane that hasn't shown can't read how its shell titles it either, like
  // with the command it's running, so main reports that too. A title can span
  // two reads.
  let title: string | undefined;
  let unread = "";
  const reportTitle = (data: string) => {
    const output = unread + data;
    const start = output.lastIndexOf("\x1b]");
    if (start === -1) return;

    const rest = output.slice(start);
    unread = rest.length < 256 && !/\x07|\x1b\\/.test(rest) ? rest : "";
    const latest = [...output.matchAll(TITLE_SEQUENCE)].at(-1)?.[1];
    if (latest === undefined || latest === title) return;
    title = latest;
    emit("title", { sessionId: id, title });
  };

  pty.onData((data) => {
    if (!terminal.isRendererReady) {
      bufferOutput(terminal, data);
      reportActivity();
      reportTitle(data);
    } else if (terminal.isHidden) {
      pending += data;
      coalescing ??= setTimeout(flush, HIDDEN_COALESCE_MS);
      if (pending.length >= HIGH_WATERMARK) flush();
    } else if (coalescing) {
      pending += data;
    } else {
      emitOutput(terminal, data);
      coalescing = setTimeout(flush, COALESCE_MS);
    }

    if (terminal.pendingCommand && data.includes(LINE_EDITOR_READY)) {
      runPendingCommand(terminal);
    }
  });

  pty.onExit(({ exitCode, signal }) => {
    clearTimeout(coalescing);
    clearTimeout(reporting);
    clearInterval(terminal.exitCheck);
    if (pending) emit("data", { sessionId: id, data: pending });
    removeTerminal(id);

    emit("exit", {
      sessionId: id,
      exitCode: exitCode ?? null,
      signal: signal ?? null,
    });
  });
}

function emitOutput(terminal: TerminalInstance, data: string) {
  emit("data", { sessionId: terminal.id, data });
  terminal.unacknowledged += data.length;
  if (
    terminal.unacknowledged > HIGH_WATERMARK &&
    !terminal.exitCheck &&
    !terminal.hasExited
  ) {
    pause(terminal);
  }
}

/** The renderer has parsed this many more characters of a shell's output. */
export function acknowledgeTerminalOutput(terminalId: string, chars: number) {
  const terminal = getTerminal(terminalId);
  if (!terminal) return;
  terminal.unacknowledged = Math.max(0, terminal.unacknowledged - chars);
  if (terminal.exitCheck && terminal.unacknowledged < LOW_WATERMARK) {
    resume(terminal);
  }
}

/** Whether any pane shows a shell, which decides how long its output waits. */
export function setTerminalVisible(terminalId: string, visible: boolean) {
  const terminal = getTerminal(terminalId);
  if (!terminal) return;
  terminal.isHidden = !visible;
  if (visible) terminal.flushOutput?.();
}

function pause(terminal: TerminalInstance) {
  terminal.pty.pause();
  terminal.exitCheck = setInterval(() => {
    if (isRunning(terminal.pty.pid)) return;
    terminal.hasExited = true;
    resume(terminal);
  }, EXIT_CHECK_MS);
}

function resume(terminal: TerminalInstance) {
  clearInterval(terminal.exitCheck);
  terminal.exitCheck = undefined;
  terminal.pty.resume();
}

function isRunning(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // Like a shell replaced by `sudo`, which still has the pty.
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

function bufferOutput(terminal: TerminalInstance, data: string) {
  const output = terminal.bufferedOutput + data;
  if (output.length <= MAX_BUFFERED_OUTPUT) {
    terminal.bufferedOutput = output;
    return;
  }
  const lineStart = output.indexOf(
    "\n",
    output.length - MAX_BUFFERED_OUTPUT / 2,
  );
  terminal.bufferedOutput = output.slice(
    lineStart === -1 ? -MAX_BUFFERED_OUTPUT / 2 : lineStart + 1,
  );
}

function runPendingCommand(terminal: TerminalInstance) {
  if (!terminal.pendingCommand) return;
  terminal.pty.write(`${terminal.pendingCommand}\r`);
  terminal.pendingCommand = undefined;
}

/** Input sent before a shell starts, like an agent's command, waits for it. */
export function writeTerminal(terminalId: string, data: string) {
  const unsized = unsizedTerminals.get(terminalId);
  if (unsized) {
    unsized.input.push(data);
    return;
  }

  getTerminal(terminalId)?.pty.write(data);
}

/**
 * A pane sizes its shell when it first fits, which is also when it can show
 * the shell's output, so what the shell printed before then goes out as one
 * message. The pane's view takes each size where the shell did in the output.
 */
export function resizeTerminal(terminalId: string, cols: number, rows: number) {
  cols = Math.max(1, Math.floor(cols));
  rows = Math.max(1, Math.floor(rows));

  const unsized = unsizedTerminals.get(terminalId);
  if (unsized) {
    unsizedTerminals.delete(terminalId);
    const terminal = spawnTerminal(terminalId, unsized.cwd, {
      command: unsized.command,
      cols,
      rows,
    });
    emit("resized", { sessionId: terminalId, cols, rows });
    terminal.isRendererReady = true;
    if (unsized.notice) emitOutput(terminal, unsized.notice);
    if (unsized.input.length > 0) terminal.pty.write(unsized.input.join(""));
    return;
  }

  const terminal = getTerminal(terminalId);
  if (!terminal) {
    // A pane whose shell exited still takes its new size
    emit("resized", { sessionId: terminalId, cols, rows });
    return;
  }
  if (!terminal.isRendererReady) {
    terminal.isRendererReady = true;
    if (terminal.bufferedOutput) {
      // The shell printed this for the size it started at
      const { pty } = terminal;
      emit("resized", {
        sessionId: terminalId,
        cols: pty.cols,
        rows: pty.rows,
      });
      emitOutput(terminal, terminal.bufferedOutput);
      terminal.bufferedOutput = "";
    }
  }
  // What the shell wrote for its old size goes out before the new size. This
  // IPC runs outside libuv's loop, whose next turn reads the PTY before it
  // runs immediates, so the size waits for that read. That covers what the
  // PTY held as the request came in, up to its 1 KB queue, unless the
  // renderer's backlog paused reading. Output a shell lays out for its old
  // size but writes after that, like a prompt it draws as its pane resizes,
  // still draws at the new size, since nothing in it says which size it's for.
  setImmediate(() => {
    const terminal = getTerminal(terminalId);
    terminal?.flushOutput?.();
    emit("resized", { sessionId: terminalId, cols, rows });
    try {
      terminal?.pty.resize(cols, rows);
    } catch {
      // Its PTY closed as its shell exits, before its exit was reported
    }
  });
}

export async function killTerminal(terminalId: string) {
  if (unsizedTerminals.delete(terminalId)) return;

  const terminal = getTerminal(terminalId);
  if (!terminal) return;

  removeTerminal(terminalId);

  // Closing the pty hangs up its shell, like closing a terminal window, and
  // fails its writes, so a paused shell doesn't wait on a pane that's gone.
  try {
    terminal.pty.destroy();
  } catch (error) {
    console.error("Failed to terminate PTY session", error);
  }
}
