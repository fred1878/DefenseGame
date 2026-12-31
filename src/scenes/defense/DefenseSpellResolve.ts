import { tuning } from "../../tuning/gameTuning";
import type Phaser from "phaser";
import {
  requireSpellNumber,
  spellById,
  type SpellDefinition,
  type SpellMechanicType,
} from "../../content/spells";
import {
  applyChanneledHeal,
  applyHealAmount,
  applyChainLightning,
  applyInstantTargeted,
  applySpellBlastAt,
  applySpellCone,
  applySpellSwing,
  type SpellEnemyTarget,
  spawnSpellProjectile,
} from "../../combat/rules/SpellEffects";
import {
  channeledHealCompletionRemainder,
  isChanneledHealSpell,
} from "../../combat/rules/channeledHealChannel";
import { showFireNovaRingFx } from "../../combat/fx/FireNovaRingFx";
import { playFireBlastFireNovaFx } from "../../combat/fx/FireBlastFireNovaFx";
import { playFrostNovaBurstFx } from "../../combat/fx/FrostNovaFx";
import { playCombustionIncinerateFx } from "../../combat/fx/CombustionIncinerateFx";
import { playFlamestrikeFirePillarBurst } from "../../combat/fx/FlamestrikePvfx";
import {
  resolveBlinkLanding,
  resolveDashLanding,
} from "../../combat/rules/spellMechanics";
import { spellBlastRadiusWu } from "../../combat/rules/spellRadius";
import { showFlashHealPulseFx } from "../../combat/fx/SpellFlashHealFx";
import {
  playIceWallSegmentEndFx,
  playIceWallSegmentSpawnFx,
} from "../../combat/fx/IceWallEndFx";
import {
  meteorStrikeFxFlipX,
  playMeteorStrikeFx,
} from "../../combat/fx/SpellMeteorStrikeFx";
import {
  playBlinkArriveFx,
  playBlinkDepartFx,
} from "../../combat/fx/SpellBlinkFx";
import { playShadowformCastFx } from "../../combat/fx/ShadowformCastFx";
import { playIceShatterBursts } from "../../combat/fx/IceShatterBurstFx";
import { FIRE_BOLT_SPELL_ID } from "../../combat/fx/SpellFireBoltImpactFx";
import { playLightningBoltImpactFx } from "../../combat/fx/SpellLightningBoltImpactFx";
import {
  playShadowBoltImpactFx,
  SHADOW_BOLT_SPELL_ID,
} from "../../combat/fx/SpellShadowBoltImpactFx";
import {
  DEFENSE_RENDER_DEPTH,
  defenseHalfHeight,
  defenseHalfWidth,
} from "../../config";
import { defenseWallFaceActive } from "../../config/defense";
import { spellTargetMode } from "../../content/spellTargeting";
import {
  COMBAT_FX_TEXTURE,
  spellTotemTextureKey,
  SPRITE_DISPLAY,
} from "../../content/assets";
import {
  correctPlayerObstacleBlockerOverlap,
  defenseObstacleBlockerAabb,
  readArcadeStaticBodyWorldAabb,
} from "../../world/defenseObstacleBlocker";
import { propDepth } from "../../world/worldDepth";
import {
  clampYOffWall,
  heroWallStopY,
  playerBodyRadiusPx,
} from "../../entities/entityPhysics";
import {
  playFireWhooshSfx,
  spellPlaysFireWhooshOnResolve,
} from "../../audio/fireWhooshSfx";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import { solidBlocks, targetsInSight } from "./DefenseEnemyTargets";
import {
  deathlessCastBolts,
  deathlessShadowformDurationMs,
} from "../../talents/talentBoneChoir";
import { FrostArmorShellFx } from "../../combat/fx/FrostArmorShellFx";
import { syncFrostArmorFromRun } from "../../combat/rules/frostArmorRuntime";

/** Per-cast values every mechanic handler reads. */
type SpellResolveFrame = {
  host: DefenseSpellDirectorHost;
  def: SpellDefinition;
  mult: number;
  px: number;
  py: number;
  angle: number;
  targets: SpellEnemyTarget[];
};

type SpellMechanicHandler = (f: SpellResolveFrame) => void;

function resolveBlast({ host, def, mult, px, py, targets }: SpellResolveFrame) {
  const remote =
    spellTargetMode(def) === "ground" && host.spellChannelArea
      ? host.spellChannelArea
      : null;
  const bx = remote?.x ?? px;
  const by = remote?.y ?? py;
  applySpellBlastAt(
    host.scene,
    bx,
    by,
    def,
    targets,
    mult,
    host.enemySpellStatus,
    undefined,
    // Blasts are occluded from their own center, not from the player.
    (x0, y0, x1, y1) => solidBlocks(host.sightGrid?.(), x0, y0, x1, y1),
  );
  const blastRadiusPx = host.wu(spellBlastRadiusWu(def));
  if (def.id === "fire_nova") {
    showFireNovaRingFx(host.scene, bx, by, blastRadiusPx, host.maskWorldObject);
  } else if (def.id === "frost_nova") {
    playFrostNovaBurstFx(
      host.scene,
      bx,
      by,
      blastRadiusPx,
      host.maskWorldObject,
    );
  } else if (def.id === "fire_blast") {
    playFireBlastFireNovaFx(
      host.scene,
      bx,
      by,
      blastRadiusPx,
      host.maskWorldObject,
    );
  } else if (def.id === "meteor") {
    playMeteorStrikeFx(
      host.scene,
      bx,
      by,
      blastRadiusPx,
      meteorStrikeFxFlipX(px, bx),
      host.maskWorldObject,
    );
  } else if (def.id === "flamestrike") {
    playFlamestrikeFirePillarBurst(
      host.scene,
      bx,
      by,
      blastRadiusPx,
      host.maskWorldObject,
    );
  } else {
    host.flashNova(bx, by, blastRadiusPx, {
      blastTextureKey: def.blastTextureKey,
    });
  }
}

function resolveProjectile({
  host,
  def,
  mult,
  px,
  py,
  angle,
}: SpellResolveFrame) {
  const id = `spell_proj_${host.nextProjectileId()}`;
  const projSpell = spawnSpellProjectile(
    host.scene,
    px,
    py,
    angle,
    def,
    mult,
    id,
  );
  host.maskWorldObject?.(projSpell.sprite);
  host.projectiles.push(projSpell);
}

function resolveTrackingProjectile(f: SpellResolveFrame) {
  const { host, def, mult, px, py, angle, targets } = f;
  const focus = host.targeting.focusEnemyId;
  const id = `spell_proj_${host.nextProjectileId()}`;
  const trackingProj = spawnSpellProjectile(
    host.scene,
    px,
    py,
    angle,
    def,
    mult,
    id,
    {
      behavior: "tracking",
      trackEnemyId: focus,
    },
  );
  host.maskWorldObject?.(trackingProj.sprite);
  host.projectiles.push(trackingProj);
  if (def.id === "chain_lightning") {
    applyChainLightning(
      host.scene,
      px,
      py,
      def,
      targetsInSight(host.sightGrid?.(), px, py, targets),
      mult,
      focus,
      host.enemySpellStatus,
    );
  }
}

function resolveSwing({ host, def, mult, px, py, targets }: SpellResolveFrame) {
  if (def.mechanicType === "tracking_swing") {
    const t = host.targeting.facingTarget("melee", true);
    if (t) host.player.faceToward(t.x, t.y);
  }
  applySpellSwing(
    host.scene,
    px,
    py,
    host.player.getFacingAngle(),
    def,
    targetsInSight(host.sightGrid?.(), px, py, targets),
    mult,
    host.enemySpellStatus,
  );
}

function resolveCone({
  host,
  def,
  mult,
  px,
  py,
  angle,
  targets,
}: SpellResolveFrame) {
  applySpellCone(
    host.scene,
    px,
    py,
    angle,
    def,
    targetsInSight(host.sightGrid?.(), px, py, targets),
    mult,
    host.enemySpellStatus,
    {
      registerWorldDraw: host.maskWorldObject,
    },
  );
}

function resolveInstantTargeted(f: SpellResolveFrame) {
  const { host, def, mult, px, py, angle, targets } = f;
  // Combustion's splash reads as a fire nova drawn at its splash radius, so the
  // ring comes from the splash callback and never from a plain hit.
  const onSplash =
    def.id === "combustion"
      ? (x: number, y: number) =>
          showFireNovaRingFx(
            host.scene,
            x,
            y,
            host.wu(spellBlastRadiusWu(def)),
            host.maskWorldObject,
          )
      : undefined;
  const visibleTargets = targetsInSight(host.sightGrid?.(), px, py, targets);
  const focus = host.targeting.focusEnemyId;
  const targetId =
    focus && visibleTargets.some((e) => e.id === focus) ? focus : null;
  const hitId = applyInstantTargeted(
    host.scene,
    def,
    visibleTargets,
    targetId,
    px,
    py,
    mult,
    host.enemySpellStatus,
    onSplash,
    // Splash is occluded from the struck body it explodes around.
    (x0, y0, x1, y1) => solidBlocks(host.sightGrid?.(), x0, y0, x1, y1),
    targets,
  );
  const hitTarget = hitId ? host.targeting.getEnemyById(hitId) : null;
  if (def.id === "combustion" && hitTarget) {
    playCombustionIncinerateFx(
      host.scene,
      hitTarget.sprite.x,
      hitTarget.sprite.y,
      host.maskWorldObject,
    );
  }
  // The curse is a field, not an id: SpellEffects applies it to any row that
  // sets `curseMs`, so the impact art follows the same field.
  if (def.curseMs !== undefined && hitTarget) {
    // Instant curse bolt: the burst points from the caster to the target.
    playShadowBoltImpactFx(
      host.scene,
      hitTarget.sprite.x,
      hitTarget.sprite.y,
      Math.atan2(hitTarget.sprite.y - py, hitTarget.sprite.x - px),
    );
  }
  if (def.id === "deep_freeze" && hitTarget) {
    playIceShatterBursts(
      host.scene,
      hitTarget.sprite.x,
      hitTarget.sprite.y,
      host.maskWorldObject,
    );
  }
  if (!def.projectileTextureKey) return;
  const fallback = tuning("spellInput").instantTargetFallbackPx;
  const tx = hitTarget?.sprite.x ?? px + Math.cos(angle) * fallback;
  const ty = hitTarget?.sprite.y ?? py + Math.sin(angle) * fallback;
  const aim = Math.atan2(ty - py, tx - px);
  const id = `spell_proj_${host.nextProjectileId()}`;
  const aimedProj = spawnSpellProjectile(
    host.scene,
    px,
    py,
    aim,
    def,
    mult,
    id,
  );
  host.maskWorldObject?.(aimedProj.sprite);
  host.projectiles.push(aimedProj);
}

function resolveHeal({ host, def, px, py }: SpellResolveFrame) {
  if (isChanneledHealSpell(def)) {
    const remainder = channeledHealCompletionRemainder(def);
    if (remainder > 0) {
      applyHealAmount(host.player.damageable, remainder);
    }
  } else {
    applyChanneledHeal(host.player.damageable, def);
  }
  if (def.id === "flash_heal") {
    showFlashHealPulseFx(host.scene, px, py, host.maskWorldObject);
  }
}

function resolveFrostArmorBuff({ host, def, px, py }: SpellResolveFrame): void {
  const startedAt = host.timeNow();
  const durationMs = requireSpellNumber(def, "frostArmorDurationMs");
  const charges = requireSpellNumber(def, "frostArmorCharges");
  const absorbPct = requireSpellNumber(def, "frostArmorAbsorbMaxHpPct");
  host.frostArmorStartedAt = startedAt;
  host.frostArmorEndsAt = startedAt + durationMs;
  host.frostArmorChargesLeft = charges;
  host.frostArmorAbsorbPerCharge =
    host.player.damageable.maxHp * (absorbPct / 100);
  syncFrostArmorFromRun({
    endsAt: host.frostArmorEndsAt,
    chargesLeft: host.frostArmorChargesLeft,
    absorbPerCharge: host.frostArmorAbsorbPerCharge,
  });
  host.frostArmorShellFx?.stop();
  host.frostArmorShellFx = new FrostArmorShellFx(
    host.scene,
    host.maskWorldObject,
  );
  host.frostArmorShellFx.start(px, py);
}

function resolveBuff({ host, def, px, py }: SpellResolveFrame) {
  if (def.id === "frost_armor") {
    resolveFrostArmorBuff({
      host,
      def,
      px,
      py,
      mult: 1,
      angle: 0,
      targets: host.enemyTargets(),
    });
    return;
  }
  if (def.shadowformDurationMs == null) return;
  // Deathless extends Shadowform's window; the spell's own value is the floor.
  const startedAt = host.timeNow();
  host.shadowformStartedAt = startedAt;
  host.shadowformEndsAt =
    startedAt + deathlessShadowformDurationMs(def.shadowformDurationMs);
  if (def.id === "shadowform") {
    playShadowformCastFx(host.scene, px, py, host.maskWorldObject);
  }
}

function resolveShield({ host, def, px, py }: SpellResolveFrame) {
  host.lightningShieldEndsAt =
    host.timeNow() + requireSpellNumber(def, "shieldDurationMs");
  host.lightningShieldCharges = requireSpellNumber(def, "shieldCharges");
  host.lightningShieldArmour = def.shieldArmour ?? 0;
  host.lightningShieldStunMs = def.shieldStunMs ?? 0;
  host.lightningShieldShockDamage = def.shieldShockDamage ?? 0;
  playLightningBoltImpactFx(host.scene, px, py, 0, host.maskWorldObject);
}

/** Channeled mechanics resolve per tick in `DefenseSpellChannel`, not here. */
const resolveNothing: SpellMechanicHandler = () => {};

/**
 * One handler per `mechanicType`. Exhaustive: a new mechanic fails to compile
 * until it has an entry here.
 */
const SPELL_MECHANIC_HANDLERS: Record<SpellMechanicType, SpellMechanicHandler> =
  {
    blast: resolveBlast,
    projectile: resolveProjectile,
    projectile_aoe: resolveProjectile,
    tracking_projectile: resolveTrackingProjectile,
    swing: resolveSwing,
    tracking_swing: resolveSwing,
    cone: resolveCone,
    channeled_cone: resolveNothing,
    channeled: resolveNothing,
    channeled_area: resolveNothing,
    instant_targeted: resolveInstantTargeted,
    heal: resolveHeal,
    blink: (f) => castDefenseBlink(f.host, f.angle, f.def),
    dash: (f) => castDefenseDash(f.host, f.angle, f.def),
    buff: resolveBuff,
    shield: resolveShield,
    ice_wall: (f) => {
      playIceShatterBursts(f.host.scene, f.px, f.py, f.host.maskWorldObject);
      spawnDefenseIceWall(f.host, f.angle, f.def);
    },
    totem: (f) => spawnDefenseTotem(f.host, f.def, f.mult, f.angle),
  };

/** Apply a resolved spell (blast, projectiles, swing, cone, heal, blink, buff, ice wall). */
export function resolveDefenseSpellEffect(
  host: DefenseSpellDirectorHost,
  def: SpellDefinition,
  mult: number,
): void {
  if (spellPlaysFireWhooshOnResolve(def)) {
    playFireWhooshSfx(host.scene);
  }
  const angle = blinkAimRad(host, def);
  const castingInShadowform = host.shadowformEndsAt > host.timeNow();
  SPELL_MECHANIC_HANDLERS[def.mechanicType]?.({
    host,
    def,
    mult,
    px: host.player.sprite.x,
    py: host.player.sprite.y,
    angle,
    targets: host.enemyTargets(),
  });
  if (def.damageType === "frost") host.noteAllyFrostCast?.();
  // Deathless: a spell cast in Shadowform also throws a fireball at the nearest
  // enemy and a shadow bolt at the second nearest, at the cast's own damage.
  if (castingInShadowform) castDeathlessBolts(host, def, mult);
  host.filterDeadEnemies();
}

function castDeathlessBolts(
  host: DefenseSpellDirectorHost,
  def: SpellDefinition,
  mult: number,
): void {
  const bolts = deathlessCastBolts();
  if (!bolts) return;
  const base = (def.baseDamage ?? 0) * mult * (bolts.powerPct / 100);
  if (base <= 0) return;
  const px = host.player.sprite.x;
  const py = host.player.sprite.y;
  const nearest = targetsInSight(
    host.sightGrid?.(),
    px,
    py,
    host.enemyTargets(),
  )
    .filter((e) => e.damageable.alive)
    .map((e) => ({ e, d: Math.hypot(e.x - px, e.y - py) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 2);
  const first = nearest[0];
  const second = nearest[1];
  if (first) {
    queueDeathlessBoltProjectile(
      host,
      FIRE_BOLT_SPELL_ID,
      base,
      first.e.x,
      first.e.y,
      px,
      py,
    );
  }
  if (second) {
    queueDeathlessBoltProjectile(
      host,
      SHADOW_BOLT_SPELL_ID,
      base,
      second.e.x,
      second.e.y,
      px,
      py,
      second.e.id,
    );
  }
}

/** Deathless bolts reuse fire_bolt / shadow_bolt flight; damage stays talent-sourced. */
function queueDeathlessBoltProjectile(
  host: DefenseSpellDirectorHost,
  spellId: typeof FIRE_BOLT_SPELL_ID | typeof SHADOW_BOLT_SPELL_ID,
  damage: number,
  tx: number,
  ty: number,
  px: number,
  py: number,
  trackEnemyId?: string | null,
): void {
  const boltDef = spellById(spellId);
  if (!boltDef) return;
  const angle = Math.atan2(ty - py, tx - px);
  const id = `spell_proj_${host.nextProjectileId()}`;
  const tracking =
    spellId === SHADOW_BOLT_SPELL_ID && trackEnemyId
      ? { behavior: "tracking" as const, trackEnemyId }
      : undefined;
  const projectile = spawnSpellProjectile(
    host.scene,
    px,
    py,
    angle,
    boltDef,
    1,
    id,
    tracking,
  );
  projectile.damage = damage;
  projectile.talentHitSourceId = "deathless";
  host.maskWorldObject?.(projectile.sprite);
  host.projectiles.push(projectile);
}

/** Motion velocity when moving; otherwise caster facing (blink / dash aim). */
export function blinkAimRad(
  host: DefenseSpellDirectorHost,
  def: SpellDefinition,
): number {
  if (def.mechanicType !== "blink" && def.mechanicType !== "dash") {
    return host.player.getFacingAngle();
  }
  const body = host.player.sprite.body as Phaser.Physics.Arcade.Body;
  const speed = Math.hypot(body.velocity.x, body.velocity.y);
  if (speed > 6) return Math.atan2(body.velocity.y, body.velocity.x);
  return host.player.getFacingAngle();
}

export function blinkObstacleAABBs(
  host: DefenseSpellDirectorHost,
): ReturnType<typeof defenseObstacleBlockerAabb>[] {
  const rects = host.obstacleBlockers.map((b) => defenseObstacleBlockerAabb(b));
  for (const entry of host.iceWallExpires) {
    const body = entry.sprite.body as Phaser.Physics.Arcade.StaticBody | null;
    if (body) rects.push(readArcadeStaticBodyWorldAabb(body));
  }
  return rects;
}

/**
 * Landing rectangle: the host's playfield when it defines one (the adventure
 * map), otherwise the defense field, kept inside the wall face.
 */
function movementBounds(
  host: DefenseSpellDirectorHost,
  inset: number,
): { minX: number; maxX: number; minY: number; maxY: number } {
  const field = host.fieldBounds ?? null;
  if (field) {
    return {
      minX: field.minX + inset,
      maxX: field.maxX - inset,
      minY: field.minY + inset,
      maxY: field.maxY - inset,
    };
  }
  const reg = host.scene.registry;
  const halfW = defenseHalfWidth(reg);
  const halfH = defenseHalfHeight(reg);
  // A blink or dash is a move the physics step never sees: keep its landing
  // on the field side of the wall foot, or the hero would land inside the
  // masonry.
  const wallStop = defenseWallFaceActive(reg) ? heroWallStopY(reg) : null;
  const offWall = (y: number) =>
    wallStop === null ? y : clampYOffWall(y, wallStop);
  return {
    minX: -halfW + inset,
    maxX: halfW - inset,
    minY: offWall(-halfH + inset),
    maxY: offWall(halfH - inset),
  };
}

/**
 * Solid blockers the hero meets while running: every static body in the
 * obstacle group the player collider tests against (rocks, palisades, solid
 * structures and ice-wall blocks).
 */
export function runningSolidAABBs(
  host: DefenseSpellDirectorHost,
): ReturnType<typeof defenseObstacleBlockerAabb>[] {
  const rects: ReturnType<typeof defenseObstacleBlockerAabb>[] = [];
  for (const child of host.obstacleGroup.getChildren()) {
    const body = (child as { body?: Phaser.Physics.Arcade.StaticBody | null })
      .body;
    if (body) rects.push(readArcadeStaticBodyWorldAabb(body));
  }
  return rects;
}

/** Start, reach and limits shared by one blink or dash landing. */
function movementLandingFrame(
  host: DefenseSpellDirectorHost,
  distanceWu: number,
  edgeInsetWu: number,
  partialMoveEpsilonWu: number,
) {
  return {
    fromX: host.player.sprite.x,
    fromY: host.player.sprite.y,
    distance: host.wu(distanceWu),
    bounds: movementBounds(host, host.wu(edgeInsetWu)),
    playerRadius: host.wu(playerBodyRadiusPx()),
    partialMoveEpsilonPx: host.wu(partialMoveEpsilonWu),
  };
}

export function castDefenseBlink(
  host: DefenseSpellDirectorHost,
  facingRad: number,
  def: SpellDefinition,
): void {
  const frame = movementLandingFrame(
    host,
    def.blinkDistanceWu!,
    def.blinkEdgeInsetWu ?? 0,
    def.blinkPartialMoveEpsilonWu!,
  );
  const enemies = host
    .enemyTargets()
    .filter((e) => e.damageable.alive)
    .map((e) => ({
      id: e.id,
      x: e.x,
      y: e.y,
      radius: e.radius,
    }));
  const landing = resolveBlinkLanding(
    frame.fromX,
    frame.fromY,
    facingRad,
    frame.distance,
    frame.bounds,
    frame.playerRadius,
    blinkObstacleAABBs(host),
    enemies,
    {
      binarySearchIterations: def.blinkResolveBinarySearchIterations!,
      partialMoveEpsilonPx: frame.partialMoveEpsilonPx,
    },
  );
  playBlinkDepartFx(host.scene, frame.fromX, frame.fromY, host.maskWorldObject);
  host.player.sprite.setPosition(landing.x, landing.y);
  const body = host.player.sprite.body as Phaser.Physics.Arcade.Body;
  body?.reset(landing.x, landing.y);
  body?.updateCenter();
  correctPlayerObstacleBlockerOverlap(
    host.player.sprite,
    host.obstacleBlockers,
  );
  if (landing.moved) {
    playBlinkArriveFx(host.scene, landing.x, landing.y, host.maskWorldObject);
  }
}

/**
 * Dash spell: resolve the landing against the same solid blockers the hero
 * meets while running (rocks, structures, ice walls, the wall face), then
 * glide there over `dashDurationMs`. Enemies do not stop a dash: a run shoves
 * them aside, and the run collider does the same after the glide.
 */
export function castDefenseDash(
  host: DefenseSpellDirectorHost,
  facingRad: number,
  def: SpellDefinition,
): void {
  const frame = movementLandingFrame(
    host,
    def.dashDistanceWu!,
    def.dashEdgeInsetWu ?? 0,
    def.dashPartialMoveEpsilonWu!,
  );
  const landing = resolveDashLanding(
    frame.fromX,
    frame.fromY,
    facingRad,
    frame.distance,
    frame.bounds,
    frame.playerRadius,
    runningSolidAABBs(host),
    {
      binarySearchIterations: def.dashResolveBinarySearchIterations!,
      partialMoveEpsilonPx: frame.partialMoveEpsilonPx,
    },
  );
  host.player.startDash(
    frame.fromX,
    frame.fromY,
    landing.x,
    landing.y,
    def.dashDurationMs!,
    facingRad,
  );
}

export function spawnDefenseIceWall(
  host: DefenseSpellDirectorHost,
  facingRad: number,
  def: SpellDefinition,
): void {
  const dist = host.wu(def.iceWallDistanceWu!);
  const cx = host.player.sprite.x + Math.cos(facingRad) * dist;
  const cy = host.player.sprite.y + Math.sin(facingRad) * dist;
  const perpX = -Math.sin(facingRad);
  const perpY = Math.cos(facingRad);
  const gap = host.wu(def.iceWallBlockGapWu ?? 0);
  const key = COMBAT_FX_TEXTURE.spellIceBolt;
  for (let i = -1; i <= 1; i++) {
    const x = cx + perpX * gap * i;
    const y = cy + perpY * gap * i;
    const block = host.scene.physics.add.staticImage(x, y, key);
    const size = host.wu(def.iceWallBlockSizeWu ?? 0);
    block.setDisplaySize(size, size);
    block.setDepth(DEFENSE_RENDER_DEPTH.obstacleBlock);
    block.refreshBody();
    host.obstacleGroup.add(block);
    playIceWallSegmentSpawnFx(host.scene, x, y, host.maskWorldObject);
    host.iceWallExpires.push({
      sprite: block,
      expiresAt: host.timeNow() + def.iceWallDurationMs!,
    });
  }
}

/** Summoned totem: a placed turret that fires its row's bolt for a while. */
export type DefenseTotem = {
  sprite: Phaser.GameObjects.Image;
  spellId: string;
  /** Spell damage multiplier captured at cast time (gear / talent power). */
  mult: number;
  expiresAt: number;
  nextFireAt: number;
  /** Resting sprite scale; the fire pulse returns to it. */
  baseScale: number;
};

/** Totem field sprite width in WU (48 px source art, drawn a little under 1:1). */
const TOTEM_DISPLAY_WU = 44;
/** Space between the caster's sprite edge and the totem's edge, in WU. */
const TOTEM_SIDE_GAP_WU = 8;
/** Peak scale of the fire pulse, relative to the resting scale. */
const TOTEM_PULSE_SCALE = 1.22;
/** One-way length of the fire pulse, in ms (bumps out, then yoyos back). */
const TOTEM_PULSE_MS = 110;

/**
 * Place a totem beside the caster, on the left of their facing. It stands for
 * `totemDurationMs` and fires the row's own bolt (its `spells.json` damage,
 * speed, travel and knockback) at the nearest living enemy in `totemRangeWu`
 * every `totemFireIntervalMs`.
 */
export function spawnDefenseTotem(
  host: DefenseSpellDirectorHost,
  def: SpellDefinition,
  mult: number,
  facingRad: number,
): void {
  const size = host.wu(TOTEM_DISPLAY_WU);
  const spot = totemSpot(host, facingRad, size);
  const sprite = host.scene.add.image(
    spot.x,
    spot.y,
    spellTotemTextureKey(def.id),
  );
  sprite.setDisplaySize(size, size);
  // A standing prop: it sorts by its own foot like the structures do, so a body
  // in front of the totem draws over it and a body behind it stays behind.
  sprite.setDepth(propDepth(sprite, defenseHalfHeight(host.scene.registry)));
  host.maskWorldObject?.(sprite);
  const now = host.timeNow();
  host.totems.push({
    sprite,
    spellId: def.id,
    mult,
    expiresAt: now + requireSpellNumber(def, "totemDurationMs"),
    nextFireAt: now,
    baseScale: sprite.scaleX,
  });
}

/**
 * Distance from the caster's centre that clears both sprites, in px: half the
 * player sprite, half the totem and a small gap.
 */
export function totemSideOffsetPx(
  host: DefenseSpellDirectorHost,
  totemSizePx: number,
): number {
  const playerW =
    host.player.sprite.displayWidth || host.wu(SPRITE_DISPLAY.player);
  return playerW / 2 + totemSizePx / 2 + host.wu(TOTEM_SIDE_GAP_WU);
}

/**
 * Place beside the caster on their left, inside the field. At an edge the left
 * spot can clamp back onto the caster, so the right side is tried and the spot
 * that stays further from the player wins.
 */
function totemSpot(
  host: DefenseSpellDirectorHost,
  facingRad: number,
  size: number,
): { x: number; y: number } {
  const offset = totemSideOffsetPx(host, size);
  const px = host.player.sprite.x;
  const py = host.player.sprite.y;
  const field = host.fieldBounds ?? null;
  const reg = host.scene.registry;
  const halfW = Math.max(defenseHalfWidth(reg) - size / 2, 0);
  const halfH = Math.max(defenseHalfHeight(reg) - size / 2, 0);
  const minX = field ? field.minX + size / 2 : -halfW;
  const maxX = field ? field.maxX - size / 2 : halfW;
  const minY = field ? field.minY + size / 2 : -halfH;
  const maxY = field ? field.maxY - size / 2 : halfH;
  // Screen left of the facing: quarter turn from the facing vector, matching
  // the ice wall's right-side perpendicular with the opposite sign.
  const leftX = Math.sin(facingRad);
  const leftY = -Math.cos(facingRad);
  const at = (sign: number) => ({
    x: Math.min(Math.max(px + leftX * offset * sign, minX), maxX),
    y: Math.min(Math.max(py + leftY * offset * sign, minY), maxY),
  });
  const left = at(1);
  if (Math.hypot(left.x - px, left.y - py) >= offset * 0.9) return left;
  const right = at(-1);
  return Math.hypot(right.x - px, right.y - py) >
    Math.hypot(left.x - px, left.y - py)
    ? right
    : left;
}

/** Quick scale bump so a firing totem reads at a glance. */
function pulseTotem(host: DefenseSpellDirectorHost, totem: DefenseTotem): void {
  const sprite = totem.sprite;
  const peak = totem.baseScale * TOTEM_PULSE_SCALE;
  host.scene.tweens.killTweensOf(sprite);
  sprite.setScale(totem.baseScale);
  host.scene.tweens.add({
    targets: sprite,
    scaleX: peak,
    scaleY: peak,
    duration: TOTEM_PULSE_MS,
    yoyo: true,
    ease: "Quad.easeOut",
    onComplete: () => sprite.setScale(totem.baseScale),
  });
}

/** Nearest living enemy within `range` of the totem, or null. */
function totemTarget(
  host: DefenseSpellDirectorHost,
  x: number,
  y: number,
  range: number,
): { x: number; y: number } | null {
  let best: { x: number; y: number } | null = null;
  let bestDist = range;
  for (const e of targetsInSight(
    host.sightGrid?.(),
    x,
    y,
    host.enemyTargets(),
  )) {
    if (!e.damageable.alive) continue;
    const dist = Math.hypot(e.x - x, e.y - y);
    if (dist > bestDist) continue;
    best = { x: e.x, y: e.y };
    bestDist = dist;
  }
  return best;
}

function fireTotemBolt(
  host: DefenseSpellDirectorHost,
  totem: DefenseTotem,
  def: SpellDefinition,
): void {
  const range = host.wu(requireSpellNumber(def, "totemRangeWu"));
  const target = totemTarget(host, totem.sprite.x, totem.sprite.y, range);
  if (!target) return;
  pulseTotem(host, totem);
  const angle = Math.atan2(
    target.y - totem.sprite.y,
    target.x - totem.sprite.x,
  );
  const bolt = spawnSpellProjectile(
    host.scene,
    totem.sprite.x,
    totem.sprite.y,
    angle,
    def,
    totem.mult,
    `spell_proj_${host.nextProjectileId()}`,
  );
  host.maskWorldObject?.(bolt.sprite);
  host.projectiles.push(bolt);
}

/** Fire every due totem bolt, then drop totems past their duration. */
export function tickDefenseTotems(host: DefenseSpellDirectorHost): void {
  if (host.totems.length === 0) return;
  const now = host.timeNow();
  host.totems = host.totems.filter((totem) => {
    const def = spellById(totem.spellId);
    if (!def || now >= totem.expiresAt) {
      // A fire pulse may still be running; stop it before the sprite goes.
      host.scene.tweens.killTweensOf(totem.sprite);
      totem.sprite.destroy();
      return false;
    }
    if (now < totem.nextFireAt) return true;
    totem.nextFireAt = now + requireSpellNumber(def, "totemFireIntervalMs");
    fireTotemBolt(host, totem, def);
    return true;
  });
}

/** Remove expired ice-wall blocks from the obstacle group. */
export function tickDefenseIceWalls(host: DefenseSpellDirectorHost): void {
  const now = host.timeNow();
  host.iceWallExpires = host.iceWallExpires.filter((entry) => {
    if (entry.expiresAt > now) return true;
    playIceWallSegmentEndFx(
      host.scene,
      entry.sprite.x,
      entry.sprite.y,
      host.maskWorldObject,
    );
    host.obstacleGroup.remove(entry.sprite, true, true);
    return false;
  });
}
