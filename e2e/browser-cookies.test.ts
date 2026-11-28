import fs from "node:fs";
import path from "node:path";
import type { WorkspaceState } from "@features/workspaces/model";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type Conduit,
  inWebview,
  launch,
  type LocalServer,
  serve,
  until,
} from "./app";

describe("a page's cookies", () => {
  let server: LocalServer;
  let app: Conduit;

  beforeAll(async () => {
    // Only the first sign-in sets the cookie, so a page that reopens there
    // after the crash can't put a lost one back
    let signedIn = false;
    server = await serve((request, response) => {
      const signingIn = request.url === "/sign-in" && !signedIn;
      if (signingIn) signedIn = true;
      response.writeHead(200, {
        "content-type": "text/html",
        ...(signingIn && {
          "set-cookie": "signed-in=yes; Path=/; Max-Age=86400",
        }),
      });
      response.end("<!doctype html><title>Cookies</title>");
    });
    app = await launch({ name: "browser-cookies" });
  });

  afterAll(async () => {
    await app?.close();
    await server?.close();
  });

  /** Opens a browser pane at this path, and returns what its page's script evaluates to. */
  async function openAndRun<T>(pathname: string, script: string): Promise<T> {
    const terminal = await app.terminal();
    // A relaunch brings back the pane from before it, which a navigate with
    // no pane would go to, so this goes to the page its split opens
    const webviews = app.page.locator("webview");
    const ids = () => webviews.evaluateAll((all) => all.map(({ id }) => id));
    const before = await ids();
    expect(await terminal.run("conduit split right -t browser")).toBe(0);
    let paneId: string | undefined;
    await until(async () => {
      paneId = (await ids()).find((id) => !before.includes(id));
      return paneId !== undefined;
    }, "the split's page");
    expect(
      await terminal.run(
        `conduit browser-navigate -p ${paneId} ${server.origin}${pathname}`,
      ),
    ).toBe(0);
    const webview = app.page.locator(`webview[id="${paneId}"]`);
    const run = (code: string) => inWebview(webview, code);
    await until(
      () => run(`location.pathname === ${JSON.stringify(pathname)}`),
      `the page at ${pathname}`,
    );
    return run(script) as Promise<T>;
  }

  /** Whether the browser's cookie files on disk mention this name. */
  function savedCookie(name: string) {
    const folder = path.join(app.home, "ud", "Partitions", "browser");
    return fs
      .readdirSync(folder)
      .filter((file) => file.startsWith("Cookies"))
      .some((file) => fs.readFileSync(path.join(folder, file)).includes(name));
  }

  /** Whether the workspace has saved a browser pane, so a relaunch brings it back. */
  function savedBrowserPane() {
    const { untitled }: WorkspaceState = JSON.parse(
      fs.readFileSync(path.join(app.home, ".conduit/workspaces.json"), "utf8"),
    );
    return !!untitled?.tabs.some((tab) =>
      tab.panes.some((pane) => pane.type === "browser"),
    );
  }

  it("keeps a site's sign-in when Conduit quits unexpectedly", async () => {
    expect(await openAndRun("/sign-in", "document.cookie")).toBe(
      "signed-in=yes",
    );
    // Chromium saves cookies every 30 seconds on its own, so a crash before
    // then would sign the user out.
    await until(() => savedCookie("signed-in"), "the cookie saved to disk");
    // As it has by the time most crashes come
    await until(savedBrowserPane, "the browser pane saved with its workspace");

    await app.crash();
    app = await launch({ name: "browser-cookies-again", home: app.home });

    expect(await openAndRun("/", "document.cookie")).toBe("signed-in=yes");
  });
});
