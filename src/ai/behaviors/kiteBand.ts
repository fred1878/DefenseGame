import { northWallAttackY } from "../../config";
import { defenseWallFieldSign } from "../../config/defense";
import { worldUnit } from "../../config/worldScale";
import { tuning } from "../../tuning/gameTuning";
import type { EnemyBehavior } from "./types";
import {
  applyKiteBand,
  beginBehaviorFrame,
  followPlannedPath,
  frameResult,
  replanPathIfDue,
} from "./rangedKite";

/** Kits that hold a kite band while their telegraphed zone is in the air. */
export type KiteBandKit = "caster" | "artillery";

/**
 * Holds a kite band on the kit's own ranges: walks in until the zone can reach,
 * backs off when a threat is inside preferred range, and stands still while the
 * shot is in the air.
 */
export function kiteBandBehavior(kit: KiteBandKit): EnemyBehavior {
  return (ctx) => {
    const { enemy, playerX, playerY } = ctx;
    const frame = beginBehaviorFrame(ctx);
    const { ex, ey, reg, desired } = frame;
    const kitTuning = enemy.combatTuning[kit];
    const wallY = northWallAttackY(reg);
    const move = tuning("enemyAi")[kit];

    if (!kitTuning) {
      replanPathIfDue(ctx, frame);
      followPlannedPath(ctx, frame, move.followSpeedMul);
      return frameResult(frame);
    }

    const kite = {
      preferred: worldUnit(kitTuning.preferredRangeWu, reg),
      bandSlack: worldUnit(kitTuning.kiteBandSlackWu, reg),
      attackMax: worldUnit(kitTuning.attackTriggerRangeWu, reg),
      followSpeedMul: move.followSpeedMul,
    };
    if (desired === "player") {
      return applyKiteBand(ctx, frame, {
        ...kite,
        dist: Math.hypot(playerX - ex, playerY - ey),
        threatX: playerX,
        threatY: playerY,
        retreatSpeedMul: move.playerRetreatSpeedMul,
        retreatMinWu: move.playerRetreatMinWu,
      });
    }
    return applyKiteBand(ctx, frame, {
      ...kite,
      dist: (ey - wallY) * defenseWallFieldSign(),
      threatX: ex,
      threatY: wallY,
      retreatSpeedMul: move.wallRetreatSpeedMul,
      retreatMinWu: move.wallRetreatMinWu,
    });
  };
}
