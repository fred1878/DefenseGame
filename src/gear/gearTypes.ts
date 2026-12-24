import type { DamageType } from "../combat/rules/DamageSystem";
import type { DamageClass } from "../combat/rules/damageTypes";
import type { SpellPoolSchool } from "../content/spellPoolSchools";

/**
 * Player equipment slots (12). Rings and trinkets have two slots each; the
 * Relic slot takes a trinket only when the `relic_slot` permanent unlocks it.
 */
export const EQUIP_SLOTS = [
  "meleeWeapon",
  "rangedWeapon",
  "helm",
  "chest",
  "hands",
  "legs",
  "boots",
  "ring1",
  "ring2",
  "trinket1",
  "trinket2",
  "relic",
] as const;
export type EquipSlot = (typeof EQUIP_SLOTS)[number];

/** Item base type; `ring` / `trinket` fit either of their two slots. */
export const ITEM_TYPES = [
  "meleeWeapon",
  "rangedWeapon",
  "helm",
  "chest",
  "hands",
  "legs",
  "boots",
  "ring",
  "trinket",
] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

/**
 * Weapon / armour subtypes: the rules identity of a base, separate from the
 * `style` that drives its animation. A dagger can animate as a sword and still
 * be a dagger for affix gating and talent requirements.
 */
export const SUBTYPE_IDS = [
  "sword",
  "axe",
  "spear",
  "hammer",
  "dagger",
  "greatsword",
  "bow",
  "crossbow",
  "javelin",
  "sling",
  "cloth",
  "leather",
  "mail",
  "plate",
] as const;
export type SubtypeId = (typeof SUBTYPE_IDS)[number];

/** Which equip group a subtype belongs to (`items.json` `subtypes`). */
export const SUBTYPE_SLOTS = ["meleeWeapon", "rangedWeapon", "armour"] as const;
export type SubtypeSlot = (typeof SUBTYPE_SLOTS)[number];

export type SubtypeDef = {
  id: SubtypeId;
  label: string;
  slot: SubtypeSlot;
  /** Broad family (`blade`, `polearm`, `bow`, `light`, `heavy`, …). */
  family: string;
  /** Playstyle tags later phases join on (`fast`, `reach`, `heavy`, …). */
  tags: string[];
  /** Damage a weapon of this subtype deals; omitted reads as `impact`. */
  damageType?: DamageType;
  /**
   * Rolled base implicit: every random item of this subtype carries one value
   * in `min`..`max` of `stat`, shown above the affixes and never removable.
   * Authored uniques and blacksmith base stock carry none.
   */
  implicit?: { stat: FlatStatId; min: number; max: number };
};

/**
 * Roll pools an affix belongs to. A pool carries its own pick-weight multiplier
 * and per-item cap per rarity (`items.json` `generation.pools`), so utility
 * effects stay rarer than plain stats without touching every row's weight.
 */
export const AFFIX_POOLS = ["stat", "mechanic"] as const;
export type AffixPool = (typeof AFFIX_POOLS)[number];

/** What fires an affix's effect: a weapon hit or an enemy kill. */
export const AFFIX_TRIGGERS = ["hit", "kill"] as const;
export type AffixTrigger = (typeof AFFIX_TRIGGERS)[number];

/**
 * A state an effect reads before it applies. Evaluated at the damage choke
 * point with live player HP, the target's HP and the wall distance the scene
 * already tracks for wallbond, so a conditional row is a real combat rule
 * rather than a tooltip (see `affixConditions.ts`).
 */
export type AffixCondition =
  | { kind: "belowHpPct"; pct: number }
  | { kind: "aboveHpPct"; pct: number }
  | { kind: "targetBelowHpPct"; pct: number }
  | { kind: "nearWall" }
  | { kind: "awayFromWall" };

export const AFFIX_CONDITION_KINDS = [
  "belowHpPct",
  "aboveHpPct",
  "targetBelowHpPct",
  "nearWall",
  "awayFromWall",
] as const;

export const RARITY_IDS = [
  "common",
  "magic",
  "rare",
  "epic",
  "legendary",
] as const;
export type RarityId = (typeof RARITY_IDS)[number];

/** Plain numeric stats summed across equipped items. */
export const FLAT_STAT_IDS = [
  "meleeDamage",
  "rangedDamage",
  "damagePct",
  "attackSpeedPct",
  "maxHp",
  /** Max HP percent, applied after flat max HP. */
  "maxHpPct",
  "armour",
  "moveSpeedPct",
  "spellPowerPct",
  "lifestealPct",
  /** Weapon style: wider melee swing arc (percent of the weapon's arc). */
  "meleeArcPct",
  /** Weapon style: longer ranged weapon range (percent). */
  "rangedRangePct",
  /** Weapon style: longer melee reach (percent of the weapon's range). */
  "meleeRangePct",
  /** Flat damage removed from every hit taken, after armour (points). */
  "flatDamageReduction",
  /** Shorter cooldown on every spell (percent; stacks with spellCooldownPct). */
  "cooldownPct",
  /** Crit chance percent, added to the player base (direct hits only). */
  "critChancePct",
  /** Extra crit damage percent, added to the player base (50 \u2192 \u00d71.5). */
  "critDamagePct",
  /** Bomb damage percent (the flask's blast, not spells in general). */
  "bombDamagePct",
  /** Bomb throw range percent. */
  "bombRangePct",
  /** Bomb blast radius percent. */
  "bombRadiusPct",
  /** Bomb knockback percent. */
  "bombKnockbackPct",
  /** Blast-spell damage percent; bombs are blast spells too. */
  "blastDamagePct",
  /** Damage over time and ticking area damage percent. */
  "dotDamagePct",
  /** Shorter weapon windup, melee and ranged (percent). */
  "windupPct",
  /** Shorter weapon recovery, melee and ranged (percent). */
  "recoveryPct",
  /** Stronger weapon knockback, melee and ranged (percent). */
  "knockbackPct",
  /** Faster ranged projectiles (percent). */
  "projectileSpeedPct",
  /** Armour percent, applied to the summed armour (not capped). */
  "armourPct",
  /** Spell vamp percent: heal a share of the spell damage you deal. */
  "spellVampPct",
  /** Flat armour added to every risen ally. */
  "allyArmour",
  /** Extra armour for risen allies, as a percent of their own armour. */
  "allyArmourPct",
  /** Max HP percent for risen allies, applied after flat max HP. */
  "allyMaxHpPct",
  /** Flat damage removed from every hit a risen ally takes, after armour. */
  "allyFlatReduction",
  /** Extra lifesteal for risen allies (percent of their damage). */
  "allyLifeStealPct",
  /** Damage percent for risen allies. */
  "allyDamagePct",
  /** Attack speed percent for risen allies. */
  "allyAttackSpeedPct",
  /** Extra frost damage (percent of an ally's melee hit) for risen allies. */
  "allyFrostRiderPct",
] as const;
export type FlatStatId = (typeof FLAT_STAT_IDS)[number];

export type StatModifier =
  | { stat: FlatStatId; value: number }
  | { stat: "elementDamagePct"; element: DamageType; value: number }
  | { stat: "classDamagePct"; class: DamageClass; value: number }
  | {
      stat: "spellDamagePct" | "spellCooldownPct";
      spell: string;
      value: number;
    }
  | {
      stat: "spellCooldownPct";
      school: SpellPoolSchool;
      value: number;
    };

/** Optional scope beyond the default weapon hit (Kairos slow/stun talents). */
export type OnHitProcHitScope = "weaponAndSpellDirect";

/** On-hit effect from weapon hits (melee swing or ranged shot). */
export type OnHitProc = {
  /**
   * Weapon hits by default. Kairos slow/stun talents set `weaponAndSpellDirect`
   * so the proc also rolls on a spell's direct damage hit, not on DoT or
   * channel ticks.
   */
  hitScope?: OnHitProcHitScope;
} & (
  | {
      kind: "dot";
      damageType: DamageType;
      chancePct: number;
      dps: number;
      ms: number;
      /**
       * DoT channel id, filled when the loadout resolves the proc (item uid +
       * affix id). Two items' burns therefore stack instead of replacing each
       * other. Absent folds the proc into the shared `proc` channel.
       */
      source?: string;
    }
  | {
      kind: "slow";
      chancePct: number;
      slowPct: number;
      ms: number;
    }
  | {
      kind: "stun";
      chancePct: number;
      ms: number;
      /** Talent node id when the proc comes from a node (e.g. Long Second). */
      source?: string;
    }
);

/**
 * Tag a gear or talent DoT with its own channel id, so two sources' burns tick
 * side by side instead of refreshing one shared instance. Other proc kinds
 * carry no channel.
 */
export function withDotSource(proc: OnHitProc, source: string): OnHitProc {
  if (proc.kind !== "dot") return proc;
  return { ...proc, source };
}

export type MeleeWeaponProfile = {
  style: string;
  /** Damage type from the base's subtype (weapons author slashing, piercing, …). */
  damageType?: DamageType;
  damage: number;
  windupMs: number;
  activeMs: number;
  recoveryMs: number;
  rangeWu: number;
  arcDeg: number;
  knockbackWu: number;
};

export type RangedWeaponProfile = {
  style: string;
  /** Damage type from the base's subtype (bows pierce, slings bludgeon, …). */
  damageType?: DamageType;
  damage: number;
  windupMs: number;
  activeMs: number;
  recoveryMs: number;
  rangeWu: number;
  projectileSpeedWu: number;
  knockbackWu: number;
  /** `COMBAT_FX_TEXTURE` key for the shot sprite. */
  projectile: string;
  /** Optional sprite tint (0xRRGGBB). */
  projectileTint?: number;
};

export type ItemBase = {
  id: string;
  name: string;
  type: ItemType;
  /** Weapon / armour subtype; absent on rings and trinkets. */
  subtype?: SubtypeId;
  minItemLevel: number;
  price: number;
  modifiers: StatModifier[];
  melee?: MeleeWeaponProfile;
  ranged?: RangedWeaponProfile;
};

export type AffixTier = { minItemLevel: number; min: number; max: number };

/**
 * A named run of an affix's tiers: `from` is the 1-based index of the first
 * tier it names, and it keeps that name until the next band starts. One affix
 * therefore reads as several names (`Sturdy` → `Solid` → `Impenetrable`) as
 * the tiers climb, without the item losing which affix it rolled.
 */
export type AffixTierBand = { from: number; name: string };

/**
 * A band a param may roll in: resolved once at roll time and saved on the
 * affix roll, so the item keeps the number it rolled even after a rebalance.
 */
export type BandValue = { min: number; max: number };

/** An authored effect param: a fixed number, or a band that rolls per item. */
export type AffixParam = number | BandValue;

/**
 * Band params whose value can only be a whole number: a stack cap, a count of
 * nearby enemies or a millisecond window. Every other band is a percentage,
 * distance or stat value, so it rolls to 2 decimal places and its authored band
 * may carry fractional ends. Keys are the field names a roll is saved under
 * (`RolledAffix.params`), so boot validation and the roll share one list.
 */
const WHOLE_BAND_PARAM_KEYS: ReadonlySet<string> = new Set([
  "ms",
  "maxStacks",
  "durationMs",
  "rider.args.ms",
  "rider.args.n",
  "ramp.maxStacks",
  "ramp.decayMs",
]);

/** True when a band param is a count or a millisecond window (whole numbers). */
export function isWholeBandParam(key: string): boolean {
  return WHOLE_BAND_PARAM_KEYS.has(key);
}

/**
 * Mechanics an affix can roll. Only the magnitude is rolled (the affix's tier
 * value): everything else is authored here, so the info card and the combat
 * hooks read one row either way. A fixed field may be a {@link BandValue}
 * instead of a number, in which case each item rolls its own value.
 * `killHeal` / `killRefund` fill `healPct` / `ms` and must be authored with
 * `trigger: "kill"`.
 */
export type AffixMechanic =
  | { kind: "thorns" }
  | { kind: "execute"; belowPct: AffixParam }
  | { kind: "wallbond"; rangeWu: AffixParam }
  | {
      kind: "flurry";
      weapon: WeaponKind;
      maxStacks: AffixParam;
      durationMs: AffixParam;
    }
  | { kind: "momentum"; maxStacks: AffixParam; durationMs: AffixParam }
  | { kind: "killHeal" }
  | { kind: "killRefund" }
  | { kind: "conditionDamage"; condition: AffixCondition };

/**
 * Damage an affix moves into an element. `convert` **moves** a slice out of
 * physical damage; `gain` **copies** it — the hit keeps every point of
 * physical damage and a second elemental hit lands on the same target. The
 * rolled tier value is the share in percent, so a conversion row reads
 * `{ split: "convert", … }` with no extra param to resolve.
 */
export type AffixSplitEffect =
  | { split: "convert"; from: "physical"; to: DamageType }
  | {
      split: "gain";
      from: "physical";
      to: DamageType;
      /** `weapon`: weapon-caused hits only; `any`: every physical hit. */
      scope: "weapon" | "any";
      /** Generation 3: share of the gain that splashes to a nearby enemy. */
      splashPct?: number;
      /** Radius of the splash, in world units. Required with `splashPct`. */
      radiusWu?: number;
    };

/** A resolved split row on an item: the rolled share and its scope. */
export type AffixDamageSplit = {
  kind: "convert" | "gain";
  to: DamageType;
  /** Rolled share of the hit's physical damage, percent (0–100). */
  pct: number;
  /** Gain only: which hits copy. Conversion always takes every physical hit. */
  scope?: "weapon" | "any";
  splashPct?: number;
  radiusWu?: number;
};

/**
 * The closed condition vocabulary a rider may read. A condition's numeric
 * arguments are band-valued and roll per item, so two copies of one affix can
 * pay out under different thresholds.
 */
export type RiderCondition =
  | "whileBelowHpPct"
  | "whileAboveHpPct"
  | "vsBelowHpPct"
  | "vsAboveHpPct"
  | "whileStationaryMs"
  | "whileMoving"
  | "afterMissMs"
  | "afterHitTakenMs"
  | "afterDodgeMs"
  | "afterKillMs"
  | "noDamageTakenMs"
  | "outOfCombatMs"
  | "atRangeMin"
  | "nearbyEnemiesMin"
  | "vsArmourAbove"
  | "vsShielded"
  | "atFullResource";

export const RIDER_CONDITIONS = [
  "whileBelowHpPct",
  "whileAboveHpPct",
  "vsBelowHpPct",
  "vsAboveHpPct",
  "whileStationaryMs",
  "whileMoving",
  "afterMissMs",
  "afterHitTakenMs",
  "afterDodgeMs",
  "afterKillMs",
  "noDamageTakenMs",
  "outOfCombatMs",
  "atRangeMin",
  "nearbyEnemiesMin",
  "vsArmourAbove",
  "vsShielded",
  "atFullResource",
] as const satisfies readonly RiderCondition[];

/** The argument keys a condition may carry, in a fixed order for RNG draws. */
export const RIDER_ARG_KEYS = ["pct", "ms", "wu", "n", "value"] as const;
export type RiderArgKey = (typeof RIDER_ARG_KEYS)[number];
export type RiderArgs = Partial<Record<RiderArgKey, AffixParam>>;

/**
 * An optional conditional block on a stat effect: the base stat is always on
 * and the rider pays a second band while its condition holds. Generation 1 has
 * no rider; one rider per effect, never two.
 */
export type AffixRider = {
  condition: RiderCondition;
  args?: RiderArgs;
  value: AffixParam;
};

/** A resolved rider: the rolled condition arguments and the bonus it adds. */
export type AffixRiderState = {
  condition: RiderCondition;
  args: Partial<Record<RiderArgKey, number>>;
  modifier: StatModifier;
};

/** What feeds a ramp's stacks. Closed set, one source per ramp. */
export const RAMP_SOURCES = [
  "consecutiveHit",
  "skillUsed",
  "hitTaken",
] as const;
export type RampSource = (typeof RAMP_SOURCES)[number];

/**
 * A ramp turns a flat stat into an in-fight build-up: the base stat is always
 * on, and every qualifying event adds `perStack` up to `maxStacks`. One ramp
 * per effect, never two. Generation 1 rows carry none.
 */
export type AffixRamp = {
  source: RampSource;
  perStack: AffixParam;
  maxStacks: AffixParam;
  decayMs: AffixParam;
};

/** A resolved ramp, with its rolled bands and the stat it adds per stack. */
export type AffixRampState = {
  /** Item uid + affix id; the stack identity, so two items never pool. */
  key: string;
  source: RampSource;
  perStack: number;
  maxStacks: number;
  decayMs: number;
  modifier: StatModifier;
};

/** Template for what an affix adds; the rolled value fills `value` (or the proc's power). */
export type AffixEffect =
  | { stat: FlatStatId; rider?: AffixRider; ramp?: AffixRamp }
  | {
      stat: "elementDamagePct";
      element: DamageType;
      rider?: AffixRider;
      ramp?: AffixRamp;
    }
  | {
      stat: "classDamagePct";
      class: DamageClass;
      rider?: AffixRider;
      ramp?: AffixRamp;
    }
  | {
      stat: "spellDamagePct";
      spells: string[];
      rider?: AffixRider;
      ramp?: AffixRamp;
    }
  | {
      stat: "spellCooldownPct";
      schools: SpellPoolSchool[];
      rider?: AffixRider;
      ramp?: AffixRamp;
    }
  | {
      proc: "dot";
      damageType: DamageType;
      chancePct: AffixParam;
      ms: AffixParam;
    }
  | { proc: "slow"; chancePct: AffixParam; ms: AffixParam }
  | { proc: "stun"; chancePct: AffixParam }
  | { mechanic: AffixMechanic }
  | AffixSplitEffect;

export type AffixDef = {
  id: string;
  label: string;
  position: "prefix" | "suffix";
  types: ItemType[];
  /** Extra subtype gate: when set, the affix only rolls on these subtypes. */
  requires?: { subtypes?: SubtypeId[] };
  weight: number;
  /**
   * Relative price value of the affix's effect (1 = baseline). The item price
   * compares the mean of its rolled affixes against the eligible pool average
   * (see `itemPrice` in `itemStats.ts`). Defaults to 1 when omitted.
   */
  priceWeight?: number;
  /** Roll pool; defaults to `stat` when omitted. */
  pool: AffixPool;
  /** What fires the effect; defaults to `hit` when omitted. */
  trigger: AffixTrigger;
  /** Pseudo-set the affix belongs to; the family row holds its bonuses. */
  family?: string;
  tiers: AffixTier[];
  /**
   * Item level at which the affix stops rolling (exclusive). A generation
   * filter only: an item that already carries the affix keeps its saved tier.
   * Omitted means the affix never retires.
   */
  maxItemLevel?: number;
  /** Display names for runs of tiers; item names use the rolled tier's band. */
  tierBands?: AffixTierBand[];
  effect: AffixEffect;
};

/**
 * A bonus a family (pseudo-set) or an authored set unlocks once that many
 * pieces are equipped. Modifiers land before the stat caps; mechanics merge
 * like any other gear mechanic, sourced by the family / set id.
 */
export type SetBonus = {
  pieces: number;
  label?: string;
  modifiers?: StatModifier[];
  mechanics?: GearMechanic[];
};

/** Pseudo-set: affixes that share a `family`, counted across equipped items. */
export type FamilyDef = {
  id: string;
  label: string;
  /** Threshold bonuses, sorted by `pieces`. */
  bonuses: SetBonus[];
};

/** Authored set: uniques that carry the same `setId`. */
export type SetDef = {
  id: string;
  name: string;
  /** Unique ids in the set; each of them carries `setId` back. */
  members: string[];
  bonuses: SetBonus[];
};

/**
 * Membership rule for a subtype set: an equipped item counts when its base's
 * subtype satisfies any named field (the fields are alternatives, not a
 * conjunction). At least one field is required.
 */
export type SubtypeSetMatch = {
  /** Subtype ids that count. */
  subtypes?: SubtypeId[];
  /** Subtype family (`blade`, `polearm`, `thrown`, `light`, `medium`, `heavy`). */
  family?: string;
  /** Subtype playstyle tags (`reach`, `heavy`, `fast`, …). */
  tags?: string[];
};

/**
 * Subtype set: counts equipped **items** by their base's subtype instead of an
 * affix `family` or a unique `setId`, so it can be completed from random drops.
 */
export type SubtypeSetDef = {
  id: string;
  label: string;
  match: SubtypeSetMatch;
  bonuses: SetBonus[];
};

/**
 * A trait is a rolled *rule* modifier, not a number: effects that change how
 * the item behaves. Generation-only effects (`affixCountBonus`, `banStats`, …)
 * apply when the item is rolled; the rest apply while it is equipped.
 */
export type TraitEffects = {
  modifiers?: StatModifier[];
  mechanics?: GearMechanic[];
  /** Extra affixes this trait asks for, still capped per position. */
  affixCountBonus?: number;
  /** Percent multiplier on every rolled affix value (100 = unchanged). */
  affixValueMulPct?: number;
  /** Stats this trait forbids on the item it rolls on. */
  banStats?: FlatStatId[];
  /** Only rolls on bases whose subtype carries one of these tags. */
  requiresSubtypeTags?: string[];
  /** What happens to the item when the player dies (`destroy`). */
  onDeath?: "destroy";
  /** While equipped, the player cannot unequip this item or swap it out. */
  cannotUnequip?: true;
};

export type ItemTraitDef = {
  id: string;
  label: string;
  weight: number;
  minRarity: RarityId;
  /** Traits in the same group cannot share one item; absent = stackable. */
  exclusiveGroup?: string;
  /** Explicit, so the data says whether a second copy may be added. */
  stackable: boolean;
  /**
   * Can the Traitwright teach and imprint it? Requires a runtime effect
   * (`modifiers` or `mechanics`): a roll-time-only trait cannot be imprinted.
   */
  learnable: boolean;
  /** Imprint price weight: `pricePoints × (4 + item level)`, rounded to 5. */
  pricePoints: number;
  effects: TraitEffects;
};

export type RarityDef = {
  id: RarityId;
  label: string;
  color: string;
  minAffixes: number;
  maxAffixes: number;
  priceMul: number;
  minItemLevel: number;
  weight: number;
};

/** Percent chance that a rolled item of each rarity is an authored unique. */
export type UniqueChanceByRarity = Record<Exclude<RarityId, "common">, number>;

/** Where an item roll came from: night drops, trader stock or blacksmith stock. */
export type ItemRollSource = "loot" | "trader" | "blacksmith";

/**
 * Gear mechanics that are not plain stats: they need a combat hook in
 * `gearMechanics.ts` / `gearRuntime.ts`. Uniques only.
 */
export type GearMechanic =
  /** Flat damage per hit taken, dealt back to the attacker. */
  | { kind: "thorns"; flat: number }
  /**
   * This many hits are ignored. Each spent charge starts regenerating at once
   * and returns after `cooldownMs`; charges queue, so while one is still
   * missing the next recharge begins the instant the previous lands. `charges`
   * defaults to 1; merging sums the charges of every equipped aegis item.
   */
  | { kind: "aegis"; cooldownMs: number; charges?: number }
  /** Chance for a cast spell to resolve a second time at reduced power. */
  | { kind: "spellEcho"; chancePct: number; powerPct: number }
  /** Extra damage against enemies at or below `belowPct` health. */
  | { kind: "execute"; belowPct: number; bonusPct: number }
  /**
   * Attack speed per enemy kill, stacking up and decaying. Every source (an
   * equipped item, a talent) keeps its own stacks and timer, so `source` is the
   * identity that separates them; rows without one fold together.
   */
  | {
      kind: "momentum";
      perStackPct: number;
      maxStacks: number;
      durationMs: number;
      source?: string;
    }
  /** Extra damage while within `rangeWu` of the wall. */
  | { kind: "wallbond"; rangeWu: number; damagePct: number }
  /**
   * Attack speed per weapon hit of `weapon`, stacking up and decaying. Melee
   * and ranged flurry are separate buffs (a swing never feeds a shot's stacks),
   * and so is every source: each item's flurry keeps its own stacks and timer.
   */
  | {
      kind: "flurry";
      weapon: WeaponKind;
      perStackPct: number;
      maxStacks: number;
      durationMs: number;
      source?: string;
    }
  /** Heal this percent of max HP when an enemy dies (kill trigger). */
  | { kind: "killHeal"; healPct: number }
  /** Shave this many ms off every active cooldown when an enemy dies. */
  | { kind: "killRefund"; ms: number }
  /**
   * Extra damage while `condition` holds. Rows with the same condition add
   * their `damagePct`; different conditions stay separate rows so each is
   * tested on its own (no "any two of them" pooling).
   */
  | { kind: "conditionDamage"; condition: AffixCondition; damagePct: number }
  /**
   * Elemental reaction: a `damageType` hit on a target holding the opposite
   * state (fire into chilled / frozen, frost into burning) deals `bonusPct`
   * extra damage and stuns for `stunMs`, at most once per `cooldownMs` on the
   * same enemy. The reaction is a composition of two existing elements, so
   * the built-in spells and on-hit procs already set both states up. With
   * `buffMs`, the reaction does not boost the hit that triggered it: it opens
   * a window of `bonusPct` extra damage on every hit the player lands for
   * `buffMs` (a fire reaction usually fires on a tiny DoT tick, so a buff is
   * what makes its number felt).
   */
  | {
      kind: "thermalShock";
      damageType: ThermalShockElement;
      bonusPct: number;
      stunMs: number;
      cooldownMs: number;
      buffMs?: number;
    }
  /**
   * Every `everyHits` weapon hits, arc `damage` of `damageType` to up to
   * `jumps` enemies within `rangeWu` of the player. The first multi-target
   * trigger gear owns; swings and shots both count toward the meter.
   */
  | {
      kind: "stormchain";
      everyHits: number;
      damage: number;
      jumps: number;
      rangeWu: number;
      damageType: DamageType;
    }
  /**
   * Hit-taken trigger: taking a hit banks one charge (up to `charges`) for
   * `durationMs`; the next weapon hit spends a charge for `bonusPct` extra
   * damage. Turns defence into a counter-attack window.
   */
  | { kind: "riposte"; charges: number; bonusPct: number; durationMs: number }
  /**
   * Kill detonation: an enemy the player kills explodes for `damagePctMaxHp`
   * of its own max HP, hitting enemies within `radiusWu`, at most once per
   * `cooldownMs`. Kill-triggered area damage, not a stat.
   */
  | {
      kind: "soulflare";
      damagePctMaxHp: number;
      radiusWu: number;
      damageType: DamageType;
      cooldownMs: number;
    }
  /**
   * Timed aura: every `intervalMs` while equipped, damage every enemy within
   * `radiusWu` of the player for `damage`. Passive area pressure that runs
   * without a swing, a shot or a cast.
   */
  | {
      kind: "arcAura";
      intervalMs: number;
      damage: number;
      radiusWu: number;
      damageType: DamageType;
    };

/** The two elements thermal shock pairs (fire into frost and frost into fire). */
export type ThermalShockElement = "fire" | "frost";

/** Which attack a stack behaviour counts: a melee swing or a ranged shot. */
export type WeaponKind = "melee" | "ranged";

/**
 * The scene-side surface the reaction mechanics read and act on. Gear code
 * never imports the scene: it asks this host for positions, nearby enemies,
 * enemy states and a damage sink, and the defence scene supplies them.
 */
export type GearEffectHost = {
  /** World position of the player, or null when there is no player. */
  playerPosition(): { x: number; y: number } | null;
  /** Living enemies within `radiusWu` of a point, nearest first. */
  enemiesNear(
    x: number,
    y: number,
    radiusWu: number,
    limit: number,
    excludeId?: string,
  ): string[];
  /** Land one player-proc hit on an enemy by id. */
  damageEnemy(id: string, amount: number, damageType: DamageType): void;
  /** The enemy is slowed or rooted (the chilled state thermal shock reads). */
  isChilled(id: string): boolean;
  /** The enemy is burning (a live fire damage-over-time tick). */
  isBurning(id: string): boolean;
  /** Stun an enemy for `ms` (thermal shock's payoff). */
  applyStun(id: string, ms: number): void;
  /** Draw a stormchain arc from the player through the enemies it hit. */
  showArc(from: { x: number; y: number }, enemyIds: readonly string[]): void;
  /** Draw one arc-aura pulse at the radius it damaged. */
  showAuraPulse(
    x: number,
    y: number,
    radiusWu: number,
    damageType: DamageType,
  ): void;
  /** Draw a soulflare detonation at the victim, sized to its radius. */
  showDetonation(
    x: number,
    y: number,
    radiusWu: number,
    damageType: DamageType,
  ): void;
};

/** A tap-to-use ability granted while the item is equipped. */
export type ActiveAbilityDef = {
  id: string;
  name: string;
  cooldownMs: number;
  effect: {
    kind: "rally";
    /** Percent of max HP healed on use. */
    healPct: number;
    /** Attack speed for `durationMs`. */
    attackSpeedPct: number;
    durationMs: number;
  };
};

export type UniqueDef = {
  id: string;
  name: string;
  /** Rarity of the unique; uniques are never common. */
  rarity: RarityId;
  baseId: string;
  /** Lowest roll level at which this unique can appear. */
  itemLevel: number;
  /**
   * Item level at which this unique stops rolling (exclusive). Required on
   * every unique so old ones leave the pool instead of competing with the
   * ones authored for the current stretch of the campaign.
   */
  maxItemLevel: number;
  price: number;
  modifiers: StatModifier[];
  procs: OnHitProc[];
  /** Combat mechanics beyond stats (thorns, aegis, flurry, …). */
  mechanics: GearMechanic[];
  /** Tap-to-use ability granted while equipped, or null. */
  active: ActiveAbilityDef | null;
  /** Authored set this unique belongs to, if any. */
  setId?: string;
  /** Short flavour line shown in the item detail. */
  note: string;
};

/** `items.json` `generation.pools.<pool>`: how often, and how much, a pool rolls. */
export type AffixPoolRules = {
  /** Pick-weight multiplier per rarity (default 1). */
  weightMulByRarity?: Partial<Record<RarityId, number>>;
  /** Most affixes of this pool one item of that rarity may carry (default: no cap). */
  maxPerItemByRarity?: Partial<Record<RarityId, number>>;
};

export type GearCatalog = {
  armourHalfReductionAt: number;
  armourMaxReductionPct: number;
  /** Raises the armour curve's knee each campaign night (`items.armour`). */
  armourSiegeFatiguePerNight: number;
  /** Lowers the armour DR cap each night (0 = cap fixed). */
  armourSiegeCapShrinkPerNight: number;
  /** Lowest allowed `maxReductionPct` after siege shrink. */
  armourSiegeCapFloorPct: number;
  itemLevelPriceStepPct: number;
  statCaps: Partial<Record<FlatStatId | "spellCooldownPct", number>>;
  /**
   * Percent chance per rarity that a roll is an authored unique of that
   * rarity instead (`items.json` `uniqueChanceByRarity`). Common never is.
   * A chance of 100 means every roll of that rarity tries for a unique; a
   * miss (or no unique that fits) stays a plain item of the same rarity.
   */
  uniqueChanceByRarity: UniqueChanceByRarity;
  /**
   * Percent modifier per roll source applied to `uniqueChanceByRarity`
   * (`items.json` `uniqueChanceBySource`): trader stock rolls hotter,
   * blacksmith stock colder. Omitted sources are unchanged.
   */
  uniqueChanceBySource: Partial<Record<ItemRollSource, number>>;
  /** Random item roll rules (`items.json` `generation`). */
  generation: {
    /** Max affixes of each position (prefix / suffix) on one item. */
    maxAffixesPerPosition: number;
    /** Bases this many levels under the roll level still roll at full weight. */
    outdatedBaseStartLevels: number;
    /** Bases this many levels under the roll level never roll (weight 0). */
    outdatedBaseEndLevels: number;
    /** Pick weight at `outdatedBaseStartLevels` stale, tapering to 0 at the end. */
    outdatedBaseStartWeight: number;
    /** Per-pool roll rules; a pool without a row keeps weight 1 and no cap. */
    pools: Partial<Record<AffixPool, AffixPoolRules>>;
    /** Percent chance a rolled item of that rarity carries a trait. */
    traitChanceByRarity: Partial<Record<RarityId, number>>;
  };
  rarities: Record<RarityId, RarityDef>;
  /** Every subtype, filled with a default row when `items.json` omits one. */
  subtypes: Record<SubtypeId, SubtypeDef>;
  /** Affix families (pseudo-sets) and their threshold bonuses. */
  families: Record<string, FamilyDef>;
  /** Authored sets of uniques and their threshold bonuses. */
  sets: Record<string, SetDef>;
  /** Subtype sets: thresholds counted by equipped item subtype. */
  subtypeSets: Record<string, SubtypeSetDef>;
  /** Rolled trait definitions (`items.json` `traits`). */
  traits: Record<string, ItemTraitDef>;
  bases: Record<string, ItemBase>;
  affixes: Record<string, AffixDef>;
  uniques: Record<string, UniqueDef>;
};

/**
 * Under-the-hood record of how a rolled affix value was produced, kept on the
 * item so the expanded info card can show the roll even after a data edit.
 * `raw` is the value as drawn from the tier, before the perfect-roll rounding.
 */
export type AffixRoll = {
  /** Value drawn from the tier, at 2 decimal places. */
  raw: number;
  /** Tier minimum the roll was drawn from. */
  min: number;
  /** Tier maximum the roll was drawn from. */
  max: number;
  /** `minItemLevel` of the tier the roll came from. */
  tier: number;
};

/** One rolled affix stored on an item. `spell` is set for spell-keyed affixes. */
export type RolledAffix = {
  id: string;
  value: number;
  spell?: string;
  /** Pool school for a cooldown affix. Shortens every spell in that school. */
  school?: SpellPoolSchool;
  /** Roll provenance; absent on items rolled before it was recorded. */
  roll?: AffixRoll;
  /**
   * Band params resolved at roll time, keyed by their field name (`chancePct`,
   * `ms`, `belowPct`, `rangeWu`, `maxStacks`, `durationMs`). Rolled to 2
   * decimal places, except counts and millisecond windows, which stay whole.
   * Absent when the affix authors no bands, and on items rolled before bands
   * existed; stat resolution then falls back to the band midpoint.
   */
  params?: Record<string, number>;
};

/** Owned item as stored in the save; stats are resolved from the catalog at runtime. */
export type ItemInstance = {
  uid: number;
  baseId: string;
  rarity: RarityId;
  itemLevel: number;
  uniqueId?: string;
  affixes: RolledAffix[];
  /** Rolled base implicit magnitude; its stat comes from the base's subtype. */
  implicit?: number;
  /** Rolled / imprinted trait ids (`items.json` `traits`). */
  traits?: string[];
};

/** Extra stat sources stacked on top of equipped gear (talents). */
export type StatBonus = {
  modifiers: readonly StatModifier[];
  procs: readonly OnHitProc[];
};

export type SaveGear = {
  items: ItemInstance[];
  equipped: Partial<Record<EquipSlot, number>>;
  nextUid: number;
  /** Uids the player locked: a locked item never sells. */
  lockedUids?: number[];
};
