import type { StackBuffDef } from "../combat/rules/stackBuffs";
import type { TalentAbilities } from "./talentAbilities";
import { adaptiveArmourBonus, armourWindowRemainingMs } from "./talentArmour";
import { coinIsHeads, coinWindowRemainingMs } from "./talentCoin";
import { meleeKillStacks, newestMeleeKillAt } from "./talentCombatCrit";
import {
  gritStacks,
  newestHitTakenAt,
  rebukeHitsNow,
} from "./talentCombatDefence";
import {
  buffViewsFrom,
  type TalentBuffIcon,
  type TalentBuffView,
  warmIconsFor,
} from "./talentCombatHud";
import { holdStepsNow, stillnessRamp } from "./talentCombatMovement";
import { wardSource, wardUntilMsNow } from "./talentCombatRefusal";
import { combatAbilities, combatClockMs } from "./talentCombatState";
import { meleeHasteUntilMs } from "./talentCombatStrike";

/**
 * The rows a caller asks the live runtime for: the buffs the HUD strip shows
 * and the icons it bakes, plus the stack buffs gear runs. These gather state
 * from every family, which is why they sit beside the face instead of in one
 * family: no single family owns all of them.
 */

/**
 * Every buff the HUD strip shows right now, in the runtime's stable order.
 * The tiles themselves live in `talentCombatHud`: this gathers the live state
 * into one snapshot and hands it over, so the strip reads no globals.
 */
export function talentBuffViews(): TalentBuffView[] {
  return buffViewsFrom({
    abilities: combatAbilities(),
    clockMs: combatClockMs(),
    armourBonus: adaptiveArmourBonus(),
    armourRemainingMs: armourWindowRemainingMs(),
    gritStacks: gritStacks(),
    newestHitTakenAt: newestHitTakenAt(),
    holdSteps: holdStepsNow(),
    stillnessRamp: stillnessRamp(),
    rebukeHits: rebukeHitsNow(),
    wardUntilMs: wardUntilMsNow(),
    wardSource: wardSource(),
    meleeHasteUntil: meleeHasteUntilMs(),
    meleeKillStacks: meleeKillStacks(),
    newestMeleeKillAt: newestMeleeKillAt(),
    coinRemainingMs: coinWindowRemainingMs(),
    coinHeads: coinIsHeads(),
  });
}

/** Icons the HUD may need this night — baked during load, not on first hit. */
export function talentBuffWarmIcons(): TalentBuffIcon[] {
  return warmIconsFor(combatAbilities());
}

/**
 * Stack buffs the learned talents grant, in the gear-mechanic vocabulary so
 * both sources share one runtime (`StackBuffs`). Blade's flurry is melee only,
 * and its `@talent` source keeps it out of every item's melee flurry buff.
 */
export function talentStackBuffDefs(learned: TalentAbilities): StackBuffDef[] {
  const defs: StackBuffDef[] = [];
  if (learned.flurry) {
    defs.push({
      id: "flurryMelee@talent",
      perStackPct: learned.flurry.pctPerStack,
      maxStacks: learned.flurry.maxStacks,
      durationMs: learned.flurry.ms,
      trigger: "meleeHit",
    });
  }
  if (learned.momentum) {
    defs.push({
      id: "momentum@talent",
      perStackPct: learned.momentum.pctPerStack,
      maxStacks: learned.momentum.maxStacks,
      durationMs: learned.momentum.ms,
      trigger: "kill",
    });
  }
  return defs;
}
