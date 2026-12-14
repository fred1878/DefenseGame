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
import type { Rng } from "../core/rng";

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
  for (const proc of gearWeaponProcs()) {
    if (rng() * 100 >= proc.chancePct) continue;
    if (proc.kind === "dot") {
      // Each resolved proc carries its own channel id (one per item roll or
      // talent proc), so two burns tick side by side; an untagged proc shares
      // the `proc` channel.
      opts.status.applyDot(
        opts.enemyId,
        proc.dps * dotDamageMult(),
        proc.ms,
        proc.damageType,
        /* v8 ignore next -- every dot proc carries a channel id */
        proc.source ?? "proc",
        "proc",
      );
    } else if (proc.kind === "slow") {
      // Procs author the slow as a percent; the status map stores a fraction.
      opts.status.applySlow(opts.enemyId, proc.slowPct / 100, proc.ms);
    } else {
      opts.status.applyStun(opts.enemyId, proc.ms);
    }
  }
  // Talent reactions that need the hit's target (Kairos' Due line stun).
  noteTalentWeaponHitTalent(opts.enemyId);
}
