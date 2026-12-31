import { playerTuning } from "../../config/player";
import { describe, expect, it, vi } from "vitest";
import { SPELL_BAR } from "../../config";
import { applyPlayerTuning } from "../../config/player";
import {
  DefenseSpellDirector,
  type DefenseSpellDirectorHost,
} from "../../scenes/defense/DefenseSpellDirector";
import { getGearCatalog } from "../../gear/gearCatalog";
import { createUniqueItem } from "../../gear/itemGen";
import { SAVE_VERSION, type SaveGame } from "./saveTypes";
import { saveStorageKey } from "./storageKeys";
import {
  applyAdventureResultDetailed,
  applyEndlessRunExit,
  applyNightResult,
  createNewSave,
  prepareDefenseNight,
  wallHpBonusFromBuildings,
  mergePlayerWithoutLegacyMoveSpeed,
  normalizeSave,
} from "./GameState";
import { loadSave, persistSave } from "./saveRepository";
import { useTuning } from "../../test/tuningFixture";

// Wall HP maths below is written for a 100 HP base and +50 per level.
useTuning("gameplay", { wall: { baseHp: 100, hpPerLevel: 50 } });

describe("GameState", () => {
  it("loadSave drops legacy player.moveSpeed from save blob", () => {
    const tuningMoveSpeed = 222;
    applyPlayerTuning({ ...playerTuning(), moveSpeedWu: tuningMoveSpeed });

    const base = createNewSave();
    const legacySave = {
      ...base,
      player: { ...base.player, moveSpeed: 73 },
    } as SaveGame & { player: SaveGame["player"] & { moveSpeed: number } };

    const key = saveStorageKey();
    const items = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => {
        items.set(k, v);
      },
      removeItem: (k: string) => {
        items.delete(k);
      },
    });
    items.set(key, JSON.stringify({ version: SAVE_VERSION, save: legacySave }));

    const loaded = loadSave();
    expect(loaded.player).not.toHaveProperty("moveSpeed");
    expect(playerTuning().moveSpeedWu).toBe(tuningMoveSpeed);
    vi.unstubAllGlobals();
  });

  it("Defense movement uses playerTuning() (not save) for stick velocity", () => {
    const tuningMoveSpeed = 333;
    applyPlayerTuning({ ...playerTuning(), moveSpeedWu: tuningMoveSpeed });

    const setVelocityFromStick = vi.fn();
    const host = {
      scene: { registry: { get: () => undefined } } as unknown as Phaser.Scene,
      save: createNewSave(),
      player: {
        sprite: { x: 0, y: 0, setVelocity: vi.fn() },
        setVelocityFromStick,
        faceToward: vi.fn(),
      },
      targeting: { facingTarget: vi.fn(() => null) },
      wu: (n: number) => n,
    } as unknown as DefenseSpellDirectorHost;

    const director = new DefenseSpellDirector(host);
    (
      director as unknown as {
        resumeMovementFromStick: (
          dir: { x: number; y: number },
          lock: () => boolean,
        ) => void;
      }
    ).resumeMovementFromStick({ x: 1, y: 0 }, () => false);

    expect(setVelocityFromStick).toHaveBeenCalledWith(
      1,
      0,
      tuningMoveSpeed,
      expect.objectContaining({ lockMeleeAim: false }),
    );
  });

  it("loads old saves without a squad order as Follow", () => {
    const legacy = createNewSave();
    expect(normalizeSave(legacy).allySquadOrder).toBeUndefined();
    expect(
      normalizeSave({ ...legacy, allySquadOrder: "hold" }).allySquadOrder,
    ).toBe("hold");
    expect(
      normalizeSave({
        ...legacy,
        allySquadOrder: "nope" as never,
      }).allySquadOrder,
    ).toBeUndefined();
  });

  it("creates a valid starting save", () => {
    const save = createNewSave();
    expect(save.night).toBe(1);
    expect(save.townWallHp).toBe(save.townWallHpMax);
    expect(save.player.hp).toBe(save.player.hpMax);
    expect(save.player).not.toHaveProperty("moveSpeed");
    expect(save.spellBar.slots).toHaveLength(SPELL_BAR.slotCount);
  });

  it("keeps known learned traits once, dropping junk and unknown ids", () => {
    const known = Object.keys(getGearCatalog().traits)[0]!;
    const save = normalizeSave({
      ...createNewSave(),
      learnedTraits: [known, 3, null, known, "not_a_trait"] as never,
    });
    expect(save.learnedTraits).toEqual([known]);
  });

  it("applies a won night and leaves the wall full for the next night", () => {
    const save = createNewSave();
    const result = {
      won: true,
      goldEarned: 40,
      wallDamage: 5,
      night: 1,
    };
    const next = applyNightResult(save, result);
    expect(next.gold).toBe(40);
    expect(next.night).toBe(2);
    expect(next.townWallHp).toBe(save.townWallHpMax);
    expect(next.shops).toEqual({
      trader: null,
      blacksmith: null,
      requests: null,
    });
  });

  it("keeps unlocked shop ids across night restock", () => {
    const save = {
      ...createNewSave(),
      shops: {
        trader: null,
        blacksmith: null,
        requests: null,
        unlockedShopIds: ["shop-itinerant"],
      },
    };
    const next = applyNightResult(save, {
      won: true,
      goldEarned: 0,
      wallDamage: 0,
      night: 1,
    });
    expect(next.shops.unlockedShopIds).toEqual(["shop-itinerant"]);
    expect(next.shops.trader).toBeNull();
  });

  it("scales building modifiers", () => {
    expect(wallHpBonusFromBuildings({ wall: 2 })).toBe(100);
  });

  it("prepares defense after a lost night at 0 wall or player hp", () => {
    const save = createNewSave();
    save.townWallHp = 0;
    save.player.hp = 0;
    const ready = prepareDefenseNight(save);
    expect(ready.townWallHp).toBe(save.townWallHpMax);
    expect(ready.player.hp).toBe(save.player.hpMax);
    expect(ready.night).toBe(1);
  });

  it("applyEndlessRunExit resets the wall full without gold or night change", () => {
    const save = createNewSave();
    save.gold = 12;
    save.night = 3;
    const next = applyEndlessRunExit(save, 45);
    expect(next.gold).toBe(12);
    expect(next.night).toBe(3);
    expect(next.townWallHp).toBe(save.townWallHpMax);
    expect(next.player.hp).toBe(45);
  });

  it("restores full wall hp when starting the next defense night", () => {
    const save = createNewSave();
    save.townWallHp = 72;
    save.player.hp = 1;
    const ready = prepareDefenseNight(save);
    expect(ready.townWallHp).toBe(save.townWallHpMax);
    expect(ready.player.hp).toBe(1);
  });
});

describe("GameState save persistence", () => {
  it("returns a new save when storage is missing, invalid, or corrupt", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(loadSave().night).toBe(1);

    const items = new Map<string, string>();
    const key = saveStorageKey();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => {
        items.set(k, v);
      },
      removeItem: (k: string) => {
        items.delete(k);
      },
    });
    items.set(
      key,
      JSON.stringify({ version: SAVE_VERSION + 1, save: createNewSave() }),
    );
    expect(loadSave().gold).toBe(0);
    items.set(key, "{not-json");
    expect(loadSave().night).toBe(1);
    items.set(key, JSON.stringify({ version: SAVE_VERSION }));
    expect(loadSave().night).toBe(1);
    vi.unstubAllGlobals();
  });

  it("migrates a 3-slot legacy bar, remapping old spell ids", () => {
    const key = saveStorageKey();
    const items = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => {
        items.set(k, v);
      },
      removeItem: (k: string) => {
        items.delete(k);
      },
    });
    const base = createNewSave();
    items.set(
      key,
      JSON.stringify({
        version: SAVE_VERSION,
        save: {
          ...base,
          spellBar: {
            slots: ["nova", "fireball", "heal"],
            autoCastSpellIds: [],
          },
        },
      }),
    );
    const loaded = loadSave();
    expect(loaded.spellBar.slots[0]).toBe("fire_nova");
    expect(loaded.spellBar.slots[1]).toBe("fire_bolt");
    expect(loaded.spellBar.slots[2]).toBe("heal");
    expect(loaded.spellBar.slots).toHaveLength(SPELL_BAR.slotCount);
    persistSave(loaded);
    expect(items.get(key)).toContain("fire_nova");
    vi.unstubAllGlobals();
  });

  it("moves a retired Water Bolt slot onto the Water Totem", () => {
    const key = saveStorageKey();
    const items = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => {
        items.set(k, v);
      },
      removeItem: (k: string) => {
        items.delete(k);
      },
    });
    const base = createNewSave();
    items.set(
      key,
      JSON.stringify({
        version: SAVE_VERSION,
        save: {
          ...base,
          spellBar: {
            slots: ["water_bolt", "fire_bolt"],
            autoCastSpellIds: [],
          },
        },
      }),
    );
    const loaded = loadSave();
    expect(loaded.spellBar.slots[0]).toBe("water_totem");
    expect(loaded.spellBar.slots[1]).toBe("fire_bolt");
    vi.unstubAllGlobals();
  });
});

describe("GameState bar length", () => {
  it("trims a spell bar that has more slots than the current bar allows", () => {
    const key = saveStorageKey();
    const items = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => {
        items.set(k, v);
      },
      removeItem: (k: string) => {
        items.delete(k);
      },
    });
    const save = createNewSave();
    const oversized = {
      ...save,
      spellBar: {
        ...save.spellBar,
        slots: [...save.spellBar.slots, "fire_bolt", "heal", "meteor"],
      },
    };
    items.set(key, JSON.stringify({ version: SAVE_VERSION, save: oversized }));
    const loaded = loadSave();
    expect(loaded.spellBar.slots).toHaveLength(SPELL_BAR.slotCount);
    vi.unstubAllGlobals();
  });
});

describe("GameState spell bar pages", () => {
  it("round-trips pages, names and the active page through a save", () => {
    const key = saveStorageKey();
    const items = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => {
        items.set(k, v);
      },
      removeItem: (k: string) => {
        items.delete(k);
      },
    });
    const save = createNewSave();
    const empty = Array(SPELL_BAR.slotCount).fill("");
    const ember = {
      name: "Ember",
      slots: [...save.spellBar.slots],
      autoCastSpellIds: [],
    };
    const rime = {
      name: "Rime",
      slots: ["heal", ...empty.slice(1)],
      autoCastSpellIds: ["heal"],
    };
    items.set(
      key,
      JSON.stringify({
        version: SAVE_VERSION,
        save: {
          ...save,
          spellBar: {
            slots: [...rime.slots],
            autoCastSpellIds: [...rime.autoCastSpellIds],
            pages: [ember, rime],
            activePage: 1,
          },
        },
      }),
    );
    const loaded = loadSave();
    // The third page was never stored, so it takes the default name.
    expect(loaded.spellBar.pages?.map((page) => page.name)).toEqual([
      "Ember",
      "Rime",
      "Storm",
    ]);
    expect(loaded.spellBar.activePage).toBe(1);
    expect(loaded.spellBar.slots[0]).toBe("heal");
    expect(loaded.spellBar.autoCastSpellIds).toEqual(["heal"]);
    // The saved mirror is the active page's own loadout.
    expect(loaded.spellBar.slots).toEqual(loaded.spellBar.pages?.[1]?.slots);
    vi.unstubAllGlobals();
  });
});

describe("GameState leftover branches", () => {
  it("loadSave starts fresh when the key is empty", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    });
    expect(loadSave().night).toBe(1);
    vi.unstubAllGlobals();
  });

  it("normalizes a missing spell bar and a missing player", () => {
    const base = createNewSave();
    const noBar = normalizeSave({
      ...base,
      spellBar: undefined,
    } as unknown as SaveGame);
    expect(noBar.spellBar.slots).toHaveLength(SPELL_BAR.slotCount);
    expect(mergePlayerWithoutLegacyMoveSpeed(base.player)).toEqual(base.player);
  });

  it("keeps current player hp when an endless exit reports no hp", () => {
    const save = createNewSave();
    save.player.hp = 40;
    const next = applyEndlessRunExit(save, 0);
    expect(next.player.hp).toBe(40);
    expect(next.townWallHp).toBe(save.townWallHpMax);
  });

  it("does not advance the night or heal when a night is lost, but resets the wall", () => {
    const save = createNewSave();
    save.player.hp = 20;
    const next = applyNightResult(save, {
      won: false,
      goldEarned: 5,
      wallDamage: 8,
      night: 1,
    });
    expect(next.night).toBe(1);
    expect(next.gold).toBe(5);
    expect(next.townWallHp).toBe(save.townWallHpMax);
    expect(next.player.hp).toBe(20);
  });

  it("treats a missing wall building as level zero", () => {
    expect(wallHpBonusFromBuildings({})).toBe(0);
  });
});

describe("discovered uniques", () => {
  it("defaults to an empty map on a save without the field", () => {
    const raw: Partial<SaveGame> = { ...createNewSave() };
    delete raw.discoveredUniques;
    const next = normalizeSave(raw as SaveGame);
    expect(next.discoveredUniques).toEqual({});
  });

  it("keeps catalog ids with a positive whole night and drops the rest", () => {
    const ids = Object.keys(getGearCatalog().uniques);
    const next = normalizeSave({
      ...createNewSave(),
      discoveredUniques: {
        [ids[0]!]: 3.9,
        ghost_unique: 2,
        [ids[1]!]: 0,
        other: "nope",
      },
    } as unknown as SaveGame);
    expect(next.discoveredUniques).toEqual({ [ids[0]!]: 3 });
  });

  it("records a night drop at the night that was played", () => {
    const catalog = getGearCatalog();
    const id = Object.keys(catalog.uniques)[0]!;
    const save = createNewSave();
    save.night = 5;
    const next = applyNightResult(save, {
      won: true,
      goldEarned: 0,
      wallDamage: 0,
      night: 5,
      drops: [createUniqueItem(catalog, id)],
    });
    expect(next.night).toBe(6);
    expect(next.discoveredUniques).toEqual({ [id]: 5 });
  });

  it("defaults a missing or non-object block to an empty map", () => {
    const base = createNewSave();
    for (const raw of [undefined, null, 5, "x"]) {
      const next = normalizeSave({
        ...base,
        discoveredUniques: raw,
      } as unknown as SaveGame);
      expect(next.discoveredUniques).toEqual({});
    }
  });
});

describe("GameState daytime calendar", () => {
  it("keeps day absent on a new save and on malformed day data", () => {
    const save = createNewSave();
    expect("day" in save).toBe(false);
    expect("day" in normalizeSave(save)).toBe(false);
    const bad = normalizeSave({
      ...save,
      day: "tomorrow",
    } as unknown as SaveGame);
    expect("day" in bad).toBe(false);
  });

  it("normalizes a full calendar day and drops junk entries", () => {
    const next = normalizeSave({
      ...createNewSave(),
      night: 3,
      day: {
        segment: "evening",
        spent: ["morning", "morning", "afternoon", "evening", "night", 3],
        beforeCommit: {
          segment: "morning",
          spent: ["morning", "morning", "dusk"],
        },
        activeRun: {
          activityId: "hunt",
          routeLeg: 2.9,
          adventureState: { leg: 1 },
        },
        lastMenuChoices: {
          "": "x",
          good: "pick",
          badNum: 3,
          badEmpty: "",
        },
        activityCooldownAnchor: {
          "": 3,
          zero: 0,
          hunt: 4.8,
          bad: "x",
          nan: Number.NaN,
        },
      },
    } as unknown as SaveGame);
    expect(next.day).toEqual({
      segment: "evening",
      spent: ["morning", "afternoon", "evening"],
      beforeCommit: { segment: "morning", spent: ["morning"] },
      activeRun: {
        activityId: "hunt",
        routeLeg: 2,
        adventureState: { leg: 1 },
      },
      lastMenuChoices: { good: "pick" },
      activityCooldownAnchor: { zero: 1, hunt: 4 },
    });
  });

  it("defaults bad fields and omits empty optional day maps", () => {
    const base = createNewSave();
    const one = normalizeSave({
      ...base,
      day: {
        segment: "night",
        spent: "x",
        beforeCommit: { segment: "night", spent: [] },
        activeRun: { activityId: "" },
        lastMenuChoices: { "": "x" },
        activityCooldownAnchor: { "": 1 },
      },
    } as unknown as SaveGame);
    expect(one.day).toEqual({ segment: "morning", spent: [] });

    const two = normalizeSave({
      ...base,
      day: {
        segment: "morning",
        spent: ["morning"],
        beforeCommit: [],
        activeRun: "x",
        lastMenuChoices: [],
        activityCooldownAnchor: [],
      },
    } as unknown as SaveGame);
    expect(two.day).toEqual({ segment: "morning", spent: ["morning"] });

    const three = normalizeSave({
      ...base,
      day: {
        segment: "afternoon",
        spent: ["afternoon"],
        beforeCommit: "x",
        activeRun: [],
        lastMenuChoices: "x",
        activityCooldownAnchor: "x",
      },
    } as unknown as SaveGame);
    expect(three.day).toEqual({
      segment: "afternoon",
      spent: ["afternoon"],
    });

    const four = normalizeSave({
      ...base,
      day: {
        segment: "morning",
        spent: [],
        activeRun: { activityId: "hunt", routeLeg: -2 },
      },
    } as unknown as SaveGame);
    expect(four.day?.activeRun).toEqual({ activityId: "hunt", routeLeg: 0 });

    const five = normalizeSave({
      ...base,
      day: {
        segment: "morning",
        spent: [],
        activeRun: { activityId: "hunt", routeLeg: Number.NaN },
      },
    } as unknown as SaveGame);
    expect(five.day?.activeRun).toEqual({ activityId: "hunt" });

    const six = normalizeSave({
      ...base,
      day: {
        segment: "morning",
        spent: [],
        activeRun: {
          activityId: "hunt",
          randomEventRolled: true,
          randomEventId: "ambush",
          randomEventLeg: 1.8,
        },
      },
    } as unknown as SaveGame);
    expect(six.day?.activeRun).toEqual({
      activityId: "hunt",
      randomEventRolled: true,
      randomEventId: "ambush",
      randomEventLeg: 1,
    });
  });

  it("a won night starts a fresh morning and keeps activeRun and cooldown anchors", () => {
    const save = {
      ...createNewSave(),
      night: 2,
      day: {
        segment: "afternoon",
        spent: ["morning"],
        beforeCommit: { segment: "morning", spent: [] },
        activeRun: { activityId: "hunt", routeLeg: 1 },
        lastMenuChoices: { a: "b" },
        activityCooldownAnchor: { hunt: 2 },
      },
    } as SaveGame;
    const won = applyNightResult(save, {
      won: true,
      goldEarned: 0,
      wallDamage: 0,
      night: 2,
    });
    expect(won.day).toEqual({
      segment: "morning",
      spent: [],
      activeRun: { activityId: "hunt", routeLeg: 1 },
      activityCooldownAnchor: { hunt: 2 },
    });
    expect(won.day).not.toBe(save.day);
    expect(won.day?.activityCooldownAnchor).not.toBe(
      save.day?.activityCooldownAnchor,
    );

    const plain = {
      ...createNewSave(),
      night: 2,
      day: { segment: "evening", spent: ["morning"] },
    } as SaveGame;
    const reset = applyNightResult(plain, {
      won: true,
      goldEarned: 0,
      wallDamage: 0,
      night: 2,
    });
    expect(reset.day).toEqual({ segment: "morning", spent: [] });
  });

  it("a lost night leaves the calendar day unchanged", () => {
    const save = {
      ...createNewSave(),
      night: 2,
      day: {
        segment: "afternoon",
        spent: ["morning"],
        beforeCommit: { segment: "morning", spent: [] },
        activeRun: { activityId: "hunt" },
        activityCooldownAnchor: { hunt: 2 },
      },
    } as SaveGame;
    const lost = applyNightResult(save, {
      won: false,
      goldEarned: 0,
      wallDamage: 0,
      night: 2,
    });
    expect(lost.day).toBe(save.day);
    expect(lost.flags).toContain("night_lost");
    const lostAgain = applyNightResult(lost, {
      won: false,
      goldEarned: 0,
      wallDamage: 0,
      night: 2,
    });
    expect(
      lostAgain.flags.filter((flag) => flag === "night_lost"),
    ).toHaveLength(1);
    const recovered = applyNightResult(lostAgain, {
      won: true,
      goldEarned: 10,
      wallDamage: 0,
      night: 2,
    });
    expect(recovered.flags).not.toContain("night_lost");
  });

  it("clears tonight activity flags when the night resolves", () => {
    const save = {
      ...createNewSave(),
      flags: ["fortify_repair_discount_50", "scout_intel"],
    };
    const won = applyNightResult(save, {
      won: true,
      goldEarned: 0,
      wallDamage: 0,
      night: 1,
    });
    expect(won.flags).toEqual(["scout_intel"]);
  });

  it("advances a route leg when the day has no active run yet", () => {
    const save = {
      ...createNewSave(),
      day: { segment: "morning" as const, spent: ["morning" as const] },
    };
    const next = applyAdventureResultDetailed(save, {
      activityId: "hunt",
      won: true,
      nextRouteLeg: 1,
    });
    expect(next.save.day?.activeRun).toEqual({
      activityId: "hunt",
      routeLeg: 1,
    });
  });

  it("keeps tonight activity flags after a lost night", () => {
    const save = {
      ...createNewSave(),
      flags: ["fortify_repair_discount_50", "scout_intel"],
    };
    const lost = applyNightResult(save, {
      won: false,
      goldEarned: 0,
      wallDamage: 0,
      night: 1,
    });
    expect(lost.flags).toEqual([
      "fortify_repair_discount_50",
      "scout_intel",
      "night_lost",
    ]);
  });
});

describe("normalizeSave caps", () => {
  it("keeps only canonical cap fields and drops junk", () => {
    const save = createNewSave();
    const next = normalizeSave({
      ...save,
      caps: {
        structureSlots: 2.5,
        buildBandRows: -1,
        trapChargeDiscount: true,
        buildings: { wall: 1.2, bad: -1 },
        heartwood: 2,
        foo: "x",
        bar: null,
      },
    } as unknown as SaveGame);
    expect(next.caps).toEqual({
      structureSlots: 2,
      buildBandRows: 0,
      trapChargeDiscount: true,
      buildings: { wall: 1 },
    });
    const invalid = normalizeSave({
      ...save,
      caps: { structureSlots: "x", buildBandRows: null, buildings: "x" },
    } as unknown as SaveGame);
    expect(invalid.caps).toBeUndefined();
    const arrayBuildings = normalizeSave({
      ...save,
      caps: { buildings: [{ wall: 1 }] },
    } as unknown as SaveGame);
    expect(arrayBuildings.caps).toBeUndefined();
    const emptyBuildings = normalizeSave({
      ...save,
      caps: { buildings: { wall: -1 } },
    } as unknown as SaveGame);
    expect(emptyBuildings.caps).toBeUndefined();
    const missing = normalizeSave({
      ...save,
      caps: "x",
    } as unknown as SaveGame);
    expect(missing.caps).toBeUndefined();
    const empty = normalizeSave({
      ...save,
      caps: {},
    } as unknown as SaveGame);
    expect(empty.caps).toBeUndefined();
  });
});

describe("normalizeSave wallDefenseChoices", () => {
  it("keeps a valid unlocked choice and omits the field on old saves", () => {
    const save = createNewSave();
    expect("wallDefenseChoices" in normalizeSave(save)).toBe(false);
    const next = normalizeSave({
      ...save,
      buildings: { wall: 8 },
      wallDefenseChoices: {
        wall_sentry: 1,
        pitch_spouts: 5,
        wall_scorpion: 10,
        ward_stones: 5,
        nope: 2,
      },
    } as unknown as SaveGame);
    expect(next.wallDefenseChoices).toEqual({
      wall_sentry: 1,
      pitch_spouts: 5,
    });
  });

  it("drops locked, unknown and malformed entries", () => {
    const save = createNewSave();
    const next = normalizeSave({
      ...save,
      buildings: { wall: 4 },
      wallDefenseChoices: {
        wall_sentry: 8,
        pitch_spouts: 5.5,
        wall_scorpion: "6",
        ward_stones: 5,
      },
    } as unknown as SaveGame);
    expect(next.wallDefenseChoices).toBeUndefined();
    expect(
      normalizeSave({
        ...save,
        buildings: { wall: 8 },
        wallDefenseChoices: "x",
      } as unknown as SaveGame).wallDefenseChoices,
    ).toBeUndefined();
    // A save without buildings has wall level 0, so no tier choice unlocks.
    const noBuildings = normalizeSave({
      ...save,
      buildings: undefined,
      wallDefenseChoices: { wall_sentry: 1 },
    } as unknown as SaveGame);
    expect(noBuildings.wallDefenseChoices).toBeUndefined();
    expect(noBuildings.buildings).toEqual({ wall: 0 });
  });

  it("treats an explicit undefined wall level as 0", () => {
    const save = createNewSave();
    const next = normalizeSave({
      ...save,
      buildings: { ...save.buildings, wall: undefined },
      wallDefenseChoices: { wall_sentry: 1 },
    } as unknown as SaveGame);
    // The wall level reads as 0, so no tier choice unlocks.
    expect(next.wallDefenseChoices).toBeUndefined();
    expect(next.buildings.wall ?? 0).toBe(0);
  });
});
