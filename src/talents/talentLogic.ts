import type { EconomyPolicy } from "../core/economyPolicy";
import type { OnHitProc, StatBonus, StatModifier } from "../gear/gearTypes";
import { withDotSource } from "../gear/gearTypes";
import type {
  SaveTalents,
  TalentAbility,
  TalentAttunement,
  TalentCatalog,
  TalentEffect,
  TalentNodeDef,
  TalentNodeState,
  TalentPactDef,
  TalentTreeDef,
} from "./talentTypes";

import { ATTUNEMENT_THRESHOLDS, ATTUNEMENT_TIERS } from "./talentTypes";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];

/** "I"–"VIII" for a 1-based station or attunement tier; digits past that. */
export function romanNumeral(n: number): string {
  return ROMAN[n - 1] ?? String(n);
}

/** Where a node sits. */
export type TalentLocation = {
  tree: TalentTreeDef;
  node: TalentNodeDef;
};

/** A parent node a child needs, resolved to its definition. */
export type TalentParent = {
  /** The parent node itself (its `id` is the required id). */
  node: TalentNodeDef;
  minRank: number;
};

export function createEmptyTalents(catalog: TalentCatalog): SaveTalents {
  return { ranks: {}, earned: catalog.config.startingPoints };
}

export function findTalent(
  catalog: TalentCatalog,
  id: string,
): TalentLocation | null {
  for (const tree of catalog.trees) {
    const node = tree.nodes.find((n) => n.id === id);
    if (node) return { tree, node };
  }
  return null;
}

export function talentRank(talents: SaveTalents, id: string): number {
  return talents.ranks[id] ?? 0;
}

export function pointsSpent(talents: SaveTalents): number {
  return Object.values(talents.ranks).reduce((a, b) => a + b, 0);
}

export function pointsAvailable(
  talents: SaveTalents,
  policy?: EconomyPolicy,
): number {
  if (policy?.infiniteTalentPoints) {
    return Number.MAX_SAFE_INTEGER;
  }
  return Math.max(0, talents.earned - pointsSpent(talents));
}

/** Vigils spent inside one tree (its depth). */
export function treePointsSpent(
  talents: SaveTalents,
  tree: TalentTreeDef,
): number {
  let n = 0;
  for (const node of tree.nodes) n += talentRank(talents, node.id);
  return n;
}

/** Total vigils needed to open `station` (1-based). */
export function rowGate(catalog: TalentCatalog, station: number): number {
  return catalog.config.rowGates[station - 1] ?? 0;
}

/** Rows are global: only total spend matters, never where it went. */
export function rowUnlocked(
  catalog: TalentCatalog,
  talents: SaveTalents,
  station: number,
): boolean {
  return pointsSpent(talents) >= rowGate(catalog, station);
}

/**
 * Vigils in one tree needed for attunement tier `tier` (1-based). Fixed, so
 * every tree pays the same for its passives.
 */
export function attunementThreshold(tier: number): number {
  if (tier <= 0) return 0;
  return ATTUNEMENT_THRESHOLDS[Math.min(tier, ATTUNEMENT_TIERS) - 1] ?? 0;
}

/** Vigils per tree id in one pass over the trees (pacts and attunement read it). */
function spendByTree(
  catalog: TalentCatalog,
  talents: SaveTalents,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const tree of catalog.trees) {
    let n = 0;
    for (const node of tree.nodes) n += talentRank(talents, node.id);
    out.set(tree.id, n);
  }
  return out;
}

function attunementTierWith(
  spend: Map<string, number>,
  tree: TalentTreeDef,
): number {
  const spent = spend.get(tree.id) ?? 0;
  let tier = 0;
  for (let t = 1; t <= ATTUNEMENT_TIERS; t++) {
    if (spent >= attunementThreshold(t)) tier = t;
  }
  return tier;
}

/** Attunement tier of a tree: 0 to 3. Free — derived from the spend. */
export function attunementTier(
  catalog: TalentCatalog,
  talents: SaveTalents,
  tree: TalentTreeDef,
): number {
  return attunementTierWith(spendByTree(catalog, talents), tree);
}

/** Attunement of every tree, for the tree bar. */
export function attunementOf(
  catalog: TalentCatalog,
  talents: SaveTalents,
): TalentAttunement[] {
  return catalog.trees.map((tree) => ({
    treeId: tree.id,
    tier: attunementTier(catalog, talents, tree),
    maxTier: ATTUNEMENT_TIERS,
  }));
}

/** Another node of this pick-one group already has ranks. */
export function choiceTakenElsewhere(
  talents: SaveTalents,
  loc: TalentLocation,
): boolean {
  const group = loc.node.group;
  if (!group) return false;
  return loc.tree.nodes.some(
    (n) =>
      n.id !== loc.node.id &&
      n.group === group &&
      n.station === loc.node.station &&
      talentRank(talents, n.id) > 0,
  );
}

/** Parents of a node, resolved (unknown ids are dropped by the normaliser). */
export function talentParents(
  catalog: TalentCatalog,
  node: TalentNodeDef,
): TalentParent[] {
  return node.requires.flatMap((req) => {
    const loc = findTalent(catalog, req.node);
    return loc ? [{ node: loc.node, minRank: req.minRank }] : [];
  });
}

/** One parent line for a locked node: "Needs Cleave 2/2". */
export function requirementLabel(parent: TalentParent): string {
  return `Needs ${parent.node.name} ${parent.minRank}/${parent.node.maxRank}`;
}

/**
 * Attunement tier a node needs: its own `attunement` when set, otherwise the
 * capstone rule (station V needs `capstoneAttunement`, every other station 0).
 */
export function nodeAttunementGate(
  catalog: TalentCatalog,
  node: TalentNodeDef,
): number {
  if (node.attunement !== undefined) return node.attunement;
  const topStation = catalog.config.rowGates.length;
  return node.station === topStation ? catalog.config.capstoneAttunement : 0;
}

/** Why the next rank cannot be learned (ignoring points), or null when open. */
export function lockReason(
  catalog: TalentCatalog,
  talents: SaveTalents,
  loc: TalentLocation,
): string | null {
  const { node } = loc;
  if (talentRank(talents, node.id) >= node.maxRank) return "Maxed";
  if (!rowUnlocked(catalog, talents, node.station)) {
    return `${rowGate(catalog, node.station)} vigils to open this station`;
  }
  if (choiceTakenElsewhere(talents, loc)) return "Pick one";
  const unmet = talentParents(catalog, node).find(
    (p) => talentRank(talents, p.node.id) < p.minRank,
  );
  if (unmet) return requirementLabel(unmet);
  const gate = nodeAttunementGate(catalog, node);
  if (gate > 0 && attunementTier(catalog, talents, loc.tree) < gate) {
    return `Attunement ${romanNumeral(gate)} needed`;
  }
  return null;
}

/** Row gate first, then chains, so a dark orb's reason always reads true. */
export function nodeState(
  catalog: TalentCatalog,
  talents: SaveTalents,
  loc: TalentLocation,
): TalentNodeState {
  const rank = talentRank(talents, loc.node.id);
  if (rank > 0) {
    return rank >= loc.node.maxRank ? "maxed" : "partial";
  }
  if (!rowUnlocked(catalog, talents, loc.node.station)) return "rowLocked";
  return lockReason(catalog, talents, loc) === null
    ? "available"
    : "prereqLocked";
}

export function canLearn(
  catalog: TalentCatalog,
  talents: SaveTalents,
  id: string,
  policy?: EconomyPolicy,
): boolean {
  const loc = findTalent(catalog, id);
  if (!loc || pointsAvailable(talents, policy) < 1) return false;
  return lockReason(catalog, talents, loc) === null;
}

/** Learn one rank (unchanged object when not allowed). */
export function learnTalent(
  catalog: TalentCatalog,
  talents: SaveTalents,
  id: string,
  policy?: EconomyPolicy,
): SaveTalents {
  if (!canLearn(catalog, talents, id, policy)) return talents;
  return {
    ...talents,
    ranks: { ...talents.ranks, [id]: talentRank(talents, id) + 1 },
  };
}

/** Reset is free and always available once something is spent. */
export function canResetTalents(talents: SaveTalents): boolean {
  return pointsSpent(talents) > 0;
}

/** Refund every vigil; null when nothing is spent. */
export function resetTalents(talents: SaveTalents): SaveTalents | null {
  if (!canResetTalents(talents)) return null;
  return { ...talents, ranks: {} };
}

/** Vigils earned for one campaign night. */
export function nightTalentPoints(
  catalog: TalentCatalog,
  won: boolean,
): number {
  const c = catalog.config;
  return won ? c.pointsPerNightWon : c.pointsPerNightLost;
}

/**
 * Award the night's vigils. A lost night also refunds every vigil when
 * `config.freeResetAfterLoss` is set, so a build is never punished twice.
 */
export function awardNightTalentPoints(
  catalog: TalentCatalog,
  talents: SaveTalents,
  won: boolean,
): SaveTalents {
  const n = nightTalentPoints(catalog, won);
  const refund = !won && catalog.config.freeResetAfterLoss;
  if (n === 0 && !refund) return talents;
  if (n === 0) return { ...talents, ranks: {} };
  return {
    ...talents,
    earned: talents.earned + n,
    ...(refund ? { ranks: {} } : {}),
  };
}

function scaleModifier(m: StatModifier, rank: number): StatModifier {
  return { ...m, value: m.value * rank };
}

/**
 * Procs don't stack by rank; higher ranks raise their chance. A DoT proc keeps
 * its own channel per `source`, so two different talents' burns tick together.
 */
function scaleProc(p: OnHitProc, rank: number, source: string): OnHitProc {
  return withDotSource({ ...p, chancePct: p.chancePct * rank }, source);
}

/** Effect of `rank` ranks of one node. */
export function talentEffectAt(node: TalentNodeDef, rank: number): StatBonus {
  if (rank <= 0) return { modifiers: [], procs: [] };
  return {
    modifiers: node.perRank.modifiers.map((m) => scaleModifier(m, rank)),
    procs: node.perRank.procs.map((p, i) =>
      scaleProc(p, rank, nodeSource(node, i)),
    ),
  };
}

/** DoT channel id of one talent node's `index`-th proc, unique across trees. */
function nodeSource(node: TalentNodeDef, index: number): string {
  return `node:${node.id}:${index}`;
}

function addEffect(
  modifiers: StatModifier[],
  procs: OnHitProc[],
  effect: TalentEffect,
): void {
  modifiers.push(...effect.modifiers);
  procs.push(...effect.procs);
}

/** Attunement passive gained at `tier` (one tier's own effect, not cumulative). */
export function attunementEffect(
  tree: TalentTreeDef,
  tier: number,
): TalentEffect {
  if (tier <= 0) return { modifiers: [], procs: [] };
  return tree.attunement[tier - 1] ?? { modifiers: [], procs: [] };
}

/** Every attunement tier reached so far (they add up). */
function attunementTotal(tree: TalentTreeDef, tier: number): TalentEffect {
  const out: TalentEffect = { modifiers: [], procs: [] };
  for (let t = 1; t <= tier; t++) {
    const effect = attunementEffect(tree, t);
    out.modifiers.push(...effect.modifiers);
    // Each tier's proc owns its DoT, so tiers stack instead of refreshing one.
    effect.procs.forEach((p, i) => {
      out.procs.push(withDotSource(p, `attunement:${tree.id}:${t}:${i}`));
    });
  }
  return out;
}

function pactRankWith(
  catalog: TalentCatalog,
  spend: Map<string, number>,
  pact: TalentPactDef,
): number {
  const spentA = spend.get(pact.trees[0]);
  const spentB = spend.get(pact.trees[1]);
  if (spentA === undefined || spentB === undefined) return 0;
  let rank = 0;
  for (const gate of catalog.config.pactGates) {
    if (spentA >= gate && spentB >= gate) rank++;
  }
  return rank;
}

/** Ranks of a pact the current spend has earned: 0–3, free and automatic. */
export function pactRank(
  catalog: TalentCatalog,
  talents: SaveTalents,
  pact: TalentPactDef,
): number {
  return pactRankWith(catalog, spendByTree(catalog, talents), pact);
}

/** Pacts with at least one rank — the count the nav row shows. */
export function earnedPacts(
  catalog: TalentCatalog,
  talents: SaveTalents,
): number {
  return catalog.pacts.filter((p) => pactRank(catalog, talents, p) > 0).length;
}

/**
 * The effect a pact pays at its current rank. Ranks stack, so each rank entry
 * repeats every earlier rank's abilities; only that entry is read.
 */
function pactEffectWith(
  catalog: TalentCatalog,
  spend: Map<string, number>,
  pact: TalentPactDef,
): TalentEffect {
  const rank = pactRankWith(catalog, spend, pact);
  const effect =
    rank > 0
      ? (pact.ranks[rank - 1] ?? { modifiers: [], procs: [] })
      : { modifiers: [], procs: [] };
  return {
    ...effect,
    // A pact rank's procs burn on the pact's own DoT channel.
    procs: effect.procs.map((p, i) => withDotSource(p, `pact:${pact.id}:${i}`)),
  };
}

/** Aggregated runtime behaviours of every learned talent, attunement and pact. */
export type TalentAbilities = {
  wideArc: { pctPerStack: number; maxStacks: number; ms: number } | null;
  sweeping: { chancePct: number } | null;
  riposte: { windowMs: number; cooldownMs: number; stunMs: number } | null;
  riposteWardMs: number;
  hangOn: { maxMultiplier: number } | null;
  heavyBlow: { chancePct: number; multiplier: number } | null;
  flurry: { pctPerStack: number; maxStacks: number; ms: number } | null;
  crushingBlow: { knockbackPct: number } | null;
  momentum: { pctPerStack: number; maxStacks: number; ms: number } | null;
  bloodthirst: { hpPerKill: number } | null;
  spellEcho: { chancePct: number; powerPct: number; chain: boolean } | null;
  stillness: {
    rampMs: number;
    maxSpellDamagePct: number;
    lightningKnockbackPct: number;
  } | null;
  combustion: { critChancePct: number; critDamagePct: number } | null;
  spellCritBurn: { dps: number } | null;
  powderKeg: { damage: number; fuseMs: number; radiusWu: number } | null;
  damageVsControlPct: number;
  critVsControlPct: number;
  /** Extra crit chance on melee weapon hits (Gambler's Edge). */
  meleeCritChancePct: number;
  /** Crit damage banked by melee kills, decaying (Gambler's Edge). */
  critDamageOnMeleeKill: {
    pctPerStack: number;
    maxStacks: number;
    ms: number;
  } | null;
  /** A melee crit's bleed share and window (Gambler's Edge). */
  meleeCritBleed: { pct: number; ms: number } | null;
  /** Attack and move speed after a melee hit (Second Cut). */
  meleeHaste: {
    attackSpeedPct: number;
    moveSpeedPct: number;
    ms: number;
  } | null;
  /** Extra melee damage against controlled enemies (Second Cut). */
  meleeDamageVsControlPct: number;
  /** Melee hits shorten cooling spells by this much (Second Cut). */
  meleeCooldownRefund: { ms: number } | null;
  /** Extra melee damage against fire-DoT enemies (Fury of Flames). */
  meleeDamageVsBurningPct: number;
  /** Extra spell damage against enemies in melee reach (Fury of Flames). */
  spellDamageInMeleeRangePct: number;
  /** Melee hits carry a random elemental rider worth the spell power bonus. */
  meleeElementalRider: boolean;
  /** Spells on a close target also deal slashing damage (Fury of Flames). */
  spellPhysicalRider: { rangeWu: number } | null;
  /** Armour per enemy standing inside range (Bone Guard). */
  armourPerEnemyInRange: { armour: number; rangeWu: number } | null;
  /** Armour worth a share of max HP (Sentinel). */
  armourFromMaxHpPct: number;
  /** Lifesteal worth a share of max HP (Sentinel). */
  lifestealFromMaxHpPct: number;
  /** Weapon damage each ally kill adds for the fight (Bone Guard). */
  allyKillWeaponDamage: { pctPerKill: number } | null;
  /** Melee kills heal every living ally for this share of its max HP. */
  meleeKillHealAlliesPct: number;
  /** Fire and shadow spells' burn, and the blast a death in its window makes. */
  elementSpellBurn: {
    burnPct: number;
    burnMs: number;
    explodePct: number;
    radiusWu: number;
  } | null;
  /** Extra duration on every control the player applies (percent). */
  controlDurationPct: number;
  /** Move speed after a melee crit, and after a spell crit, tracked apart. */
  critMoveSpeed: { meleePct: number; spellPct: number; ms: number } | null;
  /** Crit damage worth this share of the frost damage bonus (percent). */
  frostCritDamagePct: number;
  /** Control effects roll crit on their own and last longer on a crit. */
  controlCrit: boolean;
  /** Once a night below this HP: a free cast at a multiple radius. */
  lowHpNova: {
    hpPct: number;
    spellId: string;
    radiusMult: number;
  } | null;
  /** Extra crit chance on spell hits (percent). */
  spellCritChancePct: number;
  /** Extra crit damage on spell hits (percent). */
  spellCritDamagePct: number;
  /** Crit damage each kill of the night adds to spell hits (percent). */
  spellCritDamagePerKillPct: number;
  /** The spell a heads flip casts for free (Reckless Spellweaving). */
  coinHeadsFreeSpell: { spellId: string } | null;
  /** The low-health free cast burst, once a night (Last Ember). */
  lowHpFreeCasts: {
    hpPct: number;
    spellId: string;
    casts: number;
    intervalMs: number;
  } | null;
  empoweredBomb: { cooldownMs: number; multiplier: number } | null;
  rewind: { windowMs: number; wardMs: number } | null;
  refuseDeath: { hpFloor: number; wardMs: number } | null;
  /** Damage-taken multiplier while a spell channel is running (Still Hour). */
  channelGuard: { damageTakenMult: number } | null;
  /** Damage reduction while any spell cast runs (Due Time). */
  castGuard: { pct: number } | null;
  /** Planted flat reduction (Hold the Line). */
  holdTheLine: { stepMs: number; decayMs: number; maxSteps: number } | null;
  /** Flat reduction that rises as health falls (Unbowed). */
  lowHpReduction: { maxBonus: number; fromHpPct: number } | null;
  /** Flat reduction from consecutive hits taken (Grit). */
  gritStacks: {
    perStack: number;
    maxStacks: number;
    holdMs: number;
  } | null;
  /** Damage and flat reduction below a health threshold (Last Stand). */
  cornered: {
    hpPct: number;
    damagePct: number;
    flatReduction: number;
  } | null;
  /** Every wind learned, in threshold order (Second through Sixth). */
  windHeals: Array<{ hpPct: number; healPct: number; ms: number }>;
  /** Iron Stomach: extra healing received, percent. */
  healingReceived: { pct: number } | null;
  /** Bulwark Stance: armour while the melee weapon slashes. */
  slashingArmour: { armour: number } | null;
  /** Regenerate: out-of-combat healing a second, percent of max HP. */
  outOfCombatRegen: { hpPctPerSec: number; delayMs: number } | null;
  /** Shieldwall: ranged damage cut while every armour slot is mail. */
  mailRangedGuard: { reductionPct: number } | null;
  /** Stubborn: chance to ignore an enemy crit. */
  critIgnore: { chancePct: number } | null;
  /** Thunderous Rebuke: the shockwave every `hits` hits taken. */
  thunderousRebuke: {
    hits: number;
    weaponDamagePct: number;
    maxHpPct: number;
    knockbackWu: number;
    radiusWu: number;
  } | null;
  /** Undying Will: melee damage scaling up as health falls to 0. */
  lowHpMeleeDamage: { maxBonusPct: number; fromHpPct: number } | null;
  /** Nine Lives: hits ignored once the player is at 1 HP. */
  nineLives: { hits: number } | null;
  /** Armour per hit taken, refreshed by each new hit (Adaptive Armor). */
  armourStacks: {
    armourPerRank: number;
    maxStacks: number;
    ms: number;
  } | null;
  stillField: { stillMs: number; multiplier: number } | null;
  timeStop: { cooldownMs: number; radiusWu: number; stunMs: number } | null;
  movingSpeed: { rampMs: number; minPct: number; maxPct: number } | null;
  cooldownReset: { cooldownMs: number } | null;
  enemyPhase: boolean;
  dodge: { chancePct: number } | null;
  reflectIgnoredHit: { stunMs: number } | null;
  stunDouble: { chancePct: number; multiplier: number } | null;
  slowTrail: {
    dropMs: number;
    lifeMs: number;
    radiusWu: number;
    slowPct: number;
  } | null;
  slowStrength: { pct: number; aoeRadiusPct: number } | null;
  lineStun: {
    chancePct: number;
    stunMs: number;
    widthWu: number;
    lengthWu: number;
  } | null;
  /** Chance a failed crit roll is taken again (Loaded Dice). */
  critReroll: { chancePct: number } | null;
  /** The wager coin's own windows (Copper Coin); null = no coin. */
  coin: {
    winChancePct: number;
    payoutMs: number;
    penaltyMs: number;
  } | null;
  /** Extra heads chance the tree's nodes add to the coin (percent). */
  coinBiasPct: number;
  /** Multiplier on the coin's payout and cut (Double or Nothing). */
  coinDoubleMult: number;
  /** Gold a heads flip pays (Jackpot). */
  coinGold: number;
  /** Attack and move speed while the coin is heads (The House Always Wins). */
  coinHeadsHaste: { attackSpeedPct: number; moveSpeedPct: number } | null;
  /** A guaranteed crit every `hits` hits (The Twenty-First). */
  sureCrit: { hits: number } | null;
  /** Weapon damage from crit chance (Sharp Edge). */
  critWeaponDamage: { damage: number; perCritPct: number } | null;
  /** An enemy crit taken may be parried by rolling your crit chance (Snake Eyes). */
  snakeEyes: boolean;
  /** Extra crit damage on every `every`-th crit (Lucky 7). */
  luckySeven: { every: number; pct: number } | null;
  /** Crit damage that rises as health falls (All In). */
  critDamageAtLowHp: { maxPct: number } | null;
  /** Crit is rolled twice, and a double crit hits harder (Oddsmaker). */
  doubleCrit: { bonusPct: number } | null;
  /** Every hit taken rolls crit, halving it; a lethal roll survives (Fate's Favour). */
  fateRoll: { wardMs: number } | null;
  /** Zombies the night raises (Grave Gift, Gravecall). */
  zombies: number;
  /** Wraiths the night raises (Spirit Caller, Deathless Vow). */
  wraiths: number;
  /** Extra lifesteal only the wraiths get (Deathless Vow). */
  wraithLifeStealPct: number;
  /** Gravecall's revive charge, if the node is learned. */
  zombieRevive: {
    kills: number;
    allyKillsCount: number;
    reductionPerRank: number;
  } | null;
  /** Cold Hands: melee ally hits slow inside the frost window. */
  allyOnHitSlow: { slowPct: number; ms: number; windowMs: number } | null;
  /** Requiem: spell vamp granted by each ally hit. */
  allySpellVamp: { pct: number; ms: number } | null;
  /** Choir Initiate: max HP per summon. */
  summonMaxHp: number;
  /** Chorus Master: attack speed per ally currently summoned. */
  chorusSpeed: { pctPerAlly: number } | null;
  /** Necrotic Bloom: share of a frost spell's damage repeated as shadow. */
  frostShadowRiderPct: number;
  /** Grave Pact: the window an ally's death opens. */
  gravePact: {
    healPct: number;
    ms: number;
    damageTakenMult: number;
  } | null;
  /** Deathless: Shadowform's length, spell damage and twin bolts. */
  deathlessShadowform: {
    durationMs: number;
    spellDamagePct: number;
    shadowDamagePct: number;
    boltPowerPct: number;
  } | null;
  /** Deathless Vow: share of wraith damage the player heals. */
  allyDamageHealPct: number;
  /** Allies slow enemies near them (Grave Hour rank 3). */
  allySlowAura: { radiusWu: number; slowPct: number } | null;
  /** Spell vamp while the wager coin is heads (Roll the Bones rank 2). */
  coinHeadsSpellVampPct: number;
  /** Spell vamp rising as health falls (Undying rank 2). */
  lowHpSpellVamp: { maxPct: number; fromHpPct: number } | null;
  /** Allies gain crit chance and crit damage (Roll the Bones rank 3). */
  allyCrit: { chancePct: number; damagePct: number } | null;
  /** Max HP per ally currently summoned (Undying rank 3). */
  summonedMaxHp: { pctPerAlly: number } | null;
};

/** Nothing learned: every behaviour off. */
export function emptyAbilities(): TalentAbilities {
  return {
    wideArc: null,
    sweeping: null,
    riposte: null,
    riposteWardMs: 0,
    hangOn: null,
    heavyBlow: null,
    flurry: null,
    crushingBlow: null,
    momentum: null,
    bloodthirst: null,
    spellEcho: null,
    stillness: null,
    combustion: null,
    spellCritBurn: null,
    powderKeg: null,
    damageVsControlPct: 0,
    critVsControlPct: 0,
    meleeCritChancePct: 0,
    critDamageOnMeleeKill: null,
    meleeCritBleed: null,
    meleeHaste: null,
    meleeDamageVsControlPct: 0,
    meleeCooldownRefund: null,
    meleeDamageVsBurningPct: 0,
    spellDamageInMeleeRangePct: 0,
    meleeElementalRider: false,
    spellPhysicalRider: null,
    armourPerEnemyInRange: null,
    armourFromMaxHpPct: 0,
    lifestealFromMaxHpPct: 0,
    allyKillWeaponDamage: null,
    meleeKillHealAlliesPct: 0,
    elementSpellBurn: null,
    controlDurationPct: 0,
    critMoveSpeed: null,
    frostCritDamagePct: 0,
    controlCrit: false,
    lowHpNova: null,
    spellCritChancePct: 0,
    spellCritDamagePct: 0,
    spellCritDamagePerKillPct: 0,
    coinHeadsFreeSpell: null,
    lowHpFreeCasts: null,
    empoweredBomb: null,
    rewind: null,
    refuseDeath: null,
    channelGuard: null,
    castGuard: null,
    holdTheLine: null,
    lowHpReduction: null,
    gritStacks: null,
    cornered: null,
    windHeals: [],
    healingReceived: null,
    slashingArmour: null,
    outOfCombatRegen: null,
    mailRangedGuard: null,
    critIgnore: null,
    thunderousRebuke: null,
    lowHpMeleeDamage: null,
    nineLives: null,
    armourStacks: null,
    stillField: null,
    timeStop: null,
    movingSpeed: null,
    cooldownReset: null,
    enemyPhase: false,
    dodge: null,
    reflectIgnoredHit: null,
    stunDouble: null,
    slowTrail: null,
    slowStrength: null,
    lineStun: null,
    critReroll: null,
    coin: null,
    coinBiasPct: 0,
    coinDoubleMult: 1,
    coinGold: 0,
    coinHeadsHaste: null,
    sureCrit: null,
    critWeaponDamage: null,
    snakeEyes: false,
    luckySeven: null,
    critDamageAtLowHp: null,
    doubleCrit: null,
    fateRoll: null,
    zombies: 0,
    wraiths: 0,
    wraithLifeStealPct: 0,
    zombieRevive: null,
    allyOnHitSlow: null,
    allySpellVamp: null,
    summonMaxHp: 0,
    chorusSpeed: null,
    frostShadowRiderPct: 0,
    gravePact: null,
    deathlessShadowform: null,
    allyDamageHealPct: 0,
    allySlowAura: null,
    coinHeadsSpellVampPct: 0,
    lowHpSpellVamp: null,
    allyCrit: null,
    summonedMaxHp: null,
  };
}

/** One node ability at `rank` ranks: chances scale, durations and caps do not. */
export function abilityAtRank(
  ability: TalentAbility,
  rank: number,
): TalentAbility {
  if (rank <= 1) return ability;
  switch (ability.kind) {
    case "sweepingStrikes":
    case "heavyBlow":
    case "spellEcho":
      return { ...ability, chancePct: ability.chancePct * rank };
    case "flurryStacks":
    case "momentumStacks":
      return { ...ability, pctPerStack: ability.pctPerStack * rank };
    case "damageVsControlPct":
    case "critVsControlPct":
      return { ...ability, pct: ability.pct * rank };
    case "dodgeHit":
    case "stunDurationDouble":
    case "lineStun":
    case "critReroll":
    case "coinBias":
      return { ...ability, chancePct: ability.chancePct * rank };
    case "coinDouble":
      // Each rank doubles the coin again (×2, then ×4).
      return { ...ability, multiplier: ability.multiplier ** rank };
    case "coinGold":
      return { ...ability, gold: ability.gold * rank };
    case "coinHeadsHaste":
      return {
        ...ability,
        attackSpeedPct: ability.attackSpeedPct * rank,
        moveSpeedPct: ability.moveSpeedPct * rank,
      };
    case "critWeaponDamage":
      return { ...ability, damage: ability.damage * rank };
    case "doubleCrit":
      return { ...ability, bonusPct: ability.bonusPct * rank };
    case "luckySeven": {
      const pct =
        ability.pctByRank[Math.min(rank, ability.pctByRank.length) - 1] ??
        ability.pctByRank.at(-1) ??
        0;
      return { ...ability, pctByRank: [pct] };
    }
    // Each rank of The Twenty-First counts five hits sooner.
    case "sureCrit":
      return { ...ability, hits: Math.max(2, ability.hits - (rank - 1) * 5) };
    case "movingSpeed":
      return { ...ability, maxPct: ability.maxPct * rank };
    case "slowTrail":
      // Echo Step: each rank lengthens the dot and deepens its slow.
      return {
        ...ability,
        lifeMs: ability.lifeMs * rank,
        slowPct: ability.slowPct * rank,
      };
    case "slowStrength":
    case "castGuard":
      return { ...ability, pctPerRank: ability.pctPerRank * rank };
    case "holdTheLine":
      // Each rank plants one step further.
      return { ...ability, maxSteps: ability.maxSteps * rank };
    case "gritStacks":
      return { ...ability, perStack: ability.perStack * rank };
    case "armourStacks":
      // Adaptive Armor pays more armour per hit at each rank.
      return { ...ability, armourPerRank: ability.armourPerRank * rank };
    case "healingReceived":
      return { ...ability, pct: ability.pct * rank };
    case "slashingArmour":
      return { ...ability, armour: ability.armour * rank };
    case "outOfCombatRegen":
      return { ...ability, hpPctPerSec: ability.hpPctPerSec * rank };
    case "zombieRevive":
      return { ...ability, reductionPerRank: ability.reductionPerRank * rank };
    case "chorusSpeed":
      return { ...ability, pctPerAlly: ability.pctPerAlly * rank };
    case "frostShadowRider":
      return { ...ability, pct: ability.pct * rank };
    default:
      return ability;
  }
}

/**
 * One node's whole effect at `rank`, resolved the way the runtime reads it:
 * modifiers and proc chances scale with rank, and each ability resolves its
 * own per-rank values. Rank 0 reads as rank 1, so an unlearned card still
 * says what the first vigil buys.
 */
export function nodeEffectAt(node: TalentNodeDef, rank: number): TalentEffect {
  const r = Math.min(node.maxRank, Math.max(1, Math.floor(rank) || 1));
  return {
    modifiers: node.perRank.modifiers.map((m) => scaleModifier(m, r)),
    procs: node.perRank.procs.map((p, i) =>
      scaleProc(p, r, nodeSource(node, i)),
    ),
    abilities: (node.perRank.abilities ?? []).map((a) => abilityAtRank(a, r)),
  };
}

/** Adds this source to a low-HP reduction that may already have one. */
function stackLowHpReduction(
  cur: TalentAbilities["lowHpReduction"],
  a: Extract<TalentAbility, { kind: "lowHpReduction" }>,
) {
  return {
    maxBonus: (cur?.maxBonus ?? 0) + a.maxBonus,
    // The wider window starts the falloff higher, so it covers both.
    fromHpPct: Math.max(cur?.fromHpPct ?? 0, a.fromHpPct),
  };
}

/** Tree behaviours with combat state; true when `a` was one of them. */
function addStatefulAbility(out: TalentAbilities, a: TalentAbility): boolean {
  switch (a.kind) {
    case "risenZombie":
      out.zombies += a.count;
      return true;
    case "risenWraith":
      out.wraiths += a.count;
      out.wraithLifeStealPct += a.lifeStealPct ?? 0;
      return true;
    case "zombieRevive":
      out.zombieRevive = {
        kills: a.kills,
        allyKillsCount: a.allyKillsCount,
        reductionPerRank:
          (out.zombieRevive?.reductionPerRank ?? 0) + a.reductionPerRank,
      };
      return true;
    case "allyOnHitSlow":
      out.allyOnHitSlow = {
        slowPct: a.slowPct,
        ms: a.ms,
        windowMs: a.windowMs,
      };
      return true;
    case "spellVampOnAllyHit":
      out.allySpellVamp = {
        pct: (out.allySpellVamp?.pct ?? 0) + a.pct,
        ms: Math.max(out.allySpellVamp?.ms ?? 0, a.ms),
      };
      return true;
    case "summonMaxHp":
      out.summonMaxHp += a.hp;
      return true;
    case "chorusSpeed":
      out.chorusSpeed = {
        pctPerAlly: (out.chorusSpeed?.pctPerAlly ?? 0) + a.pctPerAlly,
      };
      return true;
    case "frostShadowRider":
      out.frostShadowRiderPct += a.pct;
      return true;
    case "gravePact":
      out.gravePact = {
        healPct: a.healPct,
        ms: a.ms,
        damageTakenMult: a.damageTakenMult,
      };
      return true;
    case "deathlessShadowform":
      out.deathlessShadowform = {
        durationMs: a.durationMs,
        spellDamagePct: a.spellDamagePct,
        shadowDamagePct: a.shadowDamagePct,
        boltPowerPct: a.boltPowerPct,
      };
      return true;
    case "allyDamageHeal":
      out.allyDamageHealPct += a.healPct;
      return true;
    case "allySlowAura":
      out.allySlowAura = { radiusWu: a.radiusWu, slowPct: a.slowPct };
      return true;
    case "coinHeadsSpellVamp":
      out.coinHeadsSpellVampPct += a.pct;
      return true;
    case "lowHpSpellVamp":
      out.lowHpSpellVamp = {
        maxPct: (out.lowHpSpellVamp?.maxPct ?? 0) + a.maxPct,
        fromHpPct: a.fromHpPct,
      };
      return true;
    case "allyCrit":
      out.allyCrit = {
        chancePct: (out.allyCrit?.chancePct ?? 0) + a.chancePct,
        damagePct: (out.allyCrit?.damagePct ?? 0) + a.damagePct,
      };
      return true;
    case "summonedMaxHp":
      out.summonedMaxHp = {
        pctPerAlly: (out.summonedMaxHp?.pctPerAlly ?? 0) + a.pctPerAlly,
      };
      return true;
    case "stillness":
      out.stillness = {
        rampMs: a.rampMs,
        maxSpellDamagePct: a.maxSpellDamagePct,
        lightningKnockbackPct: a.lightningKnockbackPct,
      };
      return true;
    case "combustion":
      out.combustion = {
        critChancePct: a.critChancePct,
        critDamagePct: a.critDamagePct,
      };
      return true;
    case "spellCritBurn":
      out.spellCritBurn = { dps: a.dps };
      return true;
    case "powderKeg":
      out.powderKeg = {
        damage: a.damage,
        fuseMs: a.fuseMs,
        radiusWu: a.radiusWu,
      };
      return true;
    case "damageVsControlPct":
      out.damageVsControlPct = a.pct;
      return true;
    case "critVsControlPct":
      out.critVsControlPct = a.pct;
      return true;
    case "meleeCritChance":
      out.meleeCritChancePct += a.pct;
      return true;
    case "critDamageOnMeleeKill":
      out.critDamageOnMeleeKill = {
        pctPerStack: a.pctPerStack,
        maxStacks: a.maxStacks,
        ms: a.ms,
      };
      return true;
    case "meleeCritBleed":
      out.meleeCritBleed = { pct: a.pct, ms: a.ms };
      return true;
    case "meleeHasteOnHit":
      out.meleeHaste = {
        attackSpeedPct: a.attackSpeedPct,
        moveSpeedPct: a.moveSpeedPct,
        ms: a.ms,
      };
      return true;
    case "meleeDamageVsControl":
      out.meleeDamageVsControlPct += a.pct;
      return true;
    case "meleeCooldownRefund":
      out.meleeCooldownRefund = { ms: a.ms };
      return true;
    case "meleeDamageVsBurning":
      out.meleeDamageVsBurningPct += a.pct;
      return true;
    case "spellDamageInMeleeRange":
      out.spellDamageInMeleeRangePct += a.pct;
      return true;
    case "meleeElementalRider":
      out.meleeElementalRider = true;
      return true;
    case "spellPhysicalRider":
      out.spellPhysicalRider = { rangeWu: a.rangeWu };
      return true;
    case "armourPerEnemyInRange":
      out.armourPerEnemyInRange = {
        armour: a.armour,
        rangeWu: a.rangeWu,
      };
      return true;
    case "armourFromMaxHp":
      out.armourFromMaxHpPct += a.pct;
      return true;
    case "lifestealFromMaxHp":
      out.lifestealFromMaxHpPct += a.pct;
      return true;
    case "allyKillWeaponDamage":
      out.allyKillWeaponDamage = { pctPerKill: a.pctPerKill };
      return true;
    case "meleeKillHealAllies":
      out.meleeKillHealAlliesPct += a.healPct;
      return true;
    case "elementSpellBurn":
      out.elementSpellBurn = {
        burnPct: a.burnPct,
        burnMs: a.burnMs,
        explodePct: a.explodePct,
        radiusWu: a.radiusWu,
      };
      return true;
    case "controlDuration":
      out.controlDurationPct += a.pct;
      return true;
    case "critMoveSpeed":
      out.critMoveSpeed = {
        meleePct: a.meleePct,
        spellPct: a.spellPct,
        ms: a.ms,
      };
      return true;
    case "frostCritDamage":
      out.frostCritDamagePct += a.pctOfFrost;
      return true;
    case "controlCrit":
      out.controlCrit = true;
      return true;
    case "lowHpNova":
      out.lowHpNova = {
        hpPct: a.hpPct,
        spellId: a.spellId,
        radiusMult: a.radiusMult,
      };
      return true;
    case "spellCritChance":
      out.spellCritChancePct += a.pct;
      return true;
    case "spellCritDamage":
      out.spellCritDamagePct += a.pct;
      out.spellCritDamagePerKillPct += a.pctPerKill;
      return true;
    case "coinHeadsFreeSpell":
      out.coinHeadsFreeSpell = { spellId: a.spellId };
      return true;
    case "lowHpFreeCasts":
      out.lowHpFreeCasts = {
        hpPct: a.hpPct,
        spellId: a.spellId,
        casts: a.casts,
        intervalMs: a.intervalMs,
      };
      return true;
    case "empoweredBomb":
      out.empoweredBomb = {
        cooldownMs: a.cooldownMs,
        multiplier: a.multiplier,
      };
      return true;
    case "rewind":
      out.rewind = { windowMs: a.windowMs, wardMs: a.wardMs };
      return true;
    case "refuseDeath":
      out.refuseDeath = { hpFloor: a.hpFloor, wardMs: a.wardMs };
      return true;
    case "holdTheLine":
      out.holdTheLine = {
        stepMs: a.stepMs,
        decayMs: a.decayMs,
        maxSteps: a.maxSteps,
      };
      return true;
    case "lowHpReduction":
      // Every source adds. A node and a pact that both grant this sum.
      out.lowHpReduction = stackLowHpReduction(out.lowHpReduction, a);
      return true;
    case "gritStacks":
      out.gritStacks = {
        perStack: a.perStack,
        maxStacks: a.maxStacks,
        holdMs: a.holdMs,
      };
      return true;
    case "cornered":
      out.cornered = {
        hpPct: a.hpPct,
        damagePct: a.damagePct,
        flatReduction: a.flatReduction,
      };
      return true;
    case "windHeal":
      out.windHeals.push({
        hpPct: a.hpPct,
        healPct: a.healPct,
        ms: a.ms,
      });
      return true;
    case "healingReceived":
      out.healingReceived = { pct: a.pct };
      return true;
    case "slashingArmour":
      out.slashingArmour = { armour: a.armour };
      return true;
    case "outOfCombatRegen":
      out.outOfCombatRegen = {
        hpPctPerSec: a.hpPctPerSec,
        delayMs: a.delayMs,
      };
      return true;
    case "mailRangedGuard":
      out.mailRangedGuard = { reductionPct: a.reductionPct };
      return true;
    case "critIgnore":
      out.critIgnore = { chancePct: a.chancePct };
      return true;
    case "thunderousRebuke":
      out.thunderousRebuke = {
        hits: a.hits,
        weaponDamagePct: a.weaponDamagePct,
        maxHpPct: a.maxHpPct,
        knockbackWu: a.knockbackWu,
        radiusWu: a.radiusWu,
      };
      return true;
    case "lowHpMeleeDamage":
      out.lowHpMeleeDamage = {
        maxBonusPct: a.maxBonusPct,
        fromHpPct: a.fromHpPct,
      };
      return true;
    case "nineLives":
      out.nineLives = { hits: a.hits };
      return true;
    case "armourStacks":
      out.armourStacks = {
        armourPerRank: a.armourPerRank,
        maxStacks: a.maxStacks,
        ms: a.ms,
      };
      return true;
    case "channelGuard":
      out.channelGuard = { damageTakenMult: a.damageTakenMult };
      return true;
    case "castGuard": {
      const cur = out.castGuard;
      out.castGuard = { pct: Math.max(cur?.pct ?? 0, a.pctPerRank) };
      return true;
    }
    case "stillField":
      out.stillField = { stillMs: a.stillMs, multiplier: a.multiplier };
      return true;
    case "timeStop":
      out.timeStop = {
        cooldownMs: a.cooldownMs,
        radiusWu: a.radiusWu,
        stunMs: a.stunMs,
      };
      return true;
    case "movingSpeed":
      out.movingSpeed = {
        rampMs: a.rampMs,
        minPct: Math.min(a.minPct, a.maxPct),
        maxPct: a.maxPct,
      };
      return true;
    case "cooldownReset":
      out.cooldownReset = { cooldownMs: a.cooldownMs };
      return true;
    case "enemyPhase":
      out.enemyPhase = true;
      return true;
    case "dodgeHit":
      out.dodge = { chancePct: a.chancePct };
      return true;
    case "reflectIgnoredHit":
      out.reflectIgnoredHit = { stunMs: a.stunMs };
      return true;
    case "stunDurationDouble":
      out.stunDouble = {
        chancePct: a.chancePct,
        multiplier: a.multiplier,
      };
      return true;
    case "slowTrail":
      out.slowTrail = {
        dropMs: a.dropMs,
        lifeMs: a.lifeMs,
        radiusWu: a.radiusWu,
        slowPct: a.slowPct,
      };
      return true;
    case "slowStrength": {
      const cur = out.slowStrength;
      out.slowStrength = {
        pct: (cur?.pct ?? 0) + a.pctPerRank,
        aoeRadiusPct: Math.max(cur?.aoeRadiusPct ?? 0, a.aoeRadiusPct),
      };
      return true;
    }
    case "lineStun":
      out.lineStun = {
        chancePct: a.chancePct,
        stunMs: a.stunMs,
        widthWu: a.widthWu,
        lengthWu: a.lengthWu,
      };
      return true;
    case "critReroll":
      out.critReroll = {
        chancePct: Math.min(
          100,
          (out.critReroll?.chancePct ?? 0) + a.chancePct,
        ),
      };
      return true;
    case "coinFlip":
      // The first coin starts the wager; the other coin nodes adjust it after.
      out.coin ??= {
        winChancePct: a.winChancePct,
        payoutMs: a.payoutMs,
        penaltyMs: a.penaltyMs,
      };
      return true;
    case "coinBias":
      out.coinBiasPct += a.chancePct;
      return true;
    case "coinDouble":
      out.coinDoubleMult *= a.multiplier;
      return true;
    case "coinGold":
      out.coinGold += a.gold;
      return true;
    case "coinHeadsHaste": {
      const cur = out.coinHeadsHaste;
      out.coinHeadsHaste = {
        attackSpeedPct: (cur?.attackSpeedPct ?? 0) + a.attackSpeedPct,
        moveSpeedPct: (cur?.moveSpeedPct ?? 0) + a.moveSpeedPct,
      };
      return true;
    }
    case "sureCrit":
      out.sureCrit = {
        hits: Math.min(out.sureCrit?.hits ?? Number.POSITIVE_INFINITY, a.hits),
      };
      return true;
    case "critWeaponDamage":
      out.critWeaponDamage = {
        damage: a.damage,
        perCritPct: Math.max(1, a.perCritPct),
      };
      return true;
    case "snakeEyes":
      out.snakeEyes = true;
      return true;
    case "luckySeven":
      out.luckySeven = {
        every: Math.max(1, a.every),
        pct: a.pctByRank[0] ?? 0,
      };
      return true;
    case "critDamageAtLowHp":
      // Every source adds. A node and a pact that both grant this sum.
      out.critDamageAtLowHp = {
        maxPct: (out.critDamageAtLowHp?.maxPct ?? 0) + a.maxPct,
      };
      return true;
    case "doubleCrit":
      out.doubleCrit = { bonusPct: a.bonusPct };
      return true;
    case "fateRoll":
      out.fateRoll = { wardMs: a.wardMs };
      return true;
    default:
      return false;
  }
}

function addAbility(out: TalentAbilities, a: TalentAbility): void {
  if (addStatefulAbility(out, a)) return;
  switch (a.kind) {
    case "wideArcStacks": {
      const cur = out.wideArc;
      out.wideArc = cur
        ? {
            pctPerStack: cur.pctPerStack + a.pctPerStack,
            maxStacks: Math.max(cur.maxStacks, a.maxStacks),
            ms: Math.max(cur.ms, a.ms),
          }
        : { pctPerStack: a.pctPerStack, maxStacks: a.maxStacks, ms: a.ms };
      return;
    }
    case "sweepingStrikes":
      out.sweeping = {
        chancePct: Math.min(100, (out.sweeping?.chancePct ?? 0) + a.chancePct),
      };
      return;
    case "riposte":
      if (!out.riposte) {
        out.riposte = {
          windowMs: a.windowMs,
          cooldownMs: a.cooldownMs,
          stunMs: a.stunMs,
        };
      }
      return;
    case "riposteWard":
      out.riposteWardMs = Math.max(out.riposteWardMs, a.invulnMs);
      return;
    case "hangOn":
      out.hangOn = {
        maxMultiplier: Math.max(
          out.hangOn?.maxMultiplier ?? 1,
          a.maxMultiplier,
        ),
      };
      return;
    case "heavyBlow":
      out.heavyBlow = {
        chancePct: Math.min(100, (out.heavyBlow?.chancePct ?? 0) + a.chancePct),
        multiplier: Math.max(out.heavyBlow?.multiplier ?? 1, a.multiplier),
      };
      return;
    case "flurryStacks": {
      const cur = out.flurry;
      out.flurry = cur
        ? {
            pctPerStack: cur.pctPerStack + a.pctPerStack,
            maxStacks: Math.max(cur.maxStacks, a.maxStacks),
            ms: Math.max(cur.ms, a.ms),
          }
        : { pctPerStack: a.pctPerStack, maxStacks: a.maxStacks, ms: a.ms };
      return;
    }
    case "crushingBlow":
      out.crushingBlow = {
        knockbackPct: Math.max(
          out.crushingBlow?.knockbackPct ?? 0,
          a.knockbackPct,
        ),
      };
      return;
    case "momentumStacks": {
      const cur = out.momentum;
      out.momentum = cur
        ? {
            pctPerStack: cur.pctPerStack + a.pctPerStack,
            maxStacks: Math.max(cur.maxStacks, a.maxStacks),
            ms: Math.max(cur.ms, a.ms),
          }
        : { pctPerStack: a.pctPerStack, maxStacks: a.maxStacks, ms: a.ms };
      return;
    }
    case "bloodthirst":
      out.bloodthirst = {
        hpPerKill: (out.bloodthirst?.hpPerKill ?? 0) + a.hpPerKill,
      };
      return;
    case "spellEcho":
      out.spellEcho = {
        chancePct: Math.min(100, (out.spellEcho?.chancePct ?? 0) + a.chancePct),
        powerPct: (out.spellEcho?.powerPct ?? 0) + a.powerPct,
        chain: (out.spellEcho?.chain ?? false) || a.chain === true,
      };
      return;
  }
}

function addEffectAbilities(out: TalentAbilities, effect: TalentEffect): void {
  for (const ability of effect.abilities ?? []) addAbility(out, ability);
}

/** Named behaviours of the learned talents (nodes, attunement, pacts). */
export function talentAbilities(
  catalog: TalentCatalog,
  talents: SaveTalents,
): TalentAbilities {
  const out = emptyAbilities();
  const spend = spendByTree(catalog, talents);
  for (const tree of catalog.trees) {
    for (const node of tree.nodes) {
      const rank = Math.min(node.maxRank, talentRank(talents, node.id));
      if (rank <= 0) continue;
      for (const ability of node.perRank.abilities ?? []) {
        addAbility(out, abilityAtRank(ability, rank));
      }
    }
    for (let tier = 1; tier <= attunementTierWith(spend, tree); tier++) {
      addEffectAbilities(out, attunementEffect(tree, tier));
    }
  }
  for (const pact of catalog.pacts) {
    addEffectAbilities(out, pactEffectWith(catalog, spend, pact));
  }
  return out;
}

/** Learned nodes, attunement and pact ranks as one stat bonus. */
export function talentBonus(
  catalog: TalentCatalog,
  talents: SaveTalents,
): StatBonus {
  const modifiers: StatModifier[] = [];
  const procs: OnHitProc[] = [];
  const spend = spendByTree(catalog, talents);
  for (const tree of catalog.trees) {
    for (const node of tree.nodes) {
      const rank = Math.min(node.maxRank, talentRank(talents, node.id));
      if (rank <= 0) continue;
      for (const m of node.perRank.modifiers) {
        modifiers.push(scaleModifier(m, rank));
      }
      node.perRank.procs.forEach((p, i) => {
        procs.push(scaleProc(p, rank, nodeSource(node, i)));
      });
    }
    addEffect(
      modifiers,
      procs,
      attunementTotal(tree, attunementTierWith(spend, tree)),
    );
  }
  for (const pact of catalog.pacts) {
    addEffect(modifiers, procs, pactEffectWith(catalog, spend, pact));
  }
  return { modifiers, procs };
}

/** Vigils earned: the saved total, or a credit for nights already won. */
function savedEarned(
  raw: Partial<SaveTalents> | null,
  catalog: TalentCatalog,
  nightsWon: number,
): number {
  const saved = raw?.earned;
  if (typeof saved === "number" && Number.isFinite(saved)) {
    return Math.max(0, Math.floor(saved));
  }
  return (
    catalog.config.startingPoints +
    Math.max(0, nightsWon) * catalog.config.pointsPerNightWon
  );
}

/** Ranks with unknown ids dropped and every rank clamped to its `maxRank`. */
export function clampTalentRanks(
  catalog: TalentCatalog,
  ranks: Record<string, number>,
): Record<string, number> {
  const wanted: Record<string, number> = {};
  for (const [id, v] of Object.entries(ranks)) {
    const loc = findTalent(catalog, id);
    if (!loc || typeof v !== "number" || !Number.isFinite(v)) continue;
    const rank = Math.min(loc.node.maxRank, Math.floor(v));
    if (rank > 0) wanted[id] = rank;
  }
  return wanted;
}

/** Saved ranks, clamped to maxRank, with unknown ids dropped. */
function savedRanks(
  raw: Partial<SaveTalents> | null,
  catalog: TalentCatalog,
): Record<string, number> {
  const ranks = raw?.ranks;
  if (!ranks || typeof ranks !== "object") return {};
  return clampTalentRanks(catalog, ranks as Record<string, number>);
}

/**
 * Replay the wanted ranks station by station so every gate still holds. A
 * chain may point at a node on the same station, so one pass over a station's
 * nodes is not enough: keep going while anything still learns, which also
 * makes the data file's node order irrelevant.
 */
function replayStations(
  catalog: TalentCatalog,
  wanted: Record<string, number>,
  earned: number,
): SaveTalents {
  let rebuilt: SaveTalents = { ranks: {}, earned };
  const stations = catalog.config.rowGates.length;
  for (let station = 1; station <= stations; station++) {
    for (const tree of catalog.trees) {
      const pending = tree.nodes
        .filter((n) => n.station === station && (wanted[n.id] ?? 0) > 0)
        .map((node) => ({ node, left: wanted[node.id] ?? 0 }));
      let progressed = pending.length > 0;
      while (progressed) {
        progressed = false;
        for (const item of pending) {
          while (item.left > 0) {
            const next = learnTalent(catalog, rebuilt, item.node.id);
            if (next === rebuilt) break;
            rebuilt = next;
            item.left -= 1;
            progressed = true;
          }
        }
      }
    }
  }
  return rebuilt;
}

/**
 * Every rank still fits the rules: row gates, chains and pick-one groups. The
 * replay (not a per-node check) is what makes same-station chains work, so this
 * is the one legality test the save repair and the economy sim both use.
 */
export function talentsLegal(
  catalog: TalentCatalog,
  ranks: Record<string, number>,
): boolean {
  const wanted = clampTalentRanks(catalog, ranks);
  const total = Object.values(wanted).reduce((a, b) => a + b, 0);
  const rebuilt = replayStations(catalog, wanted, total);
  return Object.entries(wanted).every(
    ([id, rank]) => talentRank(rebuilt, id) === rank,
  );
}

/**
 * Repair a loaded talent block: drop unknown ids, clamp ranks, then replay the
 * tree station by station. The replay keeps every saved rank the rules still
 * allow and skips the rest, so a rank orphaned by a data edit is refunded on its
 * own instead of clearing the whole build. Saves from before talents existed get
 * points for the nights already won.
 */
export function normalizeSaveTalents(
  raw: unknown,
  catalog: TalentCatalog,
  nightsWon: number,
): SaveTalents {
  const saved =
    raw && typeof raw === "object" ? (raw as Partial<SaveTalents>) : null;
  const earned = savedEarned(saved, catalog, nightsWon);
  const wanted = savedRanks(saved, catalog);
  return replayStations(catalog, wanted, earned);
}
