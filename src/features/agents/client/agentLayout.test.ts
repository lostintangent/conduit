import { describe, it, expect } from "vitest";
import { generateAgentLayout } from "./agentLayout";

describe("agentLayout", () => {
  describe("generateAgentLayout", () => {
    it("generates side-by-side layout for 2 agents", () => {
      const layout = generateAgentLayout(2);
      expect(layout).toEqual([{ direction: "row" }]);
    });

    it("generates asymmetric layout for 3 agents", () => {
      const layout = generateAgentLayout(3);
      expect(layout).toEqual([{ direction: "row" }, { direction: "column" }]);
    });

    it("generates 2x2 grid for 4 agents", () => {
      const layout = generateAgentLayout(4);
      expect(layout).toEqual([
        { direction: "row" },
        { direction: "column" },
        { direction: "column" },
      ]);
    });

    it("generates asymmetric layout for 5 agents", () => {
      const layout = generateAgentLayout(5);
      expect(layout).toHaveLength(4);
      expect(layout[0]).toEqual({ direction: "row" });
    });

    it("generates correct number of splits", () => {
      for (let i = 1; i <= 20; i++) {
        const layout = generateAgentLayout(i);
        // Number of splits should be one less than number of panes
        expect(layout).toHaveLength(i - 1);
      }
    });
  });
});
