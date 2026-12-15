import { readFileSync, writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SaveGame } from "../../core/save/saveTypes";
import { createNewSave } from "../../core/save/GameState";
import {
  inventoryPanelCtx,
  owned,
  panelSave,
  resetGearPanelMemory,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import { fakeScene, asScene } from "../../test/fakeScene";
import { rosterStore } from "../../test/rosterStore";
import { SPELL_ICON_ASSETS } from "../../content/assets";
import { PARCHMENT_GRAIN, PARCHMENT_TEXTURE } from "../../content/parchment";
import { getSpellCatalog } from "../../content/spells";
import type { NightLootSummary } from "../../gear/nightLootSummary";
import { buildNightReport } from "../../gear/nightReportView";
import { getTalentCatalog } from "../../talents/talentCatalog";
import { EndlessModePanel } from "./EndlessModePanel";
import { NightReportPanel } from "./NightReportPanel";
import { InventoryPanel } from "./InventoryPanel";
import { SpellBarSortPanel } from "./SpellBarSortPanel";
import { ShopPanel } from "./ShopPanel";
import { TalentPanel } from "./TalentPanel";
import { WavePlannerPanel } from "./WavePlannerPanel";
import { SaveMenuPanel } from "./SaveMenuPanel";
import {
  gateProblems,
  lowerCounters,
  type Counter,
  type MenuWorkRow as Row,
  parseBaseline,
  serialiseBaseline,
  WORK_REGRESS,
} from "./menuBuildGate";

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
/**
 * Record the current numbers as the baseline instead of comparing. `lower`
 * merges downwards, so recording can only tighten the ceiling: a temporary
 * regression cannot become the new baseline.
 */
const WRITE =
  process.env.MENU_BENCH_WRITE === "1"
    ? "1"
    : process.env.MENU_BENCH_WRITE === "lower"
      ? "lower"
      : "";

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
/**
 * Every rival unlocked: the roster panels build one row per enemy (collapsed
 * groups included), so this is the late-game worst case the small save cannot
 * show. Measured as its own menu id so both cases stay gated.
 */
const LATE_ROSTER = [
  ...ROSTER,
  "reaver",
  "sentinel",
  "hexer",
  "warlock",
  "brute",
  "stalker",
  "pyromancer",
  "juggernaut",
];

type BuildCounters = {
  objects: number;
  texts: number;
  labels: number;
  textures: number;
  icons: number;
  panel: { destroy(): void };
};

type MenuSpec = {
  /** Menu as the player knows it (matches the ids in scripts/perf/menu-audit.mjs). */
  menu: string;
  /** Building it opens from, for readers of the table. */
  from: string;
  build: () => BuildCounters;
};

/**
 * Deterministic work of one build. `labels` counts Texts and BitmapTexts alike,
 * so moving a label onto the atlas cannot look like a saving, and `textures`
 * counts the canvas textures baked (one per atlas face: a panel that baked one
 * per label would show up here).
 */
function countBuild(
  scene: ReturnType<typeof fakeScene>,
  panel: { destroy(): void },
  icons = 0,
): BuildCounters {
  panel.destroy();
  let texts = 0;
  let labels = 0;
  for (const go of scene.created) {
    if (go.kind === "text") texts++;
    if (go.kind === "text" || go.kind === "bitmapText") labels++;
  }
  return {
    objects: scene.created.length,
    texts,
    labels,
    textures: scene.textureBakes.length,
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
      const scene = fakeScene({ bitmapFont: true });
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

function endlessMenu(ids = ROSTER, menu = "endless"): MenuSpec {
  return {
    menu,
    from: "Haunted Well",
    build: () => {
      const scene = fakeScene({ textures: STEPPER_ART, bitmapFont: true });
      const panel = new EndlessModePanel(
        asScene(scene),
        rosterStore(ids),
        () => undefined,
        () => undefined,
      );
      return countBuild(scene, panel);
    },
  };
}

function wavePlannerMenu(ids = ROSTER, menu = "wavePlanner"): MenuSpec {
  return {
    menu,
    from: "Plague Clinic",
    build: () => {
      const scene = fakeScene({ textures: STEPPER_ART, bitmapFont: true });
      const panel = new WavePlannerPanel(
        asScene(scene),
        rosterStore(ids),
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
      const scene = fakeScene({ bitmapFont: true });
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

/**
 * The sheet's shipped art: the four parchment nine-slices, the five grain tiles
 * and every spell icon. A panel built without them draws its flat-paper
 * fallbacks and no icons, so the row would price a menu the player never sees.
 */
const SPELL_SHEET_ART = [
  ...Object.values(PARCHMENT_TEXTURE),
  ...Object.values(PARCHMENT_GRAIN).map((tile) => tile.key),
  ...SPELL_ICON_ASSETS.map((asset) => asset.key),
];

/**
 * The fake scene with the canvas the grain is stamped into. Its texture manager
 * has no `createCanvas` and a loaded tile needs a source size, so without this
 * the bake returns null and every surface draws bare paper. Baked keys are
 * remembered like real textures, so a surface already baked in this open is
 * reused (and not counted twice).
 */
function spellSheetScene(): ReturnType<typeof fakeScene> {
  const scene = fakeScene({ textures: SPELL_SHEET_ART, bitmapFont: true });
  const textures = scene.textures as unknown as {
    exists(key: string): boolean;
    get(key: string): unknown;
    createCanvas?: unknown;
  };
  const exists = textures.exists.bind(textures);
  const get = textures.get.bind(textures);
  const baked = new Set<string>();
  textures.exists = (key) => baked.has(key) || exists(key);
  textures.get = (key) =>
    key.endsWith("_tile")
      ? { getSourceImage: () => ({ width: 64, height: 64 }) }
      : get(key);
  textures.createCanvas = (key: string) => {
    baked.add(key);
    scene.textureBakes.push(key);
    return {
      getContext: () => ({ drawImage: () => undefined }),
      refresh: () => undefined,
    };
  };
  return scene;
}

/**
 * The Daylit Beacon's spell bar sheet: the bar, the selected slot's card, the
 * school chips, the paginated pool and the footer, all built on open. A full
 * bar is the worst case the card can price (every slot has a spell to show).
 */
function spellSortMenu(): MenuSpec {
  return {
    menu: "spellSort",
    from: "Daylit Beacon",
    build: () => {
      const slots = getSpellCatalog()
        .slice(0, 8)
        .map((def) => def.id);
      const save: SaveGame = {
        ...createNewSave(),
        spellBar: { slots, autoCastSpellIds: [] },
      };
      const scene = spellSheetScene();
      const panel = new SpellBarSortPanel(
        asScene(scene),
        save.spellBar,
        () => undefined,
        save,
      );
      // Icon art loaded (not baked): count the icons the sheet draws with it.
      const icons = scene.created.filter(
        (go) =>
          go.kind === "image" && String(go.args[2]).startsWith("spell_icon_"),
      ).length;
      return countBuild(scene, panel, icons);
    },
  };
}

function installSaveSlotStorage(): () => void {
  const items = new Map<string, string>();
  const storage = {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => {
      items.set(k, v);
    },
    removeItem: (k: string) => {
      items.delete(k);
    },
  };
  const g = globalThis as typeof globalThis & { localStorage?: Storage };
  const before = g.localStorage;
  g.localStorage = storage as Storage;
  return () => {
    if (before === undefined) delete g.localStorage;
    else g.localStorage = before;
  };
}

function saveMenuReopenFixture(): ReopenFixture {
  return {
    menu: "saveMenu",
    build: () => {
      installSaveSlotStorage();
      const scene = fakeScene({ bitmapFont: true });
      const save = createNewSave();
      const panel = new SaveMenuPanel(
        asScene(scene),
        () => save,
        () => undefined,
        () => undefined,
      );
      return { panel, scene, reopen: () => panel.reopen() };
    },
  };
}

function saveMenu(): MenuSpec {
  return {
    menu: "saveMenu",
    from: "Daylit Market",
    build: () => {
      const restore = installSaveSlotStorage();
      try {
        const scene = fakeScene({ bitmapFont: true });
        const save = createNewSave();
        const panel = new SaveMenuPanel(
          asScene(scene),
          () => save,
          () => undefined,
          () => undefined,
        );
        return countBuild(scene, panel);
      } finally {
        restore();
      }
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
      const scene = fakeScene({ bitmapFont: true });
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

/** A night-end card with telemetry-rich boards: the late-game worst case. */
function nightReportMenu(
  tab: "overview" | "damage" | "spells" | "field",
): MenuSpec {
  return {
    menu: `report${tab[0]!.toUpperCase()}${tab.slice(1)}`,
    from: "Night-end card",
    build: () => {
      const scene = fakeScene({ bitmapFont: true });
      const panel = new NightReportPanel(
        asScene(scene),
        richNightReport(),
        () => undefined,
      );
      if (tab !== "overview") tapReportTab(scene, tab);
      return countBuild(scene, panel);
    },
  };
}

/** The tap plate the kit made for a testid, fired like a real pointer-up. */
function tapReportTab(scene: ReturnType<typeof fakeScene>, tab: string): void {
  const testid = `defense-report-tab-${tab}`;
  const zone = scene
    .made("rectangle")
    .filter((go) =>
      go
        .callsTo("setData")
        .some((call) => call[0] === "testid" && call[1] === testid),
    )
    .at(-1);
  if (!zone) throw new Error(`no tap zone for ${testid}`);
  zone.emit("pointerup");
}

function richNightReport() {
  const summary: NightLootSummary = {
    won: true,
    night: 18,
    headline: "Night 18 defended!",
    flavor: "Dawn breaks over the settlement.",
    progressNote: "Campaign advances — next defense is night 19.",
    goldEarned: 180,
    goldTotal: 1240,
    goldEarnedText: "+180 gold",
    goldTotalText: "1240 gold",
    items: [
      {
        name: "Warden's Cinderblade",
        rarityLabel: "Rare",
        color: "#facc15",
        sold: false,
      },
      { name: "Ash Ring", rarityLabel: "Magic", color: "#93c5fd", sold: true },
      {
        name: "Ember Sigil",
        rarityLabel: "Magic",
        color: "#93c5fd",
        sold: false,
      },
    ],
    emptyLootText: null,
    soldCount: 1,
    soldGold: 6,
    soldNote: "1 item auto-sold because the bag was full (6 gold)",
    wallHp: 74,
    wallHpMax: 100,
    wallDamage: 26,
    wallText: "74 / 100 HP",
    wallRatio: 0.74,
    wallFill: 0x4ade80,
    structureNote: "Lost 2 palisades · repair 38g",
    vigilsEarned: 1,
  };
  const spells = Object.fromEntries(
    [
      "fire_bolt",
      "meteor",
      "frost_nova",
      "chain_lightning",
      "holy_ward",
      "ember_rain",
    ].map((id, i) => [
      id,
      {
        id,
        name: id.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        school: (i % 2 ? "lightning" : "fire") as "fire" | "lightning",
        casts: 34 - i * 4,
        hits: 33 - i * 4,
        crits: 6 - (i % 3),
        damage: 3180 - i * 320,
      },
    ]),
  );
  return buildNightReport(summary, {
    slain: 68,
    spawned: 72,
    playerHp: 142,
    playerHpMax: 220,
    telemetry: {
      dealt: { weapon: 9840, spells: 7610, structures: 5120, allies: 1610 },
      taken: { melee: 620, ranged: 410, lingering: 310 },
      kills: { weapon: 32, spells: 21, structures: 12, allies: 3 },
      spellSchools: { fire: 7000, lightning: 610 },
      landed: { allies: 620, structures: 3980, wall: 26 },
      mitigation: {
        incoming: 2000,
        landed: 1340,
        dodged: 4,
        healed: 340,
        lifesteal: 186,
      },
      spells,
      enemies: {
        grunt: { id: "grunt", name: "Grunt", spawned: 28, slain: 28 },
        bruiser: { id: "bruiser", name: "Bruiser", spawned: 12, slain: 11 },
        lobber: { id: "lobber", name: "Lobber", spawned: 9, slain: 9 },
      },
      structures: {
        arrow_turret: {
          id: "arrow_turret",
          label: "Arrow turret",
          dealt: 2240,
          taken: 900,
          lost: 1,
        },
        palisade: {
          id: "palisade",
          label: "Palisades",
          dealt: 0,
          taken: 2620,
          lost: 2,
        },
        keg: { id: "keg", label: "Powder keg", dealt: 880, taken: 0, lost: 1 },
      },
      waves: [
        { label: "Wave 1", spawned: 4 },
        { label: "Wave 2", spawned: 9 },
        { label: "Wave 3", spawned: 12 },
        { label: "Wave 4", spawned: 15 },
      ],
      moments: [
        { atMs: 161000, text: "Palisades fell" },
        { atMs: 192000, text: "Wall bottomed at 61 HP" },
      ],
      allies: { raised: 6, lost: 2, kills: 29, damage: 1610 },
      spellsCast: 81,
      spellsInterrupted: 2,
      manualCasts: 50,
      autoCasts: 29,
      biggestHit: { amount: 1180, label: "Meteor · Bruiser" },
      wallLow: 61,
      wallLowAtMs: 192000,
      elapsedMs: 278000,
    },
  });
}

function measure(spec: MenuSpec): Row {
  for (let i = 0; i < WARMUP; i++) spec.build();
  const samples: number[] = [];
  let work = { objects: 0, texts: 0, labels: 0, textures: 0, icons: 0 };
  for (let i = 0; i < RUNS; i++) {
    const t0 = performance.now();
    const built = spec.build();
    samples.push(performance.now() - t0);
    // Counters are deterministic per build; the max keeps a recorded baseline
    // an upper bound instead of one run's snapshot, so jitter cannot flake it.
    work = {
      objects: Math.max(work.objects, built.objects),
      texts: Math.max(work.texts, built.texts),
      labels: Math.max(work.labels, built.labels),
      textures: Math.max(work.textures, built.textures),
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
    labels: work.labels,
    textures: work.textures,
    icons: work.icons,
  };
}

function readBaseline(): Map<string, Row> {
  if (!BASELINE) return new Map();
  try {
    return parseBaseline(readFileSync(BASELINE, "utf8"));
  } catch {
    // A missing file is a first record; a broken one must not read as "empty".
    if (WRITE) return new Map();
    throw new Error(`cannot read the menu-build baseline at ${BASELINE}`);
  }
}

function recordBaseline(rows: Row[], base: Map<string, Row>): void {
  if (!BASELINE || !WRITE) return;
  const next = WRITE === "lower" ? lowerCounters(rows, base) : rows;
  writeFileSync(BASELINE, serialiseBaseline(next));
  process.stdout.write(`\nmenu-build baseline written: ${BASELINE}\n`);
}

function deltaText(r: Row, key: Counter, base: Map<string, Row>): string {
  const b = base.get(r.menu);
  if (!b) return "new";
  const was = b[key];
  // A row recorded before the counter existed has nothing to compare with.
  if (typeof was !== "number") return "—";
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
    "labels",
    "tex",
    "icons",
    ...(compared ? ["Δobj", "Δlbl", "Δtex"] : []),
  ];
  const table = rows.map((r, i) => [
    String(i + 1),
    r.menu,
    r.from,
    `${r.medianMs}ms`,
    `${r.minMs}ms`,
    String(r.objects),
    String(r.texts),
    String(r.labels),
    String(r.textures),
    String(r.icons),
    ...(compared
      ? [
          deltaText(r, "objects", base),
          deltaText(r, "labels", base),
          deltaText(r, "textures", base),
        ]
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

/**
 * CI's half of the benchmark: deterministic counters only, never milliseconds.
 * Fails on growth past `WORK_REGRESS`, on a menu with no baseline row, and on a
 * baseline row that was not measured (so dropping a slow menu cannot pass).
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
    gateProblems(rows, base),
    `a Town menu builds more work than its baseline allows (${WORK_REGRESS * 100}%): re-record with MENU_BENCH_WRITE=1 only if the extra work is intended`,
  ).toEqual([]);
}

type ReopenRow = {
  menu: string;
  freshMs: number;
  closeMs: number;
  reopenMs: number;
  /** Game objects a reopen created; must be 0 for a reused panel. */
  objectsPerReopen: number;
};

function median(samples: readonly number[]): number {
  const sorted = [...samples].sort((a, b) => a - b);
  return Number(sorted[Math.floor(sorted.length / 2)]!.toFixed(2));
}

/** One keep-alive panel, the way Town opens it: fresh scene, save and panel. */
type ReopenFixture = {
  menu: string;
  build: () => {
    panel: { close(): void; destroy(): void };
    scene: ReturnType<typeof fakeScene>;
    reopen: () => void;
  };
};

/** A shop panel the way Town opens it: fresh scene, fresh save, fresh panel. */
function shopReopenFixture(id: "trader" | "blacksmith"): ReopenFixture {
  return {
    menu: id,
    build: () => {
      let save: SaveGame = panelSave(1, 5000);
      const scene = fakeScene({ bitmapFont: true });
      const panel = new ShopPanel(
        asScene(scene),
        () => save,
        (next) => {
          save = next;
        },
        () => undefined,
        shopPanelCtx(id, true),
      );
      return { panel, scene, reopen: () => panel.reopen() };
    },
  };
}

/** Haunted Well: the kept roster, closed and shown again. */
function endlessReopenFixture(): ReopenFixture {
  return {
    menu: "endless",
    build: () => {
      const scene = fakeScene({ textures: STEPPER_ART, bitmapFont: true });
      const panel = new EndlessModePanel(
        asScene(scene),
        rosterStore(ROSTER),
        () => undefined,
        () => undefined,
      );
      return { panel, scene, reopen: () => panel.reopen() };
    },
  };
}

/** Plague Clinic: the kept planner, closed and shown again. */
function waveReopenFixture(): ReopenFixture {
  return {
    menu: "wavePlanner",
    build: () => {
      const scene = fakeScene({ textures: STEPPER_ART, bitmapFont: true });
      const panel = new WavePlannerPanel(
        asScene(scene),
        rosterStore(ROSTER),
        () => undefined,
        () => undefined,
      );
      return { panel, scene, reopen: () => panel.reopen() };
    },
  };
}

/** Talent tree, closed and shown again on the same save. */
function talentReopenFixture(): ReopenFixture {
  return {
    menu: "talents",
    build: () => {
      let save: SaveGame = {
        ...createNewSave(),
        talents: { ranks: {}, earned: 4 },
        gold: 100,
      };
      const scene = fakeScene({ bitmapFont: true });
      Object.assign(scene.textures, {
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
      return { panel, scene, reopen: () => panel.reopen() };
    },
  };
}

/** The spell sheet from a full 8-slot bar, closed and shown again. */
function spellReopenFixture(): ReopenFixture {
  return {
    menu: "spellSort",
    build: () => {
      const slots = getSpellCatalog()
        .slice(0, 8)
        .map((def) => def.id);
      const save: SaveGame = {
        ...createNewSave(),
        spellBar: { slots, autoCastSpellIds: [] },
      };
      const scene = fakeScene({ bitmapFont: true });
      const panel = new SpellBarSortPanel(
        asScene(scene),
        save.spellBar,
        () => undefined,
        save,
      );
      return { panel, scene, reopen: () => panel.reopen(save.spellBar, save) };
    },
  };
}

/**
 * A fresh open against close + reopen of the same panel (the keep-alive path).
 *
 * Timings are JS only — the fake scene builds no canvases, so text shaping and
 * texture upload are absent — which is exactly what this compares: constructing
 * and refreshing a panel versus refreshing the one already built. The
 * deterministic half is `objectsPerReopen`: a reopen that rebuilt anything
 * fails instead of merely looking slower.
 */
function measureReopen(fixture: ReopenFixture): ReopenRow {
  const fresh: number[] = [];
  for (let i = 0; i < WARMUP; i++) fixture.build().panel.destroy();
  for (let i = 0; i < RUNS; i++) {
    const t0 = performance.now();
    const { panel } = fixture.build();
    fresh.push(performance.now() - t0);
    panel.destroy();
  }

  const built = fixture.build();
  const { panel, scene } = built;
  const close: number[] = [];
  const reopen: number[] = [];
  let objectsPerReopen = 0;
  for (let i = 0; i < WARMUP + RUNS; i++) {
    const before = scene.created.length;
    const c0 = performance.now();
    panel.close();
    const c1 = performance.now();
    built.reopen();
    const c2 = performance.now();
    if (i < WARMUP) continue;
    close.push(c1 - c0);
    reopen.push(c2 - c1);
    objectsPerReopen = Math.max(
      objectsPerReopen,
      scene.created.length - before,
    );
  }
  panel.destroy();
  return {
    menu: fixture.menu,
    freshMs: median(fresh),
    closeMs: median(close),
    reopenMs: median(reopen),
    objectsPerReopen,
  };
}

function printReopen(rows: readonly ReopenRow[]): void {
  const head = [
    "menu",
    "fresh open",
    "close",
    "reopen",
    "close+reopen",
    "vs fresh",
  ];
  const table = rows.map((r) => {
    const both = Number((r.closeMs + r.reopenMs).toFixed(2));
    return [
      r.menu,
      `${r.freshMs}ms`,
      `${r.closeMs}ms`,
      `${r.reopenMs}ms`,
      `${both}ms`,
      r.freshMs > 0 ? `${Math.round((both / r.freshMs) * 100)}%` : "—",
    ];
  });
  const width = head.map((h, c) =>
    Math.max(h.length, ...table.map((t) => t[c]!.length)),
  );
  const line = (cells: string[]) =>
    cells
      .map((c, i) => c.padEnd(width[i]!))
      .join("  ")
      .trimEnd();
  process.stdout.write(
    `\nPanel close + reopen vs a fresh open (headless, median of ${RUNS}):\n` +
      `  ${line(head)}\n` +
      table.map((t) => `  ${line(t)}`).join("\n") +
      `\n  perf:menus:reopen ${JSON.stringify(rows)}\n`,
  );
}

/** Taps a warm shop takes to repaint itself: the panel's own zones, by id. */
const SHOP_TAPS = [
  "shop-tab-sell",
  "shop-card-0",
  "shop-card-0",
  "shop-chip-weapons",
  "shop-chip-all",
  "shop-sort",
  "shop-tab-buy",
  "shop-card-0",
  "shop-chip-armour",
  "shop-chip-all",
  "shop-sort",
  "shop-next",
  "shop-prev",
] as const;

/**
 * What a tap may build once the panel is up. Zero: a tap on a built shop
 * repaints the slips, the detail card and the belt it already made, so the tap
 * costs a redraw instead of a build.
 */
const SHOP_TAP_BUDGET = { objects: 0, textures: 0 };

type TapRow = {
  menu: string;
  /** Taps the fixture found and fired. */
  taps: number;
  /** Game objects a repaint created (the gated counter). */
  objectsPerTap: number;
  /** Canvas textures a repaint baked (the gated counter). */
  texturesPerTap: number;
  /** Median JS time per tap, for scale only. */
  tapMs: number;
  /** A fresh open of the same panel, for scale only. */
  freshMs: number;
};

type TapResult = { ms: number; objects: number; textures: number };

/**
 * Fire one e2e tap target like a real pointer-up and report what it built. The
 * harness finds the zone by the point the panel reports, the way the panel
 * tests and the golden e2e taps do.
 */
function tapShopTarget(
  scene: ReturnType<typeof fakeScene>,
  panel: { e2eTapTargets(): Record<string, { x: number; y: number }> },
  id: string,
): TapResult | null {
  const at = panel.e2eTapTargets()[id];
  if (!at) return null;
  const zone = scene
    .made("rectangle")
    .filter(
      (z) =>
        z.x === at.x &&
        z.y === at.y &&
        (z.input as { enabled?: boolean } | undefined)?.enabled !== false,
    )
    .at(-1);
  if (!zone) return null;
  const objects = scene.created.length;
  const textures = scene.textureBakes.length;
  const t0 = performance.now();
  zone.emit("pointerup");
  return {
    ms: performance.now() - t0,
    objects: scene.created.length - objects,
    textures: scene.textureBakes.length - textures,
  };
}

/**
 * The tap → repaint half of the budget: open a shop once, then drive its tabs,
 * chips, sort, pages and cards. The first pass is the warm-up — the first visit
 * to each tab is where the lazily built parts (bands, tags, the detail card)
 * are made — and the second pass is measured, so every tap it fires is a tap on
 * a panel that already knows how to draw that state.
 */
function measureShopTaps(id: "trader" | "blacksmith"): TapRow {
  const build = () => {
    // A shop remembers the chip and order its tab was last left on. Start every
    // build on the defaults: otherwise the warm-up pass leaves a state behind
    // that the measured pass has to build, and the tap budget reads a build.
    resetGearPanelMemory();
    let save: SaveGame = panelSave(3, 5000, [
      owned(1, "iron_sword"),
      owned(2, "leather_cap"),
    ]);
    const scene = fakeScene({ bitmapFont: true });
    const panel = new ShopPanel(
      asScene(scene),
      () => save,
      (next) => {
        save = next;
      },
      () => undefined,
      shopPanelCtx(id, true),
    );
    return { panel, scene };
  };
  const fresh: number[] = [];
  for (let i = 0; i < WARMUP; i++) build().panel.destroy();
  for (let i = 0; i < RUNS; i++) {
    const t0 = performance.now();
    const { panel } = build();
    fresh.push(performance.now() - t0);
    panel.destroy();
  }

  const { panel, scene } = build();
  const run = () =>
    SHOP_TAPS.map((target) => tapShopTarget(scene, panel, target)).filter(
      (r): r is TapResult => r !== null,
    );
  run();
  const samples = run();
  panel.destroy();
  return {
    menu: id,
    taps: samples.length,
    objectsPerTap: Math.max(...samples.map((s) => s.objects)),
    texturesPerTap: Math.max(...samples.map((s) => s.textures)),
    tapMs: median(samples.map((s) => s.ms)),
    freshMs: median(fresh),
  };
}

function printTapBudget(rows: readonly TapRow[]): void {
  const head = ["menu", "taps", "obj/tap", "tex/tap", "tap", "open", "share"];
  const table = rows.map((r) => [
    r.menu,
    String(r.taps),
    String(r.objectsPerTap),
    String(r.texturesPerTap),
    `${r.tapMs}ms`,
    `${r.freshMs}ms`,
    r.freshMs > 0 ? `${Math.round((r.tapMs / r.freshMs) * 100)}%` : "—",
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
    `\nShop tap → repaint (headless, second pass over a built panel):\n` +
      `  ${line(head)}\n` +
      table.map((t) => `  ${line(t)}`).join("\n") +
      `\n  perf:menus:taps ${JSON.stringify(rows)}\n`,
  );
}

/**
 * A 2D context stand-in for the label atlases (shops and the spell sheet). The node test environment has
 * no canvas and the atlas refuses to bake without one, so without this the
 * benchmark would only ever see canvas Texts. Each glyph measures as a fixed
 * fraction of the font size: the bake still runs for real (layout, texture,
 * font data, advances) and the counters stay deterministic. Real text shaping
 * is what `perf:menus` (Playwright) measures.
 */
function installFakeTextCanvas(): () => void {
  const g = globalThis as { document?: unknown };
  const before = g.document;
  const ctx = {
    font: "",
    fillStyle: "",
    textBaseline: "",
    fillText: () => undefined,
    measureText: (s: string) => {
      const px = Number(/(\d+(?:\.\d+)?)px/.exec(ctx.font)?.[1] ?? 16);
      let em = 0;
      for (const ch of s) em += /\d/.test(ch) ? 0.6 : ch === " " ? 0.3 : 0.55;
      return {
        width: em * px,
        fontBoundingBoxAscent: px * 0.8,
        fontBoundingBoxDescent: px * 0.2,
      };
    },
  };
  const canvas = () => ({ width: 0, height: 0, getContext: () => ctx });
  g.document = {
    // A loaded face: the atlas bakes instead of waiting for the font.
    fonts: { check: () => true, load: async () => [] },
    createElement: (tag: string) => (tag === "canvas" ? canvas() : {}),
  };
  return () => {
    if (before === undefined) delete g.document;
    else g.document = before;
  };
}

describe.skipIf(!enabled)("Town menu build perf", () => {
  let restoreCanvas: () => void = () => undefined;
  beforeAll(() => {
    restoreCanvas = installFakeTextCanvas();
  });
  afterAll(() => restoreCanvas());

  it("ranks every Town menu by headless open cost", () => {
    const specs = [
      shopMenu("trader"),
      shopMenu("blacksmith"),
      endlessMenu(),
      wavePlannerMenu(),
      endlessMenu(LATE_ROSTER, "endlessLate"),
      wavePlannerMenu(LATE_ROSTER, "wavePlannerLate"),
      bagMenu(),
      saveMenu(),
      talentsMenu(),
      spellSortMenu(),
      nightReportMenu("overview"),
      nightReportMenu("damage"),
      nightReportMenu("spells"),
      nightReportMenu("field"),
    ];
    const rows = specs.map(measure).sort((a, b) => b.medianMs - a.medianMs);

    const base = readBaseline();
    recordBaseline(rows, base);
    printTable(rows, base);

    // The table is the product; guard only that every menu was measured.
    expect(rows).toHaveLength(specs.length);
    expect(new Set(rows.map((r) => r.menu)).size).toBe(specs.length);

    assertGate(rows, base);
  });

  it("reopens a kept panel for less than a fresh open costs", () => {
    const rows = [
      measureReopen(shopReopenFixture("trader")),
      measureReopen(shopReopenFixture("blacksmith")),
      measureReopen(endlessReopenFixture()),
      measureReopen(waveReopenFixture()),
      measureReopen(spellReopenFixture()),
      measureReopen(talentReopenFixture()),
      measureReopen(saveMenuReopenFixture()),
    ];
    printReopen(rows);
    // Reuse is structural, so the assertion is exact rather than a timing: a
    // reopen that rebuilt the panel would create objects here.
    expect(rows.map((r) => r.objectsPerReopen)).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  it("repaints a shop on a tap without building anything", () => {
    const rows = [measureShopTaps("trader"), measureShopTaps("blacksmith")];
    printTapBudget(rows);
    // Taps are structural too: the spend of a chip, a sort, a page or a card on
    // a built shop is a redraw. A tap that builds a slip, a band or a texture is
    // a tap the player waits for, and this is the budget that catches it.
    for (const r of rows) {
      expect(r.taps).toBeGreaterThan(8);
      expect(r.objectsPerTap).toBeLessThanOrEqual(SHOP_TAP_BUDGET.objects);
      expect(r.texturesPerTap).toBeLessThanOrEqual(SHOP_TAP_BUDGET.textures);
    }
  });
});
