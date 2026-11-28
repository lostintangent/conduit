import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readlink,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import {
  createSymlinks,
  removeSymlinks,
  synchronizeSymlinks,
  syncSymlink,
} from "./symlinks";

let root: string;
let repo: string;
let home: string;

const inRepo = (...parts: string[]) => path.join(repo, ...parts);
const inHome = (...parts: string[]) => path.join(home, ...parts);
const linkOf = (file: string) => readlink(file).catch(() => null);

const write = async (file: string, text = "") => {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text);
};

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "conduit-symlinks-"));
  repo = path.join(root, "repo");
  home = path.join(root, "home");
  await mkdir(repo);
  await mkdir(home);
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

it("links the repo's entries into home, merging into folders home already has", async () => {
  await write(inRepo(".zshrc"));
  await write(inRepo(".config", "nvim", "init.lua"));
  await write(inRepo("README.md"));
  await write(inRepo(".git", "HEAD"));
  await write(inHome(".config", "gh", "hosts.yml"));

  await createSymlinks(repo, home);

  expect(await linkOf(inHome(".zshrc"))).toBe(inRepo(".zshrc"));
  expect((await lstat(inHome(".config"))).isDirectory()).toBe(true);
  expect(await linkOf(inHome(".config", "nvim"))).toBe(
    inRepo(".config", "nvim"),
  );
  expect(await linkOf(inHome("README.md"))).toBeNull();
  expect(await linkOf(inHome(".git"))).toBeNull();
});

it("keeps a file that's already in home", async () => {
  await write(inRepo(".zshrc"), "repo");
  await write(inHome(".zshrc"), "mine");

  await createSymlinks(repo, home);

  expect(await readFile(inHome(".zshrc"), "utf8")).toBe("mine");
});

it("leaves a symlink another tool made where it points", async () => {
  await write(inRepo(".zshrc"));
  const elsewhere = path.join(root, "elsewhere", ".zshrc");
  await symlink(elsewhere, inHome(".zshrc"));

  await createSymlinks(repo, home);

  expect(await linkOf(inHome(".zshrc"))).toBe(elsewhere);
});

it("removes links to files the repo no longer has, and no others", async () => {
  await write(inRepo(".zshrc"));
  await mkdir(inHome(".config"));
  await symlink(inRepo(".gone"), inHome(".gone"));
  await symlink(inRepo(".config", "gone"), inHome(".config", "gone"));
  await symlink(path.join(root, "gone"), inHome(".elsewhere"));

  await synchronizeSymlinks(repo, home);

  expect(await linkOf(inHome(".gone"))).toBeNull();
  expect(await linkOf(inHome(".config", "gone"))).toBeNull();
  expect(await linkOf(inHome(".elsewhere"))).toBe(path.join(root, "gone"));
  expect(await linkOf(inHome(".zshrc"))).toBe(inRepo(".zshrc"));
});

it("removes only its own links when the repo is cleared", async () => {
  await write(inRepo(".zshrc"));
  await write(inRepo(".config", "nvim", "init.lua"));
  await write(inRepo(".gitconfig"));
  await write(inHome(".config", "gh", "hosts.yml"));
  await write(inHome(".gitconfig"), "mine");
  await createSymlinks(repo, home);

  await removeSymlinks(repo, home);

  expect(await linkOf(inHome(".zshrc"))).toBeNull();
  expect(await linkOf(inHome(".config", "nvim"))).toBeNull();
  expect(await readFile(inHome(".config", "gh", "hosts.yml"), "utf8")).toBe("");
  expect(await readFile(inHome(".gitconfig"), "utf8")).toBe("mine");
});

it("links and unlinks a single file as the repo changes", async () => {
  await write(inRepo(".config", "nvim", "init.lua"));
  await write(inRepo(".tmux.conf"));

  await syncSymlink(repo, home, inRepo(".config", "nvim", "init.lua"));
  await syncSymlink(repo, home, inRepo(".tmux.conf"));
  expect(await linkOf(inHome(".config", "nvim", "init.lua"))).toBe(
    inRepo(".config", "nvim", "init.lua"),
  );
  expect(await linkOf(inHome(".tmux.conf"))).toBe(inRepo(".tmux.conf"));

  await syncSymlink(repo, home, inRepo(".tmux.conf"), true);
  expect(await linkOf(inHome(".tmux.conf"))).toBeNull();
});
