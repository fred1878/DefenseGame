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
const enabled = process.env.PERF === "1";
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
    work = spec.build();
    samples.push(performance.now() - t0);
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

    if (BASELINE && WRITE) {
      writeFileSync(BASELINE, `${JSON.stringify(rows, null, 2)}\n`);
      process.stdout.write(`\nmenu-build baseline written: ${BASELINE}\n`);
    }
    const base = new Map<string, Row>();
    if (BASELINE && !WRITE) {
      const saved = JSON.parse(readFileSync(BASELINE, "utf8")) as Row[];
      for (const r of saved) base.set(r.menu, r);
    }
    const delta = (r: Row, key: "objects" | "texts" | "icons") => {
      const b = base.get(r.menu);
      if (!b) return "new";
      const was = b[key];
      if (was === 0) return r[key] === 0 ? "0%" : "+∞";
      const pct = ((r[key] - was) / was) * 100;
      return `${pct >= 0 ? "+" : ""}${pct.toFixed(0)}%`;
    };

    const head = [
      "rank",
      "menu",
      "opens from",
      "median",
      "min",
      "objects",
      "texts",
      "icons",
      ...(base.size > 0 ? ["Δobj", "Δtxt"] : []),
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
      ...(base.size > 0 ? [delta(r, "objects"), delta(r, "texts")] : []),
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

    // The table is the product; guard only that every menu was measured.
    expect(rows).toHaveLength(specs.length);
    expect(new Set(rows.map((r) => r.menu)).size).toBe(specs.length);

    // Deterministic counters, so a baseline can fail a real regression.
    if (base.size > 0 && process.env.MENU_BENCH_GATE === "1") {
      const grown = rows.filter((r) => {
        const b = base.get(r.menu);
        if (!b) return false;
        return (["objects", "texts", "icons"] as const).some(
          (k) => r[k] > b[k] * (1 + WORK_REGRESS),
        );
      });
      expect(grown.map((r) => r.menu)).toEqual([]);
    }
  });
});
