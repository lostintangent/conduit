import * as notifications from "@features/workbench/client/actions/notifications";
import * as paneActions from "@features/workbench/client/actions/pane";
import { tabsAtom } from "@features/workbench/client/atoms";
import type { Tab } from "@features/workbench/model";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mergeAgentSession, terminateAgentSession } from "./sessionActions";

vi.mock("@features/workbench/client/actions/notifications", () => ({
  enqueueNotification: vi.fn(() => "notification"),
  updateNotification: vi.fn(),
}));

vi.mock("@features/workbench/client/actions/pane", () => ({
  completeAgentSession: vi.fn(),
  deleteAgentSession: vi.fn(),
}));

const completeAgentSession = vi.mocked(paneActions.completeAgentSession);
const deleteAgentSession = vi.mocked(paneActions.deleteAgentSession);
const { enqueueNotification, updateNotification } = vi.mocked(notifications);

function setTab(type: "terminal" | "editor", agentBranchName?: string) {
  const tab: Tab = {
    id: "tab-1",
    name: "Agent",
    panes: {
      a:
        type === "terminal"
          ? {
              id: "a",
              type,
              sessionId: "pty-a",
              cwd: "/worktrees/a",
              agentSessionId: "session-a",
              agentBranchName,
            }
          : {
              id: "a",
              type,
              cwd: "/worktrees/a",
              agentSessionId: "session-a",
              agentBranchName,
            },
    },
    layout: { id: "root", type: "pane", paneId: "a" },
    activePaneId: "a",
  };
  tabsAtom.set([tab]);
}

beforeEach(() => {
  vi.clearAllMocks();
  setTab("terminal", "feature-branch");
});

describe("mergeAgentSession", () => {
  it.each(["terminal", "editor"] as const)(
    "shows progress with the branch of the %s pane in the session, then the result",
    async (type) => {
      setTab(type, "feature-branch");
      completeAgentSession.mockResolvedValue({
        status: "merged",
        message: "Merged successfully",
      });

      await mergeAgentSession("tab-1", "session-a");

      expect(enqueueNotification).toHaveBeenCalledWith({
        kind: "info",
        message: "Merging feature-branch...",
        persistent: true,
      });
      expect(completeAgentSession).toHaveBeenCalledWith("session-a");
      expect(updateNotification).toHaveBeenCalledWith("notification", {
        kind: "success",
        message: "Agent session merged successfully.",
        details: "Merged successfully",
        autoCloseMs: 5000,
      });
    },
  );

  it("names the session generically when its pane has no branch", async () => {
    setTab("terminal");
    completeAgentSession.mockResolvedValue({ status: "merged", message: "" });

    await mergeAgentSession("tab-1", "session-a");

    expect(enqueueNotification).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Merging agent session..." }),
    );
  });

  it("keeps a conflict on screen", async () => {
    completeAgentSession.mockResolvedValue({
      status: "conflict",
      message: "Conflicts in file.txt",
    });

    await mergeAgentSession("tab-1", "session-a");

    expect(updateNotification).toHaveBeenCalledWith("notification", {
      kind: "error",
      message: "Merge conflicts detected",
      details: "Conflicts in file.txt",
      autoCloseMs: null,
    });
  });

  it("says when there was nothing to merge", async () => {
    completeAgentSession.mockResolvedValue({
      status: "noop",
      message: "No changes",
    });

    await mergeAgentSession("tab-1", "session-a");

    expect(updateNotification).toHaveBeenCalledWith("notification", {
      kind: "info",
      message: "Agent session had no new commits.",
      details: "No changes",
      autoCloseMs: 5000,
    });
  });

  it.each([
    [new Error("Git error"), "Git error"],
    ["String error", "String error"],
  ])("keeps a failure on screen %#", async (thrown, details) => {
    completeAgentSession.mockRejectedValue(thrown);

    await mergeAgentSession("tab-1", "session-a");

    expect(updateNotification).toHaveBeenCalledWith("notification", {
      kind: "error",
      message: "Failed to merge and close agent session",
      details,
      autoCloseMs: null,
    });
  });
});

describe("terminateAgentSession", () => {
  it("shows progress with the session's branch, then the result", async () => {
    deleteAgentSession.mockResolvedValue({
      status: "removed",
      message: "Worktree removed",
    });

    await terminateAgentSession("tab-1", "session-a");

    expect(enqueueNotification).toHaveBeenCalledWith({
      kind: "info",
      message: "Cleaning up feature-branch...",
      persistent: true,
    });
    expect(deleteAgentSession).toHaveBeenCalledWith("session-a");
    expect(updateNotification).toHaveBeenCalledWith("notification", {
      kind: "success",
      message: "Agent session terminated",
      details: "Worktree removed",
      autoCloseMs: 4000,
    });
  });

  it("names the session generically when its pane has no branch", async () => {
    setTab("editor");
    deleteAgentSession.mockResolvedValue({ status: "removed", message: "" });

    await terminateAgentSession("tab-1", "session-a");

    expect(enqueueNotification).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Cleaning up agent session..." }),
    );
  });

  it.each([
    [new Error("Permission denied"), "Permission denied"],
    ["String error", "String error"],
  ])("keeps a failure on screen %#", async (thrown, details) => {
    deleteAgentSession.mockRejectedValue(thrown);

    await terminateAgentSession("tab-1", "session-a");

    expect(updateNotification).toHaveBeenCalledWith("notification", {
      kind: "error",
      message: "Failed to clean up agent session",
      details,
      autoCloseMs: null,
    });
  });
});
