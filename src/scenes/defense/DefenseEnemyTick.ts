import { playerTuning } from "../../config/player";
import {
  enemyCombatTick,
  type EnemyPlayerHit,
} from "../../combat/enemyCombatModules";
import type { EnemyAttackTarget } from "../../entities/EnemyCombat";
import { tuning } from "../../tuning/gameTuning";
import Phaser from "phaser";
import { applyDamage, enemyHit } from "../../combat/rules/DamageSystem";
import { arcHitboxHitsTarget } from "../../combat/rules/Hitbox";
import { updateEnemyBrain } from "../../ai/EnemyBrain";
import {
  createPlayerAggroProbe,
  pickEnemyTarget,
  wallCombatPoint,
  type WallSpotCrowd,
  type WallSpotScanEntry,
} from "../../ai/brainShared";
import {
  playerAggroRadiusWu,
  playerIncomingDamageMult,
} from "../../combat/rules/shadowformRuntime";
import {
  debugDisablePlayerAggro,
  debugInfiniteWallHp,
} from "../../debug/debugCombat";
import type { NavGrid, NavPeerAgent } from "../../pathfinding/grid";
import type { EnemyPeerAlly } from "../../ai/behaviors/types";
import {
  updateEnemySpriteFacing,
  type EnemyInstance,
} from "../../entities/Enemy";
import {
  defensePlayBoundsInset,
  enemyCollisionBodyRadius,
  enemyPathClearancePx,
  enforceEnemyDefenseBounds,
} from "../../entities/entityPhysics";
import { defenseMapNoWall } from "../../config/defense";
import {
  defenseGateSpan,
  defenseHalfHeight,
  defenseHalfWidth,
  defenseMapGameplay,
} from "../../config/defense";
import { worldDisplayPx, worldUnit } from "../../config/worldScale";
import { interruptEnemyAttack } from "../../entities/enemyRanged/attackInterrupt";
import type { StructureTarget } from "../../entities/EnemyRangedCombat";
import type { EnemyProjectile } from "../../entities/Projectile";
import type { Damageable, DamageType } from "../../combat/rules/DamageSystem";
import type { EnemyOnHitPlayerDebuff } from "../../combat/rules/playerDebuffs";
import type { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import {
  decayEnemyKnockback,
  setEnemyChaseVelocity,
} from "../../combat/rules/enemyKnockback";
import { updateEnemyNameplate } from "../../ui/hud/enemyNameplate";
import { enemyStatusHpBarColors } from "../../ui/hud/enemyStatusHpBar";
import { SPRITE_DISPLAY } from "../../content/assets";
import {
  type BreachStructuresView,
  resolveBreachAttack,
} from "./DefenseEnemyBreach";
import type { ImpactMaterial } from "../../combat/fx/ImpactDebrisFx";
import { syncEliteAura } from "./EliteEnemyFx";
import {
  createSolidRectIndex,
  settleSolidBody,
  type CircleBody,
  type SolidRect,
  type SolidRectIndex,
} from "../../entities/allyBodySeparation";
import { applyEnemySupport } from "./enemySupportTick";
import { isE2EEnabled } from "../../e2e/e2eMode";
import { recordEnemyAlive, recordEnemyWallHit } from "../../e2e/enemyTally";

export type DefenseEnemyTickHost = {
  scene: Phaser.Scene;
  registry: Phaser.Data.DataManager;
  navGrid: NavGrid;
  enemies: EnemyInstance[];
  enemyProjectiles: EnemyProjectile[];
  enemySpellStatus: EnemySpellStatusMap;
  enemyPathGoals: Map<
    string,
    { targetKind: "wall" | "player"; x: number; y: number }
  >;
  /** Night structures (breach targets); null when the run has none. */
  structures?: BreachStructuresView | null | undefined;
  wallHp: number;
  playerInvulnMs: number;
  playerHurtbox: {
    x: number;
    y: number;
    radius: number;
    damageable: Damageable;
  };
  nextProjectileId: (prefix: string) => string;
  maskWorldObject?: (go: Phaser.GameObjects.GameObject) => void;
  endlessInfiniteHp?: boolean;
  /** An enemy hit the player (riposte window). */
  onPlayerHit?: () => void;
  /** A melee hit landed on the player, with the enemy that dealt it. */
  onPlayerMeleeHit?: (enemyId: string) => void;
  /** Enemy kit debuffs after a player hit (melee or zone). */
  onPlayerDebuffs?: (debuffs: readonly EnemyOnHitPlayerDebuff[]) => void;
  /** A wall / structure took a hit: impact point and what it is made of. */
  onWallImpact?: (x: number, y: number, material: ImpactMaterial) => void;
  /** HP the night wall actually lost to a hit (structures report separately). */
  onWallDamaged?: (amount: number) => void;
  /** A hit landed on the town wall: wall defenses may answer (Ward Stones). */
  onWallDefenseWallHit?: (
    enemy: EnemyInstance,
    impactAt: { x: number; y: number },
  ) => void;
  /** Living zombies: an enemy takes the closer of these and the player. */
  allies?: readonly EnemyAggroAlly[] | undefined;
  /** Rocks and live structure footprints: a body is never left inside one. */
  obstacleBlockers?: readonly SolidRect[] | undefined;
  /** Every living body: a swing that lands also catches these in its arc. */
  swingAllies?: readonly EnemyAggroAlly[] | undefined;
  /** Land a swing on an ally (the scene applies the ally's own mitigation). */
  damageAlly?:
    | ((
        allyId: string,
        amount: number,
        damageType: DamageType,
        attackerId?: string,
      ) => void)
    | undefined;
  /** The field edge would not hold an enemy: it took the nearest free spot. */
  onBodyRescue?: (() => void) | undefined;
};

/** A risen body an enemy can reach. */
export type EnemyAggroAlly = {
  id: string;
  x: number;
  y: number;
  radius: number;
  damageable: Damageable;
};

/**
 * Which body one enemy goes for: the player or a zombie, whichever it is
 * closer to. Same aggro radius and priority for both, so a zombie parked in
 * front of a pack soaks it.
 */
function pickAggroTarget(
  enemy: EnemyInstance,
  px: number,
  py: number,
  playerRadius: number,
  playerDamageable: Damageable,
  allies: readonly EnemyAggroAlly[] | undefined,
  registry: Phaser.Data.DataManager,
): EnemyAggroAlly {
  const ignorePlayer = debugDisablePlayerAggro(registry);
  let best: EnemyAggroAlly | undefined;
  let bestD = Number.POSITIVE_INFINITY;
  if (!ignorePlayer) {
    best = {
      id: "player",
      x: px,
      y: py,
      radius: playerRadius,
      damageable: playerDamageable,
    };
    bestD = Math.hypot(px - enemy.sprite.x, py - enemy.sprite.y);
  }
  for (const ally of allies ?? []) {
    if (!ally.damageable.alive) continue;
    const d = Math.hypot(ally.x - enemy.sprite.x, ally.y - enemy.sprite.y);
    if (d < bestD) {
      bestD = d;
      best = ally;
    }
  }
  return (
    best ?? {
      id: "player",
      x: px,
      y: py,
      radius: playerRadius,
      damageable: playerDamageable,
    }
  );
}

export type DefenseEnemyTickResult = {
  wallHp: number;
  playerInvulnMs: number;
  enemyProjectiles: EnemyProjectile[];
};

/**
 * The last place each enemy stood clear: the settle's rescue fallback when a
 * field edge and a body pin it with no free spot in reach. Keyed by the enemy
 * instance, so a retired enemy's entry is collected with it.
 */
const safeSpots = new WeakMap<EnemyInstance, { x: number; y: number }>();

/**
 * A standing risen zombie is a wall. An enemy that walks into one is pushed
 * back out of it and the zombie never moves, so a line of bodies holds against
 * the crowd. Wraiths fly and are not in `host.allies`, so only zombies block.
 * The same pass keeps the enemy out of rocks and structures and finds it the
 * nearest free spot when the field edge would clamp it back into a body.
 */
function settleEnemyBody(
  host: DefenseEnemyTickHost,
  enemy: EnemyInstance,
  bodyRadiusPx: number,
  blockers: readonly CircleBody[],
  rectIndex: SolidRectIndex | undefined,
  obstacleRects: readonly SolidRect[],
): void {
  const body = { x: enemy.sprite.x, y: enemy.sprite.y, radius: bodyRadiusPx };
  let safe = safeSpots.get(enemy);
  if (!safe) {
    safe = { x: enemy.sprite.x, y: enemy.sprite.y };
    safeSpots.set(enemy, safe);
  }
  const rescued = settleSolidBody(
    body,
    {
      bounds: defensePlayBoundsInset(bodyRadiusPx, host.registry),
      obstacles: obstacleRects,
      rectIndex,
      blockers,
    },
    safe,
  );
  if (rescued) host.onBodyRescue?.();
  if (body.x === enemy.sprite.x && body.y === enemy.sprite.y) return;
  enemy.sprite.setPosition(body.x, body.y);
}

/**
 * A body spawned past the field's side edge is still walking in: it is not held
 * to the play bounds until it steps onto the field, so its spawn stays off
 * camera. Clears the flag on entry. A body merely knocked out of bounds was
 * never flagged and is clamped as before.
 */
function stillEnteringField(
  enemy: EnemyInstance,
  bodyRadiusPx: number,
  registry: Phaser.Data.DataManager,
): boolean {
  if (!enemy.enteringField) return false;
  const onField =
    Math.abs(enemy.sprite.x) <= defenseHalfWidth(registry) - bodyRadiusPx &&
    Math.abs(enemy.sprite.y) <= defenseHalfHeight(registry) - bodyRadiusPx;
  if (onField) {
    enemy.enteringField = false;
    return false;
  }
  return true;
}

/** Clamp a body to the field, unless it is still walking in from the side. */
function holdOrEnterField(
  host: DefenseEnemyTickHost,
  enemy: EnemyInstance,
  bodyRadiusPx: number,
): void {
  if (stillEnteringField(enemy, bodyRadiusPx, host.registry)) return;
  enforceEnemyDefenseBounds(enemy, bodyRadiusPx);
}

/**
 * Keep a body on the field and out of rocks, zombies and the hero. A side-spawn
 * walk-in is exempt until it steps onto the field, so its spawn stays off camera.
 */
function holdEnemyOnField(
  host: DefenseEnemyTickHost,
  enemy: EnemyInstance,
  bodyRadiusPx: number,
  blockers: readonly CircleBody[],
  rectIndex: SolidRectIndex | undefined,
  obstacleRects: readonly SolidRect[],
): void {
  if (stillEnteringField(enemy, bodyRadiusPx, host.registry)) return;
  enforceEnemyDefenseBounds(enemy, bodyRadiusPx);
  settleEnemyBody(
    host,
    enemy,
    bodyRadiusPx,
    blockers,
    rectIndex,
    obstacleRects,
  );
}

/** A zombie body used as a moving path obstacle, with the id that owns it. */
type ZombiePathPeer = { id: string } & NavPeerAgent;

/**
 * Reused each frame: the wall scan rows and the crowd object a brain reads.
 * Only one tick runs at a time, so pooling the rows keeps a busy night from
 * allocating one row per body per frame.
 */
const wallScanRows: WallSpotScanEntry[] = [];
const wallCrowd: WallSpotCrowd = { scan: wallScanRows, selfId: "" };

/** Refresh the frame's wall scan: every live body, sorted by x. */
function refreshWallScan(enemies: readonly EnemyInstance[]): void {
  while (wallScanRows.length < enemies.length) {
    wallScanRows.push({ x: 0, y: 0, id: "", wallBound: true });
  }
  wallScanRows.length = enemies.length;
  for (let i = 0; i < enemies.length; i++) {
    const enemy = enemies[i]!;
    const row = wallScanRows[i]!;
    row.x = enemy.sprite.x;
    row.y = enemy.sprite.y;
    row.id = enemy.id;
    row.wallBound = enemy.nav.targetKind !== "player";
  }
  wallScanRows.sort((a, b) => a.x - b.x);
}

/**
 * One enemy's peer rows: every other live enemy, positions refreshed. The two
 * output arrays are refilled in place, so a crowd allocates no pair per enemy.
 * `selfIndex` is the enemy's own row, which is skipped.
 */
function fillPeerRows(
  liveEnemies: readonly EnemyInstance[],
  selfIndex: number,
  agentRows: readonly NavPeerAgent[],
  allyRows: readonly EnemyPeerAlly[],
  peerAgents: NavPeerAgent[],
  peerAllies: EnemyPeerAlly[],
): void {
  let out = 0;
  for (let i = 0; i < liveEnemies.length; i++) {
    if (i === selfIndex) continue;
    const o = liveEnemies[i]!;
    const agent = agentRows[i]!;
    const ally = allyRows[i]!;
    agent.x = ally.x = o.sprite.x;
    agent.y = ally.y = o.sprite.y;
    // A body that turned on the hero no longer holds a wall standing spot.
    ally.wallBound = o.nav.targetKind !== "player";
    peerAgents[out] = agent;
    peerAllies[out] = ally;
    out++;
  }
  peerAgents.length = out;
  peerAllies.length = out;
}

/** The body or structure one enemy swings at this frame. */
function resolveAttackTarget(
  host: DefenseEnemyTickHost,
  e: EnemyInstance,
  breachAttack: ReturnType<typeof resolveBreachAttack>,
  combatTargetKind: "player" | "wall",
  aggro: EnemyAggroAlly,
): EnemyAttackTarget {
  if (breachAttack) {
    return {
      kind: "wall",
      x: breachAttack.x,
      y: breachAttack.y,
      structure: true,
    };
  }
  if (combatTargetKind === "player") {
    return {
      kind: "player",
      x: aggro.x,
      y: aggro.y,
      radius: aggro.radius,
      damageable: aggro.damageable,
    };
  }
  return {
    kind: "wall",
    ...wallCombatPoint(e.sprite.x, host.scene.registry),
  };
}

/** Whether `x` lies under the gate span of the north wall. */
function gateHoldsX(x: number, registry: Phaser.Data.DataManager): boolean {
  const gate = defenseGateSpan(registry);
  return x >= gate.leftX && x <= gate.rightX;
}

/** A landed wall hit: breach structures first, otherwise the night wall. */
function wallHitHandler(
  host: DefenseEnemyTickHost,
  e: EnemyInstance,
  breachAttack: ReturnType<typeof resolveBreachAttack>,
  impactAt: { x: number; y: number },
  subtractWallHp: (damage: number) => void,
): () => void {
  return () => {
    if (breachAttack) {
      // The structure's own material debris and sound come from `damage`.
      host.structures?.damage(breachAttack.uid, breachAttack.hitDamage);
      return;
    }
    const wallDamage = e.combatTuning.wall.damage;
    if (wallDamage <= 0) return;
    // A gate-defense map only loses wall HP where the gate stands: a hit beside
    // it shakes nothing.
    if (
      defenseMapGameplay().gateOnlyWallDamage &&
      !gateHoldsX(impactAt.x, host.scene.registry)
    ) {
      return;
    }
    if (!debugInfiniteWallHp(host.registry)) {
      subtractWallHp(wallDamage);
      if (isE2EEnabled()) recordEnemyWallHit(e.defId, wallDamage);
    }
    host.onWallImpact?.(impactAt.x, impactAt.y, "stone");
    host.onWallDefenseWallHit?.(e, impactAt);
  };
}

/**
 * Land `hit` on one body, honouring the player's guards and i-frames. Returns
 * the player's remaining invulnerability (unchanged unless the player was hit).
 */
function landSwingOn(
  host: DefenseEnemyTickHost,
  enemy: EnemyInstance,
  hit: EnemyPlayerHit,
  body: EnemyAggroAlly,
  playerInvulnMs: number,
  playerDamageable: Damageable,
): number {
  const player = body.damageable.team === "player";
  if (player) {
    if (playerInvulnMs > 0) return playerInvulnMs;
    // God mode (E2E) and endless infinite HP protect the player only: a risen
    // body must still take hits or ally damage cannot be exercised in tests.
    if (host.endlessInfiniteHp || host.registry.get("e2eGodMode")) {
      return playerInvulnMs;
    }
  }
  // The trailing id marks a melee attacker, which is what thorns hits back.
  applyDamage(
    body.damageable,
    enemyHit(
      hit.damage * (player ? playerIncomingDamageMult() : 1),
      enemy.damageType,
      "weapon",
      "melee",
      { attackerId: enemy.id, attackerCrit: hit, sourceEnemyId: enemy.id },
    ),
  );
  if (!player) return playerInvulnMs;
  host.onPlayerHit?.();
  host.onPlayerMeleeHit?.(enemy.id);
  if (hit.onHitPlayerDebuffs?.length) {
    host.onPlayerDebuffs?.(hit.onHitPlayerDebuffs);
  }
  playerDamageable.alive = playerDamageable.hp > 0;
  return playerTuning().playerHitInvulnMs;
}

/**
 * Land one enemy swing: on the body it chose, then on every other body standing
 * in its arc — the player, zombies and wraiths alike. The arc pass is a plain
 * hitbox test, so a wraith is caught even while the player is invulnerable or
 * in god mode.
 */
function resolveEnemyStrike(
  host: DefenseEnemyTickHost,
  enemy: EnemyInstance,
  hit: EnemyPlayerHit,
  target: EnemyAggroAlly,
  playerInvulnMs: number,
  playerDamageable: Damageable,
): number {
  if (hit.damage <= 0) return playerInvulnMs;
  const ignorePlayer = debugDisablePlayerAggro(host.registry);
  let invuln = landSwingOn(
    host,
    enemy,
    hit,
    target,
    playerInvulnMs,
    playerDamageable,
  );
  const melee = enemy.combatTuning.melee;
  if (!melee) return invuln;
  const arcHalf = Phaser.Math.DegToRad(melee.arcDeg / 2);
  const rangePx = worldUnit(melee.rangeWu, host.registry);
  const catches = (x: number, y: number, radius: number): boolean =>
    arcHitboxHitsTarget(
      enemy.sprite.x,
      enemy.sprite.y,
      enemy.combat.facing,
      rangePx,
      arcHalf,
      x,
      y,
      radius,
    );
  if (host.damageAlly) {
    for (const body of host.swingAllies ?? []) {
      if (body.id === target.id || !body.damageable.alive) continue;
      if (!catches(body.x, body.y, body.radius)) continue;
      host.damageAlly(body.id, hit.damage, enemy.damageType, enemy.id);
    }
  }
  const hurt = host.playerHurtbox;
  if (
    !ignorePlayer &&
    target.damageable.team !== "player" &&
    hurt.damageable.alive &&
    catches(hurt.x, hurt.y, hurt.radius)
  ) {
    invuln = landSwingOn(
      host,
      enemy,
      hit,
      {
        id: "player",
        x: hurt.x,
        y: hurt.y,
        radius: hurt.radius,
        damageable: hurt.damageable,
      },
      invuln,
      playerDamageable,
    );
  }
  return invuln;
}

/** Building targets for the building kits: centre and how far each body reaches. */
function collectStructureTargets(
  liveEnemies: readonly EnemyInstance[],
  structures: BreachStructuresView | null | undefined,
): StructureTarget[] {
  if (!liveEnemies.some((e) => e.caster || e.artillery)) return [];
  return (structures?.solids ?? [])
    .filter((s) => s.alive)
    .map((s) => ({
      uid: s.uid,
      x: s.rect.x,
      y: s.rect.y,
      radius: Math.hypot(s.rect.w, s.rect.h) / 2,
    }));
}

/** Path peers for the zombies standing this tick, with their clearance. */
function collectZombiePathPeers(
  host: DefenseEnemyTickHost,
  marginPx: number,
): ZombiePathPeer[] {
  const peers: ZombiePathPeer[] = [];
  for (const ally of host.allies ?? []) {
    if (!ally.damageable.alive) continue;
    peers.push({
      id: ally.id,
      x: ally.x,
      y: ally.y,
      clearancePx: ally.radius + marginPx,
    });
  }
  return peers;
}

/** E2E telemetry only: the tally is off outside a test page. */
function recordAliveIfEnabled(e: EnemyInstance, delta: number): void {
  if (isE2EEnabled()) recordEnemyAlive(e.defId, delta);
}

/** Per-enemy brain, behavior combat, wall damage, player hits. */
export function tickDefenseEnemies(
  host: DefenseEnemyTickHost,
  delta: number,
): DefenseEnemyTickResult {
  let wallHp = host.wallHp;
  let playerInvulnMs = host.playerInvulnMs;
  const enemyProjectiles = [...host.enemyProjectiles];
  const {
    x: px,
    y: py,
    radius: playerRadius,
    damageable: playerDamageable,
  } = host.playerHurtbox;

  host.enemyPathGoals.clear();
  host.structures?.beginTick();
  const liveEnemies = host.enemies.filter((e) => e.damageable.alive);
  // Herald auras and shaman heals land before any brain reads a speed.
  applyEnemySupport(liveEnemies, host.scene, delta, host.maskWorldObject);
  // Building targets for building kits, resolved once per tick instead of
  // once per gun on the field: centres and how far each body reaches.
  const structureTargets = collectStructureTargets(
    liveEnemies,
    host.structures,
  );
  const structures = host.structures;
  // Same aggro radius for every enemy this tick — scale it once, not per enemy.
  const combatAggroPx = worldUnit(
    playerAggroRadiusWu(tuning("enemyAi").playerAggroRadiusWu),
    host.registry,
  );
  // One LOS cache for the tick: the brain resolves the movement target and the
  // combat pick below resolves the attack target from the same positions.
  const playerAggroProbe = createPlayerAggroProbe();
  const ignorePlayerAggro = debugDisablePlayerAggro(host.registry);
  // One peer row per live enemy per frame (not per enemy pair). Positions are
  // refreshed before each enemy's brain update so earlier bound clamps this
  // frame are still seen, exactly as when the rows were rebuilt per enemy.
  const peerAgentRows: NavPeerAgent[] = liveEnemies.map((o) => ({
    x: 0,
    y: 0,
    clearancePx: worldUnit(enemyPathClearancePx(o.defId), host.registry),
  }));
  const peerAllyRows: EnemyPeerAlly[] = liveEnemies.map((o) => ({
    id: o.id,
    behavior: o.behavior,
    defId: o.defId,
    x: 0,
    y: 0,
  }));
  // Zombie path obstacles: a body radius plus the usual path margin, refreshed
  // once for the tick. Only bodies the enemy is not attacking go into a plan.
  const zombieMarginPx = worldUnit(
    tuning("entityPhysics").enemyPathClearanceMarginWu,
    host.registry,
  );
  const zombiePathPeers = collectZombiePathPeers(host, zombieMarginPx);
  // Bodies no enemy may overlap: every standing zombie and the hero.
  const settleBlockers: CircleBody[] = [
    ...(host.allies ?? []),
    host.playerHurtbox,
  ];
  // One peer-array pair for the whole loop: refilled before each brain update.
  const peerAgents: NavPeerAgent[] = [];
  const peerAllies: EnemyPeerAlly[] = [];
  // One broad phase for the frame's obstacle rects, and one sorted scan of the
  // wall bodies: both replace a per-enemy pass over the same geometry.
  const obstacleBlockers = [...(host.obstacleBlockers ?? [])];
  const obstacleIndex = createSolidRectIndex(obstacleBlockers);
  refreshWallScan(liveEnemies);
  const sapperTurrets = host.structures?.sapperTurretTargets();
  for (let enemyIndex = 0; enemyIndex < liveEnemies.length; enemyIndex++) {
    const e = liveEnemies[enemyIndex]!;
    recordAliveIfEnabled(e, delta);
    const bodyRadiusPx = worldUnit(
      enemyCollisionBodyRadius(e.defId),
      host.registry,
    );
    holdOrEnterField(host, e, bodyRadiusPx);

    const stunned = host.enemySpellStatus.isStunned(e.id);
    if (stunned) {
      interruptEnemyAttack(e);
      // A held body takes no push: knockback only ever moves an enemy through
      // the velocity set below, so dropping the impulse keeps it in place.
      e.knockbackVx = 0;
      e.knockbackVy = 0;
      setEnemyChaseVelocity(e, 0, 0);
      decayEnemyKnockback(e, delta);
      holdEnemyOnField(
        host,
        e,
        bodyRadiusPx,
        settleBlockers,
        obstacleIndex,
        obstacleBlockers,
      );
      continue;
    }
    fillPeerRows(
      liveEnemies,
      enemyIndex,
      peerAgentRows,
      peerAllyRows,
      peerAgents,
      peerAllies,
    );
    wallCrowd.selfId = e.id;
    const aggro = pickAggroTarget(
      e,
      px,
      py,
      playerRadius,
      playerDamageable,
      host.allies,
      host.registry,
    );
    // Plan around a zombie wall too, except for the body this enemy attacks:
    // that one has to stay reachable or the enemy can never close to swing.
    for (const zombie of zombiePathPeers) {
      if (zombie.id !== aggro.id) peerAgents.push(zombie);
    }
    const objective = defenseMapNoWall() ? "huntPlayer" : "defendWall";
    const brain = updateEnemyBrain(
      e,
      e.nav,
      host.navGrid,
      aggro.x,
      aggro.y,
      delta,
      {
        objective,
        peerAgents,
        peerAllies,
        wallCrowd,
        playerAggroProbe,
        ignorePlayerAggro,
        sapperTurrets,
      },
    );
    host.enemyPathGoals.set(e.id, {
      targetKind: brain.targetKind,
      x: brain.targetX,
      y: brain.targetY,
    });

    if (host.enemySpellStatus.isRooted(e.id)) {
      e.knockbackVx = 0;
      e.knockbackVy = 0;
      setEnemyChaseVelocity(e, 0, 0);
    }

    const combatTargetKind = pickEnemyTarget(
      host.navGrid,
      e.sprite.x,
      e.sprite.y,
      aggro.x,
      aggro.y,
      combatAggroPx,
      objective,
      playerAggroProbe,
      ignorePlayerAggro,
    );
    const breachAttack = host.structures
      ? resolveBreachAttack(host.structures, e, combatTargetKind, px, py, delta)
      : null;
    const attackTarget = resolveAttackTarget(
      host,
      e,
      breachAttack,
      combatTargetKind,
      aggro,
    );
    const onWallHit = wallHitHandler(
      host,
      e,
      breachAttack,
      attackTarget,
      (wallDamage) => {
        const beforeHp = wallHp;
        wallHp = Math.max(0, wallHp - wallDamage);
        host.onWallDamaged?.(beforeHp - wallHp);
      },
    );
    const playerHit = enemyCombatTick(e.behavior)({
      scene: host.scene,
      enemy: e,
      target: attackTarget,
      delta,
      playerX: aggro.x,
      playerY: aggro.y,
      playerRadius: aggro.radius,
      onWallHit,
      nextProjectileId: host.nextProjectileId,
      maskWorldObject: host.maskWorldObject,
      addProjectile: (proj) => enemyProjectiles.push(proj),
      structureTargets,
      damageStructure: structures
        ? (uid, amount) => {
            structures.damage(uid, amount);
          }
        : undefined,
    });

    playerInvulnMs = resolveEnemyStrike(
      host,
      e,
      playerHit,
      aggro,
      playerInvulnMs,
      playerDamageable,
    );

    decayEnemyKnockback(e, delta);
    holdEnemyOnField(
      host,
      e,
      bodyRadiusPx,
      settleBlockers,
      obstacleIndex,
      obstacleBlockers,
    );
  }

  host.structures?.endTick();
  return { wallHp, playerInvulnMs, enemyProjectiles };
}

/** Face living enemies toward their motion and move their nameplates/HP bars. */
export function syncDefenseEnemyNameplates(
  enemies: readonly EnemyInstance[],
  registry: Phaser.Data.DataManager,
  status: EnemySpellStatusMap,
): void {
  const enemySpriteSide = worldDisplayPx(SPRITE_DISPLAY.enemy, registry);
  for (const e of enemies) {
    if (!e.damageable.alive || e.nameplate.dying) continue;
    updateEnemySpriteFacing(e);
    updateEnemyNameplate(
      e.nameplate,
      e.sprite.x,
      e.sprite.y,
      enemySpriteSide,
      e.damageable,
      1,
      enemyStatusHpBarColors(status, e),
    );
    syncEliteAura(e);
  }
}
