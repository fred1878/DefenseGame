import { nearestPointOnRect } from "../../pathfinding/grid";
import {
  isFastSapperDefId,
  type SapperTurretPick,
  type SapperTurretTarget,
} from "../../structures/breach";
import type { EnemyTargetKind } from "../brainShared";
import {
  sapperTurretGoalIfShorterPath,
  type EnemyNavState,
} from "../brainShared";
import type { NavGrid, NavPeerAgent } from "../../pathfinding/grid";
import type { EnemyInstance } from "../../entities/Enemy";

/** Fast-sapper movement goal while wall-sieging (path cost vs wall standing goal). */
export function resolveSapperWallSiegeGoal(
  nav: EnemyNavState,
  grid: NavGrid,
  enemy: EnemyInstance,
  ex: number,
  ey: number,
  wallGoalX: number,
  wallGoalY: number,
  targetKind: EnemyTargetKind,
  holdAtWall: boolean,
  sapperTurrets: readonly SapperTurretTarget[] | undefined,
  peers: readonly NavPeerAgent[],
): { goalX: number; goalY: number; sapperTurretPick: SapperTurretPick | null } {
  let goalX = wallGoalX;
  let goalY = wallGoalY;
  let sapperTurretPick: SapperTurretPick | null = null;
  if (
    targetKind !== "wall" ||
    !isFastSapperDefId(enemy.defId) ||
    !sapperTurrets?.length
  ) {
    return { goalX, goalY, sapperTurretPick };
  }
  const shouldPick =
    !holdAtWall && (nav.replanMs <= 0 || nav.path.length === 0);
  if (shouldPick) {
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
    return { goalX, goalY, sapperTurretPick };
  }
  if (!nav.breach) return { goalX, goalY, sapperTurretPick };
  const committed = sapperTurrets.find((t) => t.uid === nav.breach!.uid);
  if (!committed) return { goalX, goalY, sapperTurretPick };
  const near = nearestPointOnRect(committed.rect, ex, ey);
  sapperTurretPick = {
    ...committed,
    goalX: near.x,
    goalY: near.y,
  };
  return {
    goalX: near.x,
    goalY: near.y,
    sapperTurretPick,
  };
}
