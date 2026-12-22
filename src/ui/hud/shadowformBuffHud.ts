import {
  shadowformActive,
  shadowformBuffRemainingMs,
} from "../../combat/rules/shadowform";
import { buffTile, shadowformBuffDef } from "../../talents/buffDefinitions";
import { tuning } from "../../tuning/gameTuning";
import type { TalentBuffEntry } from "./talentBuffBar";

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
  return buffTile(shadowformBuffDef(tuning("shadowform")), {
    remainingMs,
    durationMs,
  });
}
