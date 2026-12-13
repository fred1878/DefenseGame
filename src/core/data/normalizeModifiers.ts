/**
 * `items.json` `modifiers` rows and `procs` rows: a stat modifier, the list a
 * base, unique, set or trait carries, and one on-hit proc.
 */
import {
  requireRecord,
  requireFiniteNumber,
  requireOneOf,
  requireString,
  requireArray,
} from "./configValidation";
import {
  type DamageClass,
  DAMAGE_CLASSES,
} from "../../combat/rules/damageTypes";
import {
  type SpellPoolSchool,
  SPELL_POOL_SCHOOL_ORDER,
} from "../../content/spellPoolSchools";
import {
  type StatModifier,
  type FlatStatId,
  FLAT_STAT_IDS,
  type OnHitProc,
} from "../../gear/gearTypes";
import { requireDamageType } from "./normalizeItemFields";

export function normalizeStatModifier(
  raw: unknown,
  path: string,
): StatModifier {
  const row = requireRecord(raw, path);
  const value = requireFiniteNumber(row.value, `${path}.value`);
  const stat = row.stat;
  if (stat === "elementDamagePct") {
    return {
      stat,
      element: requireDamageType(row.element, `${path}.element`),
      value,
    };
  }
  if (stat === "classDamagePct") {
    return {
      stat,
      class: requireOneOf<DamageClass>(
        row.class,
        DAMAGE_CLASSES,
        `${path}.class`,
      ),
      value,
    };
  }
  if (stat === "spellDamagePct") {
    return { stat, spell: requireString(row.spell, `${path}.spell`), value };
  }
  if (stat === "spellCooldownPct") {
    if (row.school !== undefined) {
      return {
        stat,
        school: requireOneOf<SpellPoolSchool>(
          row.school,
          SPELL_POOL_SCHOOL_ORDER,
          `${path}.school`,
        ),
        value,
      };
    }
    return { stat, spell: requireString(row.spell, `${path}.spell`), value };
  }
  return {
    stat: requireOneOf<FlatStatId>(stat, FLAT_STAT_IDS, `${path}.stat`),
    value,
  };
}

export function normalizeOnHitProc(raw: unknown, path: string): OnHitProc {
  const row = requireRecord(raw, path);
  const chancePct = requireFiniteNumber(row.chancePct, `${path}.chancePct`);
  const kind = requireOneOf(row.kind, ["dot", "slow", "stun"], `${path}.kind`);
  if (kind === "dot") {
    return {
      kind,
      damageType: requireDamageType(row.damageType, `${path}.damageType`),
      chancePct,
      dps: requireFiniteNumber(row.dps, `${path}.dps`),
      ms: requireFiniteNumber(row.ms, `${path}.ms`),
    };
  }
  if (kind === "slow") {
    return {
      kind,
      chancePct,
      slowPct: requireFiniteNumber(row.slowPct, `${path}.slowPct`),
      ms: requireFiniteNumber(row.ms, `${path}.ms`),
    };
  }
  return { kind, chancePct, ms: requireFiniteNumber(row.ms, `${path}.ms`) };
}

export function normalizeModifierList(
  raw: unknown,
  path: string,
): StatModifier[] {
  if (raw === undefined) return [];
  return requireArray(raw, path).map((m, i) =>
    normalizeStatModifier(m, `${path}[${i}]`),
  );
}
