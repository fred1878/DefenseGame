import type { EnemyBehaviorId } from "../../core/enemyBehaviorIds";
import type { NavGrid, NavPeerAgent } from "../../pathfinding/grid";
import type { EnemyInstance } from "../../entities/Enemy";
import type {
  EnemyNavState,
  EnemyObjectiveMode,
  EnemyTargetKind,
  PlayerAggroProbe,
} from "../brainShared";

export type BehaviorMoveResult = {
  targetX: number;
  targetY: number;
  targetKind: EnemyTargetKind;
};

export type EnemyPeerAlly = {
  id: string;
  behavior: EnemyBehaviorId;
  defId: string;
  x: number;
  y: number;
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
  objective?: EnemyObjectiveMode;
  /** This tick's cached player-aggro LOS probe (shared with the enemy tick). */
  playerAggroProbe?: PlayerAggroProbe | undefined;
};

export type EnemyBehavior = (ctx: EnemyBehaviorContext) => BehaviorMoveResult;
