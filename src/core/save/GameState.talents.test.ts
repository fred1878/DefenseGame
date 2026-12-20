import { describe, expect, it } from "vitest";
import { getTalentCatalog } from "../../talents/talentCatalog";
import { saveTalentBonus } from "../../talents/talentRuntime";
import { applyNightResult, createNewSave, normalizeSave } from "./GameState";
import type { SaveGame } from "./saveTypes";

const tree = getTalentCatalog();
const result = (won: boolean) => ({
  won,
  goldEarned: 0,
  wallDamage: 0,
  night: 1,
  drops: [],
});

describe("GameState talents", () => {
  it("starts a new save with the starting points and nothing learned", () => {
    const save = createNewSave();
    expect(save.talents).toEqual({
      ranks: {},
      earned: tree.config.startingPoints,
    });
  });

  it("awards vigils for won and lost nights from talents.json", () => {
    const save = createNewSave();
    const won = applyNightResult(save, result(true));
    expect(won.talents.earned).toBe(
      save.talents.earned + tree.config.pointsPerNightWon,
    );
    const lost = applyNightResult(save, result(false));
    expect(lost.talents.earned).toBe(
      save.talents.earned + tree.config.pointsPerNightLost,
    );
  });

  it("refunds every vigil after a lost night", () => {
    const save = {
      ...createNewSave(),
      talents: { ranks: { sharpened_edge: 2 }, earned: 4 },
    };
    expect(tree.config.freeResetAfterLoss).toBe(true);
    const lost = applyNightResult(save, result(false));
    expect(lost.talents.ranks).toEqual({});
    expect(lost.talents.earned).toBe(
      save.talents.earned + tree.config.pointsPerNightLost,
    );
    const won = applyNightResult(save, result(true));
    expect(won.talents.ranks).toEqual({ sharpened_edge: 2 });
  });

  it("credits legacy saves without talents from nights already won", () => {
    const legacy = { ...createNewSave(), night: 5 } as Partial<SaveGame>;
    delete legacy.talents;
    const save = normalizeSave(legacy as SaveGame);
    expect(save.talents.ranks).toEqual({});
    expect(save.talents.earned).toBe(
      tree.config.startingPoints + 4 * tree.config.pointsPerNightWon,
    );
  });

  it("adds Ironclad armour through the talent bonus", () => {
    const save = {
      talents: { ranks: { ironclad: 2 }, earned: 99 },
    };
    const armour = saveTalentBonus(save)
      .modifiers.filter((m) => m.stat === "armour")
      .reduce((a, m) => a + m.value, 0);
    expect(armour).toBe(4);
  });
});
