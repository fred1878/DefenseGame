import type { EnemyDef } from "../core/data/DataStore";
import type { SaveGame } from "../core/save/saveTypes";
import { scaledEnemyDef } from "./WaveSpawner";
import type { NightBuffMods } from "./applyNightBuffMods";
import { hasPermanent } from "./permanents";

/** Hive swarm families weakened by the `swarm_weak` night buff. */
const SWARM_FAMILIES = new Set(["fast_sapper", "splitter", "shaman"]);

/** Clinic plague casters resisted by the `resist_plague` permanent. */
const PLAGUE_FAMILIES = new Set(["caster", "lobber", "shaman", "rime_caster"]);

/** Damage left after one weaken or resist (20% off). */
export const NIGHT_ENEMY_WEAK_MUL = 0.8;

/** Family id with a trailing `_t2`…`_t5` tier suffix removed. */
export function enemyFamilyId(defId: string): string {
  return defId.replace(/_t[2-5]$/, "");
}

/**
 * Damage multiplier for one spawned enemy from `swarm_weak` and
 * `resist_plague`. The two stack when both apply.
 */
export function nightEnemyDamageMul(
  defId: string,
  save: SaveGame,
  mods: NightBuffMods,
): number {
  const family = enemyFamilyId(defId);
  let mul = 1;
  if (mods.swarmDamageMul < 1 && SWARM_FAMILIES.has(family)) {
    mul *= mods.swarmDamageMul;
  }
  if (hasPermanent(save, "resist_plague") && PLAGUE_FAMILIES.has(family)) {
    mul *= NIGHT_ENEMY_WEAK_MUL;
  }
  return mul;
}

/** Enemy def with night weaken and plague resist applied to its damage. */
export function scaleNightEnemyDef(
  def: EnemyDef,
  defId: string,
  save: SaveGame,
  mods: NightBuffMods,
): EnemyDef {
  const mul = nightEnemyDamageMul(defId, save, mods);
  if (mul === 1) return def;
  return scaledEnemyDef(def, 1, mul);
}
