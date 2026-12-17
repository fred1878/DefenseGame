import {
  frostArmorBuffRemainingMs,
  frostArmorShellActive,
} from "../../combat/rules/frostArmor";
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
  return {
    id: "frost_armor",
    label: "Flash Freeze Guard",
    icon: { sheet: "spell", key: "spell_icon_frost_armor" },
    remainingMs,
    durationMs,
    stacks: chargesLeft,
    detail: `${chargesLeft} charge${chargesLeft === 1 ? "" : "s"} · absorbs frost shell hits`,
    pulse: true,
  };
}
