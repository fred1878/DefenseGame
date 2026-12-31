/**
 * What the night report screen shows, built from the night-end summary and the
 * run counters the scene already keeps. Pure: the panel only draws this.
 */
import {
  NIGHT_DAMAGE_SOURCES,
  NIGHT_DAMAGE_TAKEN_SOURCES,
  type NightBuffTally,
  type NightDamageSource,
  type NightDamageTakenSource,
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
  mitigation: readonly NightReportMitigationCell[];
  kills: NightReportShare<NightReportDealtRow>;
};

/** One cell of the Overview's "significant moments". */
export type NightReportMoment = {
  key: string;
  value: string;
  sub: string;
  tone: NightReportTone;
};

/** One row of a Field / Spells meter panel. */
export type NightReportMeterRow = {
  label: string;
  value: string;
  pct: number;
  tone: NightReportTone;
};

/** A labelled list of bars with a formatted total. */
export type NightReportMeter = {
  text: string;
  rows: readonly NightReportMeterRow[];
};

/** One spell row of the Spells tab's table. */
export type NightReportSpellTableRow = {
  name: string;
  school: string;
  /** damage school for the row's dot; null when the spell never dealt damage. */
  family: PresentationFamily | null;
  casts: string;
  hits: string;
  crits: string;
  damage: string;
};

/** The Spells tab: casts, every spell, notables, allies and upkeep. */
export type NightReportSpells = {
  title: string;
  sub: string;
  kpis: readonly NightReportKpi[];
  rows: readonly NightReportSpellTableRow[];
  totalText: string;
  moreNote: string | null;
  notable: readonly NightReportKpi[];
  /** Null when the night raised no allies: the board hides the section. */
  allies: {
    text: string;
    lines: readonly NightReportLine[];
    foot: string;
  } | null;
  discipline: NightReportMeter;
  upkeep: NightReportMeter;
};

/** One row of the Buffs tab: a buff's uptime and average stacks. */
export type NightReportBuffRow = {
  label: string;
  /** Whole-percent uptime, e.g. "42%". */
  uptime: string;
  /** Average live stacks, or "—" for a buff with no stack count. */
  average: string;
  /** Uptime share of the night, for the bar width. */
  pct: number;
};

/** The Buffs tab: the night's buff uptime and stack averages. */
export type NightReportBuffs = {
  title: string;
  sub: string;
  kpis: readonly NightReportKpi[];
  rows: readonly NightReportBuffRow[];
  moreNote: string | null;
};

/** The Field tab: structures, kills by kind, the wall and the breach log. */
export type NightReportField = {
  title: string;
  sub: string;
  dealt: NightReportMeter;
  taken: NightReportMeter;
  slain: NightReportMeter;
  wall: {
    value: string;
    ratio: number;
    fill: number;
    lines: readonly NightReportLine[];
  };
  log: readonly { at: string; text: string }[];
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
  progressNote: string;
  damage: NightReportDamage | null;
  moments: readonly NightReportMoment[];
  spells: NightReportSpells | null;
  buffs: NightReportBuffs | null;
  field: NightReportField | null;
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
      const pct = row.amount / total;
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

/** "02:41": a run-clock reading in minutes and seconds. */
function clock(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "";
  const total = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/** Rows the Spells / Field tables show before folding the rest into a foot. */
const SPELL_TABLE_ROWS = 8;
const KILL_TABLE_ROWS = 8;

/** A list of bars whose widths are shares of the largest row, not the total. */
function topMeter(
  rows: readonly { label: string; amount: number; tone: NightReportTone }[],
): NightReportMeter {
  const amounts = rows.map((row) => Math.max(0, Math.floor(row.amount)));
  const peak = amounts.length > 0 ? Math.max(...amounts) : 0;
  const shown = rows
    .filter((row, i) => amounts[i]! > 0 && row.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .map((row) => ({
      label: row.label,
      value: reportCount(row.amount),
      pct: Math.max(0, row.amount) / peak,
      tone: row.tone,
    }));
  return {
    text: reportCount(amounts.reduce((sum, n) => sum + n, 0)),
    rows: shown,
  };
}

/** The strongest spell school of the night, if any damage landed. */
function topSchool(
  telemetry: NightTelemetrySnapshot,
): { family: PresentationFamily; amount: number } | null {
  let best: { family: PresentationFamily; amount: number } | null = null;
  for (const family of PRESENTATION_FAMILIES) {
    const amount = telemetry.spellSchools[family] ?? 0;
    if (amount > 0 && (!best || amount > best.amount)) {
      best = { family, amount };
    }
  }
  return best;
}

/** The Overview's four "significant moments". */
function buildMoments(telemetry: NightTelemetrySnapshot): NightReportMoment[] {
  const biggest = telemetry.biggestHit ?? null;
  const low = telemetry.wallLow ?? null;
  const counts = (telemetry.waves ?? []).map((w) =>
    Math.max(0, Math.floor(w.spawned)),
  );
  const peak = counts.length > 0 ? Math.max(...counts) : 0;
  const peakIndex = counts.indexOf(peak);
  const school = topSchool(telemetry);
  const at = clock(telemetry.wallLowAtMs);
  return [
    {
      key: "Biggest hit",
      value: biggest ? reportCount(biggest.amount) : "—",
      sub: biggest?.label ?? "no hit recorded",
      tone: "gold",
    },
    {
      key: "Closest call",
      value: low === null ? "—" : `${reportCount(low)} HP`,
      sub: low === null ? "wall untouched" : `Wall${at ? ` · ${at}` : ""}`,
      tone: low === null ? "plain" : "bad",
    },
    {
      key: "Peak wave",
      value: peak > 0 ? `${peak}` : "—",
      sub: peak > 0 ? `Wave ${peakIndex + 1}` : "no wave plan",
      tone: "cold",
    },
    {
      key: "Top school",
      value: school ? reportCount(school.amount) : "—",
      sub: school ? `${SCHOOL_LABEL[school.family]} damage` : "no spell damage",
      tone: "plain",
    },
  ];
}

/** A partial record's present values (a sparse tally has no holes). */
function present<T>(record: Partial<Record<string, T>> | undefined): T[] {
  return Object.values(record ?? {}).filter((value): value is T => {
    return value !== undefined;
  });
}

/** One spell row / the table's spill-over note. */
function spellRows(telemetry: NightTelemetrySnapshot): {
  rows: NightReportSpellTableRow[];
  moreNote: string | null;
} {
  const spells = present(telemetry.spells).sort(
    (a, b) => b.damage - a.damage || b.casts - a.casts,
  );
  const rows = spells.slice(0, SPELL_TABLE_ROWS).map((spell) => ({
    name: spell.name,
    school: spell.school ? SCHOOL_LABEL[spell.school] : "—",
    family: spell.school,
    casts: reportCount(spell.casts),
    hits: reportCount(spell.hits),
    crits: reportCount(spell.crits),
    damage: spell.damage > 0 ? reportCount(spell.damage) : "—",
  }));
  const hidden = spells.length - rows.length;
  return {
    rows,
    moreNote:
      hidden > 0
        ? `${hidden} more spell${hidden === 1 ? "" : "s"} this night.`
        : null,
  };
}

/** The four mini-KPIs above the Spells tab's table. */
function spellKpis(
  telemetry: NightTelemetrySnapshot,
  totals: { casts: number; hits: number; crits: number },
): NightReportKpi[] {
  return [
    {
      key: "Casts",
      value: reportCount(totals.casts),
      sub: "begun this night",
      tone: "plain",
    },
    {
      key: "Hit",
      value: reportCount(totals.hits),
      sub: "casts that landed",
      tone: "good",
    },
    {
      key: "Crits",
      value: reportCount(totals.crits),
      sub: "of those hits",
      tone: "gold",
    },
    {
      key: "Interrupted",
      value: reportCount(telemetry.spellsInterrupted ?? 0),
      sub: "casts cut short",
      tone: "bad",
    },
  ];
}

/** The Spells tab for a night's telemetry. */
function buildNightSpells(
  night: number,
  telemetry: NightTelemetrySnapshot,
): NightReportSpells {
  const spells = present(telemetry.spells);
  const totals = {
    casts: telemetry.spellsCast ?? spells.reduce((sum, s) => sum + s.casts, 0),
    hits: spells.reduce((sum, s) => sum + s.hits, 0),
    crits: spells.reduce((sum, s) => sum + s.crits, 0),
  };
  const damage = spells.reduce((sum, s) => sum + s.damage, 0);
  const biggest = spells.reduce((max, s) => Math.max(max, s.damage), 0);
  const allies = telemetry.allies ?? {
    raised: 0,
    lost: 0,
    kills: 0,
    damage: 0,
  };
  const manual = telemetry.manualCasts ?? 0;
  const auto = telemetry.autoCasts ?? 0;
  const interrupted = telemetry.spellsInterrupted ?? 0;
  // Interrupted casts are already inside the manual / auto counts.
  const castTotal = manual + auto;
  const { rows, moreNote } = spellRows(telemetry);
  // No allies raised, no allies panel: the board drops the empty section.
  const raised = allies.raised > 0;
  return {
    title: "Spells",
    sub: `Night ${night} · ${reportCount(totals.casts)} casts${raised ? ` · ${reportCount(allies.raised)} ${allies.raised === 1 ? "ally" : "allies"} raised` : ""}`,
    kpis: spellKpis(telemetry, totals),
    rows,
    totalText: `${reportCount(damage)} dmg`,
    moreNote,
    notable: [
      {
        key: "Biggest",
        value: biggest > 0 ? reportCount(biggest) : "—",
        sub: "single spell hit",
        tone: "gold",
      },
      {
        key: "Hits",
        value: reportCount(totals.hits),
        sub: "spell hits landed",
        tone: "plain",
      },
      {
        key: "Per cast",
        value:
          totals.casts > 0
            ? reportCount(Math.round(damage / totals.casts))
            : "—",
        sub: "damage per cast",
        tone: "cold",
      },
      {
        key: "Crits",
        value: reportCount(totals.crits),
        sub: "of those hits",
        tone: "gold",
      },
    ],
    allies: raised
      ? {
          text: `${allies.raised} / ${allies.raised + allies.lost}`,
          lines: [
            { label: "Allies raised", value: reportCount(allies.raised) },
            {
              label: "Lost",
              value: reportCount(allies.lost),
              ...(allies.lost > 0 ? { tone: "bad" as const } : {}),
            },
            { label: "Kills credited", value: reportCount(allies.kills) },
          ],
          foot: `${reportCount(allies.damage)} damage from allies.`,
        }
      : null,
    discipline: {
      text: `${reportCount(telemetry.spellsCast ?? castTotal)} casts`,
      rows: [
        {
          label: "Auto-cast",
          value: reportCount(auto),
          pct: castTotal > 0 ? auto / castTotal : 0,
          tone: "cold",
        },
        {
          label: "Manual",
          value: reportCount(manual),
          pct: castTotal > 0 ? manual / castTotal : 0,
          tone: "gold",
        },
        {
          label: "Interrupted",
          value: reportCount(interrupted),
          pct: castTotal > 0 ? interrupted / castTotal : 0,
          tone: "bad",
        },
      ],
    },
    upkeep: {
      text: `${reportCount(telemetry.mitigation.healed)} healed`,
      rows: [
        {
          label: "Healed",
          value: reportCount(telemetry.mitigation.healed),
          pct: 1,
          tone: "good",
        },
        {
          label: "Lifesteal",
          value: reportCount(telemetry.mitigation.lifesteal),
          pct:
            telemetry.mitigation.healed > 0
              ? Math.min(
                  1,
                  telemetry.mitigation.lifesteal / telemetry.mitigation.healed,
                )
              : 0,
          tone: "good",
        },
        {
          label: "Dodged",
          value: reportCount(telemetry.mitigation.dodged),
          pct: 0,
          tone: "cold",
        },
      ],
    },
  };
}

/** Rows the Buffs tab shows before folding the rest into a foot. */
const BUFF_TABLE_ROWS = 10;

/** Uptime share of the night, clamped to 0..1; 0 without a clock. */
function uptimeShare(liveMs: number, elapsedMs: number): number {
  if (!(elapsedMs > 0)) return 0;
  return Math.max(0, Math.min(1, liveMs / elapsedMs));
}

/** Average live stacks over the buff's live time, null when it has none. */
function averageStacks(tally: NightBuffTally): number | null {
  // Callers only pass tallies with live time, so only stack time can be zero.
  if (!(tally.stackMs > 0)) return null;
  return Math.round((tally.stackMs / tally.liveMs) * 10) / 10;
}

/** The Buffs tab for a night's telemetry. */
function buildNightBuffs(
  night: number,
  telemetry: NightTelemetrySnapshot,
): NightReportBuffs {
  const elapsedMs = Math.max(0, telemetry.elapsedMs ?? 0);
  const buffs = present(telemetry.buffs)
    .filter((tally) => tally.liveMs > 0)
    .sort(
      (a, b) =>
        b.liveMs - a.liveMs ||
        b.peakStacks - a.peakStacks ||
        a.label.localeCompare(b.label),
    );
  const rows: NightReportBuffRow[] = buffs
    .slice(0, BUFF_TABLE_ROWS)
    .map((tally) => {
      const avg = averageStacks(tally);
      const pct = uptimeShare(tally.liveMs, elapsedMs);
      return {
        label: tally.label,
        uptime: `${Math.round(pct * 100)}%`,
        average: avg === null ? "—" : avg.toFixed(1),
        pct,
      };
    });
  const totalLiveMs = buffs.reduce((sum, tally) => sum + tally.liveMs, 0);
  const hidden = buffs.length - rows.length;
  const top = buffs[0];
  const peak = buffs.reduce<NightBuffTally | null>(
    (best, tally) =>
      tally.peakStacks > (best?.peakStacks ?? 0) ? tally : best,
    null,
  );
  const peakStacks = peak?.peakStacks ?? 0;
  const tracked = `${buffs.length} ${buffs.length === 1 ? "buff" : "buffs"} tracked`;
  return {
    title: "Buffs",
    sub: `Night ${night} · ${tracked} · ${clock(totalLiveMs)} live`,
    kpis: [
      {
        key: "Top uptime",
        value: top
          ? `${Math.round(uptimeShare(top.liveMs, elapsedMs) * 100)}%`
          : "—",
        sub: top ? top.label : "no buffs recorded",
        tone: "gold",
      },
      {
        key: "Buff time",
        value: clock(totalLiveMs),
        sub: "sum across buffs",
        tone: "cold",
      },
      {
        key: "Buffs tracked",
        value: reportCount(buffs.length),
        sub: "live this night",
        tone: "plain",
      },
      {
        key: "Peak stacks",
        value: peakStacks > 0 ? reportCount(peakStacks) : "—",
        sub: peakStacks > 0 && peak ? peak.label : "no stack buffs",
        tone: "good",
      },
    ],
    rows,
    moreNote:
      hidden > 0
        ? `${hidden} more buff${hidden === 1 ? "" : "s"} tracked this night.`
        : null,
  };
}

/** The Field tab for a night's telemetry and the summary's wall. */
function buildNightField(
  night: number,
  telemetry: NightTelemetrySnapshot,
  summary: NightLootSummary,
): NightReportField {
  const structures = present(telemetry.structures);
  const enemies = present(telemetry.enemies).sort((a, b) => b.slain - a.slain);
  const killed = enemies.reduce((sum, e) => sum + e.slain, 0);
  const spawned = enemies.reduce((sum, e) => sum + e.spawned, 0);
  const lost = structures.reduce((sum, s) => sum + s.lost, 0);
  const shownKills = enemies.slice(0, KILL_TABLE_ROWS);
  const peakKills = shownKills.reduce((max, e) => Math.max(max, e.slain), 0);
  const low = telemetry.wallLow ?? null;
  const lowAt = clock(telemetry.wallLowAtMs);
  return {
    title: "Field",
    sub: `Night ${night} · ${reportCount(structures.length)} structure kinds · ${reportCount(killed)} slain`,
    dealt: topMeter(
      structures.map((s) => ({
        label: s.label,
        amount: s.dealt,
        tone: "cold",
      })),
    ),
    taken: topMeter(
      structures.map((s) => ({ label: s.label, amount: s.taken, tone: "bad" })),
    ),
    slain: {
      text: `${reportCount(killed)} / ${reportCount(spawned)}`,
      rows: shownKills
        .filter((enemy) => enemy.slain > 0)
        .map((enemy) => ({
          label: enemy.name,
          value: reportCount(enemy.slain),
          pct: enemy.slain / peakKills,
          tone: "plain" as const,
        })),
    },
    wall: {
      value: `${summary.wallHp} / ${summary.wallHpMax} HP`,
      ratio: summary.wallRatio,
      fill: summary.wallFill,
      lines: [
        {
          label: "Stood at dawn",
          value: `${summary.wallHp} / ${summary.wallHpMax}`,
        },
        {
          label: "Worst moment",
          value:
            low === null
              ? "—"
              : `${reportCount(low)} HP${lowAt ? ` · ${lowAt}` : ""}`,
        },
        {
          label: "Structures lost",
          value: reportCount(lost),
          ...(lost > 0 ? { tone: "bad" as const } : {}),
        },
      ],
    },
    log: (telemetry.moments ?? []).map((moment) => ({
      at: clock(moment.atMs),
      text: moment.text,
    })),
  };
}

/** The report screen for a finished campaign night. */
export function buildNightReport(
  summary: NightLootSummary,
  counters: NightReportCounters,
): NightReport {
  const t = nightTally(summary, counters);
  const { won, slain, spawned, kept, wallHp } = t;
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
    progressNote: summary.progressNote,
    damage: counters.telemetry
      ? buildNightDamage(summary.night, counters.telemetry)
      : null,
    moments: counters.telemetry ? buildMoments(counters.telemetry) : [],
    spells: counters.telemetry
      ? buildNightSpells(summary.night, counters.telemetry)
      : null,
    buffs: counters.telemetry
      ? buildNightBuffs(summary.night, counters.telemetry)
      : null,
    field: counters.telemetry
      ? buildNightField(summary.night, counters.telemetry, summary)
      : null,
  };
}
