import type Phaser from "phaser";
import { arcHitboxHitsTarget } from "../../combat/rules/Hitbox";
import {
  allyWeaponHit,
  applyDamage,
  enemyHit,
  type DamageType,
} from "../../combat/rules/DamageSystem";
import { worldUnit } from "../../config/worldScale";
import type { EnemyDef } from "../../core/data/DataStore";
import type { AlliesConfig } from "../../core/data/normalizeAllies";
import type { EnemyInstance } from "../../entities/Enemy";
import {
  contractAllySpec,
  createContractAlly,
  faceContractAlly,
  retireContractAlly,
  type ContractAllyInstance,
  type ContractAllySpec,
} from "../../entities/ContractAlly";
import {
  createSolidRectIndex,
  settleSolidBody,
  type CircleBody,
  type SolidRect,
} from "../../entities/allyBodySeparation";
import {
  enemyCollisionBodyRadius,
  enemyPathClearancePx,
  playerBodyRadiusPx,
} from "../../entities/entityPhysics";
import type { SaveGame } from "../../core/save/saveTypes";
import type { NavGrid, NavPeerAgent } from "../../pathfinding/grid";
import { NavPeerRowBuffer, followNavPath } from "../../pathfinding/navigation";
import type { AllyHudDisposition } from "../../ui/hud/allyNameplate";
import { tuning } from "../../tuning/gameTuning";

/** World units: how far from itself a contract ally looks for a target. */
export const CONTRACT_PICK_RANGE_WU = 320;
/** World units: how close to the hero a contract ally settles while idle. */
export const CONTRACT_FOLLOW_STANDOFF_WU = 60;
/** World units between spawn slots beside the hero. */
export const CONTRACT_SPAWN_GAP_WU = 44;

export type DefenseContractAlliesHost = {
  scene: Phaser.Scene;
  wu: (n: number) => number;
  player: () => { x: number; y: number };
  enemies: () => readonly EnemyInstance[];
  navGrid: () => NavGrid;
  /** Rocks and solid props: bodies never stand inside them. */
  obstacles: () => readonly SolidRect[];
  bounds: () => { x: number; y: number; width: number; height: number };
};

/**
 * Contracts (`save.allies`) fight beside the hero for their remaining nights:
 * escortHold follows the player and swings at the closest enemy in reach.
 * Death only removes the night's body; the contract is never lost here.
 * Both movement and settling use the shared A* nav grid, so allies go around
 * props, other allies, enemies and the hero instead of clipping through them.
 */
export class DefenseContractAllies {
  private allies: ContractAllyInstance[] = [];
  private serial = 0;
  private readonly livingScratch: ContractAllyInstance[] = [];
  private readonly peerRows = new NavPeerRowBuffer();
  private readonly peerAgents: NavPeerAgent[] = [];
  private readonly settleBodies: CircleBody[] = [];
  private readonly blockers: CircleBody[] = [];
  private readonly heroBody: CircleBody = { x: 0, y: 0, radius: 0 };

  constructor(private readonly host: DefenseContractAlliesHost) {}

  /** Spawn one body per active contract, from its `allies.json` row. */
  spawnNight(
    contracts: readonly NonNullable<SaveGame["allies"]>[number][],
    alliesCfg: AlliesConfig,
    enemyDefs: Readonly<Record<string, EnemyDef>>,
  ): void {
    const p = this.host.player();
    let spawned = 0;
    for (const contract of contracts) {
      if (contract.nightsLeft <= 0) continue;
      const def = alliesCfg.allies.find((row) => row.id === contract.allyId);
      const enemy = def ? enemyDefs[def.enemyTemplateId] : undefined;
      if (!def || !enemy) continue;
      const spec = contractAllySpec(def, enemy);
      const x = p.x + spawned * this.host.wu(CONTRACT_SPAWN_GAP_WU);
      const laneOffset = this.host.wu(def.defenseSpawn.offsetWu);
      const y =
        def.defenseSpawn.lane === "north" ? p.y - laneOffset : p.y + laneOffset;
      this.spawn(spec, x, y);
      spawned += 1;
    }
  }

  private spawn(
    spec: ContractAllySpec,
    x: number,
    y: number,
  ): ContractAllyInstance {
    const ally = createContractAlly(this.host.scene, {
      id: `contract_${spec.allyId}_${this.serial++}`,
      spec,
      x,
      y,
    });
    this.allies.push(ally);
    return ally;
  }

  /** What the nameplate icon should show above this contract ally. */
  dispositionFor(ally: ContractAllyInstance): AllyHudDisposition {
    return this.pickClosest(ally, this.host.wu(CONTRACT_PICK_RANGE_WU))
      ? "attacking"
      : "idle_follow";
  }

  tick(deltaMs: number): void {
    this.refreshPeerRows();
    this.refreshLiving();
    for (const ally of this.livingScratch) {
      const target = this.pickClosest(
        ally,
        this.host.wu(CONTRACT_PICK_RANGE_WU),
      );
      if (!target) {
        this.followPlayer(ally, deltaMs);
        continue;
      }
      this.tickAttack(ally, target, deltaMs);
      if (ally.phase !== "idle") continue;
      this.pathTo(
        ally,
        target.sprite.x,
        target.sprite.y,
        deltaMs,
        this.host.wu(ally.spec.rangeWu * 0.8),
        target.id,
      );
    }
    this.settleAllies();
    this.dropDead();
  }

  private refreshLiving(): void {
    this.livingScratch.length = 0;
    for (const ally of this.allies) {
      if (ally.damageable.alive) this.livingScratch.push(ally);
    }
  }

  private refreshPeerRows(): void {
    this.peerRows.reset();
    const margin = tuning("entityPhysics").enemyPathClearanceMarginWu;
    const reg = this.host.scene.registry;
    for (const enemy of this.host.enemies()) {
      if (!enemy.damageable.alive) continue;
      this.peerRows.add(
        enemy.id,
        enemy.sprite.x,
        enemy.sprite.y,
        worldUnit(enemyPathClearancePx(enemy.defId), reg),
      );
    }
    for (const ally of this.allies) {
      if (!ally.damageable.alive) continue;
      this.peerRows.add(
        ally.id,
        ally.sprite.x,
        ally.sprite.y,
        this.host.wu(ally.spec.bodyRadiusWu + margin),
      );
    }
    const p = this.host.player();
    this.peerRows.add(
      "hero",
      p.x,
      p.y,
      this.host.wu(playerBodyRadiusPx() + margin),
    );
  }

  private followPlayer(ally: ContractAllyInstance, deltaMs: number): void {
    const p = this.host.player();
    this.pathTo(
      ally,
      p.x,
      p.y,
      deltaMs,
      this.host.wu(CONTRACT_FOLLOW_STANDOFF_WU),
      "hero",
    );
  }

  private pickClosest(
    ally: ContractAllyInstance,
    maxPx: number,
  ): EnemyInstance | undefined {
    let best: EnemyInstance | undefined;
    let bestD = maxPx;
    for (const enemy of this.host.enemies()) {
      if (!enemy.damageable.alive) continue;
      const d = Math.hypot(
        enemy.sprite.x - ally.sprite.x,
        enemy.sprite.y - ally.sprite.y,
      );
      if (d < bestD) {
        bestD = d;
        best = enemy;
      }
    }
    return best;
  }

  /**
   * Walk to a goal along the shared A* grid. The ally avoids props and every
   * other body (except the goal body itself), then the settle pass keeps
   * bodies from overlapping after the move.
   */
  private pathTo(
    ally: ContractAllyInstance,
    goalX: number,
    goalY: number,
    deltaMs: number,
    stopPx: number,
    goalId: string,
  ): void {
    if (Math.hypot(goalX - ally.sprite.x, goalY - ally.sprite.y) <= stopPx) {
      return;
    }
    const peerAgents = this.peerAgents;
    peerAgents.length = 0;
    for (const row of this.peerRows.rows) {
      // The ally itself and its goal stay reachable; every other body (props,
      // allies, enemies and the hero) is a peer to route around.
      if (row.id === ally.id || row.id === goalId) continue;
      peerAgents.push(row);
    }
    const field = this.host.bounds();
    const pathing = tuning("enemyAi").pathing;
    const margin = tuning("entityPhysics").enemyPathClearanceMarginWu;
    const move = followNavPath(
      ally.nav,
      this.host.navGrid(),
      ally.sprite.x,
      ally.sprite.y,
      goalX,
      goalY,
      deltaMs,
      {
        bounds: {
          minX: field.x,
          minY: field.y,
          maxX: field.x + field.width,
          maxY: field.y + field.height,
        },
        waypointRadius: this.host.wu(pathing.waypointRadiusWu),
        replanMs: pathing.replanMs,
        stallMs: pathing.stallMs,
        stallProgressPx: this.host.wu(pathing.stallProgressWu),
        agentClearancePx: this.host.wu(ally.spec.bodyRadiusWu + margin),
        peerAgents,
        speedPxPerSec: this.host.wu(ally.spec.moveSpeedWu),
        stopPx,
      },
    );
    if (!move.moved) return;
    ally.sprite.x = move.x;
    ally.sprite.y = move.y;
    faceContractAlly(ally, move.dx, move.dy);
  }

  private settleAllies(): void {
    if (this.livingScratch.length === 0) return;
    const field = this.host.bounds();
    const p = this.host.player();
    this.heroBody.x = p.x;
    this.heroBody.y = p.y;
    this.heroBody.radius = this.host.wu(playerBodyRadiusPx());
    const obstacles = this.host.obstacles();
    const rectIndex = createSolidRectIndex(obstacles);
    for (let i = 0; i < this.livingScratch.length; i++) {
      const ally = this.livingScratch[i]!;
      let body = this.settleBodies[i];
      if (!body) {
        body = { x: 0, y: 0, radius: 0 };
        this.settleBodies[i] = body;
      }
      body.x = ally.sprite.x;
      body.y = ally.sprite.y;
      body.radius = this.host.wu(ally.spec.bodyRadiusWu);
    }
    for (let i = 0; i < this.livingScratch.length; i++) {
      const ally = this.livingScratch[i]!;
      const body = this.settleBodies[i]!;
      const radius = body.radius;
      this.blockers.length = 0;
      this.blockers.push(this.heroBody);
      for (let j = 0; j < this.livingScratch.length; j++) {
        if (j === i) continue;
        this.blockers.push(this.settleBodies[j]!);
      }
      settleSolidBody(
        body,
        {
          bounds: {
            minX: field.x + radius,
            minY: field.y + radius,
            maxX: field.x + field.width - radius,
            maxY: field.y + field.height - radius,
          },
          obstacles,
          rectIndex,
          blockers: this.blockers,
        },
        ally.safe,
      );
      if (body.x !== ally.sprite.x || body.y !== ally.sprite.y) {
        ally.sprite.x = body.x;
        ally.sprite.y = body.y;
      }
    }
  }

  private tickAttack(
    ally: ContractAllyInstance,
    enemy: EnemyInstance,
    deltaMs: number,
  ): void {
    const rangePx = this.host.wu(ally.spec.rangeWu);
    const dist = Math.hypot(
      enemy.sprite.x - ally.sprite.x,
      enemy.sprite.y - ally.sprite.y,
    );
    ally.cooldownMs = Math.max(0, ally.cooldownMs - deltaMs);
    if (ally.phase === "idle") {
      if (dist <= rangePx && ally.cooldownMs <= 0) {
        ally.phase = "windup";
        ally.phaseMs = 0;
        ally.hitThisSwing = false;
        faceContractAlly(
          ally,
          enemy.sprite.x - ally.sprite.x,
          enemy.sprite.y - ally.sprite.y,
        );
      }
      return;
    }
    ally.phaseMs += deltaMs;
    if (ally.phase === "windup" && ally.phaseMs >= ally.spec.windupMs) {
      ally.phase = "active";
      ally.phaseMs = 0;
    } else if (ally.phase === "active" && ally.phaseMs >= ally.spec.activeMs) {
      ally.phase = "recovery";
      ally.phaseMs = 0;
    } else if (
      ally.phase === "recovery" &&
      ally.phaseMs >= ally.spec.recoveryMs
    ) {
      ally.phase = "idle";
      ally.phaseMs = 0;
      ally.cooldownMs = 0;
      ally.hitThisSwing = false;
    }
    if (ally.phase !== "active" || ally.hitThisSwing) return;
    const radiusPx = worldUnit(
      enemyCollisionBodyRadius(enemy.defId),
      ally.sprite.scene.registry,
    );
    const hit = arcHitboxHitsTarget(
      ally.sprite.x,
      ally.sprite.y,
      ally.facing,
      rangePx,
      (ally.spec.arcDeg * Math.PI) / 360,
      enemy.sprite.x,
      enemy.sprite.y,
      radiusPx,
    );
    if (!hit) return;
    ally.hitThisSwing = true;
    applyDamage(
      enemy.damageable,
      allyWeaponHit(ally.spec.damage, ally.spec.damageType, "melee"),
    );
  }

  private dropDead(): void {
    let write = 0;
    for (const ally of this.allies) {
      if (ally.damageable.alive) {
        this.allies[write++] = ally;
        continue;
      }
      retireContractAlly(ally);
    }
    this.allies.length = write;
  }

  hurtAllyById(allyId: string, amount: number, damageType: DamageType): number {
    const ally = this.allies.find((a) => a.id === allyId);
    if (!ally) return 0;
    const beforeHp = ally.damageable.hp;
    applyDamage(
      ally.damageable,
      enemyHit(amount, damageType, "weapon", "melee"),
    );
    return Math.max(0, beforeHp - ally.damageable.hp);
  }

  targetableAllies(): ContractAllyInstance[] {
    return this.livingAllies();
  }

  livingAllies(): ContractAllyInstance[] {
    return this.allies.filter((a) => a.damageable.alive);
  }

  aliveCount(): number {
    return this.livingAllies().length;
  }

  /** Night ended: drop the bodies without touching the contracts. */
  clear(): void {
    for (const ally of this.allies) retireContractAlly(ally);
    this.allies = [];
    this.serial = 0;
    this.livingScratch.length = 0;
    this.peerRows.reset();
    this.peerAgents.length = 0;
  }
}
