/**
 * One `items.json` affix: its tiers, rolling window, bands and its effect half
 * (a stat with rider and ramp, a split, a proc or a mechanic).
 */
import {
  damageClass,
  type DamageClass,
  DAMAGE_CLASSES,
} from "../../combat/rules/damageTypes";
import {
  requireRecord,
  requireOneOf,
  ConfigLoadError,
  requireFiniteNumber,
  requireArray,
  requireString,
  requireNumberFields,
  optionalFiniteNumber,
} from "./configValidation";
import {
  type AffixTrigger,
  type AffixMechanic,
  type WeaponKind,
  type AffixEffect,
  type FlatStatId,
  FLAT_STAT_IDS,
  type AffixRamp,
  type RampSource,
  RAMP_SOURCES,
  type RiderCondition,
  type RiderArgKey,
  type AffixRider,
  RIDER_CONDITIONS,
  type RiderArgs,
  type AffixTierBand,
  type AffixDef,
  type AffixTier,
  type AffixPool,
  AFFIX_POOLS,
  AFFIX_TRIGGERS,
  type SubtypeId,
  SUBTYPE_IDS,
  type ItemType,
  ITEM_TYPES,
} from "../../gear/gearTypes";
import {
  type SpellPoolSchool,
  SPELL_POOL_SCHOOL_ORDER,
} from "../../content/spellPoolSchools";
import { normalizeAffixCondition } from "./normalizeGearMechanics";
import {
  param,
  requireDamageType,
  requirePositiveInt,
} from "./normalizeItemFields";

/** `items.json` `affixes.*.effect.mechanic`: which mechanic, and its fixed fields. */
function normalizeAffixMechanic(
  raw: unknown,
  path: string,
  trigger: AffixTrigger,
): AffixMechanic {
  // Either a bare kind (`"thorns"`) or a row with its fixed fields
  // (`{ kind: "execute", belowPct: 30 }`); both end up as the same value.
  const row =
    typeof raw === "string" ? { kind: raw } : requireRecord(raw, path);
  const kind = requireOneOf(
    row.kind,
    [
      "thorns",
      "execute",
      "wallbond",
      "flurry",
      "momentum",
      "killHeal",
      "killRefund",
      "conditionDamage",
    ] as const,
    `${path}.kind`,
  );
  // Kill mechanics are only meaningful on a kill trigger, and hit mechanics on
  // a hit trigger: the pair is one contract, not two free fields.
  const wantsKill = kind === "killHeal" || kind === "killRefund";
  if (wantsKill !== (trigger === "kill")) {
    throw new ConfigLoadError(
      `${path}: "${kind}" needs trigger ${wantsKill ? '"kill"' : '"hit"'}`,
    );
  }
  switch (kind) {
    case "thorns":
    case "killHeal":
    case "killRefund":
      return { kind };
    case "conditionDamage":
      return {
        kind,
        condition: normalizeAffixCondition(row.condition, `${path}.condition`),
      };
    case "execute":
      return {
        kind,
        belowPct: param(row, "belowPct", path, { maxPct: true }),
      };
    case "wallbond":
      return { kind, rangeWu: param(row, "rangeWu", path, { min: 0 }) };
    case "flurry":
      return {
        kind,
        weapon: requireOneOf<WeaponKind>(
          row.weapon,
          ["melee", "ranged"],
          `${path}.weapon`,
        ),
        maxStacks: param(row, "maxStacks", path, { min: 1 }),
        durationMs: param(row, "durationMs", path, { min: 0 }),
      };
    case "momentum":
      return {
        kind,
        maxStacks: param(row, "maxStacks", path, { min: 1 }),
        durationMs: param(row, "durationMs", path, { min: 0 }),
      };
  }
}

/**
 * `items.json` affix `effect.split`: conversion or gain. `convert` moves a
 * slice of physical damage into an element; `gain` copies it and adds the
 * element on top. The rolled tier value is the share, so no `pct` is authored
 * here. Only `physical` can be the source (the class shorthand) and only an
 * element can be the destination.
 */

function normalizeAffixSplit(
  row: Record<string, unknown>,
  path: string,
): AffixEffect {
  const kind = requireOneOf(
    row.split,
    ["convert", "gain"] as const,
    `${path}.split`,
  );
  const from = requireOneOf(row.from, ["physical"] as const, `${path}.from`);
  const to = requireDamageType(row.to, `${path}.to`);
  if (damageClass(to) !== "magic") {
    throw new ConfigLoadError(
      `${path}.to: a split needs an elemental (magic) damage type`,
    );
  }
  if (kind === "convert") {
    if (
      row.scope !== undefined ||
      row.splashPct !== undefined ||
      row.radiusWu !== undefined
    ) {
      throw new ConfigLoadError(
        `${path}: a convert row takes no scope, splashPct or radiusWu`,
      );
    }
    return { split: "convert", from, to };
  }
  const scope =
    row.scope === undefined
      ? "any"
      : requireOneOf(row.scope, ["weapon", "any"] as const, `${path}.scope`);
  const splashPct =
    row.splashPct === undefined
      ? undefined
      : requireFiniteNumber(row.splashPct, `${path}.splashPct`);
  const radiusWu =
    row.radiusWu === undefined
      ? undefined
      : requireFiniteNumber(row.radiusWu, `${path}.radiusWu`);
  if ((splashPct === undefined) !== (radiusWu === undefined)) {
    throw new ConfigLoadError(
      `${path}: splashPct and radiusWu are authored together`,
    );
  }
  if (splashPct !== undefined && (splashPct < 0 || splashPct > 100)) {
    throw new ConfigLoadError(`${path}.splashPct must be 0–100`);
  }
  if (radiusWu !== undefined && radiusWu <= 0) {
    throw new ConfigLoadError(`${path}.radiusWu must be > 0`);
  }
  if (splashPct !== undefined && radiusWu !== undefined) {
    return { split: "gain", from, to, scope, splashPct, radiusWu };
  }
  return { split: "gain", from, to, scope };
}

function normalizeAffixEffect(
  raw: unknown,
  path: string,
  trigger: AffixTrigger,
): AffixEffect {
  const row = requireRecord(raw, path);
  if (row.rider !== undefined && row.stat === undefined) {
    throw new ConfigLoadError(`${path}.rider is only valid on stat effects`);
  }
  if (row.ramp !== undefined && row.stat === undefined) {
    throw new ConfigLoadError(`${path}.ramp is only valid on stat effects`);
  }
  if (row.split !== undefined) return normalizeAffixSplit(row, path);
  if (row.mechanic !== undefined) {
    return {
      mechanic: normalizeAffixMechanic(
        row.mechanic,
        `${path}.mechanic`,
        trigger,
      ),
    };
  }
  if (row.proc !== undefined) {
    const proc = requireOneOf(
      row.proc,
      ["dot", "slow", "stun"],
      `${path}.proc`,
    );
    const chancePct = param(row, "chancePct", path, { maxPct: true });
    if (proc === "dot") {
      return {
        proc,
        damageType: requireDamageType(row.damageType, `${path}.damageType`),
        chancePct,
        ms: param(row, "ms", path, { min: 0 }),
      };
    }
    if (proc === "slow") {
      return { proc, chancePct, ms: param(row, "ms", path, { min: 0 }) };
    }
    return { proc, chancePct };
  }
  return normalizeStatEffect(row, path);
}

/** The stat half of an effect, including its optional rider and ramp. */
function normalizeStatEffect(
  row: Record<string, unknown>,
  path: string,
): AffixEffect {
  const rider =
    row.rider === undefined
      ? undefined
      : normalizeRider(row.rider, `${path}.rider`);
  const ramp =
    row.ramp === undefined
      ? undefined
      : normalizeRamp(row.ramp, `${path}.ramp`);
  const extras = {
    ...(rider ? { rider } : {}),
    ...(ramp ? { ramp } : {}),
  };
  if (row.stat === "elementDamagePct") {
    return {
      stat: row.stat,
      element: requireDamageType(row.element, `${path}.element`),
      ...extras,
    };
  }
  if (row.stat === "classDamagePct") {
    return {
      stat: row.stat,
      class: requireOneOf<DamageClass>(
        row.class,
        DAMAGE_CLASSES,
        `${path}.class`,
      ),
      ...extras,
    };
  }
  if (row.stat === "spellDamagePct") {
    const spells = requireArray(row.spells, `${path}.spells`).map((s, i) =>
      requireString(s, `${path}.spells[${i}]`),
    );
    if (spells.length === 0) {
      throw new ConfigLoadError(`${path}.spells must not be empty`);
    }
    return { stat: row.stat, spells, ...extras };
  }
  if (row.stat === "spellCooldownPct") {
    const schools = requireArray(row.schools, `${path}.schools`).map((s, i) =>
      requireOneOf<SpellPoolSchool>(
        s,
        SPELL_POOL_SCHOOL_ORDER,
        `${path}.schools[${i}]`,
      ),
    );
    if (schools.length === 0) {
      throw new ConfigLoadError(`${path}.schools must not be empty`);
    }
    return { stat: row.stat, schools, ...extras };
  }
  return {
    stat: requireOneOf<FlatStatId>(row.stat, FLAT_STAT_IDS, `${path}.stat`),
    ...extras,
  };
}

/**
 * A ramp block: one closed-set event source, plus its per-stack, stack-cap and
 * decay bands. Generation 1 rows carry no ramp.
 */

function normalizeRamp(raw: unknown, path: string): AffixRamp {
  const row = requireRecord(raw, path);
  const ramp = {
    source: requireOneOf<RampSource>(
      row.source,
      RAMP_SOURCES,
      `${path}.source`,
    ),
    perStack: param(row, "perStack", path, { min: 0 }),
    maxStacks: param(row, "maxStacks", path, { min: 1 }),
    decayMs: param(row, "decayMs", path, { min: 1, wholeKey: "ramp.decayMs" }),
  };
  return ramp;
}

/** The argument keys each condition requires, and only those. */
const RIDER_ARGS_BY_CONDITION: Record<RiderCondition, readonly RiderArgKey[]> =
  {
    whileBelowHpPct: ["pct"],
    whileAboveHpPct: ["pct"],
    vsBelowHpPct: ["pct"],
    vsAboveHpPct: ["pct"],
    whileStationaryMs: ["ms"],
    whileMoving: [],
    afterMissMs: ["ms"],
    afterHitTakenMs: ["ms"],
    afterDodgeMs: ["ms"],
    afterKillMs: ["ms"],
    noDamageTakenMs: ["ms"],
    outOfCombatMs: ["ms"],
    atRangeMin: ["wu"],
    nearbyEnemiesMin: ["n"],
    vsArmourAbove: ["value"],
    vsShielded: [],
    atFullResource: [],
  };

/**
 * A rider block: a closed-set condition, exactly its own args (each a number or
 * a band) and the rider's own band. Generation 1 rows carry no rider; nothing
 * here is persisted except the rolled numbers.
 */

function normalizeRider(raw: unknown, path: string): AffixRider {
  const row = requireRecord(raw, path);
  const condition = requireOneOf<RiderCondition>(
    row.condition,
    RIDER_CONDITIONS,
    `${path}.condition`,
  );
  const allowed = RIDER_ARGS_BY_CONDITION[condition];
  const rawArgs =
    row.args === undefined ? {} : requireRecord(row.args, `${path}.args`);
  for (const key of Object.keys(rawArgs)) {
    if (!(allowed as readonly string[]).includes(key)) {
      throw new ConfigLoadError(
        `${path}.args.${key} is not an argument of ${condition}`,
      );
    }
  }
  const args: RiderArgs = {};
  for (const key of allowed) {
    if (rawArgs[key] === undefined) {
      throw new ConfigLoadError(
        `${path}.args.${key} is required for ${condition}`,
      );
    }
    args[key] = param(rawArgs, key, `${path}.args`, {
      min: 0,
      maxPct: key === "pct",
      wholeKey: `rider.args.${key}`,
    });
  }
  return {
    condition,
    ...(allowed.length ? { args } : {}),
    value: param(row, "value", path, { min: 0 }),
  };
}

/**
 * `items.json` affix `tierBands`: names for runs of tiers, keyed by the 1-based
 * tier index so a band follows the ladder when tiers are re-spaced. The first
 * band must start at tier 1 and bands must ascend; any tier past the last
 * `from` keeps the last name.
 */

function normalizeTierBands(
  raw: unknown,
  path: string,
  tierCount: number,
): AffixTierBand[] | undefined {
  if (raw === undefined) return undefined;
  const bands = requireArray(raw, path).map((entry, i) => {
    const at = `${path}[${i}]`;
    const row = requireRecord(entry, at);
    return {
      from: requirePositiveInt(row, "from", at),
      name: requireString(row.name, `${at}.name`),
    };
  });
  if (bands[0]!.from !== 1) {
    throw new ConfigLoadError(
      `${path}[0].from must be 1 (bands name tiers in order)`,
    );
  }
  for (let i = 1; i < bands.length; i++) {
    if (bands[i]!.from <= bands[i - 1]!.from) {
      throw new ConfigLoadError(
        `${path}[${i}].from must be greater than the band before it`,
      );
    }
  }
  const last = bands[bands.length - 1]!;
  if (last.from > tierCount) {
    throw new ConfigLoadError(
      `${path}[${bands.length - 1}].from is past the last tier (${tierCount})`,
    );
  }
  return bands;
}

export function normalizeAffix(id: string, raw: unknown): AffixDef {
  const path = `items.affixes.${id}`;
  const row = requireRecord(raw, path);
  const tiers: AffixTier[] = requireArray(row.tiers, `${path}.tiers`).map(
    (t, i) =>
      requireNumberFields(
        requireRecord(t, `${path}.tiers[${i}]`),
        ["minItemLevel", "min", "max"],
        `${path}.tiers[${i}]`,
      ) as AffixTier,
  );
  if (tiers.length === 0) {
    throw new ConfigLoadError(`${path}.tiers must not be empty`);
  }
  tiers.sort((a, b) => a.minItemLevel - b.minItemLevel);
  // Rolling window, not a resolution rule: past `maxItemLevel` the affix stops
  // being pickable, while `affixTierFor` still answers for saved items.
  const maxItemLevel = optionalFiniteNumber(
    row.maxItemLevel,
    `${path}.maxItemLevel`,
  );
  const lastTierStart = tiers[tiers.length - 1]!.minItemLevel;
  if (maxItemLevel !== undefined && !(maxItemLevel > lastTierStart)) {
    throw new ConfigLoadError(
      `${path}.maxItemLevel must be greater than the last tier's minItemLevel (${lastTierStart})`,
    );
  }
  const tierBands = normalizeTierBands(
    row.tierBands,
    `${path}.tierBands`,
    tiers.length,
  );
  const pool =
    row.pool === undefined
      ? "stat"
      : requireOneOf<AffixPool>(row.pool, AFFIX_POOLS, `${path}.pool`);
  const trigger =
    row.trigger === undefined
      ? "hit"
      : requireOneOf<AffixTrigger>(
          row.trigger,
          AFFIX_TRIGGERS,
          `${path}.trigger`,
        );
  let requires: AffixDef["requires"];
  if (row.requires !== undefined) {
    const reqPath = `${path}.requires`;
    const req = requireRecord(row.requires, reqPath);
    if (req.subtypes !== undefined) {
      const list = requireArray(req.subtypes, `${reqPath}.subtypes`).map(
        (s, i) =>
          requireOneOf<SubtypeId>(s, SUBTYPE_IDS, `${reqPath}.subtypes[${i}]`),
      );
      if (list.length === 0) {
        throw new ConfigLoadError(`${reqPath}.subtypes must not be empty`);
      }
      requires = { subtypes: list };
    }
  }
  const priceWeight =
    row.priceWeight === undefined
      ? 1
      : requireFiniteNumber(row.priceWeight, `${path}.priceWeight`);
  if (priceWeight < 0) {
    throw new ConfigLoadError(`${path}.priceWeight must be >= 0`);
  }
  return {
    id,
    label: requireString(row.label, `${path}.label`),
    position: requireOneOf(
      row.position,
      ["prefix", "suffix"],
      `${path}.position`,
    ),
    types: requireArray(row.types, `${path}.types`).map((t, i) =>
      requireOneOf<ItemType>(t, ITEM_TYPES, `${path}.types[${i}]`),
    ),
    weight: requireFiniteNumber(row.weight, `${path}.weight`),
    priceWeight,
    pool,
    trigger,
    ...(requires ? { requires } : {}),
    ...(row.family === undefined
      ? {}
      : { family: requireString(row.family, `${path}.family`) }),
    tiers,
    ...(maxItemLevel === undefined ? {} : { maxItemLevel }),
    ...(tierBands === undefined ? {} : { tierBands }),
    effect: normalizeAffixEffect(row.effect, `${path}.effect`, trigger),
  };
}
