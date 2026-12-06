import {
  getSpellCatalog,
  spellById,
  type SpellDefinition,
  type SpellId,
} from "../../content/spells";
import { isSpellPoolSelectable } from "../../content/spellPoolReadiness";
import { spellBarFromPages, spellBarPages } from "../../content/spellBarPages";
import type { SaveGame, SaveSpellBar } from "../../core/save/saveTypes";
import { spellAreaWu2, spellCastDamage } from "./power";
import { isFillerSpell } from "./spellBars";

/**
 * One-covariate perturbations of a saved night start (`sim:fights --
 * perturb`): each helper changes exactly one input of the save, so the
 * win-rate trend by night it produces can be read against the baseline save.
 * The power model cannot identify `defenceWeight` or `crowdControl` from
 * ordinary replays (the inputs move together build by build and the fit sits
 * on the edge of its grid); a replay that moves one input alone is the
 * experiment those coefficients need.
 */

/**
 * `save` with the active page's bar replaced by `slots` (auto-cast on every
 * slot). `normalizeSave` loads the save's pages, so editing only the mirrored
 * `slots` is discarded when the save reloads.
 */
/** Active page + mirror updated so `normalizeSave` keeps these slots after reload. */
export function withSpellBarSlots(
  spellBar: SaveSpellBar,
  slots: readonly SpellId[],
): SaveSpellBar {
  const state = spellBarPages(spellBar);
  const pages = state.pages.map((page, i) =>
    i === state.activePage
      ? { ...page, slots: [...slots], autoCastSpellIds: slots.filter(Boolean) }
      : page,
  );
  return spellBarFromPages({ pages, activePage: state.activePage });
}

export function withBar(save: SaveGame, slots: readonly SpellId[]): SaveGame {
  return { ...save, spellBar: withSpellBarSlots(save.spellBar, slots) };
}

/**
 * `save` with its wall HP scaled by `factor`: the starting wall keeps the
 * same share of the new cap, so the night tests the same wall and only its
 * size changes.
 */
export function withWallHp(save: SaveGame, factor: number): SaveGame {
  if (save.townWallHpMax <= 0) return save;
  const max = Math.max(1, Math.round(save.townWallHpMax * factor));
  const share = save.townWallHp / save.townWallHpMax;
  return { ...save, townWallHpMax: max, townWallHp: Math.round(max * share) };
}

/**
 * Whether a bar spell's casts hold enemies slowed, rooted or stunned, or
 * knock them back over an area — the uptimes `crowdControl` prices.
 */
export function isControlSpell(def: SpellDefinition): boolean {
  const hit = def.onHit;
  if (hit && (hit.slowMs || hit.stunMs || hit.rootMs)) return true;
  return (def.knockbackWu ?? 0) > 0 && spellAreaWu2(def) > 0;
}

/**
 * The non-control damaging spell with the cooldown closest to `removed` that
 * is not already on the bar. Matching the cooldown keeps the auto-cast
 * rotation's readiness pattern, because a slot casts when it is first ready.
 * Fillers are left out: a no-cooldown spell in an early slot would starve
 * every spell after it, which would confound the control read with a new
 * rotation. Null when the catalogue has no such spell.
 */
function closestDamage(
  removed: SpellDefinition,
  taken: ReadonlySet<SpellId>,
): SpellDefinition | null {
  let best: SpellDefinition | null = null;
  let bestGap = Number.POSITIVE_INFINITY;
  for (const def of getSpellCatalog()) {
    if (taken.has(def.id)) continue;
    if (!isSpellPoolSelectable(def)) continue;
    if (isControlSpell(def) || isFillerSpell(def)) continue;
    if (spellCastDamage(def) <= 0) continue;
    const gap = Math.abs(def.cooldownMs - removed.cooldownMs);
    if (gap < bestGap) {
      best = def;
      bestGap = gap;
    }
  }
  return best;
}

/**
 * `save` with every control spell on its bar swapped for the closest-cooldown
 * non-control damage spell, keeping the slot count. Control uptime falls (the
 * bar's slows, roots, stuns and knockback) while the cooldown schedule stays
 * as close as the catalogue allows; the report prints the damage change, so
 * the control read is not taken for a damage one. Spells without a
 * replacement stay on the bar.
 */
export function withControlSwapped(save: SaveGame): SaveGame {
  const state = spellBarPages(save.spellBar);
  const slots = [...state.pages[state.activePage]!.slots];
  const taken = new Set(slots.filter(Boolean));
  for (let i = 0; i < slots.length; i++) {
    const id = slots[i];
    const def = id ? spellById(id) : undefined;
    if (!def || !isControlSpell(def)) continue;
    const swap = closestDamage(def, taken);
    if (!swap) continue;
    taken.delete(def.id);
    taken.add(swap.id);
    slots[i] = swap.id;
  }
  return withBar(save, slots);
}

export const roundArmour = (value: number, factor: number): number =>
  Math.round(value * factor * 100) / 100;

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

/** An armour magnitude: a plain roll, or a rolled min / max range. */
function scaleArmourValue(value: unknown, factor: number): unknown {
  if (typeof value === "number") return roundArmour(value, factor);
  if (!isRecord(value)) return value;
  const out: Record<string, unknown> = { ...value };
  if (typeof value.min === "number") out.min = roundArmour(value.min, factor);
  if (typeof value.max === "number") out.max = roundArmour(value.max, factor);
  return out;
}

/**
 * The item catalogue data (`items.json`) with every armour magnitude scaled
 * by `factor`: base modifiers, the Sturdy affix's tiers and any rider's value
 * and every other `stat: "armour"` row. Nothing else changes, so the only
 * input the game and the sim see differently is armour (and the EHP it buys).
 */
export function withScaledArmour(items: unknown, factor: number): unknown {
  if (Array.isArray(items)) {
    return items.map((v) => withScaledArmour(v, factor));
  }
  if (!isRecord(items)) return items;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(items)) {
    out[key] = withScaledArmour(value, factor);
  }
  if (items.stat === "armour") {
    if ("value" in items) out.value = scaleArmourValue(items.value, factor);
    const rider = items.rider;
    if (isRecord(rider) && "value" in rider) {
      out.rider = {
        ...rider,
        value: scaleArmourValue(rider.value, factor),
      };
    }
  }
  // An affix's rolled tiers sit next to its effect, not under the armour row.
  const effect = items.effect;
  const tiers = items.tiers;
  if (isRecord(effect) && effect.stat === "armour" && Array.isArray(tiers)) {
    out.tiers = tiers.map((tier) => scaleArmourValue(tier, factor));
  }
  return out;
}
