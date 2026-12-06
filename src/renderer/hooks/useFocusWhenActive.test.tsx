import { render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  focusActivePane,
  useFocusWhenActive,
} from "@/hooks/useFocusWhenActive";

const mounted: HTMLElement[] = [];

function quickPane() {
  const dialog = document.createElement("div");
  dialog.setAttribute("role", "dialog");
  dialog.dataset.quickPane = "";
  dialog.tabIndex = -1;
  const input = document.createElement("input");
  dialog.append(input);
  document.body.append(dialog);
  mounted.push(dialog);
  return { dialog, input };
}

describe("useFocusWhenActive", () => {
  afterEach(() => {
    mounted.splice(0).forEach((element) => element.remove());
  });

  it("takes focus from a quick pane that another one opened in front of", async () => {
    const behind = quickPane();
    behind.input.focus();
    const front = quickPane();
    const paneRef = { current: front.dialog };

    const ActivePane = (): null => {
      useFocusWhenActive(true, paneRef, () => front.input.focus());
      return null;
    };
    render(<ActivePane />);

    await waitFor(() => expect(document.activeElement).toBe(front.input));
  });

  // Like a terminal the user types in again as a pane it split off shows
  it("leaves focus that moved elsewhere before its first frame", async () => {
    const elsewhere = document.createElement("input");
    const pane = document.createElement("div");
    const input = document.createElement("input");
    pane.append(input);
    document.body.append(elsewhere, pane);
    mounted.push(elsewhere, pane);
    const paneRef = { current: pane };

    const ActivePane = (): null => {
      useFocusWhenActive(true, paneRef, () => input.focus());
      return null;
    };
    render(<ActivePane />);
    elsewhere.focus();
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );

    expect(document.activeElement).toBe(elsewhere);
  });

  // Its focus trap gives the dialog focus when what had it goes away, e.g.
  // when a file picked in Quick Open replaces it
  it("takes focus back from the dialog around its quick pane", async () => {
    const { dialog, input } = quickPane();
    const pane = document.createElement("div");
    pane.append(input);
    dialog.append(pane);
    const paneRef = { current: pane };

    const ActivePane = (): null => {
      useFocusWhenActive(true, paneRef, () => input.focus());
      return null;
    };
    render(<ActivePane />);
    await waitFor(() => expect(document.activeElement).toBe(input));

    dialog.focus();
    focusActivePane();

    await waitFor(() => expect(document.activeElement).toBe(input));
  });

  // Like a hyper terminal that opens as the quick pane it moved out of
  // closes, which makes the tab's pane behind it active again
  it("gives focus to the newest of panes that become active together", async () => {
    const [tab, hyper] = [0, 1].map(() => {
      const pane = document.createElement("div");
      const input = document.createElement("input");
      pane.append(input);
      document.body.append(pane);
      mounted.push(pane);
      return { ref: { current: pane }, input };
    });

    const ActivePane = ({ pane }: { pane: typeof tab }): null => {
      useFocusWhenActive(true, pane.ref, () => pane.input.focus());
      return null;
    };
    render(
      <>
        <ActivePane pane={tab} />
        <ActivePane pane={hyper} />
      </>,
    );

    await waitFor(() => expect(document.activeElement).toBe(hyper.input));
  });
});
