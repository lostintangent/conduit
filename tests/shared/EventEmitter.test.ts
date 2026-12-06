import { expect, it, vi } from "vitest";
import { EventEmitter } from "@shared/EventEmitter";

it("calls each listener once, in order, past one that throws", () => {
  const emitter = new EventEmitter<string>();
  const calls: string[] = [];
  const first = (data: string) => calls.push(`first ${data}`);
  emitter.event(first);
  emitter.event(first);
  emitter.event(() => {
    throw new Error("boom");
  });
  emitter.event((data) => calls.push(`last ${data}`));
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});

  emitter.fire("a");

  expect(calls).toEqual(["first a", "last a"]);
  expect(logged).toHaveBeenCalledOnce();
  logged.mockRestore();
});

it("stops calling only the listener whose subscription is disposed", () => {
  const emitter = new EventEmitter<string>();
  const gone = vi.fn();
  const kept = vi.fn();
  const subscription = emitter.event(gone);
  emitter.event(kept);

  subscription.dispose();
  emitter.fire("a");

  expect(gone).not.toHaveBeenCalled();
  expect(kept).toHaveBeenCalledWith("a");
});

it("fires nothing once disposed, to listeners from before or after", () => {
  const emitter = new EventEmitter<string>();
  const before = vi.fn();
  const after = vi.fn();
  emitter.event(before);

  emitter.dispose();
  emitter.event(after);
  emitter.fire("a");

  expect(before).not.toHaveBeenCalled();
  expect(after).not.toHaveBeenCalled();
});
