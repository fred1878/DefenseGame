import { describe, expect, it } from "vitest";
import { applyNightResult, createNewSave, normalizeSave } from "./GameState";
import {
  assignSaveDebug,
  createDefaultSaveDebug,
  normalizeSaveDebug,
} from "./saveDebug";
import type { SaveGame } from "./saveTypes";

describe("normalizeSaveDebug", () => {
  it("uses the menu defaults when a save has no debug block", () => {
    expect(normalizeSaveDebug(undefined)).toEqual(createDefaultSaveDebug());
    expect(normalizeSaveDebug(null)).toEqual(createDefaultSaveDebug());
    const legacy = createNewSave() as Partial<SaveGame>;
    delete legacy.debug;
    expect(normalizeSave(legacy as SaveGame).debug).toEqual(
      createDefaultSaveDebug(),
    );
  });

  it("keeps a valid block and replaces garbage fields", () => {
    const debug = normalizeSaveDebug({
      showHitboxes: true,
      showEnemyPaths: true,
      worldTextureFilter: "linear",
      cameraRoundPixels: false,
      sfxVolumePercent: 140.4,
      worldPixelScale: 99,
      infiniteGold: true,
      scaleAutoRound: "yes",
      worldTextureFilterExtra: true,
    });
    expect(debug).toEqual({
      ...createDefaultSaveDebug(),
      worldTextureFilter: "linear",
      cameraRoundPixels: false,
      sfxVolumePercent: 100,
      worldPixelScale: 3,
      infiniteGold: true,
    });
    expect(debug).not.toHaveProperty("showHitboxes");
    expect(debug).not.toHaveProperty("showEnemyPaths");
  });

  it("survives a night result on the same debug object", () => {
    const save = createNewSave();
    save.debug.infiniteTalentPoints = true;
    const next = applyNightResult(save, {
      won: true,
      goldEarned: 4,
      wallDamage: 0,
      night: save.night,
    });
    expect(next.debug).toBe(save.debug);
    expect(next.debug.infiniteTalentPoints).toBe(true);
    expect(next.gold).toBe(save.gold + 4);
  });

  it("assignSaveDebug writes through a shared object", () => {
    const shared = createDefaultSaveDebug();
    const copy = { debug: shared };
    assignSaveDebug(shared, {
      ...createDefaultSaveDebug(),
      infiniteGold: true,
      sfxVolumePercent: 25,
    });
    expect(copy.debug.infiniteGold).toBe(true);
    expect(copy.debug.sfxVolumePercent).toBe(25);
  });
});
