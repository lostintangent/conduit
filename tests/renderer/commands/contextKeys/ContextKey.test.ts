import { describe, it, expect } from "vitest";
import { ContextKey } from "@/commands/contextKeys/ContextKey";

describe("ContextKey when clause methods", () => {
  describe("isTrue()", () => {
    it("should only match true", () => {
      const key = new ContextKey("testKey", false);
      const whenClause = key.isTrue();

      expect(whenClause.evaluate({ testKey: true })).toBe(true);
      expect(whenClause.evaluate({ testKey: false })).toBe(false);
      expect(whenClause.evaluate({ testKey: 1 })).toBe(false);
      expect(whenClause.evaluate({ testKey: "true" })).toBe(false);
    });

    it("should format toString correctly", () => {
      const key = new ContextKey("myKey", false);
      const whenClause = key.isTrue();

      expect(whenClause.toString()).toBe("myKey");
    });
  });

  describe("isFalse()", () => {
    it("should only match false", () => {
      const key = new ContextKey("testKey", true);
      const whenClause = key.isFalse();

      expect(whenClause.evaluate({ testKey: false })).toBe(true);
      expect(whenClause.evaluate({ testKey: true })).toBe(false);
      expect(whenClause.evaluate({ testKey: 0 })).toBe(false);
      expect(whenClause.evaluate({ testKey: "" })).toBe(false);
    });

    it("should format toString correctly", () => {
      const key = new ContextKey("myKey", false);
      const whenClause = key.isFalse();

      expect(whenClause.toString()).toBe("!myKey");
    });
  });

  describe("equals()", () => {
    it("should match exact value", () => {
      const key = new ContextKey("testKey", "default");
      const whenClause = key.equals("target");

      expect(whenClause.evaluate({ testKey: "target" })).toBe(true);
      expect(whenClause.evaluate({ testKey: "other" })).toBe(false);
      expect(whenClause.evaluate({})).toBe(false);
    });

    it("should format toString correctly", () => {
      const key = new ContextKey("myKey", "default");
      const whenClause = key.equals("value");

      expect(whenClause.toString()).toBe('myKey == "value"');
    });
  });

  describe("greaterThan()", () => {
    it("should compare numbers", () => {
      const key = new ContextKey("count", 0);
      const whenClause = key.greaterThan(10);

      expect(whenClause.evaluate({ count: 15 })).toBe(true);
      expect(whenClause.evaluate({ count: 10 })).toBe(false);
      expect(whenClause.evaluate({ count: 5 })).toBe(false);
    });

    it("should format toString correctly", () => {
      const key = new ContextKey("count", 0);
      const whenClause = key.greaterThan(10);

      expect(whenClause.toString()).toBe("count > 10");
    });
  });
});
