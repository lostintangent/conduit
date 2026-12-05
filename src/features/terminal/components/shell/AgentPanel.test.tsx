import { act, fireEvent, screen } from "@testing-library/react";
import { Activity, createRef } from "react";
import { describe, expect, it, vi } from "vitest";

const promptStream = vi.hoisted(() => {
  const listeners = new Set<(payload: unknown) => void>();
  (window as any).conduit = {
    terminal: {
      on: (_event: string, listener: (payload: unknown) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      prompt: () => new Promise(() => {}),
    },
  };
  return {
    emit: (chunk: object) =>
      listeners.forEach((listener) =>
        listener({ sessionId: "session-1", chunk }),
      ),
  };
});
vi.mock("../../client/terminalViews", () => ({ serializeSession: () => "" }));

import { queryClient } from "@/query";
import {
  render,
  seedSettings,
} from "../../../../../tests/renderer/queryRender";
import { AgentPanel, type AgentPanelHandle } from "./AgentPanel";

type Mode = "visible" | "hidden";

const panel = createRef<AgentPanelHandle>();
const agentPanel = (mode: Mode = "visible") => (
  <>
    <button>Elsewhere</button>
    <Activity mode={mode}>
      <AgentPanel ref={panel} sessionId="session-1" cwd="/repo" />
    </Activity>
  </>
);
const toggle = () => act(() => panel.current!.toggle());

describe("AgentPanel", () => {
  it("clears and focuses its prompt each time it opens", () => {
    const { getByRole } = render(agentPanel());
    toggle();
    const input = getByRole("textbox") as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: "half typed" } });

    toggle();
    toggle();

    const reopened = getByRole("textbox") as HTMLInputElement;
    expect(reopened.value).toBe("");
    expect(document.activeElement).toBe(reopened);
  });

  it("keeps its draft and leaves focus alone when its tab shows again", () => {
    const { getByRole, rerender } = render(agentPanel());
    toggle();
    const input = getByRole("textbox") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "half typed" } });
    const elsewhere = getByRole("button", { name: "Elsewhere" });
    elsewhere.focus();

    rerender(agentPanel("hidden"));
    rerender(agentPanel());

    expect(input.value).toBe("half typed");
    expect(document.activeElement).toBe(elsewhere);
  });

  it("ends a drag when its tab hides", () => {
    const { container, rerender } = render(agentPanel());
    toggle();
    const panel = container.lastElementChild as HTMLElement;
    const header = panel.firstElementChild as HTMLElement;
    fireEvent.mouseDown(header, { clientY: 500 });

    rerender(agentPanel("hidden"));
    rerender(agentPanel());
    fireEvent.mouseMove(document, { clientY: 200 });

    expect(panel.style.bottom).toBe("8px");
    expect(panel.style.top).toBe("");
  });

  it("keeps receiving the agent's response while its tab is hidden", () => {
    // getSettings reads the app's client
    seedSettings(queryClient, {
      agents: [
        { id: "agent", name: "Agent", command: "agent", isDefault: true },
      ],
    });
    const { rerender } = render(agentPanel(), { queryClient });
    toggle();
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "why?" } });
    fireEvent.submit(input);

    rerender(agentPanel("hidden"));
    act(() => {
      promptStream.emit({ type: "data", data: "Because." });
      promptStream.emit({ type: "end" });
    });
    rerender(agentPanel());

    expect(screen.getByText(/Because\./)).toBeDefined();
    expect(screen.getByRole("textbox")).toHaveProperty("disabled", false);
  });
});
