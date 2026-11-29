import { describe, expect, it, vi } from "vitest";
import { BAR_AMBER, BAR_RED, drawDarkAgesBar } from "./darkAgesBar";

function fakeGraphics() {
  return {
    clear: vi.fn(),
    fillStyle: vi.fn(),
    fillRect: vi.fn(),
    lineStyle: vi.fn(),
    strokeRect: vi.fn(),
  };
}

describe("drawDarkAgesBar", () => {
  it("fills proportionally with the lit top row and gold caps", () => {
    const g = fakeGraphics();
    drawDarkAgesBar(g as never, 10, 20, 54, 8, 0.5, BAR_AMBER);
    expect(g.clear).toHaveBeenCalledOnce();
    // trough, fill, lit row
    expect(g.fillRect).toHaveBeenCalledWith(12, 22, 25, 4);
    expect(g.fillRect).toHaveBeenCalledWith(12, 22, 25, 2);
    expect(g.fillStyle).toHaveBeenCalledWith(BAR_AMBER.fill, 1);
    expect(g.strokeRect).toHaveBeenCalledTimes(4);
  });

  it("draws only the trough when empty and clamps over-full ratios", () => {
    const empty = fakeGraphics();
    drawDarkAgesBar(empty as never, 0, 0, 54, 8, -1);
    expect(empty.fillRect).toHaveBeenCalledTimes(1);
    const full = fakeGraphics();
    drawDarkAgesBar(full as never, 0, 0, 54, 8, 9, BAR_RED);
    expect(full.fillRect).toHaveBeenCalledWith(2, 2, 50, 4);
  });
});
