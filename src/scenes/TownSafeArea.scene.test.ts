import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";

/**
 * A phone with a home indicator: `readSafeInsets` reports CSS px, and the Town
 * bottom bar (and its contents) ride above it inside the 540×1200 canvas.
 */
const SAFE = { top: 0, right: 0, bottom: 34, left: 0 } as const;

vi.mock("../ui/layout/screenLayout", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../ui/layout/screenLayout")>();
  return {
    ...actual,
    readSafeInsets: () => ({ top: 0, right: 0, bottom: 34, left: 0 }),
  };
});

import { GAME } from "../config";
import type { TownBuildingControl } from "./town/TownBuildings";
import { getDataStore } from "../core/registryKeys";
import {
  townBottomBarTop,
  townPlateBottomLimit,
} from "../ui/layout/screenLayout";
import { isTownReachableReady } from "./loading/GameAssetLoader";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";

const YARD_ID = "town_special_gravewright_yard";

/**
 * The Yard is the lowest plot in `town_layout.json` (plate anchor y 1004 at
 * rest, only 4 px above the bar). With an inset the bar moves up over it, so
 * its plate — and every other one — must be clamped above the bar.
 */
describe("Town name plates above a home-indicator inset (real Phaser)", () => {
  let boot: TownBoot;
  const h = () => boot.h;

  /** Bottom edge of a building's plate tap box (the box, not just the text). */
  const plateBoxBottom = (control: TownBuildingControl): number => {
    const plate = control.bakeArt().plate.container;
    const hit = plate.input!.hitArea as Phaser.Geom.Rectangle;
    return plate.y + hit.y + hit.height;
  };

  beforeAll(async () => {
    seedMathRandom(13);
    boot = await bootToTown({
      // Yard built and unlocked: its plate is the taller, normal one.
      save: (s) => ({
        ...s,
        night: 3,
        gold: 500,
        buildings: { ...s.buildings, yard: 1 },
      }),
    });
    await h().stepUntil(
      () => isTownReachableReady(h().game, getDataStore(boot.town.registry)),
      { maxFrames: 3000 },
    );
  });

  afterAll(async () => {
    await boot?.teardown();
  });

  it("keeps the Yard's plate and tap box above the bottom bar", () => {
    const town = boot.town as unknown as {
      buildingControls: ReadonlyMap<string, TownBuildingControl>;
    };
    const barTop = townBottomBarTop(GAME.height, SAFE);
    const limit = townPlateBottomLimit(GAME.height, SAFE);
    // The bar really did move up over where the plate used to end (1048).
    expect(barTop).toBe(1004);
    expect(limit).toBe(1000);

    const yard = town.buildingControls.get(YARD_ID)!;
    expect(plateBoxBottom(yard)).toBe(limit);
    expect(plateBoxBottom(yard)).toBeLessThanOrEqual(barTop);

    for (const [id, control] of town.buildingControls) {
      expect(plateBoxBottom(control), id).toBeLessThanOrEqual(limit);
    }
  });
});
