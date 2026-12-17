import {
  frostArmorBuffRemainingMs,
  frostArmorShellActive,
} from "../../combat/rules/frostArmor";
import { buffTile, frostArmorBuffDef } from "../../talents/buffDefinitions";
import type { TalentBuffEntry } from "./talentBuffBar";

/** Live Frost Armor entry for the defense buff strip. */
export function frostArmorBuffEntry(
  endsAt: number,
  startedAt: number,
  chargesLeft: number,
  nowMs: number,
): TalentBuffEntry | null {
  if (!frostArmorShellActive(endsAt, chargesLeft, nowMs)) return null;
  const remainingMs = frostArmorBuffRemainingMs(endsAt, nowMs);
  const durationMs =
    startedAt > 0 && endsAt > startedAt ? endsAt - startedAt : remainingMs;
  return buffTile(frostArmorBuffDef(chargesLeft), {
    remainingMs,
    durationMs,
    stacks: chargesLeft,
  });
}
