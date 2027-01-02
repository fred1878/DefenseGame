import { afterEach, describe, expect, it, vi } from "vitest";
import type { NightLootSummary } from "../../gear/nightLootSummary";
import { buildNightReport, type NightReport } from "../../gear/nightReportView";
import {
  asScene,
  fakeScene,
  type FakeGameObject,
  UI_AUDIO_KEYS,
} from "../../test/fakeScene";
import { clearPlayedUiSfx, playedUiSfx } from "../../test/uiSound";
import { NightReportPanel } from "./NightReportPanel";

function summary(patch: Partial<NightLootSummary> = {}): NightLootSummary {
  return {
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
    ...patch,
  };
}

const counters = {
  slain: 68,
  spawned: 68,
  playerHp: 142,
  playerHpMax: 220,
};

const telemetry = {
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
  spells: {
    fire_bolt: {
      id: "fire_bolt",
      name: "Fire Bolt",
      school: "fire" as const,
      casts: 34,
      hits: 33,
      crits: 6,
      damage: 3180,
    },
    meteor: {
      id: "meteor",
      name: "Meteor",
      school: "fire" as const,
      casts: 4,
      hits: 4,
      crits: 1,
      damage: 1410,
    },
  },
  enemies: {
    grunt: { id: "grunt", name: "Grunt", spawned: 28, slain: 28 },
    bruiser: { id: "bruiser", name: "Bruiser", spawned: 12, slain: 11 },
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
  },
  waves: [
    { label: "Wave 1", spawned: 4 },
    { label: "Wave 2", spawned: 9 },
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
};

function richReport() {
  return buildNightReport(summary(), { ...counters, telemetry });
}

/** A report from the current build, minus one runtime-optional board. */
function reportWithout(key: "spells" | "buffs" | "field"): NightReport {
  const report = { ...richReport() } as Record<string, unknown>;
  delete report[key];
  return report as unknown as NightReport;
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

/** The tap plate the kit made for a testid, fired like a real pointer-up. */
function tap(scene: ReturnType<typeof fakeScene>, testid: string): void {
  const zones = scene.made("rectangle") as FakeGameObject[];
  const zone = zones
    .filter((go) =>
      go
        .callsTo("setData")
        .some((call) => call[0] === "testid" && call[1] === testid),
    )
    .at(-1);
  if (!zone) throw new Error(`no tap zone for ${testid}`);
  zone.emit("pointerup");
}

describe("NightReportPanel", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders the Overview board with both tab targets and Back", () => {
    const scene = fakeScene();
    const panel = new NightReportPanel(asScene(scene), richReport(), vi.fn());

    expect(panel.board()).toBe("overview");
    const labels = textsOf(scene);
    expect(labels).toContain("Night 18");
    expect(labels).toContain("OVERVIEW");
    expect(labels).toContain("DAMAGE");
    expect(labels).toContain("BUFFS");
    expect(labels).toContain("Back to summary");

    const targets: Record<string, { x: number; y: number }> = {};
    panel.e2eTapTargets(targets);
    expect(Object.keys(targets).sort()).toEqual([
      "defense-report-close",
      "defense-report-tab-buffs",
      "defense-report-tab-damage",
      "defense-report-tab-field",
      "defense-report-tab-overview",
      "defense-report-tab-spells",
    ]);
    expect(labels).not.toContain("THE NIGHT'S SHAPE");
    expect(labels).not.toContain("SPOILS OF THE NIGHT");
    expect(labels).toContain("SIGNIFICANT MOMENTS");
    expect(labels).toContain("1,180");
  });

  it("draws the Spells board's casts, table and allies", () => {
    const scene = fakeScene();
    const panel = new NightReportPanel(asScene(scene), richReport(), vi.fn());

    tap(scene, "defense-report-tab-spells");
    expect(panel.board()).toBe("spells");
    const labels = textsOf(scene);
    expect(labels).toContain("EVERY SPELL");
    expect(labels).toContain("Fire Bolt");
    expect(labels).toContain("Meteor");
    expect(labels).toContain("4,590 dmg");
    expect(labels).toContain("ALLIES RAISED");
    expect(labels).toContain("CAST DISCIPLINE");
    expect(labels).toContain("UTILITY & UPKEEP");
    expect(labels).not.toContain("No casts this night.");

    const spellTargets: Record<string, { x: number; y: number }> = {};
    panel.e2eTapTargets(spellTargets);
    expect(Object.keys(spellTargets)).toContain("defense-report-tab-spells");

    tap(scene, "defense-report-tab-field");
    expect(panel.board()).toBe("field");
    const fieldLabels = textsOf(scene);
    expect(fieldLabels).toContain("DAMAGE FROM BUILDINGS");
    expect(fieldLabels).toContain("Arrow turret");
    expect(fieldLabels).toContain("BREACH LOG");
    expect(fieldLabels).toContain("Wall bottomed at 61 HP");

    const fieldTargets: Record<string, { x: number; y: number }> = {};
    panel.e2eTapTargets(fieldTargets);
    expect(Object.keys(fieldTargets)).toContain("defense-report-tab-field");

    tap(scene, "defense-report-tab-overview");
    expect(panel.board()).toBe("overview");
  });

  it("draws what the defences did", () => {
    const scene = fakeScene();
    const panel = new NightReportPanel(asScene(scene), richReport(), vi.fn());

    tap(scene, "defense-report-tab-damage");
    expect(panel.board()).toBe("damage");

    const labels = textsOf(scene);
    expect(labels).not.toContain("WHERE IT LANDED");
    expect(labels).toContain("MITIGATION");
    expect(labels).toContain("ARMOUR");
    expect(labels).toContain("33%");
    expect(labels).toContain("LIFESTEAL");
    expect(labels).toContain("186");

    // Back to the Overview keeps the same card on screen.
    tap(scene, "defense-report-tab-overview");
    expect(panel.board()).toBe("overview");
  });

  it("folds a long spell list into the table's foot", () => {
    const scene = fakeScene();
    const spells = Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [
        `spell_${i}`,
        {
          id: `spell_${i}`,
          name: `Spell ${i}`,
          school: "fire" as const,
          casts: 2,
          hits: 1,
          crits: 1,
          damage: 100 - i,
        },
      ]),
    );
    const report = buildNightReport(summary(), {
      ...counters,
      telemetry: { ...telemetry, spells },
    });
    const panel = new NightReportPanel(asScene(scene), report, vi.fn());
    tap(scene, "defense-report-tab-spells");
    expect(panel.board()).toBe("spells");
    expect(textsOf(scene)).toContain("2 more spells this night.");
  });

  it("draws the quiet night's empty shape, spell and field boards", () => {
    const scene = fakeScene();
    const report = buildNightReport(summary(), {
      ...counters,
      slain: 0,
      spawned: 0,
      telemetry: {
        dealt: {},
        taken: {},
        kills: {},
        spellSchools: {},
        landed: {},
        mitigation: {
          incoming: 0,
          landed: 0,
          dodged: 0,
          healed: 0,
          lifesteal: 0,
        },
      },
    });
    const panel = new NightReportPanel(asScene(scene), report, vi.fn());
    const overview = textsOf(scene);
    expect(overview).toContain("SIGNIFICANT MOMENTS");
    expect(overview).not.toContain("THE NIGHT'S SHAPE");

    tap(scene, "defense-report-tab-spells");
    expect(panel.board()).toBe("spells");
    expect(textsOf(scene)).toContain("No casts this night.");
    // No allies raised this night, so the board skips that section entirely.
    expect(textsOf(scene)).not.toContain("ALLIES RAISED");

    tap(scene, "defense-report-tab-field");
    expect(panel.board()).toBe("field");
    const fieldLabels = textsOf(scene);
    expect(fieldLabels).toContain("None.");
    expect(fieldLabels).toContain("No breaches or walls lost this night.");

    tap(scene, "defense-report-tab-buffs");
    expect(panel.board()).toBe("buffs");
    expect(textsOf(scene)).toContain("No buffs recorded this night.");
  });

  it("draws the None row of a quiet board without a spoils plate", () => {
    const scene = fakeScene();
    const report = buildNightReport(
      summary({
        items: [],
        emptyLootText: "No loot this night.",
        soldCount: 0,
        soldGold: 0,
        soldNote: null,
      }),
      {
        ...counters,
        slain: 1,
        telemetry: {
          ...telemetry,
          kills: {},
        },
      },
    );
    const panel = new NightReportPanel(asScene(scene), report, vi.fn());

    tap(scene, "defense-report-tab-damage");
    expect(panel.board()).toBe("damage");
    const labels = textsOf(scene);
    expect(labels).not.toContain("SPOILS OF THE NIGHT");
    expect(labels).not.toContain("No loot this night.");
    expect(labels).toContain("None.");
  });

  it("draws the Buffs board's uptime rows and folds a long list", () => {
    const buffs = {
      gamma: {
        id: "gamma",
        label: "Gamma",
        liveMs: 5000,
        stackMs: 20_000,
        peakStacks: 2,
      },
      alpha: {
        id: "alpha",
        label: "Alpha",
        liveMs: 4000,
        stackMs: 0,
        peakStacks: 3,
      },
    };
    const scene = fakeScene();
    const panel = new NightReportPanel(
      asScene(scene),
      buildNightReport(summary(), {
        ...counters,
        telemetry: { ...telemetry, elapsedMs: 10_000, buffs },
      }),
      vi.fn(),
    );
    tap(scene, "defense-report-tab-buffs");
    expect(panel.board()).toBe("buffs");
    const buffTargets: Record<string, { x: number; y: number }> = {};
    panel.e2eTapTargets(buffTargets);
    expect(Object.keys(buffTargets)).toContain("defense-report-tab-buffs");
    const labels = textsOf(scene);
    expect(labels).toContain("UPTIME BY BUFF");
    expect(labels).toContain("TOP UPTIME");
    expect(labels).toContain("BUFF TIME");
    expect(labels).toContain("BUFF");
    expect(labels).toContain("UPTIME");
    expect(labels).toContain("AVG STACKS");
    expect(labels).toContain("Gamma");
    expect(labels).toContain("Alpha");
    expect(labels).toContain("50%");
    expect(labels).toContain("4.0");
    expect(labels).not.toContain("No buffs recorded this night.");
    // A second visit reuses the same painted board. The hidden Buffs board's
    // own tab is marked active, so tap the Overview board's copy of the tab.
    tap(scene, "defense-report-tab-overview");
    const built = scene.created.length;
    const backToBuffs = (scene.made("rectangle") as FakeGameObject[]).find(
      (go) =>
        go
          .callsTo("setData")
          .some(
            (call) =>
              call[0] === "testid" && call[1] === "defense-report-tab-buffs",
          ),
    );
    backToBuffs!.emit("pointerup");
    expect(panel.board()).toBe("buffs");
    expect(scene.created.length).toBe(built);

    const crowded = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [
        `b${i}`,
        {
          id: `b${i}`,
          label: `Buff ${i}`,
          liveMs: 1000 + i,
          stackMs: 0,
          peakStacks: 0,
        },
      ]),
    );
    const longScene = fakeScene();
    const longPanel = new NightReportPanel(
      asScene(longScene),
      buildNightReport(summary(), {
        ...counters,
        telemetry: { ...telemetry, elapsedMs: 100_000, buffs: crowded },
      }),
      vi.fn(),
    );
    tap(longScene, "defense-report-tab-buffs");
    expect(longPanel.board()).toBe("buffs");
    expect(textsOf(longScene)).toContain("2 more buffs tracked this night.");
  });

  it("hides and shows the same built report", () => {
    const scene = fakeScene();
    const panel = new NightReportPanel(asScene(scene), richReport(), vi.fn());
    const built = scene.created.length;
    const root = panel.root;

    panel.hide();
    expect(panel.isOpen).toBe(false);
    expect(root.visible).toBe(false);
    // Hiding an already hidden report changes nothing.
    panel.hide();
    expect(root.visible).toBe(false);

    panel.show();
    expect(panel.isOpen).toBe(true);
    expect(root.visible).toBe(true);
    // A reopen shows the cover board again and rebuilds nothing.
    expect(panel.board()).toBe("overview");
    expect(scene.created.length).toBe(built);
    panel.show();
    expect(panel.isOpen).toBe(true);
  });

  it("plays open and close sounds, and open again on show", () => {
    const scene = fakeScene({ audio: UI_AUDIO_KEYS });
    const onClose = vi.fn();
    const panel = new NightReportPanel(asScene(scene), richReport(), onClose);
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_open"]);
    clearPlayedUiSfx(scene);
    scene.time.now += 200;

    tap(scene, "defense-report-close");
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_close"]);
    expect(onClose).toHaveBeenCalledTimes(1);
    clearPlayedUiSfx(scene);
    scene.time.now += 200;

    panel.show();
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_open"]);
    clearPlayedUiSfx(scene);
    panel.destroy();
    expect(playedUiSfx(scene)).toEqual([]);
  });

  it("tears down once on scene shutdown and destroys once", () => {
    const scene = fakeScene();
    const panel = new NightReportPanel(asScene(scene), richReport(), vi.fn());
    const root = panel.root as unknown as FakeGameObject;

    scene.events.emit("shutdown");
    expect(panel.isOpen).toBe(false);
    expect(root.destroyed).toBe(true);

    // A late destroy, hide or show after teardown is a no-op.
    panel.destroy();
    panel.hide();
    panel.show();
    expect(root.destroyed).toBe(true);
    expect(root.visible).toBe(true);
  });

  it("stays on the cover board when a board has no data", () => {
    // Tabs come from the Damage board, so a report can offer that tab while a
    // later board is empty; tapping it must leave the cover board in place.
    const noSpells = fakeScene();
    const spellsPanel = new NightReportPanel(
      asScene(noSpells),
      reportWithout("spells"),
      vi.fn(),
    );
    tap(noSpells, "defense-report-tab-spells");
    expect(spellsPanel.board()).toBe("overview");
    tap(noSpells, "defense-report-tab-damage");
    expect(spellsPanel.board()).toBe("damage");

    const noField = fakeScene();
    const fieldPanel = new NightReportPanel(
      asScene(noField),
      reportWithout("field"),
      vi.fn(),
    );
    const noBuffs = fakeScene();
    const buffsPanel = new NightReportPanel(
      asScene(noBuffs),
      reportWithout("buffs"),
      vi.fn(),
    );
    tap(noBuffs, "defense-report-tab-buffs");
    expect(buffsPanel.board()).toBe("overview");

    tap(noField, "defense-report-tab-field");
    expect(fieldPanel.board()).toBe("overview");
  });

  it("closes on Back and Escape, and ignores both once hidden", () => {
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
    const onClose = vi.fn();
    const scene = fakeScene();
    const panel = new NightReportPanel(asScene(scene), richReport(), onClose);
    const keydown = listeners.get("keydown");
    expect(keydown).toBeTypeOf("function");

    tap(scene, "defense-report-close");
    expect(onClose).toHaveBeenCalledTimes(1);

    // A hidden report holds no keys and ignores its Back plate.
    const escapeKey = {
      key: "Escape",
      code: "Escape",
      preventDefault: vi.fn(),
    };
    keydown?.(escapeKey as unknown as Event);
    tap(scene, "defense-report-close");
    expect(escapeKey.preventDefault).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);

    // Reopened, Escape closes it again; other keys do nothing.
    panel.show();
    keydown?.({
      key: "s",
      code: "KeyS",
      preventDefault: vi.fn(),
    } as unknown as Event);
    expect(onClose).toHaveBeenCalledTimes(1);
    keydown?.(escapeKey as unknown as Event);
    expect(escapeKey.preventDefault).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(2);

    panel.destroy();
    expect(listeners.has("keydown")).toBe(false);
    const targets: Record<string, { x: number; y: number }> = {};
    panel.e2eTapTargets(targets);
    expect(targets).toEqual({});
  });

  it("e2eHideForCapture hides the report root for defense-world captures", () => {
    const panel = new NightReportPanel(
      asScene(fakeScene()),
      richReport(),
      vi.fn(),
    );
    panel.e2eHideForCapture();
    expect(
      (panel.root as unknown as FakeGameObject).last("setVisible"),
    ).toEqual([false]);
  });
});
