import { afterEach, describe, expect, it, vi } from "vitest";
import { GAME } from "../../config";
import { assembleNightLootSummary } from "../../gear/nightLootSummary";
import { gearFixture } from "../../test/gearFixture";
import { owned, panelSave } from "../../test/gearPanelFixture";
import { uiPartKey } from "../../content/uiParts";
import type { EquipSlot } from "../../gear/gearTypes";
import { equipNightDrop, VERDICT_PART } from "../gearPanel/nightDropView";
import { restoreFontLoading, stubFontLoading } from "../../test/fontLoading";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import {
  layoutNightLootSummary,
  NightLootSummaryPanel,
} from "./NightLootSummaryPanel";

const catalog = gearFixture();

function summaryWon() {
  return assembleNightLootSummary({
    won: true,
    night: 3,
    goldEarned: 40,
    goldTotal: 90,
    wallHp: 82,
    wallHpMax: 100,
    wallDamage: 18,
    drops: [
      { baseId: "cap", rarity: "magic", itemLevel: 2, affixes: [] },
      { baseId: "band", rarity: "rare", itemLevel: 3, affixes: [] },
    ],
    soldCount: 1,
    soldGold: 6,
    bagFreeSlots: 1,
    catalog,
  });
}

function summaryLostEmpty() {
  return assembleNightLootSummary({
    won: false,
    night: 2,
    goldEarned: 10,
    goldTotal: 10,
    wallHp: 0,
    wallHpMax: 100,
    wallDamage: 100,
    drops: [],
    soldCount: 0,
    soldGold: 0,
    bagFreeSlots: 4,
    catalog,
  });
}

function textsOf(scene: ReturnType<typeof fakeScene>): string[] {
  const out: string[] = [];
  for (const go of scene.made("text")) {
    const initial = go.args[2];
    if (typeof initial === "string" && initial) out.push(initial);
    for (const call of go.callsTo("setText")) {
      if (typeof call[0] === "string") out.push(call[0]);
    }
  }
  return out;
}

describe("NightLootSummaryPanel", () => {
  afterEach(async () => {
    await restoreFontLoading();
  });

  it("e2eHideForCapture hides loot chrome for defense-world screenshots", () => {
    const panel = new NightLootSummaryPanel(
      asScene(fakeScene()),
      summaryWon(),
      vi.fn(),
    );
    panel.e2eHideForCapture();
    expect(
      (panel.root as unknown as FakeGameObject).last("setVisible"),
    ).toEqual([false]);
  });

  it("renders a won summary with rarity-coloured loot and a return button", () => {
    const scene = fakeScene();
    const onReturn = vi.fn();
    const panel = new NightLootSummaryPanel(
      asScene(scene),
      summaryWon(),
      onReturn,
    );
    const labels = textsOf(scene);
    expect(labels).toContain("Night 3 defended!");
    expect(labels).toContain("Dawn breaks over the settlement.");
    expect(labels.some((t) => t.includes("Campaign"))).toBe(false);
    expect(labels).toContain("+40");
    expect(labels).toContain("90");
    expect(labels).toContain("• Cap");
    expect(labels.some((t) => t.includes("Band"))).toBe(false);
    expect(labels).toContain(
      "1 item auto-sold because the bag was full (6 gold)",
    );
    expect(labels).toContain("82");
    expect(labels).toContain("/ 100 HP");
    expect(labels).toContain("Back to Town");
    expect(labels).not.toContain("Enter or Space");
    expect((panel.root as unknown as FakeGameObject).last("setData")).toEqual([
      "testid",
      "defense-night-summary",
    ]);
    expect(
      (panel.returnBtn.container as unknown as FakeGameObject).last("setData"),
    ).toEqual(["testid", "defense-return-to-town"]);
    const cap = scene.made("text").find((t) => t.args[2] === "• Cap");
    expect((cap as FakeGameObject | undefined)?.args[3]).toMatchObject({
      color: "#0000ff",
    });
  });

  it("renders a lost summary with no loot and returns on Enter", () => {
    const listeners = new Map<string, EventListener>();
    vi.stubGlobal("window", {
      addEventListener: (type: string, fn: EventListener) => {
        listeners.set(type, fn);
      },
      removeEventListener: (type: string) => {
        listeners.delete(type);
      },
      devicePixelRatio: 1,
    });
    const scene = fakeScene();
    const onReturn = vi.fn();
    const panel = new NightLootSummaryPanel(
      asScene(scene),
      summaryLostEmpty(),
      onReturn,
    );
    const labels = textsOf(scene);
    expect(labels).toContain("Night 2 lost");
    expect(labels).toContain("No loot this night.");
    expect(labels).toContain("0");
    expect(labels).toContain("/ 100 HP");
    expect(labels.some((t) => t.includes("auto-sold"))).toBe(false);

    const keydown = listeners.get("keydown");
    expect(keydown).toBeTypeOf("function");
    const event = {
      code: "Enter",
      key: "Enter",
      repeat: false,
      preventDefault: vi.fn(),
    };
    keydown?.(event as unknown as Event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(onReturn).toHaveBeenCalledTimes(1);

    // Destroyed panel ignores further keys and is idempotent.
    keydown?.(event as unknown as Event);
    expect(onReturn).toHaveBeenCalledTimes(1);
    panel.destroy();
    expect(listeners.has("keydown")).toBe(false);
  });

  it("ignores Space key repeat and tears down on shutdown", () => {
    const listeners = new Map<string, EventListener>();
    vi.stubGlobal("window", {
      addEventListener: (type: string, fn: EventListener) => {
        listeners.set(type, fn);
      },
      removeEventListener: (type: string) => {
        listeners.delete(type);
      },
      devicePixelRatio: 1,
    });
    const scene = fakeScene();
    const onReturn = vi.fn();
    const panel = new NightLootSummaryPanel(
      asScene(scene),
      summaryLostEmpty(),
      onReturn,
    );
    const keydown = listeners.get("keydown");
    keydown?.({
      code: "Space",
      key: " ",
      repeat: true,
      preventDefault: vi.fn(),
    } as unknown as Event);
    expect(onReturn).not.toHaveBeenCalled();
    scene.events.emit("shutdown");
    expect((panel.root as unknown as FakeGameObject).destroyed).toBe(true);
    expect(listeners.has("keydown")).toBe(false);
  });
});

describe("NightLootSummaryPanel repair offer", () => {
  const worn = () => ({
    ...summaryWon(),
    structureNote: "Lost 1 palisade · repair 6g (won-night wear 1g)",
  });

  it("offers Repair all, pays once, and rewrites the note", () => {
    const scene = fakeScene();
    const run = vi.fn(() => 6);
    const panel = new NightLootSummaryPanel(asScene(scene), worn(), vi.fn(), {
      repair: { cost: 6, run },
    });
    expect(textsOf(scene)).toContain("Repair all · 6g");
    expect(panel.repairBtn).not.toBeNull();
    panel.repairAll();
    expect(run).toHaveBeenCalledTimes(1);
    expect(textsOf(scene)).toContain("Lost 1 palisade · repaired for 6g");
    // The total gold plate follows the payment (90 - 6).
    expect(textsOf(scene)).toContain("84");
    // A second tap cannot charge the player twice.
    panel.repairAll();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("hides Repair all when the gold is short, and keeps the bill on the note", () => {
    const scene = fakeScene();
    const short = {
      ...summaryWon(),
      structureNote: "Lost 1 palisade · repair 120g",
    };
    const panel = new NightLootSummaryPanel(asScene(scene), short, vi.fn(), {
      repair: { cost: 120, run: vi.fn(() => 0) },
    });
    expect(panel.repairBtn).toBeNull();
    expect(textsOf(scene).some((t) => t.startsWith("Repair all"))).toBe(false);
    expect(textsOf(scene)).toContain("Lost 1 palisade · repair 120g");
  });

  it("says why a payment failed instead of doing nothing", () => {
    const scene = fakeScene();
    const run = vi.fn(() => 0);
    const panel = new NightLootSummaryPanel(asScene(scene), worn(), vi.fn(), {
      repair: { cost: 6, run },
    });
    panel.repairAll();
    expect(run).toHaveBeenCalledTimes(1);
    expect(textsOf(scene)).toContain("Lost 1 palisade · not enough gold");
    // The gold plate keeps the real total: a failed tap charges nothing.
    expect(textsOf(scene)).toContain("90");
  });

  it("has no repair button when nothing is damaged", () => {
    const scene = fakeScene();
    const panel = new NightLootSummaryPanel(
      asScene(scene),
      summaryWon(),
      vi.fn(),
      { repair: { cost: 0, run: vi.fn(() => 0) } },
    );
    expect(panel.repairBtn).toBeNull();
    expect(textsOf(scene).some((t) => t.startsWith("Repair all"))).toBe(false);
  });
});

describe("NightLootSummaryPanel report link", () => {
  const report = {
    slain: 2,
    spawned: 2,
    playerHp: 60,
    playerHpMax: 100,
  };

  it("opens the night report from the card and Esc goes back", () => {
    const listeners = new Map<string, EventListener>();
    vi.stubGlobal("window", {
      addEventListener: (type: string, fn: EventListener) => {
        listeners.set(type, fn);
      },
      removeEventListener: (type: string) => {
        listeners.delete(type);
      },
      devicePixelRatio: 1,
    });
    const scene = fakeScene();
    const panel = new NightLootSummaryPanel(
      asScene(scene),
      summaryWon(),
      vi.fn(),
      { report },
    );
    expect(textsOf(scene)).toContain("NIGHT REPORT");
    const link = scene
      .made("rectangle")
      .find(
        (z) =>
          (z as FakeGameObject).last("setData")?.[1] ===
          "defense-night-report-link",
      ) as unknown as { emit(e: string): void } | undefined;
    expect(link).toBeDefined();
    link?.emit("pointerup");

    const labels = textsOf(scene);
    expect(labels).toContain("Night 3");
    expect(labels).toContain("The wall held.");
    expect(labels).toContain("ENEMIES SLAIN");
    expect(labels).toContain("Back to summary");
    expect(labels).not.toContain("Esc to close · Enter returns to town");
    expect((panel.root as unknown as FakeGameObject).visible).toBe(false);

    // A second tap while the report is open is ignored.
    panel.openReport();

    // e2e taps follow the open report; the card's link is not tappable under it.
    const reportTargets: Record<string, { x: number; y: number }> = {};
    panel.e2eTapTargets(reportTargets);
    expect(panel.e2eReportBoard()).toBe("overview");
    expect(reportTargets["defense-report-close"]).toBeDefined();
    expect(reportTargets["defense-night-report-link"]).toBeUndefined();

    listeners.get("keydown")?.({
      key: "Escape",
      code: "Escape",
      preventDefault: vi.fn(),
    } as unknown as Event);
    expect((panel.root as unknown as FakeGameObject).visible).toBe(true);
    const returnBtn = panel.returnBtn.container as unknown as FakeGameObject;
    expect(returnBtn.visible).toBe(true);
    const cardTargets: Record<string, { x: number; y: number }> = {};
    panel.e2eTapTargets(cardTargets);
    expect(panel.e2eReportBoard()).toBeNull();
    expect(cardTargets["defense-night-report-link"]).toBeDefined();

    // The report stays built: reopening it shows the same screen and creates
    // no new text or shapes, so a second open costs no build work.
    const built = scene.made("rectangle").length + scene.made("text").length;
    panel.openReport();
    expect(panel.e2eReportBoard()).toBe("overview");
    expect(scene.made("rectangle").length + scene.made("text").length).toBe(
      built,
    );
    const reopened: Record<string, { x: number; y: number }> = {};
    panel.e2eTapTargets(reopened);
    expect(reopened["defense-report-close"]).toBeDefined();
  });

  it("has no report link without run counters", () => {
    const scene = fakeScene();
    const panel = new NightLootSummaryPanel(
      asScene(scene),
      summaryWon(),
      vi.fn(),
    );
    expect(textsOf(scene)).not.toContain("NIGHT REPORT");
    panel.openReport();
    expect(textsOf(scene)).not.toContain("Back to summary");
  });

  it("switches from Overview to the Damage board and back", () => {
    const scene = fakeScene();
    const panel = new NightLootSummaryPanel(
      asScene(scene),
      summaryWon(),
      vi.fn(),
      {
        report: {
          ...report,
          telemetry: {
            dealt: { weapon: 120, spells: 80 },
            taken: { melee: 30 },
            kills: { weapon: 2, spells: 1 },
            spellSchools: { fire: 60, frost: 20 },
            landed: { allies: 40, wall: 12 },
            mitigation: {
              incoming: 60,
              landed: 30,
              dodged: 1,
              healed: 40,
              lifesteal: 10,
            },
          },
        },
      },
    );
    panel.openReport();
    expect(textsOf(scene)).toContain("OVERVIEW");
    expect(textsOf(scene)).toContain("DAMAGE");
    expect(textsOf(scene)).not.toContain("DAMAGE DEALT");

    // The Damage layer's zones are created last; they are the ones on top.
    const tab = (id: string) =>
      [...scene.made("rectangle")]
        .reverse()
        .find(
          (z) => (z as FakeGameObject).last("setData")?.[1] === id,
        ) as unknown as { emit(e: string): void } | undefined;
    tab("defense-report-tab-damage")?.emit("pointerup");
    expect(panel.e2eReportBoard()).toBe("damage");
    const damageTargets: Record<string, { x: number; y: number }> = {};
    panel.e2eTapTargets(damageTargets);
    expect(damageTargets["defense-report-tab-overview"]).toBeDefined();
    expect(damageTargets["defense-report-close"]).toBeDefined();
    const damage = textsOf(scene);
    expect(damage).toContain("DAMAGE DEALT");
    expect(damage).toContain("SPELL DAMAGE BY SCHOOL");
    expect(damage).toContain("DAMAGE TAKEN");
    expect(damage).not.toContain("WHERE IT LANDED");
    expect(damage).toContain("MITIGATION");
    expect(damage).toContain("ARMOUR");
    expect(damage).toContain("DODGED");
    expect(damage).toContain("WHO GOT THE KILL");
    expect(damage).toContain("Fire");
    expect(damage).toContain("Weapon");
    expect(damage).toContain("120");
    expect(damage).toContain("60%");

    tab("defense-report-tab-overview")?.emit("pointerup");
    expect(panel.e2eReportBoard()).toBe("overview");
    expect(textsOf(scene)).toContain("ENEMIES SLAIN");

    // Back from the Damage board, then reopen: the report is kept, but it
    // shows its cover board again, like a fresh open. The Overview layer's own
    // Damage tab is the live one here (the Damage layer's copy is already on).
    const overviewTab = (id: string) =>
      scene
        .made("rectangle")
        .find((z) => (z as FakeGameObject).last("setData")?.[1] === id) as
        | { emit(e: string): void }
        | undefined;
    overviewTab("defense-report-tab-damage")?.emit("pointerup");
    expect(panel.e2eReportBoard()).toBe("damage");
    tab("defense-report-close")?.emit("pointerup");
    expect(panel.e2eReportBoard()).toBeNull();
    panel.openReport();
    expect(panel.e2eReportBoard()).toBe("overview");
  });
});

describe("NightLootSummaryPanel drops and tips", () => {
  it("shows a verdict per kept drop and Equip swaps even with a full bag", () => {
    const worn = owned(1, "cap");
    const drop = owned(2, "cap", { affixes: [{ id: "vital", value: 4 }] });
    let save = panelSave(3, 90, [worn, drop], { helm: 1 });
    const equip = vi.fn((uid: number) => {
      save = equipNightDrop(catalog, save, uid);
      return save;
    });
    const scene = fakeScene();
    const panel = new NightLootSummaryPanel(
      asScene(scene),
      summaryWon(),
      vi.fn(),
      {
        drops: { catalog, uids: [2], getSave: () => save, equip },
      },
    );
    const labels = textsOf(scene);
    expect(labels).toContain("BETTER");
    expect(labels).toContain("Equip");
    expect(labels.some((t) => t.includes("tap i to compare"))).toBe(false);
    const [target] = panel.dropTargets();
    expect(target?.uid).toBe(2);
    // Tap Equip: the zone under the button.
    const zones = scene
      .made("rectangle")
      .filter(
        (z) => z.args[0] === target?.equip.x && z.args[1] === target?.equip.y,
      );
    expect(zones.length).toBeGreaterThan(0);
    (zones[0] as unknown as { emit(e: string): void }).emit("pointerup");
    expect(equip).toHaveBeenCalledWith(2, undefined);
    expect(save.gear.equipped.helm).toBe(2);
    expect(textsOf(scene)).toContain("Worn");
  });

  it("opens the compare tooltip with coloured stat rows", () => {
    const worn = owned(1, "cap");
    const drop = owned(2, "cap", { affixes: [{ id: "vital", value: 4 }] });
    const save = panelSave(3, 90, [worn, drop], { helm: 1 });
    const scene = fakeScene();
    const panel = new NightLootSummaryPanel(
      asScene(scene),
      summaryWon(),
      vi.fn(),
      {
        drops: { catalog, uids: [2], getSave: () => save, equip: () => save },
      },
    );
    panel.openCompare(2);
    const labels = textsOf(scene);
    expect(labels).toContain("NEW DROP");
    expect(labels).toContain("Keep current");
    // The drop row already carries the verdict; the tooltip does not repeat it.
    expect(labels).not.toContain("Better");
    expect(labels).not.toContain("One lower stat does not sink it.");
  });

  it("skips the Tips chrome when no tips are passed", () => {
    const scene = fakeScene();
    new NightLootSummaryPanel(asScene(scene), summaryLostEmpty(), vi.fn());
    expect(textsOf(scene)).not.toContain("TIPS");
  });

  it("shows Tips on a lost night when tips are provided", () => {
    const scene = fakeScene();
    new NightLootSummaryPanel(asScene(scene), summaryLostEmpty(), vi.fn(), {
      tips: [
        {
          icon: "shield",
          title: "Raise the wall",
          body: "Beacon · next level +20 wall HP · 50g",
        },
      ],
    });
    const labels = textsOf(scene);
    expect(labels).toContain("TIPS");
    expect(labels).toContain("Raise the wall");
  });
});

describe("NightLootSummaryPanel compare tooltip", () => {
  /**
   * Phaser hands a pointerup to every interactive object at the point, newest
   * first, and stops when a handler calls `stopPropagation`. Mirror that here
   * so a test fails when the tooltip leaves the row buttons live underneath.
   */
  function tapThrough(
    scene: ReturnType<typeof fakeScene>,
    point: { x: number; y: number },
  ): boolean {
    let stopped = false;
    const event = {
      stopPropagation: () => {
        stopped = true;
      },
    };
    for (const zone of [...scene.made("rectangle")].reverse()) {
      if (stopped) return true;
      const go = zone as unknown as FakeGameObject;
      if (!hits(go, point)) continue;
      go.emit("pointerup", null, point.x, point.y, event);
    }
    return stopped;
  }

  /** Does an interactive object cover `point` (its centre plus half its size)? */
  function hits(go: FakeGameObject, point: { x: number; y: number }): boolean {
    const input = go.input as { enabled?: boolean } | undefined;
    if (input?.enabled === false) return false;
    const [cx, cy, w, h] = go.args as [number, number, number, number];
    if (typeof cx !== "number" || typeof cy !== "number") return false;
    return (
      Math.abs(point.x - cx) <= (w ?? 0) / 2 &&
      Math.abs(point.y - cy) <= (h ?? 0) / 2
    );
  }

  /** The exposed e2e tap point for a pinned tooltip control. */
  function tipTarget(
    panel: NightLootSummaryPanel,
    id: string,
  ): { x: number; y: number } {
    const targets: Record<string, { x: number; y: number }> = {};
    panel.e2eTapTargets(targets);
    const target = targets[id];
    if (!target) throw new Error(`missing tooltip tap target ${id}`);
    return target;
  }

  function setupWithDrops(count: number) {
    const worn = owned(1, "cap");
    const drops = Array.from({ length: count }, (_, i) =>
      owned(i + 2, "cap", { affixes: [{ id: "vital", value: 4 + i }] }),
    );
    let save = panelSave(3, 90, [worn, ...drops], { helm: 1 });
    const equip = vi.fn((uid: number) => {
      save = equipNightDrop(catalog, save, uid);
      return save;
    });
    const scene = fakeScene();
    const panel = new NightLootSummaryPanel(
      asScene(scene),
      summaryWon(),
      vi.fn(),
      {
        drops: {
          catalog,
          uids: drops.map((d) => d.uid),
          getSave: () => save,
          equip,
        },
      },
    );
    return { scene, panel, equip, save: () => save };
  }

  function returnVisible(panel: NightLootSummaryPanel): boolean {
    return Boolean(
      (panel.returnBtn.container as unknown as FakeGameObject).visible,
    );
  }

  it("a tap outside the pinned tooltip never reaches the row's Equip button", () => {
    const { scene, panel, equip, save } = setupWithDrops(1);
    panel.openCompare(2);
    expect(returnVisible(panel)).toBe(false);
    const [row] = panel.dropTargets();
    const openTargets: Record<string, { x: number; y: number }> = {};
    panel.e2eTapTargets(openTargets);
    expect(openTargets["defense-drop-tip-dismiss"]).toBeDefined();
    expect(openTargets["defense-drop-tip-equip"]).toBeDefined();

    // With the tooltip up, a tap on the row's Equip falls on the full-screen
    // backdrop: it must close the tooltip and not equip the drop.
    expect(tapThrough(scene, row?.equip ?? { x: 0, y: 0 })).toBe(true);
    expect(equip).not.toHaveBeenCalled();
    expect(save().gear.equipped.helm).toBe(1);
    expect(returnVisible(panel)).toBe(true);
    const closedTargets: Record<string, { x: number; y: number }> = {};
    panel.e2eTapTargets(closedTargets);
    expect(closedTargets["defense-drop-tip-dismiss"]).toBeUndefined();
    expect(closedTargets["defense-drop-tip-equip"]).toBeUndefined();
  });

  it("a tap on the pinned tooltip's body stops there and keeps it open", () => {
    const { scene, panel, equip, save } = setupWithDrops(6);
    panel.openCompare(6);
    const body = scene
      .made("rectangle")
      .find((z) => z.args[2] === 508) as unknown as FakeGameObject;
    expect(body).toBeDefined();
    const [bx, by, bw, bh] = body.args as [number, number, number, number];

    // A row button sits under the tooltip's card body; the body takes the tap.
    const under = panel
      .dropTargets()
      .find(
        (r) =>
          Math.abs(r.equip.x - bx) <= bw / 2 &&
          Math.abs(r.equip.y - by) <= bh / 2,
      );
    expect(under).toBeDefined();
    expect(tapThrough(scene, under?.equip ?? { x: 0, y: 0 })).toBe(true);
    expect(equip).not.toHaveBeenCalled();
    expect(save().gear.equipped.helm).toBe(1);
    // This tooltip opened below its row and covers Back to Town.
    expect(returnVisible(panel)).toBe(false);
  });

  it("the tooltip's own Equip button still equips the drop", () => {
    const { scene, panel, equip, save } = setupWithDrops(1);
    panel.openCompare(2);
    expect(tapThrough(scene, tipTarget(panel, "defense-drop-tip-equip"))).toBe(
      true,
    );
    expect(equip).toHaveBeenCalledWith(2, undefined);
    expect(save().gear.equipped.helm).toBe(2);
  });

  function setup(equipped = false) {
    const worn = owned(1, "cap");
    const drop = owned(2, "cap", { affixes: [{ id: "vital", value: 4 }] });
    let save = panelSave(3, 90, [worn, drop], { helm: equipped ? 2 : 1 });
    const scene = fakeScene();
    const panel = new NightLootSummaryPanel(
      asScene(scene),
      summaryWon(),
      vi.fn(),
      {
        drops: {
          catalog,
          uids: [2],
          getSave: () => save,
          equip: (uid) => {
            save = equipNightDrop(catalog, save, uid);
            return save;
          },
        },
      },
    );
    const zoneAt = (p: { x: number; y: number } | undefined) =>
      scene
        .made("rectangle")
        .find((z) => z.args[0] === p?.x && z.args[1] === p?.y) as unknown as {
        emit(e: string): void;
      };
    return { scene, panel, zoneAt, save: () => save };
  }

  it("hover previews, pointer-out closes, tap pins and taps toggle it off", () => {
    const { scene, panel, zoneAt } = setup();
    const [t] = panel.dropTargets();
    const info = zoneAt(t?.info);
    info.emit("pointerover");
    expect(textsOf(scene)).toContain("NEW DROP");
    expect(textsOf(scene)).not.toContain("Keep current");
    info.emit("pointerout");
    info.emit("pointerup");
    expect(textsOf(scene)).toContain("Keep current");
    info.emit("pointerout");
    info.emit("pointerup");
    panel.destroy();
    panel.destroy();
  });

  it("shows one slot chip per ring slot and equips into the chosen slot", () => {
    const ringA = owned(1, "band");
    const ringB = owned(2, "band", {
      rarity: "magic",
      affixes: [{ id: "vital", value: 4 }],
    });
    const drop = owned(3, "band", { affixes: [{ id: "vital", value: 4 }] });
    let save = panelSave(3, 90, [ringA, ringB, drop], {
      ring1: 1,
      ring2: 2,
    });
    const equip = vi.fn((uid: number, slot?: EquipSlot) => {
      save = equipNightDrop(catalog, save, uid, slot);
      return save;
    });
    const scene = fakeScene();
    const panel = new NightLootSummaryPanel(
      asScene(scene),
      summaryWon(),
      vi.fn(),
      {
        drops: { catalog, uids: [3], getSave: () => save, equip },
      },
    );
    const [row] = panel.dropTargets();
    if (!row) throw new Error("missing drop row");
    const infoZone = scene
      .made("rectangle")
      .find((z) => z.args[0] === row.info.x && z.args[1] === row.info.y) as
      | { emit(e: string): void }
      | undefined;

    // The row carries one verdict mark and slot tag per ring slot.
    expect(textsOf(scene)).toEqual(expect.arrayContaining(["R1", "R2"]));
    expect(textsOf(scene)).not.toContain("WORN");

    // Hover shows both slot indicators, but they do not take taps.
    infoZone?.emit("pointerover");
    const hoverLabels = textsOf(scene);
    expect(hoverLabels).toContain("RING 1");
    expect(hoverLabels).toContain("RING 2");
    const hoverTargets: Record<string, { x: number; y: number }> = {};
    panel.e2eTapTargets(hoverTargets);
    expect(hoverTargets["defense-drop-tip-slot-ring1"]).toBeUndefined();
    infoZone?.emit("pointerout");

    // Pinning makes the chips tappable: choosing Ring 2 compares with it.
    panel.openCompare(3);
    const chips = scene
      .made("rectangle")
      .filter((r) => r.args[2] === 68 && r.args[3] === 20);
    expect(chips).toHaveLength(2);
    expect(textsOf(scene)).toContain("Band (Common)");
    expect(
      tapThrough(scene, tipTarget(panel, "defense-drop-tip-slot-ring2")),
    ).toBe(true);
    expect(textsOf(scene)).toContain("Vital Band (Magic)");
    // Tap Ring 1: the pinned tooltip repaints against that slot.
    const painted = scene.made("text").length;
    expect(
      tapThrough(scene, tipTarget(panel, "defense-drop-tip-slot-ring1")),
    ).toBe(true);
    expect(
      scene
        .made("text")
        .slice(painted)
        .map((t) => t.args[2]),
    ).toContain("Band (Common)");
    // Back to Ring 2, then Equip goes into ring2.
    expect(
      tapThrough(scene, tipTarget(panel, "defense-drop-tip-slot-ring2")),
    ).toBe(true);
    expect(tapThrough(scene, tipTarget(panel, "defense-drop-tip-equip"))).toBe(
      true,
    );
    expect(equip).toHaveBeenCalledWith(3, "ring2");
    expect(save.gear.equipped).toEqual({ ring1: 1, ring2: 3 });
    // The equipped row hides its slot verdicts and reads WORN.
    expect(textsOf(scene)).toContain("WORN");
  });

  it("draws two verdict icons on a ring drop row when the art exists", () => {
    const ringA = owned(1, "band");
    const ringB = owned(2, "band", {
      rarity: "magic",
      affixes: [{ id: "vital", value: 4 }],
    });
    const drop = owned(3, "band", { affixes: [{ id: "vital", value: 4 }] });
    const save = panelSave(3, 90, [ringA, ringB, drop], {
      ring1: 1,
      ring2: 2,
    });
    const scene = fakeScene({
      textures: [uiPartKey(VERDICT_PART.better)],
    });
    new NightLootSummaryPanel(asScene(scene), summaryWon(), vi.fn(), {
      drops: { catalog, uids: [3], getSave: () => save, equip: () => save },
    });
    const icons = scene
      .made("image")
      .filter((i) => i.args[2] === uiPartKey(VERDICT_PART.better));
    expect(icons).toHaveLength(2);
    expect(textsOf(scene)).toEqual(expect.arrayContaining(["R1", "R2"]));
  });

  it("an equipped drop shows a Close-only tooltip", () => {
    const { scene, panel } = setup(true);
    panel.openCompare(2);
    expect(textsOf(scene)).toContain("WORN NOW");
    expect(textsOf(scene)).toContain("Close");
    panel.openCompare(99);
  });
});

describe("layoutNightLootSummary", () => {
  it("stacks the sections top to bottom inside the card", () => {
    const L = layoutNightLootSummary(summaryWon(), { rows: 5 });
    const ys = [
      L.titleY,
      L.flavorY,
      L.dividerY,
      L.stats.y,
      L.spoilsY,
      L.rows.y,
      L.soldY ?? 0,
      L.button.y,
      L.hintY,
    ];
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
    expect(L.cardTop + L.cardH).toBeLessThanOrEqual(1200);
    expect(L.cardTop + L.cardH).toBeGreaterThan(L.hintY);
  });

  it("adds a structures line under the loot when the layout changed", () => {
    const plain = layoutNightLootSummary(summaryWon(), { rows: 2 });
    const noted = layoutNightLootSummary(
      { ...summaryWon(), structureNote: "Lost 1 palisade · repair 9g" },
      { rows: 2 },
    );
    expect(plain.structuresY).toBeNull();
    expect(noted.structuresY).not.toBeNull();
    expect(noted.structuresY ?? 0).toBeGreaterThan(noted.rows.y);
    expect(noted.button.y).toBeGreaterThan(plain.button.y);
  });

  it("omits Tips layout when tip count is zero", () => {
    const L = layoutNightLootSummary(summaryLostEmpty(), { rows: 0, tips: 0 });
    expect(L.tips).toBeNull();
  });

  it("uses the empty-loot box and Tips on a lost night", () => {
    const L = layoutNightLootSummary(summaryLostEmpty(), { rows: 0, tips: 2 });
    expect(L.emptyY).not.toBeNull();
    expect(L.soldY).toBeNull();
    expect(L.tips?.y).toBeGreaterThan(L.emptyY ?? 0);
    expect(L.button.y).toBeGreaterThan((L.tips?.y ?? 0) + 2 * 56);
  });

  it("makes room for the night report link above Back to Town", () => {
    const plain = layoutNightLootSummary(summaryWon(), { rows: 2 });
    const linked = layoutNightLootSummary(summaryWon(), {
      rows: 2,
      report: true,
    });
    expect(plain.reportRow).toBeNull();
    expect(linked.reportRow?.h).toBe(44);
    expect(linked.reportRow?.y ?? 0).toBeLessThan(linked.button.y);
    expect(linked.button.y).toBeGreaterThan(plain.button.y);
    expect(linked.cardTop + linked.cardH).toBeLessThanOrEqual(1200);
  });

  it("keeps Repair all clear of Back to Town", () => {
    const plain = layoutNightLootSummary(summaryWon(), { rows: 2 });
    const L = layoutNightLootSummary(summaryWon(), {
      rows: 2,
      report: true,
      repair: true,
    });
    const repair = L.repair;
    if (!repair) throw new Error("missing repair slot");
    // `button.y` is the button's top edge: keep real air under the plate.
    expect(L.button.y).toBeGreaterThanOrEqual(repair.y + repair.h + 8);
    // The taller footer grows the card instead of pushing a button off it.
    expect(L.cardH).toBeGreaterThan(plain.cardH);
    expect(L.hintY).toBeGreaterThan(L.button.y + L.button.h);
  });
});

describe("NightLootSummaryPanel quirk branches", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /**
   * A won card with `count` kept drops, each a Vital roll over the worn cap.
   * Pass `withRepair` to offer the Repair all plate (6g from 90g).
   */
  function dropsScene(count: number, withRepair = false) {
    const wornItem = owned(1, "cap");
    const drops = Array.from({ length: count }, (_, i) =>
      owned(i + 2, "cap", { affixes: [{ id: "vital", value: 4 + i }] }),
    );
    let save = panelSave(3, 90, [wornItem, ...drops], { helm: 1 });
    const equip = vi.fn((uid: number) => {
      save = equipNightDrop(catalog, save, uid);
      return save;
    });
    const scene = fakeScene();
    const panel = new NightLootSummaryPanel(
      asScene(scene),
      summaryWon(),
      vi.fn(),
      {
        drops: {
          catalog,
          uids: drops.map((d) => d.uid),
          getSave: () => save,
          equip,
        },
        ...(withRepair ? { repair: { cost: 6, run: vi.fn(() => 6) } } : {}),
      },
    );
    return { scene, panel, equip, save: () => save };
  }

  function zoneAt(
    scene: ReturnType<typeof fakeScene>,
    p: { x: number; y: number } | undefined,
  ) {
    return scene
      .made("rectangle")
      .find((z) => z.args[0] === p?.x && z.args[1] === p?.y) as unknown as {
      emit(e: string): void;
    };
  }

  function tapTarget(panel: NightLootSummaryPanel, id: string) {
    const out: Record<string, { x: number; y: number }> = {};
    panel.e2eTapTargets(out);
    const target = out[id];
    if (!target) throw new Error(`missing tap target ${id}`);
    return target;
  }

  function returnVisible(panel: NightLootSummaryPanel): boolean {
    return Boolean(
      (panel.returnBtn.container as unknown as FakeGameObject).visible,
    );
  }

  it("pays from the repair plate and ignores presses after teardown", () => {
    const scene = fakeScene();
    const run = vi.fn(() => 6);
    const panel = new NightLootSummaryPanel(
      asScene(scene),
      { ...summaryWon(), structureNote: "Lost 1 palisade · repair 6g" },
      vi.fn(),
      { repair: { cost: 6, run } },
    );
    const repair = panel.repairBtn?.container as unknown as FakeGameObject;
    expect(repair.visible).toBe(true);

    // A real press on the plate pays the bill and removes its tap target.
    const pointer = { id: 1, x: repair.x, y: repair.y };
    repair.emit("pointerdown", pointer, 0, 0, { stopPropagation: () => {} });
    scene.input.emit("pointerup", pointer);
    expect(run).toHaveBeenCalledOnce();
    const targets: Record<string, { x: number; y: number }> = {};
    panel.e2eTapTargets(targets);
    expect(targets["defense-repair-all"]).toBeUndefined();

    panel.destroy();
    expect(repair.destroyed).toBe(true);
    // A destroyed panel holds no tap targets and ignores a late press.
    const after: Record<string, { x: number; y: number }> = {};
    panel.e2eTapTargets(after);
    expect(after).toEqual({});
    repair.emit("pointerdown", pointer, 0, 0, { stopPropagation: () => {} });
    scene.input.emit("pointerup", pointer);
    expect(run).toHaveBeenCalledOnce();
  });

  it("lowers the gold plate for a payment with no structure line to rewrite", () => {
    const scene = fakeScene();
    const panel = new NightLootSummaryPanel(
      asScene(scene),
      summaryWon(),
      vi.fn(),
      {
        repair: { cost: 6, run: vi.fn(() => 6) },
      },
    );
    panel.repairAll();
    // summaryWon has no structureNote, so only the gold plate moves.
    expect(textsOf(scene)).toContain("84");
    expect(textsOf(scene)).not.toContain("repaired for 6g");
  });

  it("falls back to the stock empty note when the summary carries none", () => {
    const scene = fakeScene();
    new NightLootSummaryPanel(
      asScene(scene),
      { ...summaryLostEmpty(), emptyLootText: null },
      vi.fn(),
    );
    expect(textsOf(scene)).toContain("No loot this night.");
  });

  it("draws the halo for a drop with two perfect affix rolls", () => {
    const wornItem = owned(1, "cap");
    const drop = owned(2, "cap", {
      rarity: "magic",
      affixes: [
        { id: "vital", value: 4 },
        { id: "hot", value: 3 },
      ],
    });
    const save = panelSave(3, 90, [wornItem, drop], { helm: 1 });
    const scene = fakeScene();
    new NightLootSummaryPanel(asScene(scene), summaryWon(), vi.fn(), {
      drops: { catalog, uids: [2], getSave: () => save, equip: () => save },
    });
    const halo = scene
      .made("graphics")
      .find((g) => g.callsTo("strokeRoundedRect").length === 2);
    expect(halo).toBeDefined();
    expect(halo?.callsTo("lineStyle").map((c) => c[0])).toEqual([4, 2]);
  });

  it("flips the compare tooltip above a row with no room below", () => {
    // Nine rows keep Back to Town on screen below the last row while the last
    // row's pinned tooltip has no room below it.
    const { scene, panel } = dropsScene(9);
    const [last] = panel.dropTargets().slice(-1);
    if (!last) throw new Error("missing drop row");
    panel.openCompare(last.uid);
    // The tooltip card is 508 wide too, but taller than a drop row.
    const box = scene
      .made("rectangle")
      .filter((z) => z.args[2] === 508 && Number(z.args[3]) > 100)
      .at(-1) as unknown as FakeGameObject;
    expect(box).toBeDefined();
    const top = Number(box.args[1]);
    const bottom = top + Number(box.args[3]);
    expect(top).toBeLessThan(last.info.y);
    const L = layoutNightLootSummary(summaryWon(), { rows: 9 });
    expect(L.button.y + L.button.h).toBeLessThanOrEqual(GAME.height);
    expect(L.button.y).toBeGreaterThan(bottom);
    // The card grew up, away from Back to Town: the button stays up.
    expect(returnVisible(panel)).toBe(true);
  });

  it("hides Repair all with Back to Town when the tooltip covers them", () => {
    const { scene, panel } = dropsScene(6, true);
    const repair = panel.repairBtn?.container as unknown as FakeGameObject;
    expect(repair.visible).toBe(true);
    const [last] = panel.dropTargets().slice(-1);
    if (!last) throw new Error("missing drop row");
    panel.openCompare(last.uid);
    expect(returnVisible(panel)).toBe(false);
    expect(repair.visible).toBe(false);
    zoneAt(scene, tapTarget(panel, "defense-drop-tip-dismiss")).emit(
      "pointerup",
    );
    expect(returnVisible(panel)).toBe(true);
    expect(repair.visible).toBe(true);
  });

  it("keeps Repair all up when the tooltip opens above it", () => {
    const { panel } = dropsScene(10, true);
    const repair = panel.repairBtn?.container as unknown as FakeGameObject;
    const [last] = panel.dropTargets().slice(-1);
    if (!last) throw new Error("missing drop row");
    panel.openCompare(last.uid);
    expect(returnVisible(panel)).toBe(true);
    expect(repair.visible).toBe(true);
  });

  it("hovers a large compare tooltip on the side the pinned panel will take", () => {
    const { scene, panel } = dropsScene(12);
    const tipY = (): number => {
      const label = scene
        .made("text")
        .filter((t) => t.args[2] === "NEW DROP")
        .at(-1) as unknown as FakeGameObject;
      expect(label).toBeDefined();
      return Number(label.args[1]);
    };
    const rows = panel.dropTargets();
    // With one compare row the hover preview is 148 px tall and the pinned
    // panel 218 px. At least one row has room for the preview below but not
    // for the pinned panel: its preview must still open above the row.
    const risky = rows.filter((row) => {
      const below = row.info.y + 32 + 8;
      return below + 148 <= GAME.height - 8 && below + 218 > GAME.height - 8;
    });
    expect(risky.length).toBeGreaterThan(0);
    for (const row of rows) {
      zoneAt(scene, row.info).emit("pointerover");
      const hoverY = tipY();
      zoneAt(scene, row.info).emit("pointerout");
      panel.openCompare(row.uid);
      const pinnedY = tipY();
      expect(hoverY < row.info.y, "hover preview side").toBe(
        pinnedY < row.info.y,
      );
      zoneAt(scene, tapTarget(panel, "defense-drop-tip-dismiss")).emit(
        "pointerup",
      );
    }
  });

  it("leaves the verdict off a drop with no stat changes", () => {
    const wornItem = owned(1, "cap");
    const drop = owned(2, "cap");
    const save = panelSave(3, 90, [wornItem, drop], { helm: 1 });
    const scene = fakeScene();
    const panel = new NightLootSummaryPanel(
      asScene(scene),
      summaryWon(),
      vi.fn(),
      {
        drops: { catalog, uids: [2], getSave: () => save, equip: () => save },
      },
    );
    panel.openCompare(2);
    expect(textsOf(scene)).not.toContain("No stat changes.");
    expect(textsOf(scene)).not.toContain("Equal");
  });

  it("closes the pinned tooltip from its own Close and Keep current buttons", () => {
    const wornItem = owned(1, "cap");
    const drop = owned(2, "cap", { affixes: [{ id: "vital", value: 4 }] });
    const build = (equipped: boolean) => {
      const save = panelSave(3, 90, [wornItem, drop], {
        helm: equipped ? 2 : 1,
      });
      const scene = fakeScene();
      const panel = new NightLootSummaryPanel(
        asScene(scene),
        summaryWon(),
        vi.fn(),
        {
          drops: {
            catalog,
            uids: [2],
            getSave: () => save,
            equip: () => save,
          },
        },
      );
      return { scene, panel };
    };

    const wornNow = build(true);
    wornNow.panel.openCompare(2);
    expect(textsOf(wornNow.scene)).toContain("Close");
    zoneAt(
      wornNow.scene,
      tapTarget(wornNow.panel, "defense-drop-tip-dismiss"),
    ).emit("pointerup");
    expect(returnVisible(wornNow.panel)).toBe(true);

    const asDrop = build(false);
    asDrop.panel.openCompare(2);
    expect(textsOf(asDrop.scene)).toContain("Keep current");
    zoneAt(
      asDrop.scene,
      tapTarget(asDrop.panel, "defense-drop-tip-dismiss"),
    ).emit("pointerup");
    expect(returnVisible(asDrop.panel)).toBe(true);
  });

  it("ignores a hover while the pinned tooltip is already up", () => {
    const { scene, panel } = dropsScene(1);
    const [row] = panel.dropTargets();
    if (!row) throw new Error("missing drop row");
    panel.openCompare(row.uid);
    const before = textsOf(scene).filter((t) => t === "NEW DROP").length;
    expect(before).toBe(1);
    zoneAt(scene, row.info).emit("pointerover");
    expect(textsOf(scene).filter((t) => t === "NEW DROP")).toHaveLength(1);
  });

  it("equips a drop without a redraw when the gear did not change", () => {
    const wornItem = owned(1, "cap");
    const drop = owned(2, "cap", { affixes: [{ id: "vital", value: 4 }] });
    const save = panelSave(3, 90, [wornItem, drop], { helm: 1 });
    const equip = vi.fn(() => save);
    const scene = fakeScene();
    const panel = new NightLootSummaryPanel(
      asScene(scene),
      summaryWon(),
      vi.fn(),
      {
        drops: { catalog, uids: [2], getSave: () => save, equip },
      },
    );
    const [row] = panel.dropTargets();
    if (!row) throw new Error("missing drop row");
    zoneAt(scene, row.equip).emit("pointerup");
    expect(equip).toHaveBeenCalledWith(2, undefined);
    // The row stays drawn from the unchanged gear.
    expect(textsOf(scene)).toContain("BETTER");
  });

  it("ignores compare and equip after teardown, and a vanished drop", () => {
    const { scene, panel, equip } = dropsScene(1);
    const [row] = panel.dropTargets();
    if (!row) throw new Error("missing drop row");
    panel.destroy();
    panel.openCompare(row.uid);
    zoneAt(scene, row.equip).emit("pointerup");
    expect(equip).not.toHaveBeenCalled();

    // No drop context: there is nothing to compare.
    const plainScene = fakeScene();
    const plain = new NightLootSummaryPanel(
      asScene(plainScene),
      summaryWon(),
      vi.fn(),
    );
    plain.openCompare(1);
    expect(textsOf(plainScene)).not.toContain("NEW DROP");

    // The row exists, but the drop left the save before the tooltip opened.
    let save = panelSave(
      3,
      90,
      [
        owned(1, "cap"),
        owned(2, "cap", { affixes: [{ id: "vital", value: 4 }] }),
      ],
      { helm: 1 },
    );
    const goneScene = fakeScene();
    const gone = new NightLootSummaryPanel(
      asScene(goneScene),
      summaryWon(),
      vi.fn(),
      { drops: { catalog, uids: [2], getSave: () => save, equip: () => save } },
    );
    save = {
      ...save,
      gear: { ...save.gear, items: save.gear.items.filter((i) => i.uid !== 2) },
    };
    gone.openCompare(2);
    expect(textsOf(goneScene)).not.toContain("Keep current");
  });

  it("re-fits the headline once the title font arrives", async () => {
    const fonts = stubFontLoading();
    const scene = fakeScene();
    new NightLootSummaryPanel(asScene(scene), summaryWon(), vi.fn());
    const title = scene.made("text")[0] as unknown as FakeGameObject;
    for (const t of scene.made("text")) {
      (t as unknown as { style: { update: () => void } }).style = {
        update: () => undefined,
      };
    }
    expect(await fonts.settle()).toBeGreaterThan(0);
    await vi.waitFor(() =>
      expect(title.callsTo("setText").length).toBeGreaterThan(0),
    );
  });

  it("shows a new-codex toast and tears it down with the card", () => {
    const scene = fakeScene();
    const panel = new NightLootSummaryPanel(
      asScene(scene),
      summaryWon(),
      vi.fn(),
      { codexNotice: "New codex entry: Spark Band" },
    );
    expect(textsOf(scene)).toContain("New codex entry: Spark Band");
    const toastText = scene
      .made("text")
      .find((t) => t.last("setText")?.[0] === "New codex entry: Spark Band")!;
    expect(toastText.visible).toBe(true);
    panel.destroy();
    expect(toastText.destroyed).toBe(true);
  });
});
