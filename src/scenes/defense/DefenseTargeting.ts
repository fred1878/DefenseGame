import { playerTuning } from "../../config/player";
import Phaser from "phaser";
import type { AttackMode } from "../../config";
import type { EnemyInstance } from "../../entities/Enemy";
import type { Player } from "../../entities/Player";
import { FOCUS_SELECT_LOCK_MS } from "../../input/inputTuning";
import { defensePlayAreaLayout } from "../../ui/layout/screenLayout";
import type { SafeInsets } from "../../ui/layout/screenLayout";
import type { TargetIndicator } from "../../ui/hud/TargetIndicator";
import type { NavGrid } from "../../pathfinding/grid";
import { playerHasSight } from "./DefenseEnemyTargets";

export type DefenseTargetingHost = {
  scene: Phaser.Scene;
  registry: Phaser.Data.DataManager;
  scale: Phaser.Scale.ScaleManager;
  input: Phaser.Input.InputPlugin;
  player: Player;
  /** Nav grid (rocks + standing solids) for player sight; absent in tests. */
  navGrid?: (() => NavGrid) | undefined;
  /** Live list — DefenseScene may reassign `enemies` when culling dead units. */
  getEnemies: () => EnemyInstance[];
  targetIndicator: TargetIndicator;
  uiBlockers: Phaser.GameObjects.GameObject[];
  safe: SafeInsets;
  wu: (atDefault2x: number) => number;
};

/** Tap-to-focus, facing targets, and HUD hit tests. */
export class DefenseTargeting {
  focusEnemyId: string | null = null;
  focusSelectLockMs = 0;

  constructor(private readonly host: DefenseTargetingHost) {}

  resetForNewRun(): void {
    this.focusEnemyId = null;
    this.focusSelectLockMs = 0;
  }

  getEnemyById(id: string): EnemyInstance | undefined {
    return this.host.getEnemies().find((e) => e.id === id);
  }

  /** True when no rock or standing solid structure hides the enemy from the player. */
  canSeeEnemy(e: EnemyInstance): boolean {
    return playerHasSight(
      this.host.navGrid?.(),
      this.host.player.sprite.x,
      this.host.player.sprite.y,
      e.sprite.x,
      e.sprite.y,
    );
  }

  findEnemyNearWorldPoint(
    worldX: number,
    worldY: number,
  ): EnemyInstance | null {
    const r = this.host.wu(playerTuning().targetTapRadiusWu);
    let best: { e: EnemyInstance; d: number } | null = null;
    for (const e of this.host.getEnemies()) {
      if (!e.damageable.alive || !this.canSeeEnemy(e)) continue;
      const d = Phaser.Math.Distance.Between(
        worldX,
        worldY,
        e.sprite.x,
        e.sprite.y,
      );
      if (d > r) continue;
      if (!best || d < best.d) best = { e, d };
    }
    return best?.e ?? null;
  }

  trySelectEnemyAt(worldX: number, worldY: number): void {
    const pick = this.findEnemyNearWorldPoint(worldX, worldY);
    if (pick) {
      this.setFocusEnemy(pick.id);
      return;
    }
    this.setFocusEnemy(null);
  }

  setFocusEnemy(id: string | null): void {
    if (id) this.focusSelectLockMs = FOCUS_SELECT_LOCK_MS;
    this.focusEnemyId = id;
    if (!id) {
      this.host.targetIndicator.detach();
      return;
    }
    const enemy = this.getEnemyById(id);
    if (!enemy?.damageable.alive) {
      this.focusEnemyId = null;
      this.host.targetIndicator.detach();
      return;
    }
    this.host.targetIndicator.attachTo(enemy.sprite);
    this.host.targetIndicator.updateWorldPosition();
  }

  syncFocusTarget(): void {
    if (!this.focusEnemyId) return;
    const enemy = this.getEnemyById(this.focusEnemyId);
    if (!enemy?.damageable.alive) {
      this.setFocusEnemy(null);
      return;
    }
    this.host.targetIndicator.updateWorldPosition();
  }

  /** Selected enemy if alive; else nearest in range. Manual allows focus out of range for facing. */
  facingTarget(
    mode: AttackMode | "melee" | "ranged",
    manual: boolean,
  ): { x: number; y: number } | null {
    const strike: "melee" | "ranged" = mode === "auto" ? "ranged" : mode;
    const focused = this.focusedEnemyPosition(strike, manual);
    if (focused) return focused;
    return this.nearestEnemyForMode(strike);
  }

  private focusedEnemyPosition(
    mode: "melee" | "ranged",
    manual: boolean,
  ): { x: number; y: number } | null {
    if (!this.focusEnemyId) return null;
    const e = this.getEnemyById(this.focusEnemyId);
    if (!e?.damageable.alive) {
      this.setFocusEnemy(null);
      return null;
    }
    if (!this.canSeeEnemy(e)) return null;
    const px = this.host.player.sprite.x;
    const py = this.host.player.sprite.y;
    const d = Phaser.Math.Distance.Between(px, py, e.sprite.x, e.sprite.y);
    const maxR =
      mode === "melee"
        ? this.host.wu(playerTuning().autoAttackMeleeRange)
        : this.host.wu(playerTuning().autoAttackRangedRange);
    if (!manual && d > maxR) return null;
    return { x: e.sprite.x, y: e.sprite.y };
  }

  nearestEnemyForMode(
    mode: "melee" | "ranged",
  ): { x: number; y: number } | null {
    const px = this.host.player.sprite.x;
    const py = this.host.player.sprite.y;
    const maxR =
      mode === "melee"
        ? this.host.wu(playerTuning().autoAttackMeleeRange)
        : this.host.wu(playerTuning().autoAttackRangedRange);
    let best: { x: number; y: number; d: number } | null = null;
    for (const e of this.host.getEnemies()) {
      if (!e.damageable.alive || !this.canSeeEnemy(e)) continue;
      const d = Phaser.Math.Distance.Between(px, py, e.sprite.x, e.sprite.y);
      if (d > maxR) continue;
      if (!best || d < best.d) {
        best = { x: e.sprite.x, y: e.sprite.y, d };
      }
    }
    return best ? { x: best.x, y: best.y } : null;
  }

  /**
   * Enemy the hero's auto attack aims at: the focused enemy while it is in
   * range, else the nearest visible enemy in range. With nothing in range, a
   * visible manual focus still counts. Read-only and allocation-free.
   */
  currentTargetEnemy(): EnemyInstance | null {
    const { player } = this.host;
    const tuning = playerTuning();
    const melee = this.host.wu(tuning.autoAttackMeleeRange);
    let mode = player.mode;
    if (mode === "auto") {
      mode = this.nearestVisibleEnemy(melee) ? "melee" : "ranged";
    }
    const range =
      mode === "melee" ? melee : this.host.wu(tuning.autoAttackRangedRange);
    const focused = this.focusedEnemyForRing();
    if (focused) {
      const dx = focused.sprite.x - player.sprite.x;
      const dy = focused.sprite.y - player.sprite.y;
      if (Math.sqrt(dx * dx + dy * dy) <= range) return focused;
    }
    return this.nearestVisibleEnemy(range) ?? focused;
  }

  private focusedEnemyForRing(): EnemyInstance | null {
    const id = this.focusEnemyId;
    if (!id) return null;
    const enemies = this.host.getEnemies();
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i]!;
      if (e.id === id) {
        return e.damageable.alive && this.canSeeEnemy(e) ? e : null;
      }
    }
    return null;
  }

  private nearestVisibleEnemy(range: number): EnemyInstance | null {
    const px = this.host.player.sprite.x;
    const py = this.host.player.sprite.y;
    const enemies = this.host.getEnemies();
    let best: EnemyInstance | null = null;
    let bestD = Number.POSITIVE_INFINITY;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i]!;
      if (!e.damageable.alive) continue;
      const dx = e.sprite.x - px;
      const dy = e.sprite.y - py;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > range || d >= bestD) continue;
      if (!this.canSeeEnemy(e)) continue;
      best = e;
      bestD = d;
    }
    return best;
  }

  isPointerOverUi(pointer: Phaser.Input.Pointer): boolean {
    const playTop = defensePlayAreaLayout(
      this.host.scene,
      this.host.safe,
    ).topBandBottom;
    if (
      pointer.y < playTop &&
      pointer.x >= 0 &&
      pointer.x <= this.host.scale.width
    ) {
      return true;
    }
    const hits = this.host.input.hitTestPointer(pointer);
    for (const hit of hits) {
      if (this.host.uiBlockers.some((b) => this.isSameOrChild(hit, b)))
        return true;
    }
    return false;
  }

  private isSameOrChild(
    hit: Phaser.GameObjects.GameObject,
    blocker: Phaser.GameObjects.GameObject,
  ): boolean {
    if (hit === blocker) return true;
    if (blocker instanceof Phaser.GameObjects.Container) {
      if (blocker.list.includes(hit)) return true;
    }
    let node: Phaser.GameObjects.GameObject | null = hit;
    while (node) {
      if (node === blocker) return true;
      const parent: Phaser.GameObjects.Container | null =
        (
          node as Phaser.GameObjects.GameObject & {
            parentContainer?: Phaser.GameObjects.Container;
          }
        ).parentContainer ?? null;
      node = parent;
    }
    return false;
  }
}

/** Vitest-friendly geometry: enemy pick at a world point. */
export function findEnemyNearWorldPointPure(
  enemies: Array<{ id: string; x: number; y: number; alive: boolean }>,
  worldX: number,
  worldY: number,
  radius: number,
): string | null {
  let best: { id: string; d: number } | null = null;
  for (const e of enemies) {
    if (!e.alive) continue;
    const d = Phaser.Math.Distance.Between(worldX, worldY, e.x, e.y);
    if (d > radius) continue;
    if (!best || d < best.d) best = { id: e.id, d };
  }
  return best?.id ?? null;
}
