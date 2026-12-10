import type Phaser from "phaser";
import { worldUnit } from "../../config/worldScale";
import type { EnemyDef } from "../../core/data/DataStore";
import type { EnemySplitCombat } from "../../core/enemyTuning";

/** One body that breaks off a splitter: where it lands and what it spawns as. */
export type SplitChild = {
  def: EnemyDef;
  x: number;
  y: number;
};

/**
 * Plan the bodies a splitter leaves when it dies at (`x`, `y`).
 *
 * Children land on a ring around the corpse (not the parent's spawn point),
 * carry `hpPct` of the parent's authored HP, drop the elite levers (so a split
 * cannot clone a volatile blast or an armour buff) and allow one less split, so
 * the chain ends by data. `maxDepth` 0 means this body does not split at all.
 */
export function splitChildren(
  base: EnemyDef,
  split: EnemySplitCombat,
  x: number,
  y: number,
  registry: Phaser.Data.DataManager,
): SplitChild[] {
  if (split.maxDepth <= 0 || split.count <= 0) return [];
  const childHp = Math.max(1, Math.round(base.hp * split.hpPct));
  const childDef: EnemyDef = {
    ...base,
    hp: childHp,
    elite: false,
    combat: {
      ...base.combat,
      split: { ...split, maxDepth: split.maxDepth - 1 },
    },
  };
  delete childDef.eliteModifier;
  const ring = worldUnit(split.radiusWu, registry);
  const children: SplitChild[] = [];
  for (let i = 0; i < split.count; i += 1) {
    const angle = (Math.PI * 2 * i) / split.count;
    children.push({
      def: { ...childDef },
      x: x + Math.cos(angle) * ring,
      y: y + Math.sin(angle) * ring,
    });
  }
  return children;
}
