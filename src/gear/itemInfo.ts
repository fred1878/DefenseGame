/**
 * Expanded, under-the-hood item card: every value the data files and the roll
 * produced, including the affix roll range and the raw number, for the panel's
 * "i" button. Pure text view model (no Phaser), so it is cheap to build for a
 * whole shelf of shop cards.
 */
import { damageTypeLabel } from "../combat/rules/damageTypes";
import { SPELL_POOL_SCHOOL_LABEL } from "../content/spellPoolSchools";
import type { DamageType } from "../combat/rules/DamageSystem";
import { affixRollBand, affixRollPercent } from "./affixQuality";
import {
  activeAbilityLabel,
  baseTypeLabel,
  displayItemLevel,
  FLAT_STAT_LABELS,
  itemTypeLabel,
  mechanicLabel,
  modifierLabel,
  procLabel,
  rampLabel,
  riderLabel,
  round2,
  splitDetailLabel,
  spellLabel,
  traitEffectSummary,
} from "./gearText";
import { affixDisplayName, equipSlotsForType } from "./itemGen";
import { affixRollRange, type ResolvedItem } from "./itemStats";
import type {
  AffixDef,
  AffixEffect,
  AffixSplitEffect,
  GearCatalog,
  GearMechanic,
  ItemType,
  RarityId,
  RolledAffix,
  StatModifier,
} from "./gearTypes";
import { traitGenerationEffects } from "./traits";
import { traitHasRuntimeEffect } from "./traitSmith";

export type ItemInfoField = { label: string; value: string };
export type ItemInfoSection = { title: string; fields: ItemInfoField[] };
export type ItemInfoView = {
  title: string;
  subtitle: string;
  /** Item rarity colour, used for the title. */
  color: string;
  sections: ItemInfoSection[];
};

export type ItemInfoOptions = {
  /** Shown as the item's sell value when the loot config is available. */
  sellBackPct?: number;
};

const GROUPS: Record<ItemType, readonly string[]> = {
  meleeWeapon: ["Weapon", "Melee"],
  rangedWeapon: ["Weapon", "Ranged"],
  helm: ["Armour", "Head"],
  chest: ["Armour", "Torso"],
  hands: ["Armour", "Hands"],
  legs: ["Armour", "Legs"],
  boots: ["Armour", "Feet"],
  ring: ["Jewellery", "Ring"],
  trinket: ["Jewellery", "Trinket"],
};

const num = (v: number) => String(round2(v));
const list = (values: readonly string[]) =>
  values.length ? values.join(", ") : "—";

/** Modifier key as it reads in the data files (`elementDamagePct:fire`). */
function statKey(m: StatModifier): string {
  if (m.stat === "elementDamagePct") return `${m.stat}:${m.element}`;
  if (m.stat === "classDamagePct") return `${m.stat}:${m.class}`;
  if (m.stat === "spellCooldownPct" && "school" in m) {
    return `${m.stat}:${m.school}`;
  }
  if (m.stat === "spellDamagePct" || m.stat === "spellCooldownPct") {
    return `${m.stat}:${m.spell}`;
  }
  return m.stat;
}

/** The unit a modifier is authored in, taken from the shared stat table. */
function statUnit(m: StatModifier): string {
  if (m.stat === "elementDamagePct") return "%";
  if (m.stat === "classDamagePct") return "%";
  if (m.stat === "spellDamagePct" || m.stat === "spellCooldownPct") return "%";
  return FLAT_STAT_LABELS[m.stat].pct ? "%" : "";
}

/** A fixed number, or a rolled band read as `min–max`. */
function paramText(value: unknown): string {
  if (typeof value === "number") return num(value);
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "min" in value && "max" in value) {
    const band = value as { min: number; max: number };
    return `${num(band.min)}–${num(band.max)}`;
  }
  return String(value);
}

/** Conversion / gain template: what moves or copies into which element. */
function splitText(effect: AffixSplitEffect): string {
  const parts = [`split: ${effect.split}`, `${effect.from} → ${effect.to}`];
  if (effect.split === "convert") return parts.join(" · ");
  parts.push(effect.scope);
  if (effect.splashPct !== undefined) {
    parts.push(`splash ${num(effect.splashPct)}%`);
  }
  if (effect.radiusWu !== undefined) parts.push(`@${num(effect.radiusWu)}`);
  return parts.join(" · ");
}

/** Plain description of an affix template (`stat: armour`, `proc: dot fire`). */
function effectText(effect: AffixEffect): string {
  if ("split" in effect) return splitText(effect);
  if ("mechanic" in effect) {
    const m = effect.mechanic;
    const rest = Object.entries(m)
      .filter(([k]) => k !== "kind")
      .map(([k, v]) => `${k}: ${paramText(v)}`)
      .join(" · ");
    return [`mechanic: ${m.kind}`, rest].filter(Boolean).join(" · ");
  }
  if ("proc" in effect) {
    const parts = [
      `proc: ${effect.proc}`,
      `${paramText(effect.chancePct)}% chance`,
    ];
    if (effect.proc === "dot") parts.push(damageTypeLabel(effect.damageType));
    if ("ms" in effect) parts.push(`${paramText(effect.ms)} ms`);
    return parts.join(" · ");
  }
  if (effect.stat === "elementDamagePct") {
    return `stat: ${effect.stat}:${effect.element}`;
  }
  if (effect.stat === "classDamagePct") {
    return `stat: ${effect.stat}:${effect.class}`;
  }
  if (effect.stat === "spellDamagePct") {
    return `stat: ${effect.stat} · ${effect.spells.join(", ")}`;
  }
  if (effect.stat === "spellCooldownPct") {
    return `stat: ${effect.stat} · ${effect.schools.join(", ")}`;
  }
  return `stat: ${effect.stat}`;
}

function mechanicText(m: GearMechanic): string {
  return Object.entries(m)
    .filter(([k]) => k !== "kind")
    .map(([k, v]) => `${k}: ${typeof v === "number" ? num(v) : String(v)}`)
    .join(" · ");
}

/** Every element flavour the item can deal or boost (explicit only). */
function elementList(r: ResolvedItem): string[] {
  const damageTypes = new Set<DamageType>();
  for (const m of r.modifiers) {
    if (m.stat === "elementDamagePct") damageTypes.add(m.element);
  }
  for (const p of r.procs) {
    if (p.kind === "dot") damageTypes.add(p.damageType);
    if (p.kind === "slow") damageTypes.add("frost");
  }
  return [...damageTypes].sort();
}

/** Runtime-derived tags (what the item *is*, not just how it reads). */
function tagList(catalog: GearCatalog, r: ResolvedItem): string[] {
  const tags = new Set<string>();
  const weapon = r.base.melee ?? r.base.ranged;
  if (r.base.melee) tags.add("melee");
  if (r.base.ranged) tags.add("ranged");
  if (weapon?.style) tags.add(weapon.style);
  if (r.unique) tags.add("unique");
  if (r.implicit) tags.add("implicit");
  for (const trait of r.item.traits ?? []) tags.add(`trait:${trait}`);
  for (const m of r.mechanics) tags.add(`mechanic:${m.kind}`);
  if (r.active) tags.add(`active:${r.active.id}`);
  for (const p of r.procs) tags.add(`proc:${p.kind}`);
  for (const a of r.affixes) {
    const def = catalog.affixes[a.id];
    if (def) tags.add(def.position);
    if (!a.roll) tags.add("legacy-roll");
  }
  if (r.perfectAffixRolls > 0) tags.add("perfect-roll");
  return [...tags].sort();
}

/** Base + unique + rolled stat modifiers, each with its raw gameplay number. */
/** Where one resolved modifier came from, for its `(source)` suffix. */
function modifierSource(r: ResolvedItem, index: number): string {
  if (index >= r.baseModifierCount) return "rolled";
  if (index === 0 && r.implicit) return "implicit";
  const traitStart = r.baseModifierCount - r.traitModifierCount;
  if (index < traitStart) return r.unique ? "base+unique" : "base";
  let offset = index - traitStart;
  for (const trait of r.traits) {
    const count = trait.effects.modifiers?.length ?? 0;
    if (offset < count) return `trait:${trait.id}`;
    offset -= count;
  }
  return "trait";
}

/** One section per trait: why it rolled, what it does, and whether it is imprintable. */
function traitSections(r: ResolvedItem): ItemInfoSection[] {
  return r.traits.map((trait) => ({
    title: `Trait · ${trait.label}`,
    fields: [
      { label: "id", value: trait.id },
      {
        label: "min rarity / weight",
        value: `${trait.minRarity} · ${num(trait.weight)}`,
      },
      {
        label: "stackable / group",
        value: `${trait.stackable ? "yes" : "no"} · ${trait.exclusiveGroup ?? "—"}`,
      },
      {
        label: "learnable / points",
        value: `${trait.learnable ? "yes" : "no"} · ${num(trait.pricePoints)}`,
      },
      {
        label: "runtime",
        value: traitHasRuntimeEffect(trait)
          ? "yes"
          : "no (roll-time only, not imprintable)",
      },
      { label: "effects", value: traitEffectSummary(trait) || "—" },
    ],
  }));
}

function gameplayFields(r: ResolvedItem): ItemInfoField[] {
  const fields: ItemInfoField[] = [];
  r.modifiers.forEach((m, i) => {
    const source = modifierSource(r, i);
    fields.push({
      label: statKey(m),
      value: `${num(m.value)}${statUnit(m)} (${source}) · ${modifierLabel(m)}`,
    });
  });
  for (const p of r.procs) {
    const power =
      p.kind === "dot"
        ? `${num(p.dps)} dps`
        : p.kind === "slow"
          ? `${num(p.slowPct)}% slow`
          : `${num(p.ms)} ms stun`;
    fields.push({
      label: `proc:${p.kind}${p.kind === "dot" ? `:${p.damageType}` : ""}`,
      value: `${num(p.chancePct)}% · ${power} · ${num(p.ms)} ms · ${procLabel(p)}`,
    });
  }
  for (const m of r.mechanics) {
    fields.push({
      label: `mechanic:${m.kind}`,
      value: `${mechanicText(m)} · ${mechanicLabel(m)}`,
    });
  }
  for (const s of r.splits) {
    fields.push({
      label: `${s.kind}:${s.to}`,
      value: `${num(s.pct)}% · ${splitDetailLabel(s)}`,
    });
  }
  for (const rider of r.riders) {
    fields.push({
      label: `rider:${rider.condition}`,
      value: riderLabel(rider),
    });
  }
  for (const ramp of r.ramps) {
    fields.push({
      label: `ramp:${ramp.source}`,
      value: rampLabel(ramp),
    });
  }
  if (r.active) {
    fields.push({
      label: `active:${r.active.id}`,
      value: activeAbilityLabel(r.active),
    });
  }
  return fields;
}

/** Weapon profile as exact authored numbers (ms, wu, degrees). */
function weaponFields(r: ResolvedItem): ItemInfoField[] {
  const m = r.base.melee;
  if (m) {
    return [
      { label: "melee.style", value: m.style },
      { label: "melee.damage", value: num(m.damage) },
      {
        label: "windup / active / recovery",
        value: `${num(m.windupMs)} / ${num(m.activeMs)} / ${num(m.recoveryMs)} ms`,
      },
      { label: "melee.rangeWu", value: num(m.rangeWu) },
      { label: "melee.arcDeg", value: `${num(m.arcDeg)}°` },
      { label: "melee.knockbackWu", value: num(m.knockbackWu) },
    ];
  }
  const g = r.base.ranged;
  if (g) {
    return [
      { label: "ranged.style", value: g.style },
      { label: "ranged.damage", value: num(g.damage) },
      {
        label: "windup / active / recovery",
        value: `${num(g.windupMs)} / ${num(g.activeMs)} / ${num(g.recoveryMs)} ms`,
      },
      { label: "ranged.rangeWu", value: num(g.rangeWu) },
      { label: "ranged.projectileSpeedWu", value: num(g.projectileSpeedWu) },
      { label: "ranged.knockbackWu", value: num(g.knockbackWu) },
      { label: "projectile", value: g.projectile },
      ...(g.projectileTint !== undefined
        ? [
            {
              label: "projectileTint",
              value: `0x${g.projectileTint.toString(16)}`,
            },
          ]
        : []),
    ];
  }
  return [];
}

/** The school or spell a roll was keyed to, when the affix names one. */
function keyedRollField(rolled: RolledAffix): ItemInfoField | undefined {
  if (rolled.school) {
    return {
      label: "school",
      value: SPELL_POOL_SCHOOL_LABEL[rolled.school],
    };
  }
  if (!rolled.spell) return undefined;
  return {
    label: "spell",
    value: `${spellLabel(rolled.spell)} (${rolled.spell})`,
  };
}

/** One section per rolled affix: the range, the raw draw and the band. */
function affixSections(
  catalog: GearCatalog,
  r: ResolvedItem,
): ItemInfoSection[] {
  return r.affixes.map((rolled, i) => {
    const def: AffixDef | undefined = catalog.affixes[rolled.id];
    const range = affixRollRange(catalog, r.item.itemLevel, rolled);
    const fields: ItemInfoField[] = [
      { label: "id", value: rolled.id },
      { label: "label", value: def?.label ?? "—" },
      {
        label: "position / weight",
        value: def ? `${def.position} · ${num(def.weight)}` : "—",
      },
      {
        label: "pool / trigger",
        value: def ? `${def.pool} · ${def.trigger}` : "—",
      },
      {
        label: "types",
        value: def ? list(def.types.map(itemTypeLabel)) : "—",
      },
      {
        label: "tier",
        value: range
          ? `min ilvl ${range.tier ?? "?"} · range ${num(range.min)}–${num(range.max)}`
          : "—",
      },
      {
        label: "rolled (raw → stored)",
        value: rolled.roll
          ? `${num(rolled.roll.raw)} → ${num(rolled.value)}`
          : `${num(rolled.value)} (no saved roll)`,
      },
    ];
    if (range) {
      const pct = affixRollPercent(
        rolled.roll?.raw ?? rolled.value,
        range.min,
        range.max,
      );
      fields.push({
        label: "quality",
        value: `${round2(pct)}% · ${affixRollBand(rolled.roll?.raw ?? rolled.value, range.min, range.max)}`,
      });
    }
    if (def) fields.push({ label: "effect", value: effectText(def.effect) });
    const keyed = keyedRollField(rolled);
    if (keyed) fields.push(keyed);
    return {
      title: `Roll #${i + 1} · ${affixDisplayName(def, rolled)}`,
      fields,
    };
  });
}

/** Everything the expanded info card shows for one item. */
export function itemInfoView(
  catalog: GearCatalog,
  r: ResolvedItem,
  opts: ItemInfoOptions = {},
): ItemInfoView {
  const rarity = r.rarity;
  const uniqueChance =
    r.item.rarity === "common"
      ? 0
      : catalog.uniqueChanceByRarity[
          r.item.rarity as Exclude<RarityId, "common">
        ];
  const sell =
    opts.sellBackPct === undefined
      ? undefined
      : Math.max(0, Math.floor((r.price * opts.sellBackPct) / 100));

  const affixCount = (position: "prefix" | "suffix") =>
    r.affixes.filter((a) => catalog.affixes[a.id]?.position === position)
      .length;

  const identity: ItemInfoSection = {
    title: "Identity",
    fields: [
      { label: "uid", value: String(r.item.uid) },
      { label: "base", value: `${r.base.name} (${r.base.id})` },
      {
        label: "type",
        value: `${itemTypeLabel(r.base.type)} (${r.base.type})`,
      },
      {
        label: "subtype",
        value: r.base.subtype
          ? `${r.subtypeLabel ?? r.base.subtype} (${r.base.subtype})`
          : "—",
      },
      {
        label: "rarity",
        value: `${rarity.label} (${rarity.id})${r.unique ? " · unique wins" : ""}`,
      },
      {
        label: "item level",
        value: `rolled ${r.item.itemLevel} · shown ${displayItemLevel(r)}`,
      },
      {
        label: "affixes",
        value: `${r.affixes.length} rolled · ${affixCount("prefix")} prefix / ${affixCount("suffix")} suffix`,
      },
      {
        label: "unique",
        value: r.unique ? `${r.unique.name} (${r.unique.id})` : "—",
      },
      { label: "name", value: r.name },
      ...(r.unique?.note ? [{ label: "note", value: r.unique.note }] : []),
    ],
  };

  const rarityData: ItemInfoSection = {
    title: "Rarity data",
    fields: [
      { label: "color", value: rarity.color },
      {
        label: "min / max affixes",
        value: `${rarity.minAffixes} / ${rarity.maxAffixes}`,
      },
      { label: "priceMul", value: num(rarity.priceMul) },
      { label: "minItemLevel", value: String(rarity.minItemLevel) },
      { label: "roll weight", value: num(rarity.weight) },
      {
        label: "unique chance",
        value: `${num(uniqueChance)}%${r.unique ? " (hit)" : ""}`,
      },
      {
        label: "affixes per position",
        value: String(catalog.generation.maxAffixesPerPosition),
      },
      { label: "perfect rolls", value: `${r.perfectAffixRolls} (top 5%)` },
    ],
  };

  const groups: ItemInfoSection = {
    title: "Groups, tags & elements",
    fields: [
      {
        label: "groups",
        value: list([...(GROUPS[r.base.type] ?? []), r.base.type]),
      },
      {
        label: "equip slots",
        value: list(equipSlotsForType(r.base.type)),
      },
      { label: "tags", value: list(tagList(catalog, r)) },
      {
        label: "elements",
        value: list(elementList(r)),
      },
    ],
  };

  const banned = traitGenerationEffects(r.traits).banStats;
  const baseData: ItemInfoSection = {
    title: "Base data",
    fields: [
      { label: "base.id", value: r.base.id },
      { label: "base.minItemLevel", value: String(r.base.minItemLevel) },
      { label: "base.price", value: `${num(r.base.price)}g` },
      // The base rows as they resolve: a trait's banned stats are dropped, so
      // this card never lists an armour row the item does not have.
      ...r.base.modifiers
        .filter((m) => !banned.has(m.stat))
        .map((m, i) => ({
          label: `base.modifiers[${i}]`,
          value: `${statKey(m)} = ${num(m.value)}${statUnit(m)}`,
        })),
      ...weaponFields(r),
    ],
  };

  const value: ItemInfoSection = {
    title: "Value",
    fields: [
      { label: "price", value: `${r.price}g` },
      ...(sell === undefined || opts.sellBackPct === undefined
        ? []
        : [{ label: `sell (${opts.sellBackPct}%)`, value: `${sell}g` }]),
    ],
  };

  const implicitDef = r.base.subtype
    ? catalog.subtypes[r.base.subtype]?.implicit
    : undefined;
  const implicitSection: ItemInfoSection[] =
    r.implicit && implicitDef
      ? [
          {
            title: "Implicit",
            fields: [
              { label: "stat", value: implicitDef.stat },
              {
                label: "rolled",
                value: `${num(r.implicit.value)}${FLAT_STAT_LABELS[implicitDef.stat].pct ? "%" : ""}`,
              },
              {
                label: "range",
                value: `${num(implicitDef.min)}–${num(implicitDef.max)}`,
              },
              { label: "text", value: modifierLabel(r.implicit) },
              { label: "counts as affix", value: "no" },
            ],
          },
        ]
      : [];

  const gameplay = gameplayFields(r);
  return {
    title: r.name,
    subtitle: `${rarity.label} · ${baseTypeLabel(r)} · ilvl ${displayItemLevel(r)} · ${r.base.id}`,
    color: rarity.color,
    sections: [
      identity,
      rarityData,
      groups,
      baseData,
      ...implicitSection,
      ...traitSections(r),
      ...affixSections(catalog, r),
      // A plain item has no stats at all: drop the heading rather than print
      // an empty section.
      ...(gameplay.length
        ? [{ title: "Gameplay numbers", fields: gameplay }]
        : []),
      value,
    ],
  };
}
