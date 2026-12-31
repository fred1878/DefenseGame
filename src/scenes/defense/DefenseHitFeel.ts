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
import { isE2EEnabled } from "../../e2e/e2eMode";
import { setHitStopClockOffsetMs } from "../../combat/fx/hitStopClock";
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

type TweenLike = Phaser.Tweens.Tween & {
  paused: boolean;
  hitFeelLive?: boolean;
  targets?: unknown[];
};

type HeldSystems = {
  clockPaused: boolean;
  physicsPaused: boolean;
  animScale: number;
  tweens: TweenLike[];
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
 * Hit feedback for Defense. Flinch offsets are swapped onto sprites just
 * before the scene draws and put back immediately afterwards.
 * A player melee crit also freezes gameplay for 60 ms: the Defense update,
 * physics, the scene clock, sprite animations and gameplay tweens. Damage
 * numbers and hit flashes keep animating, and UI tweens stay live.
 * Frozen time is removed from the gameplay clock so play does not catch up.
 * Creates no display objects and no timers.
 */
export class DefenseHitFeel {
  private readonly flinches = new Map<EnemyInstance, Flinch>();
  private readonly restore: Array<() => void> = [];
  private stop: Stop | null = null;
  private disposed = false;
  /** Systems paused by the current full-game freeze, restored on resume. */
  private held: HeldSystems | null = null;
  /** Completed freeze time, excluded from the gameplay clock. */
  private frozenMs = 0;
  private frozenUpdates = 0;
  /** Freeze age from frame deltas, so a paused wall clock cannot hold it. */
  private frozenAgeMs = 0;
  /** Gameplay time captured when the current freeze began. */
  private holdAt = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly world: HitFeelWorld,
    private readonly clock: () => number = () => performance.now(),
  ) {
    scene.events.on("preupdate", this.beforeUpdate, this);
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

  /** True while gameplay is held by a hit-stop. */
  get frozen(): boolean {
    return this.held !== null;
  }

  /**
   * Hold the gameplay clock back by the time spent frozen, so buffs, gear and
   * cooldowns measured against scene.time.now do not lose the frozen time.
   * Phaser rewrites time.now every frame, so this runs once per update.
   */
  applyGameplayClock(): void {
    if (this.disposed) return;
    const raw = this.scene.time.now;
    // Anchor the offset to the scene clock itself. Wall time and the smoothed
    // scene clock drift apart by a few ms, which made gameplay time step back.
    const offset = this.held ? raw - this.holdAt : this.frozenMs;
    this.frozenMs = offset;
    setHitStopClockOffsetMs(this.scene.registry, Math.max(0, offset));
    if (offset !== 0) this.scene.time.now = raw - offset;
  }

  /** Count a skipped gameplay update so a slow frame still shows the freeze. */
  noteFrozenUpdate(): void {
    if (this.held) this.frozenUpdates += 1;
  }

  private hitStopAllowed(): boolean {
    if (!isHitStopEnabled(this.scene) || prefersReducedMotion()) return false;
    return true;
  }

  private fullFreezeAllowed(): boolean {
    // Callers already require hitStopAllowed(). E2E and Vitest stay unfrozen
    // unless the page opts in with hitStop=1.
    return !((isE2EEnabled() || inVitest()) && !hitStopOptIn());
  }

  private beforeUpdate(_time: number, delta = 0): void {
    if (!this.held) return;
    this.frozenAgeMs += Math.max(0, delta);
    const stop = this.stop;
    const elapsed = this.frozenAgeMs;
    const done =
      !stop ||
      !this.hitStopAllowed() ||
      (elapsed >= HIT_FEEL.hitStopMs && this.frozenUpdates > 0) ||
      elapsed >= 250;
    if (done) {
      this.releaseFreeze();
      this.stop = null;
    }
  }

  private holdFreeze(): void {
    const scene = this.scene;
    const tweens: TweenLike[] = [];
    for (const tween of scene.tweens.getTweens() as TweenLike[]) {
      if (tween.paused || tween.hitFeelLive) continue;
      const targets = tween.targets || [];
      const ui =
        targets.length > 0 &&
        targets.every(
          (t: unknown) => (t as { scrollFactorX?: number }).scrollFactorX === 0,
        );
      if (ui) continue;
      tween.pause();
      tweens.push(tween);
    }
    this.held = {
      clockPaused: scene.time.paused,
      physicsPaused: scene.physics.world.isPaused,
      animScale: scene.anims.globalTimeScale,
      tweens,
    };
    this.frozenUpdates = 0;
    this.frozenAgeMs = 0;
    scene.time.paused = true;
    scene.physics.world.pause();
    scene.anims.globalTimeScale = 0;
  }

  private releaseFreeze(): void {
    const held = this.held;
    if (!held) return;
    this.held = null;
    // The next update anchors frozenMs to the scene clock.
    const scene = this.scene;
    scene.time.paused = held.clockPaused;
    if (!held.physicsPaused) scene.physics.world.resume();
    scene.anims.globalTimeScale = held.animScale;
    for (const tween of held.tweens) {
      tween.resume();
    }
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
      this.hitStopAllowed() &&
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
    if (this.fullFreezeAllowed()) {
      this.holdAt = this.scene.time.now;
      this.holdFreeze();
    }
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
    this.releaseFreeze();
    this.stop = null;
    return null;
  }

  private beforeRender(): void {
    this.afterRender();
    const now = this.clock();
    if (prefersReducedMotion()) {
      this.releaseFreeze();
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
    this.releaseFreeze();
    this.stop = null;
  }

  destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clear();
    const events = this.scene.events;
    events.off("preupdate", this.beforeUpdate, this);
    events.off("prerender", this.beforeRender, this);
    setHitStopClockOffsetMs(this.scene.registry, 0);
    events.off("render", this.afterRender, this);
    events.off("pause", this.clear, this);
    events.off("sleep", this.clear, this);
    events.off("shutdown", this.destroy, this);
    events.off("destroy", this.destroy, this);
  }
}

function inVitest(): boolean {
  return typeof process !== "undefined" && process.env?.VITEST === "true";
}

function hitStopOptIn(): boolean {
  try {
    return new URLSearchParams(window.location.search).get("hitStop") === "1";
  } catch {
    return false;
  }
}
