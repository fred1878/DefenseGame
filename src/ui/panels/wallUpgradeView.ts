import type { BuildingDef } from "../../core/data/DataStore";
import { type EconomyPolicy, hasEnoughGold } from "../../core/economyPolicy";
import { wallHpBonusFromBuildings } from "../../core/save/GameState";
import type { SaveGame } from "../../core/save/saveTypes";
import { tuning } from "../../tuning/gameTuning";
import { buildingUpgradeCost } from "../../systems/townBuildingMenu";
import {
  effectiveBuildingMaxLevel,
  hasMaterial,
} from "../../systems/materialCaps";
import {
  WALL_DEFENSE_AUTO_LABEL,
  activeWallDefensesAtLevel,
  wallDefenseChangesAtLevel,
  wallDefenseChoiceOptions,
  wallDefenseTierAt,
  type WallDefenseChoices,
} from "../../systems/wallDefenses";
import { getWallDefensesConfig } from "../../wallDefenses/wallDefensesConfig";
import {
  WALL_DEFENSE_IDS,
  type WallDefenseId,
  type WallDefenseTier,
} from "../../wallDefenses/wallDefenseTypes";
import type {
  UpgradeBought,
  UpgradeChoiceGroup,
  UpgradeRow,
  UpgradeSheetView,
} from "../gearPanel/upgradeSheetTypes";

/** Wall HP cap at `level`: the gameplay base plus its per-level bonus. */
function wallHpAtLevel(level: number): number {
  return (
    tuning("gameplay").wall.baseHp +
    wallHpBonusFromBuildings({ wall: Math.max(0, level) })
  );
}

const hpText = (level: number) => `${wallHpAtLevel(level)} HP`;

/** The benefit line the wall gains between `from` and `to` (null = top level). */
function wallRow(from: number, to: number | null): UpgradeRow {
  return {
    label: "Wall HP",
    now: hpText(from),
    next: to === null ? "" : hpText(to),
  };
}

/** Seconds with one decimal ("0.9s"). */
function secs(ms: number): string {
  const s = ms / 1000;
  return `${Number.isInteger(s) ? s : s.toFixed(1)}s`;
}

/** A short summary of one defense tier for the sheet's value columns. */
function wallDefenseTierSummary(
  id: WallDefenseId,
  tier: WallDefenseTier,
): string {
  const n = (key: string) => tier.values[key]!;
  switch (id) {
    case "wall_sentry": {
      let out = `${n("damage")}dmg/${secs(n("cooldownMs"))}`;
      if (n("slowPct") > 0) out += ` slow${n("slowPct")}%/${secs(n("slowMs"))}`;
      if (n("aoeRadiusWu") > 0) out += ` AoE${n("aoeRadiusWu")}`;
      return out;
    }
    case "pitch_spouts": {
      let out = `${n("damage")}dmg/${secs(n("cooldownMs"))} slow${n("slowPct")}%/${secs(n("slowMs"))}`;
      if (n("burnMs") > 0)
        out += ` burn${n("burnTickDamage")}/${secs(n("burnMs"))}`;
      if (n("markBonusPct") > 0) out += ` +${n("markBonusPct")}%`;
      return out;
    }
    case "wall_scorpion": {
      let out = `${n("damage")}dmg/${secs(n("cooldownMs"))} pierce${n("pierce")} kb${n("knockbackWu")}`;
      if (n("rootMs") > 0) out += ` root${secs(n("rootMs"))}`;
      if (n("aoeRadiusWu") > 0) out += ` AoE${n("aoeRadiusWu")}`;
      return out;
    }
    case "ward_stones":
      return `${n("procChancePct")}% · kb${n("knockbackWu")}/stun${secs(n("stunMs"))}`;
    case "witchfire_braziers":
      return `${n("damage")}dmg/${secs(n("cooldownMs"))} · burn${n("burnDps")}/s ${secs(n("burnMs"))}`;
    case "rallying_cry":
      return `${n("triggerEnemies")} foes · cd −${n("buffPct")}% ${secs(n("buffMs"))}`;
    case "scorched_ground":
      return `${n("rows")} rows · slow ${n("slowPct")}%`;
    case "beacon_flare":
      return `<${n("triggerPct")}% HP · stun${secs(n("stunMs"))} kb${n("knockbackWu")}`;
  }
}

/** Tier pickers for every defense with more than one unlocked tier. */
function wallChoiceGroups(
  level: number,
  choices: WallDefenseChoices | undefined,
): UpgradeChoiceGroup[] | undefined {
  const cfg = getWallDefensesConfig();
  const groups: UpgradeChoiceGroup[] = [];
  for (const id of WALL_DEFENSE_IDS) {
    if (cfg[id].tiers.length < 2) continue;
    const unlocked = cfg[id].tiers.filter((tier) => tier.level <= level);
    if (unlocked.length < 2) continue;
    const options = wallDefenseChoiceOptions(id, level, cfg, choices);
    const active = wallDefenseTierAt(id, level, cfg, choices)!;
    const newest = unlocked[unlocked.length - 1]!;
    groups.push({
      label: cfg[id].label,
      note:
        active.level === newest.level
          ? `Active: ${active.name} · ${WALL_DEFENSE_AUTO_LABEL}`
          : `Active: ${active.name} · newest: ${newest.name}`,
      options: options.map((o) => {
        const tier =
          o.level === null
            ? null
            : cfg[id].tiers.find((tier) => tier.level === o.level)!;
        return {
          defenseId: id,
          level: o.level,
          label: o.name,
          summary: tier ? wallDefenseTierSummary(id, tier) : "newest unlocked",
          selected: o.selected,
        };
      }),
    });
  }
  return groups.length > 0 ? groups : undefined;
}

/** The sheet's rows for all wall changes at `level` (defense unlock / upgrade rows). */
function defenseRowsAtLevel(level: number): UpgradeRow[] {
  return wallDefenseChangesAtLevel(level).map((change) => ({
    label: change.unlocked ? `New: ${change.label}` : `${change.tier.name}`,
    now: change.unlocked
      ? "—"
      : wallDefenseTierSummary(change.id, change.previous!),
    next: wallDefenseTierSummary(change.id, change.tier),
  }));
}

/** The mason's line under the sheet's rows. */
const VOICE = {
  short: (gold: number) => `Short ${gold}g. The mason wants coin up front.`,
  ready: (cost: number, nextHp: number) =>
    `${cost}g and the wall grows to ${nextHp} HP.`,
  capped: "The wall is as thick as it gets. It will hold.",
  raiseCap: "1 heartwood raises the mason's cap.",
  bought: (level: number, hp: number) =>
    `Level ${level}. Another course of stone laid — ${hp} HP.`,
};

function boughtView(
  costs: readonly number[],
  boughtLevel: number,
): UpgradeBought {
  return {
    level: boughtLevel,
    gold: costs[boughtLevel - 1] ?? 0,
    rows: [
      wallRow(boughtLevel - 1, boughtLevel),
      ...defenseRowsAtLevel(boughtLevel),
    ],
    roast: VOICE.bought(boughtLevel, wallHpAtLevel(boughtLevel)),
  };
}

function wallRowsAtCurrentLevel(
  level: number,
  maxed: boolean,
  canRaiseCap: boolean,
  choices: WallDefenseChoices | undefined,
): UpgradeRow[] {
  if (!maxed && !canRaiseCap) {
    return [wallRow(level, level + 1), ...defenseRowsAtLevel(level + 1)];
  }
  const first = wallRow(level, canRaiseCap ? level + 1 : null);
  if (canRaiseCap) return [first, ...defenseRowsAtLevel(level + 1)];
  return [
    first,
    ...activeWallDefensesAtLevel(level, undefined, choices).map((d) => {
      // Mark a lower tier the player picked instead of the newest one.
      const tierOptions = wallDefenseChoiceOptions(
        d.id,
        level,
        undefined,
        choices,
      ).filter((option) => option.level !== null);
      const newestLevel = tierOptions[tierOptions.length - 1]?.level;
      const lowerChosen =
        tierOptions.length > 1 && d.tier.level !== newestLevel;
      return {
        label: lowerChosen ? `${d.tier.name} (chosen)` : d.tier.name,
        now: wallDefenseTierSummary(d.id, d.tier),
        next: "",
      };
    }),
  ];
}

function wallRoast(
  level: number,
  canRaiseCap: boolean,
  maxed: boolean,
  cost: number | null,
  affordable: boolean,
  short: number,
): string {
  if (canRaiseCap) return VOICE.raiseCap;
  if (maxed) return VOICE.capped;
  if (cost !== null && affordable) {
    return VOICE.ready(cost, wallHpAtLevel(level + 1));
  }
  return VOICE.short(short);
}

/**
 * The wall's upgrade sheet view: the wall's level, the next level's price and
 * HP, the defense it unlocks or upgrades, and whether the purse reaches it.
 * `opts.bought` reports a level just paid for (what it changed and cost).
 * Null when the wall has no levels to buy.
 */
export function wallUpgradeView(
  save: SaveGame,
  def: BuildingDef | undefined,
  policy?: EconomyPolicy,
  opts: { bought?: number | undefined } = {},
): UpgradeSheetView | null {
  if (!def || def.maxLevel <= 0) return null;
  const level = save.buildings.wall ?? 0;
  const maxLevel = effectiveBuildingMaxLevel(save, "wall", def.maxLevel);
  const atCap = level >= maxLevel;
  const canRaiseCap = atCap && hasMaterial(save, "heartwood", 1);
  const maxed = atCap && !canRaiseCap;
  const costs = def.costByLevel;
  const nextCost = buildingUpgradeCost(costs, level, def.maxLevel);
  const cost = canRaiseCap ? 0 : maxed ? null : (nextCost ?? null);
  const affordable =
    canRaiseCap || (cost !== null && hasEnoughGold(save, cost, policy));
  const bought =
    opts.bought !== undefined && opts.bought > 0
      ? boughtView(costs, opts.bought)
      : undefined;
  const short = cost === null ? 0 : Math.max(0, cost - save.gold);
  const choices = wallChoiceGroups(level, save.wallDefenseChoices);
  return {
    title: "Wall",
    level,
    maxLevel,
    cost,
    maxed,
    affordable,
    rows: wallRowsAtCurrentLevel(
      level,
      maxed,
      canRaiseCap,
      save.wallDefenseChoices,
    ),
    roast: wallRoast(level, canRaiseCap, maxed, cost, affordable, short),
    ...(bought ? { bought } : {}),
    ...(choices ? { choices } : {}),
  };
}
