import { describe, expect, it, vi } from "vitest";
import {
  DefenseGroundAim,
  type DefenseGroundAimHost,
} from "./DefenseGroundAim";

describe("DefenseGroundAim pending cast guard", () => {
  it("keeps the aim when no ground cast is armed", () => {
    const preview = { x: 11, y: 22 };
    const groundReticle = {
      updatePosition: vi.fn(),
      showAt: vi.fn(),
      hide: vi.fn(),
    };
    const host = {
      scene: {
        cameras: {
          main: { getWorldPoint: (x: number, y: number) => ({ x, y }) },
        },
        scale: { width: 540, height: 1200 },
      },
      player: { sprite: { x: 0, y: 0 } },
      safe: { top: 0, right: 0, bottom: 0, left: 0 },
      groundReticle,
      pendingGroundCast: undefined,
      groundAim: preview,
      wu: (n: number) => n,
      beginSpellCast: vi.fn(),
    } as unknown as DefenseGroundAimHost;
    const aim = new DefenseGroundAim(host);

    (
      aim as unknown as { updateFromPointer(p: unknown): void }
    ).updateFromPointer({ x: 50, y: 60 });

    expect(host.groundAim).toBe(preview);
    expect(groundReticle.updatePosition).not.toHaveBeenCalled();
  });
});
