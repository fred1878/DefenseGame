import type { OnHitProc, StatModifier } from "../../gear/gearTypes";
import type {
  TalentAbility,
  TalentCatalog,
  TalentEffect,
  TalentNodeDef,
  TalentPactDef,
  TalentRequirement,
  TalentTreeDef,
} from "../../talents/talentTypes";
import {
  ConfigLoadError,
  requireArray,
  requireNonNegative,
  requirePositiveInt,
  requireRecord,
  requireString,
  requireWholeNumber,
} from "./configValidation";
import { normalizeConfig } from "./normalizeTalentConfig";
import {
  indexNodes,
  requireAcyclic,
  validateChains,
} from "./normalizeTalentGraph";
import { validatePacts } from "./normalizeTalentPacts";
import {
  normalizeOnHitProc,
  normalizeStatModifier,
} from "./normalizeModifiers";

/** The `talents.json` boot keys stay importable from here. */
export * from "./talentBootKeys";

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
        ...(row.damagePct === undefined ? {} : { damagePct: n("damagePct") }),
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
    case "frostBrittle":
      return { kind, pct: n("pct"), ms: whole("ms") };
    case "spellCritBurn":
      return { kind, pctPerSec: n("pctPerSec") };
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
    case "lineStun": {
      const stunMs = row.stunMs === undefined ? undefined : whole("stunMs");
      return {
        kind,
        chancePct: n("chancePct"),
        ...(stunMs === undefined ? {} : { stunMs }),
        widthWu: n("widthWu"),
        lengthWu: n("lengthWu"),
      };
    }
    case "critReroll":
    case "wildcard":
      return { kind, chancePct: n("chancePct") };
    case "critHaste":
      return {
        kind,
        attackSpeedPct: n("attackSpeedPct"),
        moveSpeedPct: n("moveSpeedPct"),
        ms: whole("ms"),
      };
    case "loadedDeck":
      return {
        kind,
        chancePct: n("chancePct"),
        damagePct: n("damagePct"),
        maxStacks: whole("maxStacks"),
        fullDeckCritChancePct: n("fullDeckCritChancePct"),
      };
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
    case "boneWall":
      return {
        kind,
        hp: n("hp"),
        ms: whole("ms"),
        damage: n("damage"),
        slowPct: n("slowPct"),
        cursePct: n("cursePct"),
        debuffMs: whole("debuffMs"),
      };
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
        shadowDamagePct: n("shadowDamagePct"),
        boltPowerPct: n("boltPowerPct"),
        moveSpeedPct: n("moveSpeedPct"),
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
  const pacts = requireArray(file.pacts, "pacts").map((p, i) =>
    normalizePact(p, `pacts[${i}]`),
  );
  validatePacts(pacts, trees, config);
  return { config, trees, pacts };
}
