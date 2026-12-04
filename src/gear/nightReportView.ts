/**
 * What the night report screen shows, built from the night-end summary and the
 * run counters the scene already keeps. Pure: the panel only draws this.
 */
import {
  NIGHT_DAMAGE_SOURCES,
  NIGHT_DAMAGE_TAKEN_SOURCES,
  type NightDamageSource,
  type NightDamageTakenSource,
  type NightLandedTarget,
  type NightTelemetrySnapshot,
} from "../combat/nightTelemetry";
import {
  PRESENTATION_FAMILIES,
  type PresentationFamily,
} from "../combat/rules/damageTypes";
import type { NightLootSummary } from "./nightLootSummary";

/** Accent used for a report number or line. */
export type NightReportTone = "plain" | "gold" | "good" | "bad" | "cold";

/** One plate of the report's KPI grid. */
export type NightReportKpi = {
  key: string;
  value: string;
  sub: string;
  tone: NightReportTone;
};

/** A label / value line inside a report panel. */
export type NightReportLine = {
  label: string;
  value: string;
  tone?: NightReportTone;
};

/** A kept (or auto-sold) drop, as the report lists it. */
export type NightReportSpoil = {
  name: string;
  rarity: string;
  color: string;
  sold: boolean;
};

/** Run counters the scene holds when the night ends. */
export type NightReportCounters = {
  slain: number;
  spawned: number;
  playerHp: number;
  playerHpMax: number;
  /** Damage dealt / taken and kills; without it the report has no Damage tab. */
  telemetry?: NightTelemetrySnapshot;
};

/** One Damage-tab row: a source's share of the total. */
export type NightReportDamageRow = {
  label: string;
  amount: number;
  text: string;
  pct: number;
  pctText: string;
};

export type NightReportDealtRow = NightReportDamageRow & {
  source: NightDamageSource;
};

export type NightReportTakenRow = NightReportDamageRow & {
  source: NightDamageTakenSource;
};

export type NightReportSpellRow = NightReportDamageRow & {
  source: PresentationFamily;
};

/** The hero plus everything else an enemy hit landed on. */
export type NightReportLandedSource = "hero" | NightLandedTarget;

export type NightReportLandedRow = NightReportDamageRow & {
  source: NightReportLandedSource;
};

/** One cell of the Damage tab's mitigation strip. */
export type NightReportMitigationCell = {
  key: string;
  value: string;
  tone: NightReportTone;
};

/** One bar's worth of rows plus its formatted total. */
export type NightReportShare<Row> = {
  text: string;
  rows: readonly Row[];
};

/**
 * The Damage tab: damage dealt (with the spell share by school), damage taken
 * and kills, each by source.
 */
export type NightReportDamage = {
  title: string;
  sub: string;
  dealt: NightReportShare<NightReportDealtRow>;
  spells: NightReportShare<NightReportSpellRow>;
  taken: NightReportShare<NightReportTakenRow>;
  landed: NightReportShare<NightReportLandedRow>;
  mitigation: readonly NightReportMitigationCell[];
  kills: NightReportShare<NightReportDealtRow>;
};

export type NightReport = {
  night: number;
  won: boolean;
  kicker: string;
  title: string;
  sub: string;
  seal: { label: string; lost: boolean };
  verdict: { title: string; body: string; lost: boolean };
  kpis: readonly NightReportKpi[];
  ledger: readonly NightReportLine[];
  wall: {
    value: string;
    ratio: number;
    fill: number;
    lines: readonly NightReportLine[];
    note: string | null;
  };
  spoils: readonly NightReportSpoil[];
  spoilsNote: string | null;
  emptyLootText: string;
  progressNote: string;
  damage: NightReportDamage | null;
};

/** "1,240": grouped whole numbers, never negative. */
function reportCount(n: number): string {
  const v = Math.max(0, Math.floor(n));
  return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** A signed line value: "+180" / "−26" / "0" (a true minus sign). */
function signed(n: number, sign: "+" | "−"): string {
  return n > 0 ? `${sign}${reportCount(n)}` : reportCount(n);
}

const DEALT_LABEL: Record<NightDamageSource, string> = {
  weapon: "Weapon",
  spells: "Spells",
  structures: "Structures",
  allies: "Allies",
  other: "Other",
};
const TAKEN_LABEL: Record<NightDamageTakenSource, string> = {
  melee: "Melee",
  ranged: "Ranged",
  lingering: "Lingering",
};
const LANDED_ORDER = [
  "hero",
  "allies",
  "structures",
  "wall",
] as const satisfies readonly NightReportLandedSource[];
const LANDED_LABEL: Record<NightReportLandedSource, string> = {
  hero: "Hero",
  allies: "Allies",
  structures: "Structures",
  wall: "Wall",
};
const SCHOOL_LABEL: Record<PresentationFamily, string> = {
  physical: "Physical",
  fire: "Fire",
  frost: "Frost",
  lightning: "Lightning",
  water: "Water",
  shadow: "Shadow",
  arcane: "Arcane",
};

/** Row list for one share bar: non-zero rows in display order, with percents. */
function shareRows<S extends string>(
  order: readonly S[],
  labels: Record<S, string>,
  amounts: Partial<Record<S, number>>,
): {
  text: string;
  rows: Array<NightReportDamageRow & { source: S }>;
} {
  const counted = order.map((source) => ({
    source,
    amount: Math.max(0, Math.floor(amounts[source] ?? 0)),
  }));
  const total = counted.reduce((sum, row) => sum + row.amount, 0);
  const rows = counted
    .filter((row) => row.amount > 0)
    .map((row) => {
      const pct = total > 0 ? row.amount / total : 0;
      return {
        source: row.source,
        label: labels[row.source],
        amount: row.amount,
        text: reportCount(row.amount),
        pct,
        // Keep a source that landed at least once visible next to a big one.
        pctText: pct > 0 && pct < 0.01 ? "<1%" : `${Math.round(pct * 100)}%`,
      };
    });
  return { text: reportCount(total), rows };
}

/**
 * "Where it landed": the hero's share is the damage-taken total, and the wall's
 * share is HP it lost, not damage it dealt back.
 */
function landedShares(
  telemetry: NightTelemetrySnapshot,
): NightReportShare<NightReportLandedRow> {
  const heroTaken = NIGHT_DAMAGE_TAKEN_SOURCES.reduce(
    (sum, key) => sum + (telemetry.taken[key] ?? 0),
    0,
  );
  const landed = shareRows(LANDED_ORDER, LANDED_LABEL, {
    hero: heroTaken,
    allies: telemetry.landed.allies ?? 0,
    structures: telemetry.landed.structures ?? 0,
    wall: telemetry.landed.wall ?? 0,
  });
  const rows = landed.rows.map((row) =>
    row.source === "wall" ? { ...row, text: `${row.text} HP` } : row,
  );
  return { ...landed, rows };
}

/** The Damage tab for a night's telemetry. */
function buildNightDamage(
  night: number,
  telemetry: NightTelemetrySnapshot,
): NightReportDamage {
  const dealt = shareRows(NIGHT_DAMAGE_SOURCES, DEALT_LABEL, telemetry.dealt);
  const taken = shareRows(
    NIGHT_DAMAGE_TAKEN_SOURCES,
    TAKEN_LABEL,
    telemetry.taken,
  );
  const kills = shareRows(NIGHT_DAMAGE_SOURCES, DEALT_LABEL, telemetry.kills);
  const spells = shareRows(
    PRESENTATION_FAMILIES,
    SCHOOL_LABEL,
    telemetry.spellSchools,
  );
  const landed = landedShares(telemetry);

  const mitigation = telemetry.mitigation;
  const armourPct =
    mitigation.incoming > 0
      ? Math.round(
          Math.max(
            0,
            Math.min(1, 1 - mitigation.landed / mitigation.incoming),
          ) * 100,
        )
      : null;
  return {
    title: "Damage",
    sub: `Night ${night} · ${dealt.text} dealt · ${taken.text} taken`,
    dealt,
    spells,
    taken,
    landed,
    mitigation: [
      {
        key: "Armour",
        value: armourPct === null ? "—" : `${armourPct}%`,
        tone: "gold",
      },
      {
        key: "Dodged",
        value: reportCount(mitigation.dodged),
        tone: "cold",
      },
      {
        key: "Healed",
        value: reportCount(mitigation.healed),
        tone: "good",
      },
      {
        key: "Lifesteal",
        value: reportCount(mitigation.lifesteal),
        tone: "good",
      },
    ],
    kills: { ...kills, text: `${kills.text} slain` },
  };
}

/** The night's counted figures, floored so a bad counter cannot go negative. */
type NightTally = {
  won: boolean;
  slain: number;
  spawned: number;
  living: number;
  playerHp: number;
  playerHpMax: number;
  kept: number;
  wallHp: number;
  wallMax: number;
};

function nightTally(
  summary: NightLootSummary,
  counters: NightReportCounters,
): NightTally {
  const slain = Math.max(0, Math.floor(counters.slain));
  const spawned = Math.max(0, Math.floor(counters.spawned));
  return {
    won: summary.won,
    slain,
    spawned,
    living: Math.max(0, spawned - slain),
    playerHp: Math.max(0, Math.floor(counters.playerHp)),
    playerHpMax: Math.max(1, Math.floor(counters.playerHpMax)),
    kept: summary.items.filter((item) => !item.sold).length,
    wallHp: Math.max(0, Math.floor(summary.wallHp)),
    wallMax: Math.max(0, Math.floor(summary.wallHpMax)),
  };
}

/** The six KPI plates: the night's counters, gold and spoils. */
function nightKpis(summary: NightLootSummary, t: NightTally): NightReportKpi[] {
  const {
    slain,
    spawned,
    living,
    playerHp,
    playerHpMax,
    kept,
    wallHp,
    wallMax,
  } = t;
  return [
    {
      key: "ENEMIES SLAIN",
      value: spawned > 0 ? `${slain} / ${spawned}` : `${slain}`,
      sub:
        spawned > 0
          ? living > 0
            ? `${living} still standing`
            : "none left standing"
          : "no fixed spawn plan",
      tone: living > 0 ? "plain" : "good",
    },
    {
      key: "HERO",
      value: `${playerHp} / ${playerHpMax}`,
      sub: playerHp > 0 ? "standing at dawn" : "fell this night",
      tone: playerHp > 0 ? "plain" : "bad",
    },
    {
      key: "WALL",
      value: `${wallHp} / ${wallMax}`,
      sub:
        summary.wallDamage > 0
          ? `${signed(summary.wallDamage, "−")} this night`
          : "untouched",
      tone: wallHp <= 0 ? "bad" : "plain",
    },
    {
      key: "GOLD EARNED",
      value: signed(summary.goldEarned, "+"),
      sub: `${reportCount(summary.goldTotal)} in the purse`,
      tone: "gold",
    },
    {
      key: "VIGILS",
      value: signed(summary.vigilsEarned, "+"),
      sub: "earned this night",
      tone: "cold",
    },
    {
      key: "SPOILS",
      value: `${kept} kept`,
      sub:
        summary.soldCount > 0
          ? `${summary.soldCount} auto-sold · ${reportCount(summary.soldGold)} g`
          : "nothing auto-sold",
      tone: kept > 0 ? "gold" : "plain",
    },
  ];
}

/** The report screen for a finished campaign night. */
export function buildNightReport(
  summary: NightLootSummary,
  counters: NightReportCounters,
): NightReport {
  const t = nightTally(summary, counters);
  const { won, slain, spawned, kept, wallHp, wallMax } = t;
  const kpis = nightKpis(summary, t);

  const ledger: NightReportLine[] = [
    {
      label: "Gold earned",
      value: signed(summary.goldEarned, "+"),
      tone: "gold",
    },
    ...(summary.soldCount > 0
      ? [
          {
            label: "Auto-sold",
            value: `${summary.soldCount} · ${reportCount(summary.soldGold)} g`,
          },
        ]
      : []),
    { label: "Vigils", value: signed(summary.vigilsEarned, "+"), tone: "cold" },
    { label: "Drops kept", value: `${kept}` },
    {
      label: "Total gold",
      value: reportCount(summary.goldTotal),
      tone: "gold",
    },
  ];

  return {
    night: summary.night,
    won,
    kicker: "Night report",
    title: `Night ${summary.night}`,
    sub:
      spawned > 0
        ? `${won ? "Survived" : "Lost"} · ${slain} of ${spawned} slain`
        : `${won ? "Survived" : "Lost"} · ${slain} slain`,
    seal: { label: won ? "Survived" : "Lost", lost: !won },
    verdict: {
      title: won
        ? "The wall held."
        : wallHp <= 0
          ? "The wall fell."
          : "The night was lost.",
      body: summary.flavor,
      lost: !won,
    },
    kpis,
    ledger,
    wall: {
      value: `${wallHp} / ${wallMax} HP`,
      ratio: summary.wallRatio,
      fill: summary.wallFill,
      lines: [
        { label: "Damage taken", value: signed(summary.wallDamage, "−") },
        {
          label: "Wall at dawn",
          value: `${wallHp} / ${wallMax}`,
          ...(wallHp <= 0 ? { tone: "bad" as const } : {}),
        },
      ],
      note: summary.structureNote,
    },
    spoils: summary.items.map((item) => ({
      name: item.name,
      rarity: item.rarityLabel,
      color: item.color,
      sold: item.sold,
    })),
    spoilsNote: summary.soldNote ?? "Every kept drop waits in town.",
    emptyLootText: summary.emptyLootText ?? "No loot this night.",
    progressNote: summary.progressNote,
    damage: counters.telemetry
      ? buildNightDamage(summary.night, counters.telemetry)
      : null,
  };
}
