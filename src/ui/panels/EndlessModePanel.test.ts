import { describe, expect, it, vi } from "vitest";
import { rosterStore as store } from "../../test/rosterStore";
import { fakeEventData, fakePointer } from "../../test/fakeInput";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { EndlessModePanel } from "./EndlessModePanel";

type Row = {
  enemyId: string;
  bg: FakeGameObject;
  check: FakeGameObject;
  chevron: FakeGameObject | null;
  visible: boolean;
  capPlus: FakeGameObject;
  capMinus: FakeGameObject;
  capPlusArt: FakeGameObject | null;
  capMinusArt: FakeGameObject | null;
  capValue: FakeGameObject;
};
const ids = [
  "archer",
  "bruiser",
  "charger",
  "grunt",
  "lobber",
  "skirmisher",
  "ward",
  "zealot",
];
/** Enough rows to overflow the filled viewport (which shows more than six). */
const manyIds = [...ids, "raider", "oracle", "sentinel", "reaver"];
const pointer = (id = 1, y = 0) => ({
  ...fakePointer(0, y, id),
  event: fakeEventData(),
});

function open(enemyIds = ids, textures: string[] = []) {
  const scene = fakeScene({ textures });
  const onStart = vi.fn();
  const onDismiss = vi.fn();
  const panel = new EndlessModePanel(
    asScene(scene),
    store(enemyIds),
    onStart,
    onDismiss,
  );
  const rows = (panel as unknown as { rows: Row[] }).rows;
  const ui = panel as unknown as {
    startBtn: { container: FakeGameObject };
    closeBtn: { container: FakeGameObject };
    challengeRatingText: FakeGameObject;
    infiniteHpBg: FakeGameObject;
    infiniteHpCheck: FakeGameObject;
    root: FakeGameObject;
  };
  const row = (id: string) => rows.find((r) => r.enemyId === id)!;
  const tapRow = (id: string) => {
    row(id).bg.emit("pointerdown", pointer());
    scene.input.emit("pointerup", pointer());
  };
  const tapButton = (c: FakeGameObject) => {
    c.emit("pointerdown", fakePointer(0, 0, 1), 0, 0, fakeEventData());
    scene.input.hitTestPointer.mockReturnValueOnce([c]);
    scene.input.emit("pointerup", fakePointer(0, 0, 1));
  };
  return { scene, panel, onStart, onDismiss, rows, ui, row, tapRow, tapButton };
}

const COACHING_RE =
  /^(Tap |Drag |Hold )|Press again|Enter returns|Esc to |win a night/i;

function sceneTexts(scene: ReturnType<typeof fakeScene>): string[] {
  return scene.created
    .filter((o) => o.kind === "text")
    .map((o) => String(o.args[2] ?? ""));
}

describe("EndlessModePanel", () => {
  it("shows no tap or keyboard coaching copy", () => {
    const { scene } = open();
    expect(sceneTexts(scene).some((t) => COACHING_RE.test(t))).toBe(false);
  });

  it("lists playable enemies in order with the first preselected at the default cap", () => {
    const { panel, rows, row, ui } = open();
    expect(panel.e2eRosterEnemyIds()).toEqual(ids);
    expect(rows.map((r) => r.enemyId)).toEqual(ids);
    expect(panel.e2eSelectedEnemyIds()).toEqual(["archer"]);
    expect(panel.e2eSelectedEnemyId()).toBe("archer");
    expect(row("archer").check.last("setText")).toEqual(["☑"]);
    expect(row("grunt").check.last("setText")).toEqual(["☐"]);
    expect(panel.e2eEnemyConcurrentCap("grunt")).toBe(2);
    // archer CR 1 x cap 2
    expect(ui.challengeRatingText.last("setText")).toEqual([
      "Challenge rating: 2",
    ]);
    expect(panel.e2eInfiniteHpEnabled()).toBe(true);
  });

  it("falls back to a grunt row when no enemies are playable", () => {
    const { panel } = open([]);
    expect(panel.e2eRosterEnemyIds()).toEqual(["grunt"]);
  });

  it("tapping rows toggles selection, updates CR and enables/disables Start", () => {
    const { panel, tapRow, ui, row } = open();
    tapRow("bruiser"); // CR 2 x 2
    expect(panel.e2eSelectedEnemyIds()).toEqual(["archer", "bruiser"]);
    expect(ui.challengeRatingText.last("setText")).toEqual([
      "Challenge rating: 6",
    ]);
    // Selected rows use the panels' gold-trimmed theme fill (`bgSelected`).
    expect(row("bruiser").bg.last("setFillStyle")).toEqual([0x2e2416]);
    tapRow("archer");
    tapRow("bruiser");
    expect(panel.e2eSelectedEnemyIds()).toEqual([]);
    expect(ui.startBtn.container.alpha).toBe(0.45);
    expect(ui.startBtn.container.callsTo("disableInteractive")).toHaveLength(1);
    expect(row("archer").capPlus.alpha).toBe(0.65);
    tapRow("grunt");
    expect(ui.startBtn.container.alpha).toBe(1);
  });

  it("a drag on a row scrolls instead of toggling", () => {
    const { panel, scene, row } = open(manyIds);
    row("charger").bg.emit("pointerdown", pointer(1, 300));
    scene.input.emit("pointermove", pointer(1, 200));
    scene.input.emit("pointerup", pointer(1, 200));
    expect(panel.e2eSelectedEnemyIds()).toEqual(["archer"]);
    expect(panel.e2eEnemyListScrollState().scrollY).toBeGreaterThan(0);
  });

  it("cap +/- buttons clamp between 1 and 99 and feed the challenge rating", () => {
    const { panel, row, ui } = open();
    const archer = row("archer");
    archer.capPlus.emit("pointerup", pointer());
    expect(panel.e2eEnemyConcurrentCap("archer")).toBe(3);
    expect(archer.capValue.last("setText")).toEqual(["3"]);
    expect(ui.challengeRatingText.last("setText")).toEqual([
      "Challenge rating: 3",
    ]);
    for (let i = 0; i < 5; i++) archer.capMinus.emit("pointerup", pointer());
    expect(panel.e2eEnemyConcurrentCap("archer")).toBe(1);
    panel.e2eSetEnemyCap("archer", 500);
    expect(panel.e2eEnemyConcurrentCap("archer")).toBe(99);
  });

  it("the infinite HP row toggles its checkbox", () => {
    const { panel, ui } = open();
    ui.infiniteHpBg.emit("pointerup");
    expect(panel.e2eInfiniteHpEnabled()).toBe(false);
    expect(ui.infiniteHpCheck.last("setText")).toEqual(["☐"]);
    panel.e2eSetInfiniteHp(false);
    expect(ui.infiniteHpCheck.callsTo("setText")).toHaveLength(2);
    panel.e2eSetInfiniteHp(true);
    expect(ui.infiniteHpCheck.last("setText")).toEqual(["☑"]);
  });

  it("Start passes the selections and HP mode, then tears the panel down once", () => {
    const { onStart, onDismiss, tapRow, tapButton, ui, row } = open();
    tapRow("grunt");
    row("grunt").capPlus.emit("pointerup", pointer());
    ui.infiniteHpBg.emit("pointerup");
    tapButton(ui.startBtn.container);
    expect(onStart).toHaveBeenCalledWith(
      [
        { enemyId: "archer", concurrentCap: 2 },
        { enemyId: "grunt", concurrentCap: 3 },
      ],
      false,
    );
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(ui.root.destroyed).toBe(true);
  });

  it("Start does nothing with an empty selection; Close dismisses without starting", () => {
    const { onStart, onDismiss, tapRow, tapButton, ui, panel } = open();
    tapRow("archer");
    // Start is disabled visually; even if the handler runs it must not start.
    tapButton(ui.startBtn.container);
    expect(onStart).not.toHaveBeenCalled();
    tapButton(ui.closeBtn.container);
    expect(onStart).not.toHaveBeenCalled();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    panel.destroy();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("Close keeps the panel built, and reopening refreshes it in place", () => {
    const { panel, ui, onDismiss, tapButton, row } = open();
    tapButton(ui.closeBtn.container);
    expect(panel.isOpen).toBe(false);
    expect(ui.root.destroyed).toBe(false);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    // A parked panel reports no tap targets, so Town cannot tap a stale id.
    expect(panel.e2eTapTargets()).toEqual({});
    panel.reopen();
    expect(panel.isOpen).toBe(true);
    expect(ui.root.destroyed).toBe(false);
    expect(ui.root.last("setVisible")).toEqual([true]);
    // Reopening repaints the kept labels on the kept selection.
    expect(row("archer").check.last("setText")).toEqual(["☑"]);
    expect(ui.challengeRatingText.last("setText")).toEqual([
      "Challenge rating: 2",
    ]);
    panel.reopen(); // already open: no-op
    panel.destroy();
    expect(onDismiss).toHaveBeenCalledTimes(2);
    panel.destroy(); // already torn down
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });

  it("e2eStartWithEnemy starts with only that enemy at the default cap", () => {
    const { panel, onStart } = open();
    panel.e2eStartWithEnemy("ward", true);
    expect(onStart).toHaveBeenCalledWith(
      [{ enemyId: "ward", concurrentCap: 2 }],
      true,
    );
  });

  it("idle frames finish the rows the first window left out", () => {
    const { panel, rows } = open(manyIds);
    expect(rows.length).toBeLessThan(manyIds.length);
    for (let i = 0; i < 40; i++) panel.pumpIdle();
    expect([...rows.map((r) => r.enemyId)].sort()).toEqual([...manyIds].sort());
  });

  it("builds rows below the first window when the list scrolls to them", () => {
    const { panel, rows } = open(manyIds);
    expect(rows.length).toBeLessThan(manyIds.length);
    panel.e2eScrollEnemyList(10_000);
    expect([...rows.map((r) => r.enemyId)].sort()).toEqual([...manyIds].sort());
  });

  it("rows overflow the filled viewport: list scrolls and clamps at the end", () => {
    const { panel } = open(manyIds);
    const state = panel.e2eEnemyListScrollState();
    expect(state.maxVisibleRows).toBeGreaterThanOrEqual(6);
    expect(state.maxScroll).toBeGreaterThan(0);
    expect(state.scrollbarVisible).toBe(true);
    panel.e2eScrollEnemyList(10_000);
    expect(panel.e2eEnemyListScrollState().scrollY).toBe(state.maxScroll);
    panel.e2eScrollEnemyList(-20_000);
    expect(panel.e2eEnemyListScrollState().scrollY).toBe(0);
    const footer = panel.e2eFooterLayout();
    expect(footer.infiniteHpY).toBeLessThan(footer.challengeRatingY);
    expect(footer.challengeRatingY).toBeLessThan(footer.startY);
  });

  it("exposes e2e tap targets and touch-debug rects for every control", () => {
    const { panel } = open(["grunt", "skirmisher"]);
    const targets = panel.e2eTapTargets();
    const rects = panel.touchDebugScreenRects();
    for (const id of ["grunt", "skirmisher"]) {
      for (const kind of ["enemy", "cap-minus", "cap-plus"]) {
        const key =
          kind === "enemy" ? `endless-enemy-${id}` : `endless-${kind}-${id}`;
        const t = targets[key]!;
        expect(t, key).toBeDefined();
        // Every e2e tap point lands inside a touch-debug outline.
        expect(
          rects.some(
            (r) =>
              t.x >= r.x &&
              t.x <= r.x + r.width &&
              t.y >= r.y &&
              t.y <= r.y + r.height,
          ),
          key,
        ).toBe(true);
      }
      expect(targets[`endless-cap-minus-${id}`]!.x).toBeLessThan(
        targets[`endless-cap-plus-${id}`]!.x,
      );
    }
    expect(targets["endless-infinite-hp"]!.y).toBeLessThan(
      targets["endless-challenge-rating"]!.y,
    );
    // viewport + (name, cap column, minus, plus) per visible row + infinite HP, Start, Close
    expect(rects).toHaveLength(1 + 2 * 4 + 3);
    for (const r of rects) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(540);
      expect(r.y + r.height).toBeLessThanOrEqual(1200);
    }
  });
});

describe("EndlessModePanel accordion", () => {
  const tiered = ["grunt", "grunt_t2", "grunt_t3", "ward"];
  const chevronTap = (c: FakeGameObject) =>
    c.emit("pointerup", pointer(), 0, 0, fakeEventData());

  it("expands a tier line in place and lets its variants be selected", () => {
    const { panel, scene, row, rows } = open(tiered);
    // Collapsed tiers are not built: the open only pays for the base rows.
    expect(rows.map((r) => r.enemyId)).toEqual(["grunt", "ward"]);
    expect(panel.e2eRosterEnemyIds()).toEqual(tiered);
    expect(row("ward").chevron).toBeNull();
    const before = panel.e2eEnemyListScrollState().contentHeight;

    const chevron = row("grunt").chevron!;
    const down = fakeEventData();
    const stop = vi.spyOn(down, "stopPropagation");
    chevron.emit("pointerdown", pointer(), 0, 0, down);
    expect(stop).toHaveBeenCalledTimes(1);
    chevronTap(chevron);
    expect(row("grunt_t2").visible).toBe(true);
    expect(chevron.last("setText")).toEqual(["\u25be"]);
    expect(panel.e2eEnemyListScrollState().contentHeight).toBe(before + 2 * 74);

    row("grunt_t2").bg.emit("pointerdown", pointer());
    scene.input.emit("pointerup", pointer());
    expect(panel.e2eSelectedEnemyIds()).toEqual(["grunt", "grunt_t2"]);

    chevronTap(chevron);
    expect(row("grunt_t2").visible).toBe(false);
    expect(chevron.last("setText")).toEqual(["\u25b8"]);
  });

  it("hands the cap stepper taps to the painted art once it has loaded", () => {
    const { panel, row } = open(
      ["grunt"],
      ["uipart_tr-step-less", "uipart_tr-step-more"],
    );
    const r = row("grunt");
    expect(r.capPlusArt).not.toBeNull();
    expect(r.capPlus.last("setVisible")).toEqual([false]);
    r.capPlusArt!.emit("pointerup", pointer());
    expect(panel.e2eEnemyConcurrentCap("grunt")).toBe(3);
    expect(r.capValue.last("setText")).toEqual(["3"]);
  });
});

describe("EndlessModePanel leftover branches", () => {
  it("reports a null selection and cap when nothing is selected or known", () => {
    const { panel, tapRow } = open(["grunt"]);
    tapRow("grunt");
    expect(panel.e2eSelectedEnemyId()).toBeNull();
    expect(panel.e2eSelectedEnemyIds()).toEqual([]);
    expect(panel.e2eEnemyConcurrentCap("missing")).toBeNull();
  });

  it("destroy skips inactive objects and is a no-op the second time", () => {
    const { panel, ui, onDismiss } = open(["grunt"]);
    const box = panel as unknown as {
      maskGraphics: { active: boolean; destroy: ReturnType<typeof vi.fn> };
    };
    box.maskGraphics.active = false;
    ui.startBtn.container.active = false;
    ui.closeBtn.container.active = false;
    ui.root.active = false;
    panel.destroy();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    panel.destroy();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe("EndlessModePanel cap fallbacks", () => {
  it("uses the minimum cap when a selected id has no stored value", () => {
    const { panel } = open(["grunt"]);
    const box = panel as unknown as {
      caps: Map<string, number>;
      bumpCap: (id: string, delta: number) => void;
      buildSelections: () => Array<{ enemyId: string; concurrentCap: number }>;
    };
    box.caps.delete("grunt");
    const before = box.buildSelections();
    expect(before[0]?.concurrentCap).toBeGreaterThan(0);
    box.bumpCap("grunt", 1);
    expect(box.caps.get("grunt")).toBe(before[0]!.concurrentCap + 1);
    box.bumpCap("missing", 1);
  });
});
