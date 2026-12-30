import { SPELL_POOL_SCHOOL_LABEL } from "../content/spellPoolSchools";
import { FLAT_STAT_LABELS, procLabel, spellLabel } from "../gear/gearText";
import type { StatModifier } from "../gear/gearTypes";
import { kairosSlowStunHitScope } from "./talentEffects";
import { nodeEffectAt } from "./talentLogic";
import {
  lockReason,
  pactRank,
  pointsSpent,
  romanNumeral,
  requirementRankFraction,
  rowGate,
  talentRank,
  treePointsSpent,
  type TalentLocation,
} from "./talentRanks";
import {
  ATTUNEMENT_TIERS,
  type SaveTalents,
  type TalentAbility,
  type TalentCatalog,
  type TalentEffect,
  type TalentPactDef,
} from "./talentTypes";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Display label + unit for a modifier; cooldowns read as a reduction. */
export function modifierParts(m: StatModifier): {
  label: string;
  pct: boolean;
  /** Shown value is negated (cooldown reductions). */
  negate: boolean;
} {
  if (m.stat === "elementDamagePct") {
    return { label: `${cap(m.element)} damage`, pct: true, negate: false };
  }
  if (m.stat === "classDamagePct") {
    return { label: `${cap(m.class)} damage`, pct: true, negate: false };
  }
  if (m.stat === "spellDamagePct") {
    return {
      label: `${spellLabel(m.spell)} damage`,
      pct: true,
      negate: false,
    };
  }
  if (m.stat === "spellCooldownPct") {
    const name =
      "school" in m ? SPELL_POOL_SCHOOL_LABEL[m.school] : spellLabel(m.spell);
    return {
      label: `${name} cooldown`,
      pct: true,
      negate: true,
    };
  }
  const meta = FLAT_STAT_LABELS[m.stat];
  return { ...meta, negate: m.stat === "cooldownPct" };
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function formatModifierValue(m: StatModifier, value: number): string {
  const p = modifierParts(m);
  if (value === 0) return `0${p.pct ? "%" : ""}`;
  const v = p.negate ? -value : value;
  const sign = v >= 0 ? "+" : "−";
  return `${sign}${round1(Math.abs(v))}${p.pct ? "%" : ""}`;
}

/** "+2 base Melee damage" — one modifier as a phrase. */
export function modifierLine(m: StatModifier, value = m.value): string {
  return `${formatModifierValue(m, value)} ${modifierParts(m).label}`;
}

/** "0.5 s" — durations on the card. */
function seconds(ms: number): string {
  return `${round1(ms / 1000)} s`;
}

function lineStunAbilityLine(
  ability: Extract<TalentAbility, { kind: "lineStun" }>,
): string {
  const geo = `${round1(ability.widthWu)} wide, ${round1(ability.lengthWu)} long line behind`;
  if (ability.stunMs === undefined) {
    return `${round1(ability.chancePct)}% chance a Long Second stun hits a ${geo} the target instead`;
  }
  return `${round1(ability.chancePct)}% chance to stun for ${seconds(ability.stunMs)} · also stuns a ${geo}`;
}

/** One runtime behaviour as a short line; a description, never advice. */
export function abilityLine(ability: TalentAbility): string {
  switch (ability.kind) {
    case "wideArcStacks":
      return `+${round1(ability.pctPerStack)}% melee damage per enemy hit · ${ability.maxStacks} max`;
    case "sweepingStrikes":
      return `${round1(ability.chancePct)}% chance to also strike an enemy in reach`;
    case "riposte":
      return `A hit taken opens ${seconds(ability.windowMs)} to answer with a ${seconds(ability.stunMs)} stun${ability.damagePct ? ` and ${round1(ability.damagePct)}% weapon damage` : ""} · ${seconds(ability.cooldownMs)} cooldown`;
    case "riposteWard":
      return `${seconds(ability.invulnMs)} invulnerable when the answer lands`;
    case "hangOn":
      return `Lifesteal rises to ×${round1(ability.maxMultiplier)} at low health`;
    case "heavyBlow":
      return `${round1(ability.chancePct)}% chance for a heavy blow at +${round1((ability.multiplier - 1) * 100)}%`;
    case "flurryStacks":
      return `+${round1(ability.pctPerStack)}% attack speed per melee hit · ${ability.maxStacks} max`;
    case "crushingBlow":
      return `Heavy blows push ${round1(ability.knockbackPct)}% further and hurt what they throw into`;
    case "momentumStacks":
      return `+${round1(ability.pctPerStack)}% attack speed per kill · ${ability.maxStacks} max`;
    case "bloodthirst":
      return `A kill adds ${ability.hpPerKill} current and max HP for the fight`;
    case "spellEcho":
      return `${round1(ability.chancePct)}% chance a spell repeats at ${round1(ability.powerPct)}% power${ability.chain ? " · echoes can echo" : ""}`;
    case "stillness":
      return `Standing still builds up to +${round1(ability.maxSpellDamagePct)}% spell damage over ${seconds(ability.rampMs)} and up to +${round1(ability.lightningKnockbackPct)}% lightning knockback`;
    case "combustion":
      return `Each spell hit that fails to crit adds +${round1(ability.critChancePct)}% spell crit chance and +${round1(ability.critDamagePct)}% spell crit damage · resets on a spell crit`;
    case "frostBrittle":
      return `Frost spells make enemies Brittle for ${seconds(ability.ms)}: they take +${round1(ability.pct)}% damage from non-frost sources`;
    case "spellCritBurn":
      return `Spell crits burn for ${round1(ability.pctPerSec)}% of the hit a second until the target dies`;
    case "powderKeg":
      return `A spell crit leaves a keg that detonates after ${seconds(ability.fuseMs)} for ${round1(ability.damage)} damage`;
    case "damageVsControlPct":
      return `+${round1(ability.pct)}% damage to rooted, stunned or slowed enemies`;
    case "critVsControlPct":
      return `+${round1(ability.pct)}% crit chance against rooted or stunned enemies`;
    case "meleeCritChance":
      return `+${round1(ability.pct)}% crit chance with melee weapons`;
    case "critDamageOnMeleeKill":
      return `A melee kill adds +${round1(ability.pctPerStack)}% crit damage for ${seconds(ability.ms)} · ${ability.maxStacks} stacks max`;
    case "meleeCritBleed":
      return `A melee crit makes the target bleed for ${round1(ability.pct)}% of the hit over ${seconds(ability.ms)}`;
    case "meleeHasteOnHit":
      return `A melee hit grants +${round1(ability.attackSpeedPct)}% attack speed and +${round1(ability.moveSpeedPct)}% move speed for ${seconds(ability.ms)}`;
    case "meleeDamageVsControl":
      return `+${round1(ability.pct)}% melee damage to rooted, stunned or slowed enemies`;
    case "meleeCooldownRefund":
      return `A melee hit shortens every cooling spell's cooldown by ${seconds(ability.ms)}`;
    case "meleeDamageVsBurning":
      return `+${round1(ability.pct)}% melee damage to enemies burning with a fire DoT`;
    case "spellDamageInMeleeRange":
      return `+${round1(ability.pct)}% spell damage to enemies in melee reach`;
    case "meleeElementalRider":
      return "Melee hits also deal fire, lightning or shadow damage, at random, worth your spell power bonus";
    case "spellPhysicalRider":
      return `Spells that hit an enemy within melee reach + ${round1(ability.rangeWu)} WU also deal slashing damage worth your physical damage bonus`;
    case "armourPerEnemyInRange":
      return `+${round1(ability.armour)} armour for each enemy within ${round1(ability.rangeWu)} WU`;
    case "armourFromMaxHp":
      return `Armour equal to ${round1(ability.pct)}% of your max HP`;
    case "lifestealFromMaxHp":
      return `Lifesteal equal to ${round1(ability.pct)}% of your max HP`;
    case "allyKillWeaponDamage":
      return `Each ally kill adds +${round1(ability.pctPerKill)}% weapon damage for the rest of the fight · no stack limit`;
    case "meleeKillHealAllies":
      return `Your melee kills heal every ally for ${round1(ability.healPct)}% of its max HP`;
    case "elementSpellBurn":
      return `Fire and shadow spells burn for another ${round1(ability.burnPct)}% of the hit over ${seconds(ability.burnMs)}; a death in that window explodes for ${round1(ability.explodePct)}% of the hit in ${round1(ability.radiusWu)} WU as shadow damage`;
    case "controlDuration":
      return `Control effects last ${round1(ability.pct)}% longer`;
    case "critMoveSpeed":
      return `A melee crit grants ${round1(ability.meleePct)}% move speed for ${seconds(ability.ms)}, and a direct hit spell crit does the same on its own window; the two stack`;
    case "critHaste":
      return `A critical hit grants +${round1(ability.attackSpeedPct)}% attack speed and +${round1(ability.moveSpeedPct)}% move speed for ${seconds(ability.ms)}`;
    case "loadedDeck":
      return `Each kill loads a card: +${round1(ability.chancePct)}% crit chance and +${round1(ability.damagePct)}% crit damage for the night, up to ${ability.maxStacks} cards · a full deck adds +${round1(ability.fullDeckCritChancePct)}% crit chance · each hit you take discards a card, which ends the full-deck bonus until the deck is full again`;
    case "frostCritDamage":
      return `Crit damage equal to ${round1(ability.pctOfFrost)}% of your frost damage bonus`;
    case "controlCrit":
      return "Every control effect rolls your spell crit chance on its own, talent crit bonuses included; a crit control lasts longer by your crit damage";
    case "lowHpNova":
      return `Once a night when health reaches ${round1(ability.hpPct)}%: ${spellLabel(ability.spellId)} at ${round1(ability.radiusMult)}× radius, for free`;
    case "spellCritChance":
      return `+${round1(ability.pct)}% spell crit chance`;
    case "spellCritDamage": {
      // A per-kill rank carries no flat value, so it prints only that clause.
      const flat =
        ability.pct > 0 ? `+${round1(ability.pct)}% spell crit damage` : "";
      const perKill =
        ability.pctPerKill > 0
          ? `+${round1(ability.pctPerKill)}% ${
              ability.pct > 0 ? "more" : "spell crit damage"
            } for each kill this night`
          : "";
      return [flat, perKill].filter(Boolean).join(" · ");
    }
    case "coinHeadsFreeSpell":
      return `Flipping heads casts ${spellLabel(ability.spellId)} for free, without its cooldown`;
    case "lowHpFreeCasts":
      return `Once a night below ${round1(ability.hpPct)}% HP: ${spellLabel(ability.spellId)} casts ${ability.casts} times, ${seconds(ability.intervalMs)} apart, for free`;
    case "empoweredBomb":
      return `Every ${seconds(ability.cooldownMs)} the next bomb deals ${round1(ability.multiplier * 100)}% damage`;
    case "rewind":
      return `A lethal blow is refused once a night: the last ${seconds(ability.windowMs)} of health comes back, then ${seconds(ability.wardMs)} of ward`;
    case "refuseDeath":
      return `The first lethal blow of the night leaves you at ${round1(ability.hpFloor)} HP with ${seconds(ability.wardMs)} of ward`;
    case "holdTheLine":
      return `+1 flat reduction every ${seconds(ability.stepMs)} planted (to +${ability.maxSteps}); one step decays every ${seconds(ability.decayMs)} moving`;
    case "lowHpReduction":
      return `+${round1(ability.maxBonus)} flat reduction as health falls from ${round1(ability.fromHpPct)}% to 0`;
    case "gritStacks":
      return `A hit taken adds +${round1(ability.perStack)} flat reduction to +${ability.maxStacks} stacks, held ${seconds(ability.holdMs)}`;
    case "cornered":
      return `Below ${round1(ability.hpPct)}% HP: +${round1(ability.damagePct)}% damage and +${round1(ability.flatReduction)} flat reduction`;
    case "armourStacks":
      return `A hit taken adds +${round1(ability.armourPerRank)} armour for ${seconds(ability.ms)}, to +${ability.maxStacks} stacks (+${round1(ability.armourPerRank * ability.maxStacks)} armour at full), each hit refreshing it`;
    case "windHeal":
      return `At ${round1(ability.hpPct)}% HP, heal ${round1(ability.healPct)}% of max HP over ${seconds(ability.ms)}`;
    case "healingReceived":
      return `+${round1(ability.pct)}% healing received from every source`;
    case "slashingArmour":
      return `+${round1(ability.armour)} armour while the melee weapon slashes`;
    case "outOfCombatRegen":
      return `+${round1(ability.hpPctPerSec)}% max HP a second once unhit for ${seconds(ability.delayMs)}`;
    case "mailRangedGuard":
      return `Ranged hits deal ${round1(ability.reductionPct)}% less while every armour slot is mail`;
    case "critIgnore":
      return `${round1(ability.chancePct)}% chance to ignore an enemy crit`;
    case "thunderousRebuke":
      return `Every ${ability.hits} hits taken: a lightning shockwave for ${round1(ability.weaponDamagePct)}% weapon damage plus ${round1(ability.maxHpPct)}% of max HP, knocking back ${round1(ability.knockbackWu)} WU`;
    case "lowHpMeleeDamage":
      return `+${round1(ability.maxBonusPct)}% melee damage, rising from ${round1(ability.fromHpPct)}% HP to 0`;
    case "nineLives":
      return `At 1 HP, ignore death and the next ${ability.hits} hits taken`;
    case "channelGuard":
      return `Takes ${round1((1 - ability.damageTakenMult) * 100)}% less damage after mitigation while channelling a spell`;
    case "castGuard":
      return `${round1(ability.pctPerRank)}% damage reduction after mitigation during the cast windup of a spell`;
    case "stillField":
      return `Standing still for ${seconds(ability.stillMs)} multiplies your flat damage reduction by ${round1(ability.multiplier)}`;
    case "timeStop":
      return `Every ${seconds(ability.cooldownMs)} nearby enemies and their shots stop for ${seconds(ability.stunMs)}`;
    case "movingSpeed":
      return `+${round1(ability.minPct)}–${round1(ability.maxPct)}% move speed while moving · max after ${seconds(ability.rampMs)}`;
    case "cooldownReset":
      return `Every ${seconds(ability.cooldownMs)} every spell cooldown resets`;
    case "enemyPhase":
      return "You pass through enemies";
    case "dodgeHit":
      return `${round1(ability.chancePct)}% chance a hit deals no damage`;
    case "reflectIgnoredHit":
      return `A hit ignored this way is thrown back at its attacker, scaled by spell power, with ${seconds(ability.stunMs)} stun`;
    case "stunDurationDouble":
      return `${round1(ability.chancePct)}% chance a stun lasts ×${round1(ability.multiplier)} as long`;
    case "slowTrail":
      return `Moving leaves a trail that slows enemies ${round1(ability.slowPct)}% for ${seconds(ability.lifeMs)}`;
    case "slowStrength":
      return `+${round1(ability.pctPerRank)}% slow strength · +${round1(ability.aoeRadiusPct)}% frost spell range and radius`;
    case "lineStun":
      return lineStunAbilityLine(ability);
    case "critReroll":
      return `+${round1(ability.chancePct)}% chance a failed crit roll is taken again`;
    case "wildcard":
      return `+${round1(ability.chancePct)}% chance a failed crit still flips the coin`;
    case "coinFlip":
      return `${round1(ability.winChancePct)}% heads: the coin pays crit chance × crit damage ÷ 50 for ${seconds(ability.payoutMs)}, and cuts the same on a loss`;
    case "coinBias":
      return `The coin lands heads ${round1(ability.chancePct)}% more often`;
    case "coinDouble":
      return `The coin's payout and cut are ×${round1(ability.multiplier)}`;
    case "coinGold":
      return `A won flip banks ${ability.gold} gold, paid only if the night is won`;
    case "coinHeadsHaste":
      return `While the coin is heads: +${round1(ability.attackSpeedPct)}% attack speed, +${round1(ability.moveSpeedPct)}% move speed`;
    case "sureCrit":
      return `One hit in every ${ability.hits} is a guaranteed crit`;
    case "critWeaponDamage":
      return `+${round1(ability.damage)} weapon damage for every ${round1(ability.perCritPct)}% crit chance`;
    case "snakeEyes":
      return `An enemy crit rolls your crit chance · a success takes no damage`;
    case "luckySeven":
      return `Every ${ability.every}th crit deals +${round1(ability.pctByRank[0] ?? 0)}% crit damage`;
    case "critDamageAtLowHp":
      return `Up to +${round1(ability.maxPct)}% crit damage as health falls from 50% to 0`;
    case "doubleCrit":
      return `Roll crit twice: a double crit deals +${round1(ability.bonusPct)}% of the crit's damage`;
    case "fateRoll":
      return `Every hit taken rolls your crit chance · a crit halves it, and a lethal crit leaves you at 1 HP with ${seconds(ability.wardMs)} of ward`;
    case "risenZombie":
      return `Raises ${ability.count === 1 ? "a zombie" : `${ability.count} zombies`} at the start of the night`;
    case "risenWraith":
      return `Raises ${ability.count === 1 ? "a wraith" : `${ability.count} wraiths`} at the start of the night${ability.lifeStealPct ? ` · +${round1(ability.lifeStealPct)}% wraith lifesteal` : ""}`;
    case "zombieRevive":
      return `${ability.kills} kills recharge a zombie · ally killing blows count ${ability.allyKillsCount}`;
    case "allyOnHitSlow":
      return `For ${seconds(ability.windowMs)} after you cast a frost spell, melee allies' hits slow ${round1(ability.slowPct)}% for ${seconds(ability.ms)}`;
    case "spellVampOnAllyHit":
      return `Each ally hit grants ${round1(ability.pct)}% spell vamp for ${seconds(ability.ms)} · each ally grants it separately`;
    case "summonMaxHp":
      return `+${ability.hp} max HP for every ally summoned this fight`;
    case "chorusSpeed":
      return `+${round1(ability.pctPerAlly)}% attack speed per ally currently summoned`;
    case "frostShadowRider":
      return `Frost spells deal ${round1(ability.pct)}% additional shadow damage`;
    case "boneWall":
      return `When an ally dies, a bone wall rises where it fell for ${seconds(ability.ms)} with ${round1(ability.hp)} HP; it blocks enemies and absorbs hits · an enemy that touches or hits the wall takes ${round1(ability.damage)} damage, is slowed ${round1(ability.slowPct)}% and takes ${round1(ability.cursePct)}% more damage from a curse for ${seconds(ability.debuffMs)}`;
    case "gravePact":
      return `An ally's death heals ${round1(ability.healPct)}% of your max HP over ${seconds(ability.ms)} and halves damage taken for that time`;
    case "deathlessShadowform":
      return `Shadowform lasts ${seconds(ability.durationMs)}; while it is up it grants +${round1(ability.shadowDamagePct)}% shadow damage and +${round1(ability.moveSpeedPct)}% move speed · each spell cast also throws a fireball at the nearest enemy and a shadow bolt at the second nearest`;
    case "allyDamageHeal":
      return `You heal for ${round1(ability.healPct)}% of the damage your wraiths deal`;
    case "allySlowAura":
      return `Allies slow enemies within ${round1(ability.radiusWu)} WU by ${round1(ability.slowPct)}%`;
    case "coinHeadsSpellVamp":
      return `+${round1(ability.pct)}% spell vamp while the coin is heads`;
    case "lowHpSpellVamp":
      return `Up to +${round1(ability.maxPct)}% spell vamp as health falls from ${round1(ability.fromHpPct)}% to 0`;
    case "allyCrit":
      return `Allies gain +${round1(ability.chancePct)}% crit chance and +${round1(ability.damagePct)}% crit damage`;
    case "summonedMaxHp":
      return `+${round1(ability.pctPerAlly)}% max HP for each ally currently summoned`;
  }
}

/** Every modifier, proc and behaviour of an effect as short lines. */
export function effectLines(effect: TalentEffect): string[] {
  const lines = effect.modifiers.map((m) => modifierLine(m));
  for (const p of effect.procs) lines.push(procLabel(p));
  for (const a of effect.abilities ?? []) lines.push(abilityLine(a));
  return lines;
}

/**
 * A node's effects as the card shows them, resolved at the saved rank the same
 * way the runtime reads it, so raising a rank changes the numbers on the card.
 * Rank 0 (not learned yet) reads as one rank.
 */
export function nodeEffectLines(loc: TalentLocation, rank = 0): string[] {
  const effect = nodeEffectAt(loc.node, rank);
  const procs = effect.procs.map((p) => kairosSlowStunHitScope(loc.tree.id, p));
  return effectLines({ ...effect, procs });
}

/** "RANK 2 / 3". */
export function rankLabel(talents: SaveTalents, loc: TalentLocation): string {
  return `RANK ${talentRank(talents, loc.node.id)} / ${loc.node.maxRank}`;
}

/**
 * Strip line for the next locked station. The cost is how many more vigils
 * anywhere open it. Every station open reads as `ALL OPEN`.
 */
export function nextStationStrip(
  catalog: TalentCatalog,
  talents: SaveTalents,
): string {
  const spent = pointsSpent(talents);
  for (let i = 0; i < catalog.config.rowGates.length; i++) {
    const need = rowGate(catalog, i + 1);
    if (spent < need) {
      return `${need - spent} TO OPEN STATION ${romanNumeral(i + 1)}`;
    }
  }
  return "ALL OPEN";
}

/** "ATTUNED 2/3" — the free tier for depth in one tree. */
export function attunementLabel(
  tier: number,
  maxTier = ATTUNEMENT_TIERS,
): string {
  return `ATTUNED ${tier}/${maxTier}`;
}

/** "STATION V · CAPSTONE" tag above a node's name. */
export function nodeTag(catalog: TalentCatalog, loc: TalentLocation): string {
  const top = loc.node.station === catalog.config.rowGates.length;
  return top
    ? `STATION ${romanNumeral(loc.node.station)} · CAPSTONE`
    : `STATION ${romanNumeral(loc.node.station)}`;
}

/** Trimmed lock copy: the reason only, never a justification. */
export function lockLine(
  catalog: TalentCatalog,
  talents: SaveTalents,
  loc: TalentLocation,
): string {
  if (talentRank(talents, loc.node.id) >= loc.node.maxRank) return "";
  return lockReason(catalog, talents, loc) ?? "";
}

/**
 * The chain a node still waits on, with each prerequisite's rank against the
 * rank it needs: "Needs Fifth Wind 1/1". Survivor's station V is a five-node
 * wind chain into Nine Lives, so the price of the capstone should read on the
 * card before the points are spent, not only as a lock reason. A chain already
 * met prints nothing: a requirement met is not a requirement.
 */
export function requirementLine(
  catalog: TalentCatalog,
  talents: SaveTalents,
  loc: TalentLocation,
): string {
  const reqs = loc.node.requires;
  if (reqs.length === 0) return "";
  const nodes = catalog.trees.flatMap((tree) => tree.nodes);
  const parts = reqs.map((req) => {
    const node = nodes.find((n) => n.id === req.node);
    const name = node?.name ?? req.node;
    const fraction =
      node === undefined
        ? `${Math.min(talentRank(talents, req.node), req.minRank)}/${req.minRank}`
        : requirementRankFraction(
            node,
            req.minRank,
            talentRank(talents, req.node),
          );
    return `${name} ${fraction}`;
  });
  const unmet = reqs.some((req) => talentRank(talents, req.node) < req.minRank);
  return unmet ? `Needs ${parts.join(" · ")}` : "";
}

/** "PACT · BLADE + HEX". */
export function pactTag(catalog: TalentCatalog, pact: TalentPactDef): string {
  const names = pact.trees.map(
    (id) => catalog.trees.find((t) => t.id === id)?.name ?? id,
  );
  return `PACT · ${names.join(" + ").toUpperCase()}`;
}

/** "RANK 2 / 3" for a pact. */
export function pactRankLabel(
  catalog: TalentCatalog,
  talents: SaveTalents,
  pact: TalentPactDef,
): string {
  return `RANK ${pactRank(catalog, talents, pact)} / ${pact.ranks.length}`;
}

/** One gate line per rank: "R1 · 4 EACH · EARNED" or "R2 · 8 EACH · 3 + 1 TO GO". */
export function pactGateLines(
  catalog: TalentCatalog,
  talents: SaveTalents,
  pact: TalentPactDef,
): string[] {
  const [a, b] = pact.trees;
  const treeA = catalog.trees.find((t) => t.id === a);
  const treeB = catalog.trees.find((t) => t.id === b);
  const spentA = treeA ? treePointsSpent(talents, treeA) : 0;
  const spentB = treeB ? treePointsSpent(talents, treeB) : 0;
  return catalog.config.pactGates.map((gate, i) => {
    if (spentA >= gate && spentB >= gate) {
      return `R${i + 1} · ${gate} EACH · EARNED`;
    }
    // Vigils still missing in each tree, so a near pact reads as a target.
    const needA = Math.max(0, gate - spentA);
    const needB = Math.max(0, gate - spentB);
    return `R${i + 1} · ${gate} EACH · ${needA} + ${needB} TO GO`;
  });
}
