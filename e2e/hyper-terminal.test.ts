import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type Conduit,
  inWebview,
  launch,
  type LocalServer,
  newHome,
  serve,
  Terminal,
  until,
} from "./app";

let server: LocalServer;

beforeAll(async () => {
  server = await serve((_request, response) => {
    response.writeHead(200, { "content-type": "text/html" });
    response.end(
      "<!doctype html><title>Page</title><body style='background: rgb(255, 0, 255)'>",
    );
  });
});

afterAll(() => server?.close());

describe("a hyper terminal", () => {
  let app: Conduit;

  beforeAll(async () => {
    const home = newHome();
    const project = path.join(home, "proj");
    // An editor on the left, wide enough to show its tree and editor side by
    // side, and a page on the right
    const tab = {
      id: "Split",
      name: "Split",
      activePaneId: "Split-editor",
      panes: [
        {
          id: "Split-editor",
          type: "editor",
          cwd: project,
          file: path.join(project, "notes.txt"),
        },
        { id: "Split-page", type: "browser", url: `${server.origin}/` },
      ],
      layout: {
        id: "Split-layout",
        type: "split",
        direction: "row",
        children: [
          {
            id: "Split-editor-node",
            type: "pane",
            paneId: "Split-editor",
            size: 62,
          },
          {
            id: "Split-page-node",
            type: "pane",
            paneId: "Split-page",
            size: 38,
          },
        ],
      },
    };
    app = await launch({
      name: "hyper-terminal",
      home,
      files: {
        "proj/notes.txt": Array.from(
          { length: 40 },
          (_, line) => `Line ${line + 1} of some notes to select`,
        ).join("\n"),
        ".conduit/workspaces.json": JSON.stringify({
          workspaces: [],
          untitled: { lastModified: 0, activeTabId: "Split", tabs: [tab] },
        }),
      },
    });
  });

  afterAll(() => app?.close());

  const webview = () => app.page.locator("webview#Split-page");
  const minimize = () => app.page.getByRole("button", { name: "Minimize" });
  const hyper = () => app.page.locator(".fixed").filter({ has: minimize() });
  const editor = () =>
    app.page
      .getByTestId("editor-pane")
      .locator(".monaco-editor")
      .filter({ visible: true });

  /** Whether the window shows the page's magenta at `point`, not covered or tinted */
  async function showsPage(point: { x: number; y: number }): Promise<boolean> {
    const png = await app.page.screenshot();
    return app.page.evaluate(
      async ({ base64, x, y }) => {
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const image = await createImageBitmap(new Blob([bytes]));
        const canvas = new OffscreenCanvas(image.width, image.height);
        const context = canvas.getContext("2d")!;
        context.drawImage(image, 0, 0);
        const scale = devicePixelRatio;
        const [r, g, b] = context.getImageData(
          Math.floor(x * scale),
          Math.floor(y * scale),
          1,
          1,
        ).data;
        return r > 200 && g < 60 && b > 200;
      },
      { base64: png.toString("base64"), ...point },
    );
  }

  // The pointer gets ahead of the title bar until the hyper terminal catches
  // up with it, and it mustn't reach what's behind meanwhile
  it("keeps the pointer from the panes behind it as it's dragged, which look and act the same", async () => {
    await until(
      async () => (await inWebview(webview(), "document.title")) === "Page",
      "the page to load",
    );
    await until(
      async () =>
        (await editor().locator(".view-line").allTextContents()).length > 10,
      "the notes in the editor",
    );
    await inWebview(
      webview(),
      `window.pointed = 0;
      for (const type of ["mousemove", "mouseup", "pointermove", "pointerup"]) {
        addEventListener(type, () => pointed++, true);
      }`,
    );
    const page = (await webview().boundingBox())!;
    const notes = (await editor().boundingBox())!;
    // Where the hyper terminal never is, to see the page itself
    const corner = {
      x: page.x + page.width - 20,
      y: page.y + page.height - 20,
    };

    await app.page.getByRole("button", { name: "Open hyper terminal" }).click();
    const bar = (await minimize().boundingBox())!;
    await app.page.mouse.move(bar.x + 100, bar.y + bar.height / 2);
    await app.page.mouse.down();
    // Over the top of the notes, then down over the page, out of reach of the
    // title bar until it catches up
    await app.page.mouse.move(notes.x + notes.width / 2, notes.y + 40);
    const over = {
      x: Math.round(page.x + 40),
      y: Math.round(page.y + page.height - 150),
    };
    await app.page.mouse.move(over.x, over.y);
    // Neither the drag's cover nor a selection shows over the page
    expect(await showsPage(corner)).toBe(true);
    await app.page.mouse.up();

    // The drag kept up, so the bar ended under the pointer
    const moved = (await minimize().boundingBox())!;
    expect(moved.x).toBeCloseTo(over.x - 100, 0);
    expect(await inWebview(webview(), "pointed")).toBe(0);
    expect(await app.page.evaluate(() => getSelection()!.toString())).toBe("");
  });

  // Like a window's title bar, pressing it doesn't take the keyboard away
  it("keeps the keyboard in its terminal while it's dragged", async () => {
    const typing = hyper().locator(".terminal-view textarea");
    const isTyping = () => typing.evaluate((e) => e === document.activeElement);
    await hyper().locator(".terminal-view").click();
    await until(isTyping, "the keyboard in the hyper terminal");

    const bar = (await minimize().boundingBox())!;
    await app.page.mouse.move(bar.x + 100, bar.y + bar.height / 2);
    await app.page.mouse.down();
    await app.page.mouse.move(bar.x + 60, bar.y - 60);
    expect(await isTyping()).toBe(true);
    await app.page.mouse.up();
    expect(await isTyping()).toBe(true);
  });

  // It has the keys, rather than the editor under it
  it("opens a tab with only a terminal from Cmd+T in it", async () => {
    const typing = hyper().locator(".terminal-view textarea");
    await hyper().locator(".terminal-view").click();
    await until(
      () => typing.evaluate((e) => e === document.activeElement),
      "the keyboard in the hyper terminal",
    );

    await app.page.keyboard.press("Meta+t");
    await app.page
      .getByRole("tab")
      .nth(1)
      .and(app.page.getByRole("tab", { selected: true }))
      .waitFor();
    await until(
      () =>
        app.page.evaluate(() => {
          const panel = [
            ...document.querySelectorAll('[role="tabpanel"]'),
          ].find((panel) => panel.checkVisibility())!;
          return (
            panel.querySelectorAll("[data-node-id]").length === 1 &&
            panel.querySelectorAll(".terminal-view").length === 1
          );
        }),
      "a tab with only a terminal",
    );
  });

  // Its session moves to a new pane, which shows what the terminal showed
  it("keeps what its terminal shows as it maximizes into a quick pane", async () => {
    const shown = new Terminal(app.page, hyper().locator(".terminal-view"));
    expect(await shown.run('echo "shown-$((6 * 7))"')).toBe(0);
    await shown.waitForText(/^shown-42$/m);

    await app.page.getByRole("button", { name: "Maximize" }).click();
    const quick = app.page.locator("[data-quick-pane]");
    await quick.waitFor();
    expect(await hyper().count()).toBe(0);

    const maximized = new Terminal(app.page, quick.locator(".terminal-view"));
    expect(await maximized.text()).toMatch(/^shown-42$/m);
    expect(await maximized.run("echo still-typing")).toBe(0);
  });
});
