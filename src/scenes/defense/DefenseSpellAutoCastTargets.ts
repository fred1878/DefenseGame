import { tuning } from "../../tuning/gameTuning";
import { pickAutoCastCombatEnemy } from "../../combat/rules/spellAutoCastCombatEnemy";
import {
  hasLivingEnemyWithinRange,
  pickNearestEnemyForAoEReach,
  spellAutoCastAoEEnemyReachMaxWu,
} from "../../combat/rules/spellAutoCastReach";
import { spellBlastRadiusWu } from "../../combat/rules/spellRadius";
import {
  AUTO_CAST_GROUND_ENEMY_SEARCH_RANGE,
  resolveAutoCastGroundAim,
} from "../../combat/rules/spellGroundAim";
import { playerTuning } from "../../config/player";
import {
  spellAutoCastUsesRangedEnemyPick,
  spellTargetMode,
} from "../../content/spellTargeting";
import { requireSpellNumber, type SpellDefinition } from "../../content/spells";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import { clampPointToSight, playerHasSight } from "./DefenseEnemyTargets";

/** Auto-cast target picking for the spell director (enemy and ground aim). */

type AutoCastHost = Pick<
  DefenseSpellDirectorHost,
  "enemies" | "player" | "targeting" | "wu" | "resolveStrikeMode" | "sightGrid"
>;

export type GroundAimEnemy = {
  id: string;
  x: number;
  y: number;
  radius: number;
  alive: boolean;
};

export function defenseGroundAimEnemies(host: AutoCastHost): GroundAimEnemy[] {
  const radiusFrac = tuning("spellInput").groundAimEnemyRadiusFrac;
  const grid = host.sightGrid?.();
  const px = host.player.sprite.x;
  const py = host.player.sprite.y;
  return host.enemies.map((e) => ({
    id: e.id,
    x: e.sprite.x,
    y: e.sprite.y,
    radius: e.sprite.displayWidth * radiusFrac,
    // A body hidden by a solid structure is not an auto-cast target.
    alive:
      e.damageable.alive &&
      playerHasSight(grid, px, py, e.sprite.x, e.sprite.y),
  }));
}

/** True when a living enemy is close enough for auto-cast ground or nova AoE. */
export function defenseAutoCastAoEEnemyInReach(
  host: AutoCastHost,
  def: SpellDefinition,
): boolean {
  const reachWu = spellAutoCastAoEEnemyReachMaxWu(def);
  if (reachWu === null) return true;
  const px = host.player.sprite.x;
  const py = host.player.sprite.y;
  return hasLivingEnemyWithinRange(
    px,
    py,
    defenseGroundAimEnemies(host),
    host.wu(reachWu),
  );
}

/** Ground point an auto-cast (or short-tapped) ground spell lands on. */
export function defenseAutoCastGroundTarget(
  host: AutoCastHost,
  def: SpellDefinition,
): { x: number; y: number } {
  const px = host.player.sprite.x;
  const py = host.player.sprite.y;
  const maxR = host.wu(requireSpellNumber(def, "groundTargetMaxRangeWu"));
  const strike = host.resolveStrikeMode(host.player.mode === "auto");
  const aim = resolveAutoCastGroundAim(
    px,
    py,
    host.player.getFacingAngle(),
    host.targeting.focusEnemyId,
    defenseGroundAimEnemies(host),
    strike,
    host.wu(playerTuning().autoAttackMeleeRange),
    host.wu(playerTuning().autoAttackRangedRange),
    maxR,
  );
  // Ground aim must stay in the player's line of sight.
  return clampPointToSight(host.sightGrid?.(), px, py, aim.x, aim.y);
}

/** Enemy an auto-cast spell should aim at, or null when none is in range. */
export function defenseAutoCastCombatTarget(
  host: AutoCastHost,
  def: SpellDefinition,
): { id: string; x: number; y: number } | null {
  const px = host.player.sprite.x;
  const py = host.player.sprite.y;
  const enemies = defenseGroundAimEnemies(host);
  if (def.mechanicType === "blast" && def.centerOnCaster) {
    const novaR = host.wu(spellBlastRadiusWu(def));
    return pickNearestEnemyForAoEReach(
      px,
      py,
      host.targeting.focusEnemyId,
      enemies,
      novaR,
    );
  }
  const searchR =
    spellTargetMode(def) === "ground"
      ? AUTO_CAST_GROUND_ENEMY_SEARCH_RANGE
      : host.wu(
          // Enemy-acquisition radius for non-ground casts — not a cast range.
          // Ground/instant rows author their own; melee/cone use the ranged band.
          def.groundTargetMaxRangeWu ?? playerTuning().autoAttackRangedRange,
        );
  const strike = spellAutoCastUsesRangedEnemyPick(def)
    ? "ranged"
    : host.resolveStrikeMode(host.player.mode === "auto");
  return (
    pickAutoCastCombatEnemy(
      px,
      py,
      host.targeting.focusEnemyId,
      enemies,
      strike,
      host.wu(playerTuning().autoAttackMeleeRange),
      host.wu(playerTuning().autoAttackRangedRange),
      searchR,
    ) ?? null
  );
}
