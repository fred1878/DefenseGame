import { PALETTE_CSS } from "../theme/uiPalette";
import {
  mechanicCardLabel,
  modifierLabel,
  procCardParts,
  rampLabel,
  riderLabel,
  splitCardParts,
} from "../../gear/gearText";
import {
  affixContribution,
  affixValueColor,
  type ResolvedItem,
} from "../../gear/itemStats";
import type {
  GearCatalog,
  ItemType,
  OnHitProc,
  RolledAffix,
  StatModifier,
} from "../../gear/gearTypes";
import { DG_THEME } from "../theme/dgTheme";
import {
  splitRollValue,
  statIdentity,
  traitModifierStart,
} from "./gearDetailLines";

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
    { text: parts.before },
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
  // Built-in stats (implicit, base and unique) are summed by stat, so a unique
  // that adds to a base stat reads once, like the detail card's inherent line.
  const summed = new Map<string, StatModifier>();
  for (const m of r.modifiers.slice(0, traitModifierStart(r))) {
    const key = statIdentity(m);
    const prev = summed.get(key);
    summed.set(key, prev ? { ...prev, value: prev.value + m.value } : m);
  }
  for (const m of summed.values()) {
    entries.push([{ text: modifierLabel(m) }]);
  }
  // Trait modifiers stay as their own rows (tagged in the detail card).
  for (const m of r.modifiers.slice(
    traitModifierStart(r),
    r.baseModifierCount,
  )) {
    entries.push([{ text: modifierLabel(m) }]);
  }
  // A unique's mechanic is what the piece is, so the slip leads with it: the
  // base stats alone do not say why a one-of-a-kind costs what it does.
  for (const m of r.unique?.mechanics ?? []) {
    entries.push([{ text: mechanicCardLabel(m) }]);
  }
  for (const p of r.unique?.procs ?? []) {
    entries.push(procRun(p, undefined));
  }
  for (const rolled of r.affixes) {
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
