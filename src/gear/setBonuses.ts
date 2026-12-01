/**
 * Pseudo-sets (affix `family`), authored sets (`setId` on uniques) and subtype
 * sets (`subtypeSets`, counted by the equipped base's subtype).
 *
 * Nothing here is stored: piece counts are derived from the equipped items
 * every time stats are summed, so no save field and no migration is involved.
 * A family counts affix occurrences (two frost affixes on one item are two
 * pieces); an authored set counts distinct equipped items, because each member
 * is a specific unique; a subtype set counts distinct equipped items whose base
 * subtype matches its rule, so it can be completed from random drops.
 */
import type {
  FamilyDef,
  GearCatalog,
  GearMechanic,
  ItemInstance,
  SetBonus,
  SetDef,
  StatModifier,
  SubtypeDef,
  SubtypeSetDef,
  SubtypeSetMatch,
  UniqueDef,
} from "./gearTypes";

/** The slice of a resolved item the counting needs (a `ResolvedItem` fits). */
export type SetPiece = {
  item: ItemInstance;
  unique?: UniqueDef | undefined;
};

export type SetProgress = {
  kind: "family" | "set" | "subtype";
  id: string;
  label: string;
  /** Pieces counted on the equipped gear right now. */
  pieces: number;
  /** Every threshold the family / set defines, sorted by `pieces`. */
  bonuses: SetBonus[];
  /** The bonus the next piece unlocks, or null when every threshold is met. */
  next: SetBonus | null;
};

export type SetTotals = {
  modifiers: StatModifier[];
  /** Each row is tagged with `set:<id>` so two families never pool stacks. */
  mechanics: GearMechanic[];
  /** One entry per family / set / subtype set with at least one piece equipped. */
  progress: SetProgress[];
};

/**
 * Any-of membership: a subtype counts when it is listed in `subtypes`, belongs
 * to `family`, or carries one of `tags`. A row that names several fields counts
 * a subtype satisfying any one of them.
 */
function subtypeMatchesSet(
  match: SubtypeSetMatch,
  subtype: SubtypeDef,
): boolean {
  if (match.subtypes?.includes(subtype.id)) return true;
  if (match.family !== undefined && match.family === subtype.family)
    return true;
  return match.tags?.some((tag) => subtype.tags.includes(tag)) ?? false;
}

function countPieces(
  catalog: GearCatalog,
  items: readonly SetPiece[],
): {
  families: Map<string, number>;
  sets: Map<string, number>;
  subtypes: Map<string, number>;
} {
  const families = new Map<string, number>();
  const sets = new Map<string, number>();
  const subtypes = new Map<string, number>();
  for (const r of items) {
    for (const rolled of r.item.affixes) {
      const family = catalog.affixes[rolled.id]?.family;
      if (family) families.set(family, (families.get(family) ?? 0) + 1);
    }
    const setId = r.unique?.setId;
    if (setId) sets.set(setId, (sets.get(setId) ?? 0) + 1);
    for (const id of matchingSubtypeSetIds(catalog, r.item.baseId)) {
      subtypes.set(id, (subtypes.get(id) ?? 0) + 1);
    }
  }
  return { families, sets, subtypes };
}

/** Subtype sets the item's base subtype satisfies (a ring / trinket: none). */
function matchingSubtypeSetIds(catalog: GearCatalog, baseId: string): string[] {
  const subtypeId = catalog.bases[baseId]?.subtype;
  const subtype = subtypeId ? catalog.subtypes[subtypeId] : undefined;
  if (!subtype) return [];
  return Object.entries(catalog.subtypeSets)
    .filter(([, def]) => subtypeMatchesSet(def.match, subtype))
    .map(([id]) => id);
}

function progressFor(
  kind: SetProgress["kind"],
  id: string,
  label: string,
  pieces: number,
  bonuses: readonly SetBonus[],
): SetProgress {
  const next = bonuses.find((b) => b.pieces > pieces) ?? null;
  return { kind, id, label, pieces, bonuses: [...bonuses], next };
}

/** Families, sets and subtype sets with a piece equipped, plus their totals. */
export function setTotals(
  catalog: GearCatalog,
  items: readonly SetPiece[],
): SetTotals {
  const counts = countPieces(catalog, items);
  const out: SetTotals = { modifiers: [], mechanics: [], progress: [] };
  const add = (
    kind: SetProgress["kind"],
    id: string,
    label: string,
    def: FamilyDef | SetDef | SubtypeSetDef,
    pieces: number,
  ) => {
    out.progress.push(progressFor(kind, id, label, pieces, def.bonuses));
    for (const bonus of def.bonuses) {
      if (bonus.pieces > pieces) continue;
      out.modifiers.push(...(bonus.modifiers ?? []));
      for (const mechanic of bonus.mechanics ?? []) {
        out.mechanics.push(withSetSource(mechanic, `set:${id}`));
      }
    }
  };
  for (const [id, pieces] of counts.families) {
    const family = catalog.families[id];
    if (family) add("family", id, family.label, family, pieces);
  }
  for (const [id, pieces] of counts.sets) {
    const set = catalog.sets[id];
    if (set) add("set", id, set.name, set, pieces);
  }
  for (const [id, pieces] of counts.subtypes) {
    const set = catalog.subtypeSets[id];
    if (set) add("subtype", id, set.label, set, pieces);
  }
  return out;
}

/** Stacking rows keep the set as their source so each set stacks on its own. */
function withSetSource(mechanic: GearMechanic, source: string): GearMechanic {
  return mechanic.kind === "flurry" || mechanic.kind === "momentum"
    ? { ...mechanic, source }
    : mechanic;
}

/** `Frostbound 2/3`, or the set's own progress label. */
export function setProgressLabel(progress: SetProgress): string {
  const top = progress.bonuses[progress.bonuses.length - 1];
  const target = top ? top.pieces : progress.pieces;
  return `${progress.label} ${progress.pieces}/${target}`;
}

/**
 * Progress lines for the item detail: the focused item's own family / set /
 * subtype set first, then every other active one. Empty when nothing equipped
 * belongs to a threshold system.
 */
export function setProgressLines(
  catalog: GearCatalog,
  items: readonly SetPiece[],
  focus?: SetPiece,
): string[] {
  const totals = setTotals(catalog, items);
  const own = new Set<string>();
  if (focus) {
    for (const rolled of focus.item.affixes) {
      const family = catalog.affixes[rolled.id]?.family;
      if (family) own.add(`family:${family}`);
    }
    if (focus.unique?.setId) own.add(`set:${focus.unique.setId}`);
    for (const id of matchingSubtypeSetIds(catalog, focus.item.baseId)) {
      own.add(`subtype:${id}`);
    }
  }
  const sorted = [...totals.progress].sort((a, b) => {
    const aOwn = own.has(`${a.kind}:${a.id}`) ? 0 : 1;
    const bOwn = own.has(`${b.kind}:${b.id}`) ? 0 : 1;
    return aOwn - bOwn;
  });
  return sorted.map((p) => {
    const line = setProgressLabel(p);
    return p.next
      ? `${line} · next: ${p.next.label ?? `${p.next.pieces} pieces`}`
      : line;
  });
}
