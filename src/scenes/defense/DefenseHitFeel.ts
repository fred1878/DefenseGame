import type Phaser from "phaser";
import type { DamageHit } from "../../combat/rules/DamageSystem";
import {
  Cooldown,
  HIT_FEEL,
  classifyImpact,
  flinchDirection,
  flinchWeight,
  shakeOffset,
  type Vec,
} from "../../combat/fx/hitFeel";
import { worldUnit } from "../../config/worldScale";
import {
  isHitFeelOptionEnabled,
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

/** Phaser 4 camera matrices, absent from its older camera declarations. */
type ShakeMatrix = {
  matrix: Float32Array;
  translate(x: number, y: number): unknown;
  multiply(rhs: ShakeMatrix, out: ShakeMatrix): unknown;
};
type ShakeCamera = {
  matrix: ShakeMatrix;
  matrixExternal: ShakeMatrix;
  matrixCombined: ShakeMatrix;
  zoomX: number;
  zoomY: number;
};

export type HitFeelWorld = {
  enemies: readonly EnemyInstance[];
  player: { sprite: Phaser.Physics.Arcade.Sprite };
};

/**
 * Render-only hit feedback for Defense. Positions and animation frames are
 * swapped just before the scene draws and put back immediately afterwards, so
 * the simulation, physics, input and pathing always read the real values.
 * Creates no display objects.
 */
export class DefenseHitFeel {
  private readonly stopGate = new Cooldown(HIT_FEEL.hitStopCooldownMs);
  private readonly shakeGate = new Cooldown(HIT_FEEL.shakeCooldownMs);
  private readonly flinches = new Map<EnemyInstance, Flinch>();
  private readonly restore: Array<() => void> = [];
  private stop: { start: number; ms: number; shown: boolean } | null = null;
  private enemiesAtStop = new Map<EnemyInstance, Snapshot>();
  private playerAtStop: Snapshot | null = null;
  private shakeStart: number | null = null;
  private shake: Readonly<Vec> = { x: 0, y: 0 };
  private readonly camera: Phaser.Cameras.Scene2D.Camera;
  private disposed = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly world: HitFeelWorld,
    private readonly clock: () => number = () => performance.now(),
  ) {
    this.camera = scene.cameras.main;
    const camera = this.camera;
    const original = camera.preRender;
    // Installed after the pixel-snapping wrapper, which rebuilds the matrices
    // and would otherwise erase the shake.
    const withShake = (): void => {
      original.call(camera);
      this.applyShake();
    };
    camera.preRender = withShake;
    this.uninstallCamera = () => {
      if (camera.preRender === withShake) camera.preRender = original;
    };
    scene.events.on("prerender", this.beforeRender, this);
    scene.events.on("render", this.afterRender, this);
    scene.events.once("shutdown", this.destroy, this);
  }

  private uninstallCamera!: () => void;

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

    if ((impact.hitStopMs > 0 || impact.shake) && this.onScreen(enemy.sprite)) {
      if (
        impact.hitStopMs > 0 &&
        isHitFeelOptionEnabled(this.scene, "hitStop") &&
        this.stopGate.take(now)
      ) {
        this.startStop(now, impact.hitStopMs);
      }
      if (
        impact.shake &&
        isHitFeelOptionEnabled(this.scene, "screenShake") &&
        this.shakeGate.take(now)
      ) {
        this.shakeStart = now;
      }
    }
  }

  private onScreen(p: Point): boolean {
    return this.camera.worldView.contains(p.x, p.y);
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

  private snapshot(sprite: Phaser.Physics.Arcade.Sprite, id = ""): Snapshot {
    return {
      id,
      x: sprite.x,
      y: sprite.y,
      texture: sprite.texture,
      frame: sprite.frame,
    };
  }

  private startStop(now: number, ms: number): void {
    this.stop = { start: now, ms, shown: false };
    this.enemiesAtStop = new Map();
    for (const enemy of this.world.enemies) {
      if (enemy.damageable.hp > 0 && enemy.sprite.active) {
        this.enemiesAtStop.set(enemy, this.snapshot(enemy.sprite, enemy.id));
      }
    }
    this.playerAtStop = this.snapshot(this.world.player.sprite);
  }

  /** The hit-stop draws at least one frame, even when the frame rate dips. */
  private stopActive(now: number): boolean {
    const stop = this.stop;
    if (!stop) return false;
    const elapsed = now - stop.start;
    const enabled = isHitFeelOptionEnabled(this.scene, "hitStop");
    if (enabled && (elapsed < stop.ms || (!stop.shown && elapsed < 120))) {
      return true;
    }
    this.stop = null;
    this.enemiesAtStop.clear();
    this.playerAtStop = null;
    return false;
  }

  private beforeRender(): void {
    this.afterRender();
    this.shake = { x: 0, y: 0 };
    const now = this.clock();
    if (prefersReducedMotion()) {
      this.flinches.clear();
      this.stop = null;
      this.enemiesAtStop.clear();
      this.playerAtStop = null;
      this.shakeStart = null;
      return;
    }
    const stopped = this.stopActive(now);
    if (stopped && this.stop) this.stop.shown = true;

    if (this.shakeStart !== null) {
      const elapsed = now - this.shakeStart;
      if (
        elapsed >= HIT_FEEL.shakeMs ||
        !isHitFeelOptionEnabled(this.scene, "screenShake")
      ) {
        this.shakeStart = null;
      } else {
        this.shake = shakeOffset(elapsed);
      }
    }

    if (stopped && this.playerAtStop) {
      const p = this.world.player.sprite;
      const s = this.playerAtStop;
      this.apply(p, s.x - p.x, s.y - p.y);
      this.holdFrame(p, s);
    }
    this.expireFlinches(now);
    if (stopped) {
      for (const enemy of this.enemiesAtStop.keys()) this.drawEnemy(enemy, now);
    }
    for (const enemy of this.flinches.keys()) {
      if (!stopped || !this.enemiesAtStop.has(enemy))
        this.drawEnemy(enemy, now);
    }
  }

  private expireFlinches(now: number): void {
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
  }

  private drawEnemy(enemy: EnemyInstance, now: number): void {
    if (enemy.damageable.hp <= 0 || !enemy.sprite.active) return;
    const sprite = enemy.sprite;
    let dx = 0;
    let dy = 0;
    const snap = this.stop ? this.enemiesAtStop.get(enemy) : undefined;
    if (snap && snap.id === enemy.id) {
      dx = snap.x - sprite.x;
      dy = snap.y - sprite.y;
      this.holdFrame(sprite, snap);
    }
    const flinch = this.flinches.get(enemy);
    if (flinch && flinch.id === enemy.id) {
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

  private applyShake(): void {
    const s = this.shake;
    if (s.x === 0 && s.y === 0) return;
    const camera = this.camera as unknown as ShakeCamera;
    const matrix = camera.matrix.matrix;
    const combined = camera.matrixCombined.matrix;
    const saved = [matrix[4]!, matrix[5]!, combined[4]!, combined[5]!];
    camera.matrix.translate(s.x / camera.zoomX, s.y / camera.zoomY);
    camera.matrixExternal.multiply(camera.matrix, camera.matrixCombined);
    // Pointer-to-world conversion between frames keeps the unshaken camera.
    this.restore.push(() => {
      matrix[4] = saved[0]!;
      matrix[5] = saved[1]!;
      combined[4] = saved[2]!;
      combined[5] = saved[3]!;
    });
  }

  private afterRender(): void {
    for (let i = this.restore.length - 1; i >= 0; i--) this.restore[i]!();
    this.restore.length = 0;
  }

  destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.afterRender();
    this.uninstallCamera();
    this.scene.events.off("prerender", this.beforeRender, this);
    this.scene.events.off("render", this.afterRender, this);
    this.scene.events.off("shutdown", this.destroy, this);
    this.flinches.clear();
    this.enemiesAtStop.clear();
    this.playerAtStop = null;
    this.stop = null;
    this.shake = { x: 0, y: 0 };
    this.shakeStart = null;
  }
}
