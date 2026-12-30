import type Phaser from "phaser";
import type {
  AdventureExitDef,
  AdventureMapDef,
} from "../../core/data/normalizeAdventureMaps";
import type { AdventureBootstrapOk } from "../../systems/adventureBootstrap";
import { uiSmallLabelShadow, uiTextStyle } from "../../ui/layout/uiTextStyle";
import { PALETTE_CSS } from "../../ui/theme/uiPalette";
import type { AdventureEncounterController } from "./adventureEncounterController";
import { adventureMapLayout } from "./adventureLayout";
import type { AdventureWorldRect } from "./adventureWorld";

export type AdventureTransitionCarryover = {
  /** Named entry point in the destination map's `entries`. */
  entryKey?: string | undefined;
  /** Preserved player HP across the map transition. */
  playerHp: number;
  /** Preserved encounter controller (objective progress, kills, loot, timer). */
  encounter: AdventureEncounterController;
  /** Map IDs visited so far in this outing. */
  visitedMaps: string[];
};

export type AdventureSceneInitData = AdventureBootstrapOk & {
  transition?: AdventureTransitionCarryover | undefined;
};

export type ExitWorldRect = {
  x: number;
  y: number;
  w: number;
  h: number;
};

/** Convert a normalised map exit trigger into world pixel coordinates. */
export function exitWorldRect(
  world: AdventureWorldRect,
  exit: AdventureExitDef,
): ExitWorldRect {
  return {
    x: world.x + exit.x * world.w,
    y: world.y + exit.y * world.h,
    w: Math.max(44, exit.w * world.w),
    h: Math.max(44, exit.h * world.h),
  };
}

/** Return the first exit zone containing `pos`, or null. */
export function findTriggeredExit(
  map: AdventureMapDef,
  world: AdventureWorldRect,
  pos: { x: number; y: number },
): AdventureExitDef | null {
  for (const exit of map.exits ?? []) {
    const rect = exitWorldRect(world, exit);
    if (
      Math.abs(pos.x - rect.x) <= rect.w / 2 &&
      Math.abs(pos.y - rect.y) <= rect.h / 2
    ) {
      return exit;
    }
  }
  return null;
}

/** Resolve spawn position for a named entry key, falling back to playerStart. */
export function resolveEntryPosition(
  map: AdventureMapDef,
  world: AdventureWorldRect,
  entryKey?: string,
): { x: number; y: number } {
  const pt = entryKey ? map.entries?.[entryKey] : undefined;
  if (pt) {
    return {
      x: world.x + pt.x * world.w,
      y: world.y + pt.y * world.h,
    };
  }
  return adventureMapLayout(map).playerStart;
}

function exitArrowGlyph(exit: AdventureExitDef): string {
  const dx = exit.x - 0.5;
  const dy = exit.y - 0.5;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "→" : "←";
  return dy >= 0 ? "↓" : "↑";
}

/** Render clear doorway/gate markers with directional arrows and labels for exits. */
export function drawAdventureExits(
  scene: Phaser.Scene,
  map: AdventureMapDef,
  world: AdventureWorldRect,
  labelLookup: (mapId: string) => string | undefined,
): void {
  const exits = map.exits ?? [];
  if (exits.length === 0) return;
  const g = scene.add.graphics().setDepth(20.3);
  for (const exit of exits) {
    const rect = exitWorldRect(world, exit);
    const rx = rect.x - rect.w / 2;
    const ry = rect.y - rect.h / 2;
    // Glowing threshold stone archway / path gate
    g.fillStyle(0x1f3a2e, 0.72).fillRoundedRect(rx, ry, rect.w, rect.h, 12);
    g.lineStyle(3, 0xf2c166, 0.95).strokeRoundedRect(
      rx,
      ry,
      rect.w,
      rect.h,
      12,
    );
    g.lineStyle(1.5, 0xfff0c2, 0.6).strokeRoundedRect(
      rx + 4,
      ry + 4,
      rect.w - 8,
      rect.h - 8,
      8,
    );

    const arrow = exitArrowGlyph(exit);
    const targetName = exit.label ?? labelLookup(exit.toMap) ?? exit.toMap;
    const text = scene.add
      .text(
        rect.x,
        rect.y,
        `${arrow} ${targetName}`,
        uiTextStyle(scene, {
          fontSize: "12px",
          color: PALETTE_CSS.amber200,
          shadow: uiSmallLabelShadow(),
        }),
      )
      .setOrigin(0.5)
      .setDepth(20.4);
    const padX = 8;
    const pillW = text.width + padX * 2;
    const pillH = text.height + 6;
    g.fillStyle(0x0d1612, 0.84).fillRoundedRect(
      rect.x - pillW / 2,
      rect.y - pillH / 2,
      pillW,
      pillH,
      6,
    );
  }
}
