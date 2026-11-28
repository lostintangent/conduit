import type { AgentSessionInfo } from "@features/agents/model";
import { queryClient } from "@/query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { seedSettings } from "../../../../tests/renderer/queryRender";
import { preCommands, runPreCommand } from "./preCommands";

const session: AgentSessionInfo = {
  id: "test-session-123",
  repoRoot: "/path/to/repo",
  worktreePath: "/path/to/repo/.worktrees/agent-123",
  branchName: "agent-test-123",
  baseRef: "abc123",
  baseBranch: "main",
  createdAt: Date.now(),
};
const findRoot = vi.fn();
const spawnSession = vi.fn();

beforeEach(() => {
  (window as any).conduit = { git: { findRoot }, agents: { spawnSession } };
  seedSettings(queryClient, { homeDirectory: "/home/user" });
});

afterEach(() => {
  delete (window as any).conduit;
  vi.clearAllMocks();
});

it("keeps the ids that paneactions.json refers to", () => {
  expect(preCommands.map((preCommand) => preCommand.id)).toEqual([
    "verify-git-repo",
    "create-agent-session",
  ]);
});

describe("verify-git-repo", () => {
  it("succeeds without changing the terminal inside a repository", async () => {
    findRoot.mockResolvedValue("/path/with spaces/repo");

    const result = await runPreCommand("verify-git-repo", {
      command: "git status",
      cwd: "/path/with spaces/repo",
    });

    expect(result).toEqual({ success: true });
    expect(findRoot).toHaveBeenCalledTimes(1);
    expect(findRoot).toHaveBeenCalledWith("/path/with spaces/repo");
  });

  it("fails with the path outside a repository", async () => {
    findRoot.mockResolvedValue(null);

    const result = await runPreCommand("verify-git-repo", {
      command: "git status",
      cwd: "/tmp",
    });

    expect(result).toEqual({
      success: false,
      error: "Not a git repository: /tmp",
    });
  });

  it("checks the home directory when the action has no cwd", async () => {
    findRoot.mockResolvedValue("/repo");

    await runPreCommand("verify-git-repo", { command: "git status" });

    expect(findRoot).toHaveBeenCalledWith("/home/user");
  });

  it.each([
    [new Error("Permission denied"), "Permission denied"],
    ["String error", "String error"],
    [new Error(), ""],
  ])("reports a failed check %#", async (thrown, message) => {
    findRoot.mockRejectedValue(thrown);

    const result = await runPreCommand("verify-git-repo", {
      command: "git status",
      cwd: "/path/to/repo",
    });

    expect(result).toEqual({
      success: false,
      error: `Failed to check git repository: ${message}`,
    });
  });
});

describe("create-agent-session", () => {
  it("opens the terminal in a new worktree session", async () => {
    spawnSession.mockResolvedValue(session);

    const result = await runPreCommand("create-agent-session", {
      command: "claude-code",
      cwd: "/path/with spaces/repo",
    });

    expect(result).toEqual({
      success: true,
      paneOptions: {
        agentSession: session,
        terminalOptions: { cwd: "/path/to/repo/.worktrees/agent-123" },
      },
    });
    expect(spawnSession).toHaveBeenCalledTimes(1);
    expect(spawnSession).toHaveBeenCalledWith("/path/with spaces/repo");
  });

  it("spawns from the home directory when the action has no cwd", async () => {
    spawnSession.mockResolvedValue(session);

    await runPreCommand("create-agent-session", { command: "claude-code" });

    expect(spawnSession).toHaveBeenCalledWith("/home/user");
  });

  it.each([
    [
      new Error(
        "No Git repository found. Agent sessions require a Git repository to create an isolated worktree.",
      ),
      "No Git repository found. Agent sessions require a Git repository to create an isolated worktree.",
    ],
    [new Error("Git conflict detected"), "Git conflict detected"],
    ["String error", "String error"],
    [new Error(), ""],
  ])("passes a failed spawn through %#", async (thrown, message) => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    spawnSession.mockRejectedValue(thrown);

    const result = await runPreCommand("create-agent-session", {
      command: "claude-code",
      cwd: "/tmp",
    });

    expect(result).toEqual({ success: false, error: message });
    errorSpy.mockRestore();
  });
});

describe("runPreCommand", () => {
  it("fails for an unknown pre-command id", async () => {
    const result = await runPreCommand("non-existent", { command: "test" });

    expect(result).toEqual({
      success: false,
      error: "Pre-command not found: non-existent",
    });
  });

  it("turns a thrown error into a failure result", async () => {
    queryClient.clear();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await runPreCommand("verify-git-repo", { command: "test" });

    expect(result).toEqual({
      success: false,
      error: "Settings were read before they loaded",
    });
    errorSpy.mockRestore();
  });
});
