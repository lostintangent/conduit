import fs from "node:fs";
import path from "node:path";
import type { Locator } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Conduit, git, launch, runCommand, until } from "./app";

/**
 * An editor pane in a tab, next to the terminal that opened it, on a repo that
 * changes under it the way it does when an agent commits. Each test sets the
 * layout and tree mode it needs, so it can run on its own with `-t`.
 */
describe("editor pane", () => {
  let app: Conduit;
  let project: string;

  const write = (file: string, content: string) =>
    fs.writeFileSync(path.join(project, file), content);
  /** Commits every change from outside the app, like an agent would. */
  const commitAll = (message: string) => {
    git(project, "add", "-A");
    git(project, "commit", "-qm", message);
  };

  beforeAll(async () => {
    app = await launch({
      name: "editor-pane",
      files: {
        // The app's own commits need an identity, which CI runners lack.
        ".gitconfig": "[user]\n\tname = E2E\n\temail = e2e@example.com\n",
        // Reading this delays the commands until after the first tab opens,
        // which once left the palette without the pane commands used below.
        ".conduit/keybindings.json": "[]",
        "proj/README.md": "# Readme\n",
        "proj/src/a.ts": "export const a = 1;\n",
        "proj/src/b.ts": "export const b = 1;\n",
      },
    });
    project = path.join(app.home, "proj");
    git(project, "init", "-q");
    commitAll("Root commit");
    write("src/c.ts", "export const c = 1;\n");
    commitAll("Add c");

    const terminal = await app.terminal();
    if ((await terminal.run(`cd ${project}`)) !== 0) {
      throw new Error(`Couldn't cd into ${project}`);
    }
    await app.page.keyboard.press("Meta+Shift+p");
    const palette = app.page.getByTestId("command-palette");
    await palette.getByRole("textbox").fill(">Split Editor Right");
    await palette.getByText("Split Editor Right").waitFor();
    await app.page.keyboard.press("Enter");
    await fileTree().waitFor();
  });

  afterAll(() => app?.close());

  const pane = () => app.page.getByTestId("editor-pane");
  const tree = () => pane().getByTestId("tree-container");
  const fileTree = () => pane().getByRole("tree", { name: "File tree" });
  const changes = () => pane().getByRole("navigation");
  const changed = (name: string) =>
    changes().getByRole("button", { name: new RegExp(`^${name}`) });
  const graph = () => pane().getByRole("list", { name: "Commit list" });
  const commit = (subject: string) =>
    graph().getByRole("button", { name: `Commit: ${subject}` });
  const editor = () =>
    pane()
      .locator(".monaco-editor:not(.monaco-diff-editor *)")
      .filter({ visible: true });
  const diffEditor = () =>
    pane().locator(".monaco-diff-editor").filter({ visible: true });
  const commitReview = () => pane().getByTestId("commit-changes-pane");
  const toolbar = () => pane().getByTestId("git-branch-toolbar");

  /** The buttons in the container that a screen reader can't name. */
  const namelessButtons = async (container: Locator) =>
    (await container.ariaSnapshot())
      .split("\n")
      .filter((line) => /^\s*- button(?! ")/.test(line));

  /** Where keyboard focus is in the pane: its tree, an editor, or elsewhere. */
  const focusIn = () =>
    app.page.evaluate(() => {
      const focused = document.activeElement;
      if (!focused || focused === document.body) return "nothing";
      if (focused.closest('[data-testid="tree-container"]')) return "tree";
      if (focused.closest(".monaco-editor")) return "editor";
      return focused.outerHTML.slice(0, 80);
    });

  async function waitForFocusIn(where: "tree" | "editor", after: string) {
    await until(
      async () => (await focusIn()) === where,
      `focus in the ${where} after ${after} (it's in ${await focusIn()})`,
      5_000,
    );
  }

  async function waitForTextIn(target: Locator, text: string) {
    await until(async () => {
      const lines = await target.locator(".view-line").allTextContents();
      return lines.join("\n").replaceAll("\u00a0", " ").includes(text);
    }, `"${text}" in the editor`);
  }

  /** Picks the file in Quick Open. */
  async function quickOpen(file: string) {
    await app.page.keyboard.press("Meta+p");
    const palette = app.page.getByTestId("command-palette");
    await palette.getByRole("textbox").fill(file);
    await palette
      .locator('[data-index="0"]')
      .filter({ hasText: file })
      .waitFor();
    await app.page.keyboard.press("Enter");
    await palette.waitFor({ state: "hidden" });
  }

  /** Waits for a tab's label, which names its pane's file or folder. */
  async function waitForTabLabel(
    ending: string,
    tab = app.page.getByRole("tab", { selected: true }),
  ) {
    await until(async () => {
      const label = await tab.locator(":scope > span").first().textContent();
      if (!label?.endsWith(ending)) throw new Error(`the tab says "${label}"`);
      return true;
    }, `a tab label ending in "${ending}"`);
  }

  /**
   * Gives the pane the window's width with focus mode, which puts it past the
   * split layout's 600px breakpoint, or puts it back beside the terminal. The
   * tree should be showing, since the split layout's tree resizer is what says
   * the pane has settled into its layout.
   */
  async function setWide(wide: boolean) {
    const exit = app.page.getByRole("button", { name: "Exit focus mode" });
    const focused = await exit.isVisible();
    // Focus mode covers the toolbar's toggle, so it's left through its own button.
    if (focused && !wide) await exit.click();
    if (!focused && wide) {
      await app.page.getByRole("button", { name: "Toggle Focus Mode" }).click();
    }
    const resizer = pane().getByTestId("tree-resizer");
    await until(
      async () =>
        (await pane().boundingBox())!.width >= 600 === wide &&
        (await resizer.isVisible()) === wide,
      `a ${wide ? "wide" : "narrow"} pane`,
    );
  }

  async function setTreeMode(mode: "files" | "changes") {
    // A narrow pane showing a file hides its tree, and the tree's toolbar.
    if (!(await tree().isVisible())) {
      await pane().getByRole("button", { name: "Back to file tree" }).click();
      await tree().waitFor();
    }
    const toggle = pane().getByRole("button", {
      name: "Show only changed files",
    });
    const showsChanges = (await toggle.getAttribute("aria-pressed")) === "true";
    if (showsChanges !== (mode === "changes")) await toggle.click();
    await (mode === "changes" ? graph() : fileTree()).waitFor();
  }

  it("opens a changed file's diff on the first click, keeps it as the tree changes mode, and returns focus to the tree once it's committed", async () => {
    await setWide(true);
    await setTreeMode("changes");
    write("src/a.ts", "export const a = 2;\n");
    // Clicking used to open the editor, and only a second click the diff.
    await changed("a.ts").click();
    await waitForTextIn(diffEditor().locator(".editor.modified"), "a = 2");

    // A wide pane's tree is narrow, so its view options are in a menu.
    await pane().getByRole("button", { name: "More options" }).click();
    await app.page.getByRole("menuitem", { name: "Flat view" }).click();
    await changed("a.ts src").waitFor();
    // The tree's modes are only views of it, so the open diff stays.
    await setTreeMode("files");
    await fileTree()
      .getByRole("treeitem", { name: /^a\.ts/ })
      .waitFor();
    await pane()
      .getByRole("radio", { name: "Diff mode", checked: true })
      .waitFor();
    expect(await diffEditor().count()).toBe(1);

    await setTreeMode("changes");
    await pane().getByRole("button", { name: "More options" }).click();
    await app.page.getByRole("menuitem", { name: "Tree view" }).click();
    await changes().getByRole("button", { name: "src" }).waitFor();
    await diffEditor().locator(".editor.modified").click();
    await waitForFocusIn("editor", "clicking the diff");
    commitAll("Change a");
    await commit("Change a").waitFor();
    // The emptied editor side can't take focus, which used to fall to the page.
    await waitForFocusIn("tree", "the file left");
  });

  it("returns a narrow pane to its tree, with focus, once its file is committed elsewhere", async () => {
    await setWide(false);
    await setTreeMode("changes");
    write("src/b.ts", "export const b = 2;\n");
    await changed("b.ts").click();
    await tree().waitFor({ state: "hidden" });
    await diffEditor().locator(".editor.modified").click();
    await waitForFocusIn("editor", "clicking the diff");
    await waitForTabLabel("/proj/src/b.ts");

    commitAll("Change b");
    // It used to stay on "Select a file to edit", with no way back.
    await tree().waitFor();
    await waitForFocusIn("tree", "the file left");
    await commit("Change b").waitFor();
    // The tab used to keep naming the file the pane no longer shows.
    await waitForTabLabel("/proj");
  });

  it("switches a narrow pane to its tree and back with Cmd+B, and reveals its file with Cmd+Shift+T", async () => {
    await setWide(false);
    await setTreeMode("files");
    await fileTree()
      .getByRole("treeitem", { name: /^README\.md/ })
      .click();
    await waitForTextIn(editor(), "# Readme");
    await tree().waitFor({ state: "hidden" });
    await waitForFocusIn("editor", "opening a file");

    // Both used to do nothing from a narrow pane's editor.
    await app.page.keyboard.press("Meta+b");
    await tree().waitFor();
    await app.page.keyboard.press("Meta+b");
    await tree().waitFor({ state: "hidden" });
    await waitForFocusIn("editor", "hiding the tree");
    await app.page.keyboard.press("Meta+Shift+t");
    await tree().waitFor();
    await fileTree()
      .getByRole("treeitem", { name: /^README\.md/ })
      .locator(":focus")
      .waitFor();
  });

  it("lists a root commit's files, and leaves a commit for the tree in a narrow pane", async () => {
    await setWide(false);
    await setTreeMode("changes");
    await commit("Root commit").click();
    const files = graph().getByRole("list", { name: "Changed files" });
    // A repo's first commit used to list no files.
    await files.getByRole("button", { name: /^README\.md/ }).waitFor();
    expect(await files.getByRole("listitem").count()).toBe(3);

    await files.getByRole("button", { name: /^a\.ts/ }).click();
    await tree().waitFor({ state: "hidden" });
    await waitForTextIn(editor(), "export const a = 1;");
    await pane().getByRole("button", { name: "Back to file tree" }).click();
    await tree().waitFor();

    await commit("Root commit").hover();
    await commit("Root commit")
      .getByRole("button", { name: "View all changes in this commit" })
      .click();
    await tree().waitFor({ state: "hidden" });
    await commitReview().getByText("src/b.ts").waitFor();
    // Its buttons used to have only tooltips, which screen readers don't read.
    expect(await namelessButtons(commitReview())).toEqual([]);
    // Leaving used to stay on the editor side, which can be an empty state.
    await commitReview()
      .getByRole("button", { name: "Exit commit view" })
      .click();
    await tree().waitFor();
    await waitForFocusIn("tree", "leaving the commit");
  });

  it("reviews every change, commits them from the review, and leaves the emptied review", async () => {
    await setWide(false);
    await setTreeMode("changes");
    write("src/a.ts", "export const a = 3;\n");
    write("notes.txt", "new\n");
    await changed("notes.txt").waitFor();
    await changed("a.ts").waitFor();

    // A hook that holds the commit open until the test lets it finish.
    const gate = path.join(project, ".git", "e2e-gate");
    write(
      ".git/hooks/pre-commit",
      `#!/bin/sh\nfor i in $(seq 300); do [ -f "${gate}" ] && exit 0; sleep 0.1; done\n`,
    );
    fs.chmodSync(path.join(project, ".git/hooks/pre-commit"), 0o755);
    try {
      expect(await namelessButtons(toolbar())).toEqual([]);
      await pane()
        .getByRole("button", { name: "Review all changes in detail" })
        .click();
      // Review used to start behind a narrow pane's tree.
      await tree().waitFor({ state: "hidden" });
      const review = pane().getByTestId("changes-review-toolbar");
      await review.getByText("Review Changes (2)").waitFor();
      const unseen = review.getByText(/^• \d+ new$/);
      await unseen.waitFor();
      expect(await namelessButtons(review)).toEqual([]);

      await pane().getByRole("button", { name: "Stage all" }).click();
      await until(
        () => git(project, "diff", "--cached", "--name-only").includes("notes"),
        "both files staged",
      );
      const message = review.getByRole("textbox", { name: "Commit message" });
      const commitButton = review.getByRole("button", { name: "Commit" });
      await message.fill("Commit from review");
      await commitButton.click();
      // While the hook runs, a second click can't start another commit.
      await until(
        async () =>
          (await commitButton.isDisabled()) && (await message.isDisabled()),
        "the commit button and message to disable while committing",
      );
      fs.writeFileSync(gate, "");

      await review.getByText("Review Changes (0)").waitFor();
      // It used to keep counting committed files as new.
      await unseen.waitFor({ state: "detached" });
      expect(git(project, "log", "-1", "--format=%s %an")).toBe(
        "Commit from review E2E\n",
      );
      expect(git(project, "status", "--porcelain")).toBe("");
      // An emptied review used to drop its header, and its only way out.
      await pane().getByRole("button", { name: "Exit review mode" }).click();
      await tree().waitFor();
      await commit("Commit from review").waitFor();
    } finally {
      fs.writeFileSync(gate, "");
    }
  });

  it("expands every file of a commit when the review comes back to it", async () => {
    await setWide(true);
    await setTreeMode("changes");
    const viewAll = async (subject: string, files: number) => {
      await commit(subject).hover();
      await commit(subject)
        .getByRole("button", { name: "View all changes in this commit" })
        .click();
      await commitReview().getByText(subject, { exact: true }).waitFor();
      const headers = commitReview().getByRole("button", { expanded: true });
      await until(
        async () => (await headers.count()) === files,
        `${files} expanded files in "${subject}"`,
        5_000,
      );
      expect(
        await commitReview().getByRole("button", { expanded: false }).count(),
      ).toBe(0);
    };

    await viewAll("Root commit", 3);
    await viewAll("Add c", 1);
    // A commit already loaded used to keep the last commit's open files, so
    // its own showed collapsed.
    await viewAll("Root commit", 3);
    await commitReview()
      .getByRole("button", { name: "Exit commit view" })
      .click();
  });

  it("moves focus to the file when Cmd+B hides a wide pane's tree, and shows the tree, with focus, once the file is committed", async () => {
    await setWide(true);
    await setTreeMode("changes");
    write("src/b.ts", "export const b = 3;\n");
    await changed("b.ts").click();
    await waitForTextIn(diffEditor().locator(".editor.modified"), "b = 3");
    await waitForFocusIn("tree", "clicking a row");

    // Hiding the tree used to drop focus to the page.
    await app.page.keyboard.press("Meta+b");
    await tree().waitFor({ state: "hidden" });
    await waitForFocusIn("editor", "hiding the tree");

    commitAll("Change b again");
    // It used to stay on "Select a file to edit", with the tree hidden.
    await tree().waitFor();
    await commit("Change b again").waitFor();
    await waitForFocusIn("tree", "the file left");
  });

  it("keeps focus in a file when a commit elsewhere turns its diff into the editor", async () => {
    await setWide(false);
    await setTreeMode("files");
    write("README.md", "# Readme\n\nMore.\n");
    await fileTree()
      .getByRole("treeitem", { name: /^README\.md.*M/ })
      .click();
    await waitForTextIn(diffEditor().locator(".editor.modified"), "More.");
    await diffEditor().locator(".editor.modified").click();
    await waitForFocusIn("editor", "clicking the diff");

    commitAll("Change readme");
    await waitForTextIn(editor(), "More.");
    // The diff's editor went with it, and focus used to fall to the page.
    await waitForFocusIn("editor", "the diff closed");
    await editor().locator(":focus").waitFor();
  });

  it("returns focus to a narrow pane's changes when its file is committed while its tab is hidden", async () => {
    await setWide(false);
    await setTreeMode("changes");
    write("src/c.ts", "export const c = 2;\n");
    await changed("c.ts").click();
    await tree().waitFor({ state: "hidden" });
    await diffEditor().locator(".editor.modified").click();
    await waitForFocusIn("editor", "clicking the diff");

    const tabs = app.page.getByRole("tab");
    const selectedTab = (index: number) =>
      tabs.nth(index).and(app.page.getByRole("tab", { selected: true }));
    if ((await tabs.count()) < 2) {
      await runCommand(app.page, "New Tab with Terminal");
    } else {
      await app.page.keyboard.press("Meta+2");
    }
    await selectedTab(1).waitFor();
    commitAll("Change c");
    // The hidden pane names its folder once it has gone back to its tree.
    await waitForTabLabel("/proj", tabs.nth(0));

    await app.page.keyboard.press("Meta+1");
    await selectedTab(0).waitFor();
    await tree().waitFor();
    // The changes have no tree tab stop, so focus used to fall to the page.
    await waitForFocusIn("tree", "returning to the tab");
  });

  it("puts focus in the file that Quick Open picks from the tree, in either layout", async () => {
    /** Picks the file in Quick Open with focus in the tree, on a folder. */
    async function quickOpenFromTree(file: string) {
      // The folder's own row, since the middle of its expanded treeitem is a.ts
      await fileTree().getByTestId("tree-item-src").click();
      await waitForFocusIn("tree", "clicking a folder");
      await quickOpen(file);
    }

    await setWide(true);
    await setTreeMode("files");
    await fileTree()
      .getByRole("treeitem", { name: /^README\.md/ })
      .click();
    await waitForTextIn(editor(), "# Readme");
    // A tree that Cmd+B collapsed hides once there's a file to show instead
    if (!(await tree().isVisible())) {
      await app.page.keyboard.press("Meta+b");
      await tree().waitFor();
    }
    await quickOpenFromTree("a.ts");
    await waitForTextIn(editor(), "export const a");
    // Closing Quick Open used to put focus back in the tree.
    await waitForFocusIn("editor", "picking a file in Quick Open");

    await setWide(false);
    await setTreeMode("files");
    await quickOpenFromTree("README");
    await tree().waitFor({ state: "hidden" });
    await waitForTextIn(editor(), "# Readme");
    await waitForFocusIn("editor", "picking a file in Quick Open");
  });

  it("leaves focus in the tree when Quick Open picks a file in a review", async () => {
    await setWide(true);
    await setTreeMode("changes");
    write("src/a.ts", "export const a = 'reviewed';\n");
    write("src/b.ts", "export const b = 'reviewed';\n");
    const exit = pane().getByRole("button", { name: "Exit review mode" });
    try {
      await changed("a.ts").waitFor();
      await changed("b.ts").waitFor();
      // A split layout's tree is narrow enough to tuck the button into a menu.
      await toolbar().getByRole("button", { name: "More options" }).click();
      await app.page.getByRole("menuitem", { name: "Review changes" }).click();
      await pane()
        .getByTestId("changes-review-toolbar")
        .getByText("Review Changes (2)")
        .waitFor();
      await changed("a.ts").click();
      await waitForFocusIn("tree", "clicking a changed file");

      await quickOpen("b.ts");
      // The review only scrolls to the file, while its first file's editor
      // used to take the keys.
      await waitForFocusIn("tree", "picking a file in Quick Open");
    } finally {
      if (await exit.isVisible()) await exit.click();
      git(project, "checkout", "--", ".");
    }
  });

  it("had no uncaught errors or failed loads", () => {
    expect(app.pageErrors).toEqual([]);
    expect(app.failedRequests).toEqual([]);
  });
});
