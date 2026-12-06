import { describe, expect, it } from "vitest";
import { until } from "./app";

describe("until", () => {
  it("times out a check that never finishes", async () => {
    await expect(
      until(() => new Promise<boolean>(() => {}), "a page that's stuck", 200),
    ).rejects.toThrow(
      /^Timed out after 200ms waiting for a page that's stuck \(last: a check still running after \d+ms\)$/,
    );
  });

  it("says what a check last returned when the next one never finishes", async () => {
    let checks = 0;
    await expect(
      until(
        () => (checks++ === 0 ? false : new Promise<boolean>(() => {})),
        "focus",
        500,
      ),
    ).rejects.toThrow(
      /\(last: false, and a check still running after \d+ms\)$/,
    );
  });
});
