import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => {
  const api = {
    terminal: {
      on: vi.fn(),
      ack: vi.fn(),
      input: vi.fn(),
      resize: vi.fn(),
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

/** Thrush's views, which draw with WebGPU, as plain records of their calls */
const views = vi.hoisted(() => {
  type Options = {
    element: HTMLElement;
    fontSize: number;
    onInput: (bytes: Uint8Array) => void;
    onFit: (cols: number, rows: number) => void;
    onWorkingDirectory: (url: string) => void;
    onLink: (url: string, event: MouseEvent) => void;
  };
  class FakeTerminalView {
    written: string[] = [];
    sizes: [number, number][] = [];
    mounts = 0;
    disposed = false;
    fontFamily = "";
    fontSize: number;
    constructor(public options: Options) {
      this.fontSize = options.fontSize;
      views.created.push(this);
    }
    write(bytes: Uint8Array) {
      this.written.push(new TextDecoder().decode(bytes));
    }
    mount() {
      this.mounts++;
    }
    resize(cols: number, rows: number) {
      this.sizes.push([cols, rows]);
    }
    dispose() {
      this.disposed = true;
    }
  }
  return { FakeTerminalView, created: [] as FakeTerminalView[] };
});
vi.mock("thrush", () => ({ TerminalView: views.FakeTerminalView }));

import type { UserSettings } from "@features/settings/model";
import { activeTabIdAtom, tabsAtom } from "@features/workbench/client/atoms";
import type { Tab, TerminalPane } from "@features/workbench/model";
import {
  attach,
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
  return view as unknown as InstanceType<typeof views.FakeTerminalView>;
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
  it("is written to its session's view as it arrives", () => {
    const view = open("session");

    output("session", "héllo");
    expect(view.written).toEqual(["héllo"]);
  });

  it("is acknowledged once parsed, in batches of at least 5,000 characters", () => {
    open("session");

    output("session", "x".repeat(3_000));
    expect(api.terminal.ack).not.toHaveBeenCalled();

    output("session", "x".repeat(3_000));
    expect(api.terminal.ack).toHaveBeenCalledExactlyOnceWith("session", 6_000);
  });

  it("is acknowledged right away once no pane shows its session", () => {
    const view = open("closed");
    output("closed", "x".repeat(3_000));
    disposeSession("closed");

    output("closed", "x".repeat(5_000));

    expect(view.disposed).toBe(true);
    expect(view.written).toHaveLength(1);
    expect(api.terminal.ack).toHaveBeenCalledExactlyOnceWith("closed", 5_000);
  });
});

describe("a session's terminal", () => {
  it("keeps its view, and what it shows, as its session moves to another pane", () => {
    // As a hyper terminal's session moves into a tab's new pane
    const view = open("session");
    const hyperTerminal = document.body.appendChild(
      document.createElement("div"),
    );
    attach("session", hyperTerminal);
    output("session", "built in 2s");

    const tabPane = document.body.appendChild(document.createElement("div"));
    expect(open("session")).toBe(view);
    attach("session", tabPane);

    expect(views.created.filter((created) => !created.disposed)).toEqual([
      view,
    ]);
    expect(view.options.element.parentElement).toBe(tabPane);
    expect(view.mounts).toBe(2);
    expect(view.written).toEqual(["built in 2s"]);
    hyperTerminal.remove();
    tabPane.remove();
  });

  it("sizes its PTY on its first fit, and reports later fits as resizes", () => {
    const entry = getOrCreate("session", settings);
    entry.onResize = vi.fn();
    const { options } = entry.view as unknown as InstanceType<
      typeof views.FakeTerminalView
    >;

    options.onFit(80, 24);
    expect(api.terminal.resize).toHaveBeenCalledWith("session", 80, 24);
    expect(entry.onResize).not.toHaveBeenCalled();

    options.onFit(100, 30);
    expect(api.terminal.resize).toHaveBeenLastCalledWith("session", 100, 30);
    expect(entry.onResize).toHaveBeenCalledExactlyOnceWith(100, 30);
  });

  // Output main sent before it resized the PTY was written for the old size
  it("takes a new size once main resized its PTY, rather than as it fits", () => {
    const view = open("session");

    view.options.onFit(127, 30);
    expect(view.sizes).toEqual([]);

    send("resized", { sessionId: "session", cols: 127, rows: 30 });
    expect(view.sizes).toEqual([[127, 30]]);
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
    const { options } = open("session");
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
      typeof views.FakeTerminalView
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
    const type = (sessionId: string, text: string) =>
      open(sessionId).options.onInput(new TextEncoder().encode(text));

    type("left", "ls\r");
    type("right", "x");

    expect(api.terminal.input.mock.calls).toEqual([
      ["left", "ls\r"],
      ["right", "ls\r"],
      ["right", "x"],
    ]);
  });
});
