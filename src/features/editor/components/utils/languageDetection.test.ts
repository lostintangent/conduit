/**
 * Tests for language detection utility.
 *
 * Ensures proper language mapping for:
 * - Common file extensions (.ts, .js, .json, etc.)
 * - Special filenames (.gitignore, Dockerfile, Makefile, etc.)
 * - Edge cases (no extension, unknown extensions, etc.)
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { detectLanguage } from "@features/editor/components/utils/languageDetection";
import { MONARCH_LANGUAGES } from "@features/editor/components/utils/monarchLanguages";

const repoPath = (relativePath: string) =>
  path.resolve(__dirname, "../../../../..", relativePath);

describe("languageDetection", () => {
  it.each([
    ["/path/to/file.ts", "typescript"],
    ["file.ts", "typescript"],
    ["/path/to/script.py", "python"],
    // Monaco registers neither "bash" nor "jsonc"
    ["/path/to/script.bash", "shell"],
    ["/path/to/tsconfig.jsonc", "json"],
    // The last extension wins
    ["/path/to/config.test.ts", "typescript"],
    ["/path/to/myfile.env", "ini"],
    // Exact filenames, including dotfiles and names with a dot in them
    ["/path/to/Dockerfile", "dockerfile"],
    ["Makefile", "makefile"],
    ["/path/to/.gitignore", "shell"],
    ["/path/to/Dockerfile.dev", "dockerfile"],
    ["/path/to/.env.local", "ini"],
    // Filenames and extensions are case-insensitive
    ["/path/to/DOCKERFILE", "dockerfile"],
    ["/path/to/.GITIGNORE", "shell"],
    ["/path/to/file.TS", "typescript"],
    // Unknown and missing extensions fall back to plaintext
    ["/path/to/file.xyz", "plaintext"],
    ["/path/to/README", "plaintext"],
  ])("detects %s as %s", (filePath, language) => {
    expect(detectLanguage(filePath)).toBe(language);
  });

  // ===========================================================================
  // Monaco Compatibility
  // ===========================================================================

  describe("Monaco compatibility", () => {
    // Monaco renders an unregistered language ID as plain text, so every ID
    // the maps return must ship with Monaco or be registered by configureMonaco
    it("only returns language IDs Monaco can highlight", () => {
      const dirPath = repoPath("node_modules/monaco-editor/esm/vs/languages");
      const builtInIds = readdirSync(dirPath, {
        recursive: true,
        encoding: "utf8",
      })
        .filter((file) => file.endsWith("register.js"))
        .flatMap((file) =>
          Array.from(
            readFileSync(path.join(dirPath, file), "utf8").matchAll(
              /^\s*id: "([^"]+)"/gm,
            ),
            ([, id]) => id,
          ),
        );
      const knownIds = new Set([
        "plaintext",
        ...builtInIds,
        ...MONARCH_LANGUAGES.map(({ id }) => id),
      ]);

      const source = readFileSync(
        repoPath("src/features/editor/components/utils/languageDetection.ts"),
        "utf8",
      );
      const detectedIds = Array.from(
        source.matchAll(/:\s*"([^"]+)",?$/gm),
        ([, id]) => id,
      );

      expect(builtInIds).toContain("typescript");
      expect(detectedIds).toContain("typescript");
      expect(detectedIds.filter((id) => !knownIds.has(id))).toEqual([]);
    });
  });
});
