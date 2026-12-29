import {
  activeAbilityLabel,
  displayItemLevel,
  itemTypeLabel,
  mechanicLabel,
  modifierLabel,
  procLabel,
  procLabelParts,
  rampLabel,
  riderLabel,
  splitDetailLabel,
  splitDetailParts,
  traitEffectSummary,
} from "../../gear/gearText";
import { affixDisplayName } from "../../gear/itemGen";
import {
  affixContribution,
  affixValueColor,
  equippedItems,
  type ResolvedItem,
} from "../../gear/itemStats";
import type {
  AffixDamageSplit,
  GearCatalog,
  ItemTraitDef,
  OnHitProc,
  SaveGear,
  StatModifier,
} from "../../gear/gearTypes";
import type { UiIconName } from "../icons/uiIcons";
import { DG_THEME } from "../theme/dgTheme";
import { setProgressDetails } from "../../gear/setBonuses";
import { secs } from "./gearNumberText";

/** A piece of a detail line; `value` pieces take the roll quality colour. */
export type DetailSegment = { text: string; value?: boolean };

export type DetailLine = {
  /** Gutter icon; the built-in stats row leaves it out and reads iconless. */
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
  /** Tag ink for a tag that names a kind of thing (unique, active, trait). */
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
  return r.baseModifierCount - (r.traitModifierSources?.length ?? 0);
}

type TraitDetailLook = {
  icon: UiIconName;
  iconColor: string;
  tagColor: string;
};

/** Gutter icon and tag ink so curse-family traits read differently on the card. */
export function traitDetailPresentation(trait: ItemTraitDef): TraitDetailLook {
  if (trait.effects.cannotUnequip) {
    return {
      icon: "lock",
      iconColor: DG_THEME.rarityEpic,
      tagColor: DG_THEME.rarityEpic,
    };
  }
  if (trait.effects.onDeath === "destroy") {
    return {
      icon: "star",
      iconColor: DG_THEME.accentCrimson,
      tagColor: DG_THEME.accentCrimson,
    };
  }
  if (trait.exclusiveGroup === "curse") {
    return {
      icon: "heart",
      iconColor: DG_THEME.accentCrimson,
      tagColor: DG_THEME.accentCrimson,
    };
  }
  return {
    icon: "sparkles",
    iconColor: DG_THEME.accentGold,
    tagColor: DG_THEME.accentGold,
  };
}

/** A trait with no plain stats (generation rules or a mechanic), as one line. */
function traitEffectLine(trait: ItemTraitDef): DetailLine {
  const look = traitDetailPresentation(trait);
  return {
    ...look,
    text: traitEffectSummary(trait) || trait.label,
    tag: trait.label,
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
      { text: parts.before },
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
  for (const rolled of r.affixes) {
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
 * Identity of a built-in stat row, so rows that add the same stat merge. A
 * school cooldown and a spell cooldown keep separate keys even when their ids
 * match (`school:heal` vs `spell:heal`).
 */
export function statIdentity(m: StatModifier): string {
  if (m.stat === "elementDamagePct") return `${m.stat}:${m.element}`;
  if (m.stat === "classDamagePct") return `${m.stat}:${m.class}`;
  if (m.stat === "spellCooldownPct" && "school" in m) {
    return `${m.stat}:school:${m.school}`;
  }
  if (m.stat === "spellDamagePct" || m.stat === "spellCooldownPct") {
    return `${m.stat}:spell:${m.spell}`;
  }
  return m.stat;
}

/**
 * The item's built-in stats — its rolled implicit, base modifiers and unique
 * modifiers — as one iconless, dimmed row at the top of the card. Rows that
 * add the same stat (for example base + unique armour) are summed so each stat
 * reads once. They read as a subtitle: the affixes, procs and traits below are
 * what the roll actually gave you.
 */
export function inherentDetailLine(r: ResolvedItem): DetailLine | null {
  const summed = new Map<string, StatModifier>();
  for (const m of r.modifiers.slice(0, traitModifierStart(r))) {
    const key = statIdentity(m);
    const prev = summed.get(key);
    summed.set(key, prev ? { ...prev, value: prev.value + m.value } : m);
  }
  const parts = [...summed.values()].map((m) => modifierLabel(m));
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
  // `next` walks the base block, `at` walks the trait sources, so a base row
  // in front of the trait rows (an implicit) never shifts the first label.
  let next = traitModifierStart(r);
  let at = 0;
  for (const trait of r.traits) {
    // Read the rows this trait kept, in order: a banned row leaves no gap for
    // the next trait's label to slide into.
    let rows = 0;
    while (r.traitModifierSources[at] === trait.id) {
      const m = r.modifiers[next];
      if (m) {
        const look = traitDetailPresentation(trait);
        lines.push({
          ...modifierLine(m, trait.label),
          icon: look.icon,
          iconColor: look.iconColor,
          tagColor: look.tagColor,
        });
      }
      next += 1;
      at += 1;
      rows += 1;
    }
    if (rows === 0) lines.push(traitEffectLine(trait));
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
