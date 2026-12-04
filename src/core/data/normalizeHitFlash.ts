import {
  PRESENTATION_FAMILIES,
  type PresentationFamily,
} from "../../combat/rules/damageTypes";
import {
  ConfigLoadError,
  requireBoolean,
  requireFiniteNumber,
  requireRecord,
} from "./configValidation";

export type HitFlashMode = "fill" | "multiply";

export type HitFlashFamilyEntry = {
  tint: number;
  mode: HitFlashMode;
  peakAlpha: number;
  colorFade: boolean;
  alphaFade: boolean;
  /** Flash tween for this family; a family without one uses the root `durationMs`. */
  durationMs: number;
};

export type HitFlashInput = {
  durationMs?: number;
  families?: Partial<Record<PresentationFamily, HitFlashFamilyInput>>;
};

export type HitFlashFamilyInput = {
  tint?: number;
  mode?: string;
  peakAlpha?: number;
  colorFade?: boolean;
  alphaFade?: boolean;
  durationMs?: number;
};

export type HitFlashConfig = {
  durationMs: number;
  families: Record<PresentationFamily, HitFlashFamilyEntry>;
};

/** Boot-required keys for `public/data/hit-flash.json` (see `DATA_FIELDS.md`). */
export const HIT_FLASH_BOOT_KEYS = ["durationMs", "families"] as const;

/** Required fields on each `families.<presentationFamily>` object. */
export const HIT_FLASH_FAMILY_BOOT_KEYS = [
  "tint",
  "mode",
  "peakAlpha",
  "colorFade",
  "alphaFade",
] as const satisfies readonly (keyof HitFlashFamilyEntry)[];

function requireTint(value: unknown, path: string): number {
  const n = requireFiniteNumber(value, path);
  if (!Number.isInteger(n) || n < 0 || n > 0xffffff) {
    throw new ConfigLoadError(`Expected integer tint 0..16777215 at ${path}`);
  }
  return n;
}

function requireHitFlashMode(value: unknown, path: string): HitFlashMode {
  if (value !== "fill" && value !== "multiply") {
    throw new ConfigLoadError(`Expected "fill" or "multiply" at ${path}`);
  }
  return value;
}

function normalizeFamilyEntry(
  raw: unknown,
  path: string,
  fallbackDurationMs: number,
): HitFlashFamilyEntry {
  const entry = requireRecord(raw, path);
  return {
    tint: requireTint(entry.tint, `${path}.tint`),
    mode: requireHitFlashMode(entry.mode, `${path}.mode`),
    peakAlpha: requireFiniteNumber(entry.peakAlpha, `${path}.peakAlpha`),
    colorFade: requireBoolean(entry.colorFade, `${path}.colorFade`),
    alphaFade: requireBoolean(entry.alphaFade, `${path}.alphaFade`),
    durationMs:
      entry.durationMs === undefined
        ? fallbackDurationMs
        : requireFiniteNumber(entry.durationMs, `${path}.durationMs`),
  };
}

export function normalizeHitFlash(
  raw: HitFlashInput | null | undefined,
): HitFlashConfig {
  const root = requireRecord(raw, "hit-flash");
  const familiesRaw = requireRecord(root.families, "hit-flash.families");
  const durationMs = requireFiniteNumber(
    root.durationMs,
    "hit-flash.durationMs",
  );
  const families = {} as Record<PresentationFamily, HitFlashFamilyEntry>;
  for (const family of PRESENTATION_FAMILIES) {
    families[family] = normalizeFamilyEntry(
      familiesRaw[family],
      `hit-flash.families.${family}`,
      durationMs,
    );
  }
  return {
    durationMs,
    families,
  };
}
