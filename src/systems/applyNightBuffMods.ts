import { getNightBuffsConfig } from "../content/nightBuffsConfig";
import type {
  NightBuffDef,
  NightBuffStackRule,
  NightBuffsConfig,
} from "../core/data/normalizeNightBuffs";
import { yardRushRepairDiscountPct } from "../core/save/dayTonightFlags";
import type { SaveGame } from "../core/save/saveTypes";
import { hasPermanent } from "./permanents";

/**
 * Defense-night modifiers from `save.nightBuffs` (`docs/ADVENTURE.md`). One
 * handler function per `night_buffs.json` handler id; the data only names the
 * handler, never open-ended modifier keys.
 */
export type NightBuffMods = {
  /** Multiplier on the night's wall HP max (1 = no change). */
  wallHpMaxMul: number;
  /** Multiplier on spell damage in Defense (1 = no change). */
  spellDamageMult: number;
  /** Percent off structure repair costs (0 = no discount). */
  structureRepairDiscountPct: number;
  /** Multiplier on hive-swarm enemy damage (1 = no change). */
  swarmDamageMul: number;
};

export const NEUTRAL_NIGHT_MODS: NightBuffMods = {
  wallHpMaxMul: 1,
  spellDamageMult: 1,
  structureRepairDiscountPct: 0,
  swarmDamageMul: 1,
};

type NightBuffHandler = (mods: NightBuffMods) => void;

/** Registered handler ids; `check:data` rejects a `handler` outside this list. */
export const NIGHT_BUFF_HANDLERS: Record<string, NightBuffHandler> = {
  structureRepairDiscount25: (mods) => {
    mods.structureRepairDiscountPct += 25;
  },
  townWallHpMaxMul095: (mods) => {
    mods.wallHpMaxMul *= 0.95;
  },
  spellDamagePct15: (mods) => {
    mods.spellDamageMult *= 1.15;
  },
  memorialCourage: (mods) => {
    mods.wallHpMaxMul *= 1.1;
  },
  wellWard: (mods) => {
    mods.wallHpMaxMul *= 1.05;
  },
  comebackMorale: (mods) => {
    mods.wallHpMaxMul *= 1.15;
  },
  swarmWeak: (mods) => {
    mods.swarmDamageMul *= 0.8;
  },
};

function defenseBuff(def: NightBuffDef): boolean {
  return def.scope === "defense" || def.scope === "both";
}

/**
 * How many times one buff's handler runs when `save.nightBuffs` holds several
 * entries for it: `replace` and `max` keep one instance; `sum` stacks them.
 */
function stacksFor(rule: NightBuffStackRule, instances: number): number {
  return rule === "sum" ? instances : 1;
}

/** Dispatch every active, in-scope buff handler and combine the modifiers. */
export function applyNightBuffMods(
  save: SaveGame,
  cfg: NightBuffsConfig,
): NightBuffMods {
  const mods: NightBuffMods = { ...NEUTRAL_NIGHT_MODS };
  const active = new Map<string, { def: NightBuffDef; instances: number }>();
  for (const buff of save.nightBuffs ?? []) {
    if (buff.nightsLeft <= 0) continue;
    const def = cfg.buffs.find((row) => row.id === buff.buffId);
    if (!def || !defenseBuff(def)) continue;
    const entry = active.get(def.id);
    if (entry) entry.instances += 1;
    else active.set(def.id, { def, instances: 1 });
  }
  for (const { def, instances } of active.values()) {
    const handler = NIGHT_BUFF_HANDLERS[def.handler];
    if (!handler) continue;
    const stacks = stacksFor(def.stackRule, instances);
    for (let i = 0; i < stacks; i++) handler(mods);
  }
  // The first oath's wall penalty is the reckless-oath buff. Oath keeper
  // waives that penalty without touching other wall modifiers.
  if (hasPermanent(save, "oath_keeper") && active.has("wall_hp_cap_-5pct")) {
    mods.wallHpMaxMul /= 0.95;
  }
  return mods;
}

/** Wall HP max for the defense night after night buffs (never below zero). */
export function effectiveWallHpMax(
  wallHpMax: number,
  mods: NightBuffMods,
): number {
  return Math.max(0, Math.round(Math.max(0, wallHpMax) * mods.wallHpMaxMul));
}

/** Wall HP at night start: full wall scales with the cap, never above it. */
export function nightStartWallHp(save: SaveGame, mods: NightBuffMods): number {
  const cap = effectiveWallHpMax(save.townWallHpMax, mods);
  const scaled = Math.round(Math.max(0, save.townWallHp) * mods.wallHpMaxMul);
  return Math.min(Math.max(0, scaled), cap);
}

/** Percent off structure repair costs from active night buffs. */
export function nightRepairDiscountPct(
  save: SaveGame,
  cfg?: NightBuffsConfig,
): number {
  const buffPct = save.nightBuffs?.length
    ? applyNightBuffMods(save, cfg ?? getNightBuffsConfig())
        .structureRepairDiscountPct
    : 0;
  return Math.max(buffPct, yardRushRepairDiscountPct(save));
}
