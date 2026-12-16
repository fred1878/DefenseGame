import { gameplayRandom } from "../../core/rng";
import { applyDamage, playerWeaponHit } from "../../combat/rules/DamageSystem";
import { gearWeaponDamageType } from "../../gear/gearRuntime";
import { decayEnemyKnockback } from "../../combat/rules/enemyKnockback";
import type { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import { enemyCollisionBodyRadius } from "../../entities/entityPhysics";
import type { EnemyInstance } from "../../entities/Enemy";
import {
  crushingBlowKnockbackMul,
  noteMeleeHit,
  sweepingStrikeChance,
  talentCombatAbilities,
} from "../../talents/talentCombat";

/** What one landed weapon hit needs to reach the talent behaviours. */
export type TalentWeaponHitHost = {
  enemies: readonly EnemyInstance[];
  playerX: number;
  playerY: number;
  /** Melee strike reach in pixels. */
  playerRangePx: number;
  status: EnemySpellStatusMap;
  nowMs: number;
  /** Adds invulnerability to the current run (riposte ward). */
  grantInvuln: (ms: number) => void;
  rng?: () => number;
};

/** What the once-per-swing talent step needs. */
export type TalentMeleeSwingHost = {
  /** Takes `ms` off every cooling spell (Second Cut). */
  reduceSpellCooldowns: (ms: number) => void;
};

export type TalentWeaponHit = {
  enemyId: string;
  damage: number;
  source: "melee" | "ranged";
};

/** What the per-frame Crushing Blow step needs. */
export type CrushingBlowHost = {
  enemies: readonly EnemyInstance[];
  /** Authored world units → pixels (enemy body contact). */
  wu: (atDefault2x: number) => number;
  nowMs: number;
};

/** How long a thrown body keeps hurting what it reaches, in ms. */
const CRUSHING_FLIGHT_MS = 600;

type CrushingFlight = {
  /**
   * The body the blow threw, by reference: a killing blow leaves a corpse, and
   * corpses are no longer moved by the enemy tick, so the flight has to carry
   * the body itself to make the throw read the same either way.
   */
  thrown: EnemyInstance;
  /** Its id when the throw started, to notice the shell being recycled. */
  thrownId: string;
  /** Damage the hit dealt; every body the throw reaches takes the same. */
  damage: number;
  /** Throw direction (unit), used while the body has no live knockback. */
  nx: number;
  ny: number;
  endsAt: number;
  /** Last tick this flight advanced, so a corpse can be slid by the frame dt. */
  lastMs: number;
  /** Bodies this throw already hit, so none is hit twice. */
  hit: Set<string>;
};

/** Throws in flight, across frames (the use case a stat cannot express). */
const flights: CrushingFlight[] = [];

/** Drop every throw in flight (scene shutdown / a fresh run). */
export function clearCrushingBlows(): void {
  flights.length = 0;
}

/**
 * Talent reactions to a landed weapon hit: a sweeping strike on a second
 * enemy, the wide-arc and flurry stacks, a Crushing Blow throw, and an armed
 * riposte's stun / ward.
 */
export function applyTalentWeaponHit(
  host: TalentWeaponHitHost,
  hit: TalentWeaponHit,
): void {
  if (hit.source !== "melee") return;
  const rng = host.rng ?? gameplayRandom;
  if (rng() * 100 < sweepingStrikeChance()) {
    const other = nearestOtherEnemy(host, hit.enemyId);
    if (other) {
      applyDamage(
        other.damageable,
        playerWeaponHit(hit.damage, gearWeaponDamageType("melee"), "melee"),
      );
    }
  }
  // The heavy-blow roll happened while pricing this hit, so the flag is read
  // before the next swing rolls again.
  if (crushingBlowKnockbackMul() > 1) startCrushingBlow(host, hit);
  const answer = noteMeleeHit(host.nowMs);
  if (answer.riposteStunMs > 0) {
    host.status.applyStun(hit.enemyId, answer.riposteStunMs);
    const bonusPct = talentCombatAbilities().riposte?.damagePct ?? 0;
    const target = host.enemies.find((e) => e.id === hit.enemyId);
    if (bonusPct > 0 && target?.damageable.alive) {
      applyDamage(
        target.damageable,
        playerWeaponHit(
          (hit.damage * bonusPct) / 100,
          gearWeaponDamageType("melee"),
          "melee",
        ),
      );
    }
  }
  if (answer.wardMs > 0) host.grantInvuln(answer.wardMs);
}

/**
 * Talents that belong to the swing rather than to each body it hit: Second
 * Cut's refund is paid once per swing, so an arc that catches three enemies
 * does not take three times the cooldown off.
 */
export function applyTalentMeleeSwing(host: TalentMeleeSwingHost): void {
  const refund = talentCombatAbilities().meleeCooldownRefund;
  if (refund) host.reduceSpellCooldowns(refund.ms);
}

/**
 * Crushing Blow: a heavy blow throws the enemy it hit downrange. Every body
 * that thrown enemy reaches while it flies takes the same damage the hit dealt
 * — checked per frame against where the body actually is.
 */
function startCrushingBlow(
  host: TalentWeaponHitHost,
  hit: TalentWeaponHit,
): void {
  const thrown = host.enemies.find((e) => e.id === hit.enemyId);
  if (!thrown) return;
  // The push is applied before this hook runs, so a killing blow already left
  // the corpse with its knockback velocity: throw that too.
  const speed = Math.hypot(thrown.knockbackVx, thrown.knockbackVy);
  const dx = thrown.sprite.x - host.playerX;
  const dy = thrown.sprite.y - host.playerY;
  const len = Math.hypot(dx, dy);
  flights.push({
    thrown,
    thrownId: hit.enemyId,
    damage: hit.damage,
    nx: speed > 1 ? thrown.knockbackVx / speed : len > 0 ? dx / len : 1,
    ny: speed > 1 ? thrown.knockbackVy / speed : len > 0 ? dy / len : 0,
    endsAt: host.nowMs + CRUSHING_FLIGHT_MS,
    lastMs: host.nowMs,
    hit: new Set([hit.enemyId]),
  });
}

/** Per-frame step: hurt the bodies each body in flight has reached. */
export function tickCrushingBlows(host: CrushingBlowHost): void {
  for (let i = flights.length - 1; i >= 0; i--) {
    const flight = flights[i]!;
    const thrown = flight.thrown;
    // A living shell with another id is the corpse slot reused by a spawn.
    const recycled =
      thrown.damageable.alive && thrown.damageable.id !== flight.thrownId;
    if (recycled || host.nowMs > flight.endsAt) {
      flights.splice(i, 1);
      continue;
    }
    const dtMs = Math.min(100, Math.max(0, host.nowMs - flight.lastMs));
    flight.lastMs = host.nowMs;
    // The enemy tick only moves living bodies, so a thrown corpse is slid here
    // with the same knockback velocity and decay a living body would use.
    if (!thrown.damageable.alive && dtMs > 0) {
      thrown.sprite.x += (thrown.knockbackVx * dtMs) / 1000;
      thrown.sprite.y += (thrown.knockbackVy * dtMs) / 1000;
      decayEnemyKnockback(thrown, dtMs);
    }
    const speed = Math.hypot(thrown.knockbackVx, thrown.knockbackVy);
    // The body's own motion is the flight path; the throw direction covers the
    // frames where it already stopped (a wall, a very heavy target).
    const nx = speed > 1 ? thrown.knockbackVx / speed : flight.nx;
    const ny = speed > 1 ? thrown.knockbackVy / speed : flight.ny;
    const thrownRadiusPx = host.wu(enemyCollisionBodyRadius(thrown.defId));
    for (const enemy of host.enemies) {
      if (flight.hit.has(enemy.id) || !enemy.damageable.alive) continue;
      const ex = enemy.sprite.x - thrown.sprite.x;
      const ey = enemy.sprite.y - thrown.sprite.y;
      const contactPx =
        thrownRadiusPx + host.wu(enemyCollisionBodyRadius(enemy.defId));
      if (Math.hypot(ex, ey) > contactPx) continue;
      // Only bodies ahead of the flight are struck by the thrown enemy.
      if (ex * nx + ey * ny <= 0) continue;
      flight.hit.add(enemy.id);
      applyDamage(
        enemy.damageable,
        playerWeaponHit(flight.damage, gearWeaponDamageType("melee"), "melee"),
      );
    }
  }
}

/** Closest living enemy in melee reach other than the one already hit. */
function nearestOtherEnemy(
  host: TalentWeaponHitHost,
  hitId: string,
): EnemyInstance | undefined {
  let best: EnemyInstance | undefined;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const enemy of host.enemies) {
    if (enemy.id === hitId || !enemy.damageable.alive) continue;
    const d = Math.hypot(
      enemy.sprite.x - host.playerX,
      enemy.sprite.y - host.playerY,
    );
    if (d > host.playerRangePx || d >= bestDist) continue;
    best = enemy;
    bestDist = d;
  }
  return best;
}
