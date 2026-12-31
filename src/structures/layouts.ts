import type { EconomyPolicy } from "../core/economyPolicy";
import type { SaveGame } from "../core/save/saveTypes";
import { normalizeLayoutName } from "./saveDefense";
import { attachSpikes } from "./spikeMount";
import {
  maxAllowedLevelForType,
  type PlacementRules,
  validatePlacement,
} from "./placement";
import {
  type DefenseLayoutRef,
  freshStats,
  type LayoutStructure,
  nextPrefixedId,
  type PlacedStructure,
  type SavedLayout,
  type StructuresConfig,
} from "./structureTypes";

/**
 * Saved sandbox layouts for the debug modes (Endless, Wave Planner). Pure
 * rules: nothing here ever writes into `save.defense.structures` (the real
 * base layout); layouts only flow *out* to runs as throw-away full-HP copies,
 * and the base can be copied *into* a layout, never the other way round.
 */

export type LayoutResult =
  | { ok: true; save: SaveGame; id: string; message: string }
  | { ok: false; save: SaveGame; message: string };

/** Rules of the sandbox layout editor: every type and tier, widest band, `sandboxMaxStructures`. */
export const SANDBOX_RULES: PlacementRules = {
  yardLevel: 3, // ignored when `sandbox`
  sandbox: true,
};

/** Spending policy of the sandbox editor: placing and upgrading are free. */
export const SANDBOX_POLICY: EconomyPolicy = { infiniteGold: true };

export const BASE_LAYOUT_REF: DefenseLayoutRef = { kind: "base" };

/** Tolerant parse of a layout ref (registry / e2e input); anything odd is the base layout. */
export function parseLayoutRef(raw: unknown): DefenseLayoutRef {
  if (typeof raw === "object" && raw !== null) {
    const r = raw as { kind?: unknown; id?: unknown };
    if (r.kind === "saved" && typeof r.id === "string" && r.id.length > 0) {
      return { kind: "saved", id: r.id };
    }
  }
  return BASE_LAYOUT_REF;
}

function fail(save: SaveGame, message: string): LayoutResult {
  return { ok: false, save, message };
}

function withLayouts(save: SaveGame, layouts: SavedLayout[]): SaveGame {
  return { ...save, defense: { ...save.defense, layouts } };
}

export function findLayout(
  save: SaveGame,
  id: string,
): SavedLayout | undefined {
  return save.defense.layouts.find((l) => l.id === id);
}

/** First unused `l<N>` id. */
export function nextLayoutId(layouts: readonly { id: string }[]): string {
  return nextPrefixedId(
    "l",
    layouts.map((l) => l.id),
  );
}

/** A name nobody else uses (case-insensitive), appending " 2", " 3"... when needed. */
export function uniqueLayoutName(
  cfg: StructuresConfig,
  layouts: readonly SavedLayout[],
  desired: string,
  exceptId?: string,
): string {
  const maxLen = cfg.layoutNameMaxLen;
  const base = normalizeLayoutName(desired, maxLen, "Layout");
  const taken = new Set(
    layouts
      .filter((l) => l.id !== exceptId)
      .map((l) => l.name.trim().toLowerCase()),
  );
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; n < 1000; n++) {
    const suffix = ` ${n}`;
    const name = `${base.slice(0, Math.max(1, maxLen - suffix.length)).trim()}${suffix}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
  return base;
}

/**
 * Keep only the entries that are legal under the sandbox rules, in order
 * (everything unlocked, widest band and cap, rocks / hero clearing / overlaps
 * dropped). Used whenever a layout is stored.
 */
export function sanitizeLayoutStructures(
  cfg: StructuresConfig,
  items: readonly LayoutStructure[],
): LayoutStructure[] {
  const out: LayoutStructure[] = [];
  const ordered = [
    ...items.filter((i) => i.typeId !== "spike_trap"),
    ...items.filter((i) => i.typeId === "spike_trap"),
  ];
  for (const item of ordered) {
    const level = Math.min(
      maxAllowedLevelForType(cfg, item.typeId, SANDBOX_RULES),
      Math.max(1, Math.floor(item.level) || 1),
    );
    const draft = { ...item, level };
    const problem = validatePlacement(cfg, SANDBOX_RULES, out, draft);
    if (problem === null) out.push(draft);
  }
  return out;
}

/** The base layout as sandbox entries (ruins count as standing: debug copies are full HP). */
export function layoutFromBase(
  cfg: StructuresConfig,
  save: SaveGame,
): LayoutStructure[] {
  return sanitizeLayoutStructures(
    cfg,
    save.defense.structures.map((s) => ({
      typeId: s.typeId,
      tileX: s.tileX,
      tileY: s.tileY,
      level: s.level,
    })),
  );
}

/** Throw-away full-HP, full-charge structures for a debug run (fresh uids). */
export function fullHpStructures(
  cfg: StructuresConfig,
  items: readonly LayoutStructure[],
): PlacedStructure[] {
  const placed: PlacedStructure[] = items.map((item, i) => ({
    uid: `d${i + 1}`,
    typeId: item.typeId,
    tileX: item.tileX,
    tileY: item.tileY,
    level: item.level,
    ...freshStats(cfg.types[item.typeId], item.level),
  }));
  return attachSpikes(cfg, placed).structures;
}

export type ResolvedRunLayout = {
  structures: PlacedStructure[];
  /** The ref actually used (a missing saved layout falls back to the base). */
  ref: DefenseLayoutRef;
  fellBack: boolean;
};

/** Structures a debug run (Endless / Wave Planner) starts with, as a full-HP copy. */
export function resolveRunLayout(
  cfg: StructuresConfig,
  save: SaveGame,
  ref: DefenseLayoutRef,
): ResolvedRunLayout {
  if (ref.kind === "saved") {
    const layout = findLayout(save, ref.id);
    if (layout) {
      return {
        structures: fullHpStructures(cfg, layout.structures),
        ref,
        fellBack: false,
      };
    }
  }
  return {
    structures: fullHpStructures(cfg, layoutFromBase(cfg, save)),
    ref: BASE_LAYOUT_REF,
    fellBack: ref.kind === "saved",
  };
}

/** Create a layout (empty, or a copy of `from`). */
export function createLayout(
  cfg: StructuresConfig,
  save: SaveGame,
  name: string,
  from: readonly LayoutStructure[] = [],
): LayoutResult {
  if (save.defense.layouts.length >= cfg.maxSavedLayouts) {
    return fail(save, `Layout limit reached (${cfg.maxSavedLayouts})`);
  }
  const id = nextLayoutId(save.defense.layouts);
  const layout: SavedLayout = {
    id,
    name: uniqueLayoutName(cfg, save.defense.layouts, name),
    structures: sanitizeLayoutStructures(cfg, from),
  };
  return {
    ok: true,
    save: withLayouts(save, [...save.defense.layouts, layout]),
    id,
    message: `Created "${layout.name}"`,
  };
}

export function renameLayout(
  cfg: StructuresConfig,
  save: SaveGame,
  id: string,
  name: string,
): LayoutResult {
  const layout = findLayout(save, id);
  if (!layout) return fail(save, "Layout not found");
  const next = uniqueLayoutName(cfg, save.defense.layouts, name, id);
  return {
    ok: true,
    save: withLayouts(
      save,
      save.defense.layouts.map((l) => (l.id === id ? { ...l, name: next } : l)),
    ),
    id,
    message: `Renamed to "${next}"`,
  };
}

export function duplicateLayout(
  cfg: StructuresConfig,
  save: SaveGame,
  id: string,
): LayoutResult {
  const layout = findLayout(save, id);
  if (!layout) return fail(save, "Layout not found");
  return createLayout(cfg, save, `${layout.name} copy`, layout.structures);
}

export function deleteLayout(save: SaveGame, id: string): LayoutResult {
  if (!findLayout(save, id)) return fail(save, "Layout not found");
  return {
    ok: true,
    save: withLayouts(
      save,
      save.defense.layouts.filter((l) => l.id !== id),
    ),
    id,
    message: "Layout deleted",
  };
}

export function clearAllLayouts(save: SaveGame): SaveGame {
  return withLayouts(save, []);
}

/** Replace a layout's structures (sanitised). Never touches `defense.structures`. */
export function setLayoutStructures(
  cfg: StructuresConfig,
  save: SaveGame,
  id: string,
  items: readonly LayoutStructure[],
): SaveGame {
  if (!findLayout(save, id)) return save;
  return withLayouts(
    save,
    save.defense.layouts.map((l) =>
      l.id === id
        ? { ...l, structures: sanitizeLayoutStructures(cfg, items) }
        : l,
    ),
  );
}

/**
 * The save a Fortify controller edits while in the Sandbox: the real save
 * with the layout's structures (full HP) standing in for the base layout.
 * Only `applySandboxEdit` folds anything back, and only the layout.
 */
export function sandboxEditSave(
  cfg: StructuresConfig,
  save: SaveGame,
  layoutId: string,
): SaveGame {
  const layout = findLayout(save, layoutId);
  return {
    ...save,
    defense: {
      ...save.defense,
      structures: (() => {
        const list = fullHpStructures(cfg, layout?.structures ?? []);
        const renamed = new Map(list.map((s, i) => [s.uid, `s${i + 1}`]));
        return list.map((s) => {
          const next = { ...s, uid: renamed.get(s.uid)! };
          if (s.anchorUid !== undefined) {
            // A kept anchor is another structure in the same list.
            next.anchorUid = renamed.get(s.anchorUid)!;
          }
          return next;
        });
      })(),
    },
  };
}

/**
 * Fold a sandbox edit back into the real save: ONLY the edited layout changes.
 * Gold, buildings and the base `defense.structures` stay exactly as they were.
 */
export function applySandboxEdit(
  cfg: StructuresConfig,
  real: SaveGame,
  layoutId: string,
  virtual: SaveGame,
): SaveGame {
  return setLayoutStructures(
    cfg,
    real,
    layoutId,
    virtual.defense.structures.map((s) => ({
      typeId: s.typeId,
      tileX: s.tileX,
      tileY: s.tileY,
      level: s.level,
    })),
  );
}
