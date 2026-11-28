import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

it("renders a component", () => {
  render(<button type="button">Run</button>);
  expect(screen.getByRole("button", { name: "Run" })).toBeTruthy();
});
