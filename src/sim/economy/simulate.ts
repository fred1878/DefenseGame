import { YARD_BUILDING_ID } from "../../structures/structureEconomy";
import { createNewSave, prepareDefenseNight } from "../../core/save/GameState";
import type { SaveGame } from "../../core/save/saveTypes";
import { consumableCount } from "../../gear/consumables";
import type { ConsumableKind } from "../../gear/consumableTypes";
import {
  EQUIP_SLOTS,
  RARITY_IDS,
  type EquipSlot,
  type RarityId,
  type SaveGear,
  type StatBonus,
} from "../../gear/gearTypes";
import {
  addItem,
  bagItems,
  equipItem,
  ownedUniqueIds,
  removeItem,
} from "../../gear/inventory";
import { equipSlotsForType, type ItemDraft } from "../../gear/itemGen";
import { resolveItem, sellValue } from "../../gear/itemStats";
import { rollNightDrops } from "../../gear/loot";
import { resolveCampaignNightEnd } from "../../gear/nightLootSummary";
import { createRng, type Rng } from "../../core/rng";
import {
  requestMatches,
  requestMatchesInBag,
  requestPayout,
} from "../../gear/buyRequests";
import {
  buyOffer,
  ensureShopStock,
  fillTraderRequest,
  offerPrice,
  rerollTrader,
  SHOP_IDS,
  shopLevel,
  shopOffers,
  traderAt,
  traderGearCategoryShares,
  type ShopContext,
  type ShopId,
} from "../../gear/shops";
import { upgradeShop, upgradeWall } from "../../systems/townBuildingMenu";
import { playAdventurerDay } from "../../systems/adventurerDay";
import {
  consumableBoost,
  DEFAULT_POWER_MODEL,
  nightPressure,
  playerPower,
  type ConsumableBoost,
  type NightPressure,
  type PlayerPower,
  type PowerModel,
} from "./power";
import {
  applyFortifyBuy,
  fortifyCandidates,
  nightRepairGold,
  structureBoost,
  type FortifyBuy,
  type FortState,
} from "./structurePower";
import { resolveNightStages, type NightOutcome } from "./stages";
import type { NightDifficulty, SimData } from "./simData";
import { wallDefensePower, type WallDefensePower } from "./wallDefensePower";
import { talentBonus } from "../../talents/talentEffects";
import { canLearn, learnTalent } from "../../talents/talentLearning";
import {
  talentAbilities,
  type TalentAbilities,
} from "../../talents/talentAbilities";
import { pointsAvailable, talentRank } from "../../talents/talentRanks";
import type { SaveTalents, TalentCatalog } from "../../talents/talentTypes";
import { spellById, type SpellId } from "../../content/spells";
import { SPELL_BAR } from "../../config";
import { autoCastOrder, isFillerSpell } from "./spellBars";

export const STRATEGY_IDS = [
  "walls-first",
  "gear-first",
  "balanced",
  "potion-hoarder",
  "no-spend",
  "melee-dps",
  "ranged",
  "spell-caster",
  "fire-caster",
  "frost-caster",
  "lightning-caster",
  "kairos",
  "blade",
  "destruction",
  "wager",
  "survivor",
  "survivor-gear",
  "survivor-walls",
  "survivor-caster",
  "tank",
  "sustain",
  "wall-turtle",
  "shop-investor",
  "reroller",
  "saver",
  "lookahead",
  "adaptive",
  "request-flipper",
  "hybrid",
  "fortifier",
  "adventurer",
] as const;
export type StrategyId = (typeof STRATEGY_IDS)[number];

/**
 * Kairos sweep: one profile per axis of the build — spend plan, gear focus,
 * spell bar and talent order — around the `kairos` profile below. Opt-in
 * through `--strategy kairos-sweep`; the variants are not in `STRATEGY_IDS`,
 * so `all` and the band roster keep the strategies they were fitted for.
 */
export const KAIROS_SWEEP_IDS = [
  "kairos-walls",
  "kairos-gear",
  "kairos-investor",
  "kairos-hybrid",
  "kairos-reroll",
  "kairos-saver",
  "kairos-fort",
  "kairos-frugal",
  "kairos-ehp",
  "kairos-spell",
  "kairos-melee",
  "kairos-sustain",
  "kairos-adaptive",
  "kairos-lookahead",
  "kairos-fire",
  "kairos-lightning",
  "kairos-frostbolt",
  "kairos-mixed",
  "kairos-nobar",
  "kairos-nobomb",
  "kairos-spill-bone",
  "kairos-spill-blade",
  "kairos-after-bone",
  "kairos-after-blade",
  "kairos-blade-gear",
  "kairos-blade-investor",
  "kairos-blade-fort",
  "kairos-blade-walls",
  "kairos-blade-hybrid",
  "kairos-blade-lookahead",
  "kairos-blade-fire",
  "kairos-blade-nobomb",
  "kairos-bone-gear",
  "kairos-bone-investor",
] as const;
export type KairosSweepId = (typeof KAIROS_SWEEP_IDS)[number];

/**
 * Tree-order sweep: Blade first and Bone Choir first, each followed by every
 * other tree, so the Kairos result ("a second tree first, Kairos with what is
 * left") can be checked against the same order with a different second tree.
 * Opt-in through `--strategy order-sweep`, like the Kairos sweep.
 */
export const ORDER_SWEEP_IDS = [
  "order-blade-kairos",
  "order-blade-bone",
  "order-blade-destruction",
  "order-blade-wager",
  "order-blade-survivor",
  "order-blade-defender",
  "order-bone-kairos",
  "order-bone-blade",
  "order-bone-destruction",
  "order-bone-wager",
  "order-bone-survivor",
  "order-bone-defender",
  "order-blade-kairos-investor",
  "order-blade-bone-investor",
  "order-blade-destruction-investor",
  "order-blade-wager-investor",
  "order-blade-survivor-investor",
  "order-blade-defender-investor",
  "order-bone-kairos-investor",
  "order-bone-blade-investor",
  "order-bone-destruction-investor",
  "order-bone-wager-investor",
  "order-bone-survivor-investor",
  "order-bone-defender-investor",
] as const;
export type OrderSweepId = (typeof ORDER_SWEEP_IDS)[number];
/**
 * Pact builds: one profile per pact that no roster profile can reach, because
 * a roster profile spends every point in one tree and a pact needs two. Opt-in
 * through `--strategy`, so `all` and the band roster keep their strategies.
 */
export const PACT_IDS = ["wager-survivor"] as const;
export type PactId = (typeof PACT_IDS)[number];
/** A strategy a run can play: a roster strategy, or an opt-in variant. */
export type AnyStrategyId = StrategyId | KairosSweepId | OrderSweepId | PactId;

export const STRATEGY_LABELS: Record<AnyStrategyId, string> = {
  "walls-first": "Walls first, then gear; spare gold into shop upgrades",
  "gear-first": "Gear first, then walls; spare gold into shop upgrades",
  balanced:
    "Best upgrade per gold (walls + gear); spare gold into shop upgrades",
  "potion-hoarder": "Fill potions/bombs, then best upgrade per gold",
  "no-spend": "Never buy (drops only)",
  "melee-dps":
    "Balanced, but gear picks favour melee DPS (weapon, attack speed)",
  ranged: "Balanced, but gear picks favour ranged DPS",
  "spell-caster":
    "Balanced, but gear picks favour spell power / element boosts",
  "fire-caster":
    "Balanced, fire bar and Bone Choir, gear picks favour spell DPS",
  "frost-caster":
    "Balanced, frost bar and Bone Choir, gear picks favour spell DPS",
  "lightning-caster":
    "Balanced, lightning bar and Bone Choir, gear picks favour spell DPS",
  kairos: "Balanced, spending talent points in Kairos (time and control)",
  blade: "Balanced, spending talent points in Blade (melee)",
  destruction:
    "Balanced, spending talent points in Destruction (fire and blasts)",
  wager: "Balanced, spending talent points in Wager (crits and the coin)",
  "wager-survivor":
    "Balanced, Wager and Survivor points kept level so the All In pact turns on",
  survivor:
    "Balanced, spending talent points in Survivor; gear and talents scored by the night's defence ratio",
  "survivor-gear": "Survivor, gear first; scored by the night's defence ratio",
  "survivor-walls":
    "Survivor, walls first; scored by the night's defence ratio",
  "survivor-caster":
    "Survivor on a frost bar, scored by the night's defence ratio",
  tank: "Balanced, but gear picks favour effective HP (armour, HP)",
  sustain: "Balanced, but gear picks favour lifesteal",
  "wall-turtle": "Walls first, then armour/HP gear",
  "shop-investor": "Shop upgrades first (cheapest level), then balanced",
  reroller:
    "Trader upgrade first, balanced, then rerolls trader stock (≤3/day)",
  saver: "Balanced, but only buys rare-or-better gear; hoards for quality",
  lookahead: "Balanced, weighing this night and the next when picking upgrades",
  adaptive:
    "Balanced, chasing whichever of offence / defence is currently behind",
  "request-flipper":
    "Balanced, then buys shop items that fill a trader buy request at a profit",
  hybrid:
    "Walls to level 5, then best-per-gold, then shop levels and trader rerolls",
  fortifier:
    "Balanced, plus the Yard and best-per-gold structures (35% of gold from night 3)",
  adventurer: "Balanced, and spends each calendar day on ready town activities",
  "kairos-walls": "Kairos: walls first, then gear, frost bar, bombs",
  "kairos-gear": "Kairos: gear first, then walls, frost bar, bombs",
  "kairos-investor": "Kairos: shop levels first, then balanced",
  "kairos-hybrid": "Kairos: walls to 5, best per gold, shops and rerolls",
  "kairos-reroll": "Kairos: trader rerolls (≤3/day) on top of balanced",
  "kairos-saver": "Kairos: rare-or-better gear only, hoards for quality",
  "kairos-fort": "Kairos: balanced plus Yard and structures (35% of gold)",
  "kairos-frugal": "Kairos: never buys (drops only), talents still learned",
  "kairos-ehp": "Kairos: gear scored by effective HP",
  "kairos-spell": "Kairos: gear scored by spell DPS",
  "kairos-melee": "Kairos: gear scored by melee DPS",
  "kairos-sustain": "Kairos: gear scored by lifesteal",
  "kairos-adaptive": "Kairos: gear chases whichever ratio is behind",
  "kairos-lookahead": "Kairos: scores upgrades on this night and the next",
  "kairos-fire": "Kairos: fire/blast bar instead of frost",
  "kairos-lightning": "Kairos: lightning bar instead of frost",
  "kairos-frostbolt": "Kairos: frost bar with an ice-bolt filler (no blizzard)",
  "kairos-mixed": "Kairos: frost control plus fire novas on one bar",
  "kairos-nobar": "Kairos: starting spell bar (no frost bar)",
  "kairos-nobomb": "Kairos: frost bar, no bombs carried",
  "kairos-spill-bone": "Kairos first, then Bone Choir",
  "kairos-spill-blade": "Kairos first, then Blade",
  "kairos-after-bone": "Bone Choir first, then Kairos",
  "kairos-after-blade": "Blade first, then Kairos",
  "kairos-blade-gear": "Blade then Kairos, gear first",
  "kairos-blade-investor": "Blade then Kairos, shop levels first",
  "kairos-blade-fort": "Blade then Kairos, plus structures",
  "kairos-blade-walls": "Blade then Kairos, walls first",
  "kairos-blade-hybrid": "Blade then Kairos, hybrid spending",
  "kairos-blade-lookahead": "Blade then Kairos, looks one night ahead",
  "kairos-blade-fire": "Blade then Kairos on the fire bar",
  "kairos-blade-nobomb": "Blade then Kairos, no bombs carried",
  "kairos-bone-gear": "Bone Choir then Kairos, gear first",
  "kairos-bone-investor": "Bone Choir then Kairos, shop levels first",
  "order-blade-kairos": "Blade then Kairos (frost bar, bombs)",
  "order-bone-kairos": "Bone Choir then Kairos (frost bar, bombs)",
  "order-blade-bone": "Blade then Bone Choir (frost bar)",
  "order-blade-destruction": "Blade then Destruction (fire bar, bombs)",
  "order-blade-wager": "Blade then Wager",
  "order-blade-survivor": "Blade then Survivor",
  "order-blade-defender": "Blade then Defender",
  "order-bone-blade": "Bone Choir then Blade (frost bar)",
  "order-bone-destruction": "Bone Choir then Destruction (fire bar, bombs)",
  "order-bone-wager": "Bone Choir then Wager (frost bar)",
  "order-bone-survivor": "Bone Choir then Survivor (frost bar)",
  "order-bone-defender": "Bone Choir then Defender (frost bar)",
  "order-blade-kairos-investor": "Blade then Kairos, shop levels first",
  "order-bone-kairos-investor": "Bone Choir then Kairos, shop levels first",
  "order-blade-bone-investor": "Blade then Bone Choir, shop levels first",
  "order-blade-destruction-investor":
    "Blade then Destruction, shop levels first",
  "order-blade-wager-investor": "Blade then Wager, shop levels first",
  "order-blade-survivor-investor": "Blade then Survivor, shop levels first",
  "order-blade-defender-investor": "Blade then Defender, shop levels first",
  "order-bone-blade-investor": "Bone Choir then Blade, shop levels first",
  "order-bone-destruction-investor":
    "Bone Choir then Destruction, shop levels first",
  "order-bone-wager-investor": "Bone Choir then Wager, shop levels first",
  "order-bone-survivor-investor": "Bone Choir then Survivor, shop levels first",
  "order-bone-defender-investor": "Bone Choir then Defender, shop levels first",
};

type SpendPlan =
  | "walls-first"
  | "gear-first"
  | "balanced"
  | "potions"
  | "none"
  | "investor"
  | "reroller"
  | "hybrid";

export type Profile = {
  plan: SpendPlan;
  /** Gear focus metric; gear score = power ratio × (metric / metric with no gear). */
  focus?: (p: PlayerPower, pressure: NightPressure) => number;
  /** Put gold left after the plan into shop upgrades. */
  spareToShops: boolean;
  /**
   * Talent branch ids to fill in order (best-scoring learnable node inside the
   * first branch with one); unset = best-scoring node anywhere in the tree.
   */
  talentBranches?: string[];
  /**
   * Fill each listed tree to the last station gate before the next branch
   * gets a point, and stop when they are all full. Without it a first tree
   * with open nodes absorbs every point, so the branch order never matters.
   */
  talentTreeCap?: boolean;
  /**
   * Give each point to the listed tree with the fewest ranks, so both trees
   * reach a pact's gates (pact ranks need spend in both). Overrides
   * `talentTreeCap`.
   */
  talentAlternate?: boolean;
  /** Only buy gear at or above this rarity (a saver hoards for quality). */
  minRarity?: RarityId;
  /** Weigh the next N nights' difficulty as well as the coming one. */
  lookahead?: number;
  /** Buy shop items that match a trader buy request when it turns a profit. */
  flipRequests?: boolean;
  /** Spells this profile puts on the bar (default: the starting bar). */
  bar?: readonly SpellId[];
  /** Drop all weapon/melee damage from this profile's power (spell-only builds). */
  noMelee?: boolean;
  /** Fill the bomb stacks before spending the rest on gear (bomb builds). */
  fillBombs?: boolean;
  /** Fortify: the share of gold the policy may spend on structures per town visit. */
  fortifyShare?: number;
};

/** Trees a profile with no `talentBranches` of its own spends in (see
 * `talentCandidates`): the two physical core trees. The other trees are opt-in
 * through `talentBranches` (the spell-caster takes Bone Choir, the kairos
 * profile takes Kairos), so the generic profiles keep the builds they are
 * named for. Defender holds the old ranged nodes, so it takes Marksman's place
 * here. */
export const CORE_TREES = ["blade", "defender"] as const;

/** Fire bar: Destruction's blast and burn spells, with the fire-bolt filler. */
const DESTRUCTION_BAR: readonly SpellId[] = [
  "fire_nova",
  "flamestrike",
  "combustion",
  "cone_of_fire",
  "arc_bomb",
  "fire_bolt",
  "shadow_bolt",
];

/**
 * Frost bar for Kairos: slows, roots and stuns give Winds of Change and Time
 * Well a spell source, and blizzard (1.5 s cooldown, 4 s channel) is the
 * filler so the bar keeps casting.
 */
const FROST_BAR: readonly SpellId[] = [
  "frost_nova",
  "deep_freeze",
  "cone_of_cold",
  "blizzard",
  "shadow_bolt",
];

/**
 * Kairos opens on Shadowform, then the frost control bar. Auto-cast order
 * puts the 15s buff first. Ice wall is never on a sim bar.
 */
const KAIROS_BAR: readonly SpellId[] = ["shadowform", ...FROST_BAR];

/** Fire bar for the Kairos sweep: the area blasts, with the fire-bolt filler. */
const FIRE_BAR: readonly SpellId[] = [
  "cone_of_fire",
  "flamestrike",
  "combustion",
  "arc_bomb",
  "fire_nova",
  "fire_bolt",
  "shadow_bolt",
];

/** Frost control with an ice-bolt filler: single-target chip instead of blizzard. */
const FROST_BOLT_BAR: readonly SpellId[] = [
  "frost_nova",
  "deep_freeze",
  "cone_of_cold",
  "ice_bolt",
  "shadow_bolt",
];

/** Mixed bar: frost control beside the fire novas and fire-bolt filler. */
const MIXED_BAR: readonly SpellId[] = [
  "fire_nova",
  "frost_nova",
  "deep_freeze",
  "cone_of_cold",
  "flamestrike",
  "fire_bolt",
  "shadow_bolt",
];

/**
 * Lightning bar: chain lightning for packs, lightning bolt on cooldown and
 * fire bolt as the filler (the catalog has no lightning filler).
 */
const LIGHTNING_BAR: readonly SpellId[] = [
  "chain_lightning",
  "lightning_bolt",
  "fire_bolt",
  "shadow_bolt",
];

/** Heals every caster bar carries: the fight bot stops to cast them when hurt. */
const BAR_HEALS: readonly SpellId[] = ["heal", "flash_heal"];

/**
 * A profile's bar as the save holds it: its spells plus the heals, in
 * auto-cast order (cooldown spells longest first, one filler last), cut to
 * the bar's slot count. Undefined keeps the starting bar.
 */
export function profileBarSlots(
  bar: readonly SpellId[] | undefined,
  slotCount: number = SPELL_BAR.slotCount,
): SpellId[] | undefined {
  if (!bar) return undefined;
  const ordered = autoCastOrder([...bar, ...BAR_HEALS]);
  const isFiller = (id: SpellId) => {
    const def = spellById(id);
    return !!def && isFillerSpell(def);
  };
  const fillers = ordered.filter(isFiller);
  const cooldowns = ordered.filter((id) => !isFiller(id));
  // Keep every filler (primary + shadow bolt for moving) that fits, and as many
  // cooldown spells as the remaining slots allow. Shadow bolt stays last.
  const fillerCount = Math.min(fillers.length, slotCount);
  const cdCount = Math.max(0, slotCount - fillerCount);
  const keptFillers = fillers.slice(-fillerCount);
  const fits = [...cooldowns.slice(0, cdCount), ...keptFillers];
  return autoCastOrder(fits);
}

/**
 * Score for the tank profiles: the night's defence ratio, which counts flat
 * mitigation (Grit, Hold the Line, Last Stand) as well as effective
 * HP. Scoring on `ehp` alone left those nodes invisible — flat reduction never
 * enters `ehp` — so a Survivor node that only adds mitigation scored as a tie
 * and talent points were spent on whatever came first.
 */
export const defenceFocus = (_p: PlayerPower, pressure: NightPressure) =>
  pressure.defenceRatio;

const BASE_PROFILES: Record<StrategyId, Profile> = {
  "walls-first": { plan: "walls-first", spareToShops: true },
  "gear-first": { plan: "gear-first", spareToShops: true },
  balanced: { plan: "balanced", spareToShops: true },
  "potion-hoarder": { plan: "potions", spareToShops: false },
  "no-spend": { plan: "none", spareToShops: false },
  "melee-dps": {
    plan: "balanced",
    focus: (p) => p.meleeDps,
    spareToShops: true,
    talentBranches: ["blade"],
  },
  ranged: {
    plan: "balanced",
    focus: (p) => p.rangedDps,
    spareToShops: true,
    talentBranches: ["defender"],
  },
  "spell-caster": {
    plan: "balanced",
    focus: (p) => p.spellMult,
    spareToShops: true,
    talentBranches: ["bonechoir"],
    bar: [
      "fire_nova",
      "flash_heal",
      "lightning_bolt",
      "heal",
      "fire_bolt",
      "shadow_bolt",
    ],
    noMelee: true,
  },
  // The three element casters run the same caster tree on different bars, so
  // the sim sees each spell build's gear and power rather than one bar for all
  // spell profiles.
  "fire-caster": {
    plan: "balanced",
    focus: (p) => p.spellDps * p.critMult,
    spareToShops: true,
    talentBranches: ["bonechoir"],
    bar: DESTRUCTION_BAR,
  },
  "frost-caster": {
    plan: "balanced",
    focus: (p) => p.spellDps * p.critMult,
    spareToShops: true,
    talentBranches: ["bonechoir"],
    bar: FROST_BAR,
  },
  "lightning-caster": {
    plan: "balanced",
    focus: (p) => p.spellDps * p.critMult,
    spareToShops: true,
    talentBranches: ["bonechoir"],
    bar: LIGHTNING_BAR,
  },
  // Kairos is the time/control tree: Shadowform plus a frost bar give the
  // tree's slow and stun synergies something to act on, and it is scored by
  // power ratio. It carries bombs so their knockback is in its score.
  kairos: {
    plan: "balanced",
    spareToShops: true,
    talentBranches: ["kairos"],
    bar: KAIROS_BAR,
    fillBombs: true,
  },
  blade: {
    plan: "balanced",
    spareToShops: true,
    talentBranches: ["blade"],
  },
  destruction: {
    plan: "balanced",
    spareToShops: true,
    talentBranches: ["destruction"],
    bar: DESTRUCTION_BAR,
    // Detonate and Fuse Cutter pay only on carried bombs.
    fillBombs: true,
  },
  // Wager is the crit tree: the coin flips on crits, so a crit-heavy build is
  // what the tree is scored on.
  wager: {
    plan: "balanced",
    spareToShops: true,
    talentBranches: ["wager"],
  },
  // Survivor is armour, HP and flat mitigation: a tank that spends there, and
  // is scored on the night's defence ratio so every mitigation node counts.
  survivor: {
    plan: "balanced",
    focus: defenceFocus,
    spareToShops: true,
    talentBranches: ["survivor"],
  },
  // The refit's defence variation: the same tank on three spend plans, so the
  // sample has nights won by armour, flat mitigation and healing as well as by
  // damage, and the power-ratio exponents can be identified.
  "survivor-gear": {
    plan: "gear-first",
    focus: defenceFocus,
    spareToShops: true,
    talentBranches: ["survivor"],
  },
  "survivor-walls": {
    plan: "walls-first",
    focus: defenceFocus,
    spareToShops: true,
    talentBranches: ["survivor"],
  },
  "survivor-caster": {
    plan: "balanced",
    focus: defenceFocus,
    spareToShops: true,
    talentBranches: ["survivor"],
    bar: FROST_BAR,
  },
  tank: {
    plan: "balanced",
    focus: (p) => p.ehp,
    spareToShops: true,
    talentBranches: ["blade"],
  },
  sustain: {
    plan: "balanced",
    focus: (p) => 1 + p.lifestealPct / 10,
    spareToShops: true,
    talentBranches: ["blade"],
  },
  "wall-turtle": {
    plan: "walls-first",
    focus: (p) => p.ehp,
    spareToShops: false,
    talentBranches: ["blade"],
  },
  "shop-investor": { plan: "investor", spareToShops: true },
  reroller: { plan: "reroller", spareToShops: true },
  saver: { plan: "balanced", spareToShops: true, minRarity: "rare" },
  lookahead: { plan: "balanced", spareToShops: true, lookahead: 1 },
  adaptive: {
    plan: "balanced",
    spareToShops: true,
    focus: (p, pressure) =>
      pressure.defenceRatio < pressure.offenceRatio ? p.ehp : p.offenceDps,
  },
  "request-flipper": {
    plan: "balanced",
    spareToShops: true,
    flipRequests: true,
  },
  hybrid: { plan: "hybrid", spareToShops: true },
  fortifier: { plan: "balanced", spareToShops: true, fortifyShare: 0.35 },
  adventurer: { plan: "balanced", spareToShops: true },
};

/** The kairos profile every sweep variant starts from and deviates from in one field. */
const KAIROS_BASE: Profile = {
  plan: "balanced",
  spareToShops: true,
  talentBranches: ["kairos"],
  bar: KAIROS_BAR,
  fillBombs: true,
};

/** Blade first, then Kairos with what is left (the sweep's best order). */
const KAIROS_BLADE: Profile = {
  ...KAIROS_BASE,
  talentBranches: ["blade", "kairos"],
};

/** Bone Choir first, then Kairos. */
const KAIROS_BONE: Profile = {
  ...KAIROS_BASE,
  talentBranches: ["bonechoir", "kairos"],
};

/**
 * Kairos sweep variants: each changes one axis of the kairos build so a single
 * run says whether the problem is the spend plan, the gear picks, the bar or
 * the talent order (see `--strategy kairos-sweep`).
 */
const SWEEP_PROFILES: Record<KairosSweepId, Profile> = {
  // Spend plan.
  "kairos-walls": { ...KAIROS_BASE, plan: "walls-first" },
  "kairos-gear": { ...KAIROS_BASE, plan: "gear-first" },
  "kairos-investor": { ...KAIROS_BASE, plan: "investor" },
  "kairos-hybrid": { ...KAIROS_BASE, plan: "hybrid" },
  "kairos-reroll": { ...KAIROS_BASE, plan: "reroller" },
  "kairos-saver": { ...KAIROS_BASE, minRarity: "rare" },
  "kairos-fort": { ...KAIROS_BASE, fortifyShare: 0.35 },
  "kairos-frugal": { ...KAIROS_BASE, plan: "none", spareToShops: false },
  // Gear focus: what the picker chases while the plan stays balanced.
  "kairos-ehp": { ...KAIROS_BASE, focus: (p) => p.ehp },
  "kairos-spell": { ...KAIROS_BASE, focus: (p) => p.spellDps * p.critMult },
  "kairos-melee": { ...KAIROS_BASE, focus: (p) => p.meleeDps },
  "kairos-sustain": { ...KAIROS_BASE, focus: (p) => 1 + p.lifestealPct / 10 },
  "kairos-adaptive": {
    ...KAIROS_BASE,
    focus: (p, pressure) =>
      pressure.defenceRatio < pressure.offenceRatio ? p.ehp : p.offenceDps,
  },
  "kairos-lookahead": { ...KAIROS_BASE, lookahead: 1 },
  // Spell bar: the same tree on other elements, and the frost spells with a
  // different filler.
  "kairos-fire": { ...KAIROS_BASE, bar: FIRE_BAR },
  "kairos-lightning": { ...KAIROS_BASE, bar: LIGHTNING_BAR },
  "kairos-frostbolt": { ...KAIROS_BASE, bar: FROST_BOLT_BAR },
  "kairos-mixed": { ...KAIROS_BASE, bar: MIXED_BAR },
  "kairos-nobar": {
    plan: "balanced",
    spareToShops: true,
    talentBranches: ["kairos"],
    fillBombs: true,
  },
  "kairos-nobomb": { ...KAIROS_BASE, fillBombs: false },
  // Talent order: Kairos first then spilling elsewhere, or the other tree
  // first and Kairos with whatever is left.
  "kairos-spill-bone": {
    ...KAIROS_BASE,
    talentBranches: ["kairos", "bonechoir"],
  },
  "kairos-spill-blade": {
    ...KAIROS_BASE,
    talentBranches: ["kairos", "blade"],
  },
  "kairos-after-bone": {
    ...KAIROS_BASE,
    talentBranches: ["bonechoir", "kairos"],
  },
  "kairos-after-blade": {
    ...KAIROS_BASE,
    talentBranches: ["blade", "kairos"],
  },
  // Second round: the two levers that worked (another tree first, and a spend
  // plan that turns gold into power) combined, to find the ceiling.
  "kairos-blade-gear": { ...KAIROS_BLADE, plan: "gear-first" },
  "kairos-blade-investor": { ...KAIROS_BLADE, plan: "investor" },
  "kairos-blade-fort": { ...KAIROS_BLADE, fortifyShare: 0.35 },
  "kairos-blade-walls": { ...KAIROS_BLADE, plan: "walls-first" },
  "kairos-blade-hybrid": { ...KAIROS_BLADE, plan: "hybrid" },
  "kairos-blade-lookahead": { ...KAIROS_BLADE, lookahead: 1 },
  "kairos-blade-fire": { ...KAIROS_BLADE, bar: FIRE_BAR },
  "kairos-blade-nobomb": { ...KAIROS_BLADE, fillBombs: false },
  "kairos-bone-gear": { ...KAIROS_BONE, plan: "gear-first" },
  "kairos-bone-investor": { ...KAIROS_BONE, plan: "investor" },
};

/** Blade first: weapon-only tree, so no bar of its own. */
const ORDER_BLADE: Profile = {
  plan: "balanced",
  spareToShops: true,
  talentBranches: ["blade"],
};

/** Bone Choir first: a frost bar so the tree's spell power has something to price. */
const ORDER_BONE: Profile = {
  plan: "balanced",
  spareToShops: true,
  talentBranches: ["bonechoir"],
  bar: FROST_BAR,
};

/** A base build with `branches` spent in order (first tree first). */
const orderVariant = (
  base: Profile,
  branches: string[],
  extra: Partial<Profile> = {},
): Profile => ({
  ...base,
  ...extra,
  talentTreeCap: true,
  talentBranches: branches,
});

/**
 * Tree-order variants: Blade first and Bone Choir first, each followed by every
 * other tree, with the second tree's kit (frost bar for Bone Choir, the fire /
 * blast bar and bombs for Destruction). Each pair runs on balanced spending and
 * again on shop levels first, the spend plan the Kairos sweep found best.
 */
const ORDER_PROFILES: Record<OrderSweepId, Profile> = {
  "order-blade-kairos": orderVariant(ORDER_BLADE, ["blade", "kairos"], {
    bar: KAIROS_BAR,
    fillBombs: true,
  }),
  "order-bone-kairos": orderVariant(ORDER_BONE, ["bonechoir", "kairos"], {
    bar: KAIROS_BAR,
    fillBombs: true,
  }),
  "order-blade-bone": orderVariant(ORDER_BLADE, ["blade", "bonechoir"], {
    bar: FROST_BAR,
  }),
  "order-blade-destruction": orderVariant(
    ORDER_BLADE,
    ["blade", "destruction"],
    { bar: DESTRUCTION_BAR, fillBombs: true },
  ),
  "order-blade-wager": orderVariant(ORDER_BLADE, ["blade", "wager"]),
  "order-blade-survivor": orderVariant(ORDER_BLADE, ["blade", "survivor"]),
  "order-blade-defender": orderVariant(ORDER_BLADE, ["blade", "defender"]),
  "order-bone-blade": orderVariant(ORDER_BONE, ["bonechoir", "blade"]),
  "order-bone-destruction": orderVariant(
    ORDER_BONE,
    ["bonechoir", "destruction"],
    { bar: DESTRUCTION_BAR, fillBombs: true },
  ),
  "order-bone-wager": orderVariant(ORDER_BONE, ["bonechoir", "wager"]),
  "order-bone-survivor": orderVariant(ORDER_BONE, ["bonechoir", "survivor"]),
  "order-bone-defender": orderVariant(ORDER_BONE, ["bonechoir", "defender"]),
  "order-blade-kairos-investor": orderVariant(
    ORDER_BLADE,
    ["blade", "kairos"],
    { plan: "investor", bar: KAIROS_BAR, fillBombs: true },
  ),
  "order-bone-kairos-investor": orderVariant(
    ORDER_BONE,
    ["bonechoir", "kairos"],
    { plan: "investor", bar: KAIROS_BAR, fillBombs: true },
  ),
  "order-blade-bone-investor": orderVariant(
    ORDER_BLADE,
    ["blade", "bonechoir"],
    { plan: "investor", bar: FROST_BAR },
  ),
  "order-blade-destruction-investor": orderVariant(
    ORDER_BLADE,
    ["blade", "destruction"],
    { plan: "investor", bar: DESTRUCTION_BAR, fillBombs: true },
  ),
  "order-blade-wager-investor": orderVariant(ORDER_BLADE, ["blade", "wager"], {
    plan: "investor",
  }),
  "order-blade-survivor-investor": orderVariant(
    ORDER_BLADE,
    ["blade", "survivor"],
    { plan: "investor" },
  ),
  "order-blade-defender-investor": orderVariant(
    ORDER_BLADE,
    ["blade", "defender"],
    { plan: "investor" },
  ),
  "order-bone-blade-investor": orderVariant(
    ORDER_BONE,
    ["bonechoir", "blade"],
    {
      plan: "investor",
    },
  ),
  "order-bone-destruction-investor": orderVariant(
    ORDER_BONE,
    ["bonechoir", "destruction"],
    { plan: "investor", bar: DESTRUCTION_BAR, fillBombs: true },
  ),
  "order-bone-wager-investor": orderVariant(
    ORDER_BONE,
    ["bonechoir", "wager"],
    {
      plan: "investor",
    },
  ),
  "order-bone-survivor-investor": orderVariant(
    ORDER_BONE,
    ["bonechoir", "survivor"],
    { plan: "investor" },
  ),
  "order-bone-defender-investor": orderVariant(
    ORDER_BONE,
    ["bonechoir", "defender"],
    { plan: "investor" },
  ),
};

/**
 * Wager + Survivor: All In's node sits in Wager and its pact pairs Wager with
 * Survivor, so the points alternate and both trees pass the pact gates.
 */
const PACT_PROFILES: Record<PactId, Profile> = {
  "wager-survivor": {
    plan: "balanced",
    spareToShops: true,
    talentBranches: ["wager", "survivor"],
    talentAlternate: true,
  },
};

export const PROFILES: Record<AnyStrategyId, Profile> = {
  ...BASE_PROFILES,
  ...SWEEP_PROFILES,
  ...ORDER_PROFILES,
  ...PACT_PROFILES,
};

/**
 * Apply a profile's `noMelee` flag to player power: drop the player's own
 * weapon and procs, keep spells and risen allies' damage.
 */
export function applyProfilePower(
  power: PlayerPower,
  noMelee: boolean,
): PlayerPower {
  if (!noMelee) return power;
  return {
    ...power,
    meleeDps: 0,
    rangedDps: 0,
    weaponDps: 0,
    procDps: 0,
    meleeBest: false,
    offenceDps: power.spellDps + power.allyDps,
  };
}

/** Whether a strategy label (suffix stripped) belongs to a spell-only profile. */
export function profileNoMelee(strategy: string): boolean {
  const base = strategy.split("/")[0] as AnyStrategyId;
  return PROFILES[base]?.noMelee === true;
}

/** Night each Yard level is bought at the earliest (level 1 is `yardUnlockNight`). */
const YARD_LEVEL_NIGHTS = [0, 6, 11];

/** Trader rerolls a reroller makes per town visit at most. */
const MAX_REROLLS_PER_DAY = 3;

/** Wall levels a hybrid buys before switching to best-per-gold. */
const HYBRID_WALL_LEVELS = 5;

// ---------- RNG streams ----------

/** Independent random streams a night draws from. */
export type NightStreams = {
  /** Night outcome (stage rolls, or the single fixed-model roll). */
  win: Rng;
  /** Loot rolls. */
  drops: Rng;
  /** Shop stock and buy requests. */
  shops: Rng;
  /** Trader rerolls. */
  rerolls: Rng;
};

export type StreamId = keyof NightStreams;

const STREAM_CODE: Record<StreamId, number> = {
  win: 1,
  drops: 2,
  shops: 3,
  rerolls: 4,
};

/** splitmix32 finaliser. */
function mix32(x: number): number {
  let h = (x + 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x21f0aaad) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x735a2d97) >>> 0;
  return (h ^ (h >>> 15)) >>> 0;
}

/**
 * Seed of one subsystem's stream for one night attempt. Streams are derived
 * from (seed, subsystem, night, attempt) rather than drawn from a shared
 * generator, so shop luck cannot shift the win rolls (and the other way
 * around) — the same seed gives every strategy the same run of night luck.
 */
export function streamSeed(
  seed: number,
  stream: StreamId,
  night: number,
  attempt: number,
): number {
  const tagged = mix32(seed ^ Math.imul(STREAM_CODE[stream], 0x27d4eb2d));
  return mix32(tagged ^ mix32(Math.imul(night, 0x165667b1) + attempt));
}

/** The four streams one night attempt draws from. */
export function nightStreams(
  seed: number,
  night: number,
  attempt: number,
): NightStreams {
  return {
    win: createRng(streamSeed(seed, "win", night, attempt)),
    drops: createRng(streamSeed(seed, "drops", night, attempt)),
    shops: createRng(streamSeed(seed, "shops", night, attempt)),
    rerolls: createRng(streamSeed(seed, "rerolls", night, attempt)),
  };
}

// ---------- options and records ----------

export type WinModel = "power" | "fixed";

export type SimOptions = {
  strategy: AnyStrategyId;
  winModel: WinModel;
  /** Win chance per night for `fixed`. */
  winRate: number;
  /** Nights to win for a finished campaign (default: every night in waves.json). */
  nights: number;
  /** Give up after this many nights played (wins + losses). */
  maxAttempts: number;
  /** Sell bag items that are not upgrades at the sell-back rate. */
  sellSurplus: boolean;
  /** Spend carried consumables when the night's win chance is below this. */
  consumableUseBelow: number;
  /** Spend talent points each town phase (false = never learn talents). */
  talents: boolean;
  model: PowerModel;
  /**
   * Called before each night is resolved with the save the night starts from
   * (win-model validation exports these and replays them in the real game).
   */
  onNightStart?: (save: SaveGame, pressure: NightPressure) => void;
};

export function defaultSimOptions(data: SimData): SimOptions {
  return {
    strategy: "balanced",
    winModel: "power",
    winRate: 0.85,
    nights: data.nights.length,
    maxAttempts: data.nights.length * 4,
    sellSurplus: true,
    consumableUseBelow: 0.75,
    talents: true,
    model: DEFAULT_POWER_MODEL,
  };
}

export type RarityCounts = Record<RarityId, number>;

export type FailedOn = "offence" | "defence" | "wall";

export type NightRecord = {
  night: number;
  /** 1-based count of nights played so far in this run. */
  attempt: number;
  won: boolean;
  pressure: NightPressure;
  /** Power as the night was played (before town spending). */
  power: PlayerPower;
  consumablesUsed: number;
  goldEarned: number;
  /** Bag items sold by the strategy plus drops auto-sold on a full bag. */
  salesGold: number;
  spentWall: number;
  /** Gold put into the Yard, structures and their repairs this night. */
  spentStructures: number;
  yardLevel: number;
  structureCount: number;
  /** Share of the night's enemy HP the structures were modelled to kill (%). */
  structureKillPct: number;
  spentGear: number;
  spentConsumables: number;
  /** Shop upgrade levels bought this night. */
  spentShops: number;
  spentRerolls: number;
  rerolls: number;
  /** Gold from trader buy requests filled this night (150% sales). */
  requestGold: number;
  requestsFilled: number;
  /** Buy requests posted this night. */
  requestsPosted: number;
  traderLevel: number;
  blacksmithLevel: number;
  /** Gold left after the town phase. */
  goldBanked: number;
  wallLevel: number;
  wallHpMax: number;
  drops: number;
  dropRarity: RarityCounts;
  autoSold: number;
  bagCount: number;
  bagCapacity: number;
  shopItems: number;
  /** Shop gear offers (trader + blacksmith) priced at or under the gold on hand when entering town. */
  shopAffordable: number;
  /** Median price of every shop gear offer on entering town. */
  shopMedianPrice: number;
  /** Gold on hand ÷ median shop price (1 = can afford a typical item). */
  purchasingPower: number;
  /** The best available upgrade cost more than the gold on hand entering town. */
  deficit: boolean;
  /** How much more gold that upgrade needed (0 outside a deficit night). */
  deficitGold: number;
  /** Score of the best upgrade the strategy could not afford (counterfactual purchase). */
  forgoneScore: number;
  traderMedianPrice: number;
  /** Trader gear rows entering town: % weapons / armour / jewellery (category weights). */
  traderStockWeaponsPct: number;
  traderStockArmourPct: number;
  traderStockJewelleryPct: number;
  equippedCount: number;
  avgItemLevel: number;
  equippedRarity: RarityCounts;
  equippedFromDrops: number;
  equippedFromShop: number;
  /** Of the shop items: bought from the trader (the rest came from the blacksmith). */
  equippedFromTrader: number;
  /** Power after the town phase (going into the next night). */
  powerAfter: PlayerPower;
  /** Spawn groups the night was resolved in (1 for the fixed win model). */
  stages: number;
  /** Spawn groups survived before the night ended. */
  stageWon: number;
  /** 0-based index of the spawn group that broke the player (losses only). */
  failedStage: number | null;
  /** Resource the night was lost on (fixed model: null). */
  failedOn: FailedOn | null;
  /** Share of the night's defence budget left after the last stage. */
  hpLeft: number;
  /** Share of the wall's HP left after the last stage. */
  wallLeft: number;
};

export type RunResult = {
  seed: number;
  finished: boolean;
  records: NightRecord[];
  /** Talent ranks learned by the end of the run. */
  talents?: SaveTalents;
};

export function emptyRarityCounts(): RarityCounts {
  return Object.fromEntries(RARITY_IDS.map((r) => [r, 0])) as RarityCounts;
}

/** A gear row in a shop, priced for the shop's current level. */
export type GearOffer = {
  shop: ShopId;
  index: number;
  price: number;
  rarity: RarityId;
  item: ItemDraft;
};

/** A gear offer that would raise the score, with the gain it buys. */
export type GearUpgrade = GearOffer & { gain: number; gainPerGold: number };

/** An upgrade the town offers: what it buys and what it costs. */
export type UpgradeOption = {
  kind: "gear" | "wall";
  cost: number;
  gain: number;
};

/** Mutable state of one simulated campaign. */
class Run {
  save: SaveGame;
  readonly origin = new Map<number, "drop" | ShopId>();
  readonly shopCtx: ShopContext;
  readonly profile: Profile;
  /** The profile's bar with heals, as written to the save (undefined = default). */
  readonly bar: SpellId[] | undefined;
  private readonly focusBase: number;
  streams: NightStreams = nightStreams(0, 1, 1);
  spent = emptySpend();
  fort: FortState = { yard: 0, items: [] };
  rerolls = 0;
  salesGold = 0;
  requestGold = 0;
  requestsFilled = 0;
  /** Memoised power / score by object identity: the sim asks for the same
   *  gear thousands of times per night (every candidate purchase). */
  private readonly powerCache = new WeakMap<
    SaveGear,
    { talents: SaveTalents; night: number; power: PlayerPower }
  >();
  private readonly scoreCache = new WeakMap<
    SaveGear,
    Array<{
      talents: SaveTalents;
      night: number;
      wall: number;
      wallLevel: number;
      consumables: SaveGame["consumables"];
      value: number;
    }>
  >();
  /** Memoised talent effects by talent-state identity. Talents are immutable
   *  (a learn returns a new state), and one night compares hundreds of
   *  candidate gear sets against the same state, so the tree walk is done once
   *  per state instead of once per candidate. */
  private readonly talentCache = new WeakMap<
    SaveTalents,
    {
      catalog: TalentCatalog;
      bonus: StatBonus;
      abilities: TalentAbilities;
    }
  >();

  constructor(
    readonly data: SimData,
    readonly opts: SimOptions,
  ) {
    this.save = createNewSave();
    this.shopCtx = {
      catalog: data.catalog,
      consumables: data.consumables,
      shops: data.shops,
      loot: data.loot,
    };
    this.profile = PROFILES[opts.strategy];
    // The save carries the profile's bar, so the real-fight harness replays
    // the same spells the power model priced.
    this.bar = profileBarSlots(this.profile.bar);
    if (this.bar) {
      const slots = [
        ...this.bar,
        ...Array<SpellId>(
          Math.max(0, SPELL_BAR.slotCount - this.bar.length),
        ).fill(""),
      ];
      this.save = {
        ...this.save,
        spellBar: { slots, autoCastSpellIds: [...this.bar] },
      };
    }
    const empty: SaveGear = { items: [], equipped: {}, nextUid: 1 };
    const emptyPower = this.power(empty);
    const emptyPressure = nightPressure(
      emptyPower,
      this.difficulty(),
      this.save.townWallHpMax,
      opts.model,
      undefined,
      opts.strategy,
    );
    this.focusBase = Math.max(
      1e-6,
      this.profile.focus?.(emptyPower, emptyPressure) ?? 1,
    );
  }

  /** The night `offset` nights after the coming one (clamped to the campaign). */
  difficultyAt(offset = 0): NightDifficulty {
    const nights = this.data.nights;
    const idx = Math.min(nights.length, Math.max(1, this.save.night + offset));
    return nights[Math.max(0, Math.min(nights.length - 1, idx - 1))]!;
  }

  difficulty(): NightDifficulty {
    return this.difficultyAt(0);
  }

  power(
    gear: SaveGear = this.save.gear,
    talents: SaveTalents = this.save.talents,
  ): PlayerPower {
    const night = this.save.night;
    const hit = this.powerCache.get(gear);
    if (hit && hit.talents === talents && hit.night === night) return hit.power;
    const basePower = playerPower(
      this.data.catalog,
      gear,
      this.opts.model,
      this.talentEffects(talents).bonus,
      this.talentEffects(talents).abilities,
      this.bar,
      night,
    );
    // Spell-only builds deal no weapon/melee damage: drop the player's own
    // swings and procs, but keep risen allies' damage in the model.
    const power = applyProfilePower(basePower, this.profile.noMelee === true);
    this.powerCache.set(gear, { talents, night, power });
    return power;
  }

  /** Talent stat bonus and named behaviours for one talent state (memoised). */
  private talentEffects(talents: SaveTalents) {
    const catalog = this.data.talents;
    const hit = this.talentCache.get(talents);
    if (hit && hit.catalog === catalog) return hit;
    const entry = {
      catalog,
      bonus: talentBonus(catalog, talents),
      abilities: talentAbilities(catalog, talents),
    };
    this.talentCache.set(talents, entry);
    return entry;
  }

  /** Wall-defense power for `wallLevel` against `night`, with the save's tier choices. */
  wallDefenseFor(
    night: NightDifficulty,
    wallLevel: number,
    wallHpMax = this.save.townWallHpMax,
  ): WallDefensePower {
    return wallDefensePower(
      this.data.wallDefenses,
      wallLevel,
      night,
      wallHpMax,
      undefined,
      this.save.wallDefenseChoices,
    );
  }

  /** Gear / wall choice score: power ratio, tilted toward the profile's focus stat. */
  score(
    gear: SaveGear,
    wallHpMax = this.save.townWallHpMax,
    talents: SaveTalents = this.save.talents,
    wallLv = wallLevel(this.save),
  ): number {
    const cached = this.scoreCache.get(gear);
    const night = this.save.night;
    const consumables = this.save.consumables;
    const hit = cached?.find(
      (e) =>
        e.talents === talents &&
        e.night === night &&
        e.wall === wallHpMax &&
        e.wallLevel === wallLv &&
        e.consumables === consumables,
    );
    if (hit) return hit.value;
    const value = this.computeScore(gear, wallHpMax, talents, wallLv);
    const entry = {
      talents,
      night,
      wall: wallHpMax,
      wallLevel: wallLv,
      consumables,
      value,
    };
    if (cached) cached.push(entry);
    else this.scoreCache.set(gear, [entry]);
    return value;
  }

  private computeScore(
    gear: SaveGear,
    wallHpMax: number,
    talents: SaveTalents,
    wallLv: number,
  ): number {
    const power = this.power(gear, talents);
    // A bomb build is scored with the bombs it carries, so Detonate and Fuse
    // Cutter show their worth on them. Other profiles' potions are a resource
    // for the night, not a gear stat.
    const baseBoost = this.profile.fillBombs
      ? consumableBoost(this.data.consumables.items, this.save.consumables)
      : undefined;
    const boostAt = (night: NightDifficulty): ConsumableBoost => ({
      ...(baseBoost ?? { healHp: 0, bombDamage: 0 }),
      wallDefense: this.wallDefenseFor(night, wallLv, wallHpMax),
    });
    const pressureAt = (offset: number) => {
      const night = this.difficultyAt(offset);
      return nightPressure(
        power,
        night,
        wallHpMax,
        this.opts.model,
        boostAt(night),
        this.opts.strategy,
      );
    };
    const here = pressureAt(0);
    let ratio = here.powerRatio;
    if (this.profile.lookahead) {
      const later = pressureAt(this.profile.lookahead).powerRatio;
      ratio = Math.sqrt(Math.max(0, ratio) * Math.max(0, later));
    }
    const focus = this.profile.focus;
    if (!focus) return ratio;
    return ratio * (Math.max(0, focus(power, here)) / this.focusBase);
  }

  /** Learnable talent ids, limited to the profile's first open branch. */
  talentCandidates(): string[] {
    const tree = this.data.talents;
    const t = this.save.talents;
    const open = (ids: string[]) => ids.filter((id) => canLearn(tree, t, id));
    const idsIn = (treeId?: string) =>
      tree.trees
        .filter((t) => treeId === undefined || t.id === treeId)
        .flatMap((t) => t.nodes.map((n) => n.id));
    const spentIn = (treeId: string) =>
      tree.trees
        .filter((tr) => tr.id === treeId)
        .flatMap((tr) => tr.nodes)
        .reduce((n, node) => n + talentRank(t, node.id), 0);
    const cap = this.profile.talentTreeCap
      ? (tree.config.rowGates.at(-1) ?? 0)
      : null;
    if (this.profile.talentAlternate) {
      let pick: string[] = [];
      let fewest = Number.POSITIVE_INFINITY;
      for (const branchId of this.profile.talentBranches ?? []) {
        const ids = open(idsIn(branchId));
        if (ids.length && spentIn(branchId) < fewest) {
          pick = ids;
          fewest = spentIn(branchId);
        }
      }
      return pick;
    }
    for (const branchId of this.profile.talentBranches ?? []) {
      const ids = open(idsIn(branchId));
      if (!ids.length) continue;
      if (cap !== null && spentIn(branchId) >= cap) continue;
      return ids;
    }
    // A tree-capped profile stops when every named tree is full, and a profile
    // that named branches stops when every one of them has no open node: the
    // core-tree fallback below is only for profiles that named no branch, so
    // spare points stay unspent instead of buying a tree the profile does not
    // measure.
    if (cap !== null) return [];
    if (this.profile.talentBranches?.length) return [];
    // A profile with no branch of its own spends in the core trees only. The
    // experimental trees (Kairos, Wager, Survivor) are opt-in through
    // `talentBranches`, so the generic profiles keep measuring the builds they
    // are named for instead of chasing whatever the newest tree offers.
    return open(CORE_TREES.flatMap((id) => idsIn(id)));
  }

  /** Spend every talent point, one rank at a time, on the best-scoring node. */
  allocateTalents(): void {
    if (!this.opts.talents) return;
    for (let guard = 0; guard < 200; guard++) {
      if (pointsAvailable(this.save.talents) < 1) return;
      const candidates = this.talentCandidates();
      let best: { talents: SaveTalents; score: number } | null = null;
      for (const id of candidates) {
        const talents = learnTalent(this.data.talents, this.save.talents, id);
        const score = this.score(this.save.gear, undefined, talents);
        if (!best || score > best.score + 1e-9) best = { talents, score };
      }
      if (!best) return;
      this.save = { ...this.save, talents: best.talents };
    }
  }

  level(shop: ShopId): number {
    return shopLevel(this.save, this.shopCtx, shop);
  }

  /** Best slot for an owned item and the score with it equipped there. */
  bestEquip(gear: SaveGear, uid: number): { gear: SaveGear; score: number } {
    const item = gear.items.find((i) => i.uid === uid)!;
    const base = this.data.catalog.bases[item.baseId]!;
    let best = { gear, score: this.score(gear) };
    for (const slot of equipSlotsForType(base.type)) {
      const next = equipItem(this.data.catalog, gear, uid, slot);
      const score = this.score(next);
      if (score > best.score + 1e-9) best = { gear: next, score };
    }
    return best;
  }

  equipUpgrades(): void {
    for (let guard = 0; guard < 40; guard++) {
      const current = this.score(this.save.gear);
      let best: { gear: SaveGear; score: number } | null = null;
      for (const item of bagItems(this.save.gear)) {
        const r = this.bestEquip(this.save.gear, item.uid);
        if (r.score > current + 1e-9 && (!best || r.score > best.score)) {
          best = r;
        }
      }
      if (!best) return;
      this.save = { ...this.save, gear: best.gear };
    }
  }

  /** Sell matching bag items to the trader's buy requests (best payout). */
  fillRequests(): void {
    const count = this.save.shops.requests?.length ?? 0;
    for (let i = count - 1; i >= 0; i--) {
      const request = this.save.shops.requests![i]!;
      const best = requestMatchesInBag(
        this.save,
        this.data.catalog,
        request,
      )[0];
      if (!best) continue;
      const r = fillTraderRequest(this.save, this.shopCtx, i);
      this.origin.delete(best.item.uid);
      this.save = r.save;
      this.requestGold += r.gold;
      this.requestsFilled += 1;
    }
  }

  sellBag(): void {
    this.fillRequests();
    for (const item of bagItems(this.save.gear)) {
      const r = resolveItem(this.data.catalog, item)!;
      const gold = sellValue(r.price, this.data.loot.sellBackPct);
      this.salesGold += gold;
      this.save = {
        ...this.save,
        gold: this.save.gold + gold,
        gear: removeItem(this.save.gear, item.uid),
      };
      this.origin.delete(item.uid);
    }
  }

  private bagFull(): boolean {
    return bagItems(this.save.gear).length >= this.data.loot.inventoryCapacity;
  }

  wallCost(): number | null {
    const def = this.data.buildings.wall;
    if (!def) return null;
    const level = wallLevel(this.save);
    if (level >= def.maxLevel) return null;
    return def.costByLevel[level] ?? null;
  }

  /** Buy one wall level through the game's own wall upgrade rule. */
  buyWall(): boolean {
    const cost = this.wallCost();
    if (cost === null || cost > this.save.gold) return false;
    const r = upgradeWall(this.data.buildings, this.save);
    /* v8 ignore next -- wallCost already checked level, cost and gold */
    if (r.result.kind !== "upgraded") return false;
    this.save = r.save;
    this.spent.wall += cost;
    return true;
  }

  /** The next wall level's score gain and cost, affordable or not. */
  wallOption(): UpgradeOption | null {
    const cost = this.wallCost();
    if (cost === null) return null;
    // Probe with enough gold so the counterfactual sees unaffordable levels too.
    const probe =
      cost > this.save.gold ? { ...this.save, gold: cost } : this.save;
    const r = upgradeWall(this.data.buildings, probe);
    /* v8 ignore next -- wallCost already checked level and cost */
    if (r.result.kind !== "upgraded") return null;
    const gain =
      this.score(
        this.save.gear,
        r.save.townWallHpMax,
        this.save.talents,
        wallLevel(r.save),
      ) - this.score(this.save.gear);
    if (gain <= 1e-9) return null;
    return { kind: "wall", cost, gain };
  }

  wallGainPerGold(): number {
    const option = this.wallOption();
    if (!option || option.cost > this.save.gold) return 0;
    return option.gain / option.cost;
  }

  gearOffers(): GearOffer[] {
    const out: GearOffer[] = [];
    for (const shop of ["trader", "blacksmith"] as const) {
      shopOffers(this.save, this.shopCtx, shop).forEach((offer, index) => {
        if (offer.kind !== "item" || offer.qty === 0) return;
        // Stock comes from the loaded catalog, so every item has a price.
        out.push({
          shop,
          index,
          price: offerPrice(this.shopCtx, shop, offer, this.level(shop))!,
          rarity: offer.item.rarity,
          item: offer.item,
        });
      });
    }
    return out;
  }

  /**
   * Best gear upgrade by score gained per gold within `budget`. Offers are
   * evaluated by equipping the item into a copy of the gear, so unaffordable
   * upgrades can be priced too (the counterfactual purchase metrics) without
   * touching gold or shop stock.
   */
  bestGearBuyUpTo(
    budget: number,
    minRarity = this.profile.minRarity,
  ): GearUpgrade | null {
    if (this.bagFull()) return null;
    const now = this.score(this.save.gear);
    const minRank = minRarity ? RARITY_IDS.indexOf(minRarity) : -1;
    let best: GearUpgrade | null = null;
    for (const offer of this.gearOffers()) {
      if (offer.price > budget) continue;
      if (minRank >= 0 && RARITY_IDS.indexOf(offer.rarity) < minRank) continue;
      const added = addItem(this.save.gear, offer.item);
      const gain = this.bestEquip(added.gear, added.uid).score - now;
      if (gain <= 1e-9) continue;
      const gainPerGold = gain / offer.price;
      if (!best || gainPerGold > best.gainPerGold) {
        best = { ...offer, gain, gainPerGold };
      }
    }
    return best;
  }

  bestGearBuy(): GearUpgrade | null {
    return this.bestGearBuyUpTo(this.save.gold);
  }

  buyGear(o: GearOffer): void {
    const r = buyOffer(this.save, this.shopCtx, o.shop, o.index);
    if (!r.ok) return;
    const uid = r.save.gear.nextUid - 1;
    this.origin.set(uid, o.shop);
    this.save = { ...r.save, gear: this.bestEquip(r.save.gear, uid).gear };
    this.spent.gear += o.price;
    if (this.opts.sellSurplus) this.sellBag();
  }

  buyGearLoop(): void {
    for (let guard = 0; guard < 30; guard++) {
      const best = this.bestGearBuy();
      if (!best) return;
      this.buyGear(best);
    }
  }

  buyWallsLoop(): void {
    while (this.buyWall()) {
      // keep buying while affordable
    }
  }

  balancedLoop(): void {
    for (let guard = 0; guard < 40; guard++) {
      const gear = this.bestGearBuy();
      const wall = this.wallGainPerGold();
      if (!gear && wall <= 1e-9) return;
      if (gear && gear.gainPerGold >= wall) this.buyGear(gear);
      else this.buyWall();
    }
  }

  /**
   * Best upgrade the town offers within `budget`: the gear offer or wall level
   * with the most score per gold. Used for the deficit / forgone metrics.
   */
  bestUpgrade(budget: number): UpgradeOption | null {
    const gear = this.bestGearBuyUpTo(budget);
    const wall = this.wallOption();
    const wallOk = wall && wall.cost <= budget ? wall : null;
    if (gear && (!wallOk || gear.gainPerGold >= wallOk.gain / wallOk.cost)) {
      return { kind: "gear", cost: gear.price, gain: gear.gain };
    }
    return wallOk;
  }

  /**
   * Buy potions and/or bombs (cheapest first) until stacks are full or gold
   * runs out. `kind` narrows it to one sort, for the builds that carry bombs.
   */
  fillConsumables(kind?: ConsumableKind): void {
    for (let guard = 0; guard < 60; guard++) {
      let pick: { shop: ShopId; index: number; price: number } | null = null;
      for (const shop of ["blacksmith", "trader"] as const) {
        shopOffers(this.save, this.shopCtx, shop).forEach((offer, index) => {
          if (offer.kind !== "consumable" || offer.qty === 0) return;
          const def = this.data.consumables.items[offer.id];
          if (
            !def ||
            (kind !== undefined && def.kind !== kind) ||
            consumableCount(this.save, offer.id) >= def.maxStack
          ) {
            return;
          }
          const price = offerPrice(this.shopCtx, shop, offer, this.level(shop));
          if (price === null || price > this.save.gold) return;
          if (!pick || price < pick.price) pick = { shop, index, price };
        });
      }
      if (!pick) return;
      const p: { shop: ShopId; index: number; price: number } = pick;
      const r = buyOffer(this.save, this.shopCtx, p.shop, p.index);
      if (!r.ok) return;
      this.save = r.save;
      this.spent.consumables += p.price;
    }
  }

  /** Cheapest affordable next shop level, or null. */
  nextShopUpgrade(only?: ShopId): { shop: ShopId; cost: number } | null {
    let best: { shop: ShopId; cost: number } | null = null;
    for (const shop of SHOP_IDS) {
      if (only && shop !== only) continue;
      const def = this.data.buildings[shop];
      if (!def) continue;
      const level = this.save.buildings[shop] ?? 0;
      const cap = Math.min(def.maxLevel, this.data.shops[shop].levels.length);
      const cost = def.costByLevel[level];
      if (level >= cap || cost === undefined || cost > this.save.gold) continue;
      if (!best || cost < best.cost) best = { shop, cost };
    }
    return best;
  }

  /** Buy one shop level through the game's upgrade code; stock refreshes. */
  buyShopUpgrade(only?: ShopId): boolean {
    const next = this.nextShopUpgrade(only);
    if (!next) return false;
    const r = upgradeShop(this.data.buildings, this.save, next.shop);
    // nextShopUpgrade checked level, cost and gold; this keeps the loop finite.
    if (r.result.kind !== "upgraded") return false;
    this.save = ensureShopStock(r.save, this.shopCtx, this.streams.shops);
    this.spent.shops += next.cost;
    return true;
  }

  buyShopsLoop(only?: ShopId): void {
    while (this.buyShopUpgrade(only)) {
      // keep upgrading while affordable
    }
  }

  /** Reroll trader stock (if worth it) and shop again, up to the daily cap. */
  rerollLoop(): void {
    while (this.rerolls < MAX_REROLLS_PER_DAY) {
      const cost = traderAt(this.shopCtx, this.level("trader")).rerollCost;
      if (cost <= 0 || this.save.gold < cost * 2) return;
      const r = rerollTrader(this.save, this.shopCtx, this.streams.rerolls);
      if (!r.ok) return;
      this.save = r.save;
      this.spent.rerolls += cost;
      this.rerolls += 1;
      this.balancedLoop();
    }
  }

  /**
   * Buy cheap shop items that match an outstanding buy request and sell them
   * to it: the trader pays `payoutPct` of value, so a discount offer profits.
   */
  flipRequests(): void {
    for (let guard = 0; guard < 20; guard++) {
      const best = this.bestRequestFlip();
      if (!best) return;
      this.buyGear(best.offer);
      const before = this.requestGold;
      this.fillRequests();
      if (this.opts.sellSurplus) this.sellBag();
      if (this.requestGold === before) return;
    }
  }

  /** Most profitable affordable shop item that matches an open buy request. */
  private bestRequestFlip(): { offer: GearOffer; profit: number } | null {
    const requests = this.save.shops.requests ?? [];
    if (!requests.length) return null;
    const config = this.data.shops.trader.requests;
    let best: { offer: GearOffer; profit: number } | null = null;
    for (const offer of this.gearOffers()) {
      if (offer.price > this.save.gold) continue;
      const resolved = resolveItem(this.data.catalog, {
        ...offer.item,
        uid: 0,
      });
      if (!resolved) continue;
      if (!requests.some((r) => requestMatches(r, resolved))) continue;
      const profit = requestPayout(resolved, config, this.save) - offer.price;
      if (profit > 0 && (!best || profit > best.profit)) {
        best = { offer, profit };
      }
    }
    return best;
  }

  private runPlan(): void {
    switch (this.profile.plan) {
      case "walls-first":
        this.buyWallsLoop();
        this.buyGearLoop();
        return;
      case "gear-first":
        this.buyGearLoop();
        this.buyWallsLoop();
        return;
      case "balanced":
        if (this.profile.fillBombs) this.fillConsumables("bomb");
        this.balancedLoop();
        return;
      case "potions":
        this.fillConsumables();
        this.balancedLoop();
        return;
      case "none":
        return;
      case "investor":
        this.buyShopsLoop();
        this.balancedLoop();
        return;
      case "reroller":
        this.buyShopsLoop("trader");
        this.balancedLoop();
        this.rerollLoop();
        return;
      case "hybrid":
        while (
          wallLevel(this.save) < HYBRID_WALL_LEVELS &&
          this.wallCost() !== null
        ) {
          if (!this.buyWall()) break;
        }
        this.balancedLoop();
        this.buyShopsLoop();
        this.rerollLoop();
        return;
    }
  }

  /** Structure and wall-defense power for the coming night (wall level -> active tiers). */
  fortBoost(): ConsumableBoost {
    const night = this.difficulty();
    const b = structureBoost(this.data.structures, this.fort.items, night);
    return {
      healHp: 0,
      bombDamage: 0,
      structureDamage: b.damage,
      structureWallHp: b.wallHp,
      wallDefense: this.wallDefenseFor(night, wallLevel(this.save)),
    };
  }

  private fortScore(items: FortState["items"]): number {
    const night = this.difficulty();
    const b = structureBoost(this.data.structures, items, night);
    return nightPressure(
      this.power(),
      night,
      this.save.townWallHpMax,
      this.opts.model,
      {
        healHp: 0,
        bombDamage: 0,
        structureDamage: b.damage,
        structureWallHp: b.wallHp,
        wallDefense: this.wallDefenseFor(night, wallLevel(this.save)),
      },
      this.opts.strategy,
    ).powerRatio;
  }

  private payFort(cost: number): void {
    this.save = { ...this.save, gold: this.save.gold - cost };
    this.spent.structures += cost;
  }

  /**
   * The fortify policy: repair, buy the next Yard level when its night is
   * reached, then buy the structure with the best power gain per gold inside
   * `fortifyShare` of the gold on hand.
   */
  fortify(): void {
    const share = this.profile.fortifyShare;
    const cfg = this.data.structures;
    const yard = this.data.buildings[YARD_BUILDING_ID];
    if (!share || !yard || this.save.night < cfg.yardUnlockNight) return;
    const repair = Math.min(
      this.save.gold,
      nightRepairGold(cfg, this.fort.items),
    );
    if (repair > 0) this.payFort(repair);
    const yardNight = [cfg.yardUnlockNight, ...YARD_LEVEL_NIGHTS.slice(1)];
    const nextYard = yard.costByLevel[this.fort.yard];
    if (
      this.fort.yard < yard.maxLevel &&
      nextYard !== undefined &&
      this.save.night >= (yardNight[this.fort.yard] ?? Infinity) &&
      this.save.gold >= nextYard
    ) {
      this.payFort(nextYard);
      this.fort = { ...this.fort, yard: this.fort.yard + 1 };
    }
    let budget = Math.floor(this.save.gold * share);
    for (let guard = 0; guard < 40; guard++) {
      const base = this.fortScore(this.fort.items);
      let best: { buy: FortifyBuy; gpg: number } | null = null;
      for (const buy of fortifyCandidates(cfg, this.fort)) {
        if (buy.cost > budget) continue;
        const next = applyFortifyBuy(this.fort, buy);
        const gpg = (this.fortScore(next.items) - base) / buy.cost;
        if (gpg > 1e-9 && (!best || gpg > best.gpg)) best = { buy, gpg };
      }
      if (!best) return;
      this.fort = applyFortifyBuy(this.fort, best.buy);
      this.payFort(best.buy.cost);
      budget -= best.buy.cost;
    }
  }

  spend(): void {
    this.fortify();
    this.runPlan();
    if (this.profile.flipRequests) this.flipRequests();
    if (!this.profile.spareToShops) return;
    if (this.buyShopUpgrade()) {
      this.buyShopsLoop();
      // New stock at the new level: shop again with what is left.
      this.runPlan();
    }
  }

  /** Use every carried potion and bomb (they are spent). */
  useConsumables(): { boost: ConsumableBoost; used: number } {
    const used = Object.values(this.save.consumables).reduce(
      (a, count) => a + count,
      0,
    );
    const boost = consumableBoost(
      this.data.consumables.items,
      this.save.consumables,
    );
    this.save = { ...this.save, consumables: {} };
    return { boost, used };
  }
}

function emptySpend() {
  return {
    wall: 0,
    gear: 0,
    consumables: 0,
    shops: 0,
    rerolls: 0,
    structures: 0,
  };
}

function rarityOf(drafts: readonly { rarity: RarityId }[]): RarityCounts {
  const out = emptyRarityCounts();
  for (const d of drafts) out[d.rarity] += 1;
  return out;
}

function wallLevel(save: SaveGame): number {
  return save.buildings.wall ?? 0;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
}

type NightFight = {
  /** Share of the night's enemy HP the structures were modelled to kill (%). */
  structureKillPct: number;
  night: number;
  won: boolean;
  pressure: NightPressure;
  power: PlayerPower;
  consumablesUsed: number;
  outcome: NightOutcome | null;
  drops: ItemDraft[];
  added: ReturnType<typeof resolveCampaignNightEnd>;
};

/** Play the night `run` is about to face, including drops and the night end. */
function fightNight(run: Run, seed: number, attempt: number): NightFight {
  const { data, opts } = run;
  run.save = prepareDefenseNight(run.save);
  const night = run.save.night;
  const difficulty = run.difficulty();
  run.streams = nightStreams(seed, night, attempt);
  const streams = run.streams;
  const power = run.power();
  const fort = run.fortBoost();
  let pressure = nightPressure(
    power,
    difficulty,
    run.save.townWallHpMax,
    opts.model,
    fort,
    opts.strategy,
  );
  opts.onNightStart?.(run.save, pressure);
  let consumablesUsed = 0;
  let boost: ConsumableBoost = fort;
  if (
    pressure.winChance < opts.consumableUseBelow &&
    Object.keys(run.save.consumables).length > 0
  ) {
    const used = run.useConsumables();
    consumablesUsed = used.used;
    boost = { ...fort, ...used.boost };
    pressure = nightPressure(
      power,
      difficulty,
      run.save.townWallHpMax,
      opts.model,
      boost,
      opts.strategy,
    );
  }
  // The power model resolves the night spawn group by spawn group; the fixed
  // model keeps one roll per night so economy runs stay pure.
  const outcome =
    opts.winModel === "fixed"
      ? null
      : resolveNightStages(
          power,
          difficulty,
          run.save.townWallHpMax,
          opts.model,
          boost,
          streams.win,
          pressure,
          opts.strategy,
        );
  const won = outcome ? outcome.won : streams.win() < opts.winRate;
  const drops: ItemDraft[] = rollNightDrops(
    data.catalog,
    won,
    night,
    streams.drops,
    { loot: data.loot, claimedUniques: ownedUniqueIds(run.save.gear) },
  );
  // Same night-end path as DefenseNightEnd: gold, wall, night advance, drops
  // into the bag (overflow auto-sold).
  const uidBefore = run.save.gear.nextUid;
  const added = resolveCampaignNightEnd({
    won,
    // A loss means the wall fell (rebuilt to full by prepareDefenseNight).
    wallHp: won ? run.save.townWallHp : 0,
    wallHpStart: run.save.townWallHp,
    rewardGold: difficulty.rewardGold,
    save: run.save,
    drops,
    catalog: data.catalog,
    loot: data.loot,
  });
  run.save = added.save;
  for (let uid = uidBefore; uid < run.save.gear.nextUid; uid++) {
    run.origin.set(uid, "drop");
  }
  run.spent = emptySpend();
  run.rerolls = 0;
  run.salesGold = added.soldGold;
  run.requestGold = 0;
  run.requestsFilled = 0;
  return {
    structureKillPct:
      difficulty.totalHp > 0
        ? (100 * (fort.structureDamage ?? 0)) / difficulty.totalHp
        : 0,
    night,
    won,
    pressure,
    power,
    consumablesUsed,
    outcome,
    drops,
    added,
  };
}

type TownStats = {
  requestsPosted: number;
  goldInTown: number;
  offers: GearOffer[];
  shopMedianPrice: number;
  traderMedianPrice: number;
  traderStockWeaponsPct: number;
  traderStockArmourPct: number;
  traderStockJewelleryPct: number;
  purchasingPower: number;
  deficit: boolean;
  deficitGold: number;
  forgoneScore: number;
};

/** Shop, equip and spend for one town visit; records the economy signals. */
function townPhase(run: Run): TownStats {
  const { opts } = run;
  if (opts.strategy === "adventurer") {
    run.save = playAdventurerDay(run.save);
  }
  run.allocateTalents();
  run.save = ensureShopStock(run.save, run.shopCtx, run.streams.shops);
  const traderShares = traderGearCategoryShares(
    run.data.catalog,
    run.save.shops.trader,
  );
  const requestsPosted = run.save.shops.requests?.length ?? 0;
  const goldInTown = run.save.gold;
  const offers = run.gearOffers();
  const shopMedianPrice = median(offers.map((o) => o.price));
  // Can this income buy the next upgrade at all, and what was left on the
  // table if not? Measured on entering town, before any selling.
  const wanted = run.bestUpgrade(goldInTown > 0 ? goldInTown * 2 : Infinity);
  const deficit = !!wanted && wanted.cost > goldInTown;
  run.equipUpgrades();
  if (opts.sellSurplus) run.sellBag();
  run.spend();
  run.equipUpgrades();
  if (opts.sellSurplus) run.sellBag();
  return {
    requestsPosted,
    goldInTown,
    offers,
    shopMedianPrice,
    traderMedianPrice: median(
      offers.filter((o) => o.shop === "trader").map((o) => o.price),
    ),
    traderStockWeaponsPct: traderShares.weapons,
    traderStockArmourPct: traderShares.armour,
    traderStockJewelleryPct: traderShares.jewellery,
    purchasingPower: shopMedianPrice > 0 ? goldInTown / shopMedianPrice : 0,
    deficit,
    deficitGold: deficit ? wanted!.cost - goldInTown : 0,
    forgoneScore: deficit ? wanted!.gain : 0,
  };
}

type StageStats = Pick<
  NightRecord,
  "stages" | "stageWon" | "failedStage" | "failedOn" | "hpLeft" | "wallLeft"
>;

function stageStats(outcome: NightOutcome | null, won: boolean): StageStats {
  if (!outcome) {
    return {
      stages: 1,
      stageWon: won ? 1 : 0,
      failedStage: won ? null : 0,
      failedOn: null,
      hpLeft: 1,
      wallLeft: 1,
    };
  }
  return {
    stages: outcome.stages.length,
    stageWon: outcome.stages.filter((s) => s.won).length,
    failedStage: outcome.failedStage,
    failedOn: outcome.failedOn,
    hpLeft: outcome.hpLeft,
    wallLeft: outcome.wallLeft,
  };
}

function equippedItems(
  run: Run,
): Array<{ uid: number; itemLevel: number; rarity: RarityId }> {
  return EQUIP_SLOTS.map((s: EquipSlot) => run.save.gear.equipped[s])
    .filter((uid): uid is number => uid !== undefined)
    .map((uid) => run.save.gear.items.find((i) => i.uid === uid))
    .filter((i) => i !== undefined);
}

const mean = (xs: readonly number[]) =>
  xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;

/** One night's record, assembled from the fight and the town phase. */
function nightRecord(
  run: Run,
  fight: NightFight,
  town: TownStats,
  attempt: number,
): NightRecord {
  const equipped = equippedItems(run);
  const from = (test: (origin: "drop" | ShopId | undefined) => boolean) =>
    equipped.filter((i) => test(run.origin.get(i.uid))).length;
  return {
    night: fight.night,
    attempt,
    won: fight.won,
    pressure: fight.pressure,
    power: fight.power,
    consumablesUsed: fight.consumablesUsed,
    goldEarned: fight.added.result.goldEarned,
    salesGold: run.salesGold,
    spentWall: run.spent.wall,
    spentStructures: run.spent.structures,
    yardLevel: run.fort.yard,
    structureCount: run.fort.items.length,
    structureKillPct: fight.structureKillPct,
    spentGear: run.spent.gear,
    spentConsumables: run.spent.consumables,
    spentShops: run.spent.shops,
    spentRerolls: run.spent.rerolls,
    rerolls: run.rerolls,
    requestGold: run.requestGold,
    requestsFilled: run.requestsFilled,
    requestsPosted: town.requestsPosted,
    traderLevel: run.level("trader"),
    blacksmithLevel: run.level("blacksmith"),
    goldBanked: run.save.gold,
    wallLevel: wallLevel(run.save),
    wallHpMax: run.save.townWallHpMax,
    drops: fight.drops.length,
    dropRarity: rarityOf(fight.drops),
    autoSold: fight.added.soldCount,
    bagCount: bagItems(run.save.gear).length,
    bagCapacity: run.data.loot.inventoryCapacity,
    shopItems: town.offers.length,
    shopAffordable: town.offers.filter((o) => o.price <= town.goldInTown)
      .length,
    shopMedianPrice: town.shopMedianPrice,
    purchasingPower: town.purchasingPower,
    deficit: town.deficit,
    deficitGold: town.deficitGold,
    forgoneScore: town.forgoneScore,
    traderMedianPrice: town.traderMedianPrice,
    traderStockWeaponsPct: town.traderStockWeaponsPct,
    traderStockArmourPct: town.traderStockArmourPct,
    traderStockJewelleryPct: town.traderStockJewelleryPct,
    equippedCount: equipped.length,
    avgItemLevel: mean(equipped.map((i) => i.itemLevel)),
    equippedRarity: rarityOf(equipped),
    equippedFromDrops: from((o) => o === "drop"),
    equippedFromShop: from((o) => o === "trader" || o === "blacksmith"),
    equippedFromTrader: from((o) => o === "trader"),
    powerAfter: run.power(),
    ...stageStats(fight.outcome, fight.won),
  };
}

/** Simulate one campaign from a fresh save. */
export function simulateRun(
  data: SimData,
  opts: SimOptions,
  seed: number,
): RunResult {
  const run = new Run(data, opts);
  run.allocateTalents();
  const records: NightRecord[] = [];
  let finished = false;
  for (let attempt = 1; attempt <= opts.maxAttempts; attempt++) {
    const fight = fightNight(run, seed, attempt);
    const town = townPhase(run);
    records.push(nightRecord(run, fight, town, attempt));
    if (fight.won && fight.night >= opts.nights) {
      finished = true;
      break;
    }
  }
  return { seed, finished, records, talents: run.save.talents };
}

/** Run `runs` campaigns with seeds `seed, seed+1, …`. */
export function simulateMany(
  data: SimData,
  opts: SimOptions,
  seed: number,
  runs: number,
): RunResult[] {
  const out: RunResult[] = [];
  for (let i = 0; i < runs; i++) out.push(simulateRun(data, opts, seed + i));
  return out;
}
