import type { OnHitProc, StatModifier } from "../../gear/gearTypes";
import { ATTUNEMENT_TIERS } from "../../talents/talentTypes";
import type {
  TalentAbility,
  TalentCatalog,
  TalentConfig,
  TalentEffect,
  TalentNodeDef,
  TalentPactDef,
  TalentRequirement,
  TalentTreeDef,
} from "../../talents/talentTypes";
import {
  ConfigLoadError,
  requireArray,
  requireRecord,
  requireString,
  requireNonNegative,
  requirePositiveInt,
  requireWholeNumber,
} from "./configValidation";
import {
  normalizeOnHitProc,
  normalizeStatModifier,
} from "./normalizeModifiers";

export const TALENTS_FILE_BOOT_KEYS = ["config", "trees", "pacts"] as const;
export const TALENTS_CONFIG_BOOT_KEYS = [
  "pointsPerNightWon",
  "pointsPerNightLost",
  "startingPoints",
  "rowGates",
  "capstoneAttunement",
  "pactGates",
  "freeResetAfterLoss",
] as const;
export const TALENTS_TREE_BOOT_KEYS = [
  "id",
  "name",
  "icon",
  "nodes",
  "attunement",
] as const;
export const TALENTS_NODE_BOOT_KEYS = [
  "station",
  "attunement",
  "maxRank",
  "requires",
  "description",
  "perRank",
  "modifiers",
  "procs",
  "abilities",
] as const;
export const TALENTS_ABILITY_BOOT_KEYS = [
  "kind",
  "pctPerStack",
  "maxStacks",
  "ms",
  "chancePct",
  "windowMs",
  "cooldownMs",
  "stunMs",
  "invulnMs",
  "maxMultiplier",
  "multiplier",
  "knockbackPct",
  "hpPerKill",
  "powerPct",
  "chain",
  "rampMs",
  "maxSpellDamagePct",
  "lightningKnockbackPct",
  "critDamagePct",
  "dps",
  "damage",
  "fuseMs",
  "radiusWu",
  "rangeWu",
  "pct",
  "pctPerKill",
  "multiplier",
  "windowMs",
  "wardMs",
  "hpFloor",
  "stillMs",
  "minPct",
  "maxPct",
  "dropMs",
  "lifeMs",
  "slowPct",
  "pctPerRank",
  "aoeRadiusPct",
  "widthWu",
  "lengthWu",
  "every",
  "pctByRank",
  "perCritPct",
  "gold",
  "attackSpeedPct",
  "moveSpeedPct",
  "meleePct",
  "spellPct",
  "pctOfFrost",
  "radiusMult",
  "count",
  "lifeStealPct",
  "kills",
  "allyKillsCount",
  "reductionPerRank",
  "hp",
  "healPct",
  "damageTakenMult",
  "stepMs",
  "decayMs",
  "maxSteps",
  "maxBonus",
  "fromHpPct",
  "perStack",
  "maxStacks",
  "holdMs",
  "hpPct",
  "damagePct",
  "flatReduction",
  "hpPctPerSec",
  "delayMs",
  "reductionPct",
  "weaponDamagePct",
  "knockbackWu",
  "maxBonusPct",
  "maxHpPct",
  "armour",
  "armourPerRank",
  "durationMs",
  "spellDamagePct",
  "shadowDamagePct",
  "boltPowerPct",
  "pctPerAlly",
  "burnPct",
  "burnMs",
  "explodePct",
  "spellId",
  "casts",
  "intervalMs",
] as const;
export const TALENTS_REQUIREMENT_BOOT_KEYS = ["node", "minRank"] as const;
export const TALENTS_PACT_BOOT_KEYS = [
  "id",
  "name",
  "icon",
  "trees",
  "ranks",
] as const;

function ascending(values: number[], path: string): number[] {
  for (let i = 1; i < values.length; i++) {
    if (values[i]! <= values[i - 1]!) {
      throw new ConfigLoadError(`Expected ascending values at ${path}`);
    }
  }
  return values;
}

/** A non-empty, strictly ascending array of numbers (the ladder or the pact gates). */
function ladder(row: Record<string, unknown>, key: string): number[] {
  const path = `config.${key}`;
  const values = ascending(
    requireArray(row[key], path).map((v, i) =>
      requireNonNegative(v, `${path}[${i}]`),
    ),
    path,
  );
  if (values.length === 0) {
    throw new ConfigLoadError(`Expected at least one rung at ${path}`);
  }
  return values;
}

function normalizeConfig(raw: unknown): TalentConfig {
  const row = requireRecord(raw, "config");
  const rowGates = ladder(row, "rowGates");
  return {
    pointsPerNightWon: requireNonNegative(
      row.pointsPerNightWon,
      "config.pointsPerNightWon",
    ),
    pointsPerNightLost: requireNonNegative(
      row.pointsPerNightLost,
      "config.pointsPerNightLost",
    ),
    startingPoints: requireNonNegative(
      row.startingPoints,
      "config.startingPoints",
    ),
    rowGates,
    capstoneAttunement: requireNonNegative(
      row.capstoneAttunement,
      "config.capstoneAttunement",
    ),
    pactGates: ladder(row, "pactGates"),
    freeResetAfterLoss: row.freeResetAfterLoss === true,
  };
}

function normalizeAbility(raw: unknown, path: string): TalentAbility {
  const row = requireRecord(raw, path);
  const kind = requireString(row.kind, `${path}.kind`);
  const n = (key: string) => requireNonNegative(row[key], `${path}.${key}`);
  const whole = (key: string) => requirePositiveInt(row[key], `${path}.${key}`);
  switch (kind) {
    case "wideArcStacks":
      return {
        kind,
        pctPerStack: n("pctPerStack"),
        maxStacks: whole("maxStacks"),
        ms: whole("ms"),
      };
    case "sweepingStrikes":
      return { kind, chancePct: n("chancePct") };
    case "riposte":
      return {
        kind,
        windowMs: whole("windowMs"),
        cooldownMs: whole("cooldownMs"),
        stunMs: whole("stunMs"),
      };
    case "riposteWard":
      return { kind, invulnMs: whole("invulnMs") };
    case "hangOn":
      return { kind, maxMultiplier: n("maxMultiplier") };
    case "heavyBlow":
      return { kind, chancePct: n("chancePct"), multiplier: n("multiplier") };
    case "flurryStacks":
    case "momentumStacks":
      return {
        kind,
        pctPerStack: n("pctPerStack"),
        maxStacks: whole("maxStacks"),
        ms: whole("ms"),
      };
    case "crushingBlow":
      return { kind, knockbackPct: n("knockbackPct") };
    case "bloodthirst":
      return { kind, hpPerKill: whole("hpPerKill") };
    case "spellEcho":
      return {
        kind,
        chancePct: n("chancePct"),
        powerPct: n("powerPct"),
        ...(row.chain === true ? { chain: true } : {}),
      };
    case "stillness":
      return {
        kind,
        rampMs: whole("rampMs"),
        maxSpellDamagePct: n("maxSpellDamagePct"),
        lightningKnockbackPct: n("lightningKnockbackPct"),
      };
    case "combustion":
      return {
        kind,
        critChancePct: n("critChancePct"),
        critDamagePct: n("critDamagePct"),
      };
    case "spellCritBurn":
      return { kind, dps: n("dps") };
    case "powderKeg":
      return {
        kind,
        damage: n("damage"),
        fuseMs: whole("fuseMs"),
        radiusWu: n("radiusWu"),
      };
    case "damageVsControlPct":
      return { kind, pct: n("pct") };
    case "critVsControlPct":
      return { kind, pct: n("pct") };
    case "meleeCritChance":
      return { kind, pct: n("pct") };
    case "critDamageOnMeleeKill":
      return {
        kind,
        pctPerStack: n("pctPerStack"),
        maxStacks: whole("maxStacks"),
        ms: whole("ms"),
      };
    case "meleeCritBleed":
      return { kind, pct: n("pct"), ms: whole("ms") };
    case "meleeHasteOnHit":
      return {
        kind,
        attackSpeedPct: n("attackSpeedPct"),
        moveSpeedPct: n("moveSpeedPct"),
        ms: whole("ms"),
      };
    case "meleeDamageVsControl":
    case "meleeDamageVsBurning":
    case "spellDamageInMeleeRange":
      return { kind, pct: n("pct") };
    case "meleeCooldownRefund":
      return { kind, ms: whole("ms") };
    case "meleeElementalRider":
      return { kind };
    case "spellPhysicalRider":
      return { kind, rangeWu: n("rangeWu") };
    case "armourPerEnemyInRange":
      return { kind, armour: n("armour"), rangeWu: n("rangeWu") };
    case "armourFromMaxHp":
    case "lifestealFromMaxHp":
      return { kind, pct: n("pct") };
    case "allyKillWeaponDamage":
      return { kind, pctPerKill: n("pctPerKill") };
    case "meleeKillHealAllies":
      return { kind, healPct: n("healPct") };
    case "elementSpellBurn":
      return {
        kind,
        burnPct: n("burnPct"),
        burnMs: whole("burnMs"),
        explodePct: n("explodePct"),
        radiusWu: n("radiusWu"),
      };
    case "controlDuration":
      return { kind, pct: n("pct") };
    case "critMoveSpeed":
      return {
        kind,
        meleePct: n("meleePct"),
        spellPct: n("spellPct"),
        ms: whole("ms"),
      };
    case "frostCritDamage":
      return { kind, pctOfFrost: n("pctOfFrost") };
    case "controlCrit":
      return { kind };
    case "lowHpNova":
      return {
        kind,
        hpPct: n("hpPct"),
        spellId: requireString(row.spellId, `${path}.spellId`),
        radiusMult: n("radiusMult"),
      };
    case "spellCritChance":
      return { kind, pct: n("pct") };
    case "spellCritDamage":
      return { kind, pct: n("pct"), pctPerKill: n("pctPerKill") };
    case "coinHeadsFreeSpell":
      return { kind, spellId: requireString(row.spellId, `${path}.spellId`) };
    case "lowHpFreeCasts":
      return {
        kind,
        hpPct: n("hpPct"),
        spellId: requireString(row.spellId, `${path}.spellId`),
        casts: whole("casts"),
        intervalMs: whole("intervalMs"),
      };
    case "empoweredBomb":
      return {
        kind,
        cooldownMs: whole("cooldownMs"),
        multiplier: n("multiplier"),
      };
    case "rewind":
      return { kind, windowMs: whole("windowMs"), wardMs: whole("wardMs") };
    case "refuseDeath":
      return { kind, hpFloor: n("hpFloor"), wardMs: whole("wardMs") };
    case "stillField":
      return { kind, stillMs: whole("stillMs"), multiplier: n("multiplier") };
    case "timeStop":
      return {
        kind,
        cooldownMs: whole("cooldownMs"),
        radiusWu: n("radiusWu"),
        stunMs: whole("stunMs"),
      };
    case "movingSpeed":
      return {
        kind,
        rampMs: whole("rampMs"),
        minPct: n("minPct"),
        maxPct: n("maxPct"),
      };
    case "cooldownReset":
      return { kind, cooldownMs: whole("cooldownMs") };
    case "enemyPhase":
      return { kind };
    case "dodgeHit":
      return { kind, chancePct: n("chancePct") };
    case "reflectIgnoredHit":
      return { kind, stunMs: whole("stunMs") };
    case "stunDurationDouble":
      return {
        kind,
        chancePct: n("chancePct"),
        multiplier: n("multiplier"),
      };
    case "slowTrail":
      return {
        kind,
        dropMs: whole("dropMs"),
        lifeMs: whole("lifeMs"),
        radiusWu: n("radiusWu"),
        slowPct: n("slowPct"),
      };
    case "slowStrength":
      return {
        kind,
        pctPerRank: n("pctPerRank"),
        aoeRadiusPct: n("aoeRadiusPct"),
      };
    case "lineStun":
      return {
        kind,
        chancePct: n("chancePct"),
        stunMs: whole("stunMs"),
        widthWu: n("widthWu"),
        lengthWu: n("lengthWu"),
      };
    case "critReroll":
    case "wildcard":
      return { kind, chancePct: n("chancePct") };
    case "coinFlip":
      return {
        kind,
        winChancePct: n("winChancePct"),
        payoutMs: whole("payoutMs"),
        penaltyMs: whole("penaltyMs"),
      };
    case "coinBias":
      return { kind, chancePct: n("chancePct") };
    case "coinDouble":
      return { kind, multiplier: n("multiplier") };
    case "coinGold":
      return { kind, gold: whole("gold") };
    case "coinHeadsHaste":
      return {
        kind,
        attackSpeedPct: n("attackSpeedPct"),
        moveSpeedPct: n("moveSpeedPct"),
      };
    case "sureCrit":
      return { kind, hits: whole("hits") };
    case "critWeaponDamage":
      return { kind, damage: n("damage"), perCritPct: n("perCritPct") };
    case "snakeEyes":
      return { kind };
    case "luckySeven": {
      const pctByRank = requireArray(row.pctByRank, `${path}.pctByRank`).map(
        (v, i) => requireNonNegative(v, `${path}.pctByRank[${i}]`),
      );
      if (pctByRank.length === 0) {
        throw new ConfigLoadError(
          `Expected at least one value at ${path}.pctByRank`,
        );
      }
      return { kind, every: whole("every"), pctByRank };
    }
    case "critDamageAtLowHp":
      return { kind, maxPct: n("maxPct") };
    case "doubleCrit":
      return { kind, bonusPct: n("bonusPct") };
    case "fateRoll":
      return { kind, wardMs: whole("wardMs") };
    case "holdTheLine":
      return {
        kind,
        stepMs: whole("stepMs"),
        decayMs: whole("decayMs"),
        maxSteps: whole("maxSteps"),
      };
    case "lowHpReduction":
      return {
        kind,
        maxBonus: n("maxBonus"),
        fromHpPct: n("fromHpPct"),
      };
    case "gritStacks":
      return {
        kind,
        perStack: n("perStack"),
        maxStacks: whole("maxStacks"),
        holdMs: whole("holdMs"),
      };
    case "windHeal":
      return {
        kind,
        hpPct: n("hpPct"),
        healPct: n("healPct"),
        ms: whole("ms"),
      };
    case "healingReceived":
      return { kind, pct: n("pct") };
    case "slashingArmour":
      return { kind, armour: n("armour") };
    case "outOfCombatRegen":
      return { kind, hpPctPerSec: n("hpPctPerSec"), delayMs: whole("delayMs") };
    case "mailRangedGuard":
      return { kind, reductionPct: n("reductionPct") };
    case "critIgnore":
      return { kind, chancePct: n("chancePct") };
    case "thunderousRebuke":
      return {
        kind,
        hits: whole("hits"),
        weaponDamagePct: n("weaponDamagePct"),
        maxHpPct: n("maxHpPct"),
        knockbackWu: n("knockbackWu"),
        radiusWu: n("radiusWu"),
      };
    case "lowHpMeleeDamage":
      return {
        kind,
        maxBonusPct: n("maxBonusPct"),
        fromHpPct: n("fromHpPct"),
      };
    case "nineLives":
      return { kind, hits: whole("hits") };
    case "cornered":
      return {
        kind,
        hpPct: n("hpPct"),
        damagePct: n("damagePct"),
        flatReduction: n("flatReduction"),
      };
    case "armourStacks":
      return {
        kind,
        armourPerRank: n("armourPerRank"),
        maxStacks: whole("maxStacks"),
        ms: whole("ms"),
      };
    case "channelGuard":
      return { kind, damageTakenMult: n("damageTakenMult") };
    case "castGuard":
      return { kind, pctPerRank: n("pctPerRank") };
    case "risenZombie":
      return { kind, count: whole("count") };
    case "risenWraith":
      return {
        kind,
        count: whole("count"),
        ...(row.lifeStealPct === undefined
          ? {}
          : { lifeStealPct: n("lifeStealPct") }),
      };
    case "zombieRevive":
      return {
        kind,
        kills: whole("kills"),
        allyKillsCount: whole("allyKillsCount"),
        reductionPerRank: n("reductionPerRank"),
      };
    case "allyOnHitSlow":
      return {
        kind,
        slowPct: n("slowPct"),
        ms: whole("ms"),
        windowMs: whole("windowMs"),
      };
    case "spellVampOnAllyHit":
      return { kind, pct: n("pct"), ms: whole("ms") };
    case "summonMaxHp":
      return { kind, hp: whole("hp") };
    case "chorusSpeed":
      return { kind, pctPerAlly: n("pctPerAlly") };
    case "frostShadowRider":
      return { kind, pct: n("pct") };
    case "gravePact":
      return {
        kind,
        healPct: n("healPct"),
        ms: whole("ms"),
        damageTakenMult: n("damageTakenMult"),
      };
    case "deathlessShadowform":
      return {
        kind,
        durationMs: whole("durationMs"),
        spellDamagePct: n("spellDamagePct"),
        shadowDamagePct: n("shadowDamagePct"),
        boltPowerPct: n("boltPowerPct"),
      };
    case "allyDamageHeal":
      return { kind, healPct: n("healPct") };
    case "allySlowAura":
      return {
        kind,
        radiusWu: n("radiusWu"),
        slowPct: n("slowPct"),
      };
    case "coinHeadsSpellVamp":
      return { kind, pct: n("pct") };
    case "lowHpSpellVamp":
      return {
        kind,
        maxPct: n("maxPct"),
        fromHpPct: n("fromHpPct"),
      };
    case "allyCrit":
      return {
        kind,
        chancePct: n("chancePct"),
        damagePct: n("damagePct"),
      };
    case "summonedMaxHp":
      return { kind, pctPerAlly: n("pctPerAlly") };
    default:
      throw new ConfigLoadError(`Unknown talent ability "${kind}" at ${path}`);
  }
}

function normalizeEffect(raw: unknown, path: string): TalentEffect {
  if (raw === undefined) return { modifiers: [], procs: [] };
  const row = requireRecord(raw, path);
  const modifiers: StatModifier[] =
    row.modifiers === undefined
      ? []
      : requireArray(row.modifiers, `${path}.modifiers`).map((m, i) =>
          normalizeStatModifier(m, `${path}.modifiers[${i}]`),
        );
  const procs: OnHitProc[] =
    row.procs === undefined
      ? []
      : requireArray(row.procs, `${path}.procs`).map((p, i) =>
          normalizeOnHitProc(p, `${path}.procs[${i}]`),
        );
  const abilities: TalentAbility[] =
    row.abilities === undefined
      ? []
      : requireArray(row.abilities, `${path}.abilities`).map((a, i) =>
          normalizeAbility(a, `${path}.abilities[${i}]`),
        );
  return abilities.length > 0
    ? { modifiers, procs, abilities }
    : { modifiers, procs };
}

function normalizeRequirement(raw: unknown, path: string): TalentRequirement {
  const row = requireRecord(raw, path);
  return {
    node: requireString(row.node, `${path}.node`),
    minRank: requirePositiveInt(row.minRank, `${path}.minRank`),
  };
}

function normalizeNode(raw: unknown, path: string): TalentNodeDef {
  const row = requireRecord(raw, path);
  const group =
    row.group === undefined
      ? undefined
      : requireString(row.group, `${path}.group`);
  const attunement =
    row.attunement === undefined
      ? undefined
      : requireWholeNumber(row.attunement, `${path}.attunement`);
  return {
    id: requireString(row.id, `${path}.id`),
    name: requireString(row.name, `${path}.name`),
    icon: requireString(row.icon, `${path}.icon`),
    station: requirePositiveInt(row.station, `${path}.station`),
    ...(group ? { group } : {}),
    ...(attunement !== undefined ? { attunement } : {}),
    maxRank: requirePositiveInt(row.maxRank, `${path}.maxRank`),
    requires:
      row.requires === undefined
        ? []
        : requireArray(row.requires, `${path}.requires`).map((r, i) =>
            normalizeRequirement(r, `${path}.requires[${i}]`),
          ),
    description: requireString(row.description, `${path}.description`),
    perRank: normalizeEffect(row.perRank, `${path}.perRank`),
  };
}

function normalizeTree(raw: unknown, path: string): TalentTreeDef {
  const row = requireRecord(raw, path);
  const nodes = requireArray(row.nodes, `${path}.nodes`).map((n, i) =>
    normalizeNode(n, `${path}.nodes[${i}]`),
  );
  // An empty tree is a stub in progress: it ships a chip and a "coming soon"
  // card, and can be a pact partner, but nothing can be learned in it.
  return {
    id: requireString(row.id, `${path}.id`),
    name: requireString(row.name, `${path}.name`),
    icon: requireString(row.icon, `${path}.icon`),
    nodes,
    attunement: requireArray(row.attunement, `${path}.attunement`).map((e, i) =>
      normalizeEffect(e, `${path}.attunement[${i}]`),
    ),
  };
}

function normalizePact(raw: unknown, path: string): TalentPactDef {
  const row = requireRecord(raw, path);
  const trees = requireArray(row.trees, `${path}.trees`).map((t, i) =>
    requireString(t, `${path}.trees[${i}]`),
  );
  if (trees.length !== 2) {
    throw new ConfigLoadError(`Expected exactly 2 trees at ${path}.trees`);
  }
  return {
    id: requireString(row.id, `${path}.id`),
    name: requireString(row.name, `${path}.name`),
    icon: requireString(row.icon, `${path}.icon`),
    trees: [trees[0]!, trees[1]!],
    ranks: requireArray(row.ranks, `${path}.ranks`).map((e, i) =>
      normalizeEffect(e, `${path}.ranks[${i}]`),
    ),
  };
}

type NodeIndex = Map<string, { station: number; treeId: string }>;

/** Tree-level checks, and the id index every chain is resolved against. */
function indexNodes(trees: TalentTreeDef[], config: TalentConfig): NodeIndex {
  const ids: NodeIndex = new Map();
  for (const tree of trees) {
    requireAttunement(tree);
    const groups = new Map<string, number>();
    for (const node of tree.nodes) {
      requireKnownStation(node, config, ids);
      indexGroup(node, groups);
      ids.set(node.id, { station: node.station, treeId: tree.id });
    }
  }
  return ids;
}

function requireAttunement(tree: TalentTreeDef): void {
  if (tree.attunement.length === ATTUNEMENT_TIERS) return;
  throw new ConfigLoadError(
    `Tree ${tree.id} lists ${tree.attunement.length} attunement tiers, expected ${ATTUNEMENT_TIERS}`,
  );
}

function requireKnownStation(
  node: TalentNodeDef,
  config: TalentConfig,
  ids: NodeIndex,
): void {
  if (ids.has(node.id)) {
    throw new ConfigLoadError(`Duplicate talent id ${node.id}`);
  }
  if (node.station <= config.rowGates.length) return;
  throw new ConfigLoadError(
    `Talent ${node.id} sits at station ${node.station} but config.rowGates lists ${config.rowGates.length}`,
  );
}

/** A pick-one group must stay on one station, or it would lock two rows at once. */
function indexGroup(node: TalentNodeDef, groups: Map<string, number>): void {
  if (!node.group) return;
  const seen = groups.get(node.group);
  if (seen !== undefined && seen !== node.station) {
    throw new ConfigLoadError(
      `Pick-one group ${node.group} spans stations ${seen} and ${node.station}`,
    );
  }
  groups.set(node.group, node.station);
}

/**
 * Chains point down the same tree: a parent may sit on the child's station or a
 * lower one, never below it. Same-station links are what make the dependency
 * graph possibly cyclic, so `requireAcyclic` runs after this.
 */
function validateChains(trees: TalentTreeDef[], ids: NodeIndex): void {
  for (const tree of trees) {
    for (const node of tree.nodes) {
      for (const req of node.requires) {
        requireChainParent(tree, node, req, ids);
      }
    }
  }
}

function requireChainParent(
  tree: TalentTreeDef,
  node: TalentNodeDef,
  req: TalentRequirement,
  ids: NodeIndex,
): void {
  const parent = ids.get(req.node);
  if (!parent) {
    throw new ConfigLoadError(`Talent ${node.id} requires unknown ${req.node}`);
  }
  if (parent.treeId !== tree.id) {
    throw new ConfigLoadError(
      `Talent ${node.id} requires ${req.node} from another tree`,
    );
  }
  if (parent.station > node.station) {
    throw new ConfigLoadError(
      `Talent ${node.id} requires ${req.node} at station ${parent.station}, which is below station ${node.station}`,
    );
  }
}

/** Same-station chains can loop; every tree's `requires` graph must stay acyclic. */
function requireAcyclic(trees: TalentTreeDef[]): void {
  for (const tree of trees) {
    const byId = new Map(tree.nodes.map((n) => [n.id, n]));
    const state = new Map<string, "visiting" | "done">();
    const visit = (id: string): void => {
      const seen = state.get(id);
      if (seen === "done") return;
      if (seen === "visiting") {
        throw new ConfigLoadError(`Talent ${id} has a dependency cycle`);
      }
      state.set(id, "visiting");
      for (const req of byId.get(id)?.requires ?? []) visit(req.node);
      state.set(id, "done");
    };
    for (const node of tree.nodes) visit(node.id);
  }
}

/** Every pair appears once, names two known trees, and has one rank per gate. */
function validatePacts(
  rawPacts: unknown,
  trees: TalentTreeDef[],
  config: TalentConfig,
): TalentPactDef[] {
  const pacts = requireArray(rawPacts, "pacts").map((p, i) =>
    normalizePact(p, `pacts[${i}]`),
  );
  const ids = new Set<string>();
  const pairs = new Set<string>();
  for (const pact of pacts) {
    requirePact(pact, trees, config, ids, pairs);
  }
  return pacts;
}

function requirePact(
  pact: TalentPactDef,
  trees: TalentTreeDef[],
  config: TalentConfig,
  ids: Set<string>,
  pairs: Set<string>,
): void {
  if (ids.has(pact.id)) {
    throw new ConfigLoadError(`Duplicate pact id ${pact.id}`);
  }
  ids.add(pact.id);
  for (const treeId of pact.trees) {
    if (!trees.some((t) => t.id === treeId)) {
      throw new ConfigLoadError(`Pact ${pact.id} names unknown tree ${treeId}`);
    }
  }
  if (pact.trees[0] === pact.trees[1]) {
    throw new ConfigLoadError(`Pact ${pact.id} pairs a tree with itself`);
  }
  if (pact.ranks.length !== config.pactGates.length) {
    throw new ConfigLoadError(
      `Pact ${pact.id} lists ${pact.ranks.length} ranks but config.pactGates lists ${config.pactGates.length}`,
    );
  }
  requireStackedRanks(pact);
  const key = [...pact.trees].sort().join("+");
  if (pairs.has(key)) throw new ConfigLoadError(`Duplicate pact for ${key}`);
  pairs.add(key);
}

/**
 * Ranks stack: `pactEffectWith` reads only the rank held, so every rank must
 * repeat the bonuses of the rank below it. A rank that drops one silently
 * un-buys it for whoever reaches the next gate, and the card would preview a
 * bonus the player already holds as though the gate were paying it.
 */
function requireStackedRanks(pact: TalentPactDef): void {
  for (let i = 1; i < pact.ranks.length; i++) {
    const remaining = effectEntries(pact.ranks[i - 1]!);
    for (const entry of effectEntries(pact.ranks[i]!)) {
      const at = remaining.findIndex((e) => e.key === entry.key);
      if (at >= 0) remaining.splice(at, 1);
    }
    const dropped = remaining[0];
    if (dropped) {
      throw new ConfigLoadError(
        `Pact ${pact.id} rank ${i + 1} drops ${dropped.label} from rank ${i}; every rank must repeat the bonuses of the ranks below it`,
      );
    }
  }
}

type EffectEntry = { key: string; label: string };

/**
 * One comparable entry per modifier, proc and behaviour. The key sorts object
 * keys so the same bonus compares equal however the json wrote it, and the
 * list is counted rather than deduped: a rank may add a second copy of a
 * bonus it already carries, and dropping one of the copies is still a drop.
 */
function effectEntries(effect: TalentEffect): EffectEntry[] {
  return [
    ...effect.modifiers.map((m) => ({
      key: `modifier:${stableKey(m)}`,
      label: `${m.stat} ${m.value} (modifier)`,
    })),
    ...effect.procs.map((p) => ({
      key: `proc:${stableKey(p)}`,
      label: `${p.kind} (proc)`,
    })),
    ...(effect.abilities ?? []).map((a) => ({
      key: `ability:${stableKey(a)}`,
      label: `${a.kind} (behaviour)`,
    })),
  ];
}

/** Json with sorted keys, so key order never decides whether two entries match. */
function stableKey(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableKey).join(",")}]`;
  if (value && typeof value === "object") {
    const row = value as Record<string, unknown>;
    const keys = Object.keys(row).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableKey(row[k])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * Validate `talents.json`: unique ids, known trees, one attunement per gate,
 * chains only pointing at the same or a lower station (and never looping), and
 * pick-one groups never spanning two stations.
 */
export function normalizeTalents(raw: unknown): TalentCatalog {
  const file = requireRecord(raw, "talents.json");
  const config = normalizeConfig(file.config);
  const trees = requireArray(file.trees, "trees").map((t, i) =>
    normalizeTree(t, `trees[${i}]`),
  );
  if (trees.length === 0) {
    throw new ConfigLoadError("Expected at least one tree at trees");
  }
  const ids = indexNodes(trees, config);
  validateChains(trees, ids);
  requireAcyclic(trees);
  const pacts = validatePacts(file.pacts, trees, config);
  return { config, trees, pacts };
}
