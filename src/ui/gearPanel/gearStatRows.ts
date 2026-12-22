/**
 * The totals sheet's rows: damage splits, riders and ramps added up
 * to plain label / value pairs.
 */
import { basePlayerTuning } from "../../config/player";
import {
  modifierStatLabel,
  modifierValue,
  riderConditionLabel,
  splitStatLabel,
} from "../../gear/gearText";
import {
  armourReduction,
  effectivePlayerTuning,
  gearStatsFor,
  weaponHitDamage,
  type GearStats,
} from "../../gear/itemStats";
import type {
  AffixDamageSplit,
  GearCatalog,
  SaveGear,
  StatBonus,
} from "../../gear/gearTypes";
import { round2 } from "./gearNumberText";

export type StatRow = { label: string; value: string };

const signedPct = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(round2(v))}%`;

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Sheet rows for converted / gained shares, summed per element and kind so two
 * gain affixes of the same element add up instead of printing twice.
 */
function splitStatRows(splits: readonly AffixDamageSplit[]): StatRow[] {
  const totals = new Map<string, number>();
  for (const split of splits) {
    const key = `${split.kind}:${split.to}`;
    totals.set(key, (totals.get(key) ?? 0) + split.pct);
  }
  const rows: StatRow[] = [];
  for (const [key, pct] of totals) {
    const [kind = "gain", element = ""] = key.split(":") as [
      AffixDamageSplit["kind"],
      string,
    ];
    rows.push({
      label: splitStatLabel(kind, element),
      value: `${round2(pct)}% of physical`,
    });
  }
  return rows;
}

/**
 * Conditional riders as their own sheet rows, keeping the static stat honest:
 * `Armour (while below 50% HP)  +12%` sits next to the always-on total.
 */
function riderStatRows(riders: GearStats["riders"]): StatRow[] {
  return riders.map((rider) => ({
    label: `${modifierStatLabel(rider.modifier)} (${riderConditionLabel(
      rider.condition,
      rider.args,
    )})`,
    value: modifierValue(rider.modifier),
  }));
}

/** Ramp definitions as their own sheet rows, one per stack. */
function rampStatRows(ramps: GearStats["ramps"]): StatRow[] {
  return ramps.map((ramp) => ({
    label: `${modifierStatLabel(ramp.modifier)} per stack (max ${ramp.maxStacks})`,
    value: modifierValue(ramp.modifier),
  }));
}

/** Total stats with the equipped gear plus any talent bonus (Inventory hero panel).
 * `max` is opt-in; by default every row comes back so the panel shows them all. */
export function totalStatRows(
  catalog: GearCatalog,
  gear: SaveGear,
  max = Number.POSITIVE_INFINITY,
  bonus?: StatBonus,
  armourNight = 1,
): StatRow[] {
  const s = gearStatsFor(catalog, gear, bonus);
  const t = effectivePlayerTuning(basePlayerTuning(), s);
  const f = s.flat;
  const dr = round2(armourReduction(catalog, f.armour, armourNight) * 100);
  const rows: StatRow[] = [
    { label: "Max HP", value: String(Math.round(t.maxHp)) },
    { label: "Armour", value: `${f.armour} · ${dr}% DR` },
    {
      label: "Melee damage",
      value: String(round2(weaponHitDamage(t.meleeDamage, s))),
    },
    {
      label: "Ranged damage",
      value: String(round2(weaponHitDamage(t.rangedDamage, s))),
    },
    { label: "Attack speed", value: signedPct(f.attackSpeedPct) },
  ];
  const extra: StatRow[] = [];
  for (const [el, v] of Object.entries(s.elementDamagePct)) {
    if (v)
      extra.push({ label: `${capitalize(el)} damage`, value: signedPct(v) });
  }
  extra.push(...splitStatRows(s.splits));
  extra.push(...riderStatRows(s.riders));
  extra.push(...rampStatRows(s.ramps));
  if (f.moveSpeedPct) {
    extra.push({ label: "Move speed", value: signedPct(f.moveSpeedPct) });
  }
  if (f.spellPowerPct) {
    extra.push({ label: "Spell power", value: signedPct(f.spellPowerPct) });
  }
  if (f.lifestealPct) {
    extra.push({ label: "Lifesteal", value: `${round2(f.lifestealPct)}%` });
  }
  if (s.procs.length) {
    extra.push({ label: "On-hit effects", value: String(s.procs.length) });
  }
  return [...rows, ...extra].slice(0, max);
}
