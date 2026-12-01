import type { PresentationFamily } from "../combat/rules/damageTypes";
import type {
  HitFlashConfig,
  HitFlashFamilyEntry,
} from "../core/data/normalizeHitFlash";
import { setTuning, tuning } from "../tuning/gameTuning";

/** Replace runtime hit-flash tuning after `public/data/hit-flash.json` loads (Boot). */
export function applyHitFlashConfig(config: HitFlashConfig): void {
  setTuning("hitFlash", {
    durationMs: config.durationMs,
    families: { ...config.families },
  });
}

export function hitFlashDurationMs(): number {
  return tuning("hitFlash").durationMs;
}

/** Entry for one presentation family (`impact` reads `physical`). */
export function hitFlashFamilyEntry(
  family: PresentationFamily,
): HitFlashFamilyEntry {
  return tuning("hitFlash").families[family];
}

export function hitFlashTintFor(family: PresentationFamily): number {
  return hitFlashFamilyEntry(family).tint;
}
