/**
 * Talent spend layouts for `--schools` fight replays. Each preset uses the
 * same opener, then spends every vigil from the save on a different path.
 */
export const SCHOOL_TALENT_PRESET_IDS = [
  "dirge-choir",
  "requiem-choir",
  "dirge-blade",
  "dirge-survivor",
  "save-then-choir",
] as const;

export type SchoolTalentPresetId = (typeof SCHOOL_TALENT_PRESET_IDS)[number];

export const DEFAULT_SCHOOL_TALENT_PRESET: SchoolTalentPresetId = "dirge-choir";

export type SchoolTalentPreset = {
  id: SchoolTalentPresetId;
  /** Station-III pick in the Bone Choir opener (Dirge vs Requiem). */
  tier3: string;
  /** Greed-learn order after the fixed opener until the budget is spent. */
  overflow: readonly string[];
  /**
   * When true, after `overflow` still tries to re-place non–Bone Choir ranks
   * that were on the source save (shallow stations first), then any legal node.
   */
  spillFromSave?: boolean;
};

/** Deep Bone Choir (economy spell-caster-like). */
const CHOIR_OVERFLOW = [
  "grave_gift",
  "marrow_gift",
  "bone_armour",
  "spirit_caller",
  "chorus_master",
  "gravecall",
  "rite_of_bones",
  "necrotic_bloom",
  "bone_wall",
  "deathless_vow",
  "grave_pact",
] as const;

const BLADE_OVERFLOW = [
  "sharpened_edge",
  "heavy_swing",
  "wide_arc",
  "steady_aim",
  "long_draw",
  "bloodletting",
  "iron_hide",
  "executioner",
  "crushing_blow",
] as const;

const SURVIVOR_OVERFLOW = [
  "thick_hide",
  "endure",
  "tough",
  "iron_stomach",
  "steady",
  "grit",
  "second_wind",
  "third_wind",
  "last_stand",
  "unbowed",
  "bulwark_stance",
  "regrowth",
  "nine_lives",
] as const;

export const SCHOOL_TALENT_PRESETS: Record<
  SchoolTalentPresetId,
  SchoolTalentPreset
> = {
  "dirge-choir": {
    id: "dirge-choir",
    tier3: "dirge",
    overflow: CHOIR_OVERFLOW,
  },
  "requiem-choir": {
    id: "requiem-choir",
    tier3: "requiem",
    overflow: CHOIR_OVERFLOW,
  },
  "dirge-blade": {
    id: "dirge-blade",
    tier3: "dirge",
    overflow: BLADE_OVERFLOW,
  },
  "dirge-survivor": {
    id: "dirge-survivor",
    tier3: "dirge",
    overflow: SURVIVOR_OVERFLOW,
  },
  "save-then-choir": {
    id: "save-then-choir",
    tier3: "dirge",
    overflow: CHOIR_OVERFLOW,
    spillFromSave: true,
  },
};

export function schoolTalentPreset(
  id: SchoolTalentPresetId,
): SchoolTalentPreset {
  return SCHOOL_TALENT_PRESETS[id];
}
