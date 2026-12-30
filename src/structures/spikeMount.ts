import { footprintTiles, tileKey } from "./structureFootprint";
import type {
  PlacedStructure,
  StructureTypeId,
  StructuresConfig,
} from "./structureTypes";

/** Bonus damage multiplier on every wall-mounted spike trap. */
export const MOUNTED_SPIKE_DAMAGE_MUL = 1.25;

/** Slow applied by a wall-mounted spike trap (0..1 fraction). */
export const MOUNTED_SPIKE_SLOW_FRACTION = 0.25;

/** Duration of the wall-mounted spike trap slow (ms). */
export const MOUNTED_SPIKE_SLOW_MS = 900;

/**
 * Neighbour offsets in the fixed tie-break order north, east, south, west.
 * A spike trap mounts on a living player-built solid structure on one of
 * these four sides; rocks and the field edge never count.
 */
const SIDES: ReadonlyArray<readonly [number, number]> = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

/** Anything with a footprint, as saved structures and layout entries are. */
export type FootprintItem = {
  typeId: StructureTypeId;
  tileX: number;
  tileY: number;
};

/** A saved structure as the mounting rules see it. */
export type MountItem = FootprintItem & {
  uid: string;
  hp: number;
  ruined?: boolean | undefined;
};

/** True for the player-built solid types a spike trap can be mounted on. */
export function isSpikeAnchorType(
  cfg: StructuresConfig,
  typeId: StructureTypeId,
): boolean {
  return cfg.types[typeId].solid;
}

/** A solid structure that still stands (not a ruin, HP left). */
export function isLivingAnchor(cfg: StructuresConfig, s: MountItem): boolean {
  return isSpikeAnchorType(cfg, s.typeId) && s.ruined !== true && s.hp > 0;
}

/** Uid of the living solid structure covering each tile. */
function anchorTiles(
  cfg: StructuresConfig,
  structures: readonly MountItem[],
  ignoreUid?: string,
): Map<number, string> {
  const out = new Map<number, string>();
  for (const s of structures) {
    if (s.uid === ignoreUid || !isLivingAnchor(cfg, s)) continue;
    for (const t of footprintTiles(cfg, s.typeId, s.tileX, s.tileY)) {
      out.set(tileKey(t.tileX, t.tileY), s.uid);
    }
  }
  return out;
}

/**
 * The structure a spike trap at `(tileX, tileY)` mounts on, or null when no
 * living solid structure touches one of its four sides.
 *
 * Several neighbours: a structure on the flank of a gap (the spike has solids
 * on both opposite sides, and this one is one of them) wins; then a palisade
 * or wall beats a turret, keg or siege engine; then the side order north,
 * east, south, west.
 */
export function pickSpikeAnchor(
  cfg: StructuresConfig,
  structures: readonly MountItem[],
  tileX: number,
  tileY: number,
): string | null {
  const tiles = anchorTiles(cfg, structures);
  const byUid = new Map(structures.map((s) => [s.uid, s] as const));
  const sideUids = SIDES.map(([dx, dy]) =>
    tiles.get(tileKey(tileX + dx, tileY + dy)),
  );
  const flank = (i: number): boolean =>
    sideUids[i] !== undefined && sideUids[(i + 2) % 4] !== undefined;
  let best: { uid: string; rank: number } | null = null;
  sideUids.forEach((uid, i) => {
    if (uid === undefined) return;
    const typeId = byUid.get(uid)!.typeId;
    const wall = typeId === "palisade" || typeId === "wall";
    const rank = (flank(i) ? 0 : 4) + (wall ? 0 : 2) + i / 10;
    if (!best || rank < best.rank) best = { uid, rank };
  });
  return best ? (best as { uid: string }).uid : null;
}

/** True when a spike trap may be placed at this tile. */
export function canMountSpike(
  cfg: StructuresConfig,
  structures: readonly MountItem[],
  tileX: number,
  tileY: number,
): boolean {
  return pickSpikeAnchor(cfg, structures, tileX, tileY) !== null;
}

/** Uids of the spike traps mounted on `anchorUid`. */
export function attachedSpikeUids(
  structures: readonly Pick<PlacedStructure, "uid" | "typeId" | "anchorUid">[],
  anchorUid: string,
): string[] {
  return structures
    .filter((s) => s.typeId === "spike_trap" && s.anchorUid === anchorUid)
    .map((s) => s.uid);
}

/**
 * Give every standing spike trap a valid anchor, attaching it to an adjacent
 * living solid structure when its recorded anchor is missing or no longer
 * beside it. Spikes with no possible anchor, and spike ruins with none, are
 * returned in `dropped`. Used on load and when a layout becomes a run.
 */
export function attachSpikes<
  T extends MountItem & { anchorUid?: string | undefined },
>(
  cfg: StructuresConfig,
  structures: readonly T[],
): { structures: T[]; dropped: T[] } {
  const kept: T[] = [];
  const dropped: T[] = [];
  for (const s of structures) {
    if (s.typeId !== "spike_trap") {
      kept.push(s);
      continue;
    }
    const anchor =
      s.anchorUid !== undefined
        ? structures.find((a) => a.uid === s.anchorUid)
        : undefined;
    if (anchor && isLivingAnchor(cfg, anchor) && isAdjacentTo(cfg, s, anchor)) {
      kept.push(s);
      continue;
    }
    const picked = pickSpikeAnchor(cfg, structures, s.tileX, s.tileY);
    if (picked === null) {
      dropped.push(s);
      continue;
    }
    kept.push({ ...s, anchorUid: picked });
  }
  return { structures: kept, dropped };
}

function isAdjacentTo(
  cfg: StructuresConfig,
  spike: FootprintItem,
  anchor: FootprintItem,
): boolean {
  const tiles = new Set(
    footprintTiles(cfg, anchor.typeId, anchor.tileX, anchor.tileY).map((t) =>
      tileKey(t.tileX, t.tileY),
    ),
  );
  return SIDES.some(([dx, dy]) =>
    tiles.has(tileKey(spike.tileX + dx, spike.tileY + dy)),
  );
}

/**
 * Layout entries (no uids) with every spike trap that touches no solid
 * structure removed. Solids are kept as they are.
 */
export function dropUnmountedLayoutSpikes<T extends FootprintItem>(
  cfg: StructuresConfig,
  items: readonly T[],
): T[] {
  const solidTiles = new Set<number>();
  for (const s of items) {
    if (!isSpikeAnchorType(cfg, s.typeId)) continue;
    for (const t of footprintTiles(cfg, s.typeId, s.tileX, s.tileY)) {
      solidTiles.add(tileKey(t.tileX, t.tileY));
    }
  }
  return items.filter(
    (s) =>
      s.typeId !== "spike_trap" ||
      SIDES.some(([dx, dy]) =>
        solidTiles.has(tileKey(s.tileX + dx, s.tileY + dy)),
      ),
  );
}
