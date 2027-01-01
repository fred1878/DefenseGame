import type { MinimapStructure } from "../../ui/hud/defenseMinimap";
import { BAR_AMBER, drawDarkAgesBar } from "../../ui/hud/darkAgesBar";
import type Phaser from "phaser";
import {
  DEFENSE_RENDER_DEPTH,
  type DefenseObstacleRect,
  defenseHalfHeight,
} from "../../config";
import { propDepth } from "../../world/worldDepth";
import { debugInfiniteStructureHp } from "../../debug/debugCombat";
import {
  facingFrame,
  STRUCTURE_FX,
  STRUCTURE_FX_FRAMES,
  structureRowFrames,
  turretFacingRow,
} from "../../content/structureAssets";
import {
  applyStructureLook,
  createStructureArt,
  type StructureArt,
} from "../../world/structureArt";
import type { DamageType } from "../../combat/rules/DamageSystem";
import type { DamageDelivery } from "../../combat/rules/damageTypes";
import type { PlayerProjectile } from "../../entities/Projectile";
import type { StructureTypeId } from "../../structures/structureTypes";
import {
  blastVictims,
  type CombatTarget,
  kegBlastDamage,
  kegTriggered,
  structureArmed,
  tickSpikeTrap,
  tickTarPit,
  tickTurret,
  type TrapSinks,
  type TurretShot,
} from "../../structures/structureCombat";
import type { SaveGame } from "../../core/save/saveTypes";
import { getStructuresConfig } from "../../structures/structuresConfig";
import {
  isTurretType,
  levelStats,
  type PlacedStructure,
  type StructureLevelStats,
} from "../../structures/structureTypes";
import type { StructureEndState } from "../../structures/structureNightEnd";
import { resolveRunLayout } from "../../structures/layouts";
import type { DefenseRunSetup } from "./DefenseRunSetup";
import {
  createStructureRuntimes,
  damageStructureRuntime,
  type StructureRuntime,
  solidStructures,
  structureNavRects,
} from "../../structures/structureRuntime";
import { createDefenseObstacleCollider } from "../../world/defenseObstacleBlocker";
import {
  pointRectDistance,
  type NavGrid,
  type NavStructureRect,
} from "../../pathfinding/grid";
import {
  createNavBreach,
  hpBucket,
  type EnemyBreachInfo,
  type NavBreachField,
  type SapperTurretTarget,
} from "../../structures/breach";
import {
  isWallTileType,
  wallLinkMasks,
  wallTileKey,
} from "../../structures/wallConnections";
import { StructureWearViews } from "../../world/structureWearOverlay";

/** What traps and kegs need from the running night (wired by the scene). */
export type StructureCombatHost = {
  targets: () => readonly CombatTarget[];
  hurt: (
    targetId: string,
    amount: number,
    damageType: DamageType,
    delivery: DamageDelivery,
    /** The firing structure's type id, for the report's per-kind rows. */
    sourceId?: string,
  ) => void;
  slow: (targetId: string, slowFraction: number, durationMs: number) => void;
  wu: (atDefault2x: number) => number;
  /** Live player projectiles (a hero shot into a keg sets it off). */
  playerProjectiles: () => readonly PlayerProjectile[];
  /** An active hero melee swing reaches this circle. */
  heroSwingHits: (x: number, y: number, radius: number) => boolean;
  /** World y of the settlement wall (turret priority). */
  wallY: () => number;
  /** Launch a turret bolt (the scene owns projectile creation and pooling). */
  fireTurretShot: (uid: string, shot: TurretShot, rangePx: number) => void;
};

/** Ms one whole swing of a multi-frame attack sheet takes (cocked to rest). */
const ATTACK_SWING_MS = 320;

/** Time into a swing at which the arm is forward, the frame the bolt leaves on. */
function forwardMs(frames: number): number {
  return (ATTACK_SWING_MS * (frames - 1)) / frames;
}

type StructureEntry = {
  animMs: number;
  /** Attack-sheet clock of an animated turret, 0 at rest. */
  fireMs: number;
  /** Facing row the turret art shows (0 S, 1 E, 2 N, 3 W). */
  facingRow: number;
  runtime: StructureRuntime;
  art: StructureArt;
  collider: Phaser.GameObjects.Rectangle | null;
  blocker: DefenseObstacleRect | null;
  /** HP bar of a solid structure (shown once it is damaged). */
  bar: Phaser.GameObjects.Graphics | null;
  /** A hit flash is showing on the art (its tint wins over the wear tint). */
  flashing: boolean;
};

export type DefenseStructuresInput = {
  scene: Phaser.Scene;
  runtimes: StructureRuntime[];
  obstacleGroup: Phaser.Physics.Arcade.StaticGroup;
  /** The run's live blocker list: footprints are appended and spliced out in place. */
  obstacleBlockers: DefenseObstacleRect[];
  registerWorld: (go: Phaser.GameObjects.GameObject) => void;
  /** Breach cost-model input per enemy kind. */
  enemyBreachInfo: (defId: string) => EnemyBreachInfo;
  /** A solid structure fell: rebuild the nav grid and re-path (set by the scene). */
  onSolidDestroyed: (runtime: StructureRuntime) => void;
  /**
   * True only for the real campaign night: its end state (HP, charges, ruins,
   * wear) is written back to the save. Debug-mode copies never persist.
   */
  persists: boolean;
  /** HP a hit actually removed (night report telemetry). */
  onDamaged?: (amount: number, typeId: StructureTypeId) => void;
};

/** Night-time structures: art, Arcade colliders, HP. Pure rules live in `src/structures/`. */
export class DefenseStructures {
  readonly runtimes: StructureRuntime[];
  /** Whether the night-end state goes back to the saved base layout. */
  readonly persists: boolean;
  /** Solid runtimes in nav order (`breakId - 1`). */
  readonly solids: StructureRuntime[];
  private readonly entries = new Map<string, StructureEntry>();
  private readonly input: DefenseStructuresInput;
  /** Summed dps of enemies bashing each solid (nav order) as of the last `endTick`. */
  private attackers: number[];
  private attackersNext: number[];
  private readonly hpBuckets: number[];
  /** uid -> index into `solids` (nav order). */
  private readonly solidIndex: Map<string, number>;
  /** Wall link masks by tile (`wallTileKey`): which sides each wall joins. */
  private wallMasks = new Map<string, number>();
  /** Wear overlays and tints, and the spike warning hint. */
  private readonly wear: StructureWearViews;
  private field: NavBreachField | null = null;
  private combat: StructureCombatHost | null = null;

  constructor(input: DefenseStructuresInput) {
    this.input = input;
    this.runtimes = input.runtimes;
    this.persists = input.persists;
    this.solids = solidStructures(input.runtimes);
    this.attackers = this.solids.map(() => 0);
    this.attackersNext = this.solids.map(() => 0);
    this.hpBuckets = this.solids.map((r) => hpBucket(r.hp, r.hpMax));
    this.solidIndex = new Map(this.solids.map((r, i) => [r.uid, i]));
    this.wallMasks = this.computeWallMasks();
    this.wear = new StructureWearViews(input.scene, (go) =>
      input.registerWorld(go),
    );
    for (const runtime of this.runtimes) this.create(runtime);
    this.syncWear();
  }

  /** Redraw wear overlays, tints and spike hints from the current HP. */
  private syncWear(): void {
    this.wear.sync(
      this.runtimes.map((r) => ({
        uid: r.uid,
        typeId: r.typeId,
        hp: r.hp,
        hpMax: r.hpMax,
        solid: r.solid,
        alive: r.alive,
        ...(r.anchorUid === undefined ? {} : { anchorUid: r.anchorUid }),
      })),
      (uid) => this.entries.get(uid)?.art,
      (uid) => this.entries.get(uid)?.flashing === true,
    );
  }

  /** Link masks of the walls still standing (a fallen wall does not join). */
  private computeWallMasks(): Map<string, number> {
    return wallLinkMasks(this.runtimes.filter((r) => r.alive));
  }

  /** Sides this wall tile joins, `0` for a tile with no wall neighbours. */
  private wallMask(tileX: number, tileY: number): number {
    return this.wallMasks.get(wallTileKey(tileX, tileY)) ?? 0;
  }

  /** Standing structures for the minimap (ruins and destroyed ones are skipped). */
  minimapMarkers(): MinimapStructure[] {
    const out: MinimapStructure[] = [];
    for (const r of this.runtimes) {
      if (!r.alive) continue;
      const kind = isTurretType(r.typeId)
        ? "turret"
        : r.solid
          ? "wall"
          : "trap";
      out.push({ x: r.rect.x, y: r.rect.y, w: r.rect.w, h: r.rect.h, kind });
    }
    return out;
  }

  get(uid: string): StructureRuntime | undefined {
    return this.entries.get(uid)?.runtime;
  }

  /** Footprints for the nav grid (`null` for fallen solids keeps `breakId` indices stable). */
  navRects(): (NavStructureRect | null)[] {
    return structureNavRects(this.solids);
  }

  /** Living arrow turrets, ballistas and catapults in nav order (for sapper goals). */
  sapperTurretTargets(): readonly SapperTurretTarget[] {
    const out: SapperTurretTarget[] = [];
    this.solids.forEach((r, i) => {
      if (r.alive && isTurretType(r.typeId)) {
        out.push({ uid: r.uid, breakId: i + 1, rect: r.rect });
      }
    });
    return out;
  }

  /**
   * Breach cost source for a freshly built nav grid. Replaces the previous
   * field, so grids rebuilt after a structure falls never share cached costs.
   */
  createBreachField(): NavBreachField | undefined {
    if (this.solids.length === 0) return undefined;
    this.field = createNavBreach({
      cfg: getStructuresConfig().breach,
      structures: this.solids,
      attackersDps: () => this.attackers,
      infoFor: this.input.enemyBreachInfo,
    });
    return this.field;
  }

  /** Breach info (threshold, hit damage, dps) for an enemy kind. */
  breachInfo(defId: string): EnemyBreachInfo {
    return this.input.enemyBreachInfo(defId);
  }

  /** Start collecting attacker dps for the coming enemy tick. */
  beginTick(): void {
    this.attackersNext.fill(0);
  }

  /** An enemy is bashing a structure this tick (any phase of its attack cycle). */
  noteAttacker(uid: string, dps: number): void {
    const i = this.solidIndex.get(uid);
    if (i !== undefined) this.attackersNext[i]! += dps;
  }

  /** Publish attacker dps; costs rebuild only when a structure's rounded attacker dps changed. */
  endTick(): void {
    let changed = false;
    for (let i = 0; i < this.attackers.length; i++) {
      if (
        Math.round(this.attackers[i]!) !== Math.round(this.attackersNext[i]!)
      ) {
        changed = true;
      }
    }
    const prev = this.attackers;
    this.attackers = this.attackersNext;
    this.attackersNext = prev;
    if (changed) this.field?.invalidate();
  }

  /** Give traps and kegs access to enemies, damage and the hero's shots. */
  attachCombat(host: StructureCombatHost): void {
    this.combat = host;
  }

  /** Per-frame trap, tar pit and keg logic (no-op until combat is attached). */
  tickEffects(dtMs: number): void {
    const host = this.combat;
    if (!host) return;
    const cfg = getStructuresConfig();
    const targets = host.targets();
    for (const entry of this.entries.values()) {
      const r = entry.runtime;
      const sinks: TrapSinks = {
        hurt: (id, amount, delivery) =>
          host.hurt(id, amount, "impact", delivery, r.typeId),
        slow: (id, pct, ms) => host.slow(id, pct, ms),
      };
      const stats = levelStats(cfg.types[r.typeId], r.level);
      if (r.typeId === "spike_trap") {
        this.tickSpike(entry, stats, targets, dtMs, sinks);
      } else if (r.typeId === "tar_pit") {
        tickTarPit(r, stats, targets, dtMs, sinks);
        this.refreshSpent(entry);
      } else if (isTurretType(r.typeId)) {
        this.tickShooter(entry, stats, targets, dtMs, host);
      } else if (r.typeId === "powder_keg" && structureArmed(r)) {
        this.tickKeg(entry, stats, targets, host);
      }
    }
  }

  private tickSpike(
    entry: StructureEntry,
    stats: StructureLevelStats,
    targets: readonly CombatTarget[],
    dtMs: number,
    sinks: TrapSinks,
  ): void {
    if (tickSpikeTrap(entry.runtime, stats, targets, dtMs, sinks) > 0) {
      entry.animMs = 1;
      this.spawnSparks(entry.runtime);
    }
    this.animateSpikes(entry, dtMs);
    this.refreshSpent(entry);
    this.wear.followFrames();
  }

  private tickShooter(
    entry: StructureEntry,
    stats: StructureLevelStats,
    targets: readonly CombatTarget[],
    dtMs: number,
    host: StructureCombatHost,
  ): void {
    const r = entry.runtime;
    const rangePx = host.wu(stats.rangeWu ?? 260);
    const aim: { angle: number | null } = { angle: null };
    const shot = tickTurret(
      r,
      stats,
      targets,
      dtMs,
      {
        rangePx,
        minRangePx: host.wu(stats.minRangeWu ?? 0),
        wallY: host.wallY(),
      },
      aim,
    );
    if (aim.angle !== null) this.faceTurret(entry, aim.angle);
    const frames = this.swingFrames(entry);
    if (shot) {
      if (frames > 1 && entry.fireMs <= 0) {
        // Ready, but no wind-up ran (the first shot of a night, or a target that
        // showed up after the reload ended). Start one now and take the shot
        // when the arm is forward, instead of snapping the art there.
        entry.fireMs = 1;
        r.timerMs = forwardMs(frames);
      } else {
        host.fireTurretShot(r.uid, shot, rangePx);
      }
    } else if (
      frames > 1 &&
      aim.angle !== null &&
      r.timerMs <= forwardMs(frames)
    ) {
      // A target is in the ring and the reload is nearly done: wind up now, so
      // the arm reaches forward on the tick the reload ends.
      if (entry.fireMs <= 0) entry.fireMs = 1;
    }
    this.animateAttack(entry, dtMs, frames);
    this.wear.followFrames();
  }

  private tickKeg(
    entry: StructureEntry,
    stats: StructureLevelStats,
    targets: readonly CombatTarget[],
    host: StructureCombatHost,
  ): void {
    const r = entry.runtime;
    const byHero = this.heroTouchesKeg(entry, host);
    if (!byHero && !kegTriggered(r, host.wu(stats.triggerWu ?? 40), targets)) {
      return;
    }
    const mul = getStructuresConfig().types.powder_keg.heroDetonateMul ?? 1;
    this.blast(r, byHero ? mul : 1);
    this.destroyEntry(entry);
  }

  /**
   * Turn the turret art to the nearest of its four facings, by swapping to the
   * facing row its sheet carries. The siege engines carry four drawings now
   * (south, east, north, west), so they swap rows like the rest.
   */
  private faceTurret(entry: StructureEntry, angleRad: number): void {
    if (!entry.runtime.alive || !("setFrame" in entry.art)) return;
    const row = turretFacingRow(angleRad);
    entry.facingRow = row;
    // The swing owns the frame until it finishes.
    if (entry.fireMs > 0) return;
    const frame = facingFrame(entry.art.texture.key, row);
    if (Number(entry.art.frame.name) !== frame) entry.art.setFrame(frame);
  }

  /** Frames in each facing row of the turret's art (1 for a still sheet). */
  private swingFrames(entry: StructureEntry): number {
    return "setFrame" in entry.art
      ? structureRowFrames(entry.art.texture.key)
      : 1;
  }

  /**
   * Step an attack sheet from the cocked frame to the arm-forward one and back,
   * snapped to rest when the swing ends. Nothing runs while `fireMs` is 0, so a
   * still turret sheet and an idle turret are no-ops.
   */
  private animateAttack(
    entry: StructureEntry,
    dtMs: number,
    frames: number,
  ): void {
    if (entry.fireMs <= 0 || !("setFrame" in entry.art)) return;
    const key = entry.art.texture.key;
    entry.fireMs += dtMs;
    if (entry.fireMs >= ATTACK_SWING_MS) {
      entry.fireMs = 0;
      entry.art.setFrame(facingFrame(key, entry.facingRow));
      return;
    }
    const step = Math.floor((entry.fireMs / ATTACK_SWING_MS) * frames);
    entry.art.setFrame(facingFrame(key, entry.facingRow, step));
  }

  private heroTouchesKeg(
    entry: StructureEntry,
    host: StructureCombatHost,
  ): boolean {
    const { rect } = entry.runtime;
    for (const p of host.playerProjectiles()) {
      if (p.sourceEnemyId || p.sourceStructureId) continue;
      if (
        Math.abs(p.sprite.x - rect.x) <= rect.w / 2 &&
        Math.abs(p.sprite.y - rect.y) <= rect.h / 2
      ) {
        p.traveled = p.maxTravel; // the shot is spent on the keg
        return true;
      }
    }
    return host.heroSwingHits(rect.x, rect.y, rect.w / 2);
  }

  /** Keg explosion: area damage, chain reaction, art. Does not remove the keg. */
  private blast(r: StructureRuntime, mul: number): void {
    const host = this.combat;
    if (!host || (r.charges ?? 0) <= 0) return;
    r.charges = 0;
    const cfg = getStructuresConfig();
    const stats = levelStats(cfg.types.powder_keg, r.level);
    const radius = host.wu(stats.radiusWu ?? 80);
    const damage = kegBlastDamage(stats, mul, mul > 1);
    for (const id of blastVictims(r.rect.x, r.rect.y, radius, host.targets())) {
      host.hurt(id, damage, "fire", "blast", r.typeId);
    }
    this.spawnExplosion(r.rect.x, r.rect.y, radius);
    for (const other of this.runtimes) {
      if (other === r || other.typeId !== "powder_keg") continue;
      if (!structureArmed(other)) continue;
      if (
        Math.hypot(other.rect.x - r.rect.x, other.rect.y - r.rect.y) > radius
      ) {
        continue;
      }
      const entry = this.entries.get(other.uid);
      if (!entry) continue;
      this.blast(other, 1);
      this.destroyEntry(entry);
    }
  }

  /** Remove a structure outright (consumed keg): same path as being broken. */
  private destroyEntry(entry: StructureEntry): void {
    const { runtime } = entry;
    if (!runtime.alive && !entry.collider) return;
    runtime.hp = 0;
    runtime.alive = false;
    const i = this.solidIndex.get(runtime.uid);
    if (i !== undefined) {
      this.hpBuckets[i] = hpBucket(0, runtime.hpMax);
      this.field?.invalidate();
    }
    this.onDestroyed(entry);
  }

  private animateSpikes(entry: StructureEntry, dtMs: number): void {
    if (entry.animMs <= 0 || !("setFrame" in entry.art)) return;
    entry.animMs += dtMs;
    const total = 420;
    if (entry.animMs >= total) {
      entry.animMs = 0;
      entry.art.setFrame(0);
      return;
    }
    const frame = Math.min(
      STRUCTURE_FX_FRAMES.spike - 1,
      Math.floor((entry.animMs / total) * STRUCTURE_FX_FRAMES.spike),
    );
    entry.art.setFrame(frame);
  }

  /** Dim traps and pits that ran out of charges. */
  private refreshSpent(entry: StructureEntry): void {
    const spent =
      entry.runtime.charges !== undefined && entry.runtime.charges <= 0;
    entry.art.setAlpha(spent ? 0.4 : 1);
    // A spent piece is now see-through, so its band changes with its alpha.
    this.refreshDepth(entry);
  }

  private spawnSparks(r: StructureRuntime): void {
    this.playFx(
      STRUCTURE_FX.sparks,
      STRUCTURE_FX_FRAMES.sparks,
      r.rect.x,
      r.rect.y,
      r.rect.w,
      360,
    );
  }

  /** Dust and smoke where a wall, turret or trap gives way. */
  private spawnSmoke(r: StructureRuntime): void {
    this.playFx(
      STRUCTURE_FX.smoke,
      STRUCTURE_FX_FRAMES.smoke,
      r.rect.x,
      r.rect.y - r.rect.h * 0.1,
      Math.max(r.rect.w, r.rect.h) * 1.4,
      900,
    );
  }

  private spawnExplosion(x: number, y: number, radiusPx: number): void {
    this.playFx(
      STRUCTURE_FX.explosion,
      STRUCTURE_FX_FRAMES.explosion,
      x,
      y,
      radiusPx * 2.2,
      600,
    );
    this.playFx(
      STRUCTURE_FX.fire,
      STRUCTURE_FX_FRAMES.fire,
      x,
      y,
      radiusPx * 0.9,
      700,
    );
  }

  /** One-shot sheet animation at a world position, removed when it ends. */
  private playFx(
    key: string,
    frames: number,
    x: number,
    y: number,
    sizePx: number,
    durationMs: number,
  ): void {
    const { scene } = this.input;
    if (!scene.textures.exists(key)) return;
    const animKey = `${key}_once`;
    if (!scene.anims.exists(animKey)) {
      scene.anims.create({
        key: animKey,
        frames: scene.anims.generateFrameNumbers(key, {
          start: 0,
          end: frames - 1,
        }),
        frameRate: Math.round((frames * 1000) / durationMs),
        repeat: 0,
      });
    }
    const sprite = scene.add
      .sprite(x, y, key)
      .setDisplaySize(sizePx, sizePx)
      .setDepth(DEFENSE_RENDER_DEPTH.structure + 1);
    this.input.registerWorld(sprite);
    sprite.play(animKey);
    sprite.once("animationcomplete", () => sprite.destroy());
  }

  /** Final HP / charges / alive flag of every structure (index order of the saved layout). */
  endStates(): StructureEndState[] {
    return this.runtimes.map((r) => ({
      uid: r.uid,
      hp: r.hp,
      charges: r.charges,
      alive: r.alive,
    }));
  }

  /**
   * Standing solid structure whose footprint cells include a grid cell. Used
   * for enemy shots: the first solid cell a shot enters names what it hit.
   * Among overlapping footprints the nearest to the hit point wins.
   */
  private solidAtCell(
    grid: NavGrid,
    col: number,
    row: number,
    x: number,
    y: number,
  ): StructureRuntime | undefined {
    let best: StructureRuntime | undefined;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const r of this.solids) {
      if (!r.alive) continue;
      const { rect } = r;
      const c0 = Math.floor((rect.x - rect.w / 2 - grid.minX) / grid.cellSize);
      const c1 = Math.floor((rect.x + rect.w / 2 - grid.minX) / grid.cellSize);
      const r0 = Math.floor((rect.y - rect.h / 2 - grid.minY) / grid.cellSize);
      const r1 = Math.floor((rect.y + rect.h / 2 - grid.minY) / grid.cellSize);
      if (col < c0 || col > c1 || row < r0 || row > r1) continue;
      const d = pointRectDistance(x, y, rect);
      if (d < bestDist) {
        bestDist = d;
        best = r;
      }
    }
    return best;
  }

  /**
   * An enemy shot stopped in a solid grid cell: hurt the structure that owns
   * the cell. False when the cell is rock or empty.
   */
  damageSolidInCell(
    grid: NavGrid,
    col: number,
    row: number,
    x: number,
    y: number,
    amount: number,
  ): boolean {
    const solid = this.solidAtCell(grid, col, row, x, y);
    if (!solid) return false;
    this.damage(solid.uid, amount);
    return true;
  }

  /** Damage a structure; true when it was destroyed by this hit. */
  damage(uid: string, amount: number): boolean {
    const entry = this.entries.get(uid);
    if (!entry) return false;
    // Debug cheat: a building holds its HP and nothing can break it.
    if (debugInfiniteStructureHp(this.input.scene.registry)) return false;
    const { runtime } = entry;
    const hpBefore = runtime.hp;
    const destroyed = damageStructureRuntime(runtime, amount);
    if (runtime.hp < hpBefore) {
      this.input.onDamaged?.(hpBefore - runtime.hp, runtime.typeId);
    }
    const solidIndex = this.solidIndex.get(runtime.uid);
    if (solidIndex !== undefined) {
      const bucket = hpBucket(runtime.hp, runtime.hpMax);
      if (bucket !== this.hpBuckets[solidIndex]) {
        this.hpBuckets[solidIndex] = bucket;
        this.field?.invalidate();
      }
    }
    if (destroyed) {
      this.onDestroyed(entry);
    } else if (runtime.alive) {
      this.refreshArt(entry);
      this.flash(entry);
      this.drawBar(entry);
    }
    return destroyed;
  }

  private create(runtime: StructureRuntime): void {
    const { scene } = this.input;
    const { rect } = runtime;
    // The depth comes from the art's own foot in `refreshDepth` below.
    const art = createStructureArt(
      scene,
      rect,
      runtime.typeId,
      runtime.level,
      this.wallMask(runtime.tileX, runtime.tileY),
    );
    this.input.registerWorld(art);
    const entry: StructureEntry = {
      animMs: 0,
      fireMs: 0,
      facingRow: 0,
      runtime,
      art,
      collider: null,
      blocker: null,
      bar: null,
      flashing: false,
    };
    this.entries.set(runtime.uid, entry);

    if (!runtime.alive) {
      this.showRuin(entry);
      return;
    }
    if (runtime.solid) {
      const blocker: DefenseObstacleRect = { ...rect };
      const collider = createDefenseObstacleCollider(
        scene,
        blocker,
        DEFENSE_RENDER_DEPTH.structure - 1,
      );
      this.input.registerWorld(collider);
      this.input.obstacleGroup.add(collider);
      this.input.obstacleBlockers.push(blocker);
      entry.collider = collider;
      entry.blocker = blocker;
    }
    this.refreshArt(entry);
    this.drawBar(entry);
  }

  /** HP bar above a damaged solid structure; hidden at full HP and once it falls. */
  private drawBar(entry: StructureEntry): void {
    const { runtime } = entry;
    if (!runtime.solid || !runtime.alive || runtime.hp >= runtime.hpMax) {
      entry.bar?.setVisible(false);
      return;
    }
    const { scene } = this.input;
    if (!entry.bar) {
      entry.bar = scene.add
        .graphics()
        .setDepth(DEFENSE_RENDER_DEPTH.structure + 1);
      this.input.registerWorld(entry.bar);
    }
    const w = Math.round(runtime.rect.w * 0.8);
    const h = 8;
    const x0 = Math.round(runtime.rect.x - w / 2);
    const y0 = Math.round(runtime.rect.y - runtime.rect.h / 2 - h - 3);
    drawDarkAgesBar(
      entry.bar,
      x0,
      y0,
      w,
      h,
      runtime.hp / runtime.hpMax,
      BAR_AMBER,
    );
    entry.bar.setVisible(true);
  }

  /** Texture (cracked palisade below half HP, ruin) and tier tint for the current state. */
  private refreshArt(entry: StructureEntry): void {
    const { runtime } = entry;
    applyStructureLook(this.input.scene, entry.art, {
      typeId: runtime.typeId,
      level: runtime.level,
      hp: runtime.hp,
      hpMax: runtime.hpMax,
      ruined: !runtime.alive,
      connections: this.wallMask(runtime.tileX, runtime.tileY),
    });
    this.refreshDepth(entry);
    this.syncWear();
  }

  /**
   * Draw order of a structure's art. A solid structure takes its depth from the
   * foot of its art (see `worldDepth`), so it joins the field's foot-y band with
   * the bodies: a body south of it draws in front, a body north of it behind.
   * Three cases leave the band: a floor structure (trap, tar pit) lies flat and
   * stays under every body; a see-through piece (a spent trap, a displaced
   * sprite) drops under the bodies so it cannot hide one; a ruin takes the floor
   * layer.
   */
  private refreshDepth(entry: StructureEntry): void {
    const { runtime } = entry;
    if (!runtime.solid || !runtime.alive) {
      entry.art.setDepth(DEFENSE_RENDER_DEPTH.structureFloor);
      return;
    }
    const { registry } = this.input.scene;
    entry.art.setDepth(propDepth(entry.art, defenseHalfHeight(registry)));
  }

  /**
   * A palisade fell: the walls it used to join lose that arm, so re-derive the
   * masks and redraw every standing wall (a no-op texture-wise for the tiles
   * whose links did not change).
   */
  private syncWallConnections(): void {
    this.wallMasks = this.computeWallMasks();
    for (const entry of this.entries.values()) {
      if (entry.runtime.alive && isWallTileType(entry.runtime.typeId)) {
        this.refreshArt(entry);
      }
    }
  }

  private flash(entry: StructureEntry): void {
    const { art } = entry;
    if (!("setTint" in art)) return;
    entry.flashing = true;
    art.setTint(0xffb0a0);
    this.input.scene.time.delayedCall(70, () => {
      // Destroyed meanwhile: the art is the ruin now and keeps no tint.
      entry.flashing = false;
      if (!art.active || !entry.runtime.alive) return;
      this.refreshArt(entry);
    });
  }

  private showRuin(entry: StructureEntry): void {
    entry.bar?.setVisible(false);
    // `refreshArt` puts a ruin on the floor layer.
    this.refreshArt(entry);
  }

  private onDestroyed(entry: StructureEntry): void {
    const { obstacleGroup, obstacleBlockers, onSolidDestroyed } = this.input;
    if (entry.collider) {
      obstacleGroup.remove(entry.collider, true, true);
      entry.collider = null;
    }
    if (entry.blocker) {
      const i = obstacleBlockers.indexOf(entry.blocker);
      if (i >= 0) obstacleBlockers.splice(i, 1);
      entry.blocker = null;
    }
    this.showRuin(entry);
    // A keg broken by enemies still goes off (a no-op once already spent).
    if (entry.runtime.typeId === "powder_keg") this.blast(entry.runtime, 1);
    else this.spawnSmoke(entry.runtime);
    if (isWallTileType(entry.runtime.typeId)) this.syncWallConnections();
    if (entry.runtime.solid) {
      onSolidDestroyed(entry.runtime);
      this.breakMountedSpikes(entry.runtime.uid);
    }
  }

  /**
   * A solid structure fell: the spike traps mounted on it break with it. They
   * become ruins (smoke puff), so the night end saves them as ruins.
   */
  private breakMountedSpikes(anchorUid: string): void {
    for (const r of this.runtimes) {
      if (r.typeId !== "spike_trap" || r.anchorUid !== anchorUid || !r.alive) {
        continue;
      }
      const spike = this.entries.get(r.uid)!;
      r.alive = false;
      r.hp = 0;
      this.showRuin(spike);
      this.spawnSmoke(r);
    }
  }
}

export type RunStructuresInput = Omit<
  DefenseStructuresInput,
  "runtimes" | "persists"
> & {
  save: SaveGame;
  setup: Pick<
    DefenseRunSetup,
    "endless" | "wavePlanner" | "layout" | "reverseSiege"
  >;
};

/** Structures a run starts with: the saved base layout on a campaign night. */
export function placedStructuresForRun(
  setup: Pick<
    DefenseRunSetup,
    "endless" | "wavePlanner" | "layout" | "reverseSiege"
  >,
  save: SaveGame,
): readonly PlacedStructure[] {
  // Town-street reverse siege is an open market, not the night fort.
  if (setup.reverseSiege) return [];
  if (setup.endless || setup.wavePlanner) {
    // Debug modes: the chosen layout as a throw-away full-HP copy (never persisted).
    return resolveRunLayout(getStructuresConfig(), save, setup.layout)
      .structures;
  }
  return save.defense.structures;
}

/** Only the real campaign night writes structure state back to the save. */
export function structuresPersist(
  setup: Pick<DefenseRunSetup, "endless" | "wavePlanner" | "reverseSiege">,
): boolean {
  return !setup.endless && !setup.wavePlanner && !setup.reverseSiege;
}

/** Create the run's structures, or null when there are none. */
export function createRunStructures(
  input: RunStructuresInput,
): DefenseStructures | null {
  const placed = placedStructuresForRun(input.setup, input.save);
  if (placed.length === 0) return null;
  const runtimes = createStructureRuntimes(
    getStructuresConfig(),
    placed,
    input.scene.registry,
  );
  return new DefenseStructures({
    ...input,
    runtimes,
    persists: structuresPersist(input.setup),
  });
}
