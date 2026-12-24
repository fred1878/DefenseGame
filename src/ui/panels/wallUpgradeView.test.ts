import { describe, expect, it } from "vitest";
import type { BuildingDef } from "../../core/data/DataStore";
import { createNewSave } from "../../core/save/GameState";
import { useTuning } from "../../test/tuningFixture";
import { wallUpgradeView } from "./wallUpgradeView";

useTuning("gameplay", { wall: { baseHp: 100, hpPerLevel: 50 } });

const WALL: BuildingDef = {
  maxLevel: 3,
  costByLevel: [50, 80, 120],
  effect: "wallHpMax",
};

const WALL_10: BuildingDef = {
  maxLevel: 10,
  costByLevel: [50, 80, 120, 170, 230, 300, 380, 470, 570, 680],
  effect: "wallHpMax",
};

function saveWith(gold: number, wall = 0) {
  const save = createNewSave();
  save.gold = gold;
  save.buildings.wall = wall;
  return save;
}

describe("wallUpgradeView", () => {
  it("quotes the next wall level, its HP and its new defense", () => {
    expect(wallUpgradeView(saveWith(200), WALL)).toEqual({
      title: "Wall",
      level: 0,
      maxLevel: 3,
      cost: 50,
      maxed: false,
      affordable: true,
      rows: [
        { label: "Wall HP", now: "100 HP", next: "150 HP" },
        { label: "New: Wall Sentry", now: "—", next: "5dmg/0.9s" },
      ],
      roast: "50g and the wall grows to 150 HP.",
    });
  });

  it("says when the purse is short", () => {
    const view = wallUpgradeView(saveWith(10), WALL)!;
    expect(view.affordable).toBe(false);
    expect(view.cost).toBe(50);
    expect(view.roast).toBe("Short 40g. The mason wants coin up front.");
  });

  it("treats debug infinite gold as affordable", () => {
    const view = wallUpgradeView(saveWith(10), WALL, { infiniteGold: true })!;
    expect(view.affordable).toBe(true);
    expect(view.roast).toBe("50g and the wall grows to 150 HP.");
  });

  it("shows old → new numbers and a new behavior at a shared level", () => {
    const view = wallUpgradeView(saveWith(200, 4), WALL_10)!;
    expect(view.rows).toEqual([
      { label: "Wall HP", now: "300 HP", next: "350 HP" },
      {
        label: "Burning Spray",
        now: "5dmg/4s slow40%/1.5s",
        next: "8dmg/3s slow45%/1.8s burn2/1s",
      },
      {
        label: "New: Ward Stones",
        now: "—",
        next: "25% · kb48/stun1.5s",
      },
    ]);
  });

  it("summarizes the base Wall Scorpion without root or AoE", () => {
    const view = wallUpgradeView(saveWith(200, 2), WALL_10)!;
    expect(view.rows).toContainEqual({
      label: "New: Wall Scorpion",
      now: "—",
      next: "14dmg/2.8s pierce2 kb48",
    });
  });

  it("shows the sentry upgrade at L4 and L8", () => {
    expect(wallUpgradeView(saveWith(200, 3), WALL_10)!.rows).toEqual([
      { label: "Wall HP", now: "250 HP", next: "300 HP" },
      {
        label: "Hamstring Bolts",
        now: "5dmg/0.9s",
        next: "8dmg/0.8s slow25%/1s",
      },
    ]);
    expect(wallUpgradeView(saveWith(200, 7), WALL_10)!.rows).toEqual([
      { label: "Wall HP", now: "450 HP", next: "500 HP" },
      {
        label: "Scatter Bolts",
        now: "8dmg/0.8s slow25%/1s",
        next: "9dmg/0.7s slow25%/1s AoE36",
      },
      { label: "New: Scorched Ground", now: "—", next: "4 rows · slow 20%" },
    ]);
  });

  it("offers heartwood to raise the cap when the wall is at its effective max", () => {
    const save = saveWith(200, 3);
    save.materials = { heartwood: 1 };
    const view = wallUpgradeView(save, WALL)!;
    expect(view.maxLevel).toBe(3);
    expect(view.maxed).toBe(false);
    expect(view.cost).toBe(0);
    expect(view.affordable).toBe(true);
    expect(view.roast).toContain("heartwood");
    expect(view.rows[0]).toEqual({
      label: "Wall HP",
      now: "250 HP",
      next: "300 HP",
    });
  });

  it("lists the wall's HP and active defenses in force at the top level", () => {
    const view = wallUpgradeView(saveWith(0, 10), WALL_10)!;
    expect(view).toEqual({
      title: "Wall",
      level: 10,
      maxLevel: 10,
      cost: null,
      maxed: true,
      affordable: false,
      rows: [
        { label: "Wall HP", now: "600 HP", next: "" },
        {
          label: "Scatter Bolts",
          now: "9dmg/0.7s slow25%/1s AoE36",
          next: "",
        },
        {
          label: "Boiling Pitch",
          now: "12dmg/2.4s slow50%/2s burn3/1.5s +15%",
          next: "",
        },
        {
          label: "Shatter Bolt",
          now: "26dmg/2.2s pierce4 kb48 root2s AoE48",
          next: "",
        },
        { label: "Ward Stones", now: "25% · kb48/stun1.5s", next: "" },
        {
          label: "Witchfire Braziers",
          now: "12dmg/6s · burn4/s 2s",
          next: "",
        },
        { label: "Rallying Cry", now: "2 foes · cd −40% 20s", next: "" },
        { label: "Scorched Ground", now: "4 rows · slow 20%", next: "" },
        {
          label: "Beacon Flare",
          now: "<25% HP · stun2s kb40",
          next: "",
        },
      ],
      roast: "The wall is as thick as it gets. It will hold.",
      choices: [
        {
          label: "Wall Sentry",
          note: "Active: Scatter Bolts · Auto (newest)",
          options: [
            {
              defenseId: "wall_sentry",
              level: null,
              label: "Auto (newest)",
              summary: "newest unlocked",
              selected: true,
            },
            {
              defenseId: "wall_sentry",
              level: 1,
              label: "Twin Sentries",
              summary: "5dmg/0.9s",
              selected: false,
            },
            {
              defenseId: "wall_sentry",
              level: 4,
              label: "Hamstring Bolts",
              summary: "8dmg/0.8s slow25%/1s",
              selected: false,
            },
            {
              defenseId: "wall_sentry",
              level: 8,
              label: "Scatter Bolts",
              summary: "9dmg/0.7s slow25%/1s AoE36",
              selected: false,
            },
          ],
        },
        {
          label: "Pitch Spouts",
          note: "Active: Boiling Pitch · Auto (newest)",
          options: [
            {
              defenseId: "pitch_spouts",
              level: null,
              label: "Auto (newest)",
              summary: "newest unlocked",
              selected: true,
            },
            {
              defenseId: "pitch_spouts",
              level: 2,
              label: "Pitch Spouts",
              summary: "5dmg/4s slow40%/1.5s",
              selected: false,
            },
            {
              defenseId: "pitch_spouts",
              level: 5,
              label: "Burning Spray",
              summary: "8dmg/3s slow45%/1.8s burn2/1s",
              selected: false,
            },
            {
              defenseId: "pitch_spouts",
              level: 9,
              label: "Boiling Pitch",
              summary: "12dmg/2.4s slow50%/2s burn3/1.5s +15%",
              selected: false,
            },
          ],
        },
        {
          label: "Wall Scorpion",
          note: "Active: Shatter Bolt · Auto (newest)",
          options: [
            {
              defenseId: "wall_scorpion",
              level: null,
              label: "Auto (newest)",
              summary: "newest unlocked",
              selected: true,
            },
            {
              defenseId: "wall_scorpion",
              level: 3,
              label: "Gate Scorpions",
              summary: "14dmg/2.8s pierce2 kb48",
              selected: false,
            },
            {
              defenseId: "wall_scorpion",
              level: 6,
              label: "Stake Bolt",
              summary: "20dmg/2.5s pierce3 kb48 root2s",
              selected: false,
            },
            {
              defenseId: "wall_scorpion",
              level: 10,
              label: "Shatter Bolt",
              summary: "26dmg/2.2s pierce4 kb48 root2s AoE48",
              selected: false,
            },
          ],
        },
      ],
    });
  });

  it("offers tier pickers only once a defense has two unlocked tiers", () => {
    // Level 3: each tiered defense has exactly one unlocked tier.
    expect(wallUpgradeView(saveWith(200, 3), WALL_10)!.choices).toBeUndefined();
    // Level 6: sentry 1/4, pitch 2/5, scorpion 3/6; a pin marks its chip.
    const save = saveWith(200, 6);
    save.wallDefenseChoices = { wall_sentry: 1 };
    const view = wallUpgradeView(save, WALL_10)!;
    expect(view.choices?.map((g) => g.label)).toEqual([
      "Wall Sentry",
      "Pitch Spouts",
      "Wall Scorpion",
    ]);
    expect(view.choices?.[0]?.options.map((o) => o.selected)).toEqual([
      false,
      true,
      false,
    ]);
    expect(view.choices?.[0]?.note).toBe(
      "Active: Twin Sentries · newest: Hamstring Bolts",
    );
    expect(view.choices?.[0]?.options[1]?.summary).toBe("5dmg/0.9s");
    expect(view.choices?.[2]?.options.map((o) => o.selected)).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("shows the tier the player picked when it is below the newest one", () => {
    const save = saveWith(0, 10);
    save.wallDefenseChoices = { wall_sentry: 4, pitch_spouts: 5 };
    const view = wallUpgradeView(save, WALL_10)!;
    expect(view.rows).toContainEqual({
      label: "Hamstring Bolts (chosen)",
      now: "8dmg/0.8s slow25%/1s",
      next: "",
    });
    expect(view.rows).toContainEqual({
      label: "Burning Spray (chosen)",
      now: "8dmg/3s slow45%/1.8s burn2/1s",
      next: "",
    });
    // A choice at the newest tier adds no marker.
    expect(view.rows.some((row) => row.label === "Shatter Bolt")).toBe(true);
    expect(view.choices?.[0]?.note).toBe(
      "Active: Hamstring Bolts · newest: Scatter Bolts",
    );
    expect(view.choices?.[1]?.note).toBe(
      "Active: Burning Spray · newest: Boiling Pitch",
    );
  });

  it("reports a level just bought", () => {
    const view = wallUpgradeView(saveWith(150, 1), WALL, undefined, {
      bought: 1,
    })!;
    expect(view.bought).toEqual({
      level: 1,
      gold: 50,
      rows: [
        { label: "Wall HP", now: "100 HP", next: "150 HP" },
        { label: "New: Wall Sentry", now: "—", next: "5dmg/0.9s" },
      ],
      roast: "Level 1. Another course of stone laid — 150 HP.",
    });
    // The next level is still quoted under the report.
    expect(view.cost).toBe(80);
    expect(view.rows[0]).toEqual({
      label: "Wall HP",
      now: "150 HP",
      next: "200 HP",
    });
  });

  it("treats a save with no wall level as level 0", () => {
    const save = saveWith(200);
    delete save.buildings.wall;
    expect(wallUpgradeView(save, WALL)!.level).toBe(0);
  });

  it("reports a bought level with no price in the table as 0 gold", () => {
    const view = wallUpgradeView(saveWith(0, 3), WALL, undefined, {
      bought: 4,
    })!;
    expect(view.bought?.gold).toBe(0);
  });

  it("has no sheet without wall levels or prices", () => {
    expect(wallUpgradeView(saveWith(200), undefined)).toBeNull();
    expect(wallUpgradeView(saveWith(200), { ...WALL, maxLevel: 0 })).toBeNull();
    const unpriced: BuildingDef = { ...WALL, costByLevel: [] };
    const view = wallUpgradeView(saveWith(200), unpriced)!;
    expect(view.cost).toBeNull();
    expect(view.affordable).toBe(false);
  });
});
