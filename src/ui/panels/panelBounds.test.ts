import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NightTelemetrySnapshot } from "../../combat/nightTelemetry";
import { GAME } from "../../config";
import { spellIconTextureKey } from "../../content/assets";
import { isSpellPoolSelectable } from "../../content/spellPoolReadiness";
import { getSpellCatalog } from "../../content/spells";
import { createNewSave } from "../../core/save/GameState";
import { assembleNightLootSummary } from "../../gear/nightLootSummary";
import { buildNightReport } from "../../gear/nightReportView";
import {
  asScene,
  fakeScene,
  type FakeGameObject,
  type FakeScene,
} from "../../test/fakeScene";
import {
  inventoryPanelCtx,
  owned,
  panelSave,
  resetGearPanelMemory,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import { gearFixture } from "../../test/gearFixture";
import { openPanel } from "../../test/panelHarness";
import { rosterStore } from "../../test/rosterStore";
import { talentFixture } from "../../test/talentFixture";
import { ACTION_BAND } from "../gearPanel/actionBand";
import { EndlessModePanel } from "./EndlessModePanel";
import { InventoryPanel } from "./InventoryPanel";
import { NightLootSummaryPanel } from "./NightLootSummaryPanel";
import { NightReportPanel } from "./NightReportPanel";
import { SaveMenuPanel } from "./SaveMenuPanel";
import { ShopPanel } from "./ShopPanel";
import { SpellBarSortPanel } from "./SpellBarSortPanel";
import { TalentPanel } from "./TalentPanel";
import { WavePlannerPanel } from "./WavePlannerPanel";

/** One drawn box, in canvas pixels. */
type Box = { left: number; top: number; right: number; bottom: number };

function openInventory(save = panelSave(1, 100)) {
  return openPanel(
    save,
    (scene, get, change, dismiss) =>
      new InventoryPanel(scene, get, change, dismiss, inventoryPanelCtx),
  );
}

function openShop(id: "blacksmith" | "trader", save = panelSave(1, 5000)) {
  return openPanel(
    save,
    (scene, get, change, dismiss) =>
      new ShopPanel(scene, get, change, dismiss, shopPanelCtx(id, true)),
  );
}

function openTalent() {
  const scene = fakeScene();
  // The panel listens for its art on the texture manager.
  Object.assign(scene.textures, { on: vi.fn(), off: vi.fn() });
  const save = { ...createNewSave(), talents: { ranks: {}, earned: 4 } };
  const panel = new TalentPanel(
    asScene(scene),
    () => save,
    vi.fn(),
    vi.fn(),
    talentFixture(),
  );
  return { scene, panel };
}

/** More enemy lines than the list viewport holds, so the list scrolls. */
const rosterIds = Array.from({ length: 24 }, (_, i) => `enemy${i}`);

function openWavePlanner() {
  const scene = fakeScene();
  const panel = new WavePlannerPanel(
    asScene(scene),
    rosterStore(rosterIds),
    vi.fn(),
    vi.fn(),
  );
  return { scene, panel };
}

function openEndless() {
  const scene = fakeScene();
  const panel = new EndlessModePanel(
    asScene(scene),
    rosterStore(rosterIds),
    vi.fn(),
    vi.fn(),
  );
  return { scene, panel };
}

function openSaveMenu() {
  const scene = fakeScene();
  const panel = new SaveMenuPanel(
    asScene(scene),
    () => createNewSave(),
    vi.fn(),
    vi.fn(),
    vi.fn(),
  );
  return { scene, panel };
}

const spellIds = getSpellCatalog()
  .filter(isSpellPoolSelectable)
  .map((spell) => spell.id)
  .slice(0, 3);

function openSpellSort() {
  const scene = fakeScene({
    textures: spellIds.map((id) => spellIconTextureKey(id)),
  });
  const panel = new SpellBarSortPanel(
    asScene(scene),
    { slots: spellIds, autoCastSpellIds: [] },
    vi.fn(),
  );
  return { scene, panel };
}

function nightLoot() {
  return assembleNightLootSummary({
    won: true,
    night: 3,
    goldEarned: 40,
    goldTotal: 90,
    wallHp: 82,
    wallHpMax: 100,
    wallDamage: 18,
    drops: [{ baseId: "cap", rarity: "magic", itemLevel: 2, affixes: [] }],
    soldCount: 0,
    soldGold: 0,
    bagFreeSlots: 4,
    catalog: gearFixture(),
  });
}

/** One night of telemetry: enough rows for every report board to draw. */
const NIGHT_TELEMETRY: NightTelemetrySnapshot = {
  dealt: { weapon: 900, spells: 600 },
  taken: { melee: 120 },
  kills: { weapon: 5 },
  spellSchools: { fire: 600 },
  landed: { wall: 120 },
  mitigation: {
    incoming: 300,
    landed: 120,
    dodged: 1,
    healed: 40,
    lifesteal: 20,
  },
  spells: {
    fire_bolt: {
      id: "fire_bolt",
      name: "Fire Bolt",
      school: "fire",
      casts: 9,
      hits: 8,
      crits: 1,
      damage: 600,
    },
  },
  enemies: {
    grunt: { id: "grunt", name: "Grunt", spawned: 8, slain: 6 },
  },
  structures: {
    palisade: {
      id: "palisade",
      label: "Palisades",
      dealt: 0,
      taken: 120,
      lost: 1,
    },
  },
  waves: [{ label: "Wave 1", spawned: 8 }],
  moments: [{ atMs: 5000, text: "Palisades fell" }],
  allies: { raised: 1, lost: 0, kills: 0, damage: 0 },
  spellsCast: 9,
  spellsInterrupted: 0,
  manualCasts: 9,
  autoCasts: 0,
  biggestHit: { amount: 300, label: "Fire Bolt · Grunt" },
  wallLow: 60,
  wallLowAtMs: 4000,
  elapsedMs: 60000,
};

function openNightLoot() {
  const scene = fakeScene();
  const panel = new NightLootSummaryPanel(asScene(scene), nightLoot(), vi.fn());
  return { scene, panel };
}

function openNightReport() {
  const scene = fakeScene();
  const report = buildNightReport(nightLoot(), {
    slain: 6,
    spawned: 8,
    playerHp: 40,
    playerHpMax: 50,
    telemetry: NIGHT_TELEMETRY,
  });
  const panel = new NightReportPanel(asScene(scene), report, vi.fn());
  return { scene, panel };
}

/** The night card and its report make their own root, below the modal depth. */
const NIGHT_LOOT_DEPTH = 400;
const NIGHT_REPORT_DEPTH = 402;

type Harness = ReturnType<typeof openInventory> | ReturnType<typeof openShop>;

/** The overlay's own layer: the container it builds into, by its depth. */
function overlayRoot(scene: FakeScene, depth = 500): FakeGameObject {
  const root = scene
    .made("container")
    .find((c) => c.last("setDepth")?.[0] === depth);
  if (!root) throw new Error(`no overlay root at depth ${depth}`);
  return root;
}

/** A game object's own box, from its centre, its size and its origin. */
function boxOf(o: FakeGameObject, x: number, y: number): Box {
  const w = Number(o.width) || 0;
  const h = Number(o.height) || 0;
  const left = x - w * Number(o.originX ?? 0.5);
  const top = y - h * Number(o.originY ?? 0.5);
  return { left, top, right: left + w, bottom: top + h };
}

/** The boxes a Graphics fills, in canvas pixels from its own origin. */
function graphicsBoxes(o: FakeGameObject, x: number, y: number): Box[] {
  const out: Box[] = [];
  for (const method of ["fillRect", "fillRoundedRect"]) {
    for (const call of o.callsTo(method)) {
      const [fx, fy, w, h] = call as number[];
      out.push({
        left: x + fx!,
        top: y + fy!,
        right: x + fx! + w!,
        bottom: y + fy! + h!,
      });
    }
  }
  return out;
}

/** Every box a layer draws, as canvas pixels. */
function boxesUnder(layer: FakeGameObject): Box[] {
  const out: Box[] = [];
  const visit = (o: FakeGameObject, ox: number, oy: number): void => {
    if (o.destroyed || o.visible === false) return;
    const x = ox + Number(o.x);
    const y = oy + Number(o.y);
    if (o.kind === "graphics") {
      // A Graphics draws in its own frame, so its fills move with it.
      out.push(...graphicsBoxes(o, x, y));
      return;
    }
    if (o.kind === "container") {
      // A container draws nothing itself. Its children keep the parent's frame
      // only while it sits at the parent's origin: a moved layer scrolls them.
      if (Number(o.x) === 0 && Number(o.y) === 0) {
        for (const child of o.list as FakeGameObject[]) visit(child, x, y);
      }
      return;
    }
    out.push(boxOf(o, x, y));
  };
  for (const o of layer.list as FakeGameObject[]) {
    visit(o, Number(layer.x), Number(layer.y));
  }
  return out;
}

/** Every box the overlay's own layer draws, as canvas pixels. */
function drawnBoxes(scene: FakeScene, depth = 500): Box[] {
  return boxesUnder(overlayRoot(scene, depth));
}

/** What the panel draws outside the canvas, as readable lines. */
function offCanvas(scene: FakeScene, depth = 500): string[] {
  return drawnBoxes(scene, depth)
    .filter(
      (b) =>
        b.left < 0 ||
        b.top < 0 ||
        b.right > GAME.width ||
        b.bottom > GAME.height,
    )
    .map((b) => `box ${b.left},${b.top} -> ${b.right},${b.bottom}`);
}

/** The bar's band: the taps below the detail card, and how far they reach. */
function barBand(h: Harness) {
  const taps = h.panel.e2eTapTargets();
  const ids = Object.keys(taps).filter(
    (id) => taps[id]!.y > ACTION_BAND.detailBottom,
  );
  expect(ids.length).toBeGreaterThan(0);
  const zones = ids.map((id) => h.zone(id));
  const tops = zones.map((z) => Number(z.y) - Number(z.height) / 2);
  const feet = zones.map((z) => Number(z.y) + Number(z.height) / 2);
  return { top: Math.min(...tops), bottom: Math.max(...feet) };
}

/** The detail card's plate: the 16..524 box that reaches furthest down. */
function cardBottom(scene: FakeScene): number {
  return Math.max(
    ...drawnBoxes(scene)
      .filter((b) => b.left === 16 && b.right === 16 + 508)
      .map((b) => b.bottom),
  );
}

/** Footnote label anchor (hidden when empty, still laid out on the band). */
function footnoteAnchorY(scene: FakeScene): number {
  const foot = scene
    .made("text")
    .find((t) => !t.destroyed && Number(t.y) === ACTION_BAND.footnoteY);
  expect(foot).toBeDefined();
  return ACTION_BAND.footnoteY;
}

/** The list's clip rect: the mask the roster panels draw the viewport with. */
function listClip(scene: FakeScene): Box {
  const mask = scene
    .made("make.graphics")
    .find((g) => g.callsTo("fillRect").length > 0);
  if (!mask) throw new Error("no list mask");
  const [x, y, w, h] = mask.callsTo("fillRect")[0] as number[];
  return { left: x!, top: y!, right: x! + w!, bottom: y! + h! };
}

/** The scrolled list layer: the container the roster panels clip with the mask. */
function listLayer(scene: FakeScene): FakeGameObject {
  const layer = scene
    .made("container")
    .find((c) => c.callsTo("enableFilters").length > 0);
  if (!layer) throw new Error("no clipped list layer");
  return layer;
}

/** Boxes the list builds that the clip still shows, in canvas pixels. */
function listRows(scene: FakeScene): Box[] {
  const clip = listClip(scene);
  return boxesUnder(listLayer(scene)).filter(
    (b) =>
      b.right > clip.left &&
      b.left < clip.right &&
      b.bottom > clip.top &&
      b.top < clip.bottom,
  );
}

/** What the list draws outside its column or the canvas, as readable lines. */
function listFaults(scene: FakeScene): string[] {
  const clip = listClip(scene);
  return listRows(scene)
    .filter(
      (b) =>
        b.left < clip.left ||
        b.right > clip.right ||
        b.top < 0 ||
        b.bottom > GAME.height,
    )
    .map((b) => `box ${b.left},${b.top} -> ${b.right},${b.bottom}`);
}

/** Fire the tap plate the kit made for a testid, as a pointer-up would. */
function tapTestId(scene: FakeScene, testid: string): void {
  const zone = scene
    .made("rectangle")
    .filter((o) =>
      o.callsTo("setData").some((c) => c[0] === "testid" && c[1] === testid),
    )
    .at(-1);
  if (!zone) throw new Error(`no tap zone for ${testid}`);
  zone.emit("pointerup");
}

describe("gear overlay panels stay inside the 540×1200 canvas", () => {
  // A reopened panel keeps its tab, filter and page, so each case starts fresh.
  beforeEach(resetGearPanelMemory);
  afterEach(resetGearPanelMemory);

  it("draws the inventory inside the canvas on every tab", () => {
    const h = openInventory(panelSave(2, 0, [owned(1, "leather_cap")]));
    expect(offCanvas(h.scene)).toEqual([]);
    // The expanded card grows upward, so the tallest card is the one to check.
    h.tap("inv-bag-0");
    expect(offCanvas(h.scene)).toEqual([]);
    h.tap("inv-tab-consumables");
    expect(offCanvas(h.scene)).toEqual([]);
    h.tap("inv-tab-uniques");
    expect(offCanvas(h.scene)).toEqual([]);
    h.tap("inv-codex-group-sets");
    expect(offCanvas(h.scene)).toEqual([]);
    h.panel.destroy();
  });

  it("draws the shop inside the canvas on every tab", () => {
    const h = openShop(
      "blacksmith",
      panelSave(1, 0, [owned(1, "leather_cap")]),
    );
    expect(offCanvas(h.scene)).toEqual([]);
    h.tap("shop-card-0");
    expect(offCanvas(h.scene)).toEqual([]);
    h.tap("shop-tab-sell");
    h.tap("shop-card-0");
    expect(offCanvas(h.scene)).toEqual([]);
    h.tap("shop-level-upgrade");
    expect(offCanvas(h.scene)).toEqual([]);
    h.panel.destroy();

    const trader = openShop(
      "trader",
      panelSave(2, 0, [owned(1, "rusty_sword")]),
    );
    expect(offCanvas(trader.scene)).toEqual([]);
    trader.tap("shop-tab-wants");
    expect(offCanvas(trader.scene)).toEqual([]);
    trader.panel.destroy();
  });

  const sweeps: {
    name: string;
    open: () => { scene: FakeScene };
    depth?: number;
  }[] = [
    { name: "talent", open: openTalent },
    { name: "wave planner", open: openWavePlanner },
    { name: "endless", open: openEndless },
    { name: "save menu", open: openSaveMenu },
    { name: "spell bar sort", open: openSpellSort },
    { name: "night loot", open: openNightLoot, depth: NIGHT_LOOT_DEPTH },
  ];

  it.each(sweeps)("draws the $name inside the canvas", ({ open, depth }) => {
    expect(offCanvas(open().scene, depth)).toEqual([]);
  });

  it.each([
    { name: "wave planner", open: openWavePlanner },
    { name: "endless", open: openEndless },
  ])("keeps the $name list rows inside their column", ({ open }) => {
    const { scene } = open();
    expect(listRows(scene).length).toBeGreaterThan(0);
    expect(listFaults(scene)).toEqual([]);
    // Scroll to the end: the rows the clip hides must not count as faults.
    scene.input.emit("wheel", {}, [], 0, 10_000);
    expect(listLayer(scene).y).toBeLessThan(listClip(scene).top);
    expect(listFaults(scene)).toEqual([]);
  });

  it("draws every night report board inside the canvas", () => {
    const { scene, panel } = openNightReport();
    expect(offCanvas(scene, NIGHT_REPORT_DEPTH)).toEqual([]);
    for (const board of ["damage", "spells", "field"] as const) {
      tapTestId(scene, `defense-report-tab-${board}`);
      expect(panel.board()).toBe(board);
      expect(offCanvas(scene, NIGHT_REPORT_DEPTH)).toEqual([]);
    }
  });

  const stackCases: { name: string; open: () => Harness; card: string }[] = [
    {
      name: "inventory",
      open: () => openInventory(panelSave(2, 0, [owned(1, "leather_cap")])),
      card: "inv-bag-0",
    },
    {
      name: "shop",
      open: () =>
        openShop("blacksmith", panelSave(1, 5000, [owned(1, "leather_cap")])),
      card: "shop-card-0",
    },
  ];

  it.each(stackCases)(
    "stacks the $name card and action bar inside the canvas",
    ({ open, card }) => {
      const h = open();
      h.tap(card);
      const bar = barBand(h);
      // The bar sits where the shared band says, clear of the card and the edge.
      expect(bar.top).toBe(ACTION_BAND.actionY);
      expect(bar.bottom).toBe(ACTION_BAND.actionY + ACTION_BAND.actionH);
      expect(bar.bottom).toBeLessThanOrEqual(GAME.height - 8);
      expect(cardBottom(h.scene)).toBe(ACTION_BAND.detailBottom);
      expect(cardBottom(h.scene)).toBeLessThanOrEqual(bar.top);
      h.panel.destroy();
    },
  );

  it("keeps the inventory footnote under the bar", () => {
    const h = openInventory(panelSave(2, 0, [owned(1, "leather_cap")]));
    h.tap("inv-bag-0");
    const bar = barBand(h);
    const foot = footnoteAnchorY(h.scene);
    expect(foot).toBe(ACTION_BAND.footnoteY);
    expect(foot - 8).toBeGreaterThanOrEqual(bar.bottom);
    expect(foot + 8).toBeLessThanOrEqual(GAME.height);
    h.panel.destroy();
  });

  it("draws no shop footnote label under the bar", () => {
    const h = openShop(
      "blacksmith",
      panelSave(1, 5000, [owned(1, "leather_cap")]),
    );
    h.tap("shop-tab-sell");
    h.tap("shop-sellAll");
    expect(
      h.scene
        .made("text")
        .some((t) => !t.destroyed && Number(t.y) === ACTION_BAND.footnoteY),
    ).toBe(false);
    h.panel.destroy();
  });
});
