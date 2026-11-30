import { act, fireEvent, screen } from "@testing-library/react";
import { createQueryClient } from "@/query";
import { render } from "../../../../../tests/renderer/queryRender";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { filesQueries } from "@features/files/client/queries";
import { CommandPalette } from "@features/workbench/components/palette/CommandPalette";
import { quickOpenRecentFilesAtom } from "@features/workbench/components/palette/useQuickOpenRecentFiles";

/** Types like a keyboard does, into whatever has focus and at its caret */
function type(text: string) {
  const input = document.activeElement as HTMLInputElement;
  for (const char of text) {
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    fireEvent.change(input, {
      target: {
        value: input.value.slice(0, start) + char + input.value.slice(end),
      },
    });
    input.setSelectionRange(start + 1, start + 1);
  }
}

function renderPalette(
  initialValue: string,
  { cwd = "", queryClient = createQueryClient() } = {},
) {
  const props = {
    open: true,
    cwd,
    onOpenChange: vi.fn(),
    onSelectFile: vi.fn(),
    commands: [],
  };
  const view = render(
    <CommandPalette {...props} initialValue={initialValue} />,
    { queryClient },
  );
  return {
    queryClient,
    onSelectFile: props.onSelectFile,
    unmount: view.unmount,
    input: screen.getByRole("textbox") as HTMLInputElement,
    reopenWith: (value: string) =>
      view.rerender(<CommandPalette {...props} initialValue={value} />),
  };
}

/** Each quick open scan, for the test to finish with the files it found. */
function stubScans() {
  const scans: Array<(files: string[]) => void> = [];
  window.conduit = {
    files: {
      quickOpenFiles: () =>
        new Promise<string[]>((resolve) => scans.push(resolve)),
    },
  } as unknown as typeof window.conduit;
  return scans;
}

/** Lets a finished scan reach the palette, and the palette filter it. */
async function settle() {
  await act(async () => {
    for (let i = 0; i < 5; i++) {
      await Promise.resolve();
      vi.advanceTimersByTime(50);
    }
  });
}

describe("CommandPalette", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    quickOpenRecentFilesAtom.set([]);
  });
  afterEach(() => vi.useRealTimers());

  it("keeps what's typed right after opening, in order, after the >", () => {
    const { input } = renderPalette(">");

    type("spl");
    act(() => vi.advanceTimersByTime(1000));
    type("it");

    expect(document.activeElement).toBe(input);
    expect(input.value).toBe(">split");
  });

  it("switches to commands when it's opened for them over quick open", () => {
    const { input, reopenWith } = renderPalette("");
    type("abc");

    reopenWith(">");
    type("x");

    expect(input.value).toBe(">x");
  });

  it("shows the last scan when it's opened again, while a fresh one runs", async () => {
    const scans = stubScans();
    const first = renderPalette("", { cwd: "/repo" });
    scans[0](["/repo/a.ts"]);
    await settle();
    first.unmount();

    const { onSelectFile } = renderPalette("", {
      cwd: "/repo",
      queryClient: first.queryClient,
    });
    await settle();
    fireEvent.keyDown(document.activeElement!, { key: "Enter" });

    expect(scans).toHaveLength(2);
    expect(onSelectFile).toHaveBeenCalledWith("/repo/a.ts");
  });

  it("keeps what's typed and highlighted when a fresh scan lands", async () => {
    const scans = stubScans();
    const first = renderPalette("", { cwd: "/repo" });
    scans[0](["/repo/a.ts", "/repo/b.ts"]);
    await settle();
    first.unmount();

    const { input, onSelectFile } = renderPalette("", {
      cwd: "/repo",
      queryClient: first.queryClient,
    });
    type(".ts");
    await settle();
    fireEvent.keyDown(input, { key: "ArrowDown" });

    // A new file sorts first, before both
    scans[1](["/repo/0.ts", "/repo/a.ts", "/repo/b.ts"]);
    await settle();
    expect(input.value).toBe(".ts");
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onSelectFile).toHaveBeenCalledWith("/repo/b.ts");
  });

  it("opens the top match for what's typed when Enter comes before the filter", async () => {
    const scans = stubScans();
    const { input, onSelectFile } = renderPalette("", { cwd: "/repo" });
    scans[0](["/repo/README.md", "/repo/a.ts"]);
    await settle();

    // Filtering waits for a pause in typing, which Enter doesn't give it
    type("a.ts");
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onSelectFile).toHaveBeenCalledWith("/repo/a.ts");
  });
});
