import { showActionMenu } from "@/commands/hooks/useContextMenu";
import { act, fireEvent } from "@testing-library/react";
import { vi } from "vitest";

/**
 * Right-clicks `target`, and picks `title` from the menu it shows, for a test
 * that mocks `showActionMenu`. Picks a frame later, as a person would from
 * the native menu, once a tree has focused the row it right-clicked.
 */
export async function pickFromMenu(target: HTMLElement, title: string) {
  fireEvent.contextMenu(target);
  await act(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  const [actions] = vi.mocked(showActionMenu).mock.lastCall!;
  // Waits for a pick that starts work, like New File expanding its folder
  await act(async () =>
    actions.find((action) => action.title === title)!.run(),
  );
}
