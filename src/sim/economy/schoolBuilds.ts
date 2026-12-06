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
import { clampTalentRanks, talentsLegal } from "../../talents/talentLogic";
import type { TalentCatalog, SaveTalents } from "../../talents/talentTypes";
import { type ElementBar, elementBar } from "./spellBars";
import { withSpellBarSlots } from "./perturb";

/**
 * School-specialised versions of a save for the real-fight harness
 * (`npm run sim:fights -- --schools fire,frost,lightning`). Each build keeps
 * the save's items (base, rarity, item level, affix count) and its total
 * talent points, so builds stay comparable with the save they come from:
 *
 * - Gear: defensive affixes (Sturdy, Vital, of Speed), crit affixes
 *   (Precise, of Ruin), affixes already in
 *   the school's pool (re-keyed to its spells) and uniques stay. Every
 *   other affix becomes the school's first legal pick for its
 *   position (prefix: element damage, then Arcane spell power; suffix:
 *   of Mastery on the school's spells and of Quickening for the school, then the school's
 *   weapon proc), rolled at the same point of the new affix's tier for the
 *   item level as the old roll. With no legal unused pick the old affix
 *   stays, so no item carries an affix twice.
 * - Talents: Bone Choir first (Grave Touch 2, Ossuary 2, Choir Initiate 1,
 *   Cold Hands 2, the school's station-3 node, The Choir 1); points left over
 *   keep the save's other talents, dropping the deepest stations first.
 * - Bar: the school's element bar (spellBars.ELEMENT_BARS).
 */
export type School = "fire" | "frost" | "lightning";

type SchoolSpec = {
  bar: ElementBar;
  prefixes: string[];
  suffixes: string[];
  /** Spells for of Mastery, used in turn. Quickening covers the whole school. */
  mastery: SpellId[];
  /** Caster tree's tier-3 pick (pick one). Every school takes Dirge. */
  tier3: string;
};

export const SCHOOLS: Record<School, SchoolSpec> = {
  fire: {
    bar: "fire",
    prefixes: ["fiery", "arcane"],
    suffixes: ["of_mastery", "of_quickening", "of_embers"],
    mastery: ["cone_of_fire", "flamestrike", "combustion", "fire_nova"],
    tier3: "dirge",
  },
  frost: {
    bar: "frost",
    prefixes: ["icy", "arcane"],
    suffixes: ["of_quickening", "of_mastery", "of_frost"],
    mastery: ["blizzard"],
    tier3: "dirge",
  },
  lightning: {
    bar: "lightning",
    prefixes: ["shocking", "arcane"],
    suffixes: ["of_mastery", "of_quickening", "of_thunder"],
    mastery: ["chain_lightning", "lightning_bolt"],
    tier3: "dirge",
  },
};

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
  // Kept and already-school affixes stay; nothing is picked twice.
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

type Rank = { tree: number; station: number; id: string };

export function schoolTalents(
  catalog: TalentCatalog,
  talents: SaveTalents,
  school: School,
): SaveTalents {
  let left = Object.values(talents.ranks).reduce((a, b) => a + b, 0);
  // The caster school spends in Bone Choir (spell power, frost, cooldowns).
  const caster = catalog.trees.find((t) => t.id === "bonechoir");
  const path: [string, number][] = [
    ["grave_touch", 2],
    ["ossuary", 2],
    ["choir_initiate", 1],
    ["cold_hands", 2],
    [SCHOOLS[school].tier3, 1],
    ["the_choir", 1],
  ];
  const ranks: Record<string, number> = {};
  for (const [id, max] of path) {
    const n = Math.min(max, left);
    if (n > 0) ranks[id] = n;
    left -= n;
  }
  const casterIds = new Set(caster?.nodes.map((n) => n.id) ?? []);
  const others: Rank[] = catalog.trees.flatMap((tree, t) =>
    tree.nodes
      .filter((n) => !casterIds.has(n.id))
      .flatMap((n) =>
        Array.from({ length: talents.ranks[n.id] ?? 0 }, () => ({
          tree: t,
          station: n.station,
          id: n.id,
        })),
      ),
  );
  // Shallow stations first, so trimming drops the deepest nodes.
  others.sort((a, b) => a.station - b.station || a.tree - b.tree);
  for (const r of others.slice(0, Math.max(0, left))) {
    ranks[r.id] = (ranks[r.id] ?? 0) + 1;
  }
  return { ...talents, ranks: dropIllegal(catalog, ranks) };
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
  // normalizeSave loads pages[activePage], not the mirrored slots alone (see
  // perturb.withSpellBarSlots); fight replays reload the save through Town.
  return {
    ...save,
    gear: schoolGear(catalog, save.gear, school),
    talents: schoolTalents(talentCatalog, save.talents, school),
    spellBar: withSpellBarSlots(save.spellBar, padded),
  };
}
