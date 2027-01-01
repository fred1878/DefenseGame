import { describe, expect, it, vi } from "vitest";
import type { WaveGroup } from "../../core/data/DataStore";
import { fakeEventData, fakePointer } from "../../test/fakeInput";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { rosterStore } from "../../test/rosterStore";
import type { NumField } from "../wavePlanner/WavePlannerPanelBuild";
import * as touchButton from "../touch/touchButton";
import { WavePlannerPanel } from "./WavePlannerPanel";

const ids = ["archer", "bruiser", "charger", "grunt"];

type Row = {
  enemyId: string;
  bg: FakeGameObject;
  check: FakeGameObject;
  chevron: FakeGameObject | null;
  visible: boolean;
  parts: Array<{ obj: FakeGameObject; shown: boolean }>;
  minus: Record<NumField, FakeGameObject>;
  plus: Record<NumField, FakeGameObject>;
  minusArt: Record<NumField, FakeGameObject | null>;
  plusArt: Record<NumField, FakeGameObject | null>;
  minusGlyph: Record<NumField, FakeGameObject>;
  plusGlyph: Record<NumField, FakeGameObject>;
  values: Record<NumField, FakeGameObject>;
};
type Internals = {
  rows: Row[];
  startBtn: { container: FakeGameObject };
  closeBtn: { container: FakeGameObject };
  challengeRatingText: FakeGameObject;
  maskGraphics: FakeGameObject;
  root: FakeGameObject;
  scroll: {
    view: {
      listContent: FakeGameObject;
      layout: { listTop: number; rowStride: number; numericColLeft: number };
    };
  };
};

function open(enemyIds = ids, textures: string[] = []) {
  const scene = fakeScene({ textures });
  const onStart = vi.fn<(groups: WaveGroup[]) => void>();
  const onDismiss = vi.fn();
  const panel = new WavePlannerPanel(
    asScene(scene),
    rosterStore(enemyIds),
    onStart,
    onDismiss,
  );
  const ui = panel as unknown as Internals;
  const row = (id: string) => ui.rows.find((r) => r.enemyId === id)!;
  const viewport = scene.created.find((o) =>
    o
      .callsTo("setInteractive")
      .some(
        ([cfg]) =>
          typeof cfg === "object" && cfg !== null && "draggable" in cfg,
      ),
  )!;
  const ptr = (x: number, y: number) => ({
    ...fakePointer(x, y, 1),
    event: fakeEventData(),
  });
  const rowY = (id: string) => {
    const { listContent, layout } = ui.scroll.view;
    const index = ui.rows.findIndex((r) => r.enemyId === id);
    return (listContent.y as number) + (index + 0.5) * layout.rowStride;
  };
  /** Press + release on the list viewport, optionally dragging by `dy`. */
  const listGesture = (x: number, y: number, dy = 0) => {
    viewport.emit("pointerdown", ptr(x, y));
    if (dy) viewport.emit("pointermove", ptr(x, y + dy));
    viewport.emit("pointerup", ptr(x, y + dy));
  };
  const tapRow = (id: string) => listGesture(20, rowY(id));
  const bump = (id: string, field: NumField, dir: "minus" | "plus", n = 1) => {
    for (let i = 0; i < n; i++)
      row(id)[dir][field].emit("pointerup", ptr(0, 0));
  };
  const tapButton = (c: FakeGameObject) => {
    c.emit("pointerdown", fakePointer(0, 0, 1), 0, 0, fakeEventData());
    scene.input.hitTestPointer.mockReturnValueOnce([c]);
    scene.input.emit("pointerup", fakePointer(0, 0, 1));
  };
  const selected = () =>
    ui.rows
      .filter((r) => r.check.last("setText")?.[0] === "☑")
      .map((r) => r.enemyId);
  return {
    scene,
    panel,
    ui,
    row,
    onStart,
    onDismiss,
    tapRow,
    listGesture,
    rowY,
    bump,
    tapButton,
    selected,
  };
}

const COACHING_RE =
  /^(Tap |Drag |Hold )|Press again|Enter returns|Esc to |win a night/i;

function sceneTexts(scene: ReturnType<typeof fakeScene>): string[] {
  return scene.created
    .filter((o) => o.kind === "text")
    .map((o) => String(o.args[2] ?? ""));
}

describe("WavePlannerPanel", () => {
  it("shows no tap or keyboard coaching copy", () => {
    const { scene } = open();
    expect(sceneTexts(scene).some((t) => COACHING_RE.test(t))).toBe(false);
  });
  it("preselects the first enemy, seeding counts from the endless default concurrency", () => {
    const { ui, row, selected } = open();
    expect(ui.rows.map((r) => r.enemyId)).toEqual(ids);
    expect(selected()).toEqual(["archer"]);
    expect(row("archer").values.count.args[2]).toBe("2"); // endlessPanelDefaultConcurrent
    expect(row("archer").values.atMs.args[2]).toBe("0");
    expect(row("archer").values.intervalMs.args[2]).toBe("800");
    expect(ui.challengeRatingText.last("setText")).toEqual([
      "Challenge rating: 2",
    ]);
  });

  it("falls back to a grunt row when no enemy is playable", () => {
    const { ui } = open([]);
    expect(ui.rows.map((r) => r.enemyId)).toEqual(["grunt"]);
  });

  it("tapping a row's name toggles it and updates the challenge rating", () => {
    const { tapRow, selected, ui } = open();
    tapRow("charger"); // archer 1x2 + charger 3x2
    expect(selected()).toEqual(["archer", "charger"]);
    expect(ui.challengeRatingText.last("setText")).toEqual([
      "Challenge rating: 8",
    ]);
    tapRow("archer");
    expect(selected()).toEqual(["charger"]);
  });

  it("dragging the list scrolls instead of toggling, and taps on the steppers column are ignored", () => {
    const { listGesture, rowY, selected, ui } = open();
    listGesture(20, rowY("bruiser"), 40);
    expect(selected()).toEqual(["archer"]);
    listGesture(ui.scroll.view.layout.numericColLeft + 5, rowY("bruiser"));
    expect(selected()).toEqual(["archer"]);
  });

  it("steppers bump count and timings in 100 ms steps, clamped at their minimums", () => {
    const { bump, row, ui } = open();
    bump("archer", "count", "minus", 3);
    expect(row("archer").values.count.last("setText")).toEqual(["1"]);
    bump("archer", "count", "plus", 2);
    expect(row("archer").values.count.last("setText")).toEqual(["3"]);
    expect(ui.challengeRatingText.last("setText")).toEqual([
      "Challenge rating: 3",
    ]);
    bump("archer", "atMs", "minus");
    expect(row("archer").values.atMs.last("setText")).toEqual(["0"]);
    bump("archer", "atMs", "plus", 3);
    expect(row("archer").values.atMs.last("setText")).toEqual(["300"]);
    bump("archer", "intervalMs", "plus");
    expect(row("archer").values.intervalMs.last("setText")).toEqual(["900"]);
  });

  it("Start sends one group per selected enemy and closes the panel", () => {
    const { tapRow, bump, tapButton, ui, onStart, onDismiss } = open();
    tapRow("grunt");
    bump("grunt", "count", "plus", 4);
    bump("grunt", "intervalMs", "minus", 3);
    tapButton(ui.startBtn.container);
    expect(onStart).toHaveBeenCalledWith([
      { enemyId: "archer", count: 2, atMs: 0, intervalMs: 800 },
      { enemyId: "grunt", count: 6, atMs: 0, intervalMs: 500 },
    ]);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(ui.root.destroyed).toBe(true);
    expect(ui.maskGraphics.destroyed).toBe(true);
  });

  it("Start does nothing with no enemy selected", () => {
    const { tapRow, tapButton, ui, onStart, onDismiss } = open();
    tapRow("archer");
    tapButton(ui.startBtn.container);
    expect(onStart).not.toHaveBeenCalled();
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("Close dismisses without starting, and teardown runs only once", () => {
    const { panel, tapButton, ui, onStart, onDismiss } = open();
    tapButton(ui.closeBtn.container);
    panel.destroy();
    expect(onStart).not.toHaveBeenCalled();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("Close keeps the panel built, and reopening refreshes it in place", () => {
    const { panel, ui, tapButton, onDismiss } = open();
    tapButton(ui.closeBtn.container);
    expect(panel.isOpen).toBe(false);
    expect(ui.root.destroyed).toBe(false);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(panel.e2eTapTargets()).toEqual({});
    panel.reopen();
    expect(panel.isOpen).toBe(true);
    expect(ui.root.destroyed).toBe(false);
    expect(ui.root.last("setVisible")).toEqual([true]);
    expect(ui.challengeRatingText.last("setText")).toEqual([
      "Challenge rating: 2",
    ]);
    panel.reopen(); // already open: no-op
    panel.destroy();
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });

  it("keeps rows pumped below the list window hidden and inactive", () => {
    const many = Array.from({ length: 30 }, (_, i) => `enemy${i}`);
    const { panel, ui } = open(many);
    const before = ui.rows.length;
    expect(before).toBeLessThan(many.length);
    panel.pumpIdle();
    panel.pumpIdle();
    const offscreen = ui.rows[before]!;
    expect(offscreen.parts.every((part) => part.obj.visible === false)).toBe(
      true,
    );
    expect(offscreen.parts.every((part) => part.obj.active === false)).toBe(
      true,
    );
  });

  it("exposes Start / Close tap targets on screen", () => {
    const { panel } = open();
    const t = panel.e2eTapTargets();
    for (const id of ["wave-planner-start", "wave-planner-close"]) {
      expect(t[id]!.x).toBeGreaterThan(0);
      expect(t[id]!.x).toBeLessThan(540);
      expect(t[id]!.y).toBeGreaterThan(0);
      expect(t[id]!.y).toBeLessThan(1200);
    }
  });

  it("seeds stepper values when bumping an unselected row", () => {
    const { panel, bump, row } = open();
    const maps = panel as unknown as {
      counts: Map<string, number>;
      atMs: Map<string, number>;
      intervalMs: Map<string, number>;
    };
    maps.counts.delete("charger");
    maps.atMs.delete("charger");
    maps.intervalMs.delete("charger");
    bump("charger", "count", "plus");
    expect(row("charger").values.count.last("setText")).toEqual(["2"]);
    bump("charger", "atMs", "plus", 2);
    expect(row("charger").values.atMs.last("setText")).toEqual(["200"]);
    bump("charger", "intervalMs", "minus");
    expect(row("charger").values.intervalMs.last("setText")).toEqual(["700"]);
  });

  it("skips already-inactive chrome when tearing down", () => {
    const { panel, ui, onDismiss } = open();
    ui.maskGraphics.active = false;
    ui.startBtn.container.active = false;
    ui.closeBtn.container.active = false;
    ui.root.active = false;
    panel.destroy();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    panel.destroy();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("omits e2e targets once Start and Close are gone", () => {
    const { panel, ui } = open();
    ui.startBtn = null as never;
    ui.closeBtn = null as never;
    expect(panel.e2eTapTargets()).toEqual({});
  });
});

describe("WavePlannerPanel accordion", () => {
  const tiered = ["grunt", "grunt_t2", "grunt_t3", "ward"];
  const chevronTap = (c: FakeGameObject) =>
    c.emit(
      "pointerup",
      { ...fakePointer(0, 0, 1), event: fakeEventData() },
      0,
      0,
      fakeEventData(),
    );

  it("collapses tier lines to their base body and expands them from the chevron", () => {
    const { ui, row } = open(tiered);
    expect(ui.rows.map((r) => r.enemyId)).toEqual(["grunt", "ward"]);
    expect(row("ward").chevron).toBeNull();

    chevronTap(row("grunt").chevron!);
    expect(ui.rows.map((r) => r.enemyId)).toEqual(tiered);
    expect(row("grunt_t2").visible).toBe(true);
    expect(row("grunt_t3").visible).toBe(true);
    expect(row("grunt").chevron!.last("setText")).toEqual(["\u25be"]);

    chevronTap(row("grunt").chevron!);
    expect(row("grunt_t2").visible).toBe(false);
    expect(row("grunt").chevron!.last("setText")).toEqual(["\u25b8"]);
  });

  it("selects a revealed variant and counts it in the challenge rating", () => {
    const { row, tapRow, selected, ui } = open(tiered);
    chevronTap(row("grunt").chevron!);
    tapRow("grunt_t2");
    expect(selected()).toEqual(["grunt", "grunt_t2"]);
    expect(ui.challengeRatingText.last("setText")).toEqual([
      "Challenge rating: 6",
    ]);
  });

  it("hands the stepper taps to the painted art once it has loaded", () => {
    const { row } = open(
      ["grunt"],
      ["uipart_tr-step-less", "uipart_tr-step-more"],
    );
    const r = row("grunt");
    expect(r.minusArt.count).not.toBeNull();
    expect(r.minus.count.last("setVisible")).toEqual([false]);
    // No glyph fallback text is built at all once the art is there.
    expect(r.minusGlyph.count).toBeNull();
    r.plusArt.count!.emit("pointerup", {
      ...fakePointer(0, 0, 1),
      event: fakeEventData(),
    });
    expect(r.values.count.last("setText")).toEqual(["3"]);
  });
});

describe("WavePlannerPanel leftover branches", () => {
  it("uses default field values when a selected id has no stored caps", () => {
    const { panel } = open(["grunt"]);
    const box = panel as unknown as {
      counts: Map<string, number>;
      atMs: Map<string, number>;
      intervalMs: Map<string, number>;
      selectedIds: Set<string>;
      buildGroups: () => Array<{
        enemyId: string;
        count: number;
        atMs: number;
        intervalMs: number;
      }>;
      bumpField: (id: string, field: string, delta: number) => void;
    };
    box.counts.delete("grunt");
    box.atMs.delete("grunt");
    box.intervalMs.delete("grunt");
    const groups = box.buildGroups();
    expect(groups[0]?.enemyId).toBe("grunt");
    expect(groups[0]?.count).toBeGreaterThan(0);
    box.bumpField("missing", "count", 1);
  });

  it("destroy skips inactive objects and is a no-op the second time", () => {
    const { panel, ui, onDismiss } = open(["grunt"]);
    ui.maskGraphics.active = false;
    ui.startBtn.container.active = false;
    ui.closeBtn.container.active = false;
    ui.root.active = false;
    panel.destroy();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    panel.destroy();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("omits e2e targets when Start and Close have no screen rect", () => {
    const { panel } = open(["grunt"]);
    const rect = vi
      .spyOn(touchButton, "interactiveObjectScreenRect")
      .mockReturnValue(null);
    expect(panel.e2eTapTargets()).toEqual({});
    rect.mockRestore();
  });
});
