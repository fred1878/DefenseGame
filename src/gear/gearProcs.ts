import { gameplayRandom } from "../core/rng";
import type { Damageable } from "../combat/rules/DamageSystem";
import { applyHealAmount } from "../combat/rules/SpellEffects";
import type { EnemySpellStatusMap } from "../combat/rules/enemySpellStatus";
import { dotDamageMult } from "../combat/rules/dotDamage";
import {
  noteTalentWeaponHitTalent,
  talentLifestealScale,
} from "../combat/rules/talentHooks";
import { noteLifeStealHeal } from "../combat/rules/lifeSteal";
import { gearWeaponProcs, takeLifestealHeal } from "./gearRuntime";
import type { OnHitProc } from "./gearTypes";
import type { Rng } from "../core/rng";

function rollsOnWeaponHit(proc: OnHitProc): boolean {
  return (
    proc.kind === "dot" ||
    proc.hitScope === "weaponAndSpellDirect" ||
    proc.hitScope === undefined
  );
}

function rollsOnSpellDirectHit(proc: OnHitProc): boolean {
  return proc.hitScope === "weaponAndSpellDirect";
}

function applyOneProc(
  proc: OnHitProc,
  enemyId: string,
  status: EnemySpellStatusMap,
): void {
  if (proc.kind === "dot") {
    // Each resolved proc carries its own channel id (one per item roll or
    // talent proc), so two burns tick side by side; an untagged proc shares
    // the `proc` channel.
    status.applyDot(
      enemyId,
      proc.dps * dotDamageMult(),
      proc.ms,
      proc.damageType,
      proc.source ?? "proc",
      "proc",
    );
  } else if (proc.kind === "slow") {
    // Procs author the slow as a percent; the status map stores a fraction.
    status.applySlow(enemyId, proc.slowPct / 100, proc.ms);
  } else {
    status.applyStun(enemyId, proc.ms);
  }
}

function rollHitProcs(opts: {
  enemyId: string;
  status: EnemySpellStatusMap;
  include: (proc: OnHitProc) => boolean;
  rng: Rng;
}): void {
  for (const proc of gearWeaponProcs()) {
    if (!opts.include(proc)) continue;
    if (opts.rng() * 100 >= proc.chancePct) continue;
    applyOneProc(proc, opts.enemyId, opts.status);
  }
}

/** Kairos slow/stun procs on a spell's direct damage hit (not DoT or channel ticks). */
export function applySpellDirectHitProcs(opts: {
  enemyId: string;
  status: EnemySpellStatusMap;
  rng?: Rng;
}): void {
  const rng = opts.rng ?? gameplayRandom;
  rollHitProcs({
    enemyId: opts.enemyId,
    status: opts.status,
    include: rollsOnSpellDirectHit,
    rng,
  });
}

/** Lifesteal and on-hit procs after a weapon (melee or ranged auto-attack) hit. */
export function applyWeaponHitEffects(opts: {
  enemyId: string;
  damage: number;
  status: EnemySpellStatusMap;
  player: Damageable;
  rng?: Rng;
}): void {
  const rng = opts.rng ?? gameplayRandom;
  const heal = takeLifestealHeal(
    opts.damage,
    talentLifestealScale(opts.player.hp, opts.player.maxHp),
  );
  if (heal > 0) {
    const beforeHp = opts.player.hp;
    applyHealAmount(opts.player, heal);
    noteLifeStealHeal(opts.player.hp - beforeHp);
  }
  rollHitProcs({
    enemyId: opts.enemyId,
    status: opts.status,
    include: rollsOnWeaponHit,
    rng,
  });
  // Talent reactions that need the hit's target (Kairos' Due line stun).
  noteTalentWeaponHitTalent(opts.enemyId);
}
