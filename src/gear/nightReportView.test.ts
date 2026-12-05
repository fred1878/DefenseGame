import { describe, expect, it } from "vitest";
import type { NightLootSummary } from "./nightLootSummary";
import { buildNightReport } from "./nightReportView";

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
      { name: "Ash Ring", rarityLabel: "Magic", color: "#60a5fa", sold: true },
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

describe("buildNightReport", () => {
  it("builds a won night from the summary and the run counters", () => {
    const report = buildNightReport(summary(), counters);
    expect(report.title).toBe("Night 18");
    expect(report.sub).toBe("Survived · 68 of 68 slain");
    expect(report.seal).toEqual({ label: "Survived", lost: false });
    expect(report.verdict).toMatchObject({
      title: "The wall held.",
      lost: false,
    });
    expect(report.kpis).toHaveLength(6);
    expect(report.kpis[0]).toMatchObject({
      key: "ENEMIES SLAIN",
      value: "68 / 68",
      sub: "none left standing",
      tone: "good",
    });
    expect(report.kpis[1]).toMatchObject({
      value: "142 / 220",
      sub: "standing at dawn",
    });
    expect(report.kpis[2]).toMatchObject({
      value: "74 / 100",
      sub: "−26 this night",
    });
    expect(report.kpis[3]).toMatchObject({
      value: "+180",
      sub: "1,240 in the purse",
    });
    expect(report.kpis[5]).toMatchObject({
      value: "1 kept",
      sub: "1 auto-sold · 6 g",
    });
    expect(report.ledger.map((l) => l.label)).toEqual([
      "Gold earned",
      "Auto-sold",
      "Vigils",
      "Drops kept",
      "Total gold",
    ]);
    expect(report.wall).toMatchObject({
      value: "74 / 100 HP",
      ratio: 0.74,
      note: "Lost 2 palisades · repair 38g",
    });
    expect(report.wall.lines[0]).toEqual({
      label: "Damage taken",
      value: "−26",
    });
    expect(report.spoils).toEqual([
      {
        name: "Warden's Cinderblade",
        rarity: "Rare",
        color: "#facc15",
        sold: false,
      },
      { name: "Ash Ring", rarity: "Magic", color: "#60a5fa", sold: true },
    ]);
    expect(report.progressNote).toContain("next defense is night 19");
  });

  it("reads a lost night in blood: standing enemies, a downed hero, no loot", () => {
    const report = buildNightReport(
      summary({
        won: false,
        wallHp: 0,
        wallDamage: 100,
        items: [],
        emptyLootText: "No loot this night.",
        soldCount: 0,
        soldGold: 0,
        soldNote: null,
        goldEarned: 54,
        structureNote: null,
        vigilsEarned: 0,
      }),
      { slain: 51, spawned: 68, playerHp: 0, playerHpMax: 220 },
    );
    expect(report.sub).toBe("Lost · 51 of 68 slain");
    expect(report.seal).toEqual({ label: "Lost", lost: true });
    expect(report.verdict.title).toBe("The wall fell.");
    expect(report.kpis[0]).toMatchObject({
      value: "51 / 68",
      sub: "17 still standing",
      tone: "plain",
    });
    expect(report.kpis[1]).toMatchObject({
      sub: "fell this night",
      tone: "bad",
    });
    expect(report.kpis[2]).toMatchObject({ tone: "bad" });
    expect(report.kpis[5]).toMatchObject({ value: "0 kept", tone: "plain" });
    expect(report.ledger.map((l) => l.label)).not.toContain("Auto-sold");
    expect(report.spoils).toEqual([]);
    expect(report.emptyLootText).toBe("No loot this night.");
    expect(report.spoilsNote).toBe("Every kept drop waits in town.");
    expect(report.wall.note).toBeNull();
    expect(report.wall.lines[1]).toMatchObject({ tone: "bad" });
  });

  it("names the player loss and the plan-less count without a spawn plan", () => {
    const report = buildNightReport(
      summary({ won: false, wallHp: 40, wallDamage: 60 }),
      { slain: 9, spawned: 0, playerHp: 0, playerHpMax: 100 },
    );
    expect(report.verdict.title).toBe("The night was lost.");
    expect(report.sub).toBe("Lost · 9 slain");
    expect(report.kpis[0]).toMatchObject({
      value: "9",
      sub: "no fixed spawn plan",
    });
  });
});

describe("buildNightReport damage", () => {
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
  };

  it("turns the night's telemetry into the Damage tab", () => {
    const report = buildNightReport(summary(), { ...counters, telemetry });
    const damage = report.damage;
    expect(damage).toMatchObject({
      title: "Damage",
      sub: "Night 18 · 24,180 dealt · 1,340 taken",
    });
    expect(damage?.dealt.text).toBe("24,180");
    expect(damage?.dealt.rows.map((r) => r.label)).toEqual([
      "Weapon",
      "Spells",
      "Structures",
      "Allies",
    ]);
    expect(damage?.dealt.rows[0]).toMatchObject({
      source: "weapon",
      amount: 9840,
      text: "9,840",
      pctText: "41%",
    });
    expect(damage?.dealt.rows.map((r) => r.pctText)).toEqual([
      "41%",
      "31%",
      "21%",
      "7%",
    ]);
    expect(damage?.spells.text).toBe("7,610");
    expect(damage?.spells.rows.map((r) => r.source)).toEqual([
      "fire",
      "lightning",
    ]);
    expect(damage?.spells.rows.map((r) => r.label)).toEqual([
      "Fire",
      "Lightning",
    ]);
    expect(damage?.spells.rows.map((r) => r.amount)).toEqual([7000, 610]);
    expect(damage?.spells.rows.map((r) => r.pctText)).toEqual(["92%", "8%"]);
    // The school rows are the Spells row split up, never a second total.
    expect(damage?.spells.rows.reduce((n, r) => n + r.amount, 0)).toBe(
      damage?.dealt.rows.find((r) => r.source === "spells")?.amount,
    );
    expect(damage?.taken.text).toBe("1,340");
    expect(damage?.taken.rows.map((r) => r.label)).toEqual([
      "Melee",
      "Ranged",
      "Lingering",
    ]);
    expect(damage?.taken.rows.map((r) => r.pctText)).toEqual([
      "46%",
      "31%",
      "23%",
    ]);
    expect(damage?.kills.text).toBe("68 slain");
    expect(damage?.kills.rows.map((r) => r.pctText)).toEqual([
      "47%",
      "31%",
      "18%",
      "4%",
    ]);
  });

  it("shows where the damage landed and what the defences did", () => {
    const report = buildNightReport(summary(), { ...counters, telemetry });
    const damage = report.damage;
    expect(damage?.landed.text).toBe("5,966");
    expect(damage?.landed.rows.map((r) => r.label)).toEqual([
      "Hero",
      "Allies",
      "Structures",
      "Wall",
    ]);
    expect(damage?.landed.rows.map((r) => r.amount)).toEqual([
      1340, 620, 3980, 26,
    ]);
    expect(damage?.landed.rows.map((r) => r.pctText)).toEqual([
      "22%",
      "10%",
      "67%",
      "<1%",
    ]);
    // The wall's row is HP it lost, not damage it dealt back.
    expect(damage?.landed.rows[3]?.text).toBe("26 HP");
    expect(damage?.mitigation).toEqual([
      { key: "Armour", value: "33%", tone: "gold" },
      { key: "Dodged", value: "4", tone: "cold" },
      { key: "Healed", value: "340", tone: "good" },
      { key: "Lifesteal", value: "186", tone: "good" },
    ]);
  });

  it("keeps zero sources off the rows and shares the rest", () => {
    const report = buildNightReport(summary(), {
      ...counters,
      telemetry: {
        dealt: { weapon: 0, spells: 12, other: 4 },
        taken: { ranged: 30 },
        kills: { spells: 1 },
        spellSchools: { fire: 12 },
        landed: { wall: 8 },
        mitigation: {
          incoming: 0,
          landed: 0,
          dodged: 0,
          healed: 0,
          lifesteal: 0,
        },
      },
    });
    const damage = report.damage;
    expect(damage?.dealt.rows.map((r) => r.label)).toEqual(["Spells", "Other"]);
    expect(damage?.dealt.rows.map((r) => r.pctText)).toEqual(["75%", "25%"]);
    expect(damage?.taken.rows.map((r) => r.label)).toEqual(["Ranged"]);
    expect(damage?.taken.rows[0]?.pctText).toBe("100%");
    expect(damage?.kills.text).toBe("1 slain");
    expect(damage?.spells.rows.map((r) => r.label)).toEqual(["Fire"]);
    expect(damage?.spells.rows[0]?.pctText).toBe("100%");
  });

  it("keeps an all-zero tally readable", () => {
    const report = buildNightReport(summary(), {
      ...counters,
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
    expect(report.damage?.sub).toBe("Night 18 · 0 dealt · 0 taken");
    expect(report.damage?.dealt.rows).toEqual([]);
    expect(report.damage?.landed.rows).toEqual([]);
    expect(report.damage?.mitigation[0]).toMatchObject({
      key: "Armour",
      value: "—",
    });
    expect(report.damage?.kills.text).toBe("0 slain");
  });

  it("has no Damage tab without telemetry", () => {
    expect(buildNightReport(summary(), counters).damage).toBeNull();
  });
});
