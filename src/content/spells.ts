import { SPELL_BAR } from "../config/spellBar";
import type { DamageType } from "../combat/rules/DamageSystem";
import type { SpellPoolSchool } from "./spellPoolSchools";
import type { SpellTargetMode } from "./spellTargeting";
import bundledSpells from "../../public/data/spells.json";

export type SpellId = string;

export type SpellOnHitEffects = {
  slowPct?: number;
  slowMs?: number;
  dotDps?: number;
  dotMs?: number;
  rootMs?: number;
  stunMs?: number;
};

export type SpellMechanicType =
  | "projectile"
  | "projectile_aoe"
  | "tracking_projectile"
  | "swing"
  | "tracking_swing"
  | "cone"
  | "channeled_cone"
  | "blast"
  | "channeled"
  | "channeled_area"
  | "ice_wall"
  | "totem"
  | "buff"
  | "blink"
  | "dash"
  | "instant_targeted"
  | "heal"
  | "shield";

export type SpellDefinition = {
  id: SpellId;
  name: string;
  shortLabel: string;
  mechanicType: SpellMechanicType;
  castableInDefense: boolean;
  implementationPhase: number;
  cooldownMs: number;
  /** Windup before channel or instant resolution (MobileRPG startupDuration). */
  castMs?: number;
  /** Windup that a stick/aim change cannot cancel (Swing's 0.15 s cast). */
  castUninterruptible?: boolean;
  /**
   * Windup that keeps the hero moving: the stick does not cancel it, and a
   * moving body walks (walk clip and `castMoveSpeedPct` speed) during it.
   */
  castWhileMoving?: boolean;
  /** Move speed percent of the hero's normal speed while a moving cast walks. */
  castMoveSpeedPct?: number;
  channelMs: number;
  channelTickMs?: number;
  targetMode?: SpellTargetMode;
  requireEnemyTarget?: boolean;
  centerOnCaster?: boolean;
  /** Cast/aim range (WU) on ground-target and instant_targeted rows — authored per spell. */
  groundTargetMaxRangeWu?: number;
  /** Max projectile travel (WU) on projectile rows — authored per spell. */
  projectileMaxTravelWu?: number;
  burstDamage?: number;
  lingerMs?: number;
  lingerTickMs?: number;
  coneRangeWu?: number;
  coneArcDeg?: number;
  swingRangeWu?: number;
  swingArcDeg?: number;
  /** Display size (px, both axes) of the swing slash sprite. */
  swingFxSizePx?: number;
  chainLightningHops?: number;
  chainLightningHopRangeWu?: number;
  blinkDistanceWu?: number;
  /** Binary-search steps when sliding a partial blink away from blockers. */
  blinkResolveBinarySearchIterations?: number;
  /** Minimum travel (WU) to treat partial blink as having moved. */
  blinkPartialMoveEpsilonWu?: number;
  /** Distance (WU) the blink landing point is kept from the field edges. */
  blinkEdgeInsetWu?: number;
  /** Attempted dash travel distance in WU. */
  dashDistanceWu?: number;
  /** Time in ms the hero glides to the dash landing point. */
  dashDurationMs?: number;
  /** Binary-search steps when sliding a partial dash away from blockers. */
  dashResolveBinarySearchIterations?: number;
  /** Minimum WU travel to treat a partial dash as having moved. */
  dashPartialMoveEpsilonWu?: number;
  /** WU the dash landing point is kept inside the field edges. */
  dashEdgeInsetWu?: number;
  iceWallDistanceWu?: number;
  iceWallDurationMs?: number;
  /** Summoned totem lifetime in ms; it despawns once this has passed. */
  totemDurationMs?: number;
  /** Delay in ms between a summoned totem's bolts. */
  totemFireIntervalMs?: number;
  /** WU radius a summoned totem looks for targets in. */
  totemRangeWu?: number;
  /** Spacing (WU) between the three ice wall blocks. */
  iceWallBlockGapWu?: number;
  /** Display and collider size (WU) of each ice wall block. */
  iceWallBlockSizeWu?: number;
  shadowformDurationMs?: number;
  shadowformMoveSpeedMult?: number;
  shadowformDamageTakenMult?: number;
  shadowformAggroRadiusMult?: number;
  /** Channeled cone: share of its per-tick damage healed to the caster. */
  drainHealPct?: number;
  /** Target debuff duration; every hit on the cursed enemy hits harder. */
  curseMs?: number;
  /** Extra damage the cursed enemy takes, in percent. */
  curseDamageTakenPct?: number;
  /** Shield buff lifetime in ms. */
  shieldDurationMs?: number;
  /** Flat armour the shield buff adds while it holds. */
  shieldArmour?: number;
  /** Melee hits the shield answers before it stops retaliating. */
  shieldCharges?: number;
  /** Stun on the attacker, in ms, spent with each shield charge. */
  shieldStunMs?: number;
  /** Lightning damage dealt back to the attacker with each spent charge. */
  shieldShockDamage?: number;
  /** Flash Freeze Guard shell duration (frost_armor buff row). */
  frostArmorDurationMs?: number;
  /** Charges absorbed by melee hits before Shatter (frost_armor). */
  frostArmorCharges?: number;
  /** Per-charge absorb as percent of max HP at cast time (frost_armor). */
  frostArmorAbsorbMaxHpPct?: number;
  onHit?: SpellOnHitEffects;
  baseDamage?: number;
  projectileSpeedWu?: number;
  blastRadiusWu?: number;
  /** Direct-hit knockback (projectile, cone, swing, instant targeted primary). */
  knockbackWu?: number;
  /** Blast-radius knockback (blast mechanic, AoE detonation, secondary bursts). Zero disables. */
  blastKnockbackWu?: number;
  /** Chain lightning first-target knockback. */
  chainKnockbackWu?: number;
  /** Chain lightning hop knockback. */
  chainHopKnockbackWu?: number;
  healAmount?: number;
  /** Splash damage = primary damage × this, for instant_targeted rows with blastRadiusWu. */
  burstBlastDamageScale?: number;
  /**
   * Instant targeted rows only: the burst and its splash run only when the
   * primary target was already burning before the hit lands. The hit's own
   * burn never opens them.
   */
  requiresBurningTarget?: boolean;
  iconFile: string;
  projectileTextureKey?: string;
  projectileFile?: string;
  blastTextureKey?: string;
  blastFile?: string;
  damageType?: DamageType;
  /**
   * Town-pool filter family when it should not follow `damageType`.
   * Shadowform stays `impact` for combat metadata and files under Shadow.
   */
  poolSchool?: SpellPoolSchool;
};

type SpellsJson = { spells: SpellDefinition[] };

let activeCatalog: SpellDefinition[] = (bundledSpells as SpellsJson).spells;

export function setSpellCatalog(rows: readonly SpellDefinition[]): void {
  activeCatalog = [...rows];
}

export function getSpellCatalog(): readonly SpellDefinition[] {
  return activeCatalog;
}

export function createDefaultSpellBarSlots(): SpellId[] {
  const castable = getSpellCatalog().filter((s) => s.castableInDefense);
  // Spammable (zero-cooldown) spells go after cooldown spells so auto-cast
  // tries cooldowns first; shadow bolt stays last so it casts while moving.
  const isSpammable = (s: SpellDefinition) => {
    const dmg =
      (s.baseDamage ?? 0) +
      (s.burstDamage ?? 0) +
      ((s.onHit?.dotDps ?? 0) * (s.onHit?.dotMs ?? 0)) / 1000;
    if (dmg <= 0) return false;
    return (
      s.cooldownMs <= 150 || (s.channelMs > 0 && s.cooldownMs <= s.channelMs)
    );
  };
  const starters = castable.slice(0, SPELL_BAR.slotCount);
  const cooldowns = starters
    .filter((s) => !isSpammable(s))
    .sort((a, b) => b.cooldownMs - a.cooldownMs)
    .map((s) => s.id);
  const spammable = starters
    .filter(isSpammable)
    .map((s) => s.id)
    .sort((a, b) => (a === "shadow_bolt" ? 1 : b === "shadow_bolt" ? -1 : 0));
  const slots: SpellId[] = [...cooldowns, ...spammable].slice(
    0,
    SPELL_BAR.slotCount,
  );
  while (slots.length < SPELL_BAR.slotCount) slots.push("");
  return slots;
}

type NumericSpellField = {
  [K in keyof SpellDefinition]-?: NonNullable<SpellDefinition[K]> extends number
    ? K
    : never;
}[keyof SpellDefinition];

/**
 * A numeric spell field that boot validation (`normalizeSpellCatalog`) requires
 * for this row's mechanic. Throws, naming `spells.json`, instead of falling back
 * to a hidden code default.
 */
export function requireSpellNumber(
  def: SpellDefinition,
  field: NumericSpellField,
): number {
  const v = def[field];
  if (typeof v !== "number") {
    throw new Error(`spells.json: spell ${def.id} is missing ${field}`);
  }
  return v;
}

/**
 * A spell's authored damage type. Boot validation requires `damageType` on
 * every damaging row; throwing here instead of defaulting keeps a row that
 * skipped validation from quietly dealing fire.
 */
export function requireSpellDamageType(def: SpellDefinition): DamageType {
  const type = def.damageType;
  if (type === undefined) {
    throw new Error(`spells.json: spell ${def.id} is missing damageType`);
  }
  return type;
}

export function spellById(id: SpellId): SpellDefinition | undefined {
  if (!id) return undefined;
  return getSpellCatalog().find((s) => s.id === id);
}
