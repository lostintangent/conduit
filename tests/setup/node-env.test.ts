import { spawnSync } from "node:child_process";
import path from "node:path";
import { expect, it } from "vitest";

// Bun keeps a NODE_ENV it inherits, and a shell or tool that exports
// NODE_ENV=production would otherwise give every test React's production
// build, where Testing Library can't render anything.
it("renders components when the caller exported NODE_ENV=production", () => {
  const run = spawnSync(
    process.execPath,
    ["test", "./tests/setup/node-env.fixture.tsx"],
    {
      cwd: path.resolve(__dirname, "../.."),
      env: { ...process.env, NODE_ENV: "production" },
      encoding: "utf8",
    },
  );

  expect(run.stderr).toContain(" 1 pass");
  expect(run.status).toBe(0);
});
