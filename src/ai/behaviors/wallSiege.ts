import {
  chaseToward,
  nextPathMoveTarget,
  replanApproachPathIfDue,
} from "./shared/pathApproach";
import { tuning } from "../../tuning/gameTuning";
import { DEFENSE_MAP } from "../../config";
import { playerAggroRadiusWu } from "../../combat/rules/shadowformRuntime";
import { worldUnit } from "../../config/worldScale";
import { nearestPointOnRect } from "../../pathfinding/grid";
import { isFastSapperDefId } from "../../structures/breach";
import {
  pathingPeerAgents,
  resolveEnemyTarget,
  sapperTurretGoalIfShorterPath,
  wallPathingPlayerClearancePx,
} from "../brainShared";
import type { EnemyBehavior } from "./types";
import { applyWallMeleeHold, shouldHoldAtWallMelee } from "./movement";

/** Paths to the north wall; only chases when the player is very close. */
export const wallSiegeBehavior: EnemyBehavior = (ctx) => {
  const { enemy, nav, grid, playerX, playerY, deltaMs } = ctx;
  const ex = enemy.sprite.x;
  const ey = enemy.sprite.y;
  const reg = enemy.sprite.scene.registry;
  const waypointRadius = worldUnit(DEFENSE_MAP.pathWaypointRadius, reg);
  const siege = enemy.combatTuning.wallSiege;
  const aggro = playerAggroRadiusWu(
    siege?.playerAggroRadiusWu ?? tuning("enemyAi").playerAggroRadiusWu,
  );
  const resolved = resolveEnemyTarget(
    nav,
    grid,
    ex,
    ey,
    playerX,
    playerY,
    deltaMs,
    worldUnit(aggro, reg),
    ctx.objective ?? "defendWall",
    reg,
    ctx.playerAggroProbe,
    ctx.peerAllies,
    ctx.ignorePlayerAggro,
    ctx.wallCrowd,
  );
  nav.replanMs = Math.max(0, nav.replanMs - deltaMs);

  let goalX = resolved.goalX;
  let goalY = resolved.goalY;
  let sapperTurretPick: ReturnType<typeof sapperTurretGoalIfShorterPath> = null;
  const sapperTurrets = ctx.sapperTurrets;
  const peers = pathingPeerAgents(
    ctx.peerAgents,
    resolved.targetKind,
    playerX,
    playerY,
    wallPathingPlayerClearancePx(reg),
  );
  const holdAtWall = shouldHoldAtWallMelee(enemy, resolved.targetKind);
  const shouldPickSapperGoal =
    resolved.targetKind === "wall" &&
    isFastSapperDefId(enemy.defId) &&
    sapperTurrets &&
    sapperTurrets.length > 0 &&
    !holdAtWall &&
    (nav.replanMs <= 0 || nav.path.length === 0);

  if (shouldPickSapperGoal) {
    sapperTurretPick = sapperTurretGoalIfShorterPath(
      nav,
      grid,
      enemy,
      ex,
      ey,
      goalX,
      goalY,
      sapperTurrets,
      peers,
    );
    if (sapperTurretPick) {
      goalX = sapperTurretPick.goalX;
      goalY = sapperTurretPick.goalY;
    } else if (nav.breach && !nav.breach.stall) {
      const sapperChoseTurret = sapperTurrets.some(
        (t) => t.uid === nav.breach!.uid,
      );
      if (sapperChoseTurret) nav.breach = null;
    }
  } else if (
    resolved.targetKind === "wall" &&
    isFastSapperDefId(enemy.defId) &&
    sapperTurrets &&
    nav.breach
  ) {
    const committed = sapperTurrets.find((t) => t.uid === nav.breach!.uid);
    if (committed) {
      const near = nearestPointOnRect(committed.rect, ex, ey);
      goalX = near.x;
      goalY = near.y;
      sapperTurretPick = {
        ...committed,
        goalX: near.x,
        goalY: near.y,
      };
    }
  }

  const goal = { x: goalX, y: goalY };

  if (!holdAtWall) {
    replanApproachPathIfDue(
      ctx,
      ex,
      ey,
      goal.x,
      goal.y,
      resolved.targetKind,
      waypointRadius,
    );
  }
  if (sapperTurretPick) {
    nav.breach = {
      uid: sapperTurretPick.uid,
      breakId: sapperTurretPick.breakId,
    };
  }

  if (holdAtWall) {
    applyWallMeleeHold(enemy);
    return {
      targetX: goal.x,
      targetY: goal.y,
      targetKind: resolved.targetKind,
    };
  }

  const move = nextPathMoveTarget(nav, ex, ey, goal.x, goal.y, waypointRadius);
  chaseToward(ctx, move, 1, resolved.targetKind);

  return { targetX: goal.x, targetY: goal.y, targetKind: resolved.targetKind };
};
