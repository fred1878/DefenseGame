import type Phaser from "phaser";
import { arcHitboxHitsTarget } from "../../combat/rules/Hitbox";
import {
  allyWeaponHit,
  applyDamage,
  enemyHit,
  type Damageable,
  type DamageType,
} from "../../combat/rules/DamageSystem";
import { DEFENSE_MAP } from "../../config/defense";
import { playerTuning } from "../../config/player";
import { worldUnit } from "../../config/worldScale";
import { gameplayRandom } from "../../core/rng";
import {
  gearAllySource,
  gearArmourReduction,
  gearWeaponDamageType,
} from "../../gear/gearRuntime";
import { talentCombatAbilities } from "../../talents/talentCombat";
import {
  noteAllyKillingBlow,
  reviveCharge,
  spendReviveCharge,
} from "../../talents/talentBoneChoir";
import type { TalentAbilities } from "../../talents/talentAbilities";
import type { EnemyInstance } from "../../entities/Enemy";
import {
  enemyCollisionBodyRadius,
  playerBodyRadiusPx,
} from "../../entities/entityPhysics";
import {
  separateSolidBodies,
  settleSolidBody,
  type CircleBody,
  type SolidRect,
} from "../../entities/allyBodySeparation";
import type { NavGrid } from "../../pathfinding/grid";
import { hasLineOfSight } from "../../pathfinding/los";
import { followNavPath } from "../../pathfinding/navigation";
import { tuning } from "../../tuning/gameTuning";
import type { AllyHoldLine } from "../../debug/PathDebugDraw";
import {
  ALLY_BODY_RADIUS_WU,
  createAlly,
  faceAlly,
  retireAlly,
  type AllyInstance,
  type AllyKind,
  type AllySpec,
} from "../../entities/Ally";
import type { AllyHudDisposition } from "../../ui/hud/allyNameplate";
import { DefenseBoneWalls } from "./DefenseBoneWalls";

/** World units: with nothing in reach, the zombie walks back inside this ring. */
export const ZOMBIE_LEASH_WU = 180;
/** World units: how close to the player counts as back inside the ring. */
const ZOMBIE_RETURN_STOP_WU = 24;
/** World units: the zombie chases the closest enemy within this reach of itself. */
export const ZOMBIE_PICK_RANGE_WU = 320;
/** World units: how close a waypoint counts as reached (`enemy-ai.json` pathing). */
const ZOMBIE_WAYPOINT_WU = 14;
/** World units: the wraith comes back when it drifts this far away. */
export const WRAITH_LEASH_WU = 420;
/** World units: how close the wraith settles to the player when idle. */
const WRAITH_STANDOFF_WU = 46;
/**
 * A held enemy the player has walked past the wraith's leash cannot be
 * reached, so the wraith gives it up after this long.
 */
const WRAITH_HOLD_DROP_MS = 1500;
/** The ally slow aura is refreshed this often while an enemy stands in it. */
const SLOW_AURA_REFRESH_MS = 250;

export type DefenseAlliesHost = {
  scene: Phaser.Scene;
  wu: (n: number) => number;
  timeNow: () => number;
  player: () => { x: number; y: number; damageable: Damageable };
  enemies: () => readonly EnemyInstance[];
  /** Rocks and standing structures the zombie paths around. */
  navGrid: () => NavGrid;
  /** Slow landed by a melee ally (Cold Hands). */
  applySlow: (enemyId: string, slowPct: number, ms: number) => void;
  healPlayer: (amount: number) => void;
  /** A summon raised the player's max HP (Choir Initiate). */
  onSummon: () => void;
  /** An ally died (Grave Pact). */
  onAllyDeath: () => void;
  /** Bone Wall: curse an enemy that touches or hits the wall. */
  applyCurse?: ((enemyId: string, pct: number, ms: number) => void) | undefined;
  /** The night cleared `count` living allies; no death procs run. */
  onAlliesCleared: (count: number) => void;
  /** An ally's hit landed (Requiem). */
  onAllyHit: (allyId: string) => void;
  /** The field edge would not hold a body: it took the nearest free spot. */
  onBodyRescue?: (() => void) | undefined;
  /** The player's hit sent a wraith at an enemy. */
  onWraithRetarget?: (() => void) | undefined;
  bounds: () => { x: number; y: number; width: number; height: number };
  /** Rocks and live structure footprints: bodies may never stand inside them. */
  obstacles?: (() => readonly SolidRect[]) | undefined;
};

export type AllyReviveState = {
  learned: boolean;
  kills: number;
  required: number;
  zombies: number;
  canRaise: boolean;
};

export type { AllyHudDisposition };

/**
 * The night's risen allies. One controller owns both bodies: spawn at night
 * start, movement and swings each frame, the revive charge, and the ally lines
 * the tree's stats feed.
 */
export class DefenseAllies {
  private allies: AllyInstance[] = [];
  private serial = 0;

  /** Cold Hands: melee ally hits slow until this time. */
  private frostWindowUntil = 0;
  /** Grave Hour: next refresh of the allies' slowing aura. */
  private nextAuraAt = 0;
  /** Which wraith takes the next enemy the player damages. */
  private wraithTurn = 0;

  readonly boneWalls: DefenseBoneWalls;

  constructor(private readonly host: DefenseAlliesHost) {
    this.boneWalls = new DefenseBoneWalls(host);
  }

  private get abilities(): TalentAbilities {
    return talentCombatAbilities();
  }

  /** Raise the night's starting roster beside the player. */
  spawnNight(): void {
    const p = this.host.player();
    const gap = this.host.wu(44);
    let slot = 0;
    const raise = (kind: AllyKind): void => {
      const side = slot % 2 === 0 ? 1 : -1;
      const back = Math.floor(slot / 2);
      this.summon(kind, p.x + side * gap, p.y + gap * (back + 1));
      slot += 1;
    };
    for (let i = 0; i < this.abilities.zombies; i++) raise("zombie");
    for (let i = 0; i < this.abilities.wraiths; i++) raise("wraith");
  }

  /** Raise one body; the revive charge and the night start both come here. */
  summon(kind: AllyKind, x: number, y: number): AllyInstance {
    const ally = createAlly(this.host.scene, {
      id: `ally_${kind}_${this.serial++}`,
      kind,
      spec: this.specFor(kind),
      x,
      y,
    });

    // HP and armour are snapshotted at summon; damage, speed, lifesteal and
    // crit are refreshed from the player's live stats every frame in `tick`.
    ally.damageable.damageTakenMult = 1 - gearArmourReduction(ally.spec.armour);
    ally.damageable.flatDamageTaken = ally.spec.flatReduction;
    this.allies.push(ally);
    this.host.onSummon();
    return ally;
  }

  /** Bone Guard: heal every living ally for a share of its maximum HP. */
  healAll(pctOfMaxHp: number): void {
    if (pctOfMaxHp <= 0) return;
    for (const ally of this.allies) {
      const body = ally.damageable;
      if (!body.alive) continue;
      const heal = (body.maxHp * pctOfMaxHp) / 100;
      body.hp = Math.min(body.maxHp, body.hp + heal);
      body.onHealed?.(heal);
    }
  }

  private specFor(kind: AllyKind, snapshot?: AllySpec): AllySpec {
    const src = gearAllySource();
    const t = playerTuning();
    const share = kind === "zombie" ? 0.5 : 1;
    // Decision on review: the zombie halves every melee stat it inherits, and
    // the wraith takes them whole. HP and armour are snapshotted at summon.
    const hpBase =
      src.maxHp *
      (kind === "zombie" ? 0.5 : 0.3) *
      (1 + src.allyMaxHpPct / 100);
    // The wraith has no armour of its own, so Ossuary's share of its own
    // armour is worth nothing to it; Bone Wall's flat points still land.
    const armourBase =
      (kind === "zombie" ? src.armour * 0.5 : 0) + src.allyArmour;
    const attackSpeedPct = share * src.attackSpeedPct + src.allyAttackSpeedPct;
    const speedMult = 1 + attackSpeedPct / 100;
    const lifeStealPct =
      share * src.lifeStealPct +
      src.allyLifeStealPct +
      (kind === "wraith" ? this.abilities.wraithLifeStealPct : 0);
    return {
      kind,
      // HP and armour are the summon snapshot once the ally exists; everything
      // else is current player state.
      maxHp: snapshot?.maxHp ?? Math.max(1, Math.round(hpBase)),
      armour:
        snapshot?.armour ??
        Math.max(0, armourBase * (1 + src.allyArmourPct / 100)),
      flatReduction:
        snapshot?.flatReduction ??
        (kind === "zombie" ? src.allyFlatReduction : 0),
      damage:
        src.meleeDamage *
        share *
        (1 + (share * src.damagePct) / 100) *
        (1 + src.allyDamagePct / 100),
      windupMs: t.meleeWindupMs / speedMult,
      activeMs: t.meleeActiveMs,
      recoveryMs: t.meleeRecoveryMs / speedMult,
      rangeWu: t.meleeStrikeRangeWu,
      arcDeg: t.meleeArcDeg,
      moveSpeedWu: t.moveSpeedWu,
      critChancePct:
        share * src.critChancePct + (this.abilities.allyCrit?.chancePct ?? 0),
      critDamagePct:
        share * src.critDamagePct + (this.abilities.allyCrit?.damagePct ?? 0),
      lifeStealPct,
      frostRiderPct: src.allyFrostRiderPct,
    };
  }

  /** What the leash icon should show above this ally's HP bar. */
  dispositionFor(ally: AllyInstance): AllyHudDisposition {
    const p = this.host.player();
    const toPlayer = Math.hypot(p.x - ally.sprite.x, p.y - ally.sprite.y);
    if (ally.kind === "wraith") {
      const leash = this.host.wu(WRAITH_LEASH_WU);
      if (ally.leashRecallHud || toPlayer > leash) return "leash_recall";
      if (this.wraithHoldEnemy(ally)) return "attacking";
      return "idle_follow";
    }
    const target = this.pickClosest(ally, this.host.wu(ZOMBIE_PICK_RANGE_WU));
    if (target) return "attacking";
    const leash = this.host.wu(ZOMBIE_LEASH_WU);
    if (ally.leashRecallHud || toPlayer > leash) return "leash_recall";
    return "idle_follow";
  }

  /** The frame step: movement, swings, ally deaths. */
  tick(deltaMs: number): void {
    const now = this.host.timeNow();
    for (const ally of this.allies) {
      if (!ally.damageable.alive) continue;
      // Live melee stats (damage, crit, lifesteal, timings, reach): a potion or
      // a buff taken mid-night reaches the ally, while HP and armour stay the
      // summon snapshot.
      ally.spec = this.specFor(ally.kind, ally.spec);
      if (ally.kind === "zombie") this.tickZombie(ally, deltaMs, now);
      else this.tickWraith(ally, deltaMs, now);
    }
    this.tickSlowAura(now);
    this.resolveBodyOverlaps();
    this.boneWalls.tick(deltaMs);
    this.dropDead();
  }

  /**
   * Risen bodies are solid on the field. Zombies are pushed clear of their kin
   * and of the hero; wraiths fly, so they share space only with each other and
   * pass over the ground bodies. Rocks and structures are solid to a zombie:
   * a shove never leaves it inside one. A wraith flies over them too, so only
   * the field edge bounds it. Enemies are the exception for zombies: a zombie
   * stands its ground and the walking enemy is the one moved out (see
   * `settleEnemyBody` in the enemy tick), so a line of zombies holds.
   */
  private resolveBodyOverlaps(): void {
    const radius = this.host.wu(ALLY_BODY_RADIUS_WU);
    const zombies: CircleBody[] = [];
    const wraiths: CircleBody[] = [];
    const bodies: { ally: AllyInstance; body: CircleBody }[] = [];
    for (const ally of this.allies) {
      if (!ally.damageable.alive) continue;
      const body = { x: ally.sprite.x, y: ally.sprite.y, radius };
      bodies.push({ ally, body });
      if (ally.kind === "zombie") zombies.push(body);
      else wraiths.push(body);
    }
    separateSolidBodies(zombies);
    separateSolidBodies(wraiths);
    // The clamp keeps the whole body inside the field, not just its centre.
    const field = this.host.bounds();
    const bounds = {
      minX: field.x + radius,
      maxX: field.x + field.width - radius,
      minY: field.y + radius,
      maxY: field.y + field.height - radius,
    };
    const obstacles = this.host.obstacles?.() ?? [];
    // Only the ground body yields to the hero; a wraith drifts over it and
    // over every rock, so its space is just the field.
    const groundSpace = { bounds, obstacles, blockers: [this.heroBody()] };
    const airSpace = { bounds };
    for (const { ally, body } of bodies) {
      const rescued = settleSolidBody(
        body,
        ally.kind === "zombie" ? groundSpace : airSpace,
        ally.safe,
      );
      if (rescued) this.host.onBodyRescue?.();
      ally.sprite.x = body.x;
      ally.sprite.y = body.y;
    }
  }

  /** The hero's body: a zombie may not overlap it but never stops it. */
  private heroBody(): CircleBody {
    const p = this.host.player();
    return { x: p.x, y: p.y, radius: this.host.wu(playerBodyRadiusPx()) };
  }

  /** Keep an ally's body inside the night's field. */
  private clampToField(ally: AllyInstance): void {
    const b = this.host.bounds();
    ally.sprite.x = Math.min(b.x + b.width, Math.max(b.x, ally.sprite.x));
    ally.sprite.y = Math.min(b.y + b.height, Math.max(b.y, ally.sprite.y));
  }

  /** Grave Hour: living allies chill enemies standing near them. */
  private tickSlowAura(now: number): void {
    const aura = this.abilities.allySlowAura;
    if (!aura || now < this.nextAuraAt) return;
    this.nextAuraAt = now + SLOW_AURA_REFRESH_MS;
    const radiusPx = this.host.wu(aura.radiusWu);
    const enemies = this.host.enemies();
    for (const ally of this.allies) {
      if (!ally.damageable.alive) continue;
      for (const enemy of enemies) {
        if (!enemy.damageable.alive) continue;
        const dx = enemy.sprite.x - ally.sprite.x;
        const dy = enemy.sprite.y - ally.sprite.y;
        if (dx * dx + dy * dy > radiusPx * radiusPx) continue;
        this.host.applySlow(
          enemy.id,
          aura.slowPct / 100,
          SLOW_AURA_REFRESH_MS + 50,
        );
      }
    }
  }

  private dropDead(): void {
    let write = 0;
    for (const ally of this.allies) {
      if (ally.damageable.alive) {
        this.allies[write++] = ally;
        continue;
      }
      this.raiseBoneWall(ally.sprite.x, ally.sprite.y);
      retireAlly(ally);
      this.host.onAllyDeath();
    }
    this.allies.length = write;
  }

  /** Bone Wall: raise a wall where any player ally died, if learned. */
  raiseBoneWall(x: number, y: number): void {
    const wall = this.abilities.boneWall;
    if (wall) this.boneWalls.raise(x, y, wall);
  }

  private tickZombie(ally: AllyInstance, deltaMs: number, now: number): void {
    // Aggro range is measured from the zombie itself, so it chases a target
    // the hero has walked away from. The player's ring is only the fallback.
    const target = this.pickClosest(ally, this.host.wu(ZOMBIE_PICK_RANGE_WU));
    if (!target) {
      this.tetherZombie(ally, deltaMs);
      return;
    }
    this.tickAttack(ally, target, deltaMs, now);
    if (ally.phase !== "idle") return;
    this.pathTo(
      ally,
      target.sprite.x,
      target.sprite.y,
      deltaMs,
      this.host.wu(ally.spec.rangeWu * 0.8),
    );
  }

  /** Nothing in reach: walk back inside the player's ring. */
  private tetherZombie(ally: AllyInstance, deltaMs: number): void {
    const p = this.host.player();
    const toPlayer = Math.hypot(p.x - ally.sprite.x, p.y - ally.sprite.y);
    const leash = this.host.wu(ZOMBIE_LEASH_WU);
    if (toPlayer <= leash) {
      ally.leashRecallHud = false;
      return;
    }
    ally.leashRecallHud = true;
    this.pathTo(ally, p.x, p.y, deltaMs, this.host.wu(ZOMBIE_RETURN_STOP_WU));
  }

  private wraithHoldEnemy(ally: AllyInstance): EnemyInstance | undefined {
    if (!ally.holdId) return undefined;
    return this.host
      .enemies()
      .find((e) => e.id === ally.holdId && e.damageable.alive);
  }

  /**
   * The leash is measured from the player, so a hold the player walks away from
   * can never be reached: give it up after a moment instead of dragging the
   * body out and back forever.
   */
  private ageHold(
    ally: AllyInstance,
    hold: EnemyInstance,
    deltaMs: number,
  ): void {
    const p = this.host.player();
    if (
      Math.hypot(hold.sprite.x - p.x, hold.sprite.y - p.y) <=
      this.host.wu(WRAITH_LEASH_WU)
    ) {
      ally.holdAwayMs = 0;
      return;
    }
    ally.holdAwayMs += deltaMs;
    if (ally.holdAwayMs < WRAITH_HOLD_DROP_MS) return;
    ally.holdId = null;
    ally.holdAwayMs = 0;
  }

  /** Debug overlay: one line per wraith that holds a living enemy. */
  holdLines(): AllyHoldLine[] {
    const lines: AllyHoldLine[] = [];
    for (const ally of this.allies) {
      if (!ally.damageable.alive || ally.kind !== "wraith") continue;
      const hold = this.wraithHoldEnemy(ally);
      if (!hold) continue;
      lines.push({
        x: ally.sprite.x,
        y: ally.sprite.y,
        targetX: hold.sprite.x,
        targetY: hold.sprite.y,
      });
    }
    return lines;
  }

  private tickWraith(ally: AllyInstance, deltaMs: number, now: number): void {
    const p = this.host.player();
    const leash = this.host.wu(WRAITH_LEASH_WU);
    const toPlayer = Math.hypot(p.x - ally.sprite.x, p.y - ally.sprite.y);
    const standoff = this.host.wu(WRAITH_STANDOFF_WU);
    const held = this.wraithHoldEnemy(ally);
    if (held) this.ageHold(ally, held, deltaMs);
    if (toPlayer > leash) {
      // The leash pulls the body home; it does not forget what the player hit.
      ally.leashRecallHud = true;
      this.walkTo(ally, p.x, p.y, deltaMs, standoff);
      return;
    }
    if (toPlayer <= standoff) ally.leashRecallHud = false;
    const hold = this.wraithHoldEnemy(ally);
    if (!hold) {
      ally.holdId = null;
      ally.holdAwayMs = 0;
      this.walkTo(ally, p.x, p.y, deltaMs, this.host.wu(WRAITH_STANDOFF_WU));
      return;
    }
    this.tickAttack(ally, hold, deltaMs, now);
    if (
      ally.phase === "idle" ||
      this.distanceTo(ally, hold) > this.host.wu(ally.spec.rangeWu)
    ) {
      this.walkTo(
        ally,
        hold.sprite.x,
        hold.sprite.y,
        deltaMs,
        this.host.wu(ally.spec.rangeWu * 0.8),
      );
    }
  }

  private pickClosest(
    ally: AllyInstance,
    maxPx: number,
  ): EnemyInstance | undefined {
    let best: EnemyInstance | undefined;
    let bestD = maxPx;
    for (const e of this.host.enemies()) {
      if (!e.damageable.alive) continue;
      const d = this.distanceTo(ally, e);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  private distanceTo(ally: AllyInstance, e: EnemyInstance): number {
    return Math.hypot(e.sprite.x - ally.sprite.x, e.sprite.y - ally.sprite.y);
  }

  /**
   * Walk to a point along the nav grid. The zombie is solid ground traffic: it
   * plans around rocks and standing structures instead of clipping through
   * them (its Arcade body is inert, so nothing else would stop it). The wraith
   * flies straight and never calls this.
   */
  private pathTo(
    ally: AllyInstance,
    goalX: number,
    goalY: number,
    deltaMs: number,
    stopPx: number,
  ): void {
    const reg = ally.sprite.scene.registry;
    const field = this.host.bounds();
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
        waypointRadius: this.host.wu(ZOMBIE_WAYPOINT_WU),
        replanMs: DEFENSE_MAP.pathReplanMs,
        stallMs: DEFENSE_MAP.pathStallMs,
        stallProgressPx: worldUnit(
          tuning("enemyAi").pathing.stallProgressWu,
          reg,
        ),
        // A structure is a wall to an ally: it walks around, never breaches.
        agentClearancePx: worldUnit(ALLY_BODY_RADIUS_WU, reg),
        speedPxPerSec: worldUnit(ally.spec.moveSpeedWu, reg),
        stopPx,
      },
    );
    if (!move.moved) return;
    ally.sprite.x = move.x;
    ally.sprite.y = move.y;
    faceAlly(ally, move.dx, move.dy);
  }

  /** Walk at most `speed * delta` toward a point, clamped to the field. */
  private walkTo(
    ally: AllyInstance,
    tx: number,
    ty: number,
    deltaMs: number,
    stopPx: number,
  ): void {
    const dx = tx - ally.sprite.x;
    const dy = ty - ally.sprite.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= stopPx || dist <= 0.001) return;
    const reg = ally.sprite.scene.registry;
    const step = worldUnit(ally.spec.moveSpeedWu, reg) * (deltaMs / 1000);
    const k = Math.min(1, step / dist);
    ally.sprite.x += dx * k;
    ally.sprite.y += dy * k;
    this.clampToField(ally);
    faceAlly(ally, dx, dy);
  }

  private tickAttack(
    ally: AllyInstance,
    enemy: EnemyInstance,
    deltaMs: number,
    now: number,
  ): void {
    const rangePx = this.host.wu(ally.spec.rangeWu);
    const dist = this.distanceTo(ally, enemy);
    ally.cooldownMs = Math.max(0, ally.cooldownMs - deltaMs);
    if (ally.phase === "idle") {
      if (
        dist <= rangePx &&
        ally.cooldownMs <= 0 &&
        this.hasReach(ally, enemy)
      ) {
        ally.phase = "windup";
        ally.phaseMs = 0;
        ally.hitThisSwing = false;
        faceAlly(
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
    // Same reach test as the hero's melee arc: the target's own body radius.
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
    this.landSwing(ally, enemy, now);
  }

  /** A zombie swings only at what it can see past the rocks; a wraith flies. */
  private hasReach(ally: AllyInstance, enemy: EnemyInstance): boolean {
    if (ally.kind !== "zombie") return true;
    return hasLineOfSight(
      this.host.navGrid(),
      ally.sprite.x,
      ally.sprite.y,
      enemy.sprite.x,
      enemy.sprite.y,
    );
  }

  /** One landed ally swing: damage, crit, lifesteal, frost rider, procs. */
  private landSwing(
    ally: AllyInstance,
    enemy: EnemyInstance,
    now: number,
  ): void {
    // Enemy kits roll crits from the seeded gameplay stream; an ally crit
    // must draw from it too, or a ?seed= replay diverges.
    const crit = gameplayRandom() * 100 < ally.spec.critChancePct;
    const amount =
      ally.spec.damage * (crit ? 1 + ally.spec.critDamagePct / 100 : 1);
    applyDamage(
      enemy.damageable,
      allyWeaponHit(amount, gearWeaponDamageType("melee"), "melee", {
        crit,
      }),
    );
    this.lifeSteal(ally, amount);
    if (ally.spec.frostRiderPct > 0 && enemy.damageable.alive) {
      applyDamage(
        enemy.damageable,
        allyWeaponHit(
          (amount * ally.spec.frostRiderPct) / 100,
          "frost",
          "instant",
          { crit },
        ),
      );
    }
    const abilities = this.abilities;
    const slow = abilities.allyOnHitSlow;
    if (slow && now < this.frostWindowUntil) {
      this.host.applySlow(enemy.id, slow.slowPct, slow.ms);
    }
    if (abilities.allySpellVamp) this.host.onAllyHit(ally.id);
    if (ally.kind === "wraith" && abilities.allyDamageHealPct > 0) {
      this.host.healPlayer((amount * abilities.allyDamageHealPct) / 100);
    }
    if (!enemy.damageable.alive) noteAllyKillingBlow();
  }

  private lifeSteal(ally: AllyInstance, damage: number): void {
    const pct = ally.spec.lifeStealPct;
    if (pct <= 0 || damage <= 0) return;
    ally.lifeStealCarry += (damage * pct) / 100;
    const whole = Math.floor(ally.lifeStealCarry);
    if (whole <= 0) return;
    ally.lifeStealCarry -= whole;
    ally.damageable.hp = Math.min(
      ally.damageable.maxHp,
      ally.damageable.hp + whole,
    );
  }

  // --- Hooks the scene and the enemies call -------------------------------

  /**
   * Hurt one ally by id (a wraith caught in an enemy's melee swing). The
   * attacking kit's authored type rides along, so the ally sees the same
   * element the player would.
   */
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

  /** The player cast a frost spell: open Cold Hands' window. */
  noteFrostCast(now: number): void {
    const slow = this.abilities.allyOnHitSlow;
    if (!slow) return;
    this.frostWindowUntil = now + slow.windowMs;
  }

  /**
   * The player damaged an enemy: the wraiths take turns. One hit sends one
   * wraith, the next hit a different enemy sends the next free wraith, so a
   * squad spreads over the fight instead of all piling on the same body. A
   * second hit on an enemy a wraith already holds adds no one, and a wraith
   * that holds a living enemy is never taken from it.
   */
  notePlayerDamaged(enemyId: string): void {
    if (this.abilities.wraiths <= 0) return;
    const wraiths = this.allies.filter(
      (a) => a.kind === "wraith" && a.damageable.alive,
    );
    if (wraiths.length === 0) return;
    if (wraiths.some((w) => w.holdId === enemyId)) return;
    // A wraith that already holds a living enemy keeps it: a new enemy waits
    // for a free wraith instead of taking one away from its fight.
    const free = wraiths.filter((w) => !this.wraithHoldEnemy(w));
    if (free.length === 0) return;
    const index = this.wraithTurn % free.length;
    this.wraithTurn = (index + 1) % free.length;
    free[index]!.holdId = enemyId;
    this.host.onWraithRetarget?.();
  }

  reviveState(): AllyReviveState {
    const charge = reviveCharge();
    const zombies = this.count("zombie");
    return {
      learned: charge.learned,
      kills: charge.kills,
      required: charge.required,
      zombies,
      canRaise:
        charge.learned && charge.kills >= charge.required && zombies < 2,
    };
  }

  /** Gravecall's charge: raise a zombie at the player if fewer than two live. */
  raiseZombie(): boolean {
    const state = this.reviveState();
    if (!state.canRaise) return false;
    const p = this.host.player();
    this.summon("zombie", p.x + this.host.wu(30), p.y + this.host.wu(30));
    spendReviveCharge();
    return true;
  }

  private count(kind: AllyKind): number {
    let n = 0;
    for (const a of this.allies) {
      if (a.damageable.alive && a.kind === kind) n += 1;
    }
    return n;
  }

  /** Living zombies: what an enemy may pick as its aggro target. */
  targetableAllies(): AllyInstance[] {
    return this.allies.filter((a) => a.damageable.alive && a.kind === "zombie");
  }

  /** Every living body, for hitboxes: an enemy swing, shot or blast can catch these. */
  livingAllies(): AllyInstance[] {
    return this.allies.filter((a) => a.damageable.alive);
  }

  aliveCount(): number {
    return this.allies.filter((a) => a.damageable.alive).length;
  }

  /** Night ended: the risen dead fall where they stand, with no death procs. */
  killAll(): void {
    this.boneWalls.clear();
    let living = 0;
    for (const ally of this.allies) {
      if (ally.damageable.alive) living++;
      ally.damageable.alive = false;
      retireAlly(ally);
    }
    this.allies = [];
    if (living > 0) this.host.onAlliesCleared(living);
  }

  clear(): void {
    this.boneWalls.clear();
    let living = 0;
    for (const ally of this.allies) {
      if (ally.damageable.alive) living++;
      retireAlly(ally);
    }
    this.allies = [];
    this.frostWindowUntil = 0;
    this.nextAuraAt = 0;
    this.wraithTurn = 0;
    this.serial = 0;
    if (living > 0) this.host.onAlliesCleared(living);
  }
}
