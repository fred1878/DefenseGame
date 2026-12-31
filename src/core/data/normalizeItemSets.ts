/**
 * The `items.json` collections: traits, families, authored sets and subtype
 * sets, the threshold bonuses they share, and the `set:<id>` id check.
 */
import {
  requireArray,
  requireRecord,
  requireFiniteNumber,
  ConfigLoadError,
  requireString,
  requireOneOf,
  requireBoolean,
} from "./configValidation";
import {
  type SetBonus,
  type TraitEffects,
  type FlatStatId,
  FLAT_STAT_IDS,
  type ItemTraitDef,
  type RarityId,
  RARITY_IDS,
  type FamilyDef,
  type SetDef,
  type SubtypeId,
  SUBTYPE_IDS,
  type SubtypeDef,
  type SubtypeSetMatch,
  type SubtypeSetDef,
} from "../../gear/gearTypes";
import { normalizeGearMechanic } from "./normalizeGearMechanics";
import { mapRecord } from "./normalizeItemFields";
import { normalizeModifierList } from "./normalizeModifiers";

/** Threshold bonuses shared by families and authored sets. */
function normalizeSetBonuses(raw: unknown, path: string): SetBonus[] {
  if (raw === undefined) return [];
  const rows = requireArray(raw, path).map((entry, i) => {
    const rowPath = `${path}[${i}]`;
    const row = requireRecord(entry, rowPath);
    const pieces = requireFiniteNumber(row.pieces, `${rowPath}.pieces`);
    if (pieces < 1 || !Number.isInteger(pieces)) {
      throw new ConfigLoadError(`${rowPath}.pieces must be a positive integer`);
    }
    return {
      pieces,
      ...(row.label === undefined
        ? {}
        : { label: requireString(row.label, `${rowPath}.label`) }),
      ...(row.modifiers === undefined
        ? {}
        : {
            modifiers: normalizeModifierList(
              row.modifiers,
              `${rowPath}.modifiers`,
            ),
          }),
      ...(row.mechanics === undefined
        ? {}
        : {
            mechanics: requireArray(row.mechanics, `${rowPath}.mechanics`).map(
              (m, j) => normalizeGearMechanic(m, `${rowPath}.mechanics[${j}]`),
            ),
          }),
    } satisfies SetBonus;
  });
  rows.sort((a, b) => a.pieces - b.pieces);
  return rows;
}

function normalizeTraitEffects(raw: unknown, path: string): TraitEffects {
  if (raw === undefined) return {};
  const row = requireRecord(raw, path);
  const out: TraitEffects = {};
  if (row.modifiers !== undefined) {
    out.modifiers = normalizeModifierList(row.modifiers, `${path}.modifiers`);
  }
  if (row.mechanics !== undefined) {
    out.mechanics = requireArray(row.mechanics, `${path}.mechanics`).map(
      (m, i) => normalizeGearMechanic(m, `${path}.mechanics[${i}]`),
    );
  }
  if (row.affixCountBonus !== undefined) {
    const n = requireFiniteNumber(
      row.affixCountBonus,
      `${path}.affixCountBonus`,
    );
    if (!Number.isInteger(n)) {
      throw new ConfigLoadError(`${path}.affixCountBonus must be an integer`);
    }
    out.affixCountBonus = n;
  }
  if (row.affixValueMulPct !== undefined) {
    out.affixValueMulPct = requireFiniteNumber(
      row.affixValueMulPct,
      `${path}.affixValueMulPct`,
    );
  }
  if (row.banStats !== undefined) {
    out.banStats = requireArray(row.banStats, `${path}.banStats`).map((s, i) =>
      requireOneOf<FlatStatId>(s, FLAT_STAT_IDS, `${path}.banStats[${i}]`),
    );
  }
  if (row.requiresSubtypeTags !== undefined) {
    out.requiresSubtypeTags = requireArray(
      row.requiresSubtypeTags,
      `${path}.requiresSubtypeTags`,
    ).map((t, i) => requireString(t, `${path}.requiresSubtypeTags[${i}]`));
  }
  if (row.onDeath !== undefined) {
    out.onDeath = requireOneOf(
      row.onDeath,
      ["destroy"] as const,
      `${path}.onDeath`,
    );
  }
  if (row.cannotUnequip !== undefined) {
    if (row.cannotUnequip !== true) {
      throw new ConfigLoadError(`${path}.cannotUnequip must be true`);
    }
    out.cannotUnequip = true;
  }
  return out;
}

export function normalizeTraits(raw: unknown): Record<string, ItemTraitDef> {
  if (raw === undefined) return {};
  return mapRecord(raw, "items.traits", (id, value) => {
    const path = `items.traits.${id}`;
    const row = requireRecord(value, path);
    const trait: ItemTraitDef = {
      id,
      label: requireString(row.label, `${path}.label`),
      weight: requireFiniteNumber(row.weight, `${path}.weight`),
      minRarity:
        row.minRarity === undefined
          ? "magic"
          : requireOneOf<RarityId>(
              row.minRarity,
              RARITY_IDS,
              `${path}.minRarity`,
            ),
      ...(row.exclusiveGroup === undefined
        ? {}
        : {
            exclusiveGroup: requireString(
              row.exclusiveGroup,
              `${path}.exclusiveGroup`,
            ),
          }),
      stackable:
        row.stackable === undefined
          ? true
          : requireBoolean(row.stackable, `${path}.stackable`),
      learnable:
        row.learnable === undefined
          ? false
          : requireBoolean(row.learnable, `${path}.learnable`),
      pricePoints:
        row.pricePoints === undefined
          ? 0
          : requireFiniteNumber(row.pricePoints, `${path}.pricePoints`),
      effects: normalizeTraitEffects(row.effects, `${path}.effects`),
    };
    // The Traitwright can only teach what does something after the roll, so a
    // generation-only trait marked learnable is an authoring bug, not a no-op
    // imprint that silently eats gold.
    const runtime =
      (trait.effects.modifiers?.length ?? 0) +
      (trait.effects.mechanics?.length ?? 0);
    if (trait.learnable && runtime === 0) {
      throw new ConfigLoadError(
        `${path}.learnable needs effects.modifiers or effects.mechanics`,
      );
    }
    return trait;
  });
}

export function normalizeFamilies(raw: unknown): Record<string, FamilyDef> {
  if (raw === undefined) return {};
  return mapRecord(raw, "items.families", (id, value) => {
    const path = `items.families.${id}`;
    const row = requireRecord(value, path);
    return {
      id,
      label: requireString(row.label, `${path}.label`),
      bonuses: normalizeSetBonuses(row.bonuses, `${path}.bonuses`),
    };
  });
}

export function normalizeSets(raw: unknown): Record<string, SetDef> {
  if (raw === undefined) return {};
  return mapRecord(raw, "items.sets", (id, value) => {
    const path = `items.sets.${id}`;
    const row = requireRecord(value, path);
    return {
      id,
      name: requireString(row.name, `${path}.name`),
      members: requireArray(row.members, `${path}.members`).map((m, i) =>
        requireString(m, `${path}.members[${i}]`),
      ),
      bonuses: normalizeSetBonuses(row.bonuses, `${path}.bonuses`),
    };
  });
}

/** `match.subtypes`: known ids, at least one. */
function matchSubtypeIds(raw: unknown, path: string): SubtypeId[] {
  const list = requireArray(raw, `${path}.subtypes`).map((v, i) =>
    requireOneOf<SubtypeId>(v, SUBTYPE_IDS, `${path}.subtypes[${i}]`),
  );
  if (list.length === 0) {
    throw new ConfigLoadError(`${path}.subtypes: needs at least one subtype`);
  }
  return list;
}

/** `match.family`: a family that some subtype already uses. */
function matchSubtypeFamily(
  raw: unknown,
  path: string,
  known: ReadonlySet<string>,
): string {
  const family = requireString(raw, `${path}.family`);
  if (!known.has(family)) {
    throw new ConfigLoadError(
      `${path}.family: unknown subtype family "${family}"`,
    );
  }
  return family;
}

/** `match.tags`: known tags, at least one. */
function matchSubtypeTags(
  raw: unknown,
  path: string,
  known: ReadonlySet<string>,
): string[] {
  const list = requireArray(raw, `${path}.tags`).map((v, i) => {
    const tag = requireString(v, `${path}.tags[${i}]`);
    if (!known.has(tag)) {
      throw new ConfigLoadError(
        `${path}.tags[${i}]: unknown subtype tag "${tag}"`,
      );
    }
    return tag;
  });
  if (list.length === 0) {
    throw new ConfigLoadError(`${path}.tags: needs at least one tag`);
  }
  return list;
}

/** Any-of membership rule: subtype ids, a subtype family, subtype tags. */
function normalizeSubtypeMatch(
  raw: unknown,
  path: string,
  subtypes: Record<SubtypeId, SubtypeDef>,
): SubtypeSetMatch {
  const row = requireRecord(raw, path);
  const match: SubtypeSetMatch = {};
  if (row.subtypes !== undefined) {
    match.subtypes = matchSubtypeIds(row.subtypes, path);
  }
  if (row.family !== undefined) {
    match.family = matchSubtypeFamily(
      row.family,
      path,
      new Set(Object.values(subtypes).map((s) => s.family)),
    );
  }
  if (row.tags !== undefined) {
    match.tags = matchSubtypeTags(
      row.tags,
      path,
      new Set(Object.values(subtypes).flatMap((s) => s.tags)),
    );
  }
  if (!match.subtypes && !match.family && !match.tags) {
    throw new ConfigLoadError(`${path}: name subtypes, a family or tags`);
  }
  return match;
}

/**
 * A family, an authored set and a subtype set share the `set:<id>` mechanic
 * source, so an id may belong to only one of them: a collision would silently
 * pool two different sets' rows.
 */

export function assertUniqueSetIds(
  families: Record<string, FamilyDef>,
  sets: Record<string, SetDef>,
  subtypeSets: Record<string, SubtypeSetDef>,
): void {
  const owners = new Map<string, string>();
  const groups: Array<[string, string, readonly string[]]> = [
    ["families", "family", Object.keys(families)],
    ["sets", "authored set", Object.keys(sets)],
    ["subtypeSets", "subtype set", Object.keys(subtypeSets)],
  ];
  for (const [kind, label, ids] of groups) {
    for (const id of ids) {
      const owner = owners.get(id);
      if (owner) {
        throw new ConfigLoadError(
          `items.${kind}.${id}: id is already used by a ${owner}`,
        );
      }
      owners.set(id, label);
    }
  }
}

export function normalizeSubtypeSets(
  raw: unknown,
  subtypes: Record<SubtypeId, SubtypeDef>,
): Record<string, SubtypeSetDef> {
  if (raw === undefined) return {};
  return mapRecord(raw, "items.subtypeSets", (id, value) => {
    const path = `items.subtypeSets.${id}`;
    const row = requireRecord(value, path);
    return {
      id,
      label: requireString(row.label, `${path}.label`),
      match: normalizeSubtypeMatch(row.match, `${path}.match`, subtypes),
      bonuses: normalizeSetBonuses(row.bonuses, `${path}.bonuses`),
    };
  });
}
