import type Phaser from "phaser";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NightLootSummary } from "../../gear/nightLootSummary";
import type { NightReport } from "../../gear/nightReportView";
import { buildNightReport } from "../../gear/nightReportView";
import type { GearPanelContext } from "../gearPanel/gearPanelLogic";
import type { CodexPageView } from "../gearPanel/codexView";
import { DgKit } from "../gearPanel/dgPanelKit";
import { CODEX_GROUPS } from "../../gear/uniqueCodex";
import {
  inventoryPanelCtx,
  panelSave,
  resetGearPanelMemory,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import { restoreFontLoading } from "../../test/fontLoading";
import { openPanel } from "../../test/panelHarness";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { CodexGrid } from "./codexGrid";
import { InventoryPanel } from "./InventoryPanel";
import { NightLootSummaryPanel } from "./NightLootSummaryPanel";
import { NightReportPanel } from "./NightReportPanel";
import { ShopPanel } from "./ShopPanel";

const fake = (go: unknown) => go as unknown as FakeGameObject;

/** Just enough telemetry for the report to build its Damage board. */
function telemetryForBoards() {
  return {
    dealt: { weapon: 10, spells: 5, structures: 1, allies: 0 },
    taken: { melee: 4, ranged: 0, lingering: 0 },
    kills: { weapon: 1, spells: 0, structures: 0, allies: 0 },
    spellSchools: { fire: 5 },
    landed: { allies: 0, structures: 1, wall: 4 },
    mitigation: {
      incoming: 10,
      landed: 4,
      dodged: 0,
      healed: 0,
      lifesteal: 0,
    },
    spells: {
      fire_bolt: {
        id: "fire_bolt",
        name: "Fire Bolt",
        school: "fire" as const,
        casts: 1,
        hits: 1,
        crits: 0,
        damage: 5,
      },
    },
    enemies: { grunt: { id: "grunt", name: "Grunt", spawned: 1, slain: 1 } },
    structures: {
      palisade: {
        id: "palisade",
        label: "Palisades",
        dealt: 0,
        taken: 4,
        lost: 0,
      },
    },
    waves: [{ label: "Wave 1", spawned: 1 }],
    moments: [],
    allies: { raised: 0, lost: 0, kills: 0, damage: 0 },
    spellsCast: 1,
    spellsInterrupted: 0,
    manualCasts: 1,
    autoCasts: 0,
    biggestHit: { amount: 5, label: "Fire Bolt · Grunt" },
    wallLow: 96,
    wallLowAtMs: 1000,
    elapsedMs: 2000,
  };
}

/** Every glyph 16 px wide at 30 px, so a 12 px name is 6.4 px a character. */
function registerWideFont(scene: ReturnType<typeof fakeScene>) {
  const chars: Record<number, { xAdvance: number }> = {};
  for (let code = 32; code < 127; code++) chars[code] = { xAdvance: 16 };
  (scene.cache as unknown as { bitmapFont: unknown }).bitmapFont = {
    exists: (key: string) => key.startsWith("dg-card-u-"),
    get: (key: string) =>
      key.startsWith("dg-card-u-") ? { data: { size: 30, chars } } : undefined,
    add: () => undefined,
  };
}

function makeKit(opts: { wideFont?: boolean } = {}) {
  const scene = fakeScene({ bitmapFont: !!opts.wideFont });
  if (opts.wideFont) registerWideFont(scene);
  const root = fake(
    (
      scene.add as unknown as { container: (...a: unknown[]) => unknown }
    ).container(0, 0),
  );
  const kit = new DgKit(
    asScene(scene),
    root as unknown as Phaser.GameObjects.Container,
  );
  return { scene, kit };
}

type InventoryInternals = {
  tiles: Array<{
    tile: { infoTap: { zone: { emit(event: string): void } } };
  }>;
  onAction(id: string): void;
};

function openInventory(save = panelSave(1, 0)) {
  return openPanel(
    save,
    (scene, get, change, dismiss) =>
      new InventoryPanel(scene, get, change, dismiss, inventoryPanelCtx),
  );
}

function openShop(save = panelSave(1, 5000)) {
  return openPanel(
    save,
    (scene, get, change, dismiss) =>
      new ShopPanel(scene, get, change, dismiss, shopPanelCtx("trader", true)),
  );
}

afterEach(async () => {
  resetGearPanelMemory();
  await restoreFontLoading();
});

describe("InventoryPanel guards on empty cells", () => {
  it("opens nothing from an empty slot's info badge", () => {
    const h = openInventory();
    const internals = h.panel as unknown as {
      slots: Array<{ tile: { infoTap: { zone: { emit(e: string): void } } } }>;
    };
    const before = h.scene.made("container").length;
    internals.slots[0]!.tile.infoTap.zone.emit("pointerup");
    expect(h.scene.made("container").length).toBe(before);
  });

  it("ignores an action id the bar never sends", () => {
    const h = openInventory();
    const internals = h.panel as unknown as InventoryInternals;
    const before = h.save();
    internals.onAction("upgrade");
    expect(h.save()).toBe(before);
  });

  it("opens nothing from an empty bag tile's badge", () => {
    const h = openInventory();
    const internals = h.panel as unknown as InventoryInternals;
    const before = h.scene.made("container").length;
    internals.tiles[0]!.tile.infoTap.zone.emit("pointerup");
    expect(h.scene.made("container").length).toBe(before);
  });
});

describe("ShopPanel upgrade guards", () => {
  it("opens no sheet when the shop has no upgrade config", () => {
    const h = openShop();
    const ctx = (h.panel as unknown as { ctx: GearPanelContext }).ctx;
    const buildings = ctx.shop!.buildings!;
    const saved = buildings.trader;
    delete (buildings as Record<string, unknown>).trader;
    try {
      h.tap("shop-level-upgrade");
      expect(h.ids()).not.toContain("shop-upgrade-confirm");
    } finally {
      (buildings as Record<string, unknown>).trader = saved;
    }
  });

  it("reads a missing save level as zero when confirming", () => {
    const h = openShop();
    h.tap("shop-level-upgrade");
    expect(h.ids()).toContain("shop-upgrade-confirm");
    delete (h.save().buildings as Record<string, unknown>).trader;
    h.tap("shop-upgrade-confirm");
    expect(h.save().buildings.trader).toBe(1);
  });

  it("closes the sheet when the bought level has no view left", () => {
    const h = openShop();
    const ctx = (h.panel as unknown as { ctx: GearPanelContext }).ctx;
    h.tap("shop-level-upgrade");
    expect(h.ids()).toContain("shop-upgrade-confirm");
    const buildings = ctx.shop!.buildings!;
    const saved = buildings.trader;
    delete (buildings as Record<string, unknown>).trader;
    try {
      h.tap("shop-upgrade-confirm");
      // No view can be built, so the sheet closes instead of re-opening.
      expect(h.ids()).not.toContain("shop-upgrade-confirm");
    } finally {
      (buildings as Record<string, unknown>).trader = saved;
    }
  });
});

describe("NightLootSummaryPanel after teardown", () => {
  function summary(): NightLootSummary {
    return {
      won: true,
      night: 3,
      headline: "Night 3 defended!",
      flavor: "Dawn.",
      progressNote: "",
      goldEarned: 10,
      goldTotal: 10,
      goldEarnedText: "+10",
      goldTotalText: "10",
      items: [],
      emptyLootText: null,
      soldCount: 0,
      soldGold: 0,
      soldNote: null,
      wallHp: 80,
      wallHpMax: 100,
      wallDamage: 20,
      wallText: "80 / 100 HP",
      wallRatio: 0.8,
      wallFill: 0x4ade80,
      structureNote: "Lost 1 palisade · repair 6g",
      vigilsEarned: 1,
    };
  }

  it("ignores a return that arrives after the panel is gone", () => {
    const onReturn = vi.fn();
    const panel = new NightLootSummaryPanel(
      asScene(fakeScene()),
      summary(),
      onReturn,
    );
    panel.destroy();
    (panel as unknown as { returnToTown(): void }).returnToTown();
    expect(onReturn).not.toHaveBeenCalled();
  });

  it("keeps the repair offer hidden once it is paid", () => {
    const panel = new NightLootSummaryPanel(
      asScene(fakeScene()),
      summary(),
      vi.fn(),
      { repair: { cost: 6, run: vi.fn(() => 6) } },
    );
    const internals = panel as unknown as {
      repairDone: boolean;
      repairBtn: { container: FakeGameObject };
      setRepairVisible(visible: boolean): void;
    };
    const armed =
      internals.repairBtn.container.callsTo("setInteractive").length;
    internals.setRepairVisible(true);
    expect(internals.repairBtn.container.last("setVisible")).toEqual([true]);
    // Showing a live offer re-arms its hit area.
    expect(internals.repairBtn.container.callsTo("setInteractive").length).toBe(
      armed + 1,
    );
    internals.repairDone = true;
    const shown = internals.repairBtn.container.callsTo("setVisible").length;
    internals.setRepairVisible(true);
    expect(internals.repairBtn.container.callsTo("setVisible").length).toBe(
      shown,
    );
  });

  it("ignores a report close after the panel is destroyed", () => {
    const panel = new NightLootSummaryPanel(
      asScene(fakeScene()),
      summary(),
      vi.fn(),
    );
    const root = fake(panel.root);
    panel.destroy();
    (panel as unknown as { closeReport(): void }).closeReport();
    // The torn-down guard returns before the card is shown again.
    expect(root.last("setVisible") ?? null).toBeNull();
  });

  it("equips nothing without a drops context", () => {
    const panel = new NightLootSummaryPanel(
      asScene(fakeScene()),
      summary(),
      vi.fn(),
    );
    expect(() =>
      (panel as unknown as { equip(uid: number): void }).equip(1),
    ).not.toThrow();
  });

  it("refreshes nothing without a drops context", () => {
    const panel = new NightLootSummaryPanel(
      asScene(fakeScene()),
      summary(),
      vi.fn(),
    );
    expect(() =>
      (panel as unknown as { refreshRows(): void }).refreshRows(),
    ).not.toThrow();
  });

  it("skips a row whose drop left the list", () => {
    const panel = new NightLootSummaryPanel(
      asScene(fakeScene()),
      summary(),
      vi.fn(),
      {
        drops: {
          catalog: {} as never,
          getSave: () => panelSave(),
          equip: (uid: number) => ({
            ...panelSave(),
            gear: { ...panelSave().gear, uid },
          }),
          uids: [1],
        },
      },
    );
    const internals = panel as unknown as {
      rows: Array<{ uid: number }>;
      refreshRows(): void;
    };
    internals.rows.push({ uid: -1 });
    expect(() => internals.refreshRows()).not.toThrow();
  });
});

describe("NightReportPanel without extra boards", () => {
  function report(): NightReport {
    const full = buildNightReport(
      {
        won: true,
        night: 2,
        headline: "Night 2 defended!",
        flavor: "Dawn.",
        progressNote: "",
        goldEarned: 10,
        goldTotal: 10,
        goldEarnedText: "+10",
        goldTotalText: "10",
        items: [],
        emptyLootText: null,
        soldCount: 0,
        soldGold: 0,
        soldNote: null,
        wallHp: 80,
        wallHpMax: 100,
        wallDamage: 20,
        wallText: "80 / 100 HP",
        wallRatio: 0.8,
        wallFill: 0x4ade80,
        structureNote: "",
        vigilsEarned: 1,
      },
      { slain: 1, spawned: 1, playerHp: 10, playerHpMax: 10 },
    );
    return { ...full, damage: null, spells: null, field: null };
  }

  it("falls back to the cover layout for a board with no data", () => {
    const panel = new NightReportPanel(asScene(fakeScene()), report(), vi.fn());
    const internals = panel as unknown as {
      activeTab: string;
      activeLayout(): { h: number };
      ensureLayer(tab: string): unknown;
    };
    for (const tab of ["damage", "spells", "field"]) {
      internals.activeTab = tab;
      expect(internals.activeLayout()).toBeTruthy();
      expect(internals.ensureLayer(tab)).toBeNull();
    }
  });

  it("reuses the damage layer once it is built", () => {
    const full = buildNightReport(
      {
        won: true,
        night: 2,
        headline: "Night 2 defended!",
        flavor: "Dawn.",
        progressNote: "",
        goldEarned: 10,
        goldTotal: 10,
        goldEarnedText: "+10",
        goldTotalText: "10",
        items: [],
        emptyLootText: null,
        soldCount: 0,
        soldGold: 0,
        soldNote: null,
        wallHp: 80,
        wallHpMax: 100,
        wallDamage: 20,
        wallText: "80 / 100 HP",
        wallRatio: 0.8,
        wallFill: 0x4ade80,
        structureNote: "",
        vigilsEarned: 1,
      },
      {
        slain: 1,
        spawned: 1,
        playerHp: 10,
        playerHpMax: 10,
        telemetry: telemetryForBoards(),
      },
    );
    const panel = new NightReportPanel(asScene(fakeScene()), full, vi.fn());
    const internals = panel as unknown as {
      ensureLayer(tab: string): unknown;
    };
    const first = internals.ensureLayer("field");
    expect(first).not.toBeNull();
    expect(internals.ensureLayer("field")).toBe(first);
  });
});

describe("CodexGrid paint paths", () => {
  const tile = () => ({
    icon: "weapon" as never,
    color: "#fff",
    badge: "",
  });

  function page(over: Partial<CodexPageView> = {}): CodexPageView {
    return {
      cards: [],
      page: 0,
      pages: 1,
      found: 0,
      total: 0,
      chips: CODEX_GROUPS.map((id, i) => ({
        id,
        label: id,
        count: "0/0",
        active: i === 0,
      })),
      sets: null,
      ...over,
    };
  }

  function grid(wideFont = false) {
    const { scene, kit } = makeKit({ wideFont });
    const handlers = { page: vi.fn(), info: vi.fn(), group: vi.fn() };
    const g = new CodexGrid(kit, handlers);
    return { scene, g, handlers };
  }

  it("ignores a chip tap before any page painted an id", () => {
    const { g, handlers } = grid();
    const chips = (
      g as unknown as {
        chipRow: { chips: Array<{ tap: { zone: FakeGameObject } }> };
      }
    ).chipRow.chips;
    chips[0]!.tap.zone.emit("pointerup");
    expect(handlers.group).not.toHaveBeenCalled();
  });

  it("ignores a card tap with no info card to open", () => {
    const { g, handlers } = grid();
    g.show(
      page({
        cards: [
          {
            id: "emberbrand",
            found: false,
            tile: tile(),
            name: "???",
            meta: "LEGENDARY · Melee",
            night: "Nights 23–30",
            isNew: false,
            ownership: null,
            line: "Locked",
            sets: [],
            info: null,
          },
        ],
      }),
    );
    const slots = (
      g as unknown as { slots: Array<{ tap: { zone: FakeGameObject } }> }
    ).slots;
    slots[0]!.tap.zone.emit("pointerup");
    expect(handlers.info).not.toHaveBeenCalled();
  });

  it("repaints nothing for the same page", () => {
    const { scene, g } = grid();
    const p = page();
    g.show(p);
    const before = scene.made("text").length;
    g.show(p);
    expect(scene.made("text").length).toBe(before);
  });

  it("pushes the card's rows down under a two-line name", () => {
    const { g } = grid(true);
    // The atlas owns the split: hand the card a label that already wrapped.
    const slots = (
      g as unknown as {
        slots: Array<{ name: { text: string }; meta: { obj: FakeGameObject } }>;
      }
    ).slots;
    Object.defineProperty(slots[0]!.name, "text", {
      get: () => "Cinderweave\nGrips",
      configurable: true,
    });
    g.show(
      page({
        cards: [
          {
            id: "long",
            found: true,
            tile: tile(),
            name: "Cinderweave Grips of the Emberwake",
            meta: "EPIC · Hands",
            night: "Night 3",
            isNew: false,
            ownership: null,
            line: "Burns",
            sets: [],
            info: {} as never,
          },
        ],
      }),
    );
    const at = slots[0]!.meta.obj.last("setPosition") as
      | [number, number]
      | undefined;
    expect(at?.[1]).toBeGreaterThanOrEqual(232);
  });

  it("paints a paid set line in the gold ink", () => {
    const { g } = grid();
    g.show(
      page({
        cards: [
          {
            id: "emberbrand",
            found: true,
            tile: tile(),
            name: "Emberbrand",
            meta: "EPIC · Melee",
            night: "Night 3",
            isNew: false,
            ownership: null,
            line: "Burns",
            sets: ["Emberwake 3/5 · paid"],
            info: {} as never,
          },
        ],
      }),
    );
    const slots = (
      g as unknown as {
        slots: Array<{ sets: { obj: FakeGameObject } }>;
      }
    ).slots;
    expect(slots[0]!.sets.obj.last("setColor")?.[0]).toBeTruthy();
  });
});
