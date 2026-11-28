import { expect, it } from "vitest";
import { normalizeDotfilesRepo } from "./gh";

it.each([
  "me/dotfiles",
  "github.com/me/dotfiles",
  "https://github.com/me/dotfiles",
  "https://www.github.com/me/dotfiles.git",
  "  me/dotfiles.git  ",
])("turns %j into the repo's GitHub URL", (input) => {
  expect(normalizeDotfilesRepo(input)).toBe(
    "https://github.com/me/dotfiles.git",
  );
});

it.each(["", "   ", "dotfiles"])("has no URL for %j", (input) => {
  expect(normalizeDotfilesRepo(input)).toBeNull();
});
