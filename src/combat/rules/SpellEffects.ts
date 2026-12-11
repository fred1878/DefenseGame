import Phaser from "phaser";
import { applyHealAmount } from "./healAmount";
import { basePlayerTuning, playerTuning } from "../../config/player";
import {
  requireSpellDamageType,
  requireSpellNumber,
  type SpellDefinition,
} from "../../content/spells";
import { emitGameEvent } from "../../core/gameEvents";
import { applyDamage, playerSpellHit, type Damageable } from "./DamageSystem";
import { applyEnemyKnockbackFrom } from "./enemyKnockback";
import {
  spellBlastKnockback,
  spellChainHopKnockback,
  spellChainKnockback,
  spellDirectKnockback,
} from "./spellKnockback";
import {
  enemiesInCone,
  enemiesInDisk,
  enemiesInSwingArc,
  nearestEnemy,
  pickChainLightningTargets,
  type EnemyHitTarget,
} from "./spellMechanics";
import { applySpellOnHitEffects } from "./spellOnHitEffects";
import type { EnemySpellStatusMap } from "./enemySpellStatus";
import {
  spawnPlayerProjectile,
  type PlayerProjectile,
  type SpellProjectileBehavior,
} from "../../entities/Projectile";
import { worldUnit } from "../../config/worldScale";
import { showPlayerMeleeSwipe } from "../fx/MeleeSwipeFx";
import { showSpellConeFx } from "../fx/SpellConeFx";
import { showChainLightningFx } from "../fx/ChainLightningFx";
import { ICE_BOLT_SPELL_ID } from "../../content/iceFxSpells";
import {
  ICE_FX_TEXTURE,
  assertIceCombatFxReady,
} from "../../content/iceFxAssets";
import { attachIceBoltProjectileFx } from "../fx/SpellIceBoltProjectileFx";
import { attachPvfxProjectileFx } from "../fx/SpellPvfxProjectileFx";
import { FIRE_BOLT_SPELL_ID } from "../fx/SpellFireBoltImpactFx";
import { SHADOW_BOLT_SPELL_ID } from "../fx/SpellShadowBoltImpactFx";
import {
  CHAIN_LIGHTNING_SPELL_ID,
  LIGHTNING_BOLT_SPELL_ID,
  playLightningBoltImpactFx,
} from "../fx/SpellLightningBoltImpactFx";
import {
  assertPvfxClipReady,
  PVFX_ANIM,
  PVFX_TEXTURE,
  pvfxPackLoaded,
  spellProjectileTextureKey,
} from "../../content/combatPvfxAssets";
import { spellBlastRadiusWu, spellConeRangeWu } from "./spellRadius";

export function applyNova(
  scene: Phaser.Scene,
  playerX: number,
  playerY: number,
  def: SpellDefinition,
  enemies: Array<{
    id: string;
    x: number;
    y: number;
    radius: number;
    damageable: Damageable;
  }>,
  damageMult: number,
  status?: EnemySpellStatusMap,
): void {
  if (def.blastRadiusWu === undefined) {
    throw new Error(`Spell ${def.id} missing blastRadiusWu`);
  }
  const radius = worldUnit(spellBlastRadiusWu(def), scene.registry);
  const damage = requireSpellNumber(def, "baseDamage") * damageMult;
  const type = requireSpellDamageType(def);
  for (const e of enemies) {
    if (!e.damageable.alive) continue;
    const d = Phaser.Math.Distance.Between(playerX, playerY, e.x, e.y);
    if (d <= radius + e.radius) {
      applyDamage(
        e.damageable,
        playerSpellHit(damage, type, "blast", { sourceId: def.id }),
      );
      if (status && def.onHit) {
        applySpellOnHitEffects(
          status,
          e.id,
          def.onHit,
          type,
          def.id,
          damageMult,
        );
      }
    }
  }
}

export type SpellEnemyTarget = EnemyHitTarget & {
  damageable: Damageable;
  sprite: Phaser.Physics.Arcade.Sprite;
  enemy: import("../../entities/Enemy").EnemyInstance;
};

function attachSpellProjectileVisuals(
  scene: Phaser.Scene,
  def: SpellDefinition,
  projectile: PlayerProjectile,
  textureKey: string,
): void {
  if (def.id === ICE_BOLT_SPELL_ID) {
    projectile.sprite.setAlpha(0);
    attachIceBoltProjectileFx(scene, projectile);
    return;
  }
  if (
    textureKey !== PVFX_TEXTURE.fireballFlight &&
    textureKey !== PVFX_TEXTURE.lightningFlight &&
    textureKey !== PVFX_TEXTURE.shadowBoltFlight
  ) {
    return;
  }
  if (
    textureKey === PVFX_TEXTURE.fireballFlight &&
    def.id === FIRE_BOLT_SPELL_ID
  ) {
    assertPvfxClipReady(
      scene,
      PVFX_TEXTURE.fireballImpact,
      PVFX_ANIM.fireballImpact,
      "fire_bolt impact",
    );
  }
  if (
    textureKey === PVFX_TEXTURE.lightningFlight &&
    (def.id === LIGHTNING_BOLT_SPELL_ID || def.id === CHAIN_LIGHTNING_SPELL_ID)
  ) {
    assertPvfxClipReady(
      scene,
      PVFX_TEXTURE.lightningImpact,
      PVFX_ANIM.lightningImpact,
      `${def.id} impact`,
    );
  }
  if (
    textureKey === PVFX_TEXTURE.shadowBoltFlight &&
    def.id === SHADOW_BOLT_SPELL_ID
  ) {
    assertPvfxClipReady(
      scene,
      PVFX_TEXTURE.shadowBoltImpact,
      PVFX_ANIM.shadowBoltImpact,
      "shadow_bolt impact",
    );
  }
  attachPvfxProjectileFx(scene, projectile, textureKey);
}

export function spawnSpellProjectile(
  scene: Phaser.Scene,
  playerX: number,
  playerY: number,
  angleRad: number,
  def: SpellDefinition,
  damageMult: number,
  id: string,
  opts?: {
    behavior?: SpellProjectileBehavior;
    trackEnemyId?: string | null;
    pierce?: boolean;
  },
): PlayerProjectile {
  const fallbackKey = def.projectileTextureKey;
  if (!fallbackKey) {
    throw new Error(`spell ${def.id} has no MobileRPG projectileTextureKey`);
  }
  if (def.id === ICE_BOLT_SPELL_ID) {
    assertIceCombatFxReady(scene, "ice_bolt spawn");
  }
  const textureKey =
    def.id === ICE_BOLT_SPELL_ID
      ? ICE_FX_TEXTURE.boltRepeat
      : spellProjectileTextureKey(scene, def.id, fallbackKey);
  const speedWu = requireSpellNumber(def, "projectileSpeedWu");
  const speed = worldUnit(speedWu, scene.registry);
  const damage = requireSpellNumber(def, "baseDamage") * damageMult;
  const damageType = requireSpellDamageType(def);
  const projectile = spawnPlayerProjectile(
    scene,
    playerX,
    playerY,
    angleRad,
    speed,
    damage,
    worldUnit(
      requireSpellNumber(def, "projectileMaxTravelWu") * playerRangeScale(),
      scene.registry,
    ),
    id,
    textureKey,
    damageType,
  );
  const behavior =
    opts?.behavior ??
    (def.mechanicType === "projectile_aoe"
      ? "aoe_on_hit"
      : def.mechanicType === "totem"
        ? "pierce"
        : def.mechanicType === "tracking_projectile"
          ? "tracking"
          : "default");
  projectile.spellBehavior = behavior;
  if (behavior === "aoe_on_hit") {
    if (def.blastRadiusWu === undefined) {
      throw new Error(`Spell ${def.id} missing blastRadiusWu`);
    }
    projectile.blastRadiusWu = worldUnit(
      spellBlastRadiusWu(def),
      scene.registry,
    );
  }
  if (behavior === "tracking") {
    projectile.trackEnemyId = opts?.trackEnemyId ?? null;
  }
  if (behavior === "pierce" || opts?.pierce) {
    projectile.spellBehavior = "pierce";
  }
  projectile.spellId = def.id;
  attachSpellProjectileVisuals(scene, def, projectile, textureKey);
  return projectile;
}

export function applySpellBlastAt(
  scene: Phaser.Scene,
  centerX: number,
  centerY: number,
  def: SpellDefinition,
  enemies: SpellEnemyTarget[],
  damageMult: number,
  status?: EnemySpellStatusMap,
  knockbackExcludeIds?: ReadonlySet<string>,
): void {
  if (def.blastRadiusWu === undefined) {
    throw new Error(`Spell ${def.id} missing blastRadiusWu`);
  }
  const r = worldUnit(spellBlastRadiusWu(def), scene.registry);
  const damage = (def.baseDamage ?? 0) * damageMult;
  const damageType = requireSpellDamageType(def);
  const knockbackPx = worldUnit(spellBlastKnockback(def), scene.registry);
  emitGameEvent("spellHitArea", {
    kind: "disk",
    x: centerX,
    y: centerY,
    radius: r,
  });
  for (const e of enemiesInDisk(centerX, centerY, r, enemies)) {
    const full = enemies.find((x) => x.id === e.id);
    if (!full?.damageable.alive) continue;
    applyDamage(
      full.damageable,
      playerSpellHit(damage, damageType, "blast", { sourceId: def.id }),
    );
    if (knockbackPx > 0 && !knockbackExcludeIds?.has(full.id)) {
      applyEnemyKnockbackFrom(full.enemy, centerX, centerY, knockbackPx);
    }
    if (status && def.onHit) {
      applySpellOnHitEffects(
        status,
        full.id,
        def.onHit,
        damageType,
        def.id,
        damageMult,
      );
    }
  }
}

export function applySpellSwing(
  scene: Phaser.Scene,
  playerX: number,
  playerY: number,
  facingRad: number,
  def: SpellDefinition,
  enemies: SpellEnemyTarget[],
  damageMult: number,
  status?: EnemySpellStatusMap,
): void {
  const range = worldUnit(def.swingRangeWu!, scene.registry);
  const damage = requireSpellNumber(def, "baseDamage") * damageMult;
  const damageType = requireSpellDamageType(def);
  const fxSize = requireSpellNumber(def, "swingFxSizePx");
  emitGameEvent("spellHitArea", {
    kind: "wedge",
    x: playerX,
    y: playerY,
    facing: facingRad,
    range,
    halfArc: Phaser.Math.DegToRad(def.swingArcDeg! / 2),
  });
  showPlayerMeleeSwipe(scene, playerX, playerY, facingRad, fxSize, fxSize);
  for (const e of enemiesInSwingArc(
    playerX,
    playerY,
    facingRad,
    range,
    def.swingArcDeg!,
    enemies,
  )) {
    const full = enemies.find((x) => x.id === e.id);
    if (!full?.damageable.alive) continue;
    applyDamage(
      full.damageable,
      playerSpellHit(damage, damageType, "cone", { sourceId: def.id }),
    );
    applyEnemyKnockbackFrom(
      full.enemy,
      playerX,
      playerY,
      worldUnit(spellDirectKnockback(def), scene.registry),
    );
    if (status && def.onHit) {
      applySpellOnHitEffects(
        status,
        full.id,
        def.onHit,
        damageType,
        def.id,
        damageMult,
      );
    }
  }
}

export function strikeSpellCone(
  scene: Phaser.Scene,
  playerX: number,
  playerY: number,
  facingRad: number,
  def: SpellDefinition,
  enemies: SpellEnemyTarget[],
  damageMult: number,
  status?: EnemySpellStatusMap,
  /** Cast multiplier for the burn; the channeled cone's strike mult also carries Kindling. */
  onHitMult: number = damageMult,
): number {
  const range = worldUnit(spellConeRangeWu(def), scene.registry);
  const half = Phaser.Math.DegToRad(def.coneArcDeg! / 2);
  const damage = requireSpellNumber(def, "baseDamage") * damageMult;
  const damageType = requireSpellDamageType(def);
  // HP actually removed, so a drain heals from the damage it landed (crits
  // included) and overkill on a dying enemy cannot heal past its remaining HP.
  let dealt = 0;
  emitGameEvent("spellHitArea", {
    kind: "wedge",
    x: playerX,
    y: playerY,
    facing: facingRad,
    range,
    halfArc: half,
  });
  for (const e of enemiesInCone(
    playerX,
    playerY,
    facingRad,
    range,
    half,
    enemies,
  )) {
    const full = enemies.find((x) => x.id === e.id);
    if (!full?.damageable.alive) continue;
    const hpBefore = full.damageable.hp;
    applyDamage(
      full.damageable,
      playerSpellHit(damage, damageType, "cone", { sourceId: def.id }),
    );
    dealt += Math.max(0, hpBefore - full.damageable.hp);
    applyEnemyKnockbackFrom(
      full.enemy,
      playerX,
      playerY,
      worldUnit(spellDirectKnockback(def), scene.registry),
    );
    if (status && def.onHit) {
      applySpellOnHitEffects(
        status,
        full.id,
        def.onHit,
        damageType,
        def.id,
        onHitMult,
      );
    }
  }
  return dealt;
}

export function applySpellCone(
  scene: Phaser.Scene,
  playerX: number,
  playerY: number,
  facingRad: number,
  def: SpellDefinition,
  enemies: SpellEnemyTarget[],
  damageMult: number,
  status?: EnemySpellStatusMap,
  opts?: {
    showFx?: boolean;
    registerWorldDraw?:
      | ((go: Phaser.GameObjects.GameObject) => void)
      | undefined;
    /** Cast multiplier for the burn when it differs from the strike mult. */
    onHitMult?: number;
  },
): number {
  if (opts?.showFx !== false) {
    const coneRangeWu = spellConeRangeWu(def);
    // A channeled fire cone draws its own incinerate streams for the whole
    // channel (`ConeOfFireIncinerateChannelFx`), so this one-shot cone art
    // must not double it.
    const channeledFire =
      def.id === "cone_of_fire" && def.mechanicType === "channeled_cone";
    if (!channeledFire) {
      showSpellConeFx(
        scene,
        playerX,
        playerY,
        facingRad,
        coneRangeWu,
        def.coneArcDeg!,
        requireSpellDamageType(def),
        opts?.registerWorldDraw,
      );
    }
  }
  return strikeSpellCone(
    scene,
    playerX,
    playerY,
    facingRad,
    def,
    enemies,
    damageMult,
    status,
    opts?.onHitMult ?? damageMult,
  );
}

/**
 * Gear/talent multiplier on player ranged range, applied to per-spell authored
 * projectile travel (base `player.json` value → 1×, no hidden constant).
 */
function playerRangeScale(): number {
  const base = basePlayerTuning().rangedMaxRangeWu;
  if (base <= 0) return 1;
  return playerTuning().rangedMaxRangeWu / base;
}

/**
 * Burst then splash on an instant hit: burst damage on the primary, then the
 * splash (burst, or base damage when the row has none, × `burstBlastDamageScale`)
 * around it. The row's own burn rides along through `applySpellBlastAt`.
 */
function applyBurstAndSplash(
  scene: Phaser.Scene,
  def: SpellDefinition,
  enemies: SpellEnemyTarget[],
  full: SpellEnemyTarget,
  damageMult: number,
  status: EnemySpellStatusMap | undefined,
  knockbackExcludeIds: ReadonlySet<string>,
  onSplash: ((x: number, y: number) => void) | undefined,
): void {
  const burst = def.burstDamage ?? 0;
  if (burst > 0) {
    applyDamage(
      full.damageable,
      playerSpellHit(burst * damageMult, requireSpellDamageType(def), "blast", {
        sourceId: def.id,
      }),
    );
  }
  if (def.blastRadiusWu === undefined) return;
  const splashDamage =
    (burst > 0 ? burst : requireSpellNumber(def, "baseDamage")) *
    requireSpellNumber(def, "burstBlastDamageScale");
  applySpellBlastAt(
    scene,
    full.x,
    full.y,
    { ...def, baseDamage: splashDamage },
    enemies,
    damageMult,
    status,
    knockbackExcludeIds,
  );
  onSplash?.(full.x, full.y);
}

export function applyInstantTargeted(
  scene: Phaser.Scene,
  def: SpellDefinition,
  enemies: SpellEnemyTarget[],
  targetId: string | null,
  playerX: number,
  playerY: number,
  damageMult: number,
  status?: EnemySpellStatusMap,
  /** A splash landed at this point, so the caller can draw its own art. */
  onSplash?: (x: number, y: number) => void,
): string | null {
  const maxR = worldUnit(
    requireSpellNumber(def, "groundTargetMaxRangeWu"),
    scene.registry,
  );
  const living = enemies.filter((e) => e.damageable.alive);
  const target =
    (targetId && living.find((e) => e.id === targetId)) ||
    nearestEnemy(playerX, playerY, living, maxR);
  if (!target) return null;
  const full = enemies.find((e) => e.id === target.id);
  if (!full) return null;
  // A row can gate its splash on an existing burn, so read the state before
  // any of this hit's damage or its own burn lands.
  const wasBurning = status?.isBurning(full.id) ?? false;
  const damageType = requireSpellDamageType(def);
  const hitDamage = (def.baseDamage ?? 0) * damageMult;
  const blastKnockbackExclude = new Set<string>([full.id]);
  if (hitDamage > 0) {
    applyDamage(
      full.damageable,
      playerSpellHit(hitDamage, damageType, "instant", { sourceId: def.id }),
    );
    applyEnemyKnockbackFrom(
      full.enemy,
      playerX,
      playerY,
      worldUnit(spellDirectKnockback(def), scene.registry),
    );
  } else {
    blastKnockbackExclude.delete(full.id);
  }
  if (!def.requiresBurningTarget || wasBurning) {
    applyBurstAndSplash(
      scene,
      def,
      enemies,
      full,
      damageMult,
      status,
      blastKnockbackExclude,
      onSplash,
    );
  }
  if (status && def.onHit) {
    applySpellOnHitEffects(
      status,
      full.id,
      def.onHit,
      damageType,
      def.id,
      damageMult,
    );
  }
  if (
    status &&
    def.curseMs !== undefined &&
    def.curseDamageTakenPct !== undefined
  ) {
    status.applyCurse(full.id, def.curseDamageTakenPct, def.curseMs);
  }
  return full.id;
}

export function applyChainLightning(
  scene: Phaser.Scene,
  playerX: number,
  playerY: number,
  def: SpellDefinition,
  enemies: SpellEnemyTarget[],
  damageMult: number,
  startEnemyId?: string | null,
  status?: EnemySpellStatusMap,
): void {
  const hopRange = worldUnit(def.chainLightningHopRangeWu!, scene.registry);
  const living = enemies.filter((e) => e.damageable.alive);
  const start =
    (startEnemyId && living.find((e) => e.id === startEnemyId)) ||
    nearestEnemy(playerX, playerY, living);
  if (!start) return;
  // The start enemy is struck directly below; hops jump to other enemies only.
  const chain = pickChainLightningTargets(
    start.x,
    start.y,
    living.filter((e) => e.id !== start.id),
    def.chainLightningHops!,
    hopRange,
  );
  const damage = requireSpellNumber(def, "baseDamage") * damageMult;
  const damageType = requireSpellDamageType(def);
  const applyHopHit = (enemyId: string) => {
    if (status && def.onHit) {
      applySpellOnHitEffects(
        status,
        enemyId,
        def.onHit,
        damageType,
        def.id,
        damageMult,
      );
    }
  };
  const startFull = living.find((e) => e.id === start.id)!;
  applyDamage(
    startFull.damageable,
    playerSpellHit(damage, damageType, "instant", { sourceId: def.id }),
  );
  applyEnemyKnockbackFrom(
    startFull.enemy,
    playerX,
    playerY,
    worldUnit(spellChainKnockback(def), scene.registry),
  );
  applyHopHit(start.id);
  if (def.id === CHAIN_LIGHTNING_SPELL_ID && pvfxPackLoaded(scene)) {
    // The bolt comes from the caster: point the burst along that travel.
    playLightningBoltImpactFx(
      scene,
      start.x,
      start.y,
      Math.atan2(start.y - playerY, start.x - playerX),
    );
  }
  let fromX = start.x;
  let fromY = start.y;
  for (const hop of chain) {
    const full = living.find((e) => e.id === hop.id);
    if (!full) continue;
    applyDamage(
      full.damageable,
      playerSpellHit(damage, damageType, "instant", { sourceId: def.id }),
    );
    applyEnemyKnockbackFrom(
      full.enemy,
      fromX,
      fromY,
      worldUnit(spellChainHopKnockback(def), scene.registry),
    );
    applyHopHit(full.id);
    if (def.id === CHAIN_LIGHTNING_SPELL_ID && pvfxPackLoaded(scene)) {
      // Each hop arrives from the previous target, not from the caster.
      playLightningBoltImpactFx(
        scene,
        hop.x,
        hop.y,
        Math.atan2(hop.y - fromY, hop.x - fromX),
      );
    }
    fromX = hop.x;
    fromY = hop.y;
  }
  if (chain.length > 0) {
    showChainLightningFx(
      scene,
      { x: start.x, y: start.y },
      chain.map((h) => ({ x: h.x, y: h.y })),
    );
  }
}

/** @deprecated use spawnSpellProjectile */
export function spawnChanneledFireball(
  scene: Phaser.Scene,
  playerX: number,
  playerY: number,
  angleRad: number,
  def: SpellDefinition,
  damageMult: number,
  id: string,
): PlayerProjectile {
  return spawnSpellProjectile(
    scene,
    playerX,
    playerY,
    angleRad,
    def,
    damageMult,
    id,
  );
}

export { applyHealAmount };

export function applyChanneledHeal(
  damageable: Damageable,
  def: SpellDefinition,
): void {
  applyHealAmount(damageable, requireSpellNumber(def, "healAmount"));
}
