import type Phaser from "phaser";
import { arcHitboxHitsTarget } from "../../combat/rules/Hitbox";
import {
  allyWeaponHit,
  applyDamage,
  enemyHit,
  type Damageable,
  type DamageType,
} from "../../combat/rules/DamageSystem";
import { applyHealAmount } from "../../combat/rules/healAmount";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import { worldUnit } from "../../config/worldScale";
import type { EnemyDef } from "../../core/data/DataStore";
import {
  isHealerKit,
  isTankKit,
  isTrapperKit,
  type AlliesConfig,
} from "../../core/data/normalizeAllies";
import type { EnemyInstance } from "../../entities/Enemy";
import {
  beginContractAllySupportAction,
  contractAllySpec,
  createContractAlly,
  faceContractAlly,
  retireContractAlly,
  syncContractAllyPresentation,
  type ContractAllyInstance,
  type ContractAllySpec,
} from "../../entities/ContractAlly";
import {
  healerRangePx,
  trapperSnareRadiusPx,
  woundedInHealRange,
  enemyInSnare,
  type HealTarget,
} from "../../entities/contractAllyRoles";
import {
  CONTRACT_HEAL_CHASE_MUL,
  CONTRACT_SUPPORT_LANE_SPREAD_WU,
  CONTRACT_SUPPORT_PANIC_MELEE_WU,
  CONTRACT_SUPPORT_RETREAT_WU,
  CONTRACT_THREAT_SCAN_WU,
  CONTRACT_TRAP_SNARE_RANGE_WU,
  clampPointToRadius,
  decideSupportIntent,
  decideTankIntent,
  estimateThreatDirection,
  lateralOffsetPx,
  pickHealPatient,
  pickSnarePrey,
  pickTankSquadTarget,
  type ContractAllyIntent,
  type SquadAllyView,
  type ThreatFieldSign,
} from "../../entities/contractAllySquadAi";
import {
  createSolidRectIndex,
  settleSolidBody,
  type CircleBody,
  type SolidRect,
} from "../../entities/allyBodySeparation";
import {
  enemyCollisionBodyRadius,
  enemyPathClearancePx,
  playerBodyRadiusPx,
} from "../../entities/entityPhysics";
import type { SaveGame } from "../../core/save/saveTypes";
import {
  DEFAULT_ALLY_SQUAD_ORDER,
  normalizeAllySquadOrder,
  type AllySquadOrder,
} from "../../core/save/allySquadOrder";
import type { NavGrid, NavPeerAgent } from "../../pathfinding/grid";
import { NavPeerRowBuffer, followNavPath } from "../../pathfinding/navigation";
import type { AllyHudDisposition } from "../../ui/hud/allyNameplate";
import { tuning } from "../../tuning/gameTuning";
import {
  allyOutsideHoldLeash,
  enemiesForSquadOrder,
  enemiesThreateningMember,
  healBodiesInsideLeash,
  livingEnemiesWithin,
  squadOrderAnchor,
  squadOrderTuning,
} from "../../entities/contractAllyOrders";

/** World units between spawn slots beside the hero. */
export const CONTRACT_SPAWN_GAP_WU = 44;

function roleTickOrder(role: ContractAllyInstance["spec"]["role"]): number {
  if (role === "tank") return 0;
  if (role === "trapper") return 1;
  return 2;
}

export type DefenseContractAlliesHost = {
  scene: Phaser.Scene;
  wu: (n: number) => number;
  player: () => { x: number; y: number; damageable: Damageable };
  enemies: () => readonly EnemyInstance[];
  navGrid: () => NavGrid;
  /** Rocks and solid props: bodies never stand inside them. */
  obstacles: () => readonly SolidRect[];
  bounds: () => { x: number; y: number; width: number; height: number };
  applySlow: (enemyId: string, slowPct: number, durationMs: number) => void;
  /** A contract ally died here (Bone Wall). */
  onAllyDeathAt?: ((x: number, y: number) => void) | undefined;
  /**
   * Open-field axis used when no enemy is visible (`+1` south, `-1` north).
   * Adventure omits this and defaults to `+1`.
   */
  threatFieldSign?: () => ThreatFieldSign;
  /** Saved squad order; omitted hosts stay on Follow. */
  squadOrder?: () => AllySquadOrder;
};

type ContractSnare = {
  x: number;
  y: number;
  radiusPx: number;
  slowPct: number;
  slowMs: number;
  lifeMs: number;
  gfx: Phaser.GameObjects.Arc;
};

/**
 * Contracts (`save.allies`) fight beside the hero for their remaining nights.
 * Tanks peel and intercept, healers hold the rear and pulse, trappers snare
 * the approach. Death only removes the night's body; the contract is never
 * lost here. Both movement and settling use the shared A* nav grid.
 */
export class DefenseContractAllies {
  private allies: ContractAllyInstance[] = [];
  private snares: ContractSnare[] = [];
  private serial = 0;
  private readonly livingScratch: ContractAllyInstance[] = [];
  private readonly peerRows = new NavPeerRowBuffer();
  private readonly peerAgents: NavPeerAgent[] = [];
  private readonly settleBodies: CircleBody[] = [];
  private readonly blockers: CircleBody[] = [];
  private readonly heroBody: CircleBody = { x: 0, y: 0, radius: 0 };
  private squadOrder: AllySquadOrder = DEFAULT_ALLY_SQUAD_ORDER;
  private holdPost: { x: number; y: number } | null = null;
  private holdMarker: Phaser.GameObjects.Container | null = null;

  constructor(private readonly host: DefenseContractAlliesHost) {}

  /** Current squad order (Follow when the save omitted it). */
  currentOrder(): AllySquadOrder {
    return this.squadOrder;
  }

  /** Posted Hold spot, or null when the squad is not holding. */
  currentHoldPost(): { x: number; y: number } | null {
    return this.holdPost ? { ...this.holdPost } : null;
  }

  /**
   * Apply a player order. Hold captures the hero's current spot as the post.
   */
  setSquadOrder(order: AllySquadOrder): void {
    this.squadOrder = normalizeAllySquadOrder(order);
    if (this.squadOrder === "hold") {
      const hero = this.host.player();
      this.holdPost = { x: hero.x, y: hero.y };
    } else {
      this.holdPost = null;
    }
    this.syncHoldMarker();
  }

  /** Spawn one body per active contract, from its `allies.json` row. */
  spawnNight(
    contracts: readonly NonNullable<SaveGame["allies"]>[number][],
    alliesCfg: AlliesConfig,
    enemyDefs: Readonly<Record<string, EnemyDef>>,
  ): void {
    this.setSquadOrder(this.host.squadOrder?.() ?? DEFAULT_ALLY_SQUAD_ORDER);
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
      const lane = contract.spawnLane ?? def.defenseSpawn.lane;
      const y = lane === "north" ? p.y - laneOffset : p.y + laneOffset;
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
    this.refreshLiving();
    return this.intentFor(ally, this.squadContext(), new Set()).kind ===
      "attack"
      ? "attacking"
      : "idle_follow";
  }

  private threatFieldSign(): ThreatFieldSign {
    return this.host.threatFieldSign?.() ?? 1;
  }

  tick(deltaMs: number): void {
    this.refreshPeerRows();
    this.refreshLiving();
    if (this.squadOrder === "hold" && !this.holdPost) {
      const hero = this.host.player();
      this.holdPost = { x: hero.x, y: hero.y };
    }
    this.syncHoldMarker();
    const squad = this.squadContext();
    const claimed = new Set<string>();
    for (const ally of this.livingScratch) {
      ally.moving = false;
      this.tickRoleSupport(ally, deltaMs, squad);
    }
    const ordered = this.livingScratch
      .slice()
      .sort((a, b) => roleTickOrder(a.spec.role) - roleTickOrder(b.spec.role));
    for (const ally of ordered) {
      const intent = this.intentFor(ally, squad, claimed);
      if (intent.kind === "attack") claimed.add(intent.enemy.id);
      this.actOnIntent(ally, intent, deltaMs);
    }
    this.tickSnares(deltaMs);
    this.settleAllies();
    this.syncPresentation(deltaMs);
    this.dropDead();
  }

  private syncPresentation(deltaMs: number): void {
    for (const ally of this.livingScratch) {
      ally.supportActionMs = Math.max(0, ally.supportActionMs - deltaMs);
      syncContractAllyPresentation(ally);
    }
  }

  private squadContext(): {
    hero: { x: number; y: number };
    anchor: { x: number; y: number };
    enemies: readonly EnemyInstance[];
    kiteEnemies: readonly EnemyInstance[];
    threatDir: { x: number; y: number };
    tanks: SquadAllyView[];
    supports: SquadAllyView[];
    bodies: HealTarget[];
    leashPx: number | null;
    heroLeashPx: number | null;
    supportFrontCapPx: number | null;
    tankLeadPx: number;
    interceptMul: number;
    supportAnchorPx: number;
    peelPx: number;
    regroupThreatPx: number | null;
  } {
    const hero = this.host.player();
    const tuningForOrder = squadOrderTuning(this.squadOrder);
    const leashPx =
      tuningForOrder.leashWu === null
        ? null
        : this.host.wu(tuningForOrder.leashWu);
    const heroLeashPx =
      tuningForOrder.heroLeashWu === null
        ? null
        : this.host.wu(tuningForOrder.heroLeashWu);
    const anchor = squadOrderAnchor(this.squadOrder, hero, this.holdPost);
    const living = livingEnemiesWithin(this.host.enemies(), hero, null);
    let enemies = enemiesForSquadOrder(this.host.enemies(), anchor, leashPx);
    if (heroLeashPx !== null) {
      enemies = livingEnemiesWithin(enemies, hero, heroLeashPx);
    }
    const tanks: SquadAllyView[] = [];
    const supports: SquadAllyView[] = [];
    for (const ally of this.livingScratch) {
      const view = {
        id: ally.id,
        role: ally.spec.role,
        x: ally.sprite.x,
        y: ally.sprite.y,
      };
      if (ally.spec.role === "tank") tanks.push(view);
      else supports.push(view);
    }
    return {
      hero,
      anchor,
      enemies,
      kiteEnemies: leashPx === null ? enemies : living,
      threatDir: estimateThreatDirection(
        anchor,
        enemies,
        this.host.wu(CONTRACT_THREAT_SCAN_WU),
        this.threatFieldSign(),
      ),
      tanks,
      supports,
      bodies: this.healBodies(),
      leashPx,
      heroLeashPx,
      supportFrontCapPx:
        tuningForOrder.supportFrontCapWu === null
          ? null
          : this.host.wu(tuningForOrder.supportFrontCapWu),
      tankLeadPx: this.host.wu(tuningForOrder.tankLeadWu),
      interceptMul: tuningForOrder.interceptMul,
      supportAnchorPx: this.host.wu(tuningForOrder.supportAnchorWu),
      peelPx: this.host.wu(tuningForOrder.peelWu),
      regroupThreatPx:
        tuningForOrder.regroupThreatWu === null
          ? null
          : this.host.wu(tuningForOrder.regroupThreatWu),
    };
  }

  private intentFor(
    ally: ContractAllyInstance,
    squad: ReturnType<DefenseContractAllies["squadContext"]>,
    claimed: ReadonlySet<string>,
  ): ContractAllyIntent {
    const view: SquadAllyView = {
      id: ally.id,
      role: ally.spec.role,
      x: ally.sprite.x,
      y: ally.sprite.y,
    };
    if (
      squad.leashPx !== null &&
      allyOutsideHoldLeash(view, squad.anchor, squad.leashPx)
    ) {
      return {
        kind: "move",
        x: squad.anchor.x,
        y: squad.anchor.y,
        stopPx: 16,
        goalId: "hero",
      };
    }
    if (ally.spec.role === "tank" && isTankKit(ally.spec.kit)) {
      return this.clampIntent(
        this.tankIntentFor(
          view,
          squad,
          claimed,
          this.host.wu(ally.spec.kit.interceptRangeWu) * squad.interceptMul,
        ),
        squad,
      );
    }
    return this.clampIntent(this.supportIntentFor(ally, view, squad), squad);
  }

  private tankIntentFor(
    view: SquadAllyView,
    squad: ReturnType<DefenseContractAllies["squadContext"]>,
    claimed: ReadonlySet<string>,
    interceptPx: number,
  ): ContractAllyIntent {
    const fight =
      squad.regroupThreatPx === null
        ? squad.enemies
        : enemiesThreateningMember(
            squad.enemies,
            squad.hero,
            view,
            squad.regroupThreatPx,
          );
    const target = pickTankSquadTarget(
      view,
      squad.anchor,
      fight,
      squad.supports,
      interceptPx,
      squad.peelPx,
      claimed,
    );
    return decideTankIntent(
      view,
      squad.anchor,
      target,
      squad.threatDir,
      squad.tankLeadPx,
      18,
    );
  }

  private supportIntentFor(
    ally: ContractAllyInstance,
    view: SquadAllyView,
    squad: ReturnType<DefenseContractAllies["squadContext"]>,
  ): ContractAllyIntent {
    const input = {
      ally: view,
      hero: squad.anchor,
      enemies: squad.kiteEnemies,
      threatDir: squad.threatDir,
      tanks: squad.tanks,
      bounds: this.host.bounds(),
      retreatPx: this.host.wu(CONTRACT_SUPPORT_RETREAT_WU),
      panicPx: this.host.wu(CONTRACT_SUPPORT_PANIC_MELEE_WU),
      anchorPx: squad.supportAnchorPx,
      lateralPx: lateralOffsetPx(
        ally.allyId,
        this.host.wu(CONTRACT_SUPPORT_LANE_SPREAD_WU),
      ),
      ...(squad.supportFrontCapPx === null
        ? {}
        : { frontCapPx: squad.supportFrontCapPx }),
    };
    if (ally.spec.role === "healer" && isHealerKit(ally.spec.kit)) {
      const healPx = healerRangePx(ally.spec.kit, this.host.wu);
      const patients =
        squad.leashPx === null
          ? squad.bodies
          : healBodiesInsideLeash(squad.bodies, squad.anchor, squad.leashPx);
      const patient = pickHealPatient(patients);
      return decideSupportIntent({
        ...input,
        healPx,
        chaseHealPx: healPx * CONTRACT_HEAL_CHASE_MUL,
        ...(patient ? { patient } : {}),
      });
    }
    return decideSupportIntent(input);
  }

  private clampIntent(
    intent: ContractAllyIntent,
    squad: ReturnType<DefenseContractAllies["squadContext"]>,
  ): ContractAllyIntent {
    if (intent.kind !== "move") return intent;
    const leashPx = squad.leashPx ?? squad.heroLeashPx;
    if (leashPx === null) return intent;
    const origin = squad.leashPx === null ? squad.hero : squad.anchor;
    const clamped = clampPointToRadius(
      { x: intent.x, y: intent.y },
      origin,
      leashPx,
    );
    return { ...intent, x: clamped.x, y: clamped.y };
  }

  private actOnIntent(
    ally: ContractAllyInstance,
    intent: ContractAllyIntent,
    deltaMs: number,
  ): void {
    if (intent.kind === "hold") return;
    if (intent.kind === "move") {
      this.pathTo(
        ally,
        intent.x,
        intent.y,
        deltaMs,
        intent.stopPx,
        intent.goalId,
      );
      return;
    }
    this.tickAttack(ally, intent.enemy, deltaMs);
    if (ally.phase !== "idle") return;
    this.pathTo(
      ally,
      intent.enemy.sprite.x,
      intent.enemy.sprite.y,
      deltaMs,
      this.host.wu(ally.spec.rangeWu * 0.8),
      intent.enemy.id,
    );
  }

  private tickRoleSupport(
    ally: ContractAllyInstance,
    deltaMs: number,
    squad: ReturnType<DefenseContractAllies["squadContext"]>,
  ): void {
    if (ally.spec.role === "healer") this.tickHealer(ally, deltaMs);
    if (ally.spec.role === "trapper") this.tickTrapper(ally, deltaMs, squad);
  }

  private tickHealer(ally: ContractAllyInstance, deltaMs: number): void {
    if (!isHealerKit(ally.spec.kit)) return;
    ally.healCooldownMs = Math.max(0, ally.healCooldownMs - deltaMs);
    if (ally.healCooldownMs > 0) return;
    const wounded = woundedInHealRange(
      { x: ally.sprite.x, y: ally.sprite.y },
      this.healBodies(),
      healerRangePx(ally.spec.kit, this.host.wu),
    );
    if (wounded.length === 0) return;
    for (const body of wounded) {
      applyHealAmount(body.damageable, ally.spec.kit.healAmount);
    }
    const patient = pickHealPatient(wounded) ?? wounded[0]!;
    beginContractAllySupportAction(ally, patient.x, patient.y);
    ally.healCooldownMs = ally.spec.kit.healIntervalMs;
  }

  private healBodies(): HealTarget[] {
    const hero = this.host.player();
    const bodies: HealTarget[] = [
      { x: hero.x, y: hero.y, damageable: hero.damageable },
    ];
    for (const ally of this.livingScratch) {
      bodies.push({
        x: ally.sprite.x,
        y: ally.sprite.y,
        damageable: ally.damageable,
      });
    }
    return bodies;
  }

  private tickTrapper(
    ally: ContractAllyInstance,
    deltaMs: number,
    squad: ReturnType<DefenseContractAllies["squadContext"]>,
  ): void {
    if (!isTrapperKit(ally.spec.kit)) return;
    ally.snareCooldownMs = Math.max(0, ally.snareCooldownMs - deltaMs);
    if (ally.snareCooldownMs > 0) return;
    const prey = pickSnarePrey(
      { x: ally.sprite.x, y: ally.sprite.y },
      squad.anchor,
      squad.supports,
      squad.enemies,
      this.host.wu(CONTRACT_TRAP_SNARE_RANGE_WU),
    );
    if (!prey) return;
    this.dropSnare(ally.spec.kit, prey.sprite.x, prey.sprite.y);
    beginContractAllySupportAction(ally, prey.sprite.x, prey.sprite.y);
    ally.snareCooldownMs = ally.spec.kit.snareCooldownMs;
  }

  private dropSnare(
    kit: ContractAllyInstance["spec"]["kit"],
    x: number,
    y: number,
  ): void {
    if (!isTrapperKit(kit)) return;
    while (this.snares.length >= kit.maxSnares) {
      this.retireSnare(this.snares.shift()!);
    }
    const radiusPx = trapperSnareRadiusPx(kit, this.host.wu);
    const gfx = this.host.scene.add
      .circle(x, y, radiusPx, 0xc4a35a, 0.28)
      .setStrokeStyle(2, 0xe8d5a3, 0.9)
      .setDepth(DEFENSE_RENDER_DEPTH.structureFloor);
    this.snares.push({
      x,
      y,
      radiusPx,
      slowPct: kit.snareSlowPct,
      slowMs: kit.snareSlowMs,
      lifeMs: kit.snareLifeMs,
      gfx,
    });
  }

  private tickSnares(deltaMs: number): void {
    let write = 0;
    for (const snare of this.snares) {
      snare.lifeMs -= deltaMs;
      if (snare.lifeMs <= 0) {
        this.retireSnare(snare);
        continue;
      }
      for (const enemy of this.host.enemies()) {
        if (!enemy.damageable.alive) continue;
        if (
          !enemyInSnare(
            { x: enemy.sprite.x, y: enemy.sprite.y },
            snare,
            snare.radiusPx,
          )
        ) {
          continue;
        }
        this.host.applySlow(enemy.id, snare.slowPct, snare.slowMs);
      }
      this.snares[write++] = snare;
    }
    this.snares.length = write;
  }

  private retireSnare(snare: ContractSnare): void {
    snare.gfx.destroy();
  }

  private refreshLiving(): void {
    this.livingScratch.length = 0;
    for (const ally of this.allies) {
      if (ally.damageable.alive) this.livingScratch.push(ally);
    }
  }

  private refreshPeerRows(): void {
    this.peerRows.reset();
    const margin = tuning("entityPhysics").enemyPathClearanceMarginWu;
    const reg = this.host.scene.registry;
    for (const enemy of this.host.enemies()) {
      if (!enemy.damageable.alive) continue;
      this.peerRows.add(
        enemy.id,
        enemy.sprite.x,
        enemy.sprite.y,
        worldUnit(enemyPathClearancePx(enemy.defId), reg),
      );
    }
    for (const ally of this.allies) {
      if (!ally.damageable.alive) continue;
      this.peerRows.add(
        ally.id,
        ally.sprite.x,
        ally.sprite.y,
        this.host.wu(ally.spec.bodyRadiusWu + margin),
      );
    }
    const p = this.host.player();
    this.peerRows.add(
      "hero",
      p.x,
      p.y,
      this.host.wu(playerBodyRadiusPx() + margin),
    );
  }

  /**
   * Walk to a goal along the shared A* grid. The ally avoids props and every
   * other body (except the goal body itself), then the settle pass keeps
   * bodies from overlapping after the move.
   */
  private pathTo(
    ally: ContractAllyInstance,
    goalX: number,
    goalY: number,
    deltaMs: number,
    stopPx: number,
    goalId: string,
  ): void {
    if (Math.hypot(goalX - ally.sprite.x, goalY - ally.sprite.y) <= stopPx) {
      return;
    }
    const peerAgents = this.peerAgents;
    peerAgents.length = 0;
    for (const row of this.peerRows.rows) {
      // The ally itself and its goal stay reachable; every other body (props,
      // allies, enemies and the hero) is a peer to route around.
      if (row.id === ally.id || row.id === goalId) continue;
      peerAgents.push(row);
    }
    const field = this.host.bounds();
    const pathing = tuning("enemyAi").pathing;
    const margin = tuning("entityPhysics").enemyPathClearanceMarginWu;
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
        waypointRadius: this.host.wu(pathing.waypointRadiusWu),
        replanMs: pathing.replanMs,
        stallMs: pathing.stallMs,
        stallProgressPx: this.host.wu(pathing.stallProgressWu),
        agentClearancePx: this.host.wu(ally.spec.bodyRadiusWu + margin),
        peerAgents,
        speedPxPerSec: this.host.wu(ally.spec.moveSpeedWu),
        stopPx,
      },
    );
    if (!move.moved) return;
    ally.sprite.x = move.x;
    ally.sprite.y = move.y;
    ally.moving = true;
    faceContractAlly(ally, move.dx, move.dy);
  }

  private settleAllies(): void {
    if (this.livingScratch.length === 0) return;
    const field = this.host.bounds();
    const p = this.host.player();
    this.heroBody.x = p.x;
    this.heroBody.y = p.y;
    this.heroBody.radius = this.host.wu(playerBodyRadiusPx());
    const obstacles = this.host.obstacles();
    const rectIndex = createSolidRectIndex(obstacles);
    for (let i = 0; i < this.livingScratch.length; i++) {
      const ally = this.livingScratch[i]!;
      let body = this.settleBodies[i];
      if (!body) {
        body = { x: 0, y: 0, radius: 0 };
        this.settleBodies[i] = body;
      }
      body.x = ally.sprite.x;
      body.y = ally.sprite.y;
      body.radius = this.host.wu(ally.spec.bodyRadiusWu);
    }
    for (let i = 0; i < this.livingScratch.length; i++) {
      const ally = this.livingScratch[i]!;
      const body = this.settleBodies[i]!;
      const radius = body.radius;
      this.blockers.length = 0;
      this.blockers.push(this.heroBody);
      for (let j = 0; j < this.livingScratch.length; j++) {
        if (j === i) continue;
        this.blockers.push(this.settleBodies[j]!);
      }
      settleSolidBody(
        body,
        {
          bounds: {
            minX: field.x + radius,
            minY: field.y + radius,
            maxX: field.x + field.width - radius,
            maxY: field.y + field.height - radius,
          },
          obstacles,
          rectIndex,
          blockers: this.blockers,
        },
        ally.safe,
      );
      if (body.x !== ally.sprite.x || body.y !== ally.sprite.y) {
        ally.sprite.x = body.x;
        ally.sprite.y = body.y;
      }
    }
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
      this.host.onAllyDeathAt?.(ally.sprite.x, ally.sprite.y);
      retireContractAlly(ally, true);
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
    for (const snare of this.snares) this.retireSnare(snare);
    this.allies = [];
    this.snares = [];
    this.serial = 0;
    this.livingScratch.length = 0;
    this.peerRows.reset();
    this.peerAgents.length = 0;
    this.holdPost = null;
    this.retireHoldMarker();
  }

  private syncHoldMarker(): void {
    if (this.squadOrder !== "hold" || !this.holdPost) {
      this.retireHoldMarker();
      return;
    }
    if (!this.holdMarker) {
      const r = this.host.wu(18);
      const outline = this.host.scene.add
        .circle(0, 0, r + this.host.wu(4), 0x1a1208, 0.42)
        .setStrokeStyle(this.host.wu(4), 0x1a1208, 0.95);
      const disc = this.host.scene.add
        .circle(0, 0, r, 0xfbbf24, 0.5)
        .setStrokeStyle(this.host.wu(3), 0xfde68a, 1);
      const pole = this.host.scene.add.rectangle(
        0,
        -this.host.wu(20),
        this.host.wu(3),
        this.host.wu(26),
        0x3b2a14,
        1,
      );
      const banner = this.host.scene.add.rectangle(
        this.host.wu(9),
        -this.host.wu(28),
        this.host.wu(16),
        this.host.wu(10),
        0xfbbf24,
        1,
      );
      this.holdMarker = this.host.scene.add
        .container(this.holdPost.x, this.holdPost.y, [
          outline,
          disc,
          pole,
          banner,
        ])
        .setDepth(DEFENSE_RENDER_DEPTH.structureFloor);
      return;
    }
    this.holdMarker.setPosition(this.holdPost.x, this.holdPost.y);
  }

  private retireHoldMarker(): void {
    this.holdMarker?.destroy();
    this.holdMarker = null;
  }
}
