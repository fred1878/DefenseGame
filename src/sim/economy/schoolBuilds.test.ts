import { describe, expect, it } from "vitest";
import { createNewSave, normalizeSave } from "../../core/save/GameState";
import type { SaveGame } from "../../core/save/saveTypes";
import type { SaveGear } from "../../gear/gearTypes";
import { talentsLegal } from "../../talents/talentNormalize";
import { defaultRawData, loadSimData } from "./simData";
import {
  schoolGear,
  schoolSave,
  schoolTalents,
  SCHOOL_TALENT_PRESET_IDS,
} from "./schoolBuilds";

const data = loadSimData(defaultRawData());

const GEAR: SaveGear = {
  items: [
    {
      uid: 1,
      baseId: "leather_cap",
      rarity: "rare",
      itemLevel: 16,
      affixes: [
        { id: "vital", value: 45 },
        { id: "of_haste", value: 20 },
      ],
    },
    {
      uid: 2,
      baseId: "sling",
      rarity: "epic",
      itemLevel: 22,
      affixes: [
        { id: "keen", value: 21 },
        { id: "brutal", value: 30 },
        { id: "of_leeching", value: 8 },
        { id: "of_haste", value: 24 },
      ],
    },
    {
      uid: 3,
      baseId: "iron_gauntlets",
      rarity: "magic",
      itemLevel: 20,
      affixes: [{ id: "sharp", value: 24 }],
    },
    {
      uid: 4,
      baseId: "great_axe",
      rarity: "legendary",
      itemLevel: 15,
      uniqueId: "worldsplitter",
      affixes: [],
    },
    {
      uid: 5,
      baseId: "chainmail",
      rarity: "magic",
      itemLevel: 5,
      affixes: [{ id: "brutal", value: 1 }],
    },
    {
      uid: 6,
      baseId: "javelins",
      rarity: "rare",
      itemLevel: 19,
      affixes: [
        { id: "of_embers", value: 28 },
        { id: "of_frost", value: 48 },
        { id: "fiery", value: 50 },
      ],
    },
    {
      uid: 7,
      baseId: "padded_vest",
      rarity: "rare",
      itemLevel: 22,
      affixes: [{ id: "of_mastery", value: 80, spell: "ice_bolt" }],
    },
  ],
  equipped: {
    helm: 1,
    rangedWeapon: 2,
    hands: 3,
    meleeWeapon: 4,
    trinket1: 6,
    chest: 7,
  },
  nextUid: 8,
};

const GEAR_RING = Object.entries(data.catalog.bases).find(
  ([, b]) => b.type === "ring",
)![0];

const affixes = (g: SaveGear, uid: number) =>
  g.items.find((i) => i.uid === uid)!.affixes;

describe("school builds", () => {
  it("swaps offensive affixes for the school's, same tier position", () => {
    const frost = schoolGear(data.catalog, GEAR, "frost");
    expect(affixes(frost, 1)).toEqual([
      { id: "vital", value: 45 },
      { id: "of_quickening", value: 22, school: "frost" },
    ]);
    // Weapon: element prefix, then no other legal prefix keeps Brutal;
    // suffixes: the frost proc, then the old affix.
    expect(affixes(frost, 2).map((a) => a.id)).toEqual([
      "icy",
      "brutal",
      "of_frost",
      "of_haste",
    ]);
    expect(affixes(frost, 2)[0]!.value).toBe(16);
    // Hands take no element or spell prefix: unchanged. Uniques and
    // unequipped items too.
    expect(affixes(frost, 3)).toEqual([{ id: "sharp", value: 24 }]);
    expect(frost.items[3]).toBe(GEAR.items[3]);
    expect(frost.items[4]).toBe(GEAR.items[4]);
    // Affixes already in the school's pool stay (no doubles), re-keyed.
    expect(affixes(frost, 6).map((a) => a.id)).toEqual([
      "of_embers",
      "of_frost",
      "icy",
    ]);
    expect(affixes(frost, 7)).toEqual([
      { id: "of_mastery", value: 80, spell: "blizzard" },
    ]);
    const fire = schoolGear(data.catalog, GEAR, "fire");
    expect(affixes(fire, 1)[1]).toEqual({
      id: "of_mastery",
      value: 40,
      spell: "cone_of_fire",
    });
  });

  it("keeps the crit affixes, which land on spells too", () => {
    const ring: SaveGear = {
      items: [
        {
          uid: 1,
          baseId: GEAR_RING,
          rarity: "rare",
          itemLevel: 12,
          affixes: [
            { id: "precise", value: 6 },
            { id: "of_ruin", value: 30 },
          ],
        },
      ],
      equipped: { ring1: 1 },
      nextUid: 2,
    };
    for (const school of ["fire", "frost", "lightning"] as const) {
      expect(affixes(schoolGear(data.catalog, ring, school), 1)).toEqual([
        { id: "precise", value: 6 },
        { id: "of_ruin", value: 30 },
      ]);
    }
  });

  it("puts talent points into the caster tree for the school, legally", () => {
    const save = {
      ranks: {
        grave_touch: 2,
        ossuary: 2,
        choir_initiate: 1,
        cold_hands: 2,
        dirge: 1,
        the_choir: 1,
        sharpened_edge: 3,
        heavy_swing: 2,
        bloodletting: 1,
        ironclad: 3,
        // Station-III picks need Attunement II in their own tree. With Dirge
        // using 13 vigils in Bone Choir, a 20-vigil rebuild cannot also hold
        // this one, while the shallower Blade ranks still fit.
        wide_arc: 1,
      },
      earned: 20,
    };
    const frost = schoolTalents(data.talents, save, "frost");
    expect(frost.ranks.dirge).toBe(1);
    expect(frost.ranks.requiem).toBeUndefined();
    expect(Object.values(frost.ranks).reduce((a, b) => a + b, 0)).toBe(20);
    expect(talentsLegal(data.talents, frost.ranks)).toBe(true);
    const mixed = schoolTalents(data.talents, save, "frost", "save-then-choir");
    expect(mixed.ranks.heavy_swing).toBe(2);
    expect(mixed.ranks.wide_arc).toBeUndefined();
    expect(Object.values(mixed.ranks).reduce((a, b) => a + b, 0)).toBe(20);
    expect(talentsLegal(data.talents, mixed.ranks)).toBe(true);
    // Six vigils fill station I only: station II needs six spent before its
    // first rank, so the cold-hands rank waits for the next vigil.
    const small = schoolTalents(
      data.talents,
      { ranks: { sharpened_edge: 3, heavy_swing: 2, wide_arc: 1 }, earned: 6 },
      "lightning",
    );
    expect(small.ranks).toEqual({
      grave_touch: 2,
      ossuary: 2,
      choir_initiate: 1,
      grave_gift: 1,
    });
    expect(talentsLegal(data.talents, small.ranks)).toBe(true);
    const thirteen = schoolTalents(
      data.talents,
      {
        ranks: {
          sharpened_edge: 3,
          heavy_swing: 2,
          wide_arc: 1,
          steady_aim: 3,
          long_draw: 2,
          grave_touch: 2,
        },
        earned: 13,
      },
      "fire",
    );
    expect(talentsLegal(data.talents, thirteen.ranks)).toBe(true);
    expect(thirteen.ranks.grave_touch).toBe(2);
    expect(Object.values(thirteen.ranks).reduce((a, b) => a + b, 0)).toBe(13);
    expect(talentsLegal(data.talents, { marrow_gift: 1 })).toBe(false);
    expect(
      talentsLegal(data.talents, {
        grave_touch: 2,
        ossuary: 2,
        choir_initiate: 1,
        dirge: 1,
        requiem: 1,
      }),
    ).toBe(false);
  });

  it("spends the full vigil budget on every school talent preset", () => {
    const choirOnly = {
      ranks: {
        grave_touch: 2,
        ossuary: 2,
        choir_initiate: 1,
        cold_hands: 2,
        dirge: 1,
        the_choir: 1,
        grave_gift: 2,
        marrow_gift: 2,
        spirit_caller: 1,
        bone_wall: 3,
        chorus_master: 2,
        gravecall: 1,
      },
      earned: 20,
    };
    for (const preset of SCHOOL_TALENT_PRESET_IDS) {
      const out = schoolTalents(data.talents, choirOnly, "fire", preset);
      expect(Object.values(out.ranks).reduce((a, b) => a + b, 0)).toBe(20);
      expect(talentsLegal(data.talents, out.ranks)).toBe(true);
      if (preset === "requiem-choir") {
        expect(out.ranks.requiem).toBe(1);
        expect(out.ranks.dirge).toBeUndefined();
      } else {
        expect(out.ranks.dirge).toBe(1);
        expect(out.ranks.requiem).toBeUndefined();
      }
    }
  });

  it("updates spell pages so normalizeSave keeps the school bar", () => {
    const save = {
      gear: GEAR,
      talents: { ranks: { grave_touch: 1 }, earned: 1 },
      spellBar: {
        slots: [
          "fire_nova",
          "arc_bomb",
          "lightning_bolt",
          "water_totem",
          "fire_bolt",
          "ice_bolt",
          "heal",
          "flash_heal",
        ],
        autoCastSpellIds: [],
        pages: [
          {
            name: "Ember",
            slots: [
              "fire_nova",
              "heal",
              "arc_bomb",
              "flash_heal",
              "lightning_bolt",
              "water_totem",
              "fire_bolt",
              "",
            ],
            autoCastSpellIds: [
              "fire_nova",
              "heal",
              "arc_bomb",
              "flash_heal",
              "lightning_bolt",
              "water_totem",
              "fire_bolt",
            ],
          },
        ],
        activePage: 0,
      },
    };
    const fire = schoolSave(data.catalog, data.talents, save, "fire");
    const loaded = normalizeSave({
      ...createNewSave(),
      ...fire,
      night: 7,
    } as SaveGame);
    expect(loaded.spellBar.slots).not.toContain("water_totem");
    expect(loaded.spellBar.slots).toContain("cone_of_fire");
    expect(loaded.spellBar.slots.filter(Boolean)).toEqual(
      fire.spellBar.slots.filter(Boolean),
    );
  });

  it("rebuilds the whole save with the school's bar", () => {
    const save = {
      gear: GEAR,
      talents: { ranks: { grave_touch: 1 }, earned: 1 },
      spellBar: {
        slots: [
          "fire_nova",
          "arc_bomb",
          "lightning_bolt",
          "water_totem",
          "fire_bolt",
          "ice_bolt",
          "heal",
          "flash_heal",
        ],
        autoCastSpellIds: [],
      },
    };
    const fire = schoolSave(data.catalog, data.talents, save, "fire");
    expect(fire.spellBar.slots).toEqual([
      "fire_nova",
      "flamestrike",
      "combustion",
      "cone_of_fire",
      "arc_bomb",
      "flash_heal",
      "heal",
      "fire_bolt",
    ]);
    expect(fire.spellBar.autoCastSpellIds).toEqual(fire.spellBar.slots);
    expect(fire.talents.ranks).toEqual({ grave_touch: 1 });
    const short = schoolSave(
      data.catalog,
      data.talents,
      {
        ...save,
        spellBar: {
          slots: ["ice_bolt", "", "", "", "", ""],
          autoCastSpellIds: [],
        },
      },
      "lightning",
    );
    expect(short.spellBar.slots).toHaveLength(6);
  });
});
