import { basePlayerTuning, type PlayerTuning } from "../config/player";
import { SPELL_POOL_SCHOOL_LABEL } from "../content/spellPoolSchools";
import {
  activeAbilityLabel,
  mechanicCardLabel,
  MINUS,
  spellLabel,
  splitStatLabel,
} from "./gearText";
import {
  armourReduction,
  effectivePlayerTuning,
  equippedItems,
  sumItemStats,
  weaponHitDamage,
  type GearStats,
  type ResolvedItem,
} from "./itemStats";
import type { AffixDamageSplit, GearCatalog, SaveGear } from "./gearTypes";

/** One "From → To" compare row (Blacksmith / Inventory detail panels). */
export type CompareRow = {
  label: string;
  from: string;
  to: string;
  /** "▲7" / "▼2.5%" (absolute change, arrow = direction of the value). */
  delta: string;
  /** Whether the change helps the player. */
  better: boolean;
  /** Kept when the card is too short for every row (the gold rows). */
  keep?: boolean;
  /**
   * A gained or lost unique effect rather than a stat: it reads as one line
   * (`Unique · Arc aura   GAINED`), since there is no from number to show.
   */
  effect?: boolean;
};

type Ctx = {
  catalog: GearCatalog;
  s: GearStats;
  t: PlayerTuning;
  armourNight: number;
};

type Measure = {
  label: string;
  value: (c: Ctx) => number;
  /** Decimals shown (default 0). */
  digits?: number;
  suffix?: string;
  lowerIsBetter?: boolean;
};

const swingS = (t: PlayerTuning) =>
  (t.meleeWindupMs + t.meleeActiveMs + t.meleeRecoveryMs) / 1000;
const shotS = (t: PlayerTuning) =>
  (t.rangedWindupMs + t.rangedActiveMs + t.rangedRecoveryMs) / 1000;
const perSecond = (dmg: number, s: number) => (s > 0 ? dmg / s : 0);

const meleeHit = ({ s, t }: Ctx) => weaponHitDamage(t.meleeDamage, s);
const rangedHit = ({ s, t }: Ctx) => weaponHitDamage(t.rangedDamage, s);

const MEASURES: Measure[] = [
  { label: "Max HP", value: ({ t }) => t.maxHp },
  { label: "Armour", value: ({ s }) => s.flat.armour },
  {
    label: "Damage reduction",
    value: ({ catalog, s, armourNight }) =>
      armourReduction(catalog, s.flat.armour, armourNight) * 100,
    digits: 2,
    suffix: "%",
  },
  {
    label: "Melee DPS",
    value: (c) => perSecond(meleeHit(c), swingS(c.t)),
    digits: 2,
  },
  { label: "Melee damage", value: meleeHit },
  {
    label: "Ranged DPS",
    value: (c) => perSecond(rangedHit(c), shotS(c.t)),
    digits: 2,
  },
  { label: "Ranged damage", value: rangedHit },
  { label: "Melee reach", value: ({ t }) => t.meleeStrikeRangeWu },
  {
    label: "Melee arc",
    value: ({ t }) => t.meleeArcDeg,
    digits: 2,
    suffix: "°",
  },
  { label: "Ranged range", value: ({ t }) => t.rangedMaxRangeWu },
  { label: "Projectile speed", value: ({ t }) => t.projectileSpeedWu },
  // Effective melee knockback, base weapon included for information. `gearValue`
  // prices only the flat knockback percent affix, not base weapon knockback.
  { label: "Knockback", value: ({ t }) => t.meleeKnockbackWu },
  {
    label: "Attack speed",
    value: ({ s }) => s.flat.attackSpeedPct,
    digits: 2,
    suffix: "%",
  },
  {
    label: "Physical damage bonus",
    value: ({ s }) => s.flat.damagePct,
    digits: 2,
    suffix: "%",
  },
  {
    label: "Crit chance",
    value: ({ t }) => t.critChancePct,
    digits: 2,
    suffix: "%",
  },
  {
    label: "Crit damage",
    value: ({ t }) => t.critDamagePct,
    digits: 2,
    suffix: "%",
  },
  {
    label: "Move speed",
    value: ({ s }) => s.flat.moveSpeedPct,
    digits: 2,
    suffix: "%",
  },
  {
    label: "Spell power",
    value: ({ s }) => s.flat.spellPowerPct,
    digits: 2,
    suffix: "%",
  },
  // Flat cooldown gear shortens cooldowns, so it reads negated and a drop helps.
  {
    label: "Spell cooldowns",
    value: ({ s }) => -s.flat.cooldownPct,
    digits: 2,
    suffix: "%",
    lowerIsBetter: true,
  },
  {
    label: "Lifesteal",
    value: ({ s }) => s.flat.lifestealPct,
    digits: 2,
    suffix: "%",
  },
  { label: "On-hit effects", value: ({ s }) => s.procs.length },
];

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The unique effects the equipped gear grants, keyed by what it does rather
 * than by which item grants it: swapping one aura unique for another that does
 * the same thing shows no change, which is the truth.
 */
function uniqueEffects(items: readonly ResolvedItem[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const item of items) {
    const unique = item.unique;
    if (!unique) continue;
    for (const m of unique.mechanics ?? []) {
      const label = mechanicCardLabel(m);
      out.set(`mechanic:${label}`, `Unique · ${label}`);
    }
    if (unique.active) {
      out.set(
        `active:${unique.active.id}`,
        `Active · ${activeAbilityLabel(unique.active)}`,
      );
    }
  }
  return out;
}

/** A gained or lost unique effect, as a sentence row rather than a stat. */
function effectRow(label: string, gained: boolean): CompareRow {
  return {
    label,
    from: "",
    to: "",
    delta: gained ? "GAINED" : "LOST",
    better: gained,
    keep: true,
    effect: true,
  };
}

/**
 * Rounded number with trailing zeros dropped (6.37, 6, 0.25). A bare value (no
 * "+"), but a reduction row's drop uses the minus glyph the item lines and the
 * info tooltip print.
 */
function fmt(v: number, digits = 0, suffix = ""): string {
  const r = Math.round(v * 10 ** digits) / 10 ** digits;
  return `${r < 0 ? MINUS : ""}${Math.abs(r)}${suffix}`;
}

function row(
  label: string,
  before: number,
  after: number,
  digits = 0,
  suffix = "",
  lowerIsBetter = false,
): CompareRow | null {
  const f = 10 ** digits;
  const a = Math.round(before * f) / f;
  const b = Math.round(after * f) / f;
  if (a === b) return null;
  const up = b > a;
  return {
    label,
    from: fmt(a, digits, suffix),
    to: fmt(b, digits, suffix),
    delta: `${up ? "▲" : "▼"}${fmt(Math.abs(b - a), digits, suffix)}`,
    better: lowerIsBetter ? !up : up,
  };
}

/**
 * Rows for the per-element / per-spell stat maps. `reduced` marks a stat stored
 * as a reduction (cooldown): it reads negated and lower is better, so −9%
 * cooldown is a drop that helps the player.
 */
function keyedRows(
  before: Record<string, number | undefined>,
  after: Record<string, number | undefined>,
  label: (k: string) => string,
  reduced = false,
): CompareRow[] {
  const sign = reduced ? -1 : 1;
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  return keys
    .sort()
    .map((k) =>
      row(
        label(k),
        (before[k] ?? 0) * sign,
        (after[k] ?? 0) * sign,
        2,
        "%",
        reduced,
      ),
    )
    .filter((r): r is CompareRow => r !== null);
}

/** Converted / gained shares summed per element and kind, for the keyed rows. */
function splitTotals(
  splits: readonly AffixDamageSplit[],
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of splits) {
    const key = `${s.kind}:${s.to}`;
    out[key] = (out[key] ?? 0) + s.pct;
  }
  return out;
}

function splitRows(
  before: readonly AffixDamageSplit[],
  after: readonly AffixDamageSplit[],
): CompareRow[] {
  return keyedRows(splitTotals(before), splitTotals(after), (key) => {
    const [kind = "gain", element = ""] = key.split(":") as [
      AffixDamageSplit["kind"],
      string,
    ];
    return splitStatLabel(kind, element);
  });
}

/** Absolute before/after rows for every stat that changes going `before` → `after`. */
export function compareGear(
  catalog: GearCatalog,
  before: SaveGear,
  after: SaveGear,
  base: PlayerTuning = basePlayerTuning(),
  armourNight = 1,
): CompareRow[] {
  // Resolve each side once: the stats and the unique effects read the same
  // equipped items, so neither needs its own walk.
  const beforeItems = equippedItems(catalog, before);
  const afterItems = equippedItems(catalog, after);
  const sb = sumItemStats(catalog, beforeItems);
  const sa = sumItemStats(catalog, afterItems);
  const cb: Ctx = {
    catalog,
    s: sb,
    t: effectivePlayerTuning(base, sb),
    armourNight,
  };
  const ca: Ctx = {
    catalog,
    s: sa,
    t: effectivePlayerTuning(base, sa),
    armourNight,
  };
  const out: CompareRow[] = [];
  // Unique identity first: a piece can change nothing numeric and still hand
  // over an aura or an active, which a stat table would call "No stat change".
  const beforeEffects = uniqueEffects(beforeItems);
  const afterEffects = uniqueEffects(afterItems);
  for (const [key, label] of afterEffects) {
    if (!beforeEffects.has(key)) out.push(effectRow(label, true));
  }
  for (const [key, label] of beforeEffects) {
    if (!afterEffects.has(key)) out.push(effectRow(label, false));
  }
  for (const m of MEASURES) {
    const r = row(
      m.label,
      m.value(cb),
      m.value(ca),
      m.digits,
      m.suffix,
      m.lowerIsBetter,
    );
    if (r) out.push(r);
  }
  out.push(
    ...keyedRows(
      sb.elementDamagePct,
      sa.elementDamagePct,
      (k) => `${capitalize(k)} damage`,
    ),
    ...keyedRows(
      sb.classDamagePct,
      sa.classDamagePct,
      (k) => `${capitalize(k)} damage`,
    ),
    ...keyedRows(
      sb.spellDamagePct,
      sa.spellDamagePct,
      (k) => `${spellLabel(k)} damage`,
    ),
    // A positive cooldown roll is 9% shorter: it reads −9% and a drop helps.
    ...keyedRows(
      sb.spellCooldownPct,
      sa.spellCooldownPct,
      (k) => `${spellLabel(k)} cooldown`,
      true,
    ),
    ...keyedRows(
      sb.spellSchoolCooldownPct,
      sa.spellSchoolCooldownPct,
      (k) =>
        `${SPELL_POOL_SCHOOL_LABEL[k as keyof typeof SPELL_POOL_SCHOOL_LABEL]} cooldown`,
      true,
    ),
    ...splitRows(sb.splits, sa.splits),
  );
  return out;
}

/** "Gold after purchase / sale" row; `better` is false when gold would go negative. */
export function goldAfterRow(
  label: string,
  gold: number,
  change: number,
): CompareRow {
  const after = gold + change;
  return {
    label,
    from: `${gold}g`,
    to: `${after}g`,
    delta: `${change >= 0 ? "▲" : "▼"}${Math.abs(change)}`,
    better: change >= 0,
    keep: true,
  };
}
