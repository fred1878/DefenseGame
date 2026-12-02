/**
 * The comparison half of the Town menu benchmark (`menuBuild.perf.test.ts`).
 *
 * Kept pure and apart from the benchmark so CI's gate can be tested without
 * building a menu: it only ever looks at the deterministic work counters
 * (`objects` / `texts` / `labels` / `textures` / `icons`), never at the
 * millisecond columns.
 */

/** One measured menu, as printed and as recorded in the baseline file. */
export type MenuWorkRow = {
  menu: string;
  from: string;
  medianMs: number;
  minMs: number;
  objects: number;
  /** Canvas Texts only. */
  texts: number;
  /** Every label, canvas Text and BitmapText alike: the budget that matters. */
  labels: number;
  /** Canvas textures the build baked (the label atlases: one per face). */
  textures: number;
  icons: number;
};

export type Counter = "objects" | "texts" | "labels" | "textures" | "icons";

/**
 * Allowed growth over the baseline, as a fraction. Deterministic counters do
 * not jitter, so this is headroom for a deliberate small addition, not noise.
 */
export const WORK_REGRESS = 0.1;

const COUNTERS: readonly Counter[] = [
  "objects",
  "texts",
  "labels",
  "textures",
  "icons",
];

/** Baseline file → rows keyed by menu id. Tolerates a file that is not an array. */
export function parseBaseline(text: string): Map<string, MenuWorkRow> {
  const base = new Map<string, MenuWorkRow>();
  let saved: unknown;
  try {
    saved = JSON.parse(text);
  } catch {
    throw new Error("menu-build baseline is not valid JSON");
  }
  if (!Array.isArray(saved))
    throw new Error("menu-build baseline is not an array");
  for (const row of saved as MenuWorkRow[]) {
    if (typeof row?.menu === "string") base.set(row.menu, row);
  }
  return base;
}

/** Rows as the baseline file stores them. */
export function serialiseBaseline(rows: readonly MenuWorkRow[]): string {
  return `${JSON.stringify(rows, null, 2)}\n`;
}

/**
 * The most forgiving merge of two measurements: the lower value of every
 * counter. Used by `MENU_BENCH_WRITE=lower`, so recording can only ever tighten
 * the ceiling — a temporary regression cannot become the new baseline.
 */
export function lowerCounters(
  rows: readonly MenuWorkRow[],
  base: Map<string, MenuWorkRow>,
): MenuWorkRow[] {
  return rows.map((r) => {
    const b = base.get(r.menu);
    if (!b) return r;
    const lowered = { ...r };
    for (const key of COUNTERS) {
      lowered[key] = Math.min(r[key], b[key]);
    }
    return lowered;
  });
}

/** `"40 → 47 (+18%)"` for a counter that grew past the allowance. */
function growth(before: number, now: number): string {
  const pct =
    before === 0 ? "new" : `+${(((now - before) / before) * 100).toFixed(0)}%`;
  return `${before} → ${now} (${pct})`;
}

/**
 * Every way the measurement violates the baseline, named for the CI log:
 *
 * - a measured menu with no baseline row (a new menu must be recorded once);
 * - a counter more than `WORK_REGRESS` over its row;
 * - a baseline row that was not measured — otherwise deleting the slow menu
 *   from the fixture list would "fix" a red build.
 */
export function gateProblems(
  rows: readonly MenuWorkRow[],
  base: Map<string, MenuWorkRow>,
): string[] {
  const problems: string[] = [];
  const measured = new Set(rows.map((r) => r.menu));
  for (const row of rows) {
    const b = base.get(row.menu);
    if (!b) {
      problems.push(
        `${row.menu}: no baseline row (record it with MENU_BENCH_WRITE=1)`,
      );
      continue;
    }
    for (const key of COUNTERS) {
      // A baseline recorded before a counter existed has no ceiling for it
      // (undefined compares false): re-record to start gating it.
      if (row[key] > b[key] * (1 + WORK_REGRESS)) {
        problems.push(`${row.menu} ${key} ${growth(b[key], row[key])}`);
      }
    }
  }
  for (const menu of base.keys()) {
    if (!measured.has(menu)) {
      problems.push(
        `${menu}: in the baseline but not measured (measure it, or re-record to drop it)`,
      );
    }
  }
  return problems;
}
