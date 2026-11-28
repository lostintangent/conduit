import * as render from "@features/canvas/components/render/elements";
import { createImageElement } from "@features/canvas/model";
import { afterEach, expect, it, vi } from "vitest";
import {
  addElements,
  deleteCanvasState,
  deleteElements,
  redoCanvas,
  undoCanvas,
} from "./canvasStore";

const paneId = "canvas-store-test";

afterEach(() => {
  deleteCanvasState(paneId);
  vi.restoreAllMocks();
});

it("lets go of an image's decoded copy whenever it leaves the canvas", () => {
  const released = vi.spyOn(render, "clearImageCache");
  const image = createImageElement(
    "",
    "image/png",
    { width: 1, height: 1 },
    0,
    0,
  );

  addElements(paneId, [image]);
  undoCanvas(paneId);
  expect(released).toHaveBeenCalledWith(image.id);

  released.mockClear();
  redoCanvas(paneId);
  expect(released).not.toHaveBeenCalled();

  deleteElements(paneId, [image.id]);
  expect(released).toHaveBeenCalledWith(image.id);
});
