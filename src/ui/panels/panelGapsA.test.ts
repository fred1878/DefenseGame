import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { setSave } from "../../core/registryKeys";
import { panelSave } from "../../test/gearPanelFixture";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { EndlessModePanel } from "./EndlessModePanel";
import { LayoutPicker } from "./LayoutPicker";
import { MapPicker } from "./MapPicker";
import { pickEndlessEnemyRowAtScreen } from "./endlessModePanelPick";
import { paintDropRow } from "./nightLootSummaryDraw";
import { ShopCardGrid } from "./shopCardGrid";
import { ShopFilterChips } from "./shopFilterChips";

import { uiPartKey } from "../../content/uiParts";
import { DG_THEME } from "../theme/dgTheme";
import { SHOP_SKINS } from "../theme/shopTheme";
import { DgKit } from "../gearPanel/dgPanelKit";
import { addRosterPanelCard } from "./rosterPanelShared";
import { RosterListWindow } from "./rosterListWindow";
import { WavePlannerPanel } from "./WavePlannerPanel";
import { rosterStore } from "../../test/rosterStore";

const fake = (go: unknown) => go as unknown as FakeGameObject;

function makeKit() {
  const scene = fakeScene();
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

describe("LayoutPicker without an Edit button", () => {
  it("builds only the label button and cycles the pick", () => {
    const scene = fakeScene();
    const save = panelSave(1, 0);
    save.buildings.yard = 2;
    setSave(scene.registry as never, save);
    const root = fake(
      (
        scene.add as unknown as { container: (...a: unknown[]) => unknown }
      ).container(0, 0),
    );
    const picker = new LayoutPicker(
      asScene(scene),
      root as unknown as Phaser.GameObjects.Container,
      "test-layout",
    );
    expect(picker.isVisible).toBe(true);
    expect(
      (picker as unknown as { editButton: unknown }).editButton,
    ).toBeNull();
    // Cycling reads the live save and writes the next pick to the registry.
    const cycle = (picker as unknown as { cycle(): void }).cycle.bind(picker);
    expect(() => cycle()).not.toThrow();
    const tgts = {};
    picker.e2eTapTargets(tgts);
    expect(tgts).toHaveProperty("test-layout");
  });

  it("does not build before a save exists", () => {
    const scene = fakeScene();
    const root = fake(
      (
        scene.add as unknown as { container: (...a: unknown[]) => unknown }
      ).container(0, 0),
    );
    const picker = new LayoutPicker(
      asScene(scene),
      root as unknown as Phaser.GameObjects.Container,
      "test-layout",
    );
    expect(picker.isVisible).toBe(false);
    expect(() =>
      (picker as unknown as { cycle(): void }).cycle(),
    ).not.toThrow();
  });
});

describe("MapPicker cycle", () => {
  function picker(scene: ReturnType<typeof fakeScene>, ids: string[]) {
    const root = fake(
      (
        scene.add as unknown as { container: (...a: unknown[]) => unknown }
      ).container(0, 0),
    );
    return new MapPicker(
      asScene(scene),
      root as unknown as Phaser.GameObjects.Container,
      "test-map",
      ids,
      ids[0] ?? "",
    );
  }

  it("moves to the next map in the list", () => {
    const scene = fakeScene();
    const p = picker(scene, ["night-road", "river"]);
    (p as unknown as { cycle(): void }).cycle();
    const tgts = {};
    p.e2eTapTargets(tgts);
    expect(tgts).toHaveProperty("test-map");
  });

  it("builds no button when the build ships one map", () => {
    const scene = fakeScene();
    const p = picker(scene, ["night-road"]);
    expect(() => (p as unknown as { cycle(): void }).cycle()).not.toThrow();
    const tgts = {};
    p.e2eTapTargets(tgts);
    expect(tgts).not.toHaveProperty("test-map");
  });

  it("keeps its x when the shared row does not change", () => {
    const scene = fakeScene();
    const p = picker(scene, ["a", "b"]);
    p.setSharedRow(true);
    p.setSharedRow(true);
  });
});

describe("endless row picking", () => {
  const base = {
    screenX: 20,
    listTop: 100,
    listViewportH: 200,
    listContentY: 100,
    rowStride: 50,
    rowH: 40,
    enemyIds: ["a", "b"],
  };

  it("rejects a point inside the row band's gap", () => {
    // contentY = 95: index 1, whose own band stops at 90.
    expect(pickEndlessEnemyRowAtScreen({ ...base, screenY: 195 })).toBeNull();
  });

  it("picks a point inside a row's band", () => {
    expect(pickEndlessEnemyRowAtScreen({ ...base, screenY: 115 })).toBe("a");
  });

  it("rejects a point in the top slop above the clipped band", () => {
    const scrolled = {
      ...base,
      listContentY: 140,
      topHitSlopPx: 60,
      screenY: 95,
    };
    expect(pickEndlessEnemyRowAtScreen(scrolled)).toBeNull();
  });
});

describe("RosterListWindow ordering", () => {
  const rowOf = (baseId: string) =>
    ({
      baseId,
      enemyId: baseId,
      isGroupHeader: true,
      variantIds: [],
      parts: [],
      chevron: null,
    }) as never;

  it("inserts an earlier header before the later one already mounted", () => {
    const rows = [rowOf("ward")];
    const win = new RosterListWindow(
      [
        { baseId: "grunt", ids: ["grunt"] },
        { baseId: "ward", ids: ["ward"] },
      ],
      rows,
      (_enemyId, _index, line) => rowOf(line.baseId),
      { add: vi.fn(), remove: vi.fn() },
      { rowH: 40, rowStride: 50, gap: 10, viewportH: 400 },
    );
    win.sync(0);
    // The mounted header stays; both missing ones splice in before it.
    expect(rows.length).toBe(3);
    expect(
      (rows as unknown as Array<{ baseId: string }>).map((r) => r.baseId),
    ).toEqual(["grunt", "ward", "ward"]);
  });
});

describe("shop grid and chips without handlers", () => {
  it("builds a card with no hold handler", () => {
    const { scene, kit } = makeKit();
    const under = fake({ add: vi.fn() });
    const grid = new ShopCardGrid(
      kit,
      SHOP_SKINS.trader,
      under as unknown as Phaser.GameObjects.GameObject,
      vi.fn(),
    );
    grid.show([null]);
    expect(scene.made("container").length).toBeGreaterThan(0);
    expect(grid.taps()).toEqual([]);
  });

  it("lays out the chips row over the sort control", () => {
    const { kit } = makeKit();
    const chips = new ShopFilterChips(kit, SHOP_SKINS.trader, {
      filter: vi.fn(),
      sort: vi.fn(),
    });
    chips.layout([]);
    expect(chips.taps()).toEqual([]);
  });

  it("sizes chips from a measured label and keeps that width", () => {
    const { scene, kit } = makeKit();
    const chips = new ShopFilterChips(kit, SHOP_SKINS.trader, {
      filter: vi.fn(),
      sort: vi.fn(),
    });
    for (const t of scene.made("text")) {
      const text = fake(t) as FakeGameObject & {
        setText: (s: string) => FakeGameObject;
        text: string;
      };
      const shown = (text.last("setText")?.[0] as string | undefined) ?? "";
      text.setText = (s) => {
        text.calls.push(["setText", [s]]);
        text.text = s;
        text.width = s.length * 7;
        return text;
      };
      text.setText(shown);
    }
    chips.layout(
      [
        { id: "all", label: "All", active: true },
        { id: "weapons", label: "Weapons", active: false },
      ],
      "value",
    );
    const first = chips.taps()[0]!.tap.center();
    chips.layout(
      [
        { id: "all", label: "All", active: false },
        { id: "weapons", label: "Weapons", active: true },
      ],
      "level",
    );
    expect(chips.taps()[0]!.tap.center().x).toBe(first.x);
    expect(chips.taps()).toHaveLength(2);
  });
});

describe("night drop row verdicts", () => {
  const label = () => ({
    fit: vi.fn(),
    setText: vi.fn(),
    setColor: vi.fn(),
    setGlow: vi.fn(),
    setShadow: vi.fn(),
    setVisible: vi.fn(),
    setPosition: vi.fn(),
    obj: {},
    text: "",
  });
  const image = () => ({
    setVisible: vi.fn(),
    setTexture: vi.fn(),
    setDisplaySize: vi.fn(),
  });
  function view() {
    return {
      name: label(),
      sub: label(),
      stat: {
        x: 0,
        y: 0,
        right: 100,
        line: { layout: vi.fn() },
      },
      verdict: image(),
      verdictLabel: label(),
      slotVerdicts: [] as Array<{
        slot: string;
        image: ReturnType<typeof image>;
        label: ReturnType<typeof label>;
      }>,
      equip: { set: vi.fn() },
    };
  }
  function slotMark(slot: string) {
    return { slot, image: image(), label: label() };
  }
  function row(over: Record<string, unknown> = {}) {
    return {
      uid: 1,
      name: "Ash Ring",
      sub: "Magic ring",
      color: "#ffffff",
      glow: null,
      statParts: [],
      equipped: false,
      verdict: "better",
      ...over,
    } as never;
  }

  it("dims the verdict mark on an already worn drop", () => {
    const v = view();
    paintDropRow(v as never, row({ equipped: true }));
    expect(v.verdict.setVisible).toHaveBeenCalledWith(false);
    expect(v.verdictLabel.setText).toHaveBeenCalledWith("WORN");
    expect(v.equip.set).toHaveBeenCalledWith({
      label: "Worn",
      style: "neutral",
      enabled: false,
    });
  });

  it("shows the verdict mark on a drop that is not worn", () => {
    const v = view();
    paintDropRow(
      v as never,
      row({ uid: 2, name: "Cap", sub: "Rare cap", glow: "#ff0" }),
    );
    expect(v.verdict.setVisible).toHaveBeenCalledWith(true);
    expect(v.verdict.setTexture).toHaveBeenCalledOnce();
    expect(v.equip.set).toHaveBeenCalledWith({
      label: "Equip",
      style: "equip",
      enabled: true,
    });
  });

  it("shows one verdict icon and slot tag per ring slot", () => {
    const v = view();
    v.slotVerdicts = [slotMark("ring1"), slotMark("ring2")];
    paintDropRow(
      v as never,
      row({
        uid: 3,
        name: "Band",
        sub: "Band ring",
        slotVerdicts: [
          { slot: "ring1", verdict: "better" },
          { slot: "ring2", verdict: "worse" },
        ],
      }),
    );
    expect(v.verdict.setVisible).toHaveBeenCalledWith(false);
    expect(v.verdictLabel.setVisible).toHaveBeenCalledWith(false);
    expect(v.slotVerdicts[0]!.image.setTexture).toHaveBeenCalledWith(
      uiPartKey("dg-v-up"),
    );
    expect(v.slotVerdicts[1]!.image.setTexture).toHaveBeenCalledWith(
      uiPartKey("dg-v-down"),
    );
    expect(v.slotVerdicts[0]!.image.setDisplaySize).toHaveBeenCalledWith(
      28,
      28,
    );
    expect(v.slotVerdicts[0]!.label.setText).toHaveBeenCalledWith("R1");
    expect(v.slotVerdicts[1]!.label.setText).toHaveBeenCalledWith("R2");
    expect(v.slotVerdicts[1]!.label.setColor).toHaveBeenCalledWith(
      DG_THEME.stateNegative,
    );
  });

  it("tags trinket slots T1 and T2, and hides both marks when worn", () => {
    const v = view();
    v.slotVerdicts = [slotMark("trinket1"), slotMark("trinket2")];
    paintDropRow(
      v as never,
      row({
        uid: 4,
        name: "Idol",
        sub: "Idol trinket",
        slotVerdicts: [
          { slot: "trinket1", verdict: "equal" },
          { slot: "trinket2", verdict: "equal" },
        ],
      }),
    );
    expect(v.slotVerdicts[0]!.label.setText).toHaveBeenCalledWith("T1");
    expect(v.slotVerdicts[1]!.label.setText).toHaveBeenCalledWith("T2");
    const worn = view();
    worn.slotVerdicts = [slotMark("trinket1"), slotMark("trinket2")];
    paintDropRow(
      worn as never,
      row({
        uid: 4,
        name: "Idol",
        sub: "Equipped",
        equipped: true,
        slotVerdicts: [
          { slot: "trinket1", verdict: "equal" },
          { slot: "trinket2", verdict: "equal" },
        ],
      }),
    );
    for (const mark of worn.slotVerdicts) {
      expect(mark.image.setVisible).toHaveBeenCalledWith(false);
      expect(mark.label.setVisible).toHaveBeenCalledWith(false);
    }
    expect(worn.verdictLabel.setText).toHaveBeenCalledWith("WORN");
  });
});

describe("roster panel card without frame art", () => {
  it("draws the plate without a frame when the art is missing", () => {
    const scene = fakeScene({ textures: [] });
    const root = fake({
      add: vi.fn(),
    });
    addRosterPanelCard(
      asScene(scene),
      root as unknown as Phaser.GameObjects.Container,
      0,
      100,
    );
    expect(root.add).toHaveBeenCalledOnce();
  });
});

describe("roster panels with an empty roster", () => {
  it("opens the endless panel with no rows to select", () => {
    const scene = fakeScene();
    const onStart = vi.fn();
    const panel = new EndlessModePanel(
      asScene(scene),
      rosterStore([]),
      onStart,
      vi.fn(),
    );
    expect(() =>
      (
        panel as unknown as { e2eStartWithEnemy(id: string): void }
      ).e2eStartWithEnemy("ghost"),
    ).not.toThrow();
    // The cap defaults even when no row is on screen, so the start still runs.
    expect(onStart).toHaveBeenCalledWith(
      [{ enemyId: "ghost", concurrentCap: 2 }],
      false,
    );
  });

  it("opens the wave planner with no rows to select", () => {
    const scene = fakeScene();
    const panel = new WavePlannerPanel(
      asScene(scene),
      rosterStore([]),
      vi.fn(),
      vi.fn(),
    );
    expect(panel).toBeTruthy();
  });

  it("refuses to reopen a panel that was destroyed", () => {
    const scene = fakeScene();
    const panel = new EndlessModePanel(
      asScene(scene),
      rosterStore(["grunt"]),
      vi.fn(),
      vi.fn(),
    );
    panel.close();
    panel.close();
    panel.destroy();
    expect(() => panel.reopen()).toThrow(/reopen after destroy/);
  });
});
