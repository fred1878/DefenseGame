import type {
  AffixDef,
  AffixTier,
  GearCatalog,
  ItemInstance,
  RolledAffix,
  SaveGear,
} from "../../gear/gearTypes";
import type { SpellId } from "../../content/spells";
import type { SaveSpellBar } from "../../core/save/saveTypes";
import { canLearn, learnTalent } from "../../talents/talentLearning";
import { clampTalentRanks, talentsLegal } from "../../talents/talentNormalize";
import { pointsSpent, rowUnlocked } from "../../talents/talentRanks";
import type { TalentCatalog, SaveTalents } from "../../talents/talentTypes";
import { type ElementBar, elementBar } from "./spellBars";
import { withSpellBarSlots } from "./perturb";
import {
  DEFAULT_SCHOOL_TALENT_PRESET,
  type SchoolTalentPresetId,
  schoolTalentPreset,
} from "./schoolTalentPresets";

/**
 * School-specialised versions of a save for the real-fight harness
 * (`npm run sim:fights -- --schools fire,frost,lightning`). Each build keeps
 * the save's items (base, rarity, item level, affix count) and spends the
 * same total talent vigils via `schoolTalents` (see `schoolTalentPresets.ts`).
 */
export type School = "fire" | "frost" | "lightning";

type SchoolSpec = {
  bar: ElementBar;
  prefixes: string[];
  suffixes: string[];
  /** Spells for of Mastery, used in turn. Quickening covers the whole school. */
  mastery: SpellId[];
};

export const SCHOOLS: Record<School, SchoolSpec> = {
  fire: {
    bar: "fire",
    prefixes: ["fiery", "arcane"],
    suffixes: ["of_mastery", "of_quickening", "of_embers"],
    mastery: ["cone_of_fire", "flamestrike", "combustion", "fire_nova"],
  },
  frost: {
    bar: "frost",
    prefixes: ["icy", "arcane"],
    suffixes: ["of_quickening", "of_mastery", "of_frost"],
    mastery: ["blizzard"],
  },
  lightning: {
    bar: "lightning",
    prefixes: ["shocking", "arcane"],
    suffixes: ["of_mastery", "of_quickening", "of_thunder"],
    mastery: ["chain_lightning", "lightning_bolt"],
  },
};

export { SCHOOL_TALENT_PRESET_IDS } from "./schoolTalentPresets";
export type { SchoolTalentPresetId } from "./schoolTalentPresets";

/**
 * Affixes a school build keeps as rolled: defence and speed, and the crit
 * affixes (Precise, of Ruin), since a crit lands on spells as well as weapons.
 */
export const KEPT_AFFIXES = [
  "sturdy",
  "vital",
  "of_speed",
  "precise",
  "of_ruin",
];

/**
 * Highest tier open at this item level. Compares `minItemLevel` rather than
 * relying on the tiers being stored in ascending order, so a tier inserted out
 * of order still resolves correctly.
 */
function tierAt(def: AffixDef, itemLevel: number): AffixTier | undefined {
  let best: AffixTier | undefined;
  for (const tier of def.tiers) {
    if (tier.minItemLevel > itemLevel) continue;
    if (!best || tier.minItemLevel > best.minItemLevel) best = tier;
  }
  return best;
}

function rollLike(
  from: AffixDef,
  value: number,
  to: AffixDef,
  itemLevel: number,
): number {
  const a = tierAt(from, itemLevel);
  const b = tierAt(to, itemLevel)!;
  const span = a ? a.max - a.min : 0;
  const frac = span > 0 ? (value - a!.min) / span : 1;
  const f = Math.min(1, Math.max(0, frac));
  return Math.round(b.min + f * (b.max - b.min));
}

function keyedSpell(
  id: string,
  spec: SchoolSpec,
  turn: { mastery: number },
): { spell?: string; school?: School } {
  if (id === "of_quickening") {
    const school: School =
      spec.bar === "fire" || spec.bar === "lightning" ? spec.bar : "frost";
    return { school };
  }
  if (id !== "of_mastery") return {};
  const spell = spec.mastery[turn.mastery++ % spec.mastery.length];
  return spell ? { spell } : {};
}

function schoolItem(
  catalog: GearCatalog,
  item: ItemInstance,
  spec: SchoolSpec,
  turn: { mastery: number },
): ItemInstance {
  const base = catalog.bases[item.baseId];
  if (item.uniqueId || !base) return item;
  const pool = new Set([...spec.prefixes, ...spec.suffixes]);
  const stays = (id: string) => KEPT_AFFIXES.includes(id) || pool.has(id);
  const used = new Set(item.affixes.map((a) => a.id).filter(stays));
  const affixes = item.affixes.map((rolled): RolledAffix => {
    const old = catalog.affixes[rolled.id];
    if (!old || KEPT_AFFIXES.includes(rolled.id)) return rolled;
    if (pool.has(rolled.id)) {
      const key = keyedSpell(rolled.id, spec, turn);
      if (key.school) {
        const next: RolledAffix = { ...rolled, school: key.school };
        delete next.spell;
        return next;
      }
      if (key.spell) return { ...rolled, spell: key.spell };
      return rolled;
    }
    const picks = old.position === "prefix" ? spec.prefixes : spec.suffixes;
    const pick = picks
      .map((id) => catalog.affixes[id])
      .find(
        (d): d is AffixDef =>
          !!d &&
          !used.has(d.id) &&
          d.types.includes(base.type) &&
          !!tierAt(d, item.itemLevel),
      );
    if (!pick) return rolled;
    used.add(pick.id);
    const value = rollLike(old, rolled.value, pick, item.itemLevel);
    const key = keyedSpell(pick.id, spec, turn);
    if (key.school) return { id: pick.id, value, school: key.school };
    if (key.spell) return { id: pick.id, value, spell: key.spell };
    return { id: pick.id, value };
  });
  return { ...item, affixes };
}

export function schoolGear(
  catalog: GearCatalog,
  gear: SaveGear,
  school: School,
): SaveGear {
  const spec = SCHOOLS[school];
  const turn = { mastery: 0 };
  const equipped = new Set(Object.values(gear.equipped));
  return {
    ...gear,
    items: gear.items.map((item) =>
      equipped.has(item.uid) ? schoolItem(catalog, item, spec, turn) : item,
    ),
  };
}

type RankPick = { tree: number; station: number; id: string };

function schoolTalentBudget(talents: SaveTalents): number {
  const onSave = Object.values(talents.ranks).reduce((a, b) => a + b, 0);
  return Math.max(onSave, talents.earned ?? 0);
}

const OPENER: readonly [string, number][] = [
  ["grave_touch", 2],
  ["ossuary", 2],
  ["choir_initiate", 1],
  ["cold_hands", 2],
  ["the_choir", 1],
];

function learnUpTo(
  catalog: TalentCatalog,
  talents: SaveTalents,
  id: string,
  max: number,
): SaveTalents {
  let out = talents;
  for (let i = 0; i < max; i++) {
    const next = learnTalent(catalog, out, id);
    if (next === out) break;
    out = next;
  }
  return out;
}

function greedLearnList(
  catalog: TalentCatalog,
  talents: SaveTalents,
  budget: number,
  ids: readonly string[],
): SaveTalents {
  let out = talents;
  for (const id of ids) {
    while (pointsSpent(out) < budget) {
      const next = learnTalent(catalog, out, id);
      if (next === out) break;
      out = next;
    }
  }
  return out;
}

/** Spend the preset's overflow until `station`'s row gate opens. */
function openRowFor(
  catalog: TalentCatalog,
  talents: SaveTalents,
  station: number,
  budget: number,
  filler: readonly string[],
): SaveTalents {
  let out = talents;
  for (const spare of filler) {
    if (rowUnlocked(catalog, out, station)) break;
    if (pointsSpent(out) >= budget) break;
    const step = learnTalent(catalog, out, spare);
    if (step !== out) out = step;
  }
  return out;
}

/**
 * Spend the preset's overflow until the station-III pick is legal. The row
 * gates are global, so the fixed opener can leave the pick's row closed (7
 * vigils against a gate of 10); open it from the preset's own overflow before
 * the rest of that list takes the budget.
 */
function openGateFor(
  catalog: TalentCatalog,
  talents: SaveTalents,
  id: string,
  budget: number,
  ids: readonly string[],
): SaveTalents {
  let out = talents;
  for (const next of ids) {
    while (pointsSpent(out) < budget && !canLearn(catalog, out, id)) {
      const learned = learnTalent(catalog, out, next);
      if (learned === out) break;
      out = learned;
    }
    if (canLearn(catalog, out, id) || pointsSpent(out) >= budget) break;
  }
  return out;
}

function spillFromSaveRanks(
  catalog: TalentCatalog,
  talents: SaveTalents,
  source: SaveTalents,
  budget: number,
  filler: readonly string[],
): SaveTalents {
  const caster = catalog.trees.find((t) => t.id === "bonechoir");
  const casterIds = new Set(caster?.nodes.map((n) => n.id) ?? []);
  const picks: RankPick[] = catalog.trees.flatMap((tree, treeIndex) =>
    tree.nodes
      .filter((n) => !casterIds.has(n.id))
      .flatMap((n) =>
        Array.from({ length: source.ranks[n.id] ?? 0 }, () => ({
          tree: treeIndex,
          station: n.station,
          id: n.id,
        })),
      ),
  );
  picks.sort((a, b) => a.station - b.station || a.tree - b.tree);
  let out = talents;
  // One rank per entry: the list already carries the save's rank count, so a
  // node is re-placed as often as the save held it. Learning it to its max
  // instead would starve the deeper stations of the same save. A rank whose
  // row is still shut spends the preset's overflow until the row opens, so a
  // deeper save rank is not lost to a gate the save itself had passed.
  for (const { id, station } of picks) {
    if (pointsSpent(out) >= budget) break;
    if (!rowUnlocked(catalog, out, station)) {
      out = openRowFor(catalog, out, station, budget, filler);
    }
    const next = learnTalent(catalog, out, id);
    if (next !== out) out = next;
  }
  return out;
}

/** Spend any remaining vigils on shallow legal nodes (deterministic). */
function spendRemainder(
  catalog: TalentCatalog,
  talents: SaveTalents,
  budget: number,
): SaveTalents {
  const picks: RankPick[] = catalog.trees.flatMap((tree, treeIndex) =>
    tree.nodes.map((n) => ({
      tree: treeIndex,
      station: n.station,
      id: n.id,
    })),
  );
  picks.sort(
    (a, b) =>
      a.station - b.station || a.tree - b.tree || a.id.localeCompare(b.id),
  );
  let out = talents;
  for (const { id } of picks) {
    while (pointsSpent(out) < budget) {
      const next = learnTalent(catalog, out, id);
      if (next === out) break;
      out = next;
    }
    if (pointsSpent(out) >= budget) break;
  }
  return out;
}

/**
 * Rebuild talents for a school fight: fixed Bone Choir opener, then a preset
 * overflow path. Spends the same vigils as the source save (`ranks` sum or
 * `earned`, whichever is larger).
 */
export function schoolTalents(
  catalog: TalentCatalog,
  talents: SaveTalents,
  _school: School,
  presetId: SchoolTalentPresetId = DEFAULT_SCHOOL_TALENT_PRESET,
): SaveTalents {
  const preset = schoolTalentPreset(presetId);
  const budget = schoolTalentBudget(talents);
  let out: SaveTalents = { ranks: {}, earned: budget };
  for (const [id, max] of OPENER) {
    out = learnUpTo(catalog, out, id, max);
  }
  out = learnUpTo(catalog, out, preset.tier3, 1);
  if (!out.ranks[preset.tier3]) {
    out = openGateFor(catalog, out, preset.tier3, budget, preset.overflow);
    out = learnUpTo(catalog, out, preset.tier3, 1);
  }
  if (preset.spillFromSave) {
    out = spillFromSaveRanks(catalog, out, talents, budget, preset.overflow);
  }
  out = greedLearnList(catalog, out, budget, preset.overflow);
  out = spendRemainder(catalog, out, budget);
  const ranks = clampTalentRanks(catalog, out.ranks);
  if (!talentsLegal(catalog, ranks)) {
    return {
      ...talents,
      ranks: dropIllegal(catalog, ranks),
      earned: talents.earned,
    };
  }
  return { ...talents, ranks, earned: budget };
}

/** Drop ranks from the deepest station until the tree is legal again. */
function dropIllegal(
  catalog: TalentCatalog,
  ranks: Record<string, number>,
): Record<string, number> {
  const out = clampTalentRanks(catalog, ranks);
  const stationOf = new Map(
    catalog.trees.flatMap((tree) =>
      tree.nodes.map((n) => [n.id, n.station] as const),
    ),
  );
  while (!talentsLegal(catalog, out)) {
    const deepest = Object.keys(out)
      .filter((id) => (out[id] ?? 0) > 0 && stationOf.has(id))
      .sort((a, b) => stationOf.get(b)! - stationOf.get(a)!)[0];
    if (!deepest) break;
    out[deepest] = (out[deepest] ?? 0) - 1;
    if (out[deepest] === 0) delete out[deepest];
  }
  return out;
}

type SchoolSaveInput = {
  gear: SaveGear;
  talents: SaveTalents;
  spellBar: SaveSpellBar;
};

/** The save rebuilt as a `school` build (gear, talents, bar). */
export function schoolSave<T extends SchoolSaveInput>(
  catalog: GearCatalog,
  talentCatalog: TalentCatalog,
  save: T,
  school: School,
  talentPreset: SchoolTalentPresetId = DEFAULT_SCHOOL_TALENT_PRESET,
): T {
  const slots = save.spellBar.slots;
  const bar = elementBar(
    slots.filter((s): s is SpellId => !!s),
    SCHOOLS[school].bar,
    slots.length,
  );
  const padded = [
    ...bar,
    ...Array(Math.max(0, slots.length - bar.length)).fill(""),
  ] as SpellId[];
  return {
    ...save,
    gear: schoolGear(catalog, save.gear, school),
    talents: schoolTalents(talentCatalog, save.talents, school, talentPreset),
    spellBar: withSpellBarSlots(save.spellBar, padded),
  };
}
