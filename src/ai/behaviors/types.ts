import type { EnemyBehaviorId } from "../../core/enemyBehaviorIds";
import type { NavGrid, NavPeerAgent } from "../../pathfinding/grid";
import type { SapperTurretTarget } from "../../structures/breach";
import type { EnemyInstance } from "../../entities/Enemy";
import type {
  EnemyNavState,
  EnemyObjectiveMode,
  EnemyTargetKind,
  PlayerAggroProbe,
  WallSpotBody,
  WallSpotCrowd,
} from "../brainShared";

export type BehaviorMoveResult = {
  targetX: number;
  targetY: number;
  targetKind: EnemyTargetKind;
};

export type EnemyPeerAlly = WallSpotBody & {
  id: string;
  behavior: EnemyBehaviorId;
  defId: string;
};

export type EnemyBehaviorContext = {
  enemy: EnemyInstance;
  nav: EnemyNavState;
  grid: NavGrid;
  playerX: number;
  playerY: number;
  deltaMs: number;
  peerAgents?: readonly NavPeerAgent[] | undefined;
  peerAllies?: readonly EnemyPeerAlly[] | undefined;
  /** Frame scan of the wall bodies: the wall spot crowd without a peer scan. */
  wallCrowd?: WallSpotCrowd | undefined;
  objective?: EnemyObjectiveMode;
  /** This tick's cached player-aggro LOS probe (shared with the enemy tick). */
  playerAggroProbe?: PlayerAggroProbe | undefined;
  /** Debug cheat: enemies ignore the player for aggro (injected by the enemy tick). */
  ignorePlayerAggro?: boolean | undefined;
  /** Living turrets on the field (sappers path to the nearest one closer than the wall). */
  sapperTurrets?: readonly SapperTurretTarget[] | undefined;
};

export type EnemyBehavior = (ctx: EnemyBehaviorContext) => BehaviorMoveResult;
