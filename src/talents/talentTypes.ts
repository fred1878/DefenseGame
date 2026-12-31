import type { OnHitProc, StatModifier } from "../gear/gearTypes";

/** Attunement tiers per tree. */
export const ATTUNEMENT_TIERS = 3;

/**
 * Vigils spent in one tree to reach each attunement tier. Fixed numbers rather
 * than a share of the station ladder, so every tree pays the same for its
 * passives and a ladder change never moves them.
 */
export const ATTUNEMENT_THRESHOLDS = [5, 10, 15] as const;

/** Talent rules (`talents.json` → `config`). */
export type TalentConfig = {
  pointsPerNightWon: number;
  pointsPerNightLost: number;
  /** Vigils a new save starts with. */
  startingPoints: number;
  /** Total vigils spent needed to open each station (index 0 = station I). */
  rowGates: number[];
  /** Attunement tier a station V capstone needs (3 = attunement III). */
  capstoneAttunement: number;
  /** Vigils needed in *each* tree of a pair for pact ranks 1, 2 and 3. */
  pactGates: number[];
  /** A lost night refunds every vigil. */
  freeResetAfterLoss: boolean;
};

/**
 * Named behaviours the combat runtime implements from data. A stat modifier
 * covers anything that is always on; these cover timing, state and reactions
 * (stacks, parries, conditional damage) that a flat stat cannot express.
 */
export type TalentAbility =
  /** Each enemy hit by a melee swing adds a stack of melee damage for `ms`. */
  | {
      kind: "wideArcStacks";
      pctPerStack: number;
      maxStacks: number;
      ms: number;
    }
  /** A melee hit may also strike a second enemy in reach for the same damage. */
  | { kind: "sweepingStrikes"; chancePct: number }
  /** Taking a hit opens a short window; the next melee hit stuns and may deal extra damage. */
  | {
      kind: "riposte";
      windowMs: number;
      cooldownMs: number;
      stunMs: number;
      /** Extra damage as a share of the answering hit (omitted = 0). */
      damagePct?: number;
    }
  /** Invulnerability granted when a riposte lands. */
  | { kind: "riposteWard"; invulnMs: number }
  /** Lifesteal scales up as health falls, reaching `maxMultiplier` near 0 HP. */
  | { kind: "hangOn"; maxMultiplier: number }
  /** A melee hit may land as a heavy blow for `multiplier` × damage. */
  | { kind: "heavyBlow"; chancePct: number; multiplier: number }
  /** Each melee hit adds attack speed for `ms`, up to `maxStacks`. */
  | {
      kind: "flurryStacks";
      pctPerStack: number;
      maxStacks: number;
      ms: number;
    }
  /** A heavy blow knocks back `knockbackPct` further and hurts who it hits. */
  | { kind: "crushingBlow"; knockbackPct: number }
  /** Each kill adds attack speed for `ms`, up to `maxStacks`. */
  | {
      kind: "momentumStacks";
      pctPerStack: number;
      maxStacks: number;
      ms: number;
    }
  /** A kill adds current and max HP for the rest of the fight. */
  | { kind: "bloodthirst"; hpPerKill: number }
  /**
   * A cast spell may resolve a second time at `powerPct` of its power. With
   * `chain`, echoes roll again and may echo themselves.
   */
  | {
      kind: "spellEcho";
      chancePct: number;
      powerPct: number;
      chain?: boolean;
    }
  /** Standing still ramps spell damage and lightning knockback. */
  | {
      kind: "stillness";
      rampMs: number;
      maxSpellDamagePct: number;
      lightningKnockbackPct: number;
    }
  /** Each spell hit that fails to crit banks spell crit chance and damage. */
  | { kind: "combustion"; critChancePct: number; critDamagePct: number }
  /**
   * Frost spells mark the target Brittle: non-frost damage taken is amplified
   * for `ms` (Brittle).
   */
  | { kind: "frostBrittle"; pct: number; ms: number }
  /** Spell crits burn for a share of the hit every second until the target dies. */
  | { kind: "spellCritBurn"; pctPerSec: number }
  /** A spell crit leaves a keg that detonates after `fuseMs`. */
  | { kind: "powderKeg"; damage: number; fuseMs: number; radiusWu: number }
  /** Extra damage against rooted, stunned or slowed enemies. */
  | { kind: "damageVsControlPct"; pct: number }
  /** Extra crit chance against rooted or stunned enemies. */
  | { kind: "critVsControlPct"; pct: number }
  /** Extra crit chance on melee weapon hits only. */
  | { kind: "meleeCritChance"; pct: number }
  /** Each melee kill adds crit damage for `ms`, up to `maxStacks`. */
  | {
      kind: "critDamageOnMeleeKill";
      pctPerStack: number;
      maxStacks: number;
      ms: number;
    }
  /** A melee crit makes the target bleed for `pct` of the hit over `ms`. */
  | { kind: "meleeCritBleed"; pct: number; ms: number }
  /** A melee hit grants attack and move speed for `ms`. */
  | {
      kind: "meleeHasteOnHit";
      attackSpeedPct: number;
      moveSpeedPct: number;
      ms: number;
    }
  /** Extra melee damage against rooted, stunned or slowed enemies. */
  | { kind: "meleeDamageVsControl"; pct: number }
  /** A melee hit shortens every cooling spell's cooldown by `ms`. */
  | { kind: "meleeCooldownRefund"; ms: number }
  /** Extra melee damage against enemies burning with a fire DoT. */
  | { kind: "meleeDamageVsBurning"; pct: number }
  /** Extra spell damage against enemies standing in melee reach. */
  | { kind: "spellDamageInMeleeRange"; pct: number }
  /**
   * Melee hits carry extra damage in a random element out of fire, lightning
   * and shadow, worth the build's spell power bonus.
   */
  | { kind: "meleeElementalRider" }
  /**
   * Spells that hit an enemy inside melee reach plus `rangeWu` also deal
   * slashing damage worth the build's physical damage bonus.
   */
  | { kind: "spellPhysicalRider"; rangeWu: number }
  /** `armour` for every enemy standing within `rangeWu` of the player. */
  | { kind: "armourPerEnemyInRange"; armour: number; rangeWu: number }
  /** Armour worth `pct` of the player's max HP. */
  | { kind: "armourFromMaxHp"; pct: number }
  /** Lifesteal worth `pct` of the player's max HP. */
  | { kind: "lifestealFromMaxHp"; pct: number }
  /** Each ally kill adds `pctPerKill` weapon damage for the rest of the fight. */
  | { kind: "allyKillWeaponDamage"; pctPerKill: number }
  /** A melee kill heals every living ally for `healPct` of its max HP. */
  | { kind: "meleeKillHealAllies"; healPct: number }
  /**
   * A fire or shadow spell burns its target for `burnPct` of the hit over
   * `burnMs`; a death inside that window explodes for `explodePct` of the
   * hit in `radiusWu` as shadow damage.
   */
  | {
      kind: "elementSpellBurn";
      burnPct: number;
      burnMs: number;
      explodePct: number;
      radiusWu: number;
    }
  /** Every control the player applies lasts `pct` longer. */
  | { kind: "controlDuration"; pct: number }
  /**
   * A melee crit, and separately a direct hit spell crit, grant move speed for
   * `ms`. A burn or ground-zone tick refreshes neither window. The two windows
   * are tracked apart, so both can run and stack.
   */
  | { kind: "critMoveSpeed"; meleePct: number; spellPct: number; ms: number }
  /** Crit damage worth `pctOfFrost`% of the build's frost damage bonus. */
  | { kind: "frostCritDamage"; pctOfFrost: number }
  /**
   * Every control effect rolls the player's spell crit chance on its own, apart
   * from the applying hit's roll. Talent crit chance rows count, so the roll
   * matches a spell hit. A crit control lasts longer by the crit damage.
   */
  | { kind: "controlCrit" }
  /**
   * Once a night at `hpPct`, cast `spellId` for free with its blast radius
   * multiplied by `radiusMult`.
   */
  | {
      kind: "lowHpNova";
      hpPct: number;
      spellId: string;
      radiusMult: number;
    }
  /** Extra crit chance on spell hits only. */
  | { kind: "spellCritChance"; pct: number }
  /** Extra crit damage on spell hits: `pct` now, `pctPerKill` per kill. */
  | { kind: "spellCritDamage"; pct: number; pctPerKill: number }
  /** A heads flip on the wager coin casts `spellId` for free. */
  | { kind: "coinHeadsFreeSpell"; spellId: string }
  /** Below `hpPct`, `spellId` casts `casts` times, once a night, for free. */
  | {
      kind: "lowHpFreeCasts";
      hpPct: number;
      spellId: string;
      casts: number;
      intervalMs: number;
    }
  /** Every `cooldownMs` the next bomb deals `multiplier` × damage. */
  | { kind: "empoweredBomb"; cooldownMs: number; multiplier: number }
  /** A lethal hit is survived once a night and the last `windowMs` of HP returns. */
  | { kind: "rewind"; windowMs: number; wardMs: number }
  /** A lethal hit is survived once a night at `hpFloor`, then a short ward. */
  | { kind: "refuseDeath"; hpFloor: number; wardMs: number }
  /** Still Hour: less damage taken after mitigation while channelling. */
  | { kind: "channelGuard"; damageTakenMult: number }
  /** Due Time: less damage taken after mitigation while any cast runs. */
  | { kind: "castGuard"; pctPerRank: number }
  /** Hold the Line: +1 flat reduction per step planted, +1 cap per rank. */
  | { kind: "holdTheLine"; stepMs: number; decayMs: number; maxSteps: number }
  /** All In pact: flat reduction that rises as health falls. */
  | { kind: "lowHpReduction"; maxBonus: number; fromHpPct: number }
  /** Grit: flat reduction from hits taken in a row. */
  | { kind: "gritStacks"; perStack: number; maxStacks: number; holdMs: number }
  /** Last Stand: damage and flat reduction below a health threshold. */
  | {
      kind: "cornered";
      hpPct: number;
      damagePct: number;
      flatReduction: number;
    }
  /** A wind: heal `healPct` of max HP over `ms` once HP reaches `hpPct`. */
  | { kind: "windHeal"; hpPct: number; healPct: number; ms: number }
  /** Iron Stomach: every heal the player receives is `pct` larger. */
  | { kind: "healingReceived"; pct: number }
  /** Bulwark Stance: armour while the melee weapon deals slashing damage. */
  | { kind: "slashingArmour"; armour: number }
  /** Regenerate: a share of max HP a second once unhit for `delayMs`. */
  | { kind: "outOfCombatRegen"; hpPctPerSec: number; delayMs: number }
  /** Shieldwall: ranged hits land softer while every armour slot is mail. */
  | { kind: "mailRangedGuard"; reductionPct: number }
  /** Stubborn: a chance to ignore an enemy crit. */
  | { kind: "critIgnore"; chancePct: number }
  /** Thunderous Rebuke: every `hits` hits taken, a lightning shockwave. */
  | {
      kind: "thunderousRebuke";
      hits: number;
      weaponDamagePct: number;
      /** Share of max HP added to the weapon share, so tanks are not paid in a stat they lack. */
      maxHpPct: number;
      knockbackWu: number;
      radiusWu: number;
    }
  /** Undying Will: melee damage rising as health falls from `fromHpPct` to 0. */
  | { kind: "lowHpMeleeDamage"; maxBonusPct: number; fromHpPct: number }
  /** Nine Lives: at 1 HP, ignore death and the next `hits` hits taken. */
  | { kind: "nineLives"; hits: number }
  /** Adaptive Armor: armour from hits taken, refreshed by each new hit. */
  | {
      kind: "armourStacks";
      armourPerRank: number;
      maxStacks: number;
      ms: number;
    }
  /** Flat damage reduction is multiplied while the player has stood still. */
  | { kind: "stillField"; stillMs: number; multiplier: number }
  /** Every `cooldownMs` nearby enemies and their shots stop for `stunMs`. */
  | { kind: "timeStop"; cooldownMs: number; radiusWu: number; stunMs: number }
  /** Move speed ramps to `maxPct` while the player keeps moving. */
  | { kind: "movingSpeed"; rampMs: number; minPct: number; maxPct: number }
  /** Every `cooldownMs` every spell cooldown clears. */
  | { kind: "cooldownReset"; cooldownMs: number }
  /** The player walks through enemies instead of colliding with them. */
  | { kind: "enemyPhase" }
  /** A hit taken may be ignored outright. */
  | { kind: "dodgeHit"; chancePct: number }
  /** An ignored hit is returned to its attacker, scaled by spell power. */
  | { kind: "reflectIgnoredHit"; stunMs: number }
  /** A stun may last `multiplier` × as long. */
  | { kind: "stunDurationDouble"; chancePct: number; multiplier: number }
  /** Moving leaves a trail that slows enemies standing in it. */
  | {
      kind: "slowTrail";
      dropMs: number;
      lifeMs: number;
      radiusWu: number;
      slowPct: number;
    }
  /** Every slow applied is stronger, and slowing areas are wider. */
  | { kind: "slowStrength"; pctPerRank: number; aoeRadiusPct: number }
  /**
   * When Long Second's stun proc fires, this chance per rank spreads that stun
   * down a line behind the target instead of only the one enemy.
   */
  | {
      kind: "lineStun";
      chancePct: number;
      stunMs?: number;
      widthWu: number;
      lengthWu: number;
    }
  /** A failed crit roll is taken again `chancePct`% of the time. */
  | { kind: "critReroll"; chancePct: number }
  /** A critical hit grants attack and move speed for `ms` (Card Sharp). */
  | {
      kind: "critHaste";
      attackSpeedPct: number;
      moveSpeedPct: number;
      ms: number;
    }
  /** Each kill loads a card: crit chance and damage for the night, up to a full deck. */
  | {
      kind: "loadedDeck";
      chancePct: number;
      damagePct: number;
      maxStacks: number;
      /** Extra crit chance granted once every card is loaded. */
      fullDeckCritChancePct: number;
    }
  /** A failed crit roll may still flip the wager coin `chancePct`% of the time. */
  | { kind: "wildcard"; chancePct: number }
  /**
   * The wager coin: each crit flips it. Heads pays damage for `payoutMs`;
   * tails cuts the same for `penaltyMs`. Both scale with the crit chance and
   * crit damage of the hit that flipped it, with no cap.
   */
  | {
      kind: "coinFlip";
      winChancePct: number;
      payoutMs: number;
      penaltyMs: number;
    }
  /** The coin lands heads `chancePct` more often. */
  | { kind: "coinBias"; chancePct: number }
  /** Doubles the coin's payout and cut (once per rank). */
  | { kind: "coinDouble"; multiplier: number }
  /** A heads flip pays `gold` gold. */
  | { kind: "coinGold"; gold: number }
  /** While the coin is heads, gain attack and move speed. */
  | {
      kind: "coinHeadsHaste";
      attackSpeedPct: number;
      moveSpeedPct: number;
    }
  /** Every `hits`-th player hit is a guaranteed crit. */
  | { kind: "sureCrit"; hits: number }
  /** Weapon hits add `damage` per rank for every `perCritPct` crit chance. */
  | { kind: "critWeaponDamage"; damage: number; perCritPct: number }
  /** A hit taken may be parried outright by rolling your crit chance. */
  | { kind: "snakeEyes" }
  /** Every `every`-th crit adds `pctByRank[rank - 1]`% crit damage. */
  | { kind: "luckySeven"; every: number; pctByRank: number[] }
  /** Crit damage rises to `maxPct` as health falls from 50% to 0. */
  | { kind: "critDamageAtLowHp"; maxPct: number }
  /** Every hit rolls crit twice; a double crit adds `bonusPct`% damage. */
  | { kind: "doubleCrit"; bonusPct: number }
  /** Every hit taken rolls crit: half damage, and a lethal one is survived. */
  | { kind: "fateRoll"; wardMs: number }
  /** Grave Gift / Gravecall: how many zombies the night raises. */
  | { kind: "risenZombie"; count: number }
  /** Spirit Caller / Deathless Vow: how many wraiths the night raises. */
  | { kind: "risenWraith"; count: number; lifeStealPct?: number }
  /**
   * Gravecall's revive charge: `kills` enemy kills to recharge, ally killing
   * blows count `allyKillsCount`, and `reductionPerRank` cuts the cost per rank.
   */
  | {
      kind: "zombieRevive";
      kills: number;
      allyKillsCount: number;
      reductionPerRank: number;
    }
  /** Cold Hands: melee ally hits slow while the player's frost window is up. */
  | { kind: "allyOnHitSlow"; slowPct: number; ms: number; windowMs: number }
  /** Requiem: each ally hit grants spell vamp for a short window. */
  | { kind: "spellVampOnAllyHit"; pct: number; ms: number }
  /** Choir Initiate: max HP per ally summoned this fight. */
  | { kind: "summonMaxHp"; hp: number }
  /** Chorus Master: attack speed per ally currently summoned. */
  | { kind: "chorusSpeed"; pctPerAlly: number }
  /** Necrotic Bloom: frost spells also deal this share of their damage as shadow. */
  | { kind: "frostShadowRider"; pct: number }
  /** Bone Wall: a wall that rises where an ally dies. */
  | {
      kind: "boneWall";
      hp: number;
      ms: number;
      damage: number;
      slowPct: number;
      cursePct: number;
      debuffMs: number;
    }
  /** Grave Pact: an ally death heals the player and halves incoming damage. */
  | {
      kind: "gravePact";
      healPct: number;
      ms: number;
      damageTakenMult: number;
    }
  /** Deathless: Shadowform's length, shadow damage, move speed and the twin bolts per cast. */
  | {
      kind: "deathlessShadowform";
      durationMs: number;
      shadowDamagePct: number;
      boltPowerPct: number;
      moveSpeedPct: number;
    }
  /** Deathless Vow: the player heals for a share of the wraiths' damage. */
  | { kind: "allyDamageHeal"; healPct: number }
  /** Allies slow enemies standing near them. */
  | { kind: "allySlowAura"; radiusWu: number; slowPct: number }
  /** Spell vamp while the wager coin is heads. */
  | { kind: "coinHeadsSpellVamp"; pct: number }
  /** Spell vamp rising as health falls from `fromHpPct` to 0. */
  | { kind: "lowHpSpellVamp"; maxPct: number; fromHpPct: number }
  /** Allies gain crit chance and crit damage. */
  | { kind: "allyCrit"; chancePct: number; damagePct: number }
  /** Max HP for each ally currently summoned. */
  | { kind: "summonedMaxHp"; pctPerAlly: number };

/** What one rank of a node, one attunement tier or one pact rank adds. */
export type TalentEffect = {
  modifiers: StatModifier[];
  procs: OnHitProc[];
  /** Optional: behaviours that need runtime state (see `TalentAbility`). */
  abilities?: TalentAbility[];
};

/** A parent node and the rank of it the child needs. */
export type TalentRequirement = {
  node: string;
  minRank: number;
};

export type TalentNodeDef = {
  id: string;
  name: string;
  icon: string;
  /** Station I–V, 1-based. */
  station: number;
  /** Nodes sharing a group at the same station are pick-one. */
  group?: string;
  /**
   * Attunement tier this node needs in its tree. Omitted = pick-one station V
   * nodes need `capstoneAttunement`; all other nodes need 0 unless they set a
   * tier here (station III pick-one use `2`).
   */
  attunement?: number;
  maxRank: number;
  /** Every listed parent (same tree, its station or lower) must be learned. */
  requires: TalentRequirement[];
  description: string;
  perRank: TalentEffect;
};

/** One tree = one screen. Nodes sit on a flat board with no sub-structure. */
export type TalentTreeDef = {
  id: string;
  name: string;
  icon: string;
  nodes: TalentNodeDef[];
  /** Free passives at attunement I, II and III (¼, ½, ¾ of the cap). */
  attunement: TalentEffect[];
};

/** A pact is a pair of trees that pays out at 4 / 8 / 12 vigils in each. */
export type TalentPactDef = {
  id: string;
  name: string;
  icon: string;
  /** The two trees, lower index first. */
  trees: [string, string];
  /** One effect per rank, in order. */
  ranks: TalentEffect[];
};

export type TalentCatalog = {
  config: TalentConfig;
  trees: TalentTreeDef[];
  pacts: TalentPactDef[];
};

/** Talent progress stored in the save. */
export type SaveTalents = {
  /** Talent id → learned rank (only ranks ≥ 1 are stored). */
  ranks: Record<string, number>;
  /** Total vigils earned so far (spent = sum of ranks). */
  earned: number;
};

/**
 * `rowLocked`: not enough vigils spent anywhere.
 * `prereqLocked`: the station is open but a parent chain or pick-one is not.
 */
export type TalentNodeState =
  | "rowLocked"
  | "prereqLocked"
  | "available"
  | "partial"
  | "maxed";

/** Attunement of one tree: tier 0–3 out of three. */
export type TalentAttunement = {
  treeId: string;
  tier: number;
  maxTier: number;
};
