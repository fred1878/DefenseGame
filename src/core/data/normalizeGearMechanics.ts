/**
 * `items.json` mechanics rows (uniques, sets and traits, plus the non-stat
 * affix kinds): the shared affix condition, the reactions, and the rest.
 */
import { requireRecord, requireOneOf } from "./configValidation";
import {
  type AffixCondition,
  AFFIX_CONDITION_KINDS,
  type GearMechanic,
  type ThermalShockElement,
  type WeaponKind,
} from "../../gear/gearTypes";
import { GEAR_MECHANIC_KINDS } from "./itemsConfigKeys";

type ReactionMechanicKind =
  | "thermalShock"
  | "stormchain"
  | "riposte"
  | "soulflare"
  | "arcAura";
import {
  num,
  optionalPositive,
  optionalPositiveInt,
  requireDamageType,
  requirePositive,
  requirePositiveInt,
} from "./normalizeItemFields";

/** One condition row: a kind, plus `pct` for the HP conditions. */
export function normalizeAffixCondition(
  raw: unknown,
  path: string,
): AffixCondition {
  const row = requireRecord(raw, path);
  const kind = requireOneOf(row.kind, AFFIX_CONDITION_KINDS, `${path}.kind`);
  if (kind === "nearWall" || kind === "awayFromWall") return { kind };
  return { kind, pct: num(row, "pct", path) };
}

function normalizeReactionMechanic(
  row: Record<string, unknown>,
  kind: string,
  path: string,
): GearMechanic | null {
  switch (kind) {
    case "thermalShock": {
      const buffMs = optionalPositive(row, "buffMs", path);
      return {
        kind,
        damageType: requireOneOf<ThermalShockElement>(
          row.damageType,
          ["fire", "frost"],
          `${path}.damageType`,
        ),
        bonusPct: num(row, "bonusPct", path),
        stunMs: num(row, "stunMs", path),
        cooldownMs: requirePositive(row, "cooldownMs", path),
        ...(buffMs === undefined ? {} : { buffMs }),
      };
    }
    case "stormchain":
      return {
        kind,
        everyHits: requirePositiveInt(row, "everyHits", path),
        damage: num(row, "damage", path),
        jumps: requirePositiveInt(row, "jumps", path),
        rangeWu: num(row, "rangeWu", path),
        damageType: requireDamageType(row.damageType, `${path}.damageType`),
      };
    case "riposte":
      return {
        kind,
        charges: requirePositiveInt(row, "charges", path),
        bonusPct: num(row, "bonusPct", path),
        durationMs: num(row, "durationMs", path),
      };
    case "soulflare":
      return {
        kind,
        damagePctMaxHp: num(row, "damagePctMaxHp", path),
        radiusWu: num(row, "radiusWu", path),
        damageType: requireDamageType(row.damageType, `${path}.damageType`),
        cooldownMs: requirePositive(row, "cooldownMs", path),
      };
    case "arcAura":
      return {
        kind,
        intervalMs: requirePositive(row, "intervalMs", path),
        damage: num(row, "damage", path),
        radiusWu: num(row, "radiusWu", path),
        damageType: requireDamageType(row.damageType, `${path}.damageType`),
      };
    default:
      return null;
  }
}

/** One authored unique mechanic (`items.json` `uniques.*.mechanics[]`). */
export function normalizeGearMechanic(
  raw: unknown,
  path: string,
): GearMechanic {
  const row = requireRecord(raw, path);
  const rawKind = requireOneOf(
    row.kind,
    GEAR_MECHANIC_KINDS,
    `${path}.kind`,
  ) as (typeof GEAR_MECHANIC_KINDS)[number];
  const reaction = normalizeReactionMechanic(row, rawKind, path);
  if (reaction) return reaction;
  const kind = rawKind as Exclude<
    (typeof GEAR_MECHANIC_KINDS)[number],
    ReactionMechanicKind
  >;
  switch (kind) {
    case "thorns":
      return { kind, flat: num(row, "flat", path) };
    case "aegis": {
      const cooldownMs = requirePositive(row, "cooldownMs", path);
      // Optional: an item can ignore more than one hit per recharge.
      const charges = optionalPositiveInt(row, "charges", path);
      return charges === undefined
        ? { kind, cooldownMs }
        : { kind, cooldownMs, charges };
    }
    case "spellEcho":
      return {
        kind,
        chancePct: num(row, "chancePct", path),
        powerPct: num(row, "powerPct", path),
      };
    case "execute":
      return {
        kind,
        belowPct: num(row, "belowPct", path),
        bonusPct: num(row, "bonusPct", path),
      };
    case "wallbond":
      return {
        kind,
        rangeWu: num(row, "rangeWu", path),
        damagePct: num(row, "damagePct", path),
      };
    case "flurry":
      return {
        kind,
        weapon: requireOneOf<WeaponKind>(
          row.weapon,
          ["melee", "ranged"],
          `${path}.weapon`,
        ),
        perStackPct: num(row, "perStackPct", path),
        maxStacks: num(row, "maxStacks", path),
        durationMs: num(row, "durationMs", path),
      };
    case "momentum":
      return {
        kind,
        perStackPct: num(row, "perStackPct", path),
        maxStacks: num(row, "maxStacks", path),
        durationMs: num(row, "durationMs", path),
      };
    case "killHeal":
      return { kind, healPct: num(row, "healPct", path) };
    case "killRefund":
      return { kind, ms: num(row, "ms", path) };
    case "conditionDamage":
      return {
        kind,
        condition: normalizeAffixCondition(row.condition, `${path}.condition`),
        damagePct: num(row, "damagePct", path),
      };
  }
}
