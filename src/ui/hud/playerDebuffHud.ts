import type { PlayerStatusMap } from "../../combat/rules/playerDebuffs";
import { buffSeconds, type TalentBuffEntry } from "./talentBuffBar";

/** Buff strip shows whole seconds only; bucket remaining time to match. */
function wholeSecondRemainingMs(ms: number): number {
  const seconds = buffSeconds(ms);
  return seconds !== undefined && seconds > 0 ? seconds * 1000 : 0;
}

export function playerDebuffBuffEntries(
  status: PlayerStatusMap,
): TalentBuffEntry[] {
  const out: TalentBuffEntry[] = [];
  if (status.grievousActive()) {
    out.push({
      id: "debuff_grievous",
      label: "Grievous",
      remainingMs: wholeSecondRemainingMs(status.grievousRemaining()),
      detail: "Healing received is reduced.",
    });
  }
  if (status.chilledActive()) {
    out.push({
      id: "debuff_chilled",
      label: "Chilled",
      remainingMs: wholeSecondRemainingMs(status.chilledRemaining()),
      detail: "Move speed is reduced.",
    });
  }
  if (status.dazedActive()) {
    out.push({
      id: "debuff_dazed",
      label: "Dazed",
      remainingMs: wholeSecondRemainingMs(status.dazedRemaining()),
      detail: "Move speed is reduced.",
    });
  }
  if (status.weakenedActive()) {
    out.push({
      id: "debuff_weakened",
      label: "Weakened",
      remainingMs: wholeSecondRemainingMs(status.weakenedRemaining()),
      detail: "Weapon damage dealt is reduced.",
    });
  }
  if (status.isSilenced()) {
    out.push({
      id: "debuff_silence",
      label: "Silenced",
      remainingMs: wholeSecondRemainingMs(status.silenceRemaining()),
      detail: "Spells cannot be started.",
    });
  }
  return out;
}
