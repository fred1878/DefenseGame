import type Phaser from "phaser";
import type { DamageHit } from "../../combat/rules/DamageSystem";
import {
  HIT_FEEL,
  classifyImpact,
  flinchDirection,
  flinchWeight,
  type Vec,
} from "../../combat/fx/hitFeel";
import { worldUnit } from "../../config/worldScale";
import {
  isHitStopEnabled,
  prefersReducedMotion,
} from "../../core/render/hitFeelSettings";
import type { EnemyInstance } from "../../entities/Enemy";

type Point = { x: number; y: number };

type Snapshot = {
  id: string;
  x: number;
  y: number;
  texture: unknown;
  frame: Phaser.Physics.Arcade.Sprite["frame"];
};

type Flinch = {
  id: string;
  start: number;
  dir: Vec;
  distance: number;
  strong: boolean;
};

type Stop = {
  start: number;
  shown: boolean;
  enemies: Map<EnemyInstance, Snapshot>;
  player: Snapshot;
};

export type HitFeelWorld = {
  enemies: readonly EnemyInstance[];
  player: { sprite: Phaser.Physics.Arcade.Sprite };
};

function snapshot(sprite: Phaser.Physics.Arcade.Sprite, id = ""): Snapshot {
  return {
    id,
    x: sprite.x,
    y: sprite.y,
    texture: sprite.texture,
    frame: sprite.frame,
  };
}

/**
 * Render-only hit feedback for Defense. Positions and animation frames are
 * swapped just before the scene draws and put back immediately afterwards, so
 * the simulation, physics, input and pathing always read the real values.
 * Creates no display objects and no timers.
 */
export class DefenseHitFeel {
  private readonly flinches = new Map<EnemyInstance, Flinch>();
  private readonly restore: Array<() => void> = [];
  private stop: Stop | null = null;
  private disposed = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly world: HitFeelWorld,
    private readonly clock: () => number = () => performance.now(),
  ) {
    scene.events.on("prerender", this.beforeRender, this);
    scene.events.on("render", this.afterRender, this);
    scene.events.on("pause", this.clear, this);
    scene.events.on("sleep", this.clear, this);
    scene.events.once("shutdown", this.destroy, this);
    scene.events.once("destroy", this.destroy, this);
  }

  get destroyed(): boolean {
    return this.disposed;
  }

  onEnemyHit(
    enemy: EnemyInstance,
    amount: number,
    hit: DamageHit,
    crit: boolean,
  ): void {
    if (this.disposed) return;
    const impact = classifyImpact(amount, enemy.damageable.maxHp, hit, crit);
    if (!impact.flinch || prefersReducedMotion()) return;
    const now = this.clock();
    if (enemy.damageable.hp > 0) this.startFlinch(enemy, impact.strong, now);

    if (
      impact.hitStop &&
      isHitStopEnabled(this.scene) &&
      this.scene.cameras.main.worldView.contains(enemy.sprite.x, enemy.sprite.y)
    ) {
      // No cooldown: a crit starts a new stop as soon as the previous one ends.
      // Crits landing during a stop share it, so repeated hits can't hold the
      // battlefield frozen indefinitely.
      const stop = this.stop;
      if (!stop || now - stop.start >= HIT_FEEL.hitStopMs) this.startStop(now);
    }
  }

  private startFlinch(
    enemy: EnemyInstance,
    strong: boolean,
    now: number,
  ): void {
    const prev = this.flinches.get(enemy);
    if (
      prev &&
      prev.id === enemy.id &&
      now - prev.start < HIT_FEEL.flinchCooldownMs &&
      !(strong && !prev.strong)
    ) {
      return;
    }
    const heavy = enemy.elite || enemy.weight >= 250;
    const base = strong ? HIT_FEEL.strongFlinchPx : HIT_FEEL.flinchPx;
    this.flinches.set(enemy, {
      id: enemy.id,
      start: now,
      dir: flinchDirection(this.world.player.sprite, enemy.sprite),
      distance: worldUnit(heavy ? base / 2 : base, this.scene.registry),
      strong,
    });
  }

  private startStop(now: number): void {
    const enemies = new Map<EnemyInstance, Snapshot>();
    for (const enemy of this.world.enemies) {
      if (enemy.damageable.hp > 0 && enemy.sprite.active) {
        enemies.set(enemy, snapshot(enemy.sprite, enemy.id));
      }
    }
    this.stop = {
      start: now,
      shown: false,
      enemies,
      player: snapshot(this.world.player.sprite),
    };
  }

  /** The hit-stop draws at least one frame, even when the frame rate dips. */
  private activeStop(now: number): Stop | null {
    const stop = this.stop;
    if (!stop) return null;
    const elapsed = now - stop.start;
    if (
      isHitStopEnabled(this.scene) &&
      (elapsed < HIT_FEEL.hitStopMs || (!stop.shown && elapsed < 120))
    ) {
      return stop;
    }
    this.stop = null;
    return null;
  }

  private beforeRender(): void {
    this.afterRender();
    const now = this.clock();
    if (prefersReducedMotion()) {
      this.stop = null;
      this.flinches.clear();
      return;
    }
    const stop = this.activeStop(now);
    if (stop) {
      stop.shown = true;
      const p = this.world.player.sprite;
      const s = stop.player;
      this.apply(p, s.x - p.x, s.y - p.y);
      this.holdFrame(p, s);
    }
    for (const [enemy, flinch] of this.flinches) {
      if (
        enemy.id !== flinch.id ||
        enemy.damageable.hp <= 0 ||
        !enemy.sprite.active ||
        now - flinch.start >= HIT_FEEL.flinchMs
      ) {
        this.flinches.delete(enemy);
      }
    }
    if (stop) {
      for (const enemy of stop.enemies.keys()) this.drawEnemy(enemy, now, stop);
    }
    for (const enemy of this.flinches.keys()) {
      if (!stop?.enemies.has(enemy)) this.drawEnemy(enemy, now, stop);
    }
  }

  private drawEnemy(
    enemy: EnemyInstance,
    now: number,
    stop: Stop | null,
  ): void {
    if (enemy.damageable.hp <= 0 || !enemy.sprite.active) return;
    const sprite = enemy.sprite;
    let dx = 0;
    let dy = 0;
    const snap = stop?.enemies.get(enemy);
    if (snap && snap.id === enemy.id) {
      dx = snap.x - sprite.x;
      dy = snap.y - sprite.y;
      this.holdFrame(sprite, snap);
    }
    const flinch = this.flinches.get(enemy);
    if (flinch) {
      const w = flinchWeight(now - flinch.start) * flinch.distance;
      dx += flinch.dir.x * w;
      dy += flinch.dir.y * w;
    }
    if (dx === 0 && dy === 0) return;
    this.apply(sprite, dx, dy);
    this.apply(enemy.nameplate.container as unknown as Point, dx, dy);
    if (enemy.eliteAura)
      this.apply(enemy.eliteAura as unknown as Point, dx, dy);
  }

  private apply(target: Point, dx: number, dy: number): void {
    if (dx === 0 && dy === 0) return;
    const x = target.x;
    const y = target.y;
    target.x = x + dx;
    target.y = y + dy;
    this.restore.push(() => {
      target.x = x;
      target.y = y;
    });
  }

  private holdFrame(
    sprite: Phaser.Physics.Arcade.Sprite,
    snap: Snapshot,
  ): void {
    // A facing change swaps the texture; show the new one rather than mixing.
    if (sprite.texture !== snap.texture || sprite.frame === snap.frame) return;
    const current = sprite.frame;
    sprite.frame = snap.frame;
    this.restore.push(() => {
      sprite.frame = current;
    });
  }

  private afterRender(): void {
    for (let i = this.restore.length - 1; i >= 0; i--) this.restore[i]!();
    this.restore.length = 0;
  }

  private clear(): void {
    this.afterRender();
    this.flinches.clear();
    this.stop = null;
  }

  destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clear();
    const events = this.scene.events;
    events.off("prerender", this.beforeRender, this);
    events.off("render", this.afterRender, this);
    events.off("pause", this.clear, this);
    events.off("sleep", this.clear, this);
    events.off("shutdown", this.destroy, this);
    events.off("destroy", this.destroy, this);
  }
}
