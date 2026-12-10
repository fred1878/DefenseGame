/**
 * Pure view models shared by the Blacksmith / Trader and Inventory panels:
 * card and tile text, item detail lines and the compare block. Every value
 * comes from the live catalog, save and config (the Figma numbers were
 * placeholders).
 */
import { basePlayerTuning } from "../../config/player";
import { PALETTE_CSS } from "../theme/uiPalette";
import type { SaveGame } from "../../core/save/saveTypes";
import { consumableCount, consumableEffectLine } from "../../gear/consumables";
import type { ConsumableDef } from "../../gear/consumableTypes";
import { compareGear, type CompareRow } from "../../gear/gearCompare";
import {
  activeAbilityLabel,
  displayItemLevel,
  itemTypeLabel,
  mechanicCardLabel,
  mechanicLabel,
  modifierLabel,
  modifierStatLabel,
  modifierValue,
  procCardParts,
  procLabel,
  procLabelParts,
  rampLabel,
  riderConditionLabel,
  riderLabel,
  splitCardParts,
  splitDetailLabel,
  splitDetailParts,
  splitStatLabel,
  traitEffectSummary,
} from "../../gear/gearText";
import {
  addItem,
  equipItem,
  equippedSlotOf,
  targetSlotFor,
  unequipSlot,
} from "../../gear/inventory";
import { affixDisplayName } from "../../gear/itemGen";
import {
  affixContribution,
  affixValueColor,
  armourReduction,
  effectivePlayerTuning,
  equippedItems,
  gearStatsFor,
  resolveItem,
  weaponHitDamage,
  type GearStats,
  type ResolvedItem,
} from "../../gear/itemStats";
import type {
  AffixDamageSplit,
  EquipSlot,
  GearCatalog,
  ItemTraitDef,
  ItemType,
  OnHitProc,
  RolledAffix,
  SaveGear,
  StatBonus,
  StatModifier,
} from "../../gear/gearTypes";
import {
  iconForConsumable,
  iconForItemType,
  type UiIconName,
} from "../icons/uiIcons";
import { DG_THEME } from "../theme/dgTheme";
import { setProgressDetails } from "../../gear/setBonuses";

/** Name colour for potions / bombs (no rarity). */
export const CONSUMABLE_COLOR = PALETTE_CSS.amber200;

const TYPE_SHORT: Record<ItemType, string> = {
  meleeWeapon: "Melee",
  rangedWeapon: "Ranged",
  helm: "Helm",
  chest: "Chest",
  hands: "Gloves",
  legs: "Legs",
  boots: "Boots",
  ring: "Ring",
  trinket: "Trinket",
};

export function itemTypeShort(type: ItemType): string {
  return TYPE_SHORT[type];
}

const round2 = (v: number) => Math.round(v * 100) / 100;
const secs = (ms: number) => `${round2(ms / 1000)}s`;

/** One coloured piece of a card's stat line. */
export type StatPart = { text: string; color?: string; bold?: boolean };

/** Dim separator between two card stats. */
const STAT_SEP: StatPart = { text: " · ", color: DG_THEME.textMuted };

/** One stat on a card: the runs that spell it out (["+4", " Armour"]). */
type StatEntry = StatPart[];

/** Rolled modifier runs: the leading number coloured, its label plain. */
function rolledModifierRun(text: string, color: string | undefined): StatEntry {
  const split = splitRollValue(text);
  if (!split) return [{ text, bold: true, ...(color ? { color } : {}) }];
  return [
    { text: split.value, bold: true, ...(color ? { color } : {}) },
    { text: ` ${split.rest}` },
  ];
}

/** Card runs around a rolled number: only the number takes the roll colour. */
function partsRun(
  parts: { before: string; value: string; after: string },
  color: string | undefined,
): StatEntry {
  return [
    ...(parts.before ? [{ text: parts.before }] : []),
    { text: parts.value, bold: !!color, ...(color ? { color } : {}) },
    ...(parts.after ? [{ text: parts.after }] : []),
  ];
}

/** Rolled proc runs, using the compact card wording. */
function procRun(p: OnHitProc, color: string | undefined): StatEntry {
  return partsRun(procCardParts(p), color);
}

/**
 * Card runs for one rolled affix: its stat, rider, ramp, proc, split or
 * mechanic, all in the affix's roll quality colour. An affix the catalog no
 * longer carries draws nothing.
 */
function rolledAffixEntries(
  catalog: GearCatalog,
  r: ResolvedItem,
  rolled: RolledAffix,
): StatEntry[] {
  const def = catalog.affixes[rolled.id];
  if (!def) return [];
  const c = affixContribution(def, rolled);
  const color = affixValueColor(catalog, r.item.itemLevel, rolled);
  const entries: StatEntry[] = [];
  if (c.modifier) {
    entries.push(rolledModifierRun(modifierLabel(c.modifier), color));
  }
  if (c.rider) entries.push(rolledModifierRun(riderLabel(c.rider), color));
  if (c.ramp) entries.push(rolledModifierRun(rampLabel(c.ramp), color));
  if (c.proc) entries.push(procRun(c.proc, color));
  if (c.split) entries.push(partsRun(splitCardParts(c.split), color));
  if (c.mechanic) {
    entries.push(rolledModifierRun(mechanicCardLabel(c.mechanic), color));
  }
  return entries;
}

/**
 * Card stat line: every stat the item has, each split into coloured runs. A
 * weapon leads with its damage (its swing timing is in the subline), then its
 * stats and rolled affixes, so a well-rolled weapon reads as one next to
 * armour. Base and unique stats stay plain while rolled affixes are bold and
 * take their roll quality colour, so the two read differently at a glance.
 * Procs use the compact wording ("Burn 4/s") on every card and night-drop row
 * so the rolled number stays visible; the detail box spells them out in full.
 */
export function itemKeyStatParts(
  catalog: GearCatalog,
  r: ResolvedItem,
): StatPart[] {
  const entries: StatEntry[] = [];
  const m = r.base.melee;
  const g = r.base.ranged;
  // The mockup's weapon slip carries the three facts that decide a swing:
  // damage, how long it takes and how far it reaches.
  if (m) {
    const swing = (m.windupMs + m.activeMs + m.recoveryMs) / 1000;
    entries.push([
      { text: `${m.damage} dmg · ${swing.toFixed(2)}s · ${m.rangeWu} reach` },
    ]);
  } else if (g) {
    const swing = (g.windupMs + g.activeMs + g.recoveryMs) / 1000;
    entries.push([
      { text: `${g.damage} dmg · ${swing.toFixed(2)}s · ${g.rangeWu} range` },
    ]);
  }
  for (const mod of r.modifiers.slice(0, r.baseModifierCount)) {
    entries.push([{ text: modifierLabel(mod) }]);
  }
  // A unique's mechanic is what the piece is, so the slip leads with it: the
  // base stats alone do not say why a one-of-a-kind costs what it does.
  for (const m of r.unique?.mechanics ?? []) {
    entries.push([{ text: mechanicCardLabel(m) }]);
  }
  for (const p of r.unique?.procs ?? []) {
    entries.push(procRun(p, undefined));
  }
  for (const rolled of r.item.affixes) {
    entries.push(...rolledAffixEntries(catalog, r, rolled));
  }
  if (entries.length === 0) return [{ text: "No bonuses" }];
  const parts: StatPart[] = [];
  entries.forEach((entry, i) => {
    if (i) parts.push({ ...STAT_SEP });
    parts.push(...entry);
  });
  return parts;
}

/** Card stat line as plain text (no roll colours, compact proc wording). */
export function itemStatText(catalog: GearCatalog, r: ResolvedItem): string {
  return itemKeyStatParts(catalog, r)
    .map((p) => p.text)
    .join("");
}

export function consumableTypeLabel(def: ConsumableDef): string {
  return def.kind === "heal" ? "Potion" : "Bomb";
}

/** A piece of a detail line; `value` pieces take the roll quality colour. */
export type DetailSegment = { text: string; value?: boolean };

export type DetailLine = {
  /** Gutter icon; the implicit summary leaves it out and reads iconless. */
  icon?: UiIconName;
  text: string;
  /** Icon tint: element colour for elemental stats and procs, else body text. */
  iconColor: string;
  /** Body colour override, for a row de-emphasised against the affixes. */
  color?: string;
  /** Font size override in px (default 14). */
  size?: number;
  /** Line split so its rolled number can take the band colour. */
  segments?: DetailSegment[];
  /** Band colour of the rolled number (random affixes only). */
  valueColor?: string;
  /** Affix name ("Fiery", "of Haste") or "" for base stats. */
  tag: string;
  /** Tag ink for a tag that names a kind of thing (unique, active, implicit). */
  tagColor?: string;
};

const FLAVOR_ICON: Record<string, UiIconName> = {
  fire: "flame",
  frost: "snowflake",
  lightning: "zap",
  water: "droplet",
  physical: "target",
};
const FLAVOR_TINT: Record<string, string> = {
  fire: DG_THEME.schoolFire,
  frost: DG_THEME.schoolFrost,
  lightning: DG_THEME.rarityRare,
  water: DG_THEME.schoolFrost,
};
const STAT_ICON: Record<string, UiIconName> = {
  meleeDamage: "sword",
  rangedDamage: "bow",
  damagePct: "target",
  attackSpeedPct: "wind",
  maxHp: "heart",
  armour: "shield",
  moveSpeedPct: "boots",
  spellPowerPct: "sparkles",
  lifestealPct: "droplet",
  spellDamagePct: "sparkles",
  spellCooldownPct: "sparkles",
  classDamagePct: "target",
};

function modifierLine(m: StatModifier, tag: string): DetailLine {
  if (m.stat === "elementDamagePct") {
    return {
      icon: FLAVOR_ICON[m.element] ?? "star",
      text: modifierLabel(m),
      iconColor: FLAVOR_TINT[m.element] ?? DG_THEME.textPrimary,
      tag,
    };
  }
  const spell = m.stat === "spellDamagePct" || m.stat === "spellCooldownPct";
  return {
    icon: STAT_ICON[m.stat] ?? "star",
    text: modifierLabel(m),
    iconColor: spell ? DG_THEME.schoolArcane : DG_THEME.textPrimary,
    tag,
  };
}

function procLine(p: OnHitProc, tag: string): DetailLine {
  const icon: UiIconName =
    p.kind === "dot"
      ? (FLAVOR_ICON[p.damageType] ?? "flame")
      : p.kind === "slow"
        ? "snowflake"
        : "zap";
  // Icon keeps the element colour: fire orange, frost blue, thunder yellow.
  const iconColor =
    p.kind === "dot"
      ? (FLAVOR_TINT[p.damageType] ?? DG_THEME.textPrimary)
      : p.kind === "slow"
        ? FLAVOR_TINT.frost!
        : FLAVOR_TINT.lightning!;
  return { icon, text: procLabel(p), iconColor, tag };
}

/** Base-modifier index where the trait modifiers start (they come last). */
export function traitModifierStart(r: ResolvedItem): number {
  return r.baseModifierCount - r.traitModifierCount;
}

/** A trait with no plain stats (generation rules or a mechanic), as one line. */
function traitEffectLine(trait: ItemTraitDef): DetailLine {
  return {
    icon: "sparkles",
    text: traitEffectSummary(trait) || trait.label,
    iconColor: DG_THEME.accentGold,
    tag: trait.label,
    tagColor: DG_THEME.accentGold,
  };
}

/**
 * The rolled base implicit as its own line, tagged `Implicit` and tinted gold.
 * Bag, shop and inventory all read it through here so it never drifts between
 * panels (and the info card lists the same stat under its own heading).
 */
export function implicitDetailLine(r: ResolvedItem): DetailLine | null {
  if (!r.implicit) return null;
  return {
    ...modifierLine(r.implicit, "Implicit"),
    iconColor: DG_THEME.accentGold,
    tagColor: DG_THEME.accentGold,
  };
}

/**
 * Gear-mechanic and active-ability lines for an item (its unique effects, not
 * its stats). Shown in the detail box of every gear panel.
 */
export function itemEffectLines(r: ResolvedItem): DetailLine[] {
  const lines: DetailLine[] = (r.unique?.mechanics ?? []).map((m) => ({
    icon: "star" as const,
    text: mechanicLabel(m),
    iconColor: DG_THEME.textPrimary,
    tag: "Unique",
    // A violet tag reads as a kind of thing rather than another grey suffix;
    // affix tags keep the muted ink.
    tagColor: DG_THEME.rarityEpic,
  }));
  if (r.active) {
    lines.push({
      icon: "star",
      text: activeAbilityLabel(r.active),
      iconColor: DG_THEME.schoolArcane,
      tag: "Active",
      tagColor: DG_THEME.schoolArcane,
    });
  }
  return lines;
}

/** A conversion / gain row, with its rolled share taking the band colour. */
function splitLine(
  split: AffixDamageSplit,
  tag: string,
  valueColor: string | undefined,
): DetailLine {
  const parts = splitDetailParts(split);
  return {
    icon: FLAVOR_ICON[split.to] ?? "star",
    text: splitDetailLabel(split),
    iconColor: FLAVOR_TINT[split.to] ?? DG_THEME.textPrimary,
    tag,
    ...(valueColor
      ? {
          valueColor,
          segments: [
            { text: parts.value, value: true },
            { text: ` ${parts.rest}` },
          ],
        }
      : {}),
  };
}

/** A proc row, with its rolled number split out for the band colour. */
function procDetailLine(
  p: OnHitProc,
  tag: string,
  valueColor: string | undefined,
): DetailLine {
  const line = procLine(p, tag);
  if (!valueColor) return line;
  const parts = procLabelParts(p);
  return {
    ...line,
    valueColor,
    segments: [
      ...(parts.before ? [{ text: parts.before }] : []),
      { text: parts.value, value: true },
      ...(parts.after ? [{ text: parts.after }] : []),
    ],
  };
}

/** Stat and proc lines from an item's affixes, with their roll-quality colours. */
export function itemRolledLines(
  catalog: GearCatalog,
  r: ResolvedItem,
): DetailLine[] {
  const lines: DetailLine[] = [];
  for (const rolled of r.item.affixes) {
    const def = catalog.affixes[rolled.id];
    if (!def) continue;
    const c = affixContribution(def, rolled);
    const valueColor = affixValueColor(catalog, r.item.itemLevel, rolled);
    const tag = affixDisplayName(def, rolled);
    if (c.modifier) {
      lines.push(rolledLine(modifierLine(c.modifier, tag), valueColor));
    }
    if (c.rider) {
      lines.push({
        icon: "star",
        text: riderLabel(c.rider),
        iconColor: DG_THEME.accentGold,
        tag,
      });
    }
    if (c.ramp) {
      lines.push({
        icon: "star",
        text: rampLabel(c.ramp),
        iconColor: DG_THEME.accentGold,
        tag,
      });
    }
    if (c.split) lines.push(splitLine(c.split, tag, valueColor));
    if (c.mechanic) {
      lines.push({
        icon: "star",
        text: mechanicLabel(c.mechanic),
        iconColor: DG_THEME.textPrimary,
        tag,
      });
    }
    if (c.proc) lines.push(procDetailLine(c.proc, tag, valueColor));
  }
  return lines;
}

/** Split a modifier line so its leading rolled number takes the band colour. */
function rolledLine(
  line: DetailLine,
  valueColor: string | undefined,
): DetailLine {
  const split = splitRollValue(line.text);
  if (!valueColor || !split) return line;
  return {
    ...line,
    valueColor,
    segments: [{ text: split.value, value: true }, { text: ` ${split.rest}` }],
  };
}

/**
 * Family / authored-set / subtype-set progress for the detail box, scoped to
 * the sets the item itself belongs to: its headline `Light 3/3` line plus one
 * row per threshold, so the bonus is readable where the progress is. A complete
 * set is gold; an incomplete one is dim, as are the rows it has not earned yet,
 * so a partial set cannot be mistaken for a finished one. Derived from the
 * equipped gear, never stored.
 */
export function setProgressDetailLines(
  catalog: GearCatalog,
  gear: SaveGear,
  focus: ResolvedItem,
): DetailLine[] {
  const lines: DetailLine[] = [];
  for (const set of setProgressDetails(
    catalog,
    equippedItems(catalog, gear),
    focus,
  )) {
    const headline = set.complete
      ? DG_THEME.accentGold
      : DG_THEME.textSecondary;
    lines.push({
      icon: "star",
      text: set.label,
      iconColor: headline,
      color: headline,
      tag: "",
    });
    for (const bonus of set.bonuses) {
      lines.push({
        text: bonus.text,
        iconColor: DG_THEME.textSecondary,
        color: bonus.met ? DG_THEME.accentGoldBright : DG_THEME.textMuted,
        size: 12,
        tag: "",
      });
    }
  }
  return lines;
}

/**
 * The item's built-in stats — its rolled implicit and its base modifiers — as
 * one iconless, dimmed row at the top of the card. They read as a subtitle:
 * the affixes, procs and traits below are what the roll actually gave you.
 */
export function inherentDetailLine(r: ResolvedItem): DetailLine | null {
  const implicit = implicitDetailLine(r);
  const base = r.modifiers
    .slice(r.implicit ? 1 : 0, traitModifierStart(r))
    .map((m) => modifierLabel(m));
  const parts = [...(implicit ? [implicit.text] : []), ...base];
  if (parts.length === 0) return null;
  return {
    text: parts.join(" · "),
    iconColor: DG_THEME.textSecondary,
    color: DG_THEME.textSecondary,
    size: 12,
    tag: "",
  };
}

export function itemDetailLines(
  catalog: GearCatalog,
  r: ResolvedItem,
): DetailLine[] {
  const inherent = inherentDetailLine(r);
  const lines: DetailLine[] = inherent ? [inherent] : [];
  for (const p of r.unique?.procs ?? []) lines.push(procLine(p, ""));
  lines.push(...itemEffectLines(r));
  lines.push(...traitDetailLines(r));
  lines.push(...itemRolledLines(catalog, r));
  return lines;
}

/**
 * One row per trait effect: its stat rows tagged with the trait's name, or a
 * single effect row for a generation / mechanic trait. Used by every panel, so
 * a trait reads once instead of once as a stat and once as a label.
 */
export function traitDetailLines(r: ResolvedItem): DetailLine[] {
  const lines: DetailLine[] = [];
  let next = traitModifierStart(r);
  for (const trait of r.traits) {
    const count = trait.effects.modifiers?.length ?? 0;
    if (count === 0) {
      lines.push(traitEffectLine(trait));
      continue;
    }
    for (let i = 0; i < count; i++) {
      const m = r.modifiers[next++];
      if (m) {
        lines.push({
          ...modifierLine(m, trait.label),
          iconColor: DG_THEME.accentGold,
          tagColor: DG_THEME.accentGold,
        });
      }
    }
  }
  return lines;
}

/**
 * Split the leading rolled number off a stat line:
 * "+6% Fire damage" → { value: "+6%", rest: "Fire damage" }.
 */
export function splitRollValue(
  text: string,
): { value: string; rest: string } | null {
  const m = /^([+\u2212]\d+(?:\.\d+)?%?) (.*)$/.exec(text);
  return m ? { value: m[1]!, rest: m[2]! } : null;
}

/** "Rare melee weapon · ilvl 5 · 21 dmg · 0.49s swing · 86 range" style subline. */
export function itemSubline(r: ResolvedItem): string {
  const head = `${r.rarity.label} ${itemTypeLabel(r.base.type).toLowerCase()} · item level ${displayItemLevel(r)}`;
  const m = r.base.melee;
  if (m) {
    return `${head} · ${m.damage} dmg · ${secs(m.windupMs + m.activeMs + m.recoveryMs)} swing · reach ${m.rangeWu}`;
  }
  const g = r.base.ranged;
  if (g) {
    return `${head} · ${g.damage} dmg · ${secs(g.windupMs + g.activeMs + g.recoveryMs)} shot · range ${g.rangeWu}`;
  }
  return head;
}

/** Compare block: what the item replaces and the stat rows. */
export type CompareView = {
  title: string;
  /** Replaced item ("Padded Vest (Common)") or "Empty slot". */
  against: string;
  againstColor: string;
  rows: CompareRow[];
};

function replacedLabel(
  catalog: GearCatalog,
  gear: SaveGear,
  slot: EquipSlot | null,
): { against: string; againstColor: string } {
  const uid = slot ? gear.equipped[slot] : undefined;
  const item = gear.items.find((i) => i.uid === uid);
  const r = item ? resolveItem(catalog, item) : null;
  return r
    ? { against: `${r.name} (${r.rarity.label})`, againstColor: r.rarity.color }
    : { against: "Empty slot", againstColor: DG_THEME.textSecondary };
}

/** Compare for equipping an owned item (or removing it, when it is equipped). */
export function ownedItemCompare(
  catalog: GearCatalog,
  gear: SaveGear,
  uid: number,
): CompareView {
  const slot = equippedSlotOf(gear, uid);
  if (slot) {
    return {
      title: "If unequipped",
      against: "Empty slot",
      againstColor: DG_THEME.textSecondary,
      rows: compareGear(catalog, gear, unequipSlot(gear, slot)),
    };
  }
  const item = gear.items.find((i) => i.uid === uid);
  const target = item ? targetSlotFor(catalog, gear, item) : null;
  return {
    title: "Compared with equipped",
    ...replacedLabel(catalog, gear, target ?? null),
    rows: compareGear(catalog, gear, equipItem(catalog, gear, uid)),
  };
}

/** Compare for an item that is not owned yet (shop offer). */
export function draftItemCompare(
  catalog: GearCatalog,
  gear: SaveGear,
  r: ResolvedItem,
): CompareView {
  const { uid: _uid, ...rest } = r.item;
  const added = addItem(gear, rest);
  const target = targetSlotFor(catalog, added.gear, {
    ...rest,
    uid: added.uid,
  });
  return {
    title: "Compared with equipped",
    ...replacedLabel(catalog, gear, target ?? null),
    rows: compareGear(catalog, gear, equipItem(catalog, added.gear, added.uid)),
  };
}

/** Owned-consumable detail lines (no compare). */
export function consumableLines(
  save: SaveGame,
  def: ConsumableDef,
): DetailLine[] {
  const icon = iconForConsumable(def);
  return [
    {
      icon,
      text: consumableEffectLine(def),
      iconColor: DG_THEME.textPrimary,
      tag: "",
    },
    {
      icon,
      text: `Carrying ${consumableCount(save, def.id)}/${def.maxStack}`,
      iconColor: DG_THEME.textSecondary,
      tag: "",
    },
    {
      icon: "wind",
      text: `${secs(def.cooldownMs)} cooldown`,
      iconColor: DG_THEME.textSecondary,
      tag: "",
    },
  ];
}

export function consumableSubline(def: ConsumableDef): string {
  return def.kind === "heal"
    ? "Potion · drink in combat (Q)"
    : "Bomb · throw in combat (E)";
}

/** Tile look for an item: icon, rarity border colour, item-level badge. */
export type TileView = {
  icon: UiIconName;
  color: string;
  badge: string;
  /** Glow: the item rolled at least two top-5% affixes. */
  glow?: boolean;
};

/** True when two or more rolled affixes are in the perfect top-5% band. */
export function perfectAffixGlow(r: ResolvedItem): boolean {
  return r.perfectAffixRolls >= 2;
}

export function itemTile(r: ResolvedItem): TileView {
  return {
    icon: iconForItemType(r.base.type),
    color: r.rarity.color,
    badge: String(displayItemLevel(r)),
    ...(perfectAffixGlow(r) ? { glow: true } : {}),
  };
}

export function consumableTile(def: ConsumableDef, count: number): TileView {
  return {
    icon: iconForConsumable(def),
    color: CONSUMABLE_COLOR,
    badge: count > 0 ? `×${count}` : "",
  };
}

export type StatRow = { label: string; value: string };

const signedPct = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(round2(v))}%`;
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Sheet rows for converted / gained shares, summed per element and kind so two
 * gain affixes of the same element add up instead of printing twice.
 */
function splitStatRows(splits: readonly AffixDamageSplit[]): StatRow[] {
  const totals = new Map<string, number>();
  for (const split of splits) {
    const key = `${split.kind}:${split.to}`;
    totals.set(key, (totals.get(key) ?? 0) + split.pct);
  }
  const rows: StatRow[] = [];
  for (const [key, pct] of totals) {
    const [kind = "gain", element = ""] = key.split(":") as [
      AffixDamageSplit["kind"],
      string,
    ];
    rows.push({
      label: splitStatLabel(kind, element),
      value: `${round2(pct)}% of physical`,
    });
  }
  return rows;
}

/**
 * Conditional riders as their own sheet rows, keeping the static stat honest:
 * `Armour (while below 50% HP)  +12%` sits next to the always-on total.
 */
function riderStatRows(riders: GearStats["riders"]): StatRow[] {
  return riders.map((rider) => ({
    label: `${modifierStatLabel(rider.modifier)} (${riderConditionLabel(
      rider.condition,
      rider.args,
    )})`,
    value: modifierValue(rider.modifier),
  }));
}

/** Ramp definitions as their own sheet rows, one per stack. */
function rampStatRows(ramps: GearStats["ramps"]): StatRow[] {
  return ramps.map((ramp) => ({
    label: `${modifierStatLabel(ramp.modifier)} per stack (max ${ramp.maxStacks})`,
    value: modifierValue(ramp.modifier),
  }));
}

/** Total stats with the equipped gear plus any talent bonus (Inventory hero panel). */
export function totalStatRows(
  catalog: GearCatalog,
  gear: SaveGear,
  max = 8,
  bonus?: StatBonus,
): StatRow[] {
  const s = gearStatsFor(catalog, gear, bonus);
  const t = effectivePlayerTuning(basePlayerTuning(), s);
  const f = s.flat;
  const dr = round2(armourReduction(catalog, f.armour) * 100);
  const rows: StatRow[] = [
    { label: "Max HP", value: String(Math.round(t.maxHp)) },
    { label: "Armour", value: `${f.armour} · ${dr}% DR` },
    {
      label: "Melee damage",
      value: String(round2(weaponHitDamage(t.meleeDamage, s))),
    },
    {
      label: "Ranged damage",
      value: String(round2(weaponHitDamage(t.rangedDamage, s))),
    },
    { label: "Attack speed", value: signedPct(f.attackSpeedPct) },
  ];
  const extra: StatRow[] = [];
  for (const [el, v] of Object.entries(s.elementDamagePct)) {
    if (v)
      extra.push({ label: `${capitalize(el)} damage`, value: signedPct(v) });
  }
  extra.push(...splitStatRows(s.splits));
  extra.push(...riderStatRows(s.riders));
  extra.push(...rampStatRows(s.ramps));
  if (f.moveSpeedPct) {
    extra.push({ label: "Move speed", value: signedPct(f.moveSpeedPct) });
  }
  if (f.spellPowerPct) {
    extra.push({ label: "Spell power", value: signedPct(f.spellPowerPct) });
  }
  if (f.lifestealPct) {
    extra.push({ label: "Lifesteal", value: `${round2(f.lifestealPct)}%` });
  }
  if (s.procs.length) {
    extra.push({ label: "On-hit effects", value: String(s.procs.length) });
  }
  return [...rows, ...extra].slice(0, max);
}
