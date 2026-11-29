import { FLAT_STAT_LABELS, procLabel, spellLabel } from "../gear/gearText";
import type { StatModifier } from "../gear/gearTypes";
import {
  attunementThreshold,
  attunementTier,
  lockReason,
  pactRank,
  talentRank,
  treePointsSpent,
  type TalentLocation,
} from "./talentLogic";
import {
  ATTUNEMENT_TIERS,
  type SaveTalents,
  type TalentAbility,
  type TalentCatalog,
  type TalentEffect,
  type TalentPactDef,
  type TalentTreeDef,
} from "./talentTypes";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];

export function stationNumeral(station: number): string {
  return ROMAN[station - 1] ?? String(station);
}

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
  if (m.stat === "spellDamagePct") {
    return {
      label: `${spellLabel(m.spell)} damage`,
      pct: true,
      negate: false,
    };
  }
  if (m.stat === "spellCooldownPct") {
    return {
      label: `${spellLabel(m.spell)} cooldown`,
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

/** "+2 Melee damage" — one modifier as a phrase. */
export function modifierLine(m: StatModifier, value = m.value): string {
  return `${formatModifierValue(m, value)} ${modifierParts(m).label}`;
}

/** "0.5 s" — durations on the card. */
function seconds(ms: number): string {
  return `${round1(ms / 1000)} s`;
}

/** One runtime behaviour as a short line; a description, never advice. */
export function abilityLine(ability: TalentAbility): string {
  switch (ability.kind) {
    case "wideArcStacks":
      return `+${round1(ability.pctPerStack)}% melee damage per enemy hit · ${ability.maxStacks} max`;
    case "sweepingStrikes":
      return `${round1(ability.chancePct)}% chance to also strike an enemy in reach`;
    case "riposte":
      return `A hit taken opens ${seconds(ability.windowMs)} to answer with a ${seconds(ability.stunMs)} stun · ${seconds(ability.cooldownMs)} cooldown`;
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
      return `Each hit that fails to crit adds +${round1(ability.critChancePct)}% crit chance and +${round1(ability.critDamagePct)}% crit damage · resets on a crit`;
    case "spellCritBurn":
      return `Spell crits burn for ${round1(ability.dps)} damage a second until the target dies`;
    case "powderKeg":
      return `A crit leaves a keg that detonates after ${seconds(ability.fuseMs)} for ${round1(ability.damage)} damage`;
    case "damageVsControlPct":
      return `+${round1(ability.pct)}% damage to rooted, stunned or slowed enemies`;
    case "critVsControlPct":
      return `+${round1(ability.pct)}% crit chance against rooted or stunned enemies`;
    case "empoweredBomb":
      return `Every ${seconds(ability.cooldownMs)} the next bomb deals ${round1(ability.multiplier * 100)}% damage`;
    case "rewind":
      return `A lethal blow is refused once a night: the last ${seconds(ability.windowMs)} of health comes back, then ${seconds(ability.wardMs)} of ward`;
    case "refuseDeath":
      return `The first lethal blow of the night leaves you at ${round1(ability.hpFloor)} HP with ${seconds(ability.wardMs)} of ward`;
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
      return `Moving leaves a trail that slows enemies ${round1(ability.slowPct)}% for ${seconds(ability.ms)}`;
    case "slowStrength":
      return `+${round1(ability.pctPerRank)}% slow strength · +${round1(ability.aoeRadiusPct)}% slowing area radius`;
    case "lineStun":
      return `${round1(ability.chancePct)}% chance to stun for ${seconds(ability.stunMs)} · also stuns a ${round1(ability.widthWu)} wide, ${round1(ability.lengthWu)} long line behind`;
  }
}

/** Every modifier, proc and behaviour of an effect as short lines. */
export function effectLines(effect: TalentEffect): string[] {
  const lines = effect.modifiers.map((m) => modifierLine(m));
  for (const p of effect.procs) lines.push(procLabel(p));
  for (const a of effect.abilities ?? []) lines.push(abilityLine(a));
  return lines;
}

/** One rank of a node as the card shows it. */
export function nodeEffectLines(loc: TalentLocation): string[] {
  return effectLines(loc.node.perRank);
}

/** "RANK 2 / 3". */
export function rankLabel(talents: SaveTalents, loc: TalentLocation): string {
  return `RANK ${talentRank(talents, loc.node.id)} / ${loc.node.maxRank}`;
}

/** "ATTUNED 2/3" — the free tier for depth in one tree. */
export function attunementLabel(
  tier: number,
  maxTier = ATTUNEMENT_TIERS,
): string {
  return `ATTUNED ${tier}/${maxTier}`;
}

/** Progress to the next attunement tier, or null once the tree is maxed. */
export function nextRankProgress(
  catalog: TalentCatalog,
  talents: SaveTalents,
  tree: TalentTreeDef,
): { have: number; need: number; tier: number } | null {
  const tier = attunementTier(catalog, talents, tree);
  if (tier >= ATTUNEMENT_TIERS) return null;
  return {
    have: treePointsSpent(talents, tree),
    need: attunementThreshold(catalog, tier + 1),
    tier: tier + 1,
  };
}

/** "NEXT RANK · 7/8"; empty when there is nothing left to reach. */
export function nextRankLine(
  catalog: TalentCatalog,
  talents: SaveTalents,
  tree: TalentTreeDef,
): string {
  const p = nextRankProgress(catalog, talents, tree);
  return p ? `NEXT RANK · ${p.have}/${p.need}` : "";
}

/** "STATION V · CAPSTONE" tag above a node's name. */
export function nodeTag(catalog: TalentCatalog, loc: TalentLocation): string {
  const top = loc.node.station === catalog.config.rowGates.length;
  return top
    ? `STATION ${stationNumeral(loc.node.station)} · CAPSTONE`
    : `STATION ${stationNumeral(loc.node.station)}`;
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

/** One gate line per rank: "R1 · 3 EACH · EARNED". */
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
  const rank = pactRank(catalog, talents, pact);
  return catalog.config.pactGates.map((gate, i) => {
    const earned = spentA >= gate && spentB >= gate;
    const suffix = earned ? " · EARNED" : "";
    return `R${i + 1} · ${gate} EACH${suffix}${i < rank ? "" : ""}`;
  });
}
