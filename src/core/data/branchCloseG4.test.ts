import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyDefenseMapLayout,
  assertDefenseFieldLoaded,
  defenseFieldTiles,
  defenseGatePlayerStart,
  defenseMapArt,
  defenseMapGameplay,
  defenseObstaclePlacements,
  defenseObstacleSpriteDisplayPosition,
  defenseSideSpawnBand,
  defenseTopSpawnBand,
} from "../../config/defense";
import { GROUND_TILE_SIZE } from "../../content/assets";
import type { SpellDefinition } from "../../content/spells";
import { gearFixtureRaw } from "../../test/gearFixture";
import { shippedEnemyCombat } from "../../test/shippedEnemyCombat";
import { structuresFixtureRaw } from "../../test/structuresFixture";
import { talentFixtureRaw } from "../../test/talentFixture";
import { readActiveSaveSlot, setActiveSaveSlot } from "../save/activeSlot";
import {
  createNewSave,
  normalizeSave,
  prepareDefenseNight,
} from "../save/GameState";
import { migrateRawSave } from "../save/migrations";
import { createDefaultSaveDebug, normalizeSaveDebug } from "../save/saveDebug";
import { formatSaveSlotTimestamp } from "../save/saveSlots";
import type { SaveGame } from "../save/saveTypes";
import {
  activeSaveSlotStorageKey,
  setE2EStorageIsolation,
} from "../save/storageKeys";
import { layoutPickLabel } from "../defenseLayoutPick";
import { readMapPick } from "../defenseMapPick";
import { pickWeighted } from "../rng";
import { runSeedOverride, setRunSeedOverride } from "../runSeed";
import { requirePositive, requireWholeNumber } from "./configValidation";
import { normalizeDefenseMaps } from "./normalizeDefenseMaps";
import { normalizeAffix } from "./normalizeItemAffixes";
import { normalizeFamilies, normalizeTraits } from "./normalizeItemSets";
import { assertEnemyResolvedCombat, normalizeEnemyRow } from "./normalizeEnemy";
import { normalizeItems } from "./normalizeItems";
import { normalizeShops } from "./normalizeShops";
import { normalizeSpellCatalog } from "./normalizeSpells";
import { normalizeStructures } from "./normalizeStructures";
import { normalizeTalents } from "./normalizeTalents";

// biome-ignore lint/suspicious/noExplicitAny: tests patch arbitrary JSON paths
type Loose = Record<string, any>;

const initialField = { ...defenseFieldTiles() };
const initialObstacles = defenseObstaclePlacements().map((p) => ({ ...p }));
const initialArt = defenseMapArt() ? { ...defenseMapArt()! } : undefined;
const initialGameplay = { ...defenseMapGameplay() };

afterEach(() => {
  applyDefenseMapLayout(
    initialField,
    initialObstacles,
    initialArt,
    initialGameplay,
  );
  setE2EStorageIsolation(() => false);
  setRunSeedOverride(null);
  vi.unstubAllGlobals();
});

function fakeRegistry(): Phaser.Data.DataManager {
  return {
    get: () => undefined,
    set: () => undefined,
  } as unknown as Phaser.Data.DataManager;
}

function normalizeArt(art: Record<string, unknown>) {
  return normalizeDefenseMaps({
    defaultMapId: "a",
    maps: [{ id: "a", field: { cols: 10, rows: 12 }, obstacles: [], art }],
  } as never);
}

function shopsFixture(): Loose {
  return {
    trader: {
      title: "Trader",
      itemCount: 3,
      minItemLevelOffset: 0,
      maxItemLevelOffset: 2,
      priceMulPct: 125,
      rarityWeights: { common: 1 },
      consumables: [{ id: "potion", qty: 1, chancePct: 100 }],
      levels: [{ itemCount: 4, rerollCost: 10 }],
      requestCount: 1,
      requests: { payoutPct: 125, kindWeights: { base: 1 } },
    },
    blacksmith: {
      title: "Blacksmith",
      priceMulPct: 100,
      items: [{ baseId: "rusty_sword", unlockNight: 1 }],
      consumables: [{ id: "potion", unlockNight: 2 }],
      levels: [{ stockCount: 1, stockRarityWeights: { magic: 1 } }],
    },
  };
}

function frostArmor(overrides: Partial<SpellDefinition> = {}): SpellDefinition {
  return {
    id: "frost_armor",
    name: "Frost Armor",
    shortLabel: "Frost",
    castableInDefense: true,
    implementationPhase: 1,
    cooldownMs: 0,
    channelMs: 0,
    iconFile: "frost-armor.png",
    mechanicType: "buff",
    baseDamage: 10,
    blastRadiusWu: 10,
    blastKnockbackWu: 10,
    frostArmorDurationMs: 1000,
    frostArmorCharges: 1,
    frostArmorAbsorbMaxHpPct: 50,
    ...overrides,
  } as SpellDefinition;
}

describe("defense layout branch guards", () => {
  it("rejects a field that Boot has not loaded", () => {
    applyDefenseMapLayout({ cols: 0, rows: 0 }, []);
    expect(() => assertDefenseFieldLoaded()).toThrow(
      /Defense field not loaded/,
    );
  });

  it("uses the default gate gap without a registry", () => {
    const start = defenseGatePlayerStart();
    expect(Number.isFinite(start.x)).toBe(true);
    expect(Number.isFinite(start.y)).toBe(true);
  });

  it("falls back to the field centre when the map has no art", () => {
    applyDefenseMapLayout({ cols: 10, rows: 12 }, [], undefined, {});
    expect(defenseSideSpawnBand()).toEqual({ centerY: 0, halfHeightPx: 0 });
    expect(defenseTopSpawnBand()).toEqual({ centerX: 0, halfWidthPx: 0 });
  });

  it("picks the widest horizontal strip", () => {
    applyDefenseMapLayout(
      { cols: 10, rows: 12 },
      [],
      {
        layers: [
          {
            kind: "strip",
            axis: "h",
            x: 0,
            y: 1,
            lengthTiles: 10,
            widthTiles: 2,
            textureKeys: ["ground_night_road"],
          },
          {
            kind: "strip",
            axis: "h",
            x: 0,
            y: 2,
            lengthTiles: 10,
            widthTiles: 4,
            textureKeys: ["ground_night_road"],
          },
          {
            kind: "strip",
            axis: "h",
            x: 0,
            y: 3,
            lengthTiles: 10,
            widthTiles: 3,
            textureKeys: ["ground_night_road"],
          },
        ],
      },
      {},
    );
    expect(defenseSideSpawnBand()).toEqual({
      centerY: -6 * GROUND_TILE_SIZE + 4 * GROUND_TILE_SIZE,
      halfHeightPx: (4 * GROUND_TILE_SIZE) / 2,
    });
  });

  it("places an obstacle sprite without a registry", () => {
    const position = defenseObstacleSpriteDisplayPosition({
      tileX: 1,
      tileY: 2,
      textureKey: "obstacle_wide_slab",
    });
    expect(Number.isFinite(position.x)).toBe(true);
    expect(Number.isFinite(position.y)).toBe(true);
  });
});

describe("normalizeDefenseMaps edge guards", () => {
  it("rejects a non-integer or zero tile span", () => {
    const scatter = (w: number) => ({
      layers: [
        {
          kind: "scatter",
          area: { x: 0, y: 0, w, h: 4 },
          textureKeys: ["ground_night_grass"],
        },
      ],
    });
    expect(() => normalizeArt(scatter(1.5))).toThrow(/positive tile count/);
    expect(() => normalizeArt(scatter(0))).toThrow(/positive tile count/);
  });

  it("rejects a fractional tile coordinate", () => {
    expect(() =>
      normalizeArt({
        layers: [
          {
            kind: "scatter",
            area: { x: 0.5, y: 0, w: 4, h: 4 },
            textureKeys: ["ground_night_grass"],
          },
        ],
      }),
    ).toThrow(/integer tile coordinate/);
  });

  it("rejects a narrow strip with tracks and a negative track gap", () => {
    const strip = (extra: Record<string, unknown>) => ({
      layers: [
        {
          kind: "strip",
          axis: "v",
          x: 0,
          y: 0,
          lengthTiles: 4,
          widthTiles: 2,
          textureKeys: ["ground_night_road"],
          ...extra,
        },
      ],
    });
    expect(() =>
      normalizeArt(strip({ tracksTextureKey: "ground_night_road_tracks" })),
    ).toThrow(/3 tiles wide/);
    expect(() =>
      normalizeArt(
        strip({
          widthTiles: 4,
          tracksSpanTiles: 4,
          tracksGapTiles: -1,
        }),
      ),
    ).toThrow(/0 or more tiles/);
  });

  it("keeps a place tile with only flipY and an overlay with flipY", () => {
    const reg = normalizeArt({
      layers: [
        {
          kind: "place",
          tiles: [
            {
              x: 1,
              y: 1,
              textureKey: "ground_night_grass",
              flipY: true,
            },
          ],
        },
      ],
      overlays: [
        {
          textureKey: "ground_night_road_gutter",
          cx: 1,
          cy: 1,
          widthTiles: 1,
          heightTiles: 1,
          flipY: true,
        },
      ],
    });
    expect(reg.maps[0]!.art!.layers[0]).toMatchObject({
      tiles: [{ flipY: true }],
    });
    expect(reg.maps[0]!.art!.overlays?.[0]?.flipY).toBe(true);
  });

  it("rejects a place layer without a tiles array and overlays that are not an array", () => {
    expect(() =>
      normalizeArt({ layers: [{ kind: "place", tiles: "nope" }] }),
    ).toThrow(/tiles array/);
    expect(() => normalizeArt({ layers: [], overlays: "nope" })).toThrow(
      /overlays array/,
    );
  });
});

describe("normalizeShops subtype weights", () => {
  it("keeps a weapons-only block and skips a missing subtype", () => {
    const raw = shopsFixture();
    raw.trader.typeSubtypeWeights = { weapons: { meleeWeapon: 1 } };
    expect(normalizeShops(raw).trader.typeSubtypeWeights).toEqual({
      weapons: { meleeWeapon: 1 },
    });
  });

  it("keeps a jewellery-only block and skips a missing subtype", () => {
    const raw = shopsFixture();
    raw.trader.typeSubtypeWeights = { jewellery: { ring: 2 } };
    expect(normalizeShops(raw).trader.typeSubtypeWeights).toEqual({
      jewellery: { ring: 2 },
    });
  });
});

describe("normalizeSpells frost armor guards", () => {
  it("accepts a valid frost armor row", () => {
    expect(normalizeSpellCatalog({ spells: [frostArmor()] })).toHaveLength(1);
  });

  it("rejects a zero duration, bad charges, and a bad absorb percent", () => {
    expect(() =>
      normalizeSpellCatalog({
        spells: [frostArmor({ frostArmorDurationMs: 0 })],
      }),
    ).toThrow(/frostArmorDurationMs/);
    expect(() =>
      normalizeSpellCatalog({ spells: [frostArmor({ frostArmorCharges: 0 })] }),
    ).toThrow(/frostArmorCharges/);
    expect(() =>
      normalizeSpellCatalog({
        spells: [frostArmor({ frostArmorCharges: 1.5 })],
      }),
    ).toThrow(/frostArmorCharges/);
    expect(() =>
      normalizeSpellCatalog({
        spells: [frostArmor({ frostArmorAbsorbMaxHpPct: 0 })],
      }),
    ).toThrow(/frostArmorAbsorbMaxHpPct/);
    expect(() =>
      normalizeSpellCatalog({
        spells: [frostArmor({ frostArmorAbsorbMaxHpPct: 101 })],
      }),
    ).toThrow(/frostArmorAbsorbMaxHpPct/);
  });
});

describe("normalizeStructures guards", () => {
  it("rejects a slow percent above 100", () => {
    const raw = structuresFixtureRaw() as Loose;
    raw.types.spike_trap.levels[0].slowPct = 101;
    expect(() => normalizeStructures(raw)).toThrow(/slowPct/);
  });

  it("rejects a won-night wear percent above 100", () => {
    const raw = structuresFixtureRaw() as Loose;
    raw.types.palisade.wonNightChargeWearPct = 101;
    expect(() => normalizeStructures(raw)).toThrow(/wonNightChargeWearPct/);
  });

  it("rejects mismatched yard-level table lengths", () => {
    const raw = structuresFixtureRaw() as Loose;
    raw.maxStructuresByYardLevel = [8, 14, 20, 26];
    expect(() => normalizeStructures(raw)).toThrow(/one entry per/);
  });
});

describe("normalizeItems optional pools and set membership", () => {
  it("keeps a pool without a per-item rarity cap", () => {
    const raw = structuredClone(gearFixtureRaw()) as Loose;
    raw.generation.pools = { stat: { weightMulByRarity: { magic: 1 } } };
    const catalog = normalizeItems(raw);
    expect(catalog.generation.pools.stat?.maxPerItemByRarity).toBeUndefined();
  });

  it("rejects a unique whose set does not list it", () => {
    const raw = structuredClone(gearFixtureRaw()) as Loose;
    raw.sets = {
      s1: { name: "Set", members: ["warden_idol"], bonuses: [] },
    };
    raw.uniques.spark_band.setId = "s1";
    expect(() => normalizeItems(raw)).toThrow(/does not list this unique/);
  });
});

describe("normalizeItemSets optional blocks", () => {
  it("defaults a family without bonuses and a trait without effects", () => {
    expect(normalizeFamilies({ f: { label: "Family" } })).toEqual({
      f: { id: "f", label: "Family", bonuses: [] },
    });
    expect(
      normalizeTraits({ t: { label: "Trait", weight: 1 } }).t?.effects,
    ).toEqual({});
  });
});

describe("normalizeItemAffixes class damage", () => {
  it("keeps a class damage stat", () => {
    const affix = normalizeAffix("of_slaying", {
      label: "of Slaying",
      position: "suffix",
      types: ["meleeWeapon"],
      weight: 1,
      effect: { stat: "classDamagePct", class: "physical" },
      tiers: [{ minItemLevel: 1, min: 1, max: 1 }],
    });
    expect(affix.effect).toEqual({
      stat: "classDamagePct",
      class: "physical",
    });
    expect(affix.priceWeight).toBe(1);
  });

  it("keeps an authored priceWeight, allows zero and rejects a negative one", () => {
    const base = {
      label: "of Slaying",
      position: "suffix",
      types: ["meleeWeapon"],
      weight: 1,
      effect: { stat: "attackSpeedPct" },
      tiers: [{ minItemLevel: 1, min: 1, max: 1 }],
    };
    expect(normalizeAffix("a", { ...base, priceWeight: 1.4 }).priceWeight).toBe(
      1.4,
    );
    expect(normalizeAffix("b", { ...base, priceWeight: 0 }).priceWeight).toBe(
      0,
    );
    expect(() => normalizeAffix("c", { ...base, priceWeight: -1 })).toThrow(
      /priceWeight must be >= 0/,
    );
  });
});

describe("normalizeTalents ability guards", () => {
  it("rejects an unknown ability kind", () => {
    const raw = talentFixtureRaw() as Loose;
    raw.trees[0].nodes[0].perRank = {
      abilities: [{ kind: "mystery" }],
    };
    expect(() => normalizeTalents(raw)).toThrow(/Unknown talent ability/);
  });

  it("rejects an empty lucky-seven rank list", () => {
    const raw = talentFixtureRaw() as Loose;
    raw.trees[0].nodes[0].perRank = {
      abilities: [{ kind: "luckySeven", every: 2, pctByRank: [] }],
    };
    expect(() => normalizeTalents(raw)).toThrow(/pctByRank/);
  });
});

describe("save normalization guards", () => {
  it("fills a missing night, bad traits, bad consumables, and a bar without pages", () => {
    const raw = createNewSave() as Loose;
    delete raw.night;
    raw.learnedTraits = "nope";
    raw.consumables = { potion: 0, bad: "x", ok: 2 };
    const next = normalizeSave(raw as unknown as SaveGame);
    expect(next.night).toBe(1);
    expect(next.learnedTraits).toEqual([]);
    expect(next.consumables).toEqual({ ok: 2 });

    const save = createNewSave();
    delete (save.spellBar as { pages?: unknown }).pages;
    expect(prepareDefenseNight(save).spellBar.pages).toBeUndefined();
  });

  it("uses debug defaults for a bad filter, scale, and volume", () => {
    const defaults = createDefaultSaveDebug();
    const bad = normalizeSaveDebug({
      worldTextureFilter: "bogus",
      worldPixelScale: "x",
      sfxVolumePercent: "loud",
    });
    expect(bad.worldTextureFilter).toBe(defaults.worldTextureFilter);
    expect(bad.worldPixelScale).toBe(defaults.worldPixelScale);
    expect(bad.sfxVolumePercent).toBe(defaults.sfxVolumePercent);

    const nan = normalizeSaveDebug({
      worldPixelScale: Number.NaN,
      sfxVolumePercent: Number.NaN,
    });
    expect(nan.worldPixelScale).toBe(defaults.worldPixelScale);
    expect(nan.sfxVolumePercent).toBe(defaults.sfxVolumePercent);
  });

  it("keeps existing item traits and learned traits, and a non-array layouts block", () => {
    const migrated = migrateRawSave(2, {
      gear: { items: [{ traits: ["old"] }] },
      learnedTraits: ["t"],
    });
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(
      (migrated.save.gear as { items: { traits: string[] }[] }).items[0]!
        .traits,
    ).toEqual(["old"]);
    expect(migrated.save.learnedTraits).toEqual(["t"]);

    const noLayouts = migrateRawSave(4, {
      defense: { structures: [], layouts: "nope" },
    });
    expect(noLayouts.ok).toBe(true);
    if (!noLayouts.ok) return;
    expect((noLayouts.save.defense as { layouts: unknown }).layouts).toBe(
      "nope",
    );
  });

  it("uses the January fallback for an out-of-range timestamp", () => {
    expect(formatSaveSlotTimestamp(1e20)).toContain("Jan");
  });
});

describe("enemy combat guards", () => {
  it("rejects a negative melee chase standoff", () => {
    const combat = {
      ...shippedEnemyCombat("grunt"),
      melee: {
        ...shippedEnemyCombat("grunt").melee!,
        meleeChaseStandoffWu: -1,
      },
    };
    const row = normalizeEnemyRow("grunt", {
      behavior: "meleeChaser",
      textureKey: "enemy_grunt",
      hp: 10,
      speedWu: 50,
      damage: 5,
      damageType: "impact",
      bodyRadiusWu: 28,
      weight: 100,
      challengeRating: 1,
      combat,
    });
    expect(() => assertEnemyResolvedCombat("grunt", row)).toThrow(
      /Invalid number/,
    );
  });
});

describe("small core guards", () => {
  it("clears the active save slot", () => {
    const items = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => {
        items.set(key, value);
      },
      removeItem: (key: string) => {
        items.delete(key);
      },
    });
    setActiveSaveSlot(1);
    expect(readActiveSaveSlot()).toBe(1);
    setActiveSaveSlot(null);
    expect(items.has(activeSaveSlotStorageKey())).toBe(false);
    expect(readActiveSaveSlot()).toBeNull();
  });

  it("uses the E2E active-slot key when isolation is on", () => {
    setE2EStorageIsolation(() => true);
    expect(activeSaveSlotStorageKey()).toBe("defensegame-e2e-active-slot");
  });

  it("clears the run-seed override", () => {
    setRunSeedOverride(42);
    expect(runSeedOverride()).toBe(42);
    setRunSeedOverride(null);
    expect(runSeedOverride()).toBeNull();
  });

  it("skips a zero weight in the weighted fallback", () => {
    const items = [
      { id: "zero", w: 0 },
      { id: "one", w: 1 },
    ];
    expect(
      pickWeighted(
        () => 1,
        items,
        (item) => item.w,
      )?.id,
    ).toBe("one");
  });

  it("labels a dangling saved layout as Current", () => {
    expect(
      layoutPickLabel(createNewSave(), { kind: "saved", id: "gone" }),
    ).toBe("Layout: Current");
  });

  it("falls back to an empty map id when the list is empty", () => {
    expect(readMapPick(fakeRegistry(), [], "missing")).toBe("");
  });

  it("rejects a non-positive number and a non-whole number", () => {
    expect(() => requirePositive(0, "x")).toThrow(/number > 0/);
    expect(() => requireWholeNumber(1.5, "x")).toThrow(/whole number/);
    expect(() => requireWholeNumber(-1, "x")).toThrow(/whole number/);
  });
});
