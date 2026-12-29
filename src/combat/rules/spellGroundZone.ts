import type Phaser from "phaser";
import {
  type SpellDefinition,
  requireSpellDamageType,
} from "../../content/spells";
import { spellChannelTickMs } from "../../content/spellTargeting";
import {
  applyDamage,
  playerSpellHit,
  type Damageable,
  type DamageDelivery,
  type DamageType,
} from "./DamageSystem";
import { enemiesInDisk, type EnemyHitTarget } from "./spellMechanics";
import { emitGameEvent } from "../../core/gameEvents";
import type { EnemySpellStatusMap } from "./enemySpellStatus";
import { applySpellOnHitEffects } from "./spellOnHitEffects";
import { dotDamageMult } from "./dotDamage";
import { worldUnit } from "../../config/worldScale";
import { spellBlastRadiusWu } from "./spellRadius";
import {
  channeledGroundZoneCompletionRemainder,
  channeledGroundZoneMaxTicks,
  channeledGroundZonePerTickDamage,
} from "./channeledGroundZoneChannel";

export type SpellGroundZone = {
  id: string;
  spellId: string;
  x: number;
  y: number;
  radiusWu: number;
  expiresAt: number;
  tickAccumMs: number;
  tickEveryMs: number;
  tickDamage: number;
  /** Cast multiplier without Kindling; the burn applies Kindling itself. */
  castMult: number;
  /** Ticks that dealt channel damage (channeled zones only). */
  channelTicksDone?: number | undefined;
  channelMaxTicks?: number | undefined;
  channelDamageRemainder?: number | undefined;
  burstDamage?: number | undefined;
  damageType: DamageType;
  onHit?: SpellDefinition["onHit"];
  /** After channel burst, dot ticks use linger def. */
  lingerDotDps?: number | undefined;
  lingerDotMs?: number | undefined;
  didBurst?: boolean;
  /** Flamestrike (etc.): tear down PVFX when the linger zone expires. */
  destroyLingerFx?: (() => void) | undefined;
};

export function spawnGroundZone(
  scene: Phaser.Scene,
  def: SpellDefinition,
  centerX: number,
  centerY: number,
  damageMult: number,
  now: number,
  opts?: {
    durationMs: number;
    includeBurst?: boolean;
    lingerDot?: boolean;
  },
): SpellGroundZone {
  if (def.blastRadiusWu === undefined) {
    throw new Error(`spawnGroundZone requires blastRadiusWu for ${def.id}`);
  }
  const r = worldUnit(spellBlastRadiusWu(def), scene.registry);
  const lingerDot = opts?.lingerDot ?? false;
  const tickDamage = lingerDot
    ? 0
    : channeledGroundZonePerTickDamage(def, damageMult * dotDamageMult());
  const channelMaxTicks = lingerDot
    ? undefined
    : channeledGroundZoneMaxTicks(def);
  const channelDamageRemainder = lingerDot
    ? undefined
    : channeledGroundZoneCompletionRemainder(def, damageMult * dotDamageMult());
  return {
    id: `zone_${def.id}_${now}`,
    spellId: def.id,
    x: centerX,
    y: centerY,
    radiusWu: r,
    expiresAt: now + (opts?.durationMs ?? def.channelMs ?? 2500),
    tickAccumMs: 0,
    tickEveryMs: lingerDot
      ? (def.lingerTickMs ?? 250)
      : spellChannelTickMs(def),
    tickDamage,
    castMult: damageMult,
    channelTicksDone: lingerDot ? undefined : 0,
    channelMaxTicks,
    channelDamageRemainder,
    burstDamage:
      opts?.includeBurst && def.burstDamage
        ? def.burstDamage * damageMult * dotDamageMult()
        : undefined,
    damageType: requireSpellDamageType(def),
    onHit: def.onHit,
    lingerDotDps: lingerDot ? def.onHit?.dotDps : undefined,
    lingerDotMs: lingerDot ? def.onHit?.dotMs : undefined,
    didBurst: false,
  };
}

export function tickSpellGroundZones(
  _scene: Phaser.Scene,
  zones: SpellGroundZone[],
  now: number,
  deltaMs: number,
  enemies: Array<EnemyHitTarget & { damageable: Damageable; id: string }>,
  status: EnemySpellStatusMap,
  /** True when a solid rock or structure blocks the line from one point to another. */
  blockedBySolid?: (x0: number, y0: number, x1: number, y1: number) => boolean,
): SpellGroundZone[] {
  return zones.filter((z) => {
    z.tickAccumMs += deltaMs;
    const nearby = enemiesInDisk(z.x, z.y, z.radiusWu, enemies);
    // The zone burns from its own center: a wall between center and body gives cover.
    const inZone = blockedBySolid
      ? nearby.filter((e) => !blockedBySolid(z.x, z.y, e.x, e.y))
      : nearby;
    burstGroundZone(z, inZone, enemies, status);
    while (z.tickAccumMs >= z.tickEveryMs) {
      z.tickAccumMs -= z.tickEveryMs;
      const tickDmg = groundZoneTickDamage(z);
      if (tickDmg <= 0) continue;
      emitGroundZoneHit(z);
      damageGroundZoneEnemies(
        z,
        tickDmg,
        inZone,
        enemies,
        status,
        !z.lingerDotDps,
        "lingerTick",
      );
    }
    const alive = now < z.expiresAt;
    if (!alive) z.destroyLingerFx?.();
    return alive;
  });
}

/** Opening hit of a burst zone, dealt once on the first tick it is alive. */
function burstGroundZone(
  z: SpellGroundZone,
  inZone: EnemyHitTarget[],
  enemies: Array<EnemyHitTarget & { damageable: Damageable; id: string }>,
  status: EnemySpellStatusMap,
): void {
  if (!z.burstDamage || z.didBurst) return;
  z.didBurst = true;
  emitGroundZoneHit(z);
  damageGroundZoneEnemies(
    z,
    z.burstDamage,
    inZone,
    enemies,
    status,
    true,
    "blast",
  );
}

/** One tick's damage: linger DPS or the channel split, plus its remainder. */
function groundZoneTickDamage(z: SpellGroundZone): number {
  let tickDmg =
    z.lingerDotDps && z.lingerDotDps > 0
      ? z.lingerDotDps * z.castMult * dotDamageMult() * (z.tickEveryMs / 1000)
      : z.tickDamage;
  if (
    !z.lingerDotDps &&
    z.channelMaxTicks !== undefined &&
    z.channelDamageRemainder !== undefined &&
    z.channelDamageRemainder > 0 &&
    // spawnGroundZone starts the counter at 0 on every non-linger zone.
    z.channelTicksDone! + 1 >= z.channelMaxTicks
  ) {
    tickDmg += z.channelDamageRemainder;
  }
  if (!z.lingerDotDps) {
    z.channelTicksDone! += 1;
  }
  return tickDmg;
}

/** Damage every living enemy in the disk, applying on-hit effects when asked. */
function damageGroundZoneEnemies(
  z: SpellGroundZone,
  damage: number,
  inZone: EnemyHitTarget[],
  enemies: Array<EnemyHitTarget & { damageable: Damageable; id: string }>,
  status: EnemySpellStatusMap,
  applyOnHit: boolean,
  /** `blast` for the one-shot burst, `lingerTick` for later ticks. */
  delivery: DamageDelivery,
): void {
  for (const e of inZone) {
    const full = enemies.find((x) => x.id === e.id);
    if (!full?.damageable.alive) continue;
    applyDamage(
      full.damageable,
      playerSpellHit(damage, z.damageType, delivery, {
        sourceId: z.spellId,
      }),
    );
    if (!applyOnHit || !z.onHit) continue;
    applySpellOnHitEffects(
      status,
      full.id,
      z.onHit,
      z.damageType,
      z.spellId,
      z.castMult,
    );
  }
}

/** Telegraph pulse drawn where the zone lands damage. */
function emitGroundZoneHit(z: SpellGroundZone): void {
  emitGameEvent("spellHitArea", {
    kind: "disk",
    x: z.x,
    y: z.y,
    radius: z.radiusWu,
  });
}
