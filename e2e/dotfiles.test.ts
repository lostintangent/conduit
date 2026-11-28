import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Conduit, git, launch, newHome, until } from "./app";

describe("dotfiles", () => {
  let app: Conduit;
  let root: string;
  let home: string;
  let remote: string;
  let clone: string;
  // Where a link in the home folder leads, which is the clone's file once
  // it's linked.
  const linkIn = (name: string) => {
    try {
      return fs.realpathSync(path.join(home, name));
    } catch {
      return null;
    }
  };
  const onRemote = (file: string) =>
    git(root, "--git-dir", remote, "show", `main:${file}`);

  beforeAll(async () => {
    root = newHome();
    // The setting takes a GitHub repo, which a path that ends in owner/repo
    // reads as, so the clone's origin can be a repo on disk.
    remote = path.join(root, "me", "dotfiles.git");
    const elsewhere = path.join(root, "elsewhere");
    git(root, "init", "-q", "--bare", "-b", "main", remote);
    git(root, "init", "-q", "-b", "main", elsewhere);
    fs.writeFileSync(path.join(elsewhere, ".inputrc"), "set bell-style none\n");
    git(elsewhere, "add", ".");
    git(elsewhere, "commit", "-qm", "Initial commit");
    git(elsewhere, "push", "-q", remote, "main");

    home = newHome();
    clone = path.join(home, ".conduit", "dotfiles");
    git(root, "clone", "-q", remote, clone);
    // An edit whose push the last quit cut short, while another Mac pushed.
    fs.appendFileSync(path.join(clone, ".inputrc"), "set editing-mode vi\n");
    fs.writeFileSync(path.join(elsewhere, ".editrc"), "bind -v\n");
    git(elsewhere, "add", ".");
    git(elsewhere, "commit", "-qm", "Add .editrc");
    git(elsewhere, "push", "-q", remote, "main");

    app = await launch({
      name: "dotfiles",
      home,
      settings: { dotfilesRepo: remote },
      files: {
        ".gitconfig": "[user]\n\tname = E2E\n\temail = e2e@example.com\n",
      },
    });
  });

  afterAll(async () => {
    await app?.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("pushes an edit left in the clone on top of the remote's", async () => {
    await until(
      () => onRemote(".inputrc").includes("editing-mode vi"),
      "the edit to reach the remote",
    );
    expect(onRemote(".editrc")).toBe("bind -v\n");
  });

  it("links the repo's files into the home folder", async () => {
    // It links them one at a time, after the push.
    await until(
      () => linkIn(".editrc") && linkIn(".inputrc"),
      "the repo's files to be linked",
    );
    expect(linkIn(".editrc")).toBe(path.join(clone, ".editrc"));
    expect(linkIn(".inputrc")).toBe(path.join(clone, ".inputrc"));
  });

  it("had no uncaught errors or failed loads", () => {
    expect(app.pageErrors).toEqual([]);
    expect(app.failedRequests).toEqual([]);
  });
});
