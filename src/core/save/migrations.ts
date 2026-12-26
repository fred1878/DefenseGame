import { SAVE_VERSION } from "./saveTypes";

/** A raw (pre-normalize) save object as read from JSON. */
export type RawSave = Record<string, unknown>;

/**
 * Schema migrations, keyed by the version they upgrade FROM. Each step turns a
 * version-N save object into a version-N+1 object; `normalizeSave` then fills
 * defaults and applies the same-version fix-ups. Add a step (and a fixture in
 * `fixtures/`) whenever `SAVE_VERSION` is bumped. Steps must be pure.
 */
export const SAVE_MIGRATIONS: Readonly<
  Record<number, (raw: RawSave) => RawSave>
> = {
  /** v1 → v2: gear added (starts empty), `player.weaponId` removed. */
  1: (raw) => {
    const player =
      typeof raw.player === "object" && raw.player !== null
        ? { ...(raw.player as Record<string, unknown>) }
        : undefined;
    if (!player) return { ...raw };
    delete player.weaponId;
    return { ...raw, player };
  },
  /** v2 → v3: item traits and the learned-trait list added (empty). */
  2: (raw) => {
    const gear =
      typeof raw.gear === "object" && raw.gear !== null
        ? (raw.gear as Record<string, unknown>)
        : undefined;
    const items = Array.isArray(gear?.items)
      ? (gear.items as Record<string, unknown>[]).map((item) => ({
          ...item,
          traits: Array.isArray(item.traits) ? item.traits : [],
        }))
      : [];
    return {
      ...raw,
      ...(gear ? { gear: { ...gear, items } } : {}),
      learnedTraits: Array.isArray(raw.learnedTraits) ? raw.learnedTraits : [],
    };
  },
  /**
   * v3 → v4: the siege engine split. One ballista ladder used to carry all three
   * tiers, its L2 the catapult and its L3 the trebuchet, so a saved ballista
   * above L1 becomes the catapult of the tier below it. From v4 a ballista L2 is
   * its own second tier and is left alone.
   */
  3: (raw) =>
    mapDefenseStructures(raw, (item) => {
      const level = rawLevel(item);
      if (item.typeId === "ballista" && level > 1) {
        item.typeId = "catapult";
        item.level = level - 1;
      }
      return item;
    }),
  /**
   * v4 → v5: the palisade ladder lost its middle rung. Its L3 art is the L2
   * palisade again and the old L2 stone fence is the `wall` type, so a saved
   * palisade keeps the look it had: L3 steps down to L2, and L2 changes type.
   * A saved ballista L2 is left alone: it is its own tier since v4.
   */
  4: (raw) =>
    mapDefenseStructures(raw, (item) => {
      const level = rawLevel(item);
      if (item.typeId === "palisade" && level >= 3) {
        item.level = 2;
      } else if (item.typeId === "palisade" && level === 2) {
        item.typeId = "wall";
        item.level = 1;
      }
      return item;
    }),
  /**
   * v5 → v6: daytime planner save version. Older campaign saves get no daytime
   * fields (docs/ADVENTURE.md: daytime saves are not migrated).
   */
  5: (raw) => ({ ...raw }),
  /**
   * v6 → v7: the castle-wall tier moved off the palisade ladder onto `wall` L2.
   * A saved palisade above L1 becomes a `wall` at the same level (usually L2).
   */
  6: (raw) =>
    mapDefenseStructures(raw, (item) => {
      const level = rawLevel(item);
      if (item.typeId === "palisade" && level > 1) {
        item.typeId = "wall";
      }
      return item;
    }),
};

/**
 * Apply `fix` to every placed structure and saved-layout entry in the raw save.
 * A missing or malformed `defense` block is left as it is. The structure steps
 * share the same shape, so they share this walk.
 */
function mapDefenseStructures(
  raw: RawSave,
  fix: (item: Record<string, unknown>) => Record<string, unknown>,
): RawSave {
  if (typeof raw.defense !== "object" || raw.defense === null) {
    return { ...raw };
  }
  const one = (s: unknown): unknown =>
    typeof s === "object" && s !== null
      ? fix({ ...(s as Record<string, unknown>) })
      : s;
  const list = (v: unknown): unknown => (Array.isArray(v) ? v.map(one) : v);
  const defense = { ...(raw.defense as Record<string, unknown>) };
  if (Array.isArray(defense.layouts)) {
    defense.layouts = defense.layouts.map((l) => {
      if (typeof l !== "object" || l === null) return l;
      const layout = { ...(l as Record<string, unknown>) };
      layout.structures = list(layout.structures);
      return layout;
    });
  }
  defense.structures = list(defense.structures);
  return { ...raw, defense };
}

/** Level of a raw structure entry; a missing or junk level reads as L1. */
function rawLevel(item: Record<string, unknown>): number {
  return typeof item.level === "number" ? item.level : 1;
}

export type SaveMigrationResult =
  | { ok: true; save: RawSave; migratedFrom: number | null }
  | { ok: false; reason: "unknownVersion" | "newerVersion" | "noMigration" };

/** Upgrade a raw save from `version` to {@link SAVE_VERSION} through the chain. */
export function migrateRawSave(
  version: unknown,
  raw: RawSave,
  migrations: Readonly<
    Record<number, (raw: RawSave) => RawSave>
  > = SAVE_MIGRATIONS,
  target = SAVE_VERSION,
): SaveMigrationResult {
  if (
    typeof version !== "number" ||
    !Number.isInteger(version) ||
    version < 1
  ) {
    return { ok: false, reason: "unknownVersion" };
  }
  if (version > target) return { ok: false, reason: "newerVersion" };
  let save = raw;
  for (let v = version; v < target; v++) {
    const step = migrations[v];
    if (!step) return { ok: false, reason: "noMigration" };
    save = step(save);
  }
  return { ok: true, save, migratedFrom: version === target ? null : version };
}
