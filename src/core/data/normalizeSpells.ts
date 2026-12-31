import { DAMAGE_TYPES } from "../../combat/rules/damageTypes";
import { SPELL_POOL_SCHOOL_ORDER } from "../../content/spellPoolSchools";
import type { SpellDefinition, SpellMechanicType } from "../../content/spells";
import type { ShadowformMechanics } from "../../config/shadowformMechanics";
import { ConfigLoadError, requireFiniteNumber } from "./configValidation";

export type SpellsFileInput = { spells: SpellDefinition[] };

/** Boot-validated spell file and row identifiers (see `DATA_FIELDS.md`). */
export const SPELLS_FILE_BOOT_KEYS = ["spells"] as const;
export const SPELL_ROW_BOOT_STRING_FIELDS = ["id", "mechanicType"] as const;

/** Per-`mechanicType` numeric fields required at boot (before knockback rules). */
export const SPELL_MECHANIC_TYPE_BOOT_FIELDS: Record<
  string,
  readonly string[]
> = {
  projectile: ["baseDamage", "projectileSpeedWu", "projectileMaxTravelWu"],
  projectile_aoe: ["baseDamage", "projectileSpeedWu", "projectileMaxTravelWu"],
  tracking_projectile: [
    "baseDamage",
    "projectileSpeedWu",
    "projectileMaxTravelWu",
  ],
  swing: ["baseDamage", "swingRangeWu", "swingArcDeg", "swingFxSizePx"],
  tracking_swing: [
    "baseDamage",
    "swingRangeWu",
    "swingArcDeg",
    "swingFxSizePx",
  ],
  cone: ["baseDamage", "coneRangeWu", "coneArcDeg"],
  channeled_cone: ["baseDamage", "coneRangeWu", "coneArcDeg"],
  blast: ["baseDamage"],
  channeled: ["baseDamage"],
  instant_targeted: ["baseDamage"],
  heal: ["healAmount"],
  blink: [
    "blinkDistanceWu",
    "blinkResolveBinarySearchIterations",
    "blinkPartialMoveEpsilonWu",
    "blinkEdgeInsetWu",
  ],
  dash: [
    "dashDistanceWu",
    "dashDurationMs",
    "dashResolveBinarySearchIterations",
    "dashPartialMoveEpsilonWu",
    "dashEdgeInsetWu",
  ],
  ice_wall: [
    "iceWallDistanceWu",
    "iceWallDurationMs",
    "iceWallBlockGapWu",
    "iceWallBlockSizeWu",
  ],
  totem: [
    "baseDamage",
    "projectileSpeedWu",
    "projectileMaxTravelWu",
    "totemDurationMs",
    "totemFireIntervalMs",
    "totemRangeWu",
  ],
  buff: ["shadowformDurationMs"],
  shield: ["shieldDurationMs", "shieldArmour", "shieldCharges", "shieldStunMs"],
};

/** Extra boot fields when `id` is `frost_armor`. */
export const SPELL_FROST_ARMOR_BOOT_FIELDS = [
  "frostArmorDurationMs",
  "frostArmorCharges",
  "frostArmorAbsorbMaxHpPct",
] as const;

/** Extra boot field for `instant_targeted` rows with a `blastRadiusWu` splash. */
export const SPELL_SPLASH_BOOT_FIELDS = ["burstBlastDamageScale"] as const;

/** Optional riders: validated only when a spell row sets them. */
export const SPELL_OPTIONAL_RIDER_BOOT_FIELDS = [
  "drainHealPct",
  "curseMs",
  "curseDamageTakenPct",
  "shieldShockDamage",
  "requiresBurningTarget",
  "castWhileMoving",
  "castMoveSpeedPct",
] as const;

/** Rows that must author their own cast/aim range — no global fallback. */
export const SPELL_GROUND_RANGE_BOOT_FIELDS = [
  "groundTargetMaxRangeWu",
] as const;

/** Mechanics whose rows must author `baseDamage` (no hidden code default). */
const DAMAGING_MECHANICS: ReadonlySet<SpellMechanicType> = new Set([
  "projectile",
  "projectile_aoe",
  "tracking_projectile",
  "swing",
  "tracking_swing",
  "cone",
  "channeled_cone",
  "blast",
  "channeled",
  "instant_targeted",
  "totem",
]);

/** Extra boot fields when `id` is `shadowform`. */
export const SPELL_SHADOWFORM_BOOT_FIELDS = [
  "shadowformMoveSpeedMult",
  "shadowformDamageTakenMult",
  "shadowformAggroRadiusMult",
] as const;

/** Knockback-related fields validated by mechanic (any spell row may use a subset). */
export const SPELL_KNOCKBACK_BOOT_FIELDS = [
  "knockback",
  "blastKnockback",
  "chainKnockback",
  "chainHopKnockback",
  "chainLightningHops",
  "chainLightningHopRangeWu",
] as const;

const SPELLS_WITHOUT_KNOCKBACK: ReadonlySet<SpellMechanicType> = new Set([
  "heal",
  "ice_wall",
  "buff",
  "blink",
  "dash",
  "channeled",
  "channeled_area",
  "shield",
]);

function spellPath(spellId: string, index: number): string {
  return `spells[${index}].${spellId}`;
}

const DAMAGE_TYPE_SET = new Set<string>(DAMAGE_TYPES);

/**
 * A damaging spell must name its type (see `docs/DAMAGE.md` §4.1); only rows
 * whose mechanic cannot deal damage may omit it. There is no default type.
 */
function validateSpellDamageType(def: SpellDefinition, path: string): void {
  if (def.damageType === undefined) {
    if (DAMAGING_MECHANICS.has(def.mechanicType)) {
      throw new ConfigLoadError(
        `${path}.damageType is required on a damaging spell`,
      );
    }
    return;
  }
  if (!DAMAGE_TYPE_SET.has(def.damageType)) {
    throw new ConfigLoadError(
      `${path}.damageType must be one of ${DAMAGE_TYPES.join(", ")}`,
    );
  }
}

function validatePoolSchool(def: SpellDefinition, path: string): void {
  if (def.poolSchool === undefined) return;
  if (
    !(SPELL_POOL_SCHOOL_ORDER as readonly string[]).includes(def.poolSchool)
  ) {
    throw new ConfigLoadError(
      `${path}.poolSchool must be one of ${SPELL_POOL_SCHOOL_ORDER.join(", ")}`,
    );
  }
}

function requireKnockback(def: SpellDefinition, path: string): number {
  return requireFiniteNumber(def.knockbackWu, `${path}.knockbackWu`);
}

function requireBlastKnockback(def: SpellDefinition, path: string): number {
  return requireFiniteNumber(def.blastKnockbackWu, `${path}.blastKnockbackWu`);
}

function requireBlastRadiusWu(def: SpellDefinition, path: string): number {
  return requireFiniteNumber(def.blastRadiusWu, `${path}.blastRadiusWu`);
}

function validateSpellAmounts(def: SpellDefinition, path: string): void {
  if (DAMAGING_MECHANICS.has(def.mechanicType)) {
    requireFiniteNumber(def.baseDamage, `${path}.baseDamage`);
  }
  if (def.mechanicType === "heal") {
    requireFiniteNumber(def.healAmount, `${path}.healAmount`);
  }
  if (def.drainHealPct !== undefined) {
    requireFiniteNumber(def.drainHealPct, `${path}.drainHealPct`);
  }
  if (def.curseMs !== undefined || def.curseDamageTakenPct !== undefined) {
    requireFiniteNumber(def.curseMs, `${path}.curseMs`);
    requireFiniteNumber(def.curseDamageTakenPct, `${path}.curseDamageTakenPct`);
  }
  if (def.shieldShockDamage !== undefined) {
    requireFiniteNumber(def.shieldShockDamage, `${path}.shieldShockDamage`);
  }
  if (
    def.mechanicType === "instant_targeted" &&
    def.blastRadiusWu !== undefined
  ) {
    requireFiniteNumber(
      def.burstBlastDamageScale,
      `${path}.burstBlastDamageScale`,
    );
  }
  if (
    def.requiresBurningTarget !== undefined &&
    typeof def.requiresBurningTarget !== "boolean"
  ) {
    throw new ConfigLoadError(
      `${path}.requiresBurningTarget must be a boolean`,
    );
  }
  validateCastWhileMovingFields(def, path);
}

/** A windup that lets the hero walk must give the walk speed percentage. */
function validateCastWhileMovingFields(
  def: SpellDefinition,
  path: string,
): void {
  if (
    def.castWhileMoving !== undefined &&
    typeof def.castWhileMoving !== "boolean"
  ) {
    throw new ConfigLoadError(`${path}.castWhileMoving must be a boolean`);
  }
  if (def.castWhileMoving !== true) return;
  const pct = requireFiniteNumber(
    def.castMoveSpeedPct,
    `${path}.castMoveSpeedPct`,
  );
  if (pct <= 0 || pct > 100) {
    throw new ConfigLoadError(`${path}.castMoveSpeedPct must be in (0, 100]`);
  }
}

/** Dash distance, glide time and landing search fields. */
function validateDashFields(def: SpellDefinition, path: string): void {
  const distance = requireFiniteNumber(
    def.dashDistanceWu,
    `${path}.dashDistanceWu`,
  );
  const duration = requireFiniteNumber(
    def.dashDurationMs,
    `${path}.dashDurationMs`,
  );
  requireFiniteNumber(
    def.dashResolveBinarySearchIterations,
    `${path}.dashResolveBinarySearchIterations`,
  );
  requireFiniteNumber(
    def.dashPartialMoveEpsilonWu,
    `${path}.dashPartialMoveEpsilonWu`,
  );
  if (distance <= 0) {
    throw new ConfigLoadError(`${path}.dashDistanceWu must be > 0`);
  }
  if (duration <= 0) {
    throw new ConfigLoadError(`${path}.dashDurationMs must be > 0`);
  }
}

function validateFrostArmorBuffFields(
  def: SpellDefinition,
  path: string,
): void {
  const durationMs = requireFiniteNumber(
    def.frostArmorDurationMs,
    `${path}.frostArmorDurationMs`,
  );
  const charges = requireFiniteNumber(
    def.frostArmorCharges,
    `${path}.frostArmorCharges`,
  );
  const absorbPct = requireFiniteNumber(
    def.frostArmorAbsorbMaxHpPct,
    `${path}.frostArmorAbsorbMaxHpPct`,
  );
  requireFiniteNumber(def.baseDamage, `${path}.baseDamage`);
  requireBlastRadiusWu(def, path);
  requireBlastKnockback(def, path);
  if (durationMs <= 0) {
    throw new ConfigLoadError(`${path}.frostArmorDurationMs must be > 0`);
  }
  if (charges <= 0 || !Number.isInteger(charges)) {
    throw new ConfigLoadError(
      `${path}.frostArmorCharges must be a positive integer`,
    );
  }
  if (absorbPct <= 0 || absorbPct > 100) {
    throw new ConfigLoadError(
      `${path}.frostArmorAbsorbMaxHpPct must be in (0, 100]`,
    );
  }
}

function validateSpellMechanicFields(def: SpellDefinition, path: string): void {
  validateSpellAmounts(def, path);
  if (def.targetMode === "ground" || def.mechanicType === "instant_targeted") {
    requireFiniteNumber(
      def.groundTargetMaxRangeWu,
      `${path}.groundTargetMaxRangeWu`,
    );
  }
  switch (def.mechanicType) {
    case "projectile":
    case "projectile_aoe":
    case "tracking_projectile":
      requireFiniteNumber(def.projectileSpeedWu, `${path}.projectileSpeedWu`);
      requireFiniteNumber(
        def.projectileMaxTravelWu,
        `${path}.projectileMaxTravelWu`,
      );
      return;
    case "swing":
    case "tracking_swing":
      requireFiniteNumber(def.swingRangeWu, `${path}.swingRangeWu`);
      requireFiniteNumber(def.swingArcDeg, `${path}.swingArcDeg`);
      requireFiniteNumber(def.swingFxSizePx, `${path}.swingFxSizePx`);
      return;
    case "cone":
    case "channeled_cone":
      requireFiniteNumber(def.coneRangeWu, `${path}.coneRangeWu`);
      requireFiniteNumber(def.coneArcDeg, `${path}.coneArcDeg`);
      return;
    case "blink":
      requireFiniteNumber(def.blinkDistanceWu, `${path}.blinkDistanceWu`);
      requireFiniteNumber(
        def.blinkResolveBinarySearchIterations,
        `${path}.blinkResolveBinarySearchIterations`,
      );
      requireFiniteNumber(
        def.blinkPartialMoveEpsilonWu,
        `${path}.blinkPartialMoveEpsilonWu`,
      );
      return;
    case "dash":
      validateDashFields(def, path);
      return;
    case "channeled_area":
      requireBlastRadiusWu(def, path);
      return;
    case "ice_wall":
      requireFiniteNumber(def.iceWallDistanceWu, `${path}.iceWallDistanceWu`);
      requireFiniteNumber(def.iceWallDurationMs, `${path}.iceWallDurationMs`);
      return;
    case "totem":
      requireFiniteNumber(def.projectileSpeedWu, `${path}.projectileSpeedWu`);
      requireFiniteNumber(
        def.projectileMaxTravelWu,
        `${path}.projectileMaxTravelWu`,
      );
      requireFiniteNumber(def.totemDurationMs, `${path}.totemDurationMs`);
      requireFiniteNumber(
        def.totemFireIntervalMs,
        `${path}.totemFireIntervalMs`,
      );
      requireFiniteNumber(def.totemRangeWu, `${path}.totemRangeWu`);
      return;
    case "shield":
      requireFiniteNumber(def.shieldDurationMs, `${path}.shieldDurationMs`);
      requireFiniteNumber(def.shieldArmour, `${path}.shieldArmour`);
      requireFiniteNumber(def.shieldCharges, `${path}.shieldCharges`);
      requireFiniteNumber(def.shieldStunMs, `${path}.shieldStunMs`);
      return;
    case "buff":
      if (def.id === "frost_armor") {
        validateFrostArmorBuffFields(def, path);
        return;
      }
      requireFiniteNumber(
        def.shadowformDurationMs,
        `${path}.shadowformDurationMs`,
      );
      if (def.id === "shadowform") {
        const moveSpeedMult = requireFiniteNumber(
          def.shadowformMoveSpeedMult,
          `${path}.shadowformMoveSpeedMult`,
        );
        const damageTakenMult = requireFiniteNumber(
          def.shadowformDamageTakenMult,
          `${path}.shadowformDamageTakenMult`,
        );
        const aggroRadiusMult = requireFiniteNumber(
          def.shadowformAggroRadiusMult,
          `${path}.shadowformAggroRadiusMult`,
        );
        if (moveSpeedMult <= 0) {
          throw new ConfigLoadError(
            `${path}.shadowformMoveSpeedMult must be > 0`,
          );
        }
        if (damageTakenMult < 0 || damageTakenMult > 1) {
          throw new ConfigLoadError(
            `${path}.shadowformDamageTakenMult must be in [0, 1]`,
          );
        }
        if (aggroRadiusMult < 0 || aggroRadiusMult > 1) {
          throw new ConfigLoadError(
            `${path}.shadowformAggroRadiusMult must be in [0, 1]`,
          );
        }
      }
      return;
    default:
      return;
  }
}

function validateSpellKnockbackFields(
  def: SpellDefinition,
  path: string,
): SpellDefinition {
  validateSpellMechanicFields(def, path);

  if (SPELLS_WITHOUT_KNOCKBACK.has(def.mechanicType)) {
    return def;
  }

  switch (def.mechanicType) {
    case "projectile":
      requireKnockback(def, path);
      return def;
    case "projectile_aoe":
      requireKnockback(def, path);
      requireBlastKnockback(def, path);
      requireBlastRadiusWu(def, path);
      return def;
    case "tracking_projectile":
      requireKnockback(def, path);
      if (def.id === "chain_lightning") {
        requireFiniteNumber(def.chainKnockbackWu, `${path}.chainKnockbackWu`);
        requireFiniteNumber(
          def.chainHopKnockbackWu,
          `${path}.chainHopKnockbackWu`,
        );
        requireFiniteNumber(
          def.chainLightningHops,
          `${path}.chainLightningHops`,
        );
        requireFiniteNumber(
          def.chainLightningHopRangeWu,
          `${path}.chainLightningHopRangeWu`,
        );
      }
      return def;
    case "swing":
    case "tracking_swing":
    case "cone":
    case "channeled_cone":
      requireKnockback(def, path);
      return def;
    case "blast":
      requireBlastKnockback(def, path);
      requireBlastRadiusWu(def, path);
      return def;
    case "totem":
      requireKnockback(def, path);
      return def;
    case "instant_targeted":
      requireKnockback(def, path);
      if (
        def.blastRadiusWu != null ||
        (def.burstDamage != null && def.burstDamage > 0)
      ) {
        requireBlastKnockback(def, path);
        if (def.blastRadiusWu != null) {
          requireBlastRadiusWu(def, path);
        }
      }
      return def;
    default:
      throw new ConfigLoadError(
        `Unknown or unsupported spell mechanicType "${def.mechanicType}" at ${path}.mechanicType`,
      );
  }
}

/** Runtime mults for the Shadowform buff spell (validated on the `shadowform` row). */
export function shadowformMechanicsFromCatalog(
  spells: readonly SpellDefinition[],
): ShadowformMechanics {
  const def = spells.find((s) => s.id === "shadowform");
  if (!def) {
    throw new ConfigLoadError("spells.json must include a shadowform spell");
  }
  const moveSpeedMult = def.shadowformMoveSpeedMult;
  const damageTakenMult = def.shadowformDamageTakenMult;
  const aggroRadiusMult = def.shadowformAggroRadiusMult;
  if (
    moveSpeedMult === undefined ||
    damageTakenMult === undefined ||
    aggroRadiusMult === undefined
  ) {
    throw new ConfigLoadError(
      "shadowform spell row missing shadowformMoveSpeedMult, shadowformDamageTakenMult, or shadowformAggroRadiusMult",
    );
  }
  return { moveSpeedMult, damageTakenMult, aggroRadiusMult };
}

export function normalizeSpellCatalog(
  raw: SpellsFileInput | null | undefined,
): SpellDefinition[] {
  if (!raw || !Array.isArray(raw.spells) || raw.spells.length === 0) {
    throw new ConfigLoadError(
      "spells.json must include a non-empty spells array",
    );
  }
  return raw.spells.map((row, index) => {
    const path = spellPath(row.id ?? "?", index);
    if (!row.id || typeof row.id !== "string") {
      throw new ConfigLoadError(`Missing string at ${path}.id`);
    }
    if (!row.mechanicType || typeof row.mechanicType !== "string") {
      throw new ConfigLoadError(`Missing string at ${path}.mechanicType`);
    }
    validateSpellDamageType(row, path);
    validatePoolSchool(row, path);
    return validateSpellKnockbackFields(row, path);
  });
}
