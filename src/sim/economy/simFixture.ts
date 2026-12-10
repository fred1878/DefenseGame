import { applyPlayerTuning } from "../../config/player";
import { setSpellCatalog, type SpellDefinition } from "../../content/spells";
import { normalizeItems } from "../../core/data/normalizeItems";
import { normalizePlayerConfig } from "../../core/data/normalizePlayer";
import { normalizeSpellCatalog } from "../../core/data/normalizeSpells";
import { setGearCatalog } from "../../gear/gearCatalog";
import type { GearCatalog } from "../../gear/gearTypes";

type SimFixture = {
  catalog: GearCatalog;
  spells: SpellDefinition[];
};

/**
 * Validate the fixture rows with the game's own normalizers and install them as
 * the active configs, the way `loadSimData` installs the shipped files.
 */
export function loadSimFixture(): SimFixture {
  const catalog = normalizeItems(items);
  const { endlessPanelDefaultConcurrent: _ui, ...tuning } =
    normalizePlayerConfig(player);
  const rows = normalizeSpellCatalog({ spells });
  setGearCatalog(catalog);
  applyPlayerTuning(tuning);
  setSpellCatalog(rows);
  return { catalog, spells: rows };
}

/** 15 melee damage every 500 ms (30 DPS); 12 ranged damage every 530 ms. */
const player = {
  moveSpeedWu: 100,
  maxHp: 100,
  meleeWindupMs: 100,
  meleeActiveMs: 100,
  meleeFxStartMs: 100,
  meleeFxDurationMs: 100,
  meleeRecoveryMs: 300,
  meleeStrikeRangeWu: 93,
  meleeEngageTargetRadiusWu: 14,
  meleeActivationSlackWu: 6,
  meleeArcDeg: 121,
  meleeDamage: 15,
  critChancePct: 10,
  critDamagePct: 50,
  rangedWindupMs: 100,
  rangedActiveMs: 50,
  rangedRecoveryMs: 380,
  rangedDamage: 12,
  rangedMaxRangeWu: 340,
  projectileSpeedWu: 420,
  meleeKnockbackWu: 250,
  rangedKnockbackWu: 110,
  autoAttackRangedRange: 300,
  targetTapRadiusWu: 56,
  playerHitInvulnMs: 0,
  nightSpawnInvulnMs: 1000,
  bodyRadiusWu: 21,
  endlessPanelDefaultConcurrent: 1,
};

/** Every row is castable in defense and resolved by the shipped phase. */
function spell(
  row: Partial<SpellDefinition> & Pick<SpellDefinition, "id" | "mechanicType">,
) {
  return {
    name: row.id,
    shortLabel: row.id,
    iconFile: `${row.id}.png`,
    castableInDefense: true,
    implementationPhase: 5,
    cooldownMs: 0,
    channelMs: 0,
    ...row,
  } as SpellDefinition;
}

/**
 * Bar order matters: the first eight castable rows are the default bar, so the
 * power tests price these spells. Cooldowns set the auto-cast order.
 */
const spells: SpellDefinition[] = [
  // 30 hit + 20 burn over 400 ms = 125 DPS filler.
  spell({
    id: "fire_bolt",
    mechanicType: "projectile",
    damageType: "fire",
    baseDamage: 30,
    onHit: { dotDps: 8, dotMs: 2500 },
    castMs: 400,
    projectileSpeedWu: 420,
    projectileMaxTravelWu: 400,
    knockbackWu: 40,
  }),
  spell({
    id: "shadow_bolt",
    mechanicType: "projectile",
    damageType: "shadow",
    baseDamage: 25,
    castMs: 400,
    projectileSpeedWu: 420,
    projectileMaxTravelWu: 400,
    knockbackWu: 20,
  }),
  spell({
    id: "ice_bolt",
    mechanicType: "projectile",
    damageType: "frost",
    baseDamage: 20,
    castMs: 400,
    projectileSpeedWu: 420,
    projectileMaxTravelWu: 400,
    knockbackWu: 20,
  }),
  // A 100 ms windup keeps it off the bar while the player moves.
  spell({
    id: "lightning_bolt",
    mechanicType: "blast",
    damageType: "lightning",
    baseDamage: 40,
    cooldownMs: 2950,
    castMs: 100,
    blastRadiusWu: 105,
    blastKnockbackWu: 30,
  }),
  spell({
    id: "fire_nova",
    mechanicType: "blast",
    damageType: "fire",
    baseDamage: 60,
    cooldownMs: 15000,
    centerOnCaster: true,
    blastRadiusWu: 100,
    blastKnockbackWu: 100,
  }),
  spell({
    id: "heal",
    mechanicType: "heal",
    healAmount: 40,
    cooldownMs: 7000,
    channelMs: 1200,
  }),
  spell({
    id: "flash_heal",
    mechanicType: "heal",
    healAmount: 25,
    cooldownMs: 5000,
    castMs: 300,
  }),
  // Placed objects stay off a sim bar; its 9 s cooldown is well past the filler cut.
  spell({
    id: "water_totem",
    mechanicType: "totem",
    damageType: "frost",
    baseDamage: 20,
    cooldownMs: 9000,
    projectileSpeedWu: 380,
    projectileMaxTravelWu: 380,
    totemDurationMs: 8000,
    totemFireIntervalMs: 1000,
    totemRangeWu: 200,
    knockbackWu: 10,
  }),
  // Filler: its 1.5 s cooldown ends inside its own 4 s channel.
  spell({
    id: "blizzard",
    mechanicType: "channeled_area",
    damageType: "frost",
    baseDamage: 25,
    cooldownMs: 1500,
    castMs: 300,
    channelMs: 4000,
    blastRadiusWu: 90,
  }),
  spell({
    id: "arc_bomb",
    mechanicType: "projectile_aoe",
    damageType: "fire",
    baseDamage: 50,
    cooldownMs: 6000,
    castMs: 300,
    projectileSpeedWu: 400,
    projectileMaxTravelWu: 400,
    knockbackWu: 30,
    blastKnockbackWu: 80,
    blastRadiusWu: 80,
  }),
  spell({
    id: "rend",
    mechanicType: "swing",
    damageType: "slashing",
    baseDamage: 30,
    cooldownMs: 4000,
    swingRangeWu: 72,
    swingArcDeg: 110,
    swingFxSizePx: 64,
    knockbackWu: 15,
  }),
  spell({
    id: "cone_of_cold",
    mechanicType: "cone",
    damageType: "frost",
    baseDamage: 35,
    cooldownMs: 4000,
    coneRangeWu: 200,
    coneArcDeg: 90,
    knockbackWu: 25,
  }),
  spell({
    id: "cone_of_fire",
    mechanicType: "channeled_cone",
    damageType: "fire",
    baseDamage: 45,
    cooldownMs: 6000,
    channelMs: 1000,
    coneRangeWu: 200,
    coneArcDeg: 90,
    knockbackWu: 20,
  }),
  spell({
    id: "frost_nova",
    mechanicType: "instant_targeted",
    damageType: "frost",
    baseDamage: 40,
    cooldownMs: 7000,
    knockbackWu: 40,
    onHit: { slowPct: 40, slowMs: 2000 },
    groundTargetMaxRangeWu: 260,
    blastRadiusWu: 120,
    burstBlastDamageScale: 0.5,
    blastKnockbackWu: 60,
  }),
  spell({
    id: "deep_freeze",
    mechanicType: "blast",
    damageType: "frost",
    baseDamage: 55,
    cooldownMs: 8000,
    onHit: { rootMs: 1500 },
    blastRadiusWu: 140,
    blastKnockbackWu: 40,
  }),
  spell({
    id: "chain_lightning",
    mechanicType: "tracking_projectile",
    damageType: "lightning",
    baseDamage: 50,
    cooldownMs: 6000,
    projectileSpeedWu: 500,
    projectileMaxTravelWu: 500,
    knockbackWu: 30,
    chainLightningHops: 3,
    chainLightningHopRangeWu: 110,
    chainKnockbackWu: 20,
    chainHopKnockbackWu: 10,
  }),
  spell({
    id: "flamestrike",
    mechanicType: "channeled_area",
    damageType: "fire",
    baseDamage: 40,
    cooldownMs: 9000,
    castMs: 200,
    channelMs: 800,
    blastRadiusWu: 100,
    lingerMs: 2000,
  }),
  spell({
    id: "ice_wall",
    mechanicType: "ice_wall",
    cooldownMs: 12000,
    iceWallDistanceWu: 120,
    iceWallDurationMs: 4000,
    iceWallBlockGapWu: 20,
    iceWallBlockSizeWu: 40,
  }),
  spell({
    id: "combustion",
    mechanicType: "blast",
    damageType: "fire",
    baseDamage: 70,
    cooldownMs: 7000,
    knockbackWu: 110,
    blastRadiusWu: 110,
    blastKnockbackWu: 110,
  }),
];

const items = {
  armour: { halfReductionAt: 60, maxReductionPct: 75 },
  itemLevelPriceStepPct: 8,
  statCaps: {},
  uniqueChanceByRarity: { magic: 0, rare: 0, epic: 0, legendary: 0 },
  generation: {
    maxAffixesPerPosition: 2,
    outdatedBaseStartLevels: 1,
    outdatedBaseEndLevels: 2,
    outdatedBaseStartWeight: 0.5,
  },
  rarities: {
    common: {
      label: "Common",
      color: "#ffffff",
      minAffixes: 0,
      maxAffixes: 0,
      priceMul: 1,
      minItemLevel: 1,
      weight: 100,
    },
    magic: {
      label: "Magic",
      color: "#6aa9ff",
      minAffixes: 1,
      maxAffixes: 1,
      priceMul: 2,
      minItemLevel: 1,
      weight: 40,
    },
    rare: {
      label: "Rare",
      color: "#ffd166",
      minAffixes: 2,
      maxAffixes: 2,
      priceMul: 4,
      minItemLevel: 1,
      weight: 15,
    },
    epic: {
      label: "Epic",
      color: "#c77dff",
      minAffixes: 3,
      maxAffixes: 3,
      priceMul: 8,
      minItemLevel: 1,
      weight: 5,
    },
    legendary: {
      label: "Legendary",
      color: "#ff9f43",
      minAffixes: 4,
      maxAffixes: 4,
      priceMul: 16,
      minItemLevel: 1,
      weight: 1,
    },
  },
  bases: {
    iron_sword: {
      name: "Iron Sword",
      type: "meleeWeapon",
      subtype: "sword",
      minItemLevel: 1,
      price: 10,
      melee: {
        damage: 18,
        windupMs: 100,
        activeMs: 100,
        recoveryMs: 300,
        rangeWu: 90,
        arcDeg: 120,
        knockbackWu: 60,
        style: "slash",
      },
    },
    war_axe: {
      name: "War Axe",
      type: "meleeWeapon",
      subtype: "axe",
      minItemLevel: 1,
      price: 12,
      melee: {
        damage: 22,
        windupMs: 120,
        activeMs: 100,
        recoveryMs: 320,
        rangeWu: 88,
        arcDeg: 110,
        knockbackWu: 70,
        style: "chop",
      },
    },
    heavy_crossbow: {
      name: "Heavy Crossbow",
      type: "rangedWeapon",
      subtype: "crossbow",
      minItemLevel: 1,
      price: 14,
      ranged: {
        damage: 40,
        windupMs: 100,
        activeMs: 50,
        recoveryMs: 350,
        rangeWu: 360,
        projectileSpeedWu: 500,
        knockbackWu: 80,
        style: "crossbow",
        projectile: "spellFireBolt",
      },
    },
    chainmail: {
      name: "Chainmail",
      type: "chest",
      subtype: "mail",
      minItemLevel: 1,
      price: 10,
      modifiers: [{ stat: "armour", value: 12 }],
    },
    padded_vest: {
      name: "Padded Vest",
      type: "chest",
      subtype: "leather",
      minItemLevel: 1,
      price: 8,
      modifiers: [{ stat: "armour", value: 8 }],
    },
    spell_focus: {
      name: "Spell Focus",
      type: "trinket",
      minItemLevel: 1,
      price: 10,
      modifiers: [{ stat: "spellPowerPct", value: 5 }],
    },
    war_relic: {
      name: "War Relic",
      type: "trinket",
      minItemLevel: 1,
      price: 10,
      modifiers: [{ stat: "maxHp", value: 20 }],
    },
  },
  affixes: {
    sturdy: {
      label: "Sturdy",
      position: "prefix",
      types: ["chest"],
      weight: 10,
      tiers: [{ minItemLevel: 1, min: 20, max: 20 }],
      effect: { stat: "armour" },
    },
    arcane: {
      label: "Arcane",
      position: "prefix",
      types: ["chest", "trinket"],
      weight: 10,
      tiers: [{ minItemLevel: 1, min: 10, max: 10 }],
      effect: { stat: "spellPowerPct" },
    },
    of_haste: {
      label: "of Haste",
      position: "suffix",
      types: ["meleeWeapon", "rangedWeapon"],
      weight: 10,
      tiers: [{ minItemLevel: 1, min: 10, max: 10 }],
      effect: { stat: "attackSpeedPct" },
    },
    of_embers: {
      label: "of Embers",
      position: "suffix",
      types: ["meleeWeapon", "rangedWeapon"],
      weight: 10,
      tiers: [{ minItemLevel: 1, min: 5, max: 5 }],
      effect: { proc: "dot", damageType: "fire", chancePct: 40, ms: 2000 },
    },
    keen: {
      label: "Keen",
      position: "suffix",
      types: ["meleeWeapon", "rangedWeapon"],
      weight: 10,
      tiers: [{ minItemLevel: 1, min: 40, max: 40 }],
      effect: { stat: "critChancePct" },
    },
  },
  uniques: {
    ironbark_vest: unique("Ironbark Vest", "chainmail", [
      { kind: "thorns", flat: 4 },
    ]),
    wardstone: unique("Wardstone", "spell_focus", [
      { kind: "aegis", cooldownMs: 5000, charges: 1 },
    ]),
    warbanner: unique("Warbanner", "war_relic", [], {
      id: "rally",
      name: "Rally",
      cooldownMs: 25000,
      effect: {
        kind: "rally",
        healPct: 12,
        attackSpeedPct: 25,
        durationMs: 6000,
      },
    }),
    headsman: unique("Headsman", "war_axe", [
      { kind: "execute", belowPct: 25, bonusPct: 35 },
    ]),
    echo_sigil: unique("Echo Sigil", "spell_focus", [
      { kind: "spellEcho", chancePct: 15, powerPct: 50 },
    ]),
    fencers_jacket: unique("Fencer's Jacket", "padded_vest", [
      {
        kind: "flurry",
        weapon: "melee",
        perStackPct: 5,
        maxStacks: 5,
        durationMs: 6000,
      },
    ]),
  },
};

/** A legendary unique on `baseId`, with mechanics and an optional active. */
function unique(
  name: string,
  baseId: string,
  mechanics: unknown[],
  active?: unknown,
) {
  return {
    name,
    rarity: "legendary",
    baseId,
    itemLevel: 1,
    maxItemLevel: 100,
    price: 40,
    modifiers: [],
    procs: [],
    mechanics,
    ...(active === undefined ? {} : { active }),
    note: "",
  };
}
