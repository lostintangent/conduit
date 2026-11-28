import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import syncDotfiles from "./startup";

let home: string;

const { initializeRepo } = vi.hoisted(() => ({
  initializeRepo: vi.fn(
    async (_url?: string): Promise<string | undefined> => "me/dotfiles",
  ),
}));

vi.mock("electron", () => ({ app: { getPath: () => home } }));
vi.mock("./index", () => ({
  initializeRepo,
  stop: (starting: Promise<unknown>) => starting,
}));

beforeEach(async () => {
  home = await mkdtemp(path.join(tmpdir(), "conduit-dotfiles-"));
  await mkdir(path.join(home, ".conduit"));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(home, { recursive: true, force: true });
});

it("starts when settings.json can't take the repo it found", async () => {
  const file = path.join(home, ".conduit", "settings.json");
  await writeFile(file, "{ not json");

  await syncDotfiles()();
  expect(await readFile(file, "utf-8")).toBe("{ not json");
});

it("hands back its disposer without waiting for the sync's network calls", () => {
  initializeRepo.mockReturnValueOnce(new Promise(() => {}));

  expect(syncDotfiles()).toBeTypeOf("function");
});
