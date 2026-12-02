import type { DamageCause, DamageType } from "../combat/rules/DamageSystem";
import type { AffixDamageSplit } from "./gearTypes";

/** What the equipped rows do to one physical hit, already scaled. */
type AffixSplitPlan = {
  /** Slices moved out of the physical hit, in row order, capped at 100 %. */
  converts: Array<{ type: DamageType; pct: number }>;
  /** Elemental copies added on top of the physical hit. */
  gains: Array<{ type: DamageType; amount: number }>;
  /** Generation-3 gain splashes: the extra hits a nearby enemy takes. */
  splashes: Array<{ type: DamageType; amount: number; radiusWu: number }>;
};

/** Conversion moves at most this share of one hit, across every row. */
const CONVERT_CAP_PCT = 100;

/** Conversion rows, spending one shared 100 % budget in equipment order. */
function convertRows(
  splits: readonly AffixDamageSplit[],
): AffixSplitPlan["converts"] {
  const out: AffixSplitPlan["converts"] = [];
  let used = 0;
  for (const split of splits) {
    if (split.kind !== "convert") continue;
    const pct = Math.min(
      CONVERT_CAP_PCT - used,
      Math.max(0, Math.min(CONVERT_CAP_PCT, split.pct)),
    );
    if (pct <= 0) continue;
    used += pct;
    out.push({ type: split.to, pct });
  }
  return out;
}

/** One gain row's copies, including the gen-3 splash of the same amount. */
function gainRows(
  splits: readonly AffixDamageSplit[],
  cause: DamageCause,
  physicalAmount: number,
  elementMult: (type: DamageType) => number,
): Pick<AffixSplitPlan, "gains" | "splashes"> {
  const gains: AffixSplitPlan["gains"] = [];
  const splashes: AffixSplitPlan["splashes"] = [];
  for (const split of splits) {
    if (split.kind !== "gain") continue;
    if (split.kind === "gain" && split.scope === "weapon" && cause !== "weapon")
      continue;
    const pct = Math.max(0, Math.min(CONVERT_CAP_PCT, split.pct));
    const amount = ((physicalAmount * pct) / 100) * elementMult(split.to);
    if (amount <= 0) continue;
    gains.push({ type: split.to, amount });
    if (
      split.splashPct !== undefined &&
      split.radiusWu !== undefined &&
      split.splashPct > 0
    ) {
      splashes.push({
        type: split.to,
        amount: (amount * split.splashPct) / 100,
        radiusWu: split.radiusWu,
      });
    }
  }
  return { gains, splashes };
}

/**
 * Turn the equipped conversion / gain rows into one plan for a physical hit.
 * Conversion moves a slice and is capped at 100 % in total; a gain copies the
 * hit's physical damage, scaled by that element's own damage bonus, and never
 * changes what the physical hit deals. `scope: "weapon"` rows only fire on
 * weapon-caused hits, so generation 1 stays a weapon knob.
 */
export function planAffixSplits(
  splits: readonly AffixDamageSplit[],
  cause: DamageCause,
  physicalAmount: number,
  elementMult: (type: DamageType) => number,
): AffixSplitPlan | null {
  if (splits.length === 0 || physicalAmount <= 0) return null;
  const converts = convertRows(splits);
  const { gains, splashes } = gainRows(
    splits,
    cause,
    physicalAmount,
    elementMult,
  );
  if (converts.length === 0 && gains.length === 0 && splashes.length === 0) {
    return null;
  }
  return { converts, gains, splashes };
}
