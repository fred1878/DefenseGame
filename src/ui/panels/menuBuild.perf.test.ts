import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { SaveGame } from "../../core/save/saveTypes";
import { createNewSave } from "../../core/save/GameState";
import {
  inventoryPanelCtx,
  panelSave,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import { fakeScene, asScene } from "../../test/fakeScene";
import { rosterStore } from "../../test/rosterStore";
import { getTalentCatalog } from "../../talents/talentCatalog";
import { EndlessModePanel } from "./EndlessModePanel";
import { InventoryPanel } from "./InventoryPanel";
import { ShopPanel } from "./ShopPanel";
import { TalentPanel } from "./TalentPanel";
import { WavePlannerPanel } from "./WavePlannerPanel";

/**
 * Town menu open cost, headless (no browser). Every menu builds its whole
 * overlay up front, so construction time is the JS half of tap → first frame;
 * the rest is canvas text shaping and GPU upload, which only the real audit
 * (`npm run perf:menus`, Playwright) measures.
 *
 * Opt-in: `npm run perf:menus:headless` (PERF=1). Compare on one machine only.
 * `objects` and `texts` are deterministic work counters — same build and save,
 * same numbers on any machine — so they are the regression signal; the
 * millisecond columns are for ranking and for spotting a change in kind.
 */
// The gate implies the benchmark, so a missing PERF in CI cannot skip it into a pass.
const enabled = process.env.PERF === "1" || process.env.MENU_BENCH_GATE === "1";
/** Baseline JSON to compare against (same shape the test prints). */
const BASELINE = process.env.MENU_BENCH_BASELINE ?? "";
/** Record the current numbers as the baseline instead of comparing. */
const WRITE = process.env.MENU_BENCH_WRITE === "1";
/** Fail on more than this growth in a work counter (objects / texts / icons). */
const WORK_REGRESS = 0.1;

const RUNS = 7;
const WARMUP = 2;
/** Enough roster rows to fill the endless / wave-planner viewports. */
const ROSTER = [
  "archer",
  "bruiser",
  "charger",
  "grunt",
  "lobber",
  "skirmisher",
  "ward",
  "zealot",
];

type MenuSpec = {
  /** Menu as the player knows it (matches the ids in scripts/perf/menu-audit.mjs). */
  menu: string;
  /** Building it opens from, for readers of the table. */
  from: string;
  build: () => {
    objects: number;
    texts: number;
    icons: number;
    panel: { destroy(): void };
  };
};

function countBuild(
  scene: ReturnType<typeof fakeScene>,
  panel: { destroy(): void },
  icons = 0,
): {
  objects: number;
  texts: number;
  icons: number;
  panel: { destroy(): void };
} {
  panel.destroy();
  return {
    objects: scene.created.length,
    texts: scene.created.filter((go) => go.kind === "text").length,
    icons,
    panel,
  };
}

function shopMenu(id: "trader" | "blacksmith"): MenuSpec {
  return {
    menu: id,
    from: id === "trader" ? "Market Stall" : "Moon Brazier",
    build: () => {
      const saved = panelSave(1, 5000);
      let save: SaveGame = saved;
      const scene = fakeScene();
      const panel = new ShopPanel(
        asScene(scene),
        () => save,
        (next) => {
          save = next;
        },
        () => undefined,
        shopPanelCtx(id, true),
      );
      return countBuild(scene, panel);
    },
  };
}

/** Painted stepper art the shipped build has; without it a panel builds glyph-text fallbacks. */
const STEPPER_ART = ["uipart_tr-step-less", "uipart_tr-step-more"];

function endlessMenu(): MenuSpec {
  return {
    menu: "endless",
    from: "Haunted Well",
    build: () => {
      const scene = fakeScene({ textures: STEPPER_ART });
      const panel = new EndlessModePanel(
        asScene(scene),
        rosterStore(ROSTER),
        () => undefined,
        () => undefined,
      );
      return countBuild(scene, panel);
    },
  };
}

function wavePlannerMenu(): MenuSpec {
  return {
    menu: "wavePlanner",
    from: "Plague Clinic",
    build: () => {
      const scene = fakeScene({ textures: STEPPER_ART });
      const panel = new WavePlannerPanel(
        asScene(scene),
        rosterStore(ROSTER),
        () => undefined,
        () => undefined,
      );
      return countBuild(scene, panel);
    },
  };
}

function bagMenu(): MenuSpec {
  return {
    menu: "bag",
    from: "Gear header",
    build: () => {
      const saved = panelSave(2, 400);
      let save: SaveGame = saved;
      const scene = fakeScene();
      const panel = new InventoryPanel(
        asScene(scene),
        () => save,
        (next) => {
          save = next;
        },
        () => undefined,
        inventoryPanelCtx,
      );
      return countBuild(scene, panel);
    },
  };
}

function talentsMenu(): MenuSpec {
  return {
    menu: "talents",
    from: "Talent header",
    build: () => {
      let save: SaveGame = {
        ...createNewSave(),
        talents: { ranks: {}, earned: 4 },
        gold: 100,
      };
      const scene = fakeScene();
      // Talent icons are baked into textures on first open — count them.
      let icons = 0;
      Object.assign(scene.textures, {
        addBase64: () => {
          icons++;
        },
        on: () => undefined,
        off: () => undefined,
      });
      const panel = new TalentPanel(
        asScene(scene),
        () => save,
        (next) => {
          save = next;
        },
        () => undefined,
        getTalentCatalog(),
      );
      return countBuild(scene, panel, icons);
    },
  };
}

type Row = {
  menu: string;
  from: string;
  medianMs: number;
  minMs: number;
  objects: number;
  texts: number;
  icons: number;
};

function measure(spec: MenuSpec): Row {
  for (let i = 0; i < WARMUP; i++) spec.build();
  const samples: number[] = [];
  let work = { objects: 0, texts: 0, icons: 0 };
  for (let i = 0; i < RUNS; i++) {
    const t0 = performance.now();
    const built = spec.build();
    samples.push(performance.now() - t0);
    // Counters are deterministic per build; the max keeps a recorded baseline
    // an upper bound instead of one run's snapshot, so jitter cannot flake it.
    work = {
      objects: Math.max(work.objects, built.objects),
      texts: Math.max(work.texts, built.texts),
      icons: Math.max(work.icons, built.icons),
    };
  }
  samples.sort((a, b) => a - b);
  return {
    menu: spec.menu,
    from: spec.from,
    medianMs: Number(samples[Math.floor(samples.length / 2)]!.toFixed(2)),
    minMs: Number(samples[0]!.toFixed(2)),
    objects: work.objects,
    texts: work.texts,
    icons: work.icons,
  };
}

type Counter = "objects" | "texts" | "icons";

function readBaseline(): Map<string, Row> {
  const base = new Map<string, Row>();
  if (!BASELINE || WRITE) return base;
  const saved = JSON.parse(readFileSync(BASELINE, "utf8")) as Row[];
  for (const r of saved) base.set(r.menu, r);
  return base;
}

function recordBaseline(rows: Row[]): void {
  if (!BASELINE || !WRITE) return;
  writeFileSync(BASELINE, `${JSON.stringify(rows, null, 2)}\n`);
  process.stdout.write(`\nmenu-build baseline written: ${BASELINE}\n`);
}

function deltaText(r: Row, key: Counter, base: Map<string, Row>): string {
  const b = base.get(r.menu);
  if (!b) return "new";
  const was = b[key];
  if (was === 0) return r[key] === 0 ? "0%" : "+∞";
  const pct = ((r[key] - was) / was) * 100;
  return `${pct >= 0 ? "+" : ""}${pct.toFixed(0)}%`;
}

function printTable(rows: Row[], base: Map<string, Row>): void {
  const compared = base.size > 0;
  const head = [
    "rank",
    "menu",
    "opens from",
    "median",
    "min",
    "objects",
    "texts",
    "icons",
    ...(compared ? ["Δobj", "Δtxt"] : []),
  ];
  const table = rows.map((r, i) => [
    String(i + 1),
    r.menu,
    r.from,
    `${r.medianMs}ms`,
    `${r.minMs}ms`,
    String(r.objects),
    String(r.texts),
    String(r.icons),
    ...(compared
      ? [deltaText(r, "objects", base), deltaText(r, "texts", base)]
      : []),
  ]);
  const width = head.map((h, c) =>
    Math.max(h.length, ...table.map((t) => t[c]!.length)),
  );
  const line = (cells: string[]) =>
    cells
      .map((c, i) => c.padEnd(width[i]!))
      .join("  ")
      .trimEnd();
  process.stdout.write(
    `\nTown menu build (headless, median of ${RUNS}):\n` +
      `  ${line(head)}\n` +
      table.map((t) => `  ${line(t)}`).join("\n") +
      `\n  perf:menus:headless ${JSON.stringify(rows)}\n`,
  );
}

/** Every counter more than `WORK_REGRESS` above the baseline, named for the log. */
function regressions(rows: Row[], base: Map<string, Row>): string[] {
  const out: string[] = [];
  for (const r of rows) {
    const b = base.get(r.menu);
    if (!b) continue;
    for (const key of ["objects", "texts", "icons"] as const) {
      if (r[key] <= b[key] * (1 + WORK_REGRESS)) continue;
      const pct =
        b[key] === 0
          ? "new"
          : `+${(((r[key] - b[key]) / b[key]) * 100).toFixed(0)}%`;
      out.push(`${r.menu} ${key} ${b[key]} → ${r[key]} (${pct})`);
    }
  }
  return out;
}

/**
 * CI's half of the benchmark: deterministic counters only, never milliseconds.
 * Fails on a menu that builds more than `WORK_REGRESS` over its baseline row, and
 * on a menu with no row at all (a new menu has to be recorded once).
 */
function assertGate(rows: Row[], base: Map<string, Row>): void {
  if (process.env.MENU_BENCH_GATE !== "1") return;
  if (!BASELINE) {
    throw new Error("MENU_BENCH_GATE=1 needs MENU_BENCH_BASELINE=<path>");
  }
  if (base.size === 0) {
    throw new Error(`no baseline rows read from ${BASELINE}`);
  }
  expect(
    rows.filter((r) => !base.has(r.menu)).map((r) => r.menu),
    "a new menu needs a recorded baseline row (MENU_BENCH_WRITE=1)",
  ).toEqual([]);
  expect(
    regressions(rows, base),
    `a Town menu builds more work than its baseline allows (${WORK_REGRESS * 100}%): re-record with MENU_BENCH_WRITE=1 only if the extra objects are intended`,
  ).toEqual([]);
}

describe.skipIf(!enabled)("Town menu build perf", () => {
  it("ranks every Town menu by headless open cost", () => {
    const specs = [
      shopMenu("trader"),
      shopMenu("blacksmith"),
      endlessMenu(),
      wavePlannerMenu(),
      bagMenu(),
      talentsMenu(),
    ];
    const rows = specs.map(measure).sort((a, b) => b.medianMs - a.medianMs);

    recordBaseline(rows);
    const base = readBaseline();
    printTable(rows, base);

    // The table is the product; guard only that every menu was measured.
    expect(rows).toHaveLength(specs.length);
    expect(new Set(rows.map((r) => r.menu)).size).toBe(specs.length);

    assertGate(rows, base);
  });
});
