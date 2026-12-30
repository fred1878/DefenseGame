import {
  attachSpikes,
  dropUnmountedLayoutSpikes,
  type FootprintItem,
  type MountItem,
} from "../../structures/spikeMount";
import { structureSellRefund } from "../../structures/structureEconomy";
import { SAVE_VERSION } from "./saveTypes";
import type {
  PlacedStructure,
  StructureTypeId,
  StructuresConfig,
} from "../../structures/structureTypes";
import { freshStats } from "../../structures/structureTypes";
import { getStructuresConfig } from "../../structures/structuresConfig";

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
  /**
   * v7 -> v8: spike traps are wall-mounted. A saved spike beside a standing
   * player-built solid structure is mounted on it; one with no such neighbour
   * is removed and its sell refund is paid back in gold. Saved sandbox layouts
   * lose unmounted spikes without a refund (layouts cost nothing).
   */
  7: (raw) => mountSavedSpikes(raw),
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

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function wholeInt(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) ? v : null;
}

function isTypeId(cfg: StructuresConfig, v: unknown): v is StructureTypeId {
  return typeof v === "string" && Object.hasOwn(cfg.types, v);
}

/** A raw placed entry the mounting pass can reason about, with its index. */
type RawMount = MountItem & {
  index: number;
  uid: string;
  hp: number;
  ruined?: boolean | undefined;
  anchorUid?: string | undefined;
};

function rawMounts(
  cfg: StructuresConfig,
  list: readonly unknown[],
): RawMount[] {
  const out: RawMount[] = [];
  const seen = new Set<string>();
  list.forEach((item, index) => {
    if (!isRecord(item) || !isTypeId(cfg, item.typeId)) return;
    const uid =
      typeof item.uid === "string" && item.uid.length > 0 ? item.uid : null;
    const tileX = wholeInt(item.tileX);
    const tileY = wholeInt(item.tileY);
    if (!uid || tileX === null || tileY === null || seen.has(uid)) return;
    seen.add(uid);
    const level = Math.min(
      cfg.types[item.typeId].levels.length,
      Math.max(1, wholeInt(item.level) ?? 1),
    );
    const full = freshStats(cfg.types[item.typeId], level);
    const hp =
      typeof item.hp === "number" && Number.isFinite(item.hp)
        ? Math.min(full.hp, Math.max(0, item.hp))
        : full.hp;
    const m: RawMount = { index, uid, typeId: item.typeId, tileX, tileY, hp };
    if (item.ruined === true) m.ruined = true;
    if (typeof item.anchorUid === "string" && item.anchorUid.length > 0) {
      m.anchorUid = item.anchorUid;
    }
    out.push(m);
  });
  return out;
}

function rawLayoutItems(
  cfg: StructuresConfig,
  list: readonly unknown[],
): Array<FootprintItem & { index: number }> {
  const out: Array<FootprintItem & { index: number }> = [];
  list.forEach((item, index) => {
    if (!isRecord(item) || !isTypeId(cfg, item.typeId)) return;
    const tileX = wholeInt(item.tileX);
    const tileY = wholeInt(item.tileY);
    if (tileX === null || tileY === null) return;
    out.push({ index, typeId: item.typeId, tileX, tileY });
  });
  return out;
}

function rawSellRefund(
  cfg: StructuresConfig,
  item: Record<string, unknown>,
  m: RawMount,
): number {
  const level = Math.min(
    cfg.types[m.typeId].levels.length,
    Math.max(1, wholeInt(item.level) ?? 1),
  );
  const s: Pick<
    PlacedStructure,
    "typeId" | "level" | "hp" | "charges" | "ruined"
  > = {
    typeId: m.typeId,
    level,
    hp: m.hp,
  };
  if (typeof item.charges === "number" && Number.isFinite(item.charges)) {
    s.charges = item.charges;
  }
  return structureSellRefund(cfg, s);
}

/**
 * v7 -> v8 on the raw save: mount spikes that touch a standing solid
 * structure, drop standing spikes that touch none and pay their sell refund.
 * Entries the normalizer would reject anyway are left untouched.
 */
function mountSavedSpikes(raw: RawSave): RawSave {
  if (!isRecord(raw.defense)) return { ...raw };
  const cfg = getStructuresConfig();
  const defense = { ...raw.defense };
  let refund = 0;
  if (Array.isArray(defense.structures)) {
    const list = defense.structures;
    const mounts = rawMounts(cfg, list);
    const attached = attachSpikes(cfg, mounts);
    const anchorByIndex = new Map<number, string | undefined>();
    for (const s of attached.structures)
      anchorByIndex.set(s.index, s.anchorUid);
    const dropIndex = new Set<number>();
    for (const s of attached.dropped) {
      // A spike ruin with no wall is worthless; drop it without a refund.
      if (s.ruined !== true) {
        // rawMounts only records object entries.
        refund += rawSellRefund(
          cfg,
          list[s.index] as Record<string, unknown>,
          s,
        );
      }
      dropIndex.add(s.index);
    }
    defense.structures = list.flatMap((item, index) => {
      if (dropIndex.has(index)) return [];
      const anchor = anchorByIndex.get(index);
      if (anchor !== undefined && isRecord(item)) {
        return [{ ...item, anchorUid: anchor }];
      }
      return [item];
    });
  }
  if (Array.isArray(defense.layouts)) {
    defense.layouts = defense.layouts.map((layout) => {
      if (!isRecord(layout) || !Array.isArray(layout.structures)) return layout;
      const items = rawLayoutItems(cfg, layout.structures);
      const kept = new Set(
        dropUnmountedLayoutSpikes(cfg, items).map((i) => i.index),
      );
      const known = new Set(items.map((i) => i.index));
      return {
        ...layout,
        structures: layout.structures.filter(
          (_, index) => !known.has(index) || kept.has(index),
        ),
      };
    });
  }
  const out: RawSave = { ...raw, defense };
  if (refund > 0) {
    out.gold = (typeof raw.gold === "number" ? raw.gold : 0) + refund;
  }
  return out;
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
