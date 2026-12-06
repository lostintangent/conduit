import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";

// ============================================================================
// Mocks
// ============================================================================

// Mock useUncommittedDiffStats
const mockUseUncommittedDiffStats = vi.fn();
vi.mock("@features/git/components/useUncommittedDiffStats", () => ({
  useUncommittedDiffStats: (...args: unknown[]) =>
    mockUseUncommittedDiffStats(...args),
}));

// Mock useCommand
const mockToggleSidebarCmd = {
  id: "view.toggleSidebar",
  title: "Toggle Sidebar",
  keybinding: "Cmd+B",
};
vi.mock("@/commands/hooks/useCommand", () => ({
  useCommand: () => mockToggleSidebarCmd,
  getCommandDisplayTitle: () => "Toggle Sidebar (⌘B)",
}));

// Mock tooltip components
vi.mock("@/ui/tooltip", () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipTrigger: ({
    children,
    asChild,
  }: {
    children: React.ReactNode;
    asChild?: boolean;
  }) => <div data-testid="tooltip-trigger">{children}</div>,
  TooltipContent: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

// Mock DiffStatsDisplay
vi.mock("@features/editor/components/FileDiffStats/DiffStatsDisplay", () => ({
  DiffStatsDisplay: ({
    stats,
  }: {
    stats: { added: number; removed: number };
  }) => (
    <span data-testid="diff-stats">
      +{stats.added} -{stats.removed}
    </span>
  ),
}));

// Mock GitStatusSummary
vi.mock("@features/editor/components/FileTreePanel/GitStatusSummary", () => ({
  GitStatusSummary: ({
    gitStatus,
    changedFilesCount,
    isHovered,
  }: {
    gitStatus: Map<string, unknown>;
    changedFilesCount: number;
    isHovered?: boolean;
  }) => (
    <span data-testid="git-status-summary" data-hovered={isHovered}>
      {changedFilesCount} files
    </span>
  ),
}));

// Mock Separator
vi.mock("@/ui/separator", () => ({
  Separator: () => <span data-testid="separator">|</span>,
}));

// ============================================================================
// Import after mocks
// ============================================================================

import { TerminalGitStats } from "@features/terminal/components/shell/TerminalGitStats";
import { sidebarStateAtom } from "@features/workbench/client/sidebarStore";

// ============================================================================
// Tests
// ============================================================================

describe("TerminalGitStats", () => {
  const mockGitStatus = new Map([
    [
      "src/file1.ts",
      { status: "modified", staged: false, path: "src/file1.ts" },
    ],
    ["src/file2.ts", { status: "added", staged: true, path: "src/file2.ts" }],
    [
      "src/file3.ts",
      { status: "modified", staged: false, path: "src/file3.ts" },
    ],
  ]);

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseUncommittedDiffStats.mockReturnValue({
      stats: { added: 10, removed: 5, files: 3 },
      gitStatus: mockGitStatus,
      isGitRepo: true,
    });
  });

  // ===========================================================================
  // Rendering Conditions
  // ===========================================================================

  describe("rendering conditions", () => {
    it("should render when cwd is a git repo with changes", () => {
      render(<TerminalGitStats cwd="/test/project" />);

      expect(screen.getByText("+10 -5")).toBeDefined();
      expect(screen.getByText("3 files")).toBeDefined();
    });

    it("should not render when cwd is null", () => {
      render(<TerminalGitStats cwd={null} />);

      expect(screen.queryByTestId("diff-stats")).toBeNull();
    });

    it("should not render when stats are null", () => {
      mockUseUncommittedDiffStats.mockReturnValue({
        stats: null,
        gitStatus: null,
        isGitRepo: true,
      });

      render(<TerminalGitStats cwd="/test/project" />);

      expect(screen.queryByTestId("diff-stats")).toBeNull();
    });

    it("should not render when no changes (added=0, removed=0, no gitStatus)", () => {
      mockUseUncommittedDiffStats.mockReturnValue({
        stats: { added: 0, removed: 0, files: 0 },
        gitStatus: new Map(),
        isGitRepo: true,
      });

      render(<TerminalGitStats cwd="/test/project" />);

      expect(screen.queryByTestId("diff-stats")).toBeNull();
    });

    it("should render when gitStatus has files but diff stats are zero", () => {
      mockUseUncommittedDiffStats.mockReturnValue({
        stats: { added: 0, removed: 0, files: 1 },
        gitStatus: new Map([["file.ts", { status: "untracked" }]]),
        isGitRepo: true,
      });

      render(<TerminalGitStats cwd="/test/project" />);

      expect(screen.getByTestId("diff-stats")).toBeDefined();
    });
  });

  // ===========================================================================
  // Click Handler
  // ===========================================================================

  describe("click handler", () => {
    it("should open sidebar with editor view and changes mode when clicked", () => {
      render(<TerminalGitStats cwd="/test/project" />);

      const button = screen.getByRole("button");
      fireEvent.click(button);

      expect(sidebarStateAtom.get()).toEqual({
        isOpen: true,
        view: "editor",
        navigation: { editorTreeMode: "changes" },
      });
    });
  });

  // ===========================================================================
  // GitStatusSummary Integration
  // ===========================================================================

  describe("GitStatusSummary integration", () => {
    it("should not render GitStatusSummary when gitStatus is empty", () => {
      mockUseUncommittedDiffStats.mockReturnValue({
        stats: { added: 10, removed: 5, files: 0 },
        gitStatus: new Map(),
        isGitRepo: true,
      });

      render(<TerminalGitStats cwd="/test/project" />);

      expect(screen.queryByTestId("git-status-summary")).toBeNull();
      expect(screen.queryByTestId("separator")).toBeNull();
    });

    it("should not render GitStatusSummary when gitStatus is null", () => {
      mockUseUncommittedDiffStats.mockReturnValue({
        stats: { added: 10, removed: 5, files: 0 },
        gitStatus: null,
        isGitRepo: true,
      });

      render(<TerminalGitStats cwd="/test/project" />);

      expect(screen.queryByTestId("git-status-summary")).toBeNull();
    });
  });

  // ===========================================================================
  // Hover Behavior
  // ===========================================================================

  describe("hover behavior", () => {
    it("tells GitStatusSummary while the badge is hovered", () => {
      render(<TerminalGitStats cwd="/test/project" />);
      const button = screen.getByRole("button");
      const hovered = () =>
        screen.getByTestId("git-status-summary").getAttribute("data-hovered");

      expect(hovered()).toBe("false");
      fireEvent.mouseEnter(button);
      expect(hovered()).toBe("true");
      fireEvent.mouseLeave(button);
      expect(hovered()).toBe("false");
    });
  });
});
