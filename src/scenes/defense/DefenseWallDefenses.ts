import type Phaser from "phaser";
import {
  defenseFieldTiles,
  defenseGateSpan,
  defenseGroundTileStep,
  defenseHalfHeight,
  defenseHalfWidth,
  defenseMapArt,
  defenseWallBandLayout,
  defenseWallFieldSign,
  defenseWallFootY,
  northWallAttackY,
} from "../../config/defense";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import { gameplayRandom } from "../../core/rng";
import { wallMeleeApproachStandoffWu } from "../../core/enemyTuning";
import { applyDamage, structureHit } from "../../combat/rules/DamageSystem";
import { applyEnemyKnockbackFrom } from "../../combat/rules/enemyKnockback";
import type { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import type { EnemyInstance } from "../../entities/Enemy";
import type {
  WallDefenseId,
  WallDefenseTier,
} from "../../wallDefenses/wallDefenseTypes";
import { getWallDefensesConfig } from "../../wallDefenses/wallDefensesConfig";
import {
  activeWallDefensesAtLevel,
  type WallDefenseChoices,
} from "../../systems/wallDefenses";
import { scorchedGroundRoadCells } from "../../content/scorchedGroundAssets";
import { wallSentryTierForWallLevel } from "../../content/wallSentryAssets";
import { pitchSpoutsTierForWallLevel } from "../../content/pitchSpoutsAssets";
import { wallScorpionTierForWallLevel } from "../../content/wallScorpionAssets";
import { playWallDefenseSfx } from "../../audio/wallDefenseSfx";
import {
  wallDefenseSlotDepth,
  wallDefenseSlotPlacements,
  type WallDefenseSlotKind,
} from "./WallDefenseSlots";
import { BeaconFlareSprites } from "./BeaconFlareSprites";
import { PitchSpoutSprites } from "./PitchSpoutSprites";
import { RallyingCrySprites } from "./RallyingCrySprites";
import { ScorchedGroundSprites } from "./ScorchedGroundSprites";
import { WallScorpionSprites } from "./WallScorpionSprites";
import { WallSentrySprites } from "./WallSentrySprites";
import { WardStoneSprites } from "./WardStoneSprites";
import { WitchfireBrazierSprites } from "./WitchfireBrazierSprites";

const RANGED_WALL_BEHAVIORS = new Set([
  "arrowRainArcher",
  "javelineer",
  "stationaryRanged",
  "lobber",
  "caster",
  "artillery",
]);

/** Knockback strength multiplier so the configured distance reads in px. */
const KNOCKBACK_IMPULSE_MUL = 4;
/** Extra WU past a body's wall standoff that still counts as at the wall face. */
const WALL_FACE_SLACK_WU = 8;
/** Per-enemy hit radius for line pierce tests, in world units at 2x. */
const PIERCE_HIT_RADIUS = 30;
const BURN_TICK_MS = 250;

type BurnState = {
  dps: number;
  remainingMs: number;
  accumMs: number;
};

export type DefenseWallDefensesInput = {
  scene: Phaser.Scene;
  registry: Phaser.Data.DataManager;
  enemies: () => EnemyInstance[];
  enemySpellStatus: EnemySpellStatusMap;
  /** Wall level from the save (undefined counts as level 0). */
  wallLevel: number | undefined;
  /** Chosen tier level per defense (`save.wallDefenseChoices`). */
  wallDefenseChoices?: WallDefenseChoices | undefined;
  wallHp: () => number;
  wallHpStart: number;
  wu: (n: number) => number;
  registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void;
};

type Emitter = { x: number; y: number };

/**
 * Wave elites are the game's boss-like bodies: there is no separate boss enemy
 * yet, and heavy normal units (siege, artillery, ward, bruiser) are not bosses.
 */
function isBossLike(enemy: EnemyInstance): boolean {
  return enemy.elite;
}

/** One wing-pair sprite player, or null when the defense is locked or has no anchors. */
function createWingSprites<T>(
  tier: WallDefenseTier | null,
  anchors: readonly Emitter[],
  make: (anchors: readonly Emitter[]) => T,
): T | null {
  return tier && anchors.length > 0 ? make(anchors) : null;
}

/** Ranged hybrids shoot the wall unless they are currently in melee mode. */
function isRangedWallHit(enemy: EnemyInstance): boolean {
  if (enemy.behavior === "rangedHybrid") {
    return enemy.rangedHybrid?.mode !== "melee";
  }
  return RANGED_WALL_BEHAVIORS.has(enemy.behavior);
}

/**
 * Built-in wall defenses for one night: tier lookup from the wall level,
 * cooldowns, targeting, wall-hit procs and the Scorched Ground strip.
 * Pure ladder logic lives in `src/systems/wallDefenses.ts`.
 */
export class DefenseWallDefenses {
  private readonly scene: Phaser.Scene;
  private readonly input: DefenseWallDefensesInput;
  private readonly faceY: number;
  private readonly sign: 1 | -1;
  private readonly halfH: number;
  private readonly tileStep: number;
  private readonly emitters: Emitter[];
  private readonly sentries: WallSentrySprites | null = null;
  private readonly scorpions: WallScorpionSprites | null = null;
  private readonly pitchSpouts: PitchSpoutSprites | null = null;
  private readonly wardStones: WardStoneSprites | null = null;
  private readonly braziers: WitchfireBrazierSprites | null = null;
  private readonly rallySprites: RallyingCrySprites | null = null;
  private readonly beaconSprites: BeaconFlareSprites | null = null;
  private readonly scorchedGround: ScorchedGroundSprites | null = null;

  private readonly sentry: WallDefenseTier | null;
  private readonly pitch: WallDefenseTier | null;
  private readonly scorpion: WallDefenseTier | null;
  private readonly ward: WallDefenseTier | null;
  private readonly brazier: WallDefenseTier | null;
  private readonly rally: WallDefenseTier | null;
  private readonly scorch: WallDefenseTier | null;
  private readonly beacon: WallDefenseTier | null;

  private elapsedMs = 0;
  private sentryTimer = 0;
  private wallBroken = false;
  private pitchTimer = 0;
  private scorpionTimer = 0;
  private brazierTimer = 0;
  private rallyUsed = false;
  private rallyUntil = -1;
  private beaconTriggered = false;
  private pitchBurnUntil = -1;
  private pitchNextBurnTick = Infinity;
  private readonly pitchMarkUntil = new Map<string, number>();
  private readonly burns = new Map<string, BurnState>();
  private readonly scorchRows = new Set<number>();

  constructor(input: DefenseWallDefensesInput) {
    this.input = input;
    this.scene = input.scene;
    const wallLevel = input.wallLevel ?? 0;
    const active = activeWallDefensesAtLevel(
      wallLevel,
      getWallDefensesConfig(),
      input.wallDefenseChoices,
    );
    const tierById = new Map(active.map((d) => [d.id, d.tier]));
    const tier = (id: WallDefenseId): WallDefenseTier | null =>
      tierById.get(id) ?? null;
    this.sentry = tier("wall_sentry");
    this.pitch = tier("pitch_spouts");
    this.scorpion = tier("wall_scorpion");
    this.ward = tier("ward_stones");
    this.brazier = tier("witchfire_braziers");
    this.rally = tier("rallying_cry");
    this.scorch = tier("scorched_ground");
    this.beacon = tier("beacon_flare");
    const registry = input.registry;
    this.faceY = northWallAttackY(registry);
    this.sign = defenseWallFieldSign();
    this.halfH = defenseHalfHeight(registry);
    this.tileStep = defenseGroundTileStep(registry);
    const gate = defenseGateSpan(registry);
    const out = this.tileStep * 0.5;
    const y = this.faceY - this.sign * this.tileStep * 0.25;
    this.emitters = [
      { x: gate.leftX - out, y },
      { x: gate.rightX + out, y },
    ];
    const band = defenseWallBandLayout(registry);
    const activeIds = new Set(active.map((d) => d.id));
    const depth = wallDefenseSlotDepth(this.sign < 0);
    const placements = wallDefenseSlotPlacements(
      {
        leftX: band.leftX,
        topY: band.topY,
        width: band.width,
        tileSize: band.tileSize,
        gateLeftX: gate.leftX,
        gateRightX: gate.rightX,
        gateCenterX: gate.centerX,
      },
      activeIds,
    );
    this.sentries = createWingSprites(
      this.sentry,
      placements.filter((p) => p.kind === "sentry"),
      (anchors) =>
        new WallSentrySprites({
          scene: this.scene,
          anchors,
          tier: wallSentryTierForWallLevel(this.sentry!.level),
          southWall: this.sign < 0,
          depth,
          scale: band.tileSize / 32,
          registerWorldDraw: input.registerWorldDraw,
        }),
    );
    const wingBase = {
      scene: this.scene,
      southWall: this.sign < 0,
      depth,
      scale: band.tileSize / 32,
      registerWorldDraw: input.registerWorldDraw,
    };
    const wingAnchors = (kind: WallDefenseSlotKind) =>
      placements.filter((p) => p.kind === kind);
    this.scorpions = createWingSprites(
      this.scorpion,
      wingAnchors("scorpion"),
      (anchors) =>
        new WallScorpionSprites({
          ...wingBase,
          anchors,
          tier: wallScorpionTierForWallLevel(this.scorpion!.level),
        }),
    );
    this.pitchSpouts = createWingSprites(
      this.pitch,
      wingAnchors("pitch"),
      (anchors) =>
        new PitchSpoutSprites({
          ...wingBase,
          anchors,
          tier: pitchSpoutsTierForWallLevel(this.pitch!.level),
        }),
    );
    this.wardStones = createWingSprites(
      this.ward,
      wingAnchors("ward"),
      (anchors) => new WardStoneSprites({ ...wingBase, anchors }),
    );
    this.braziers = createWingSprites(
      this.brazier,
      wingAnchors("brazier"),
      (anchors) => new WitchfireBrazierSprites({ ...wingBase, anchors }),
    );
    this.rallySprites = createWingSprites(
      this.rally,
      placements.filter((p) => p.kind === "rally"),
      (anchors) => new RallyingCrySprites({ ...wingBase, anchors }),
    );
    this.beaconSprites = createWingSprites(
      this.beacon,
      placements.filter((p) => p.kind === "beacon"),
      (anchors) => new BeaconFlareSprites({ ...wingBase, anchors }),
    );
    this.scorchedGround = this.setupScorchedGround();
  }

  private tierValue(tier: WallDefenseTier | null, key: string): number {
    return tier?.values[key] ?? 0;
  }

  private liveEnemies(): EnemyInstance[] {
    return this.input.enemies().filter((e) => e.damageable.alive);
  }

  private inWallBand(e: EnemyInstance, reach: number): boolean {
    const along = (e.sprite.y - this.faceY) * this.sign;
    return along >= 0 && along <= reach;
  }

  /** Enemies inside a depth band in front of the wall. */
  private bandEnemies(reachWu: number): EnemyInstance[] {
    const reach = this.input.wu(reachWu);
    return this.liveEnemies().filter((e) => this.inWallBand(e, reach));
  }

  /**
   * Enemies at the wall face: within their own wall standoff plus a small
   * slack. The standoff comes from the body's wall hit and trigger ranges, so
   * larger siege bodies are still counted and ranged bodies standing back
   * are not.
   */
  private wallFaceEnemies(): EnemyInstance[] {
    return this.liveEnemies().filter((e) => {
      const standoffWu =
        wallMeleeApproachStandoffWu(e.combatTuning.wall) + WALL_FACE_SLACK_WU;
      return this.inWallBand(e, this.input.wu(standoffWu));
    });
  }

  private rowOf(y: number): number {
    return Math.floor((y + this.halfH) / this.tileStep);
  }

  /**
   * Mark the 4 scorched rows and draw the scorched tiles with the ember loop
   * over them: floor tiles on grass, road tiles on road.
   */
  private setupScorchedGround(): ScorchedGroundSprites | null {
    if (!this.scorch) return null;
    const rows = this.tierValue(this.scorch, "rows");
    if (rows <= 0) return null;
    const field = defenseFieldTiles();
    const foot = defenseWallFootY(this.input.registry);
    let start: number;
    let end: number;
    if (this.sign > 0) {
      start = Math.ceil((foot + this.halfH) / this.tileStep - 0.5);
      end = start + rows - 1;
    } else {
      end = Math.floor((foot + this.halfH) / this.tileStep - 0.5);
      start = end - rows + 1;
    }
    start = Math.max(0, start);
    end = Math.min(field.rows - 1, end);
    for (let row = start; row <= end; row++) this.scorchRows.add(row);
    const mapArt = defenseMapArt();
    return new ScorchedGroundSprites({
      scene: this.scene,
      cols: field.cols,
      scorchedRows: [...this.scorchRows],
      roadCells: scorchedGroundRoadCells(
        field.cols,
        field.rows,
        mapArt?.layers ?? [],
      ),
      originX: -defenseHalfWidth(this.input.registry),
      originY: -this.halfH,
      step: this.tileStep,
      registerWorldDraw: this.input.registerWorldDraw,
    });
  }

  private applyHit(
    e: EnemyInstance,
    amount: number,
    type: "impact" | "piercing" | "fire",
    delivery: "instant" | "projectile" | "dot" | "blast",
    sourceId: string,
  ): void {
    if (!e.damageable.alive || amount <= 0) return;
    applyDamage(
      e.damageable,
      structureHit(amount, type, delivery, { sourceId }),
    );
  }

  private markedDamage(e: EnemyInstance, amount: number): number {
    const mark = this.pitchMarkUntil.get(e.id);
    if (mark === undefined || mark <= this.elapsedMs) return amount;
    const bonus = this.tierValue(this.pitch, "markBonusPct");
    return amount * (1 + bonus / 100);
  }

  private applySlow(e: EnemyInstance, pct: number, ms: number): void {
    if (pct <= 0 || ms <= 0) return;
    this.input.enemySpellStatus.applySlow(e.id, pct / 100, ms, { raw: true });
  }

  private knockBackFromWall(
    e: EnemyInstance,
    knockbackWu: number,
    fromX = e.sprite.x,
  ): void {
    if (knockbackWu <= 0) return;
    applyEnemyKnockbackFrom(
      e,
      fromX,
      this.faceY,
      this.input.wu(knockbackWu * KNOCKBACK_IMPULSE_MUL),
    );
  }

  private lineFx(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: number,
  ): void {
    const line = this.scene.add
      .line(0, 0, x1, y1, x2, y2, color, 0.75)
      .setOrigin(0, 0)
      .setDepth(DEFENSE_RENDER_DEPTH.projectile);
    this.input.registerWorldDraw(line);
    this.scene.time.delayedCall(90, () => line.destroy());
  }

  /** Whether Rallying Cry's cooldown window is open right now. */
  isRallyActive(): boolean {
    return (
      this.rally !== null && this.rallyUsed && this.elapsedMs < this.rallyUntil
    );
  }

  /** One frame of wall defense timers, shots, auras and triggers. */
  tick(deltaMs: number): void {
    const dt = Math.max(0, deltaMs);
    this.elapsedMs += dt;
    this.syncWallBroken();
    this.sentries?.tick(dt);
    this.scorpions?.tick(dt);
    this.pitchSpouts?.tick(dt);
    this.wardStones?.tick(dt);
    this.braziers?.tick(dt);
    this.rallySprites?.tick(dt);
    this.beaconSprites?.tick(dt);
    this.scorchedGround?.tick(dt);
    const enemies = this.liveEnemies();

    this.refreshTerrainSlow(enemies);
    this.tickBurns(dt);
    this.tickRally();
    const rallyPct = this.isRallyActive()
      ? this.tierValue(this.rally, "buffPct")
      : 0;
    const cooldownDelta = dt * (1 + rallyPct / 100);

    this.tickPitchBurn();
    this.tickSentry(cooldownDelta);
    this.tickScorpion(cooldownDelta);
    this.tickPitch(cooldownDelta);
    this.tickBrazier(cooldownDelta);
    this.tickBeacon();
  }

  private refreshTerrainSlow(enemies: EnemyInstance[]): void {
    const pct = this.tierValue(this.scorch, "slowPct");
    for (const e of enemies) {
      e.terrainSlowPct =
        pct > 0 && this.scorchRows.has(this.rowOf(e.sprite.y)) ? pct : 0;
    }
  }

  private tickRally(): void {
    if (!this.rally || this.rallyUsed) return;
    const needed = this.tierValue(this.rally, "triggerEnemies");
    if (this.wallFaceEnemies().length >= needed) {
      this.rallyUsed = true;
      this.rallyUntil = this.elapsedMs + this.tierValue(this.rally, "buffMs");
      this.rallySprites?.playRally();
      playWallDefenseSfx(this.scene, "rallying_cry");
    }
  }

  private tickBurns(dt: number): void {
    for (const [id, burn] of this.burns) {
      const activeMs = Math.min(dt, Math.max(0, burn.remainingMs));
      burn.remainingMs -= dt;
      burn.accumMs += activeMs;
      const enemy = this.input.enemies().find((e) => e.id === id);
      while (burn.accumMs >= BURN_TICK_MS) {
        burn.accumMs -= BURN_TICK_MS;
        if (enemy) {
          this.applyHit(
            enemy,
            burn.dps * (BURN_TICK_MS / 1000),
            "fire",
            "dot",
            "witchfire_braziers",
          );
        }
      }
      if (burn.remainingMs <= 0) this.burns.delete(id);
    }
  }

  private applyBurn(e: EnemyInstance, dps: number, ms: number): void {
    if (dps <= 0 || ms <= 0) return;
    this.burns.set(e.id, {
      dps,
      remainingMs: ms,
      accumMs: this.burns.get(e.id)?.accumMs ?? 0,
    });
  }

  private tickPitchBurn(): void {
    const until = Math.min(this.elapsedMs, this.pitchBurnUntil);
    if (until < this.pitchNextBurnTick) return;
    const interval = Math.max(
      100,
      this.tierValue(this.pitch, "burnIntervalMs"),
    );
    const tickDamage = this.tierValue(this.pitch, "burnTickDamage");
    const reach = this.tierValue(this.pitch, "reachWu");
    while (this.pitchNextBurnTick <= until) {
      if (tickDamage > 0) {
        for (const e of this.bandEnemies(reach)) {
          this.applyHit(e, tickDamage, "fire", "dot", "pitch_spouts");
        }
      }
      this.pitchNextBurnTick += interval;
    }
  }

  private nearestWallTarget(
    emitter: Emitter,
    rangeWu: number,
  ): EnemyInstance | null {
    const range = this.input.wu(rangeWu);
    let best: EnemyInstance | null = null;
    let bestWall = Infinity;
    let bestDist = Infinity;
    for (const e of this.liveEnemies()) {
      const d = Math.hypot(e.sprite.x - emitter.x, e.sprite.y - emitter.y);
      if (d > range) continue;
      const w = Math.abs(e.sprite.y - this.faceY);
      if (w < bestWall || (w === bestWall && d < bestDist)) {
        best = e;
        bestWall = w;
        bestDist = d;
      }
    }
    return best;
  }

  /**
   * Switch every wall-defense sprite (and the Scorched Ground embers) to its
   * broken state when the wall falls, and back when it is standing.
   */
  private syncWallBroken(): void {
    const broken = this.input.wallHp() <= 0;
    if (broken === this.wallBroken) return;
    this.wallBroken = broken;
    this.sentries?.setBroken(broken);
    this.scorpions?.setBroken(broken);
    this.pitchSpouts?.setBroken(broken);
    this.wardStones?.setBroken(broken);
    this.braziers?.setBroken(broken);
    this.rallySprites?.setBroken(broken);
    this.beaconSprites?.setBroken(broken);
    this.scorchedGround?.setBroken(broken);
  }

  private tickSentry(cooldownDelta: number): void {
    if (!this.sentry || this.wallBroken) return;
    this.sentryTimer -= cooldownDelta;
    if (this.sentryTimer > 0) return;
    const cooldown = this.tierValue(this.sentry, "cooldownMs");
    const range = this.tierValue(this.sentry, "rangeWu");
    const damage = this.tierValue(this.sentry, "damage");
    const slowPct = this.tierValue(this.sentry, "slowPct");
    const slowMs = this.tierValue(this.sentry, "slowMs");
    const aoe = this.input.wu(this.tierValue(this.sentry, "aoeRadiusWu"));
    let fired = false;
    for (let side = 0; side < this.emitters.length; side++) {
      const emitter = this.emitters[side]!;
      const target = this.nearestWallTarget(emitter, range);
      if (!target) continue;
      fired = true;
      const tx = target.sprite.x;
      const ty = target.sprite.y;
      this.sentries?.playFire(side, tx, ty);
      this.lineFx(emitter.x, emitter.y, tx, ty, 0xd9b36c);
      const victims =
        aoe > 0
          ? this.liveEnemies().filter(
              (e) => Math.hypot(e.sprite.x - tx, e.sprite.y - ty) <= aoe,
            )
          : [target];
      for (const e of victims) {
        this.applyHit(
          e,
          this.markedDamage(e, damage),
          "piercing",
          "projectile",
          "wall_sentry",
        );
        this.applySlow(e, slowPct, slowMs);
      }
    }
    if (fired) playWallDefenseSfx(this.scene, "wall_sentry");
    this.sentryTimer = fired ? cooldown : 0;
  }

  private tickPitch(cooldownDelta: number): void {
    if (!this.pitch) return;
    this.pitchTimer -= cooldownDelta;
    if (this.pitchTimer > 0) return;
    const reach = this.tierValue(this.pitch, "reachWu");
    const victims = this.bandEnemies(reach);
    if (victims.length === 0) {
      this.pitchTimer = 0;
      return;
    }
    const cooldown = this.tierValue(this.pitch, "cooldownMs");
    const slowMs = this.tierValue(this.pitch, "slowMs");
    this.pitchSpouts?.playSpray();
    playWallDefenseSfx(this.scene, "pitch_spouts");
    for (const e of victims) {
      this.applyHit(
        e,
        this.tierValue(this.pitch, "damage"),
        "impact",
        "blast",
        "pitch_spouts",
      );
      this.applySlow(e, this.tierValue(this.pitch, "slowPct"), slowMs);
      if (this.tierValue(this.pitch, "markBonusPct") > 0) {
        this.pitchMarkUntil.set(e.id, this.elapsedMs + slowMs);
      }
    }
    const burnMs = this.tierValue(this.pitch, "burnMs");
    if (burnMs > 0) {
      this.pitchBurnUntil = Math.max(
        this.pitchBurnUntil,
        this.elapsedMs + burnMs,
      );
      this.pitchNextBurnTick =
        this.elapsedMs +
        Math.max(100, this.tierValue(this.pitch, "burnIntervalMs"));
    }
    this.pitchTimer = cooldown;
  }

  private tickScorpion(cooldownDelta: number): void {
    if (!this.scorpion) return;
    this.scorpionTimer -= cooldownDelta;
    if (this.scorpionTimer > 0) return;
    const cooldown = this.tierValue(this.scorpion, "cooldownMs");
    const range = this.tierValue(this.scorpion, "rangeWu");
    const damage = this.tierValue(this.scorpion, "damage");
    const pierce = Math.max(1, this.tierValue(this.scorpion, "pierce"));
    const rootMs = this.tierValue(this.scorpion, "rootMs");
    const aoe = this.input.wu(this.tierValue(this.scorpion, "aoeRadiusWu"));
    const reach = this.input.wu(range);
    const hitRadius = this.input.wu(PIERCE_HIT_RADIUS);
    let fired = false;
    for (const emitter of this.emitters) {
      const target = this.nearestWallTarget(emitter, range);
      if (!target) continue;
      fired = true;
      const dx = target.sprite.x - emitter.x;
      const dy = target.sprite.y - emitter.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const hits = this.liveEnemies()
        .map((e) => {
          const ex = e.sprite.x - emitter.x;
          const ey = e.sprite.y - emitter.y;
          const along = ex * ux + ey * uy;
          const perp = Math.abs(ex * uy - ey * ux);
          return { e, along, perp };
        })
        .filter((h) => h.along >= 0 && h.along <= reach && h.perp <= hitRadius)
        .sort((a, b) => a.along - b.along)
        .slice(0, pierce);
      const last = hits[hits.length - 1]!.e;
      this.lineFx(emitter.x, emitter.y, last.sprite.x, last.sprite.y, 0xcfd6e6);
      for (const { e } of hits) {
        this.hitWithScorpion(e, this.markedDamage(e, damage), rootMs);
      }
      if (aoe > 0) {
        const cx = last.sprite.x;
        const cy = last.sprite.y;
        for (const e of this.liveEnemies()) {
          if (Math.hypot(e.sprite.x - cx, e.sprite.y - cy) > aoe) continue;
          this.hitWithScorpion(e, this.markedDamage(e, damage * 0.5), rootMs);
        }
      }
    }
    if (fired) {
      this.scorpions?.playFire();
      playWallDefenseSfx(this.scene, "wall_scorpion");
    }
    this.scorpionTimer = fired ? cooldown : 0;
  }

  private hitWithScorpion(
    e: EnemyInstance,
    damage: number,
    rootMs: number,
  ): void {
    this.applyHit(e, damage, "piercing", "projectile", "wall_scorpion");
    const boss = isBossLike(e);
    this.knockBackFromWall(
      e,
      this.tierValue(this.scorpion, boss ? "bossKnockbackWu" : "knockbackWu"),
    );
    if (rootMs > 0) {
      this.input.enemySpellStatus.applyRoot(e.id, rootMs, { raw: true });
    }
  }

  private tickBrazier(cooldownDelta: number): void {
    if (!this.brazier) return;
    this.brazierTimer -= cooldownDelta;
    if (this.brazierTimer > 0) return;
    const reach = this.tierValue(this.brazier, "reachWu");
    const victims = this.bandEnemies(reach);
    if (victims.length === 0) {
      this.brazierTimer = 0;
      return;
    }
    this.braziers?.playBurst();
    playWallDefenseSfx(this.scene, "witchfire_braziers");
    const damage = this.tierValue(this.brazier, "damage");
    const burnDps = this.tierValue(this.brazier, "burnDps");
    const burnMs = this.tierValue(this.brazier, "burnMs");
    for (const e of victims) {
      this.applyHit(e, damage, "fire", "blast", "witchfire_braziers");
      this.applyBurn(e, burnDps, burnMs);
    }
    this.brazierTimer = this.tierValue(this.brazier, "cooldownMs");
  }

  private tickBeacon(): void {
    if (!this.beacon || this.beaconTriggered) return;
    const hp = this.input.wallHp();
    const pct = this.tierValue(this.beacon, "triggerPct");
    if (hp <= 0 || hp >= this.input.wallHpStart * (pct / 100)) return;
    this.beaconTriggered = true;
    this.beaconSprites?.playFlare();
    playWallDefenseSfx(this.scene, "beacon_flare");
    this.beaconFlashFx();
    const stunMs = this.tierValue(this.beacon, "stunMs");
    const bossStunMs = this.tierValue(this.beacon, "bossStunMs");
    const knock = this.tierValue(this.beacon, "knockbackWu");
    for (const e of this.wallFaceEnemies()) {
      const boss = isBossLike(e);
      this.input.enemySpellStatus.applyStun(e.id, boss ? bossStunMs : stunMs, {
        raw: true,
      });
      if (!boss) this.knockBackFromWall(e, knock);
    }
  }

  /**
   * Beacon Flare flash: a gold wash across the wall face and a stun ring at
   * the gate, both short-lived. Sprites handle the lantern clip; this is the
   * field flash the art spec asks for.
   */
  private beaconFlashFx(): void {
    const width = defenseHalfWidth(this.input.registry) * 2;
    const gate = defenseGateSpan(this.input.registry);
    const flash = this.scene.add
      .rectangle(
        gate.centerX,
        this.faceY,
        width,
        this.tileStep * 1.2,
        0xffe27a,
        0.45,
      )
      .setDepth(DEFENSE_RENDER_DEPTH.projectile)
      .setName("beaconFlareFlash");
    const ring = this.scene.add
      .ellipse(
        gate.centerX,
        this.faceY,
        this.tileStep * 4,
        this.tileStep * 1.6,
        0xffe27a,
        0,
      )
      .setStrokeStyle(3, 0xffe27a, 0.9)
      .setDepth(DEFENSE_RENDER_DEPTH.projectile)
      .setName("beaconFlareRing");
    this.input.registerWorldDraw(flash);
    this.input.registerWorldDraw(ring);
    this.scene.time.delayedCall(160, () => flash.destroy());
    this.scene.time.delayedCall(240, () => ring.destroy());
  }

  /** A hit landed on the wall: Ward Stones may shove (melee) or stun (ranged). */
  onWallHit(enemy: EnemyInstance, impactAt: { x: number; y: number }): void {
    if (!this.ward) return;
    const chance = this.tierValue(this.ward, "procChancePct");
    if (gameplayRandom() * 100 >= chance) return;
    this.wardStones?.playProc();
    playWallDefenseSfx(this.scene, "ward_stones");
    const boss = isBossLike(enemy);
    if (isRangedWallHit(enemy)) {
      this.input.enemySpellStatus.applyStun(
        enemy.id,
        this.tierValue(this.ward, boss ? "bossStunMs" : "stunMs"),
        { raw: true },
      );
      return;
    }
    this.knockBackFromWall(
      enemy,
      this.tierValue(this.ward, boss ? "bossKnockbackWu" : "knockbackWu"),
      impactAt.x,
    );
  }
}
