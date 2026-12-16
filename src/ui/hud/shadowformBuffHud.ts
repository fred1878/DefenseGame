import {
  shadowformActive,
  shadowformBuffRemainingMs,
} from "../../combat/rules/shadowform";
import { tuning } from "../../tuning/gameTuning";
import type { TalentBuffEntry } from "./talentBuffBar";

function multLine(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return rounded % 1 === 0 ? String(rounded) : rounded.toFixed(2);
}

/** Live Shadowform entry for the defense buff strip (`shadowformEndsAt` on the run). */
export function shadowformBuffEntry(
  endsAt: number,
  startedAt: number,
  nowMs: number,
): TalentBuffEntry | null {
  if (!shadowformActive(endsAt, nowMs)) return null;
  const remainingMs = shadowformBuffRemainingMs(endsAt, nowMs);
  const durationMs =
    startedAt > 0 && endsAt > startedAt ? endsAt - startedAt : remainingMs;
  const mechanics = tuning("shadowform");
  return {
    id: "shadowform",
    label: "Shadowform",
    icon: { sheet: "spell", key: "spell_icon_shadowform" },
    remainingMs,
    durationMs,
    detail: `Speed ×${multLine(mechanics.moveSpeedMult)}, damage taken ×${multLine(mechanics.damageTakenMult)}, aggro radius ×${multLine(mechanics.aggroRadiusMult)}`,
    pulse: true,
  };
}
