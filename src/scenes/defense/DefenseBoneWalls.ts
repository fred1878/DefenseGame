import type Phaser from "phaser";
import {
  applyDamage,
  enemyHit,
  playerThornsHit,
  type Damageable,
  type DamageHit,
  type DamageType,
} from "../../combat/rules/DamageSystem";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import type { EnemyInstance } from "../../entities/Enemy";
import { enemyCollisionBodyRadius } from "../../entities/entityPhysics";
import type { TalentAbilities } from "../../talents/talentAbilities";

/** Collision radius of a bone wall; a zombie is 16 WU. */
export const BONE_WALL_RADIUS_WU = 24;
/** An enemy touching a wall takes its retaliation at most this often. */
const BONE_WALL_TOUCH_COOLDOWN_MS = 1000;
/** Small allowance so an enemy pushed out by collision still counts as touching. */
const TOUCH_SLACK_WU = 4;

type BoneWallSpec = NonNullable<TalentAbilities["boneWall"]>;

type BoneWall = {
  id: string;
  x: number;
  y: number;
  radius: number;
  damageable: Damageable;
  sprite: Phaser.GameObjects.Graphics;
  remainingMs: number;
  spec: BoneWallSpec;
  cooldowns: Map<string, number>;
};

type DefenseBoneWallsHost = {
  scene: Phaser.Scene;
  wu: (n: number) => number;
  enemies: () => readonly EnemyInstance[];
  applySlow: (enemyId: string, slowPct: number, ms: number) => void;
  applyCurse?: ((enemyId: string, pct: number, ms: number) => void) | undefined;
};

/** Walls raised by Bone Wall. They are not allies and never raise another wall. */
export class DefenseBoneWalls {
  private walls: BoneWall[] = [];
  private serial = 0;
  private clockMs = 0;
  /** Hits land after the enemy and projectile loops, like thorns. */
  private pending: Array<{
    wall: BoneWall;
    enemy: EnemyInstance;
    enemyId: string;
  }> = [];

  constructor(private readonly host: DefenseBoneWallsHost) {}

  raise(x: number, y: number, spec: BoneWallSpec): void {
    const r = this.host.wu(BONE_WALL_RADIUS_WU);
    const g = this.host.scene.add.graphics();
    g.setPosition(x, y);
    // Placeholder art: upright bones and two crossbones in bone white.
    g.fillStyle(0x2b2620, 0.35);
    g.fillEllipse(0, 2, r * 2, r * 0.7);
    for (let i = -2; i <= 2; i++) {
      const bx = (i * r) / 2.5;
      const top = -r * (i % 2 === 0 ? 1.1 : 0.8);
      const width = Math.max(2, r * 0.18);
      g.lineStyle(width, 0xe8dfc4, 1);
      g.lineBetween(bx, 0, bx, top);
      g.fillStyle(0xf4edd8, 1);
      g.fillCircle(bx, top, width * 0.7);
      g.fillCircle(bx, 0, width * 0.7);
    }
    g.lineStyle(Math.max(2, r * 0.16), 0xd6c9a8, 1);
    g.lineBetween(-r, -r * 0.25, r, -r * 0.65);
    g.lineBetween(-r, -r * 0.65, r, -r * 0.25);
    g.setDepth(DEFENSE_RENDER_DEPTH.player - 1);

    const id = `bone_wall_${this.serial++}`;
    const damageable: Damageable = {
      id,
      hp: spec.hp,
      maxHp: spec.hp,
      alive: true,
      team: "ally",
    };
    const wall: BoneWall = {
      id,
      x,
      y,
      radius: r,
      damageable,
      sprite: g,
      remainingMs: spec.ms,
      spec: { ...spec },
      cooldowns: new Map(),
    };
    damageable.onDamaged = (_amount: number, hit: DamageHit) => {
      if (hit.origin !== "enemy") return;
      const attackerId = hit.attackerId ?? hit.sourceEnemyId;
      if (attackerId === undefined) return;
      const enemy = this.host.enemies().find((e) => e.id === attackerId);
      if (enemy) this.pending.push({ wall, enemy, enemyId: enemy.id });
    };
    this.walls.push(wall);
  }

  private retaliate(wall: BoneWall, enemy: EnemyInstance): void {
    if (!enemy.damageable.alive) return;
    wall.cooldowns.set(enemy.id, this.clockMs + BONE_WALL_TOUCH_COOLDOWN_MS);
    this.host.applySlow(enemy.id, wall.spec.slowPct / 100, wall.spec.debuffMs);
    this.host.applyCurse?.(enemy.id, wall.spec.cursePct, wall.spec.debuffMs);
    applyDamage(
      enemy.damageable,
      playerThornsHit(wall.spec.damage, "impact", { sourceId: "bone_wall" }),
    );
  }

  /** Land retaliation for enemy attacks once the current combat loops finish. */
  flushRetaliation(): void {
    if (this.pending.length === 0) return;
    const pending = this.pending;
    this.pending = [];
    for (const { wall, enemy, enemyId } of pending) {
      if (enemy.id === enemyId) this.retaliate(wall, enemy);
    }
  }

  tick(deltaMs: number): void {
    this.clockMs += Math.max(0, deltaMs);
    if (this.walls.length === 0) return;
    this.walls = this.walls.filter((wall) => {
      wall.remainingMs -= deltaMs;
      if (wall.damageable.alive && wall.remainingMs > 0) {
        if (wall.remainingMs < 1000) wall.sprite.setAlpha(0.5);
        return true;
      }
      wall.damageable.alive = false;
      wall.sprite.destroy();
      return false;
    });
    const slack = this.host.wu(TOUCH_SLACK_WU);
    for (const wall of this.walls) {
      for (const enemy of this.host.enemies()) {
        if (!enemy.damageable.alive) continue;
        const reach =
          wall.radius +
          this.host.wu(enemyCollisionBodyRadius(enemy.defId)) +
          slack;
        const dx = enemy.sprite.x - wall.x;
        const dy = enemy.sprite.y - wall.y;
        if (dx * dx + dy * dy > reach * reach) continue;
        if ((wall.cooldowns.get(enemy.id) ?? 0) > this.clockMs) continue;
        this.retaliate(wall, enemy);
      }
    }
  }

  living(): BoneWall[] {
    return this.walls.filter((wall) => wall.damageable.alive);
  }

  hurtById(
    id: string,
    amount: number,
    damageType: DamageType,
    attackerId?: string,
  ): number {
    const wall = this.walls.find((w) => w.id === id);
    if (!wall) return 0;
    const before = wall.damageable.hp;
    applyDamage(
      wall.damageable,
      enemyHit(amount, damageType, "weapon", "melee", {
        ...(attackerId !== undefined ? { attackerId } : {}),
      }),
    );
    return Math.max(0, before - wall.damageable.hp);
  }

  clear(): void {
    this.pending = [];
    for (const wall of this.walls) {
      wall.damageable.alive = false;
      wall.sprite.destroy();
    }
    this.walls = [];
  }
}
