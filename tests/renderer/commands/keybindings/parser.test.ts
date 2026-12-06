import { describe, it, expect } from "vitest";
import {
  parseKeybinding,
  parseChord,
  matchesEvent,
  normalizeKey,
} from "@/commands/keybindings/parser";

describe("parseChord()", () => {
  it("should parse single key", () => {
    const chord = parseChord("t");
    expect(chord).toEqual({
      ctrl: false,
      shift: false,
      alt: false,
      meta: false,
      key: "t",
    });
  });

  it("should parse Cmd modifier", () => {
    const chord = parseChord("Cmd+T");
    expect(chord).toEqual({
      ctrl: false,
      shift: false,
      alt: false,
      meta: true,
      key: "t",
    });
  });

  it("should parse Meta modifier", () => {
    const chord = parseChord("Meta+T");
    expect(chord).toEqual({
      ctrl: false,
      shift: false,
      alt: false,
      meta: true,
      key: "t",
    });
  });

  it("should parse Win modifier", () => {
    const chord = parseChord("Win+T");
    expect(chord).toEqual({
      ctrl: false,
      shift: false,
      alt: false,
      meta: true,
      key: "t",
    });
  });

  it("should parse multiple modifiers", () => {
    const chord = parseChord("Ctrl+Shift+Alt+T");
    expect(chord).toEqual({
      ctrl: true,
      shift: true,
      alt: true,
      meta: false,
      key: "t",
    });
  });

  it("should be case insensitive", () => {
    const chord = parseChord("ctrl+SHIFT+t");
    expect(chord).toEqual({
      ctrl: true,
      shift: true,
      alt: false,
      meta: false,
      key: "t",
    });
  });

  it("should parse required keys (Cmd+Shift+B+Left)", () => {
    const chord = parseChord("Cmd+Shift+B+Left");
    expect(chord).toEqual({
      ctrl: false,
      shift: true,
      alt: false,
      meta: true,
      key: "left",
      requiredKeys: ["b"],
    });
  });

  it("should parse multiple required keys", () => {
    const chord = parseChord("Cmd+A+B+C");
    expect(chord).toEqual({
      ctrl: false,
      shift: false,
      alt: false,
      meta: true,
      key: "c",
      requiredKeys: ["a", "b"],
    });
  });
});

describe("parseKeybinding()", () => {
  it("should parse multiple chords", () => {
    const chords = parseKeybinding("Cmd+K Cmd+W");
    expect(chords).toHaveLength(2);
    expect(chords[0]).toEqual({
      ctrl: false,
      shift: false,
      alt: false,
      meta: true,
      key: "k",
    });
    expect(chords[1]).toEqual({
      ctrl: false,
      shift: false,
      alt: false,
      meta: true,
      key: "w",
    });
  });

  it("should handle extra whitespace", () => {
    const chords = parseKeybinding("  Cmd+K   Cmd+W  ");
    expect(chords).toHaveLength(2);
  });
});

describe("matchesEvent()", () => {
  it("should match simple key", () => {
    const chord = {
      ctrl: false,
      shift: false,
      alt: false,
      meta: false,
      key: "t",
    };
    const event = new KeyboardEvent("keydown", {
      key: "t",
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      metaKey: false,
    });
    expect(matchesEvent(chord, event)).toBe(true);
  });

  it("should not match when modifiers differ", () => {
    const chord = {
      ctrl: true,
      shift: false,
      alt: false,
      meta: false,
      key: "t",
    };
    const event = new KeyboardEvent("keydown", {
      key: "t",
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      metaKey: false,
    });
    expect(matchesEvent(chord, event)).toBe(false);
  });

  it("should not match when key differs", () => {
    const chord = {
      ctrl: true,
      shift: false,
      alt: false,
      meta: false,
      key: "t",
    };
    const event = new KeyboardEvent("keydown", {
      key: "a",
      ctrlKey: true,
      shiftKey: false,
      altKey: false,
      metaKey: false,
    });
    expect(matchesEvent(chord, event)).toBe(false);
  });

  it("should match with all modifiers", () => {
    const chord = { ctrl: true, shift: true, alt: true, meta: true, key: "t" };
    const event = new KeyboardEvent("keydown", {
      key: "t",
      ctrlKey: true,
      shiftKey: true,
      altKey: true,
      metaKey: true,
    });
    expect(matchesEvent(chord, event)).toBe(true);
  });
});

describe("normalizeKey()", () => {
  it("should normalize escape", () => {
    expect(normalizeKey("escape")).toBe("Escape");
    expect(normalizeKey("esc")).toBe("Escape");
  });

  it("should normalize enter", () => {
    expect(normalizeKey("enter")).toBe("Enter");
    expect(normalizeKey("return")).toBe("Enter");
  });

  it("should normalize delete", () => {
    expect(normalizeKey("delete")).toBe("Delete");
    expect(normalizeKey("del")).toBe("Delete");
  });

  it("should normalize space", () => {
    // The recorder saves "Ctrl+Space", and the key event carries " "
    expect(normalizeKey("space")).toBe(" ");
  });

  it("should normalize arrow keys", () => {
    expect(normalizeKey("arrowup")).toBe("ArrowUp");
    expect(normalizeKey("up")).toBe("ArrowUp");
    expect(normalizeKey("arrowdown")).toBe("ArrowDown");
    expect(normalizeKey("down")).toBe("ArrowDown");
    expect(normalizeKey("arrowleft")).toBe("ArrowLeft");
    expect(normalizeKey("left")).toBe("ArrowLeft");
    expect(normalizeKey("arrowright")).toBe("ArrowRight");
    expect(normalizeKey("right")).toBe("ArrowRight");
  });

  it("should lowercase unknown keys", () => {
    expect(normalizeKey("A")).toBe("a");
    expect(normalizeKey("T")).toBe("t");
  });
});
