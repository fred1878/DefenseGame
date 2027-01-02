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

/** State carried across a walk-through transition between linked maps. */
export type AdventureTransitionCarryover = {
  entryKey?: string | undefined;
  playerHp: number;
  /** Hero maximum HP, carried separately so a hurt hero keeps it. */
  playerHpMax: number;
  encounter: AdventureEncounterController;
  visitedMaps: string[];
};

export type AdventureSceneInitData = AdventureBootstrapOk & {
  transition?: AdventureTransitionCarryover;
};

export type AdventureExitWorldRect = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export type AdventureExitsHandle = {
  refresh: (counts: ReadonlyMap<string, number>) => void;
};

export type DrawAdventureExitsOptions = {
  allMaps?: readonly AdventureMapDef[];
  initialCounts?: ReadonlyMap<string, number>;
};

/** World-space rectangle of one walk-through exit trigger. */
export function exitWorldRect(
  world: AdventureWorldRect,
  exit: AdventureExitDef,
): AdventureExitWorldRect {
  return {
    x: world.x + exit.x * world.w,
    y: world.y + exit.y * world.h,
    w: Math.max(40, exit.w * world.w),
    h: Math.max(40, exit.h * world.h),
  };
}

/** First exit whose trigger rect contains `point`, or null. */
export function findTriggeredExit(
  map: AdventureMapDef,
  world: AdventureWorldRect,
  point: { x: number; y: number },
): AdventureExitDef | null {
  for (const exit of map.exits ?? []) {
    const rect = exitWorldRect(world, exit);
    if (
      Math.abs(point.x - rect.x) <= rect.w / 2 &&
      Math.abs(point.y - rect.y) <= rect.h / 2
    ) {
      return exit;
    }
  }
  return null;
}

/** Spawn position for `entryKey` on `map`, falling back to `playerStart`. */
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

/** The current map and every map reachable from it through walk-through exits. */
export function linkedMapChain(
  current: AdventureMapDef,
  allMaps: readonly AdventureMapDef[],
): Set<string> {
  const byId = new Map(allMaps.map((map) => [map.id, map]));
  const reached = new Set<string>([current.id]);
  const queue: AdventureMapDef[] = [current];
  for (let i = 0; i < queue.length; i++) {
    for (const exit of queue[i]!.exits ?? []) {
      if (reached.has(exit.toMap)) continue;
      reached.add(exit.toMap);
      const next = byId.get(exit.toMap);
      if (next) queue.push(next);
    }
  }
  return reached;
}

/** Enemy counts limited to the current activity's linked maps, nearest first. */
export function countsForLinkedMaps(
  chain: ReadonlySet<string>,
  counts: ReadonlyMap<string, number>,
): Map<string, number> {
  const result = new Map<string, number>();
  for (const id of chain) {
    const count = counts.get(id);
    if (count !== undefined) result.set(id, count);
  }
  return result;
}

/** Short display name for the compact linked-map objective summary on 540px screens. */
export function shortLinkedMapLabel(label: string): string {
  const trimmed = label.trim();
  if (trimmed.length <= 12) return trimmed;
  const parts = trimmed.split(/\s+/);
  return parts[parts.length - 1]!;
}

/**
 * Compact suffix listing undefeated enemies on linked maps other than
 * `currentMapId`, e.g. `"Jetty 3 left · Slip 1 left"`. Empty string when
 * no other map has remaining enemies.
 */
export function linkedMapRemainingSummary(
  currentMapId: string,
  counts: ReadonlyMap<string, number>,
  labelLookup: (mapId: string) => string | undefined,
): string {
  const parts: string[] = [];
  for (const [mapId, count] of counts) {
    if (mapId === currentMapId || count <= 0) continue;
    const rawLabel = labelLookup(mapId) ?? mapId;
    parts.push(`${shortLinkedMapLabel(rawLabel)} ${count} left`);
  }
  return parts.join(" · ");
}

/**
 * Total undefeated enemies reachable by walking through `exitToMapId` from
 * `fromMapId` without looping back through `fromMapId`. In a 3-map chain
 * (Gate ⇄ Forum ⇄ Reliquary), standing in Gate shows enemies left in both
 * Forum and Reliquary on the exit to Forum.
 */
export function reachableRemainingForExit(
  fromMapId: string,
  exitToMapId: string,
  allMaps: readonly AdventureMapDef[],
  counts: ReadonlyMap<string, number>,
): number {
  if (allMaps.length === 0) return counts.get(exitToMapId) ?? 0;
  const byId = new Map<string, AdventureMapDef>();
  for (const m of allMaps) byId.set(m.id, m);
  const visited = new Set<string>([fromMapId, exitToMapId]);
  const queue: string[] = [exitToMapId];
  let total = 0;
  while (queue.length > 0) {
    const id = queue.shift()!;
    total += counts.get(id) ?? 0;
    const def = byId.get(id);
    for (const next of def?.exits ?? []) {
      if (!visited.has(next.toMap)) {
        visited.add(next.toMap);
        queue.push(next.toMap);
      }
    }
  }
  return total;
}

/** Format one exit marker's label with an optional remaining-enemy count. */
export function formatExitLabel(
  arrow: string,
  targetName: string,
  remaining: number,
  beyond = 0,
): string {
  const parts: string[] = [];
  if (remaining > 0) parts.push(String(remaining));
  if (beyond > 0) parts.push(`+${beyond} beyond`);
  return parts.length > 0
    ? `${arrow} ${targetName} (${parts.join(", ")})`
    : `${arrow} ${targetName}`;
}

/**
 * Enemies on the exit's own target map, and enemies further along the chain
 * beyond it (reachable without looping back through `fromMapId`).
 */
export function exitEnemyCounts(
  fromMapId: string,
  exitToMapId: string,
  allMaps: readonly AdventureMapDef[],
  counts: ReadonlyMap<string, number>,
): { onMap: number; beyond: number } {
  const onMap = counts.get(exitToMapId) ?? 0;
  const total = reachableRemainingForExit(
    fromMapId,
    exitToMapId,
    allMaps,
    counts,
  );
  return { onMap, beyond: Math.max(0, total - onMap) };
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
  options?: DrawAdventureExitsOptions,
): AdventureExitsHandle {
  const exits = map.exits ?? [];
  if (exits.length === 0) return { refresh: () => undefined };
  const allMaps = options?.allMaps ?? [];
  const g = scene.add.graphics().setDepth(20.3);
  const pills = scene.add.graphics().setDepth(20.35);

  const entries: Array<{
    exit: AdventureExitDef;
    rect: AdventureExitWorldRect;
    arrow: string;
    targetName: string;
    text: Phaser.GameObjects.Text;
    lastRemaining: string;
  }> = [];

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
    const initial = exitEnemyCounts(
      map.id,
      exit.toMap,
      allMaps,
      options?.initialCounts ?? new Map(),
    );
    const initialRemaining = formatExitLabel(
      arrow,
      targetName,
      initial.onMap,
      initial.beyond,
    );
    const text = scene.add
      .text(
        rect.x,
        rect.y,
        initialRemaining,
        uiTextStyle(scene, {
          fontSize: "12px",
          color: PALETTE_CSS.amber200,
          shadow: uiSmallLabelShadow(),
        }),
      )
      .setOrigin(0.5)
      .setDepth(20.4);
    entries.push({
      exit,
      rect,
      arrow,
      targetName,
      text,
      lastRemaining: initialRemaining,
    });
  }

  const drawPills = (): void => {
    pills.clear?.();
    const padX = 8;
    for (const item of entries) {
      const pillW = item.text.width + padX * 2;
      const pillH = item.text.height + 6;
      pills
        .fillStyle(0x0d1612, 0.86)
        .fillRoundedRect(
          item.rect.x - pillW / 2,
          item.rect.y - pillH / 2,
          pillW,
          pillH,
          6,
        );
      if (item.lastRemaining.includes("(")) {
        pills
          .lineStyle(1.5, 0xf2c166, 0.9)
          .strokeRoundedRect(
            item.rect.x - pillW / 2,
            item.rect.y - pillH / 2,
            pillW,
            pillH,
            6,
          );
      }
    }
  };
  drawPills();

  const refresh = (counts: ReadonlyMap<string, number>): void => {
    let changed = false;
    for (const item of entries) {
      const split = exitEnemyCounts(map.id, item.exit.toMap, allMaps, counts);
      const remaining = formatExitLabel(
        item.arrow,
        item.targetName,
        split.onMap,
        split.beyond,
      );
      if (remaining === item.lastRemaining) continue;
      item.lastRemaining = remaining;
      item.text.setText(remaining);
      changed = true;
    }
    if (changed) drawPills();
  };

  return { refresh };
}
