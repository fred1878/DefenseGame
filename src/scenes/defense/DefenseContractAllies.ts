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
import { enemyCollisionBodyRadius } from "../../entities/entityPhysics";
import type { SaveGame } from "../../core/save/saveTypes";
import type { AllyHudDisposition } from "../../ui/hud/allyNameplate";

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
  bounds: () => { x: number; y: number; width: number; height: number };
};

/**
 * Contracts (`save.allies`) fight beside the hero for their remaining nights:
 * escortHold follows the player and swings at the closest enemy in reach.
 * Death only removes the night's body; the contract is never lost here.
 */
export class DefenseContractAllies {
  private allies: ContractAllyInstance[] = [];
  private serial = 0;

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
    for (const ally of this.allies) {
      if (!ally.damageable.alive) continue;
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
      this.walkTo(
        ally,
        target.sprite.x,
        target.sprite.y,
        deltaMs,
        this.host.wu(ally.spec.rangeWu * 0.8),
      );
    }
    this.dropDead();
  }

  private followPlayer(ally: ContractAllyInstance, deltaMs: number): void {
    const p = this.host.player();
    this.walkTo(
      ally,
      p.x,
      p.y,
      deltaMs,
      this.host.wu(CONTRACT_FOLLOW_STANDOFF_WU),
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

  private walkTo(
    ally: ContractAllyInstance,
    tx: number,
    ty: number,
    deltaMs: number,
    stopPx: number,
  ): void {
    const dx = tx - ally.sprite.x;
    const dy = ty - ally.sprite.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= stopPx || dist <= 0.001) return;
    const step =
      worldUnit(ally.spec.moveSpeedWu, this.host.scene.registry) *
      (deltaMs / 1000);
    const k = Math.min(1, step / dist);
    ally.sprite.x += dx * k;
    ally.sprite.y += dy * k;
    const b = this.host.bounds();
    ally.sprite.x = Math.min(b.x + b.width, Math.max(b.x, ally.sprite.x));
    ally.sprite.y = Math.min(b.y + b.height, Math.max(b.y, ally.sprite.y));
    faceContractAlly(ally, dx, dy);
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
  }
}
