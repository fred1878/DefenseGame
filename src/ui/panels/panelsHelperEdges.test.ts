import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import {
  asScene,
  fakeGameObject,
  fakeScene,
  type FakeGameObject,
} from "../../test/fakeScene";
import { DG_THEME } from "../theme/dgTheme";
import { DgKit } from "../gearPanel/dgPanelKit";
import type { CodexSetRow } from "../gearPanel/codexView";
import { CodexSets } from "./codexSets";
import type { NightLootSummary } from "../../gear/nightLootSummary";
import { layoutNightLootSummary } from "./nightLootSummaryLayout";
import { wallBar } from "./nightLootSummaryDraw";
import { addButtonTapTarget, addTapTarget } from "./panelE2E";
import {
  insertHiddenVariants,
  paintRosterGlyph,
  type RosterGroupRow,
} from "./rosterGroupRows";
import {
  placeRosterLabel,
  rosterLabel,
  setRosterLabelText,
} from "./rosterLabels";
import { RosterListWindow } from "./rosterListWindow";
import { addRosterPanelCard, addRosterStepperArt } from "./rosterPanelShared";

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
  return { scene, kit, root };
}

const container = () =>
  ({
    add: vi.fn(),
    remove: vi.fn(),
  }) as unknown as Parameters<typeof addRosterPanelCard>[1];

describe("roster labels without colour, origins or a minimum size", () => {
  it("draws a label whose style carries no colour and no origins", () => {
    const scene = fakeScene();
    const label = rosterLabel(asScene(scene), container(), 0, 0, "Grunt", {
      size: 12,
    } as never);
    const text = fake(label.obj);
    expect(text.args[2]).toBe("Grunt");
    // The default origin, and no colour key at all.
    expect(text.last("setOrigin")).toEqual([0, 0]);
    expect(text.args[3]).not.toHaveProperty("color");
    expect(text.args[3]).toMatchObject({ fontStyle: "normal" });
  });

  it("fits a label with the default minimum size", () => {
    const scene = fakeScene();
    const obj = placeRosterLabel(
      asScene(scene),
      container(),
      0,
      0,
      "WWWWWWWWWWWWWWWWWWWWWWWW",
      { size: 12, color: "#fff" },
      { maxW: 5 },
    );
    // A fitted label keeps its box: the next write fits the new text again.
    setRosterLabelText(obj, "Grunt");
    expect(fake(obj).last("setText")).toEqual(["Grunt"]);
  });
});

describe("roster glyphs", () => {
  it("skips a glyph object that cannot clear itself", () => {
    expect(() =>
      paintRosterGlyph({} as unknown as Phaser.GameObjects.Graphics, "▸", 12),
    ).not.toThrow();
  });

  it("skips an empty id in a line's variant list", () => {
    const rows = [
      {
        enemyId: "grunt",
        baseId: "grunt",
        isGroupHeader: true,
      },
    ];
    const mounted: string[] = [];
    insertHiddenVariants(
      rows,
      { baseId: "grunt", ids: ["grunt", ""] },
      (id) => {
        mounted.push(id);
        return { enemyId: id, baseId: "grunt", isGroupHeader: false };
      },
    );
    expect(mounted).toEqual([]);
    expect(rows).toHaveLength(1);
  });
});

describe("RosterListWindow edge shapes", () => {
  function row(enemyId: string, baseId: string, header: boolean) {
    return {
      enemyId,
      baseId,
      isGroupHeader: header,
      variantIds: [],
      rowH: 40,
      rowStride: 50,
      centerY: 0,
      slot: -1,
      visible: true,
      parts: [],
      chevron: null,
    } as unknown as RosterGroupRow;
  }

  const metrics = { rowH: 40, rowStride: 50, gap: 10, viewportH: 400 };

  it("measures an empty roster as one row", () => {
    const win = new RosterListWindow(
      [],
      [],
      () => row("x", "x", true),
      container(),
      metrics,
    );
    expect(win.contentHeight()).toBe(40);
  });

  it("refuses to toggle a line it does not have, or one with no variants", () => {
    const rows = [row("ward", "ward", true)];
    const win = new RosterListWindow(
      [
        { baseId: "ward", ids: ["ward"] },
        { baseId: "ghost", ids: ["ghost", "ghost_t2"] },
      ],
      rows,
      (enemyId, _index, line) =>
        row(enemyId, line.baseId, enemyId === line.ids[0]),
      container(),
      metrics,
    );
    expect(win.toggle("ghost")).toBeNull();
    expect(win.toggle("ward")).toBeNull();
    expect(win.toggle("nobody")).toBeNull();
  });

  it("pushes the last line's header when nothing follows it", () => {
    const rows: RosterGroupRow[] = [];
    const lines = [
      { baseId: "grunt", ids: ["grunt"] },
      { baseId: "ward", ids: ["ward"] },
    ];
    const win = new RosterListWindow(
      lines,
      rows,
      (enemyId, _index, line) =>
        row(enemyId, line.baseId, enemyId === line.ids[0]),
      container(),
      metrics,
    );
    win.sync(0);
    expect(rows.map((r) => r.enemyId)).toEqual(["grunt", "ward"]);
  });

  it("keeps a row that left the window hidden after a later layout pass", () => {
    const rows: RosterGroupRow[] = [];
    const parent = fakeScene().add.container!(0, 0);
    const list = parent as unknown as {
      add(child: unknown): unknown;
      remove(child: unknown): unknown;
    };
    const win = new RosterListWindow(
      ["a", "b", "c", "d"].map((id) => ({ baseId: id, ids: [id] })),
      rows,
      (enemyId) => {
        const obj = fakeGameObject("rectangle", [0, 0, 40, 40]);
        list.add(obj);
        return {
          ...row(enemyId, enemyId, true),
          parts: [{ obj, dy: 0, shown: true }],
        } as unknown as RosterGroupRow;
      },
      list,
      { rowH: 40, rowStride: 50, gap: 10, viewportH: 100 },
    );
    win.sync(0);
    win.pump();
    const gone = rows.find((r) => r.enemyId === "d")!;
    const part = gone.parts[0]!.obj as unknown as FakeGameObject;
    expect(part.visible).toBe(false);
    win.sync(0);
    expect(part.visible).toBe(false);
    expect(part.parentContainer).toBeUndefined();
  });

  it("keeps a hidden fallback part hidden when its row re-enters the window", () => {
    const rows: RosterGroupRow[] = [];
    const parent = fakeScene().add.container!(0, 0);
    const list = parent as unknown as {
      add(child: unknown): unknown;
      remove(child: unknown): unknown;
    };
    const win = new RosterListWindow(
      ["a", "b", "c", "d"].map((id) => ({ baseId: id, ids: [id] })),
      rows,
      (enemyId) => {
        const shown = fakeGameObject("rectangle", [0, 0, 40, 40]);
        const fallback = fakeGameObject("rectangle", [0, 0, 20, 20]);
        list.add(shown);
        list.add(fallback);
        fallback.setVisible(false);
        return {
          ...row(enemyId, enemyId, true),
          parts: [
            { obj: shown, dy: 0, shown: true },
            { obj: fallback, dy: 0, shown: false },
          ],
        } as unknown as RosterGroupRow;
      },
      list,
      { rowH: 40, rowStride: 50, gap: 10, viewportH: 100 },
    );
    win.sync(0);
    const rowB = rows.find((r) => r.enemyId === "b")!;
    const fallback = rowB.parts[1]!.obj as unknown as FakeGameObject;
    win.sync(200);
    expect(fallback.visible).toBe(false);
    expect(fallback.parentContainer).toBeUndefined();
    win.sync(0);
    expect(fallback.visible).toBe(false);
    expect(fallback.parentContainer).toBe(parent);
  });
});

describe("roster panel chrome", () => {
  it("adds the card without a frame when the art is missing", () => {
    const scene = fakeScene();
    const root = container();
    addRosterPanelCard(asScene(scene), root, 100, 80);
    // The card's own fill is added; the ornate frame needs loaded art.
    expect(root.add).toHaveBeenCalledTimes(1);
  });

  it("adds the ornate frame with the fill when its art is loaded", () => {
    const scene = fakeScene({ textures: ["uipart_da-frame-ornate"] });
    const root = container();
    addRosterPanelCard(asScene(scene), root, 100, 80);
    expect(root.add).toHaveBeenCalledTimes(2);
  });

  it("returns no stepper art before the parts load", () => {
    const scene = fakeScene();
    const art = addRosterStepperArt(asScene(scene), 10, 10, "less", 24, 24);
    expect(art).toBeNull();
  });
});

describe("e2e tap targets", () => {
  it("drops a hidden zone and a missing container", () => {
    const out: Record<string, { x: number; y: number }> = {};
    addTapTarget(
      out,
      "hidden",
      {
        zone: { input: { enabled: true }, visible: false },
        center: () => ({ x: 1, y: 1 }),
      },
      { requireVisible: true },
    );
    expect(out).toEqual({});
    addButtonTapTarget(out, "missing", null);
    expect(out).toEqual({});
  });
});

describe("codex sets and night card edges", () => {
  function row(id: string, found: number, pieces: number): CodexSetRow {
    return {
      id,
      name: `Set ${id}`,
      found,
      total: pieces,
      complete: found === pieces,
      reward: 100,
      claimed: false,
      pieces: Array.from({ length: pieces }, (_, i) => ({
        id: `${id}-${i}`,
        found: i < found,
        label: i < found ? `Piece ${i}` : "???",
        color: i < found ? "#93c5fd" : "",
        ownership: null,
        info: null,
      })),
    };
  }

  it("shows an empty set list without drawing a row", () => {
    const { scene, kit } = makeKit();
    new CodexSets(kit, { info: vi.fn() }).show([]);
    expect(scene.made("graphics")).toHaveLength(0);
  });

  it("paints a found piece that has no colour of its own", () => {
    const { scene, kit } = makeKit();
    const set = row("a", 1, 2);
    set.pieces[0]!.color = "";
    new CodexSets(kit, { info: vi.fn() }).show([set]);
    const label = scene
      .made("text")
      .find(
        (t) => (t.last("setText") as string[] | undefined)?.[0] === "Piece 0",
      );
    expect(label).toBeDefined();
    expect(fake(label).last("setColor")).toEqual([DG_THEME.textSecondary]);
  });

  it("keeps the summary layout when it is told the row count", () => {
    const summary = {
      items: [{ name: "A", rarityLabel: "Rare", color: "#fff", sold: false }],
      soldNote: null,
      structureNote: null,
    } as unknown as NightLootSummary;
    const L = layoutNightLootSummary(summary, { rows: 3 });
    expect(L.rows.count).toBe(3);
    expect(L.emptyY).toBeNull();
  });

  it("draws an empty wall bar when the wall is gone", () => {
    const { scene, kit } = makeKit();
    wallBar(kit, 16, 100, 200, 0, 0x4ade80);
    const g = scene.made("graphics")[0]!;
    // The bed and the frame, but no filled share.
    expect(g.callsTo("fillRect")).toHaveLength(1);
  });
});
