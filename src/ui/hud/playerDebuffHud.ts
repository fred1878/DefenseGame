import type { PlayerStatusMap } from "../../combat/rules/playerDebuffs";
import type { TalentBuffEntry } from "./talentBuffBar";

export function playerDebuffBuffEntries(
  status: PlayerStatusMap,
): TalentBuffEntry[] {
  const out: TalentBuffEntry[] = [];
  if (status.grievousActive()) {
    out.push({
      id: "debuff_grievous",
      label: "Grievous",
      remainingMs: status.grievousRemaining(),
      detail: "Healing received is reduced.",
    });
  }
  if (status.chilledActive()) {
    out.push({
      id: "debuff_chilled",
      label: "Chilled",
      remainingMs: status.chilledRemaining(),
      detail: "Move speed is reduced.",
    });
  }
  if (status.dazedActive()) {
    out.push({
      id: "debuff_dazed",
      label: "Dazed",
      remainingMs: status.dazedRemaining(),
      detail: "Move speed is reduced.",
    });
  }
  if (status.weakenedActive()) {
    out.push({
      id: "debuff_weakened",
      label: "Weakened",
      remainingMs: status.weakenedRemaining(),
      detail: "Weapon damage dealt is reduced.",
    });
  }
  if (status.isSilenced()) {
    out.push({
      id: "debuff_silence",
      label: "Silenced",
      remainingMs: status.silenceRemaining(),
      detail: "Spells cannot be started.",
    });
  }
  return out;
}
