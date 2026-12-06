import { describe, it, expect } from "vitest";
import { When } from "@/commands/whenClauses/When";

describe("When.and()", () => {
  it("should return true when all expressions are true", () => {
    const expr1 = { evaluate: () => true, toString: () => "expr1" };
    const expr2 = { evaluate: () => true, toString: () => "expr2" };
    const andClause = When.and(expr1, expr2);

    expect(andClause.evaluate({})).toBe(true);
  });

  it("should return false when one expression is false", () => {
    const expr1 = { evaluate: () => true, toString: () => "expr1" };
    const expr2 = { evaluate: () => false, toString: () => "expr2" };
    const andClause = When.and(expr1, expr2);

    expect(andClause.evaluate({})).toBe(false);
  });

  it("should format toString correctly", () => {
    const expr1 = { evaluate: () => true, toString: () => "a" };
    const expr2 = { evaluate: () => true, toString: () => "b" };
    const andClause = When.and(expr1, expr2);

    expect(andClause.toString()).toBe("(a && b)");
  });

  it("should format toString for single expression without parentheses", () => {
    const expr = { evaluate: () => true, toString: () => "expr" };
    const andClause = When.and(expr);

    expect(andClause.toString()).toBe("expr");
  });

  it("should format toString for empty as true", () => {
    const andClause = When.and();
    expect(andClause.toString()).toBe("true");
  });
});

describe("When.or()", () => {
  it("should return true when one expression is true", () => {
    const expr1 = { evaluate: () => false, toString: () => "expr1" };
    const expr2 = { evaluate: () => true, toString: () => "expr2" };
    const orClause = When.or(expr1, expr2);

    expect(orClause.evaluate({})).toBe(true);
  });

  it("should return false when all expressions are false", () => {
    const expr1 = { evaluate: () => false, toString: () => "expr1" };
    const expr2 = { evaluate: () => false, toString: () => "expr2" };
    const orClause = When.or(expr1, expr2);

    expect(orClause.evaluate({})).toBe(false);
  });

  it("should format toString correctly", () => {
    const expr1 = { evaluate: () => true, toString: () => "a" };
    const expr2 = { evaluate: () => true, toString: () => "b" };
    const orClause = When.or(expr1, expr2);

    expect(orClause.toString()).toBe("(a || b)");
  });

  it("should format toString for single expression without parentheses", () => {
    const expr = { evaluate: () => true, toString: () => "expr" };
    const orClause = When.or(expr);

    expect(orClause.toString()).toBe("expr");
  });

  it("should format toString for empty as false", () => {
    const orClause = When.or();
    expect(orClause.toString()).toBe("false");
  });
});

describe("nested expressions", () => {
  it("should handle and within or", () => {
    const a = { evaluate: () => true, toString: () => "a" };
    const b = { evaluate: () => false, toString: () => "b" };
    const c = { evaluate: () => true, toString: () => "c" };

    const andClause = When.and(a, b);
    const orClause = When.or(andClause, c);

    // (true && false) || true = false || true = true
    expect(orClause.evaluate({})).toBe(true);
    expect(orClause.toString()).toBe("((a && b) || c)");
  });

  it("should handle or within and", () => {
    const a = { evaluate: () => true, toString: () => "a" };
    const b = { evaluate: () => false, toString: () => "b" };
    const c = { evaluate: () => true, toString: () => "c" };

    const orClause = When.or(a, b);
    const andClause = When.and(orClause, c);

    // (true || false) && true = true && true = true
    expect(andClause.evaluate({})).toBe(true);
    expect(andClause.toString()).toBe("((a || b) && c)");
  });
});
