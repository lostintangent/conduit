import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => {
  const api = {
    terminal: {
      on: vi.fn(),
      ack: vi.fn(),
      input: vi.fn(),
      resize: vi.fn(),
      close: vi.fn(),
      setVisible: vi.fn(),
    },
    workbench: { openExternal: vi.fn() },
  };
  Object.assign(window, { conduit: api });
  return api;
});

/** Stands in for the browser reporting a pane's terminal on or off screen. */
const screen = vi.hoisted(() => {
  const observers = new Set<FakeIntersectionObserver>();
  class FakeIntersectionObserver {
    targets = new Set<Element>();
    constructor(public callback: (entries: unknown[]) => void) {
      observers.add(this);
    }
    observe(target: Element) {
      this.targets.add(target);
    }
    unobserve(target: Element) {
      this.targets.delete(target);
    }
    disconnect() {
      observers.delete(this);
    }
  }
  Object.assign(window, { IntersectionObserver: FakeIntersectionObserver });
  return {
    show(target: Element, isIntersecting: boolean) {
      for (const observer of observers) {
        if (observer.targets.has(target)) {
          observer.callback([{ target, isIntersecting }]);
        }
      }
    },
  };
});

/** Thrush's clients and views, which draw with WebGPU, as records of their calls */
const thrush = vi.hoisted(() => {
  type PTY = {
    write(bytes: Uint8Array): void;
    resize(cols: number, rows: number): void;
    close(): void;
  };
  type ClientOptions = {
    pty: (terminal: FakeTerminal) => PTY;
    onWorkingDirectory: (url: string) => void;
  };
  type ViewOptions = {
    element: HTMLElement;
    client: FakeTerminalClient;
    fontSize: number;
    onLink: (url: string, event: MouseEvent) => void;
  };
  /** The terminal a client hands its PTY, as a log of what reached it */
  class FakeTerminal {
    log: string[] = [];
    constructor(
      public columns: number,
      public rows: number,
    ) {}
    write(bytes: Uint8Array) {
      this.log.push(new TextDecoder().decode(bytes));
    }
    resize(cols: number, rows: number) {
      this.log.push(`${cols}x${rows}`);
    }
    close() {
      this.log.push("closed");
    }
  }
  class FakeTerminalClient {
    terminal?: FakeTerminal;
    pty?: PTY;
    constructor(public options: ClientOptions) {}
    /** Stands in for the first fit of the view that shows it */
    fit(cols: number, rows: number) {
      this.terminal = new FakeTerminal(cols, rows);
      this.pty = this.options.pty(this.terminal);
      return this.pty;
    }
    // As Thrush does, it closes the PTY it opened, unless the program ended
    close() {
      if (this.pty && !this.terminal?.log.includes("closed")) this.pty.close();
    }
  }
  class FakeTerminalView {
    mounts = 0;
    disposed = false;
    fontFamily = "";
    fontSize: number;
    constructor(public options: ViewOptions) {
      this.fontSize = options.fontSize;
      thrush.views.push(this);
    }
    get client() {
      return this.options.client;
    }
    mount() {
      this.mounts++;
    }
    dispose() {
      this.disposed = true;
    }
  }
  return {
    FakeTerminalClient,
    FakeTerminalView,
    views: [] as FakeTerminalView[],
  };
});
vi.mock("thrush", () => ({
  TerminalClient: thrush.FakeTerminalClient,
  TerminalView: thrush.FakeTerminalView,
}));

import type { UserSettings } from "@features/settings/model";
import { activeTabIdAtom, tabsAtom } from "@features/workbench/client/atoms";
import type { Tab, TerminalPane } from "@features/workbench/model";
import {
  attach,
  closeSession,
  disposeSession,
  getOrCreate,
  updateTerminalFonts,
} from "./terminalViews";

const settings = {
  terminalFontFamily: "Menlo",
  terminalFontSize: 13,
} as UserSettings;

/** The view a session's terminal draws with */
function open(sessionId: string) {
  const { view } = getOrCreate(sessionId, settings);
  return view as unknown as InstanceType<typeof thrush.FakeTerminalView>;
}

/** A session's view, fitted at 80x24, and the PTY that opened */
function fitted(sessionId: string) {
  const view = open(sessionId);
  const pty = view.client.fit(80, 24);
  return { view, pty, terminal: view.client.terminal! };
}

/** Sends an event the way main does */
function send(event: string, payload: object) {
  const listener = api.terminal.on.mock.calls.find(
    ([subscribed]) => subscribed === event,
  )?.[1];
  listener?.(payload);
}

const output = (sessionId: string, data: string) =>
  send("data", { sessionId, data });

const terminalPane = (id: string): TerminalPane => ({
  id,
  type: "terminal",
  sessionId: id,
  cwd: null,
  title: "zsh",
});

afterEach(() => {
  for (const sessionId of ["session", "closed", "left", "right"]) {
    disposeSession(sessionId);
  }
  tabsAtom.set([]);
  activeTabIdAtom.set(null);
  vi.clearAllMocks();
});

describe("a terminal's output in the renderer", () => {
  it("is written to its session's terminal as it arrives", () => {
    const { terminal } = fitted("session");

    output("session", "héllo");
    expect(terminal.log).toEqual(["héllo"]);
  });

  it("is acknowledged once parsed, in batches of at least 5,000 characters", () => {
    const { terminal } = fitted("session");
    const parsed: string[][] = [];
    api.terminal.ack.mockImplementationOnce(() =>
      parsed.push([...terminal.log]),
    );

    output("session", "x".repeat(3_000));
    expect(api.terminal.ack).not.toHaveBeenCalled();

    output("session", "y".repeat(3_000));
    expect(api.terminal.ack).toHaveBeenCalledExactlyOnceWith("session", 6_000);
    expect(parsed).toEqual([["x".repeat(3_000), "y".repeat(3_000)]]);
  });

  it("is acknowledged right away once no pane shows its session", () => {
    const { view, terminal } = fitted("closed");
    output("closed", "x".repeat(3_000));
    disposeSession("closed");

    output("closed", "x".repeat(5_000));

    expect(view.disposed).toBe(true);
    expect(terminal.log).toEqual(["x".repeat(3_000), "closed"]);
    expect(api.terminal.ack).toHaveBeenCalledExactlyOnceWith("closed", 5_000);
  });
});

describe("a session's terminal", () => {
  it("keeps its view, and what it shows, as its session moves to another pane", () => {
    // As a hyper terminal's session moves into a tab's new pane
    const { view, terminal } = fitted("session");
    const hyperTerminal = document.body.appendChild(
      document.createElement("div"),
    );
    attach("session", hyperTerminal);
    output("session", "built in 2s");

    const tabPane = document.body.appendChild(document.createElement("div"));
    expect(open("session")).toBe(view);
    attach("session", tabPane);

    expect(thrush.views.filter((created) => !created.disposed)).toEqual([view]);
    expect(view.options.element.parentElement).toBe(tabPane);
    expect(view.mounts).toBe(2);
    expect(view.client.terminal).toBe(terminal);
    expect(terminal.log).toEqual(["built in 2s"]);
    expect(api.terminal.close).not.toHaveBeenCalled();
    hyperTerminal.remove();
    tabPane.remove();
  });

  it("sizes its PTY on its first fit, and reports later fits as resizes", () => {
    const entry = getOrCreate("session", settings);
    entry.onResize = vi.fn();
    const { client } = entry.view as unknown as InstanceType<
      typeof thrush.FakeTerminalView
    >;

    const pty = client.fit(80, 24);
    expect(api.terminal.resize).toHaveBeenCalledWith("session", 80, 24);
    expect(entry.onResize).not.toHaveBeenCalled();

    pty.resize(100, 30);
    expect(api.terminal.resize).toHaveBeenLastCalledWith("session", 100, 30);
    expect(entry.onResize).toHaveBeenCalledExactlyOnceWith(100, 30);
  });

  // Output main sent before it resized the PTY was written for the old size
  it("takes a new size once main resized its PTY, rather than as it fits", () => {
    const { pty, terminal } = fitted("session");

    pty.resize(127, 30);
    expect(terminal.log).toEqual([]);

    send("resized", { sessionId: "session", cols: 127, rows: 30 });
    expect(terminal.log).toEqual(["127x30"]);
  });

  // Main reports the size it saved, sends what the shell printed at it, then
  // reports the size it fits
  it("draws a restored shell's output at the size the shell printed it", () => {
    const view = open("session");
    view.client.fit(127, 30);

    send("resized", { sessionId: "session", cols: 100, rows: 30 });
    output("session", "printed at 100");
    send("resized", { sessionId: "session", cols: 127, rows: 30 });

    expect(view.client.terminal!.log).toEqual([
      "100x30",
      "printed at 100",
      "127x30",
    ]);
  });

  it("closes its shell once, as its pane closes", () => {
    const { view, terminal } = fitted("session");

    closeSession("session");

    expect(api.terminal.close).toHaveBeenCalledExactlyOnceWith("session");
    expect(view.disposed).toBe(true);
    expect(terminal.log).toEqual([]);
  });

  it("closes a shell no view opened yet, as its pane closes", () => {
    const view = open("session");

    closeSession("session");
    closeSession("never-shown");

    expect(api.terminal.close.mock.calls).toEqual([
      ["session"],
      ["never-shown"],
    ]);
    expect(view.disposed).toBe(true);
  });

  it("closes its terminal, but not its shell again, once its shell exited", () => {
    const { view, terminal } = fitted("session");

    disposeSession("session");
    view.client.close();

    expect(terminal.log).toEqual(["closed"]);
    expect(view.disposed).toBe(true);
    expect(api.terminal.close).not.toHaveBeenCalled();
  });

  it("is reported to main as it goes off screen, and on again", () => {
    open("session");
    const pane = document.body.appendChild(document.createElement("div"));
    attach("session", pane);
    const element = pane.firstElementChild!;

    screen.show(element, false);
    screen.show(element, true);

    expect(api.terminal.setVisible.mock.calls).toEqual([
      ["session", false],
      ["session", true],
    ]);
    pane.remove();
  });

  it("gives its pane the folder its shell reports, decoded from the shell's URL", () => {
    tabsAtom.set([
      {
        id: "tab",
        name: "Tab",
        activePaneId: "session",
        panes: { session: terminalPane("session") },
        layout: { id: "layout", type: "pane", paneId: "session" },
      } as Tab,
    ]);
    const { options } = open("session").client;
    const cwd = () => (tabsAtom.get()[0].panes.session as TerminalPane).cwd;

    options.onWorkingDirectory("file://host/Users/me/my%20app");
    expect(cwd()).toBe("/Users/me/my app");

    options.onWorkingDirectory("not a url");
    options.onWorkingDirectory("https://example.com/elsewhere");
    expect(cwd()).toBe("/Users/me/my app");
  });

  it("keeps a key it sent to the shell from the app, and lets the rest through", () => {
    const { options } = open("session");
    const pane = document.body.appendChild(document.createElement("div"));
    attach("session", pane);
    // Stands in for the view's input, which prevents what it sends
    const input = options.element.appendChild(
      document.createElement("textarea"),
    );
    input.addEventListener("keydown", (event) => {
      if (event.key === "Escape") event.preventDefault();
    });
    const reached: string[] = [];
    pane.addEventListener("keydown", (event) => reached.push(event.key));

    for (const key of ["Escape", "Meta"]) {
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
      );
    }

    expect(reached).toEqual(["Meta"]);
    pane.remove();
  });
});

describe("a terminal's font size", () => {
  // Thrush throws outside 6 to 96, which settings.json or a half-typed size
  // can ask for
  it("is the nearest one Thrush draws, as it's set and as it changes", () => {
    const { view } = getOrCreate("session", {
      ...settings,
      terminalFontSize: 200,
    });
    expect(view.fontSize).toBe(96);

    updateTerminalFonts("Menlo", 2);
    expect(view.fontSize).toBe(6);
  });
});

describe("a terminal's links", () => {
  const url = "https://example.com";

  it("open with the pane's handler, in a new pane on Cmd-Shift-click", () => {
    const entry = getOrCreate("session", settings);
    entry.onLink = vi.fn();
    const { options } = entry.view as unknown as InstanceType<
      typeof thrush.FakeTerminalView
    >;

    options.onLink(url, new MouseEvent("mouseup", { metaKey: true }));
    options.onLink(
      url,
      new MouseEvent("mouseup", { metaKey: true, shiftKey: true }),
    );

    expect(entry.onLink).toHaveBeenCalledTimes(2);
    expect(entry.onLink).toHaveBeenNthCalledWith(1, url, false);
    expect(entry.onLink).toHaveBeenNthCalledWith(2, url, true);
    expect(api.workbench.openExternal).not.toHaveBeenCalled();
  });

  it("open in the default browser without a handler", () => {
    open("session").options.onLink(
      url,
      new MouseEvent("mouseup", { metaKey: true }),
    );

    expect(api.workbench.openExternal).toHaveBeenCalledExactlyOnceWith(url);
  });
});

describe("a synchronized tab", () => {
  it("sends what's typed in its active pane to every pane's shell", () => {
    tabsAtom.set([
      {
        id: "tab",
        name: "Tab",
        synchronized: true,
        activePaneId: "left",
        panes: { left: terminalPane("left"), right: terminalPane("right") },
        layout: { id: "layout", type: "pane", paneId: "left" },
      } as Tab,
    ]);
    activeTabIdAtom.set("tab");
    const ptys = { left: fitted("left").pty, right: fitted("right").pty };
    const type = (sessionId: "left" | "right", text: string) =>
      ptys[sessionId].write(new TextEncoder().encode(text));

    type("left", "ls\r");
    type("right", "x");

    expect(api.terminal.input.mock.calls).toEqual([
      ["left", "ls\r"],
      ["right", "ls\r"],
      ["right", "x"],
    ]);
  });
});
