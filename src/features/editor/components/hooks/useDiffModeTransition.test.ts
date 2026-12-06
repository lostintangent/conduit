import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import { useDiffModeTransition } from "./useDiffModeTransition";

describe("useDiffModeTransition", () => {
  it("should start in diff mode by default", () => {
    const { result } = renderHook(() => useDiffModeTransition());

    expect(result.current.isDiffMode).toBe(true);
  });
});
