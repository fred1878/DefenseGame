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
  3: (raw) => {
    const split = (s: unknown): unknown => {
      if (typeof s !== "object" || s === null) return s;
      const item = { ...(s as Record<string, unknown>) };
      const level = typeof item.level === "number" ? item.level : 1;
      if (item.typeId === "ballista" && level > 1) {
        item.typeId = "catapult";
        item.level = level - 1;
      }
      return item;
    };
    const list = (v: unknown): unknown => (Array.isArray(v) ? v.map(split) : v);
    if (typeof raw.defense !== "object" || raw.defense === null) {
      return { ...raw };
    }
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
  },
};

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
