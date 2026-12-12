import { spellGroundTapAutoCasts } from "../../content/spellGroundTapCast";
import { spellTargetMode } from "../../content/spellTargeting";
import type { SpellDefinition } from "../../content/spells";
import {
  defenseAutoCastCombatTarget,
  defenseAutoCastGroundTarget,
} from "./DefenseSpellAutoCastTargets";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";

function focusIsAlive(host: DefenseSpellDirectorHost): boolean {
  if (!host.targeting.focusEnemyId) return false;
  if (typeof host.targeting.getEnemyById !== "function") return true;
  const focused = host.targeting.getEnemyById(host.targeting.focusEnemyId);
  return focused?.damageable.alive === true;
}

function prepareRequiredEnemyManual(
  host: DefenseSpellDirectorHost,
  target: { id: string; x: number; y: number } | null,
): boolean {
  if (!host.targeting.focusEnemyId && !target) return false;
  if (!host.targeting.focusEnemyId && target) {
    host.targeting.setFocusEnemy(target.id);
    host.player.faceToward(target.x, target.y);
  }
  return focusIsAlive(host);
}

function applyOptionalManualTarget(
  host: DefenseSpellDirectorHost,
  def: SpellDefinition,
  target: { id: string; x: number; y: number } | null,
): void {
  const mode = spellTargetMode(def);
  if (target && mode === "enemy" && !host.targeting.focusEnemyId) {
    host.targeting.setFocusEnemy(target.id);
    host.player.faceToward(target.x, target.y);
  }
  if (target && mode === "ground" && !host.groundAim) {
    host.groundAim = defenseAutoCastGroundTarget(host, def);
  }
}

/**
 * Auto-acquire nearest valid target when the player has not picked one manually.
 * Returns false when no valid target exists for spells that need one.
 */
export function prepareManualSpellCastTargeting(
  host: DefenseSpellDirectorHost,
  def: SpellDefinition,
): boolean {
  host.targeting.syncFocusTarget?.();
  const mode = spellTargetMode(def);
  const target = defenseAutoCastCombatTarget(host, def);

  if (def.requireEnemyTarget === true && mode === "enemy") {
    return prepareRequiredEnemyManual(host, target);
  }

  if (spellGroundTapAutoCasts(def.id) && mode === "ground") {
    host.groundAim = defenseAutoCastGroundTarget(host, def);
    return true;
  }

  applyOptionalManualTarget(host, def, target);
  return true;
}
