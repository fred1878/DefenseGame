import type { MinimapStructure } from "../../ui/hud/defenseMinimap";
import { BAR_AMBER, drawDarkAgesBar } from "../../ui/hud/darkAgesBar";
import type Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH, type DefenseObstacleRect } from "../../config";
import {
  STRUCTURE_FX,
  STRUCTURE_FX_FRAMES,
  STRUCTURE_TEXTURE,
  structureArtKey,
  turretFacingRow,
  structureBodyTexture,
  structureTierTint,
} from "../../content/structureAssets";
import type { DamageFlavor } from "../../combat/rules/DamageSystem";
import type { PlayerProjectile } from "../../entities/Projectile";
import {
  blastVictims,
  type CombatTarget,
  kegBlastDamage,
  kegTriggered,
  levelStats,
  structureArmed,
  tickSpikeTrap,
  tickTarPit,
  tickTurret,
  type TrapSinks,
  type TurretShot,
} from "../../structures/structureCombat";
import type { SaveGame } from "../../core/save/saveTypes";
import {
  getStructuresConfig,
  hasStructuresConfig,
} from "../../structures/structuresConfig";
import type {
  PlacedStructure,
  StructureLevelStats,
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
import type { NavStructureRect } from "../../pathfinding/grid";
import {
  createNavBreach,
  hpBucket,
  type EnemyBreachInfo,
  type NavBreachField,
} from "../../structures/breach";

/** What traps and kegs need from the running night (wired by the scene). */
export type StructureCombatHost = {
  targets: () => readonly CombatTarget[];
  hurt: (targetId: string, amount: number, flavor: DamageFlavor) => void;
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

type StructureEntry = {
  animMs: number;
  runtime: StructureRuntime;
  art: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle;
  collider: Phaser.GameObjects.Rectangle | null;
  blocker: DefenseObstacleRect | null;
  /** HP bar of a solid structure (shown once it is damaged). */
  bar: Phaser.GameObjects.Graphics | null;
};

export type DefenseStructuresInput = {
  scene: Phaser.Scene;
  runtimes: StructureRuntime[];
  obstacleGroup: Phaser.Physics.Arcade.StaticGroup;
  /** The run's live blocker list: footprints are appended and spliced out in place. */
  obstacleBlockers: DefenseObstacleRect[];
  registerWorld: (go: Phaser.GameObjects.GameObject) => void;
  /** Breach cost-model input per enemy kind (undefined: the kind never breaches). */
  enemyBreachInfo: (defId: string) => EnemyBreachInfo | undefined;
  /** A solid structure fell: rebuild the nav grid and re-path (set by the scene). */
  onSolidDestroyed: (runtime: StructureRuntime) => void;
  /**
   * True only for the real campaign night: its end state (HP, charges, ruins,
   * wear) is written back to the save. Debug-mode copies never persist.
   */
  persists: boolean;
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
    for (const runtime of this.runtimes) this.create(runtime);
  }

  /** Standing structures for the minimap (ruins and destroyed ones are skipped). */
  minimapMarkers(): MinimapStructure[] {
    const out: MinimapStructure[] = [];
    for (const r of this.runtimes) {
      if (!r.alive) continue;
      const kind =
        r.typeId === "arrow_turret" || r.typeId === "ballista"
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

  /**
   * Breach cost source for a freshly built nav grid. Replaces the previous
   * field, so grids rebuilt after a structure falls never share cached costs.
   */
  createBreachField(): NavBreachField | undefined {
    if (this.solids.length === 0 || !hasStructuresConfig()) return undefined;
    this.field = createNavBreach({
      cfg: getStructuresConfig().breach,
      structures: this.solids,
      attackersDps: () => this.attackers,
      infoFor: this.input.enemyBreachInfo,
    });
    return this.field;
  }

  /** Breach info (threshold, hit damage, dps) for an enemy kind. */
  breachInfo(defId: string): EnemyBreachInfo | undefined {
    return this.input.enemyBreachInfo(defId);
  }

  /** Start collecting attacker dps for the coming enemy tick. */
  beginTick(): void {
    this.attackersNext.fill(0);
  }

  /** An enemy is mid-swing on a structure this tick. */
  noteAttacker(uid: string, dps: number): void {
    const i = this.solids.findIndex((s) => s.uid === uid);
    if (i >= 0) this.attackersNext[i]! += dps;
  }

  /** Publish attacker dps; costs rebuild only when a count really changed. */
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
    const sinks: TrapSinks = {
      hurt: (id, amount) => host.hurt(id, amount, "physical"),
      slow: (id, pct, ms) => host.slow(id, pct, ms),
    };
    for (const entry of this.entries.values()) {
      const r = entry.runtime;
      const stats = levelStats(r, cfg.types[r.typeId].levels);
      if (!stats) continue;
      if (r.typeId === "spike_trap") {
        this.tickSpike(entry, stats, targets, dtMs, sinks);
      } else if (r.typeId === "tar_pit") {
        tickTarPit(r, stats, targets, dtMs, sinks);
        this.refreshSpent(entry);
      } else if (r.typeId === "arrow_turret" || r.typeId === "ballista") {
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
    if (shot) host.fireTurretShot(r.uid, shot, rangePx);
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

  /** Turn the turret art to the nearest of its four facings. */
  private faceTurret(entry: StructureEntry, angleRad: number): void {
    if (!entry.runtime.alive || !("setFrame" in entry.art)) return;
    const row = turretFacingRow(angleRad);
    if (String(entry.art.frame.name) !== String(row)) entry.art.setFrame(row);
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
    const stats = levelStats(r, cfg.types.powder_keg.levels);
    if (!stats) return;
    const radius = host.wu(stats.radiusWu ?? 80);
    const damage = kegBlastDamage(stats, mul, mul > 1);
    for (const id of blastVictims(r.rect.x, r.rect.y, radius, host.targets())) {
      host.hurt(id, damage, "fire");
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
    const i = this.solids.indexOf(runtime);
    if (i >= 0) {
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

  /** Damage a structure; true when it was destroyed by this hit. */
  damage(uid: string, amount: number): boolean {
    const entry = this.entries.get(uid);
    if (!entry) return false;
    const { runtime } = entry;
    const destroyed = damageStructureRuntime(runtime, amount);
    const solidIndex = runtime.solid ? this.solids.indexOf(runtime) : -1;
    if (solidIndex >= 0) {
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
    const key = structureBodyTexture(runtime.typeId, runtime.level);
    const depth = runtime.solid
      ? DEFENSE_RENDER_DEPTH.structure
      : DEFENSE_RENDER_DEPTH.structureFloor;
    let art: StructureEntry["art"];
    if (key && scene.textures.exists(key)) {
      art = scene.add.image(rect.x, rect.y, key).setDisplaySize(rect.w, rect.h);
    } else {
      // Placeholder until the type's art lands (or in tests without textures).
      art = scene.add.rectangle(rect.x, rect.y, rect.w, rect.h, 0x6b4f2a);
      art.setStrokeStyle(2, 0x2a1d0e);
    }
    art.setDepth(depth);
    this.applyTierTint(art, runtime);
    this.input.registerWorld(art);
    const entry: StructureEntry = {
      animMs: 0,
      runtime,
      art,
      collider: null,
      blocker: null,
      bar: null,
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

  private applyTierTint(
    art: StructureEntry["art"],
    runtime: StructureRuntime,
  ): void {
    const tint = structureTierTint(runtime.typeId, runtime.level);
    if (tint !== null && "setTint" in art) art.setTint(tint);
  }

  /** Swap to the cracked sprite once a palisade is below half HP. */
  private refreshArt(entry: StructureEntry): void {
    const { runtime, art } = entry;
    if (!("setTexture" in art)) return;
    const key = structureArtKey({
      typeId: runtime.typeId,
      level: runtime.level,
      hp: runtime.hp,
      hpMax: runtime.hpMax,
      ruined: false,
    });
    if (
      key &&
      art.texture.key !== key &&
      this.input.scene.textures.exists(key)
    ) {
      art.setTexture(key);
    }
  }

  private flash(entry: StructureEntry): void {
    const { art } = entry;
    if (!("setTint" in art)) return;
    art.setTint(0xffb0a0);
    this.input.scene.time.delayedCall(70, () => {
      if (!art.active) return;
      art.clearTint();
      this.applyTierTint(art, entry.runtime);
    });
  }

  private showRuin(entry: StructureEntry): void {
    entry.bar?.setVisible(false);
    const { scene } = this.input;
    const { art } = entry;
    art.setDepth(DEFENSE_RENDER_DEPTH.structureFloor);
    if ("setTexture" in art && scene.textures.exists(STRUCTURE_TEXTURE.ruin)) {
      art.setTexture(STRUCTURE_TEXTURE.ruin);
      art.clearTint();
    } else {
      art.setAlpha(0.35);
    }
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
    if (entry.runtime.solid) onSolidDestroyed(entry.runtime);
  }
}

export type RunStructuresInput = Omit<
  DefenseStructuresInput,
  "runtimes" | "persists"
> & {
  save: SaveGame;
  setup: Pick<DefenseRunSetup, "endless" | "wavePlanner" | "layout">;
};

/** Structures a run starts with: the saved base layout on a campaign night. */
export function placedStructuresForRun(
  setup: Pick<DefenseRunSetup, "endless" | "wavePlanner" | "layout">,
  save: SaveGame,
): readonly PlacedStructure[] {
  if (setup.endless || setup.wavePlanner) {
    if (!hasStructuresConfig()) return [];
    // Debug modes: the chosen layout as a throw-away full-HP copy (never persisted).
    return resolveRunLayout(getStructuresConfig(), save, setup.layout)
      .structures;
  }
  return save.defense.structures;
}

/** Only the real campaign night writes structure state back to the save. */
export function structuresPersist(
  setup: Pick<DefenseRunSetup, "endless" | "wavePlanner">,
): boolean {
  return !setup.endless && !setup.wavePlanner;
}

/** Create the run's structures, or null when there are none (or no config). */
export function createRunStructures(
  input: RunStructuresInput,
): DefenseStructures | null {
  const placed = placedStructuresForRun(input.setup, input.save);
  if (placed.length === 0 || !hasStructuresConfig()) return null;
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
