import { describe, expect, it } from "vitest";
import { debugEconomyPolicy } from "../debug/debugEconomy";
import { DataStore } from "../core/data/DataStore";
import type { TownBuildingDef } from "../core/data/townBuildingTypes";
import { createNewSave } from "../core/save/GameState";
import {
  buildingUpgradeCost,
  handleTownBuildingTap,
  townBuildingPlateInfo,
  upgradeShop,
  upgradeWall,
  upgradeYard,
} from "./townBuildingMenu";
import { getStructuresConfig } from "../structures/structuresConfig";
import { useTuning } from "../test/tuningFixture";

// Wall HP maths below is written for a 100 HP base and +50 per level.
useTuning("gameplay", { wall: { baseHp: 100, hpPerLevel: 50 } });

describe("townBuildingMenu", () => {
  const store = new DataStore();
  store.buildings = {
    wall: {
      maxLevel: 5,
      costByLevel: [50, 80],
      effect: "wallHpMax",
    },
  };

  it("wave planner building opens panel on tap", () => {
    const def: TownBuildingDef = {
      label: "Plague Clinic",
      width: 96,
      height: 96,
      opensWavePlanner: true,
    };
    expect(townBuildingPlateInfo(store, createNewSave(), def).action).toBe(
      "Wave plan",
    );
    const { result } = handleTownBuildingTap(store, createNewSave(), def);
    expect(result.kind).toBe("openWavePlanner");
  });

  it("save menu building opens panel on tap", () => {
    const def: TownBuildingDef = {
      label: "Daylit Market",
      width: 112,
      height: 72,
      opensSaveMenu: true,
    };
    expect(townBuildingPlateInfo(store, createNewSave(), def).action).toBe(
      "Save",
    );
    const { result } = handleTownBuildingTap(store, createNewSave(), def);
    expect(result.kind).toBe("openSaveMenu");
  });

  it("endless training building opens panel on tap", () => {
    const def: TownBuildingDef = {
      label: "Haunted Well",
      width: 80,
      height: 80,
      opensEndlessMode: true,
    };
    expect(townBuildingPlateInfo(store, createNewSave(), def).action).toBe(
      "Endless",
    );
    const { result } = handleTownBuildingTap(store, createNewSave(), def);
    expect(result.kind).toBe("openEndlessMode");
  });

  it("uses an honest plate action when no upgrade hook", () => {
    const def: TownBuildingDef = {
      label: "Haunted Well",
      width: 80,
      height: 80,
    };
    expect(townBuildingPlateInfo(store, createNewSave(), def)).toEqual({
      name: "Haunted Well",
      action: "Not available yet",
    });
  });

  it("tap without upgradeId is a noop", () => {
    const def: TownBuildingDef = {
      label: "Gallows Square",
      width: 112,
      height: 72,
    };
    const { result } = handleTownBuildingTap(store, createNewSave(), def);
    expect(result.kind).toBe("noop");
  });

  it("opens the wall upgrade panel on tap and buys only through upgradeWall", () => {
    const def: TownBuildingDef = {
      label: "Town Wall",
      width: 128,
      height: 56,
      upgradeId: "wall",
    };
    const save = createNewSave();
    save.gold = 200;
    const tapped = handleTownBuildingTap(store, save, def);
    expect(tapped.result).toEqual({ kind: "openWallUpgrade", message: "" });
    expect(tapped.save.gold).toBe(200);
    expect(tapped.save.buildings.wall ?? 0).toBe(0);
    const { save: next, result } = upgradeWall(store.buildings, save);
    expect(result.kind).toBe("upgraded");
    expect(next.buildings.wall).toBe(1);
    expect(next.gold).toBe(150);
    expect(next.townWallHpMax).toBe(150);
    expect(next.townWallHp).toBe(150);
  });

  it("raises current wall HP by the same delta as max on upgrade", () => {
    const save = createNewSave();
    save.gold = 500;
    save.townWallHp = 70;
    save.townWallHpMax = 100;
    const { save: next } = upgradeWall(store.buildings, save);
    expect(next.townWallHpMax).toBe(150);
    expect(next.townWallHp).toBe(120);
  });

  it("shop buildings open the trader or blacksmith", () => {
    for (const shop of ["trader", "blacksmith"] as const) {
      const def: TownBuildingDef = {
        label: "Shop",
        width: 10,
        height: 10,
        opensShop: shop,
      };
      expect(townBuildingPlateInfo(store, createNewSave(), def).action).toBe(
        shop === "trader" ? "Trader" : "Blacksmith",
      );
      const { result } = handleTownBuildingTap(store, createNewSave(), def);
      expect(result).toEqual({ kind: "openShop", shop, message: "" });
    }
  });

  it("shows wall level and max on the beacon plate", () => {
    const save = createNewSave();
    save.gold = 40;
    const wallDef: TownBuildingDef = {
      label: "Witchlight Beacon",
      width: 80,
      height: 112,
      upgradeId: "wall",
    };
    expect(townBuildingPlateInfo(store, save, wallDef)).toEqual({
      name: "Witchlight Beacon",
      action: "Wall",
      level: 0,
      maxLevel: 5,
      upgradeReady: false,
    });
  });

  it("spell bar building shows its plate action and opens spell bar on tap", () => {
    const def: TownBuildingDef = {
      label: "Daylit Beacon",
      width: 80,
      height: 112,
      opensSpellBar: true,
    };
    expect(townBuildingPlateInfo(store, createNewSave(), def).action).toBe(
      "Spells",
    );
    const { result } = handleTownBuildingTap(store, createNewSave(), def);
    expect(result.kind).toBe("openSpellBar");
  });

  it("Gallows opens the day planner on a calendar day and starts night on night 1", () => {
    const def: TownBuildingDef = {
      label: "Gallows Square",
      width: 96,
      height: 56,
      opensDayPlanner: true,
    };
    const fresh = createNewSave();
    expect("day" in fresh).toBe(false);
    expect(townBuildingPlateInfo(store, fresh, def).action).toBe("Plan day");
    expect(handleTownBuildingTap(store, fresh, def).result.kind).toBe(
      "startNight",
    );
    const day = { ...fresh, day: { segment: "morning" as const, spent: [] } };
    const { result } = handleTownBuildingTap(store, day, def);
    expect(result.kind).toBe("openDayPlanner");
  });

  it("start night building returns startNight tap result", () => {
    const def: TownBuildingDef = {
      label: "Gallows Square",
      width: 112,
      height: 72,
      startsNight: true,
    };
    expect(townBuildingPlateInfo(store, createNewSave(), def).action).toBe(
      "Start night",
    );
    const { result } = handleTownBuildingTap(store, createNewSave(), def);
    expect(result.kind).toBe("startNight");
  });

  it("spends heartwood to raise the wall cap once the wall is at its cap", () => {
    const def: TownBuildingDef = {
      label: "Witchlight Beacon",
      width: 80,
      height: 112,
      upgradeId: "wall",
    };
    const save = {
      ...createNewSave(),
      gold: 200,
      buildings: { ...createNewSave().buildings, wall: 5 },
      materials: { heartwood: 1 },
    };
    const plate = townBuildingPlateInfo(store, save, def);
    expect(plate.action).toBe("Raise cap");
    expect(plate.maxLevel).toBe(5);
    expect(plate.upgradeReady).toBe(true);
    const opened = handleTownBuildingTap(store, save, def);
    expect(opened.result.kind).toBe("openWallUpgrade");
    const { save: next, result } = upgradeWall(store.buildings, save);
    expect(result.kind).toBe("capRaised");
    expect(result.message).toContain("heartwood");
    expect(next.materials?.heartwood).toBe(0);
    expect(next.gold).toBe(200);
    expect(townBuildingPlateInfo(store, next, def).maxLevel).toBe(6);
    expect(townBuildingPlateInfo(store, next, def).action).toBe("Wall");
    // The raised cap is usable: the next wall level costs above the table.
    expect(townBuildingPlateInfo(store, next, def).upgradeReady).toBe(true);
    const bought = upgradeWall(store.buildings, next);
    expect(bought.result.kind).toBe("upgraded");
    expect(bought.save.buildings.wall).toBe(6);
    expect(bought.save.gold).toBe(0);
  });

  it("prices levels above the authored cost table", () => {
    expect(buildingUpgradeCost([50, 80], 0)).toBe(50);
    expect(buildingUpgradeCost([50, 80], 2)).toBe(110);
    expect(buildingUpgradeCost([50], 1)).toBe(51);
    expect(buildingUpgradeCost([], 0)).toBeUndefined();
    const sparse = [50, 80];
    sparse.length = 3;
    expect(buildingUpgradeCost(sparse, 2)).toBeUndefined();
  });

  it("blocks upgrade when gold is insufficient", () => {
    const def: TownBuildingDef = {
      label: "Witchlight Beacon",
      width: 80,
      height: 112,
      upgradeId: "wall",
    };
    const save = createNewSave();
    save.gold = 10;
    expect(handleTownBuildingTap(store, save, def).result.kind).toBe(
      "openWallUpgrade",
    );
    const { result } = upgradeWall(store.buildings, save);
    expect(result.kind).toBe("blocked");
    expect(result.message).toContain("Need 50g");
  });

  it("allows upgrade when debug infinite gold is on", () => {
    const save = createNewSave();
    save.gold = 10;
    const storeReg: Record<string, unknown> = { debugInfiniteGold: true };
    const registry = {
      get: (k: string) => storeReg[k],
      set: (k: string, v: unknown) => {
        storeReg[k] = v;
      },
    } as Phaser.Data.DataManager;
    const { result, save: next } = upgradeWall(
      store.buildings,
      save,
      debugEconomyPolicy(registry),
    );
    expect(result.kind).toBe("upgraded");
    expect(next.gold).toBe(10);
  });

  it("covers max-level, missing hook, and generic upgrade copy", () => {
    store.buildings.workshop = {
      maxLevel: 1,
      costByLevel: [25],
      effect: "customBoost",
    };
    const save = createNewSave();
    const missingHook: TownBuildingDef = {
      label: "Ruins",
      width: 40,
      height: 40,
      upgradeId: "missing",
    };
    expect(townBuildingPlateInfo(store, save, missingHook)).toEqual({
      name: "Ruins",
      action: "Upgrade",
    });
    expect(handleTownBuildingTap(store, save, missingHook).result.kind).toBe(
      "noop",
    );

    const wallDef: TownBuildingDef = {
      label: "Wall",
      width: 10,
      height: 10,
      upgradeId: "wall",
    };
    save.buildings.wall = 5;
    expect(townBuildingPlateInfo(store, save, wallDef)).toMatchObject({
      level: 5,
      maxLevel: 5,
      upgradeReady: false,
    });

    const shopDef: TownBuildingDef = {
      label: "Workshop",
      width: 10,
      height: 10,
      upgradeId: "workshop",
    };
    expect(townBuildingPlateInfo(store, save, shopDef)).toMatchObject({
      action: "Upgrade",
      level: 0,
      maxLevel: 1,
      upgradeReady: false,
    });
    save.buildings.workshop = 1;
    expect(townBuildingPlateInfo(store, save, shopDef)).toMatchObject({
      level: 1,
      maxLevel: 1,
      upgradeReady: false,
    });
    expect(handleTownBuildingTap(store, save, shopDef).result.kind).toBe(
      "blocked",
    );

    store.buildings.workshop = {
      maxLevel: 3,
      costByLevel: [25],
      effect: "customBoost",
    };
    save.buildings.workshop = 1;
    expect(townBuildingPlateInfo(store, save, shopDef)).toMatchObject({
      level: 1,
      maxLevel: 3,
      upgradeReady: false,
    });
    expect(handleTownBuildingTap(store, save, shopDef).result.message).toBe(
      "Upgrade unavailable",
    );

    store.buildings.workshop = {
      maxLevel: 3,
      costByLevel: [25, 40],
      effect: "customBoost",
    };
    save.gold = 40;
    save.buildings.workshop = 1;
    const upgraded = handleTownBuildingTap(store, save, shopDef);
    expect(upgraded.result.kind).toBe("upgraded");
    expect(upgraded.result.message).toBe("Upgraded to L2");

    expect(handleTownBuildingTap(store, save, wallDef).result.kind).toBe(
      "openWallUpgrade",
    );
    expect(upgradeWall(store.buildings, save).result.kind).toBe("blocked");
  });

  it("refuses a wall purchase without wall building data", () => {
    expect(upgradeWall({}, createNewSave()).result).toEqual({
      kind: "blocked",
      message: "Upgrade unavailable",
    });
  });

  it("treats missing upgrade levels as zero", () => {
    store.buildings.training = {
      maxLevel: 2,
      costByLevel: [15, 30],
      effect: "luck",
    };
    const def: TownBuildingDef = {
      label: "Yard",
      width: 10,
      height: 10,
      upgradeId: "training",
    };
    const save = createNewSave();
    save.gold = 20;
    expect(townBuildingPlateInfo(store, save, def).upgradeReady).toBe(true);
    const { result, save: next } = handleTownBuildingTap(store, save, def);
    expect(result.kind).toBe("upgraded");
    expect(result.message).toBe("Upgraded to L1");
    expect(next.buildings.training).toBe(1);

    const wall = store.buildings.wall!;
    const wallCosts = wall.costByLevel;
    wall.costByLevel = [];
    const wallDef: TownBuildingDef = {
      label: "Wall",
      width: 10,
      height: 10,
      upgradeId: "wall",
    };
    save.buildings.wall = 0;
    expect(townBuildingPlateInfo(store, save, wallDef).upgradeReady).toBe(
      false,
    );
    wall.costByLevel = wallCosts;
  });
});

describe("townBuildingPlateInfo upgrade levels", () => {
  it("shows maxed generic upgrades without an upgrade arrow", () => {
    const menuStore = new DataStore();
    menuStore.buildings = {
      market: {
        maxLevel: 1,
        costByLevel: [10],
        effect: "playerDamage",
      },
      shrine: {
        maxLevel: 1,
        costByLevel: [10],
        effect: "luck",
      },
    };
    const market: TownBuildingDef = {
      label: "Market",
      width: 80,
      height: 80,
      upgradeId: "market",
    };
    const shrine: TownBuildingDef = {
      label: "Shrine",
      width: 80,
      height: 80,
      upgradeId: "shrine",
    };
    const save = createNewSave();
    save.buildings.market = 1;
    save.buildings.shrine = 1;
    expect(townBuildingPlateInfo(menuStore, save, market)).toMatchObject({
      level: 1,
      maxLevel: 1,
      upgradeReady: false,
    });
    expect(townBuildingPlateInfo(menuStore, save, shrine)).toMatchObject({
      level: 1,
      maxLevel: 1,
      upgradeReady: false,
    });
  });
});

describe("shop upgrades", () => {
  const buildings = {
    trader: { maxLevel: 2, costByLevel: [90, 160], effect: "shopLevel" },
  };

  it("buys a shop level, clears that shop's stock and shows it on the plate", () => {
    const save = createNewSave();
    save.gold = 100;
    save.shops = { trader: [], blacksmith: [] };
    const r = upgradeShop(buildings, save, "trader");
    expect(r.result).toEqual({ kind: "upgraded", message: "Upgraded to L1" });
    expect(r.save.gold).toBe(10);
    expect(r.save.buildings.trader).toBe(1);
    expect(r.save.shops).toEqual({ trader: null, blacksmith: [] });
    const store = new DataStore();
    const def: TownBuildingDef = {
      label: "Night Market",
      width: 112,
      height: 72,
      opensShop: "trader",
    };
    expect(townBuildingPlateInfo(store, r.save, def)).toEqual({
      name: "Night Market",
      action: "Trader",
    });
    expect(upgradeShop(buildings, r.save, "trader").result.message).toBe(
      "Need 160g (have 10g)",
    );
    r.save.buildings.trader = 2;
    expect(upgradeShop(buildings, r.save, "trader").result.message).toBe(
      "Shop — max level",
    );
    expect(upgradeShop(buildings, save, "blacksmith").result).toEqual({
      kind: "blocked",
      message: "Upgrade unavailable",
    });
  });

  describe("Gravewright's Yard", () => {
    const yardDef: TownBuildingDef = {
      label: "Gravewright's Yard",
      width: 64,
      height: 64,
      opensFortify: true,
      upgradeId: "yard",
    };
    const yardStore = new DataStore();
    yardStore.buildings = {
      yard: { maxLevel: 3, costByLevel: [30, 90, 180], effect: "fortifyLevel" },
    };
    const unlock = getStructuresConfig().yardUnlockNight;
    const at = (night: number, gold: number, yard = 0) => ({
      ...createNewSave(),
      night,
      gold,
      buildings: { yard },
    });

    it("is a locked plate before the unlock night and blocks the tap", () => {
      const save = at(unlock - 1, 500);
      const plate = townBuildingPlateInfo(yardStore, save, yardDef);
      expect(plate.locked).toBe(true);
      const { result } = handleTownBuildingTap(yardStore, save, yardDef);
      expect(result.kind).toBe("blocked");
    });

    it("builds level 1 for the listed price once unlocked", () => {
      const save = at(unlock, 100);
      const plate = townBuildingPlateInfo(yardStore, save, yardDef);
      expect(plate.action).toBe("Build");
      expect(plate.cost).toBe("30g");
      // The unlock night ends the locked look: the plot is a normal Build plate.
      expect(plate.locked).toBeUndefined();
      const { save: next, result } = handleTownBuildingTap(
        yardStore,
        save,
        yardDef,
      );
      expect(result.kind).toBe("upgraded");
      expect(next.gold).toBe(70);
      expect(next.buildings.yard).toBe(1);
    });

    it("cannot be built without the gold", () => {
      const { save: next, result } = handleTownBuildingTap(
        yardStore,
        at(unlock, 10),
        yardDef,
      );
      expect(result.kind).toBe("blocked");
      expect(next.buildings.yard).toBe(0);
    });

    it("opens Fortify once built and shows level pips", () => {
      const save = at(unlock, 0, 1);
      const plate = townBuildingPlateInfo(yardStore, save, yardDef);
      expect(plate.action).toBe("Fortify");
      expect(plate.locked).toBeUndefined();
      expect(plate.level).toBe(1);
      expect(plate.maxLevel).toBe(3);
      const { result } = handleTownBuildingTap(yardStore, save, yardDef);
      expect(result.kind).toBe("openFortify");
    });

    it("upgradeYard buys the next level and stops at the max", () => {
      let save = at(unlock, 1000, 1);
      const a = upgradeYard(yardStore.buildings, save);
      expect(a.result.kind).toBe("upgraded");
      expect(a.save.buildings.yard).toBe(2);
      expect(a.save.gold).toBe(1000 - 90);
      save = { ...a.save, buildings: { yard: 3 } };
      expect(upgradeYard(yardStore.buildings, save).result.kind).toBe(
        "blocked",
      );
    });
  });
});
