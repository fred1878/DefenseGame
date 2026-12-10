import type { ArrowRainTelegraph } from "../../combat/fx/ArrowRainTelegraph";
import type { EnemyAttackPhase } from "../EnemyCombat";

export type ArrowRainCombatState = {
  telegraph?: ArrowRainTelegraph | undefined;
  zoneX: number;
  zoneY: number;
  tickAccumulatorMs: number;
  ticksDealt: number;
  /** This volley already left its permanent ground scar. */
  groundDecalStamped: boolean;
};

export type JavelineerCombatState = {
  shotFired: boolean;
};

export type LobberCombatState = {
  lobThrown: boolean;
  /** Ground telegraph stays until the lob detonates. */
  lobAirborne: boolean;
  aimX: number;
  aimY: number;
  telegraph?: ArrowRainTelegraph | undefined;
};

/** One live structure a building kit may aim at (world px). */
export type StructureTarget = {
  uid: string;
  /** Footprint centre. */
  x: number;
  y: number;
  /** Half the footprint diagonal: how far the body reaches past its centre. */
  radius: number;
};

/** One telegraphed building cast (caster cluster, artillery shell). */
export type StructureCastState = {
  telegraph?: ArrowRainTelegraph | undefined;
  zoneX: number;
  zoneY: number;
  /** This cast aims at a building, not at the player or the wall. */
  hitsStructures: boolean;
  /** The one building the blast lands on; absent when it hits the whole zone. */
  lockedUid?: string | undefined;
  /** The blast already dealt its damage this cast. */
  done: boolean;
};

export type RangedHybridMode = "ranged" | "melee" | "retreat";

export type RangedHybridCombatState = {
  mode: RangedHybridMode;
  meleeSwings: number;
  shotFired: boolean;
  prevPhase: EnemyAttackPhase;
};

export type StationaryRangedCombatState = {
  shotFired: boolean;
};

export type JavelinSpawnRequest = {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  damage: number;
};

export type LobSpawnRequest = JavelinSpawnRequest & {
  blastRadius: number;
  blastDamageScale: number;
};

export function createArrowRainCombatState(): ArrowRainCombatState {
  return {
    zoneX: 0,
    zoneY: 0,
    tickAccumulatorMs: 0,
    ticksDealt: 0,
    groundDecalStamped: false,
  };
}

export function createJavelineerCombatState(): JavelineerCombatState {
  return { shotFired: false };
}

export function createLobberCombatState(): LobberCombatState {
  return { lobThrown: false, lobAirborne: false, aimX: 0, aimY: 0 };
}

export function createStructureCastState(): StructureCastState {
  return {
    zoneX: 0,
    zoneY: 0,
    hitsStructures: false,
    done: false,
  };
}

export function createRangedHybridCombatState(): RangedHybridCombatState {
  return {
    mode: "ranged",
    meleeSwings: 0,
    shotFired: false,
    prevPhase: "idle",
  };
}

export function createStationaryRangedCombatState(): StationaryRangedCombatState {
  return { shotFired: false };
}
