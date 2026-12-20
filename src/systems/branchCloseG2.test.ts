import { describe, expect, it } from "vitest";
import type { DataStore, EnemyDef, WaveDef } from "../core/data/DataStore";
import type { TownBuildingDef } from "../core/data/townBuildingTypes";
import { createNewSave } from "../core/save/GameState";
import { simulatedNightEndHeadline } from "./nightEndMessaging";
import { waveSpawnTotal } from "./WaveSpawner";
import {
  handleTownBuildingTap,
  townBuildingPlateInfo,
  upgradeYard,
} from "./townBuildingMenu";

const grunt = {
  hp: 10,
  speedWu: 40,
  damage: 3,
  behavior: "meleeChaser",
  textureKey: "enemy_grunt",
  displayName: "Grunt",
} as EnemyDef;

describe("G2 system branch edges", () => {
  it("labels a simulated loss that was not quit", () => {
    expect(simulatedNightEndHeadline(false, false)).toBe("Simulation failed");
  });

  it("counts only wave groups whose enemy exists", () => {
    const store = { enemies: { grunt } } as unknown as DataStore;
    const wave = {
      groups: [
        { enemyId: "grunt", count: 2, atMs: 0, intervalMs: 0 },
        { enemyId: "missing", count: 9, atMs: 0, intervalMs: 0 },
      ],
    } as WaveDef;

    expect(waveSpawnTotal(store, wave)).toBe(2);
  });

  it("shows a question mark when an open Yard has no listed cost", () => {
    const store = {
      buildings: {
        yard: { maxLevel: 3, costByLevel: [], effect: "fortifyLevel" },
      },
    } as unknown as DataStore;
    const save = { ...createNewSave(), night: 99, buildings: {} };
    const def: TownBuildingDef = {
      label: "Yard",
      width: 10,
      height: 10,
      opensFortify: true,
      upgradeId: "yard",
    };

    expect(townBuildingPlateInfo(store, save, def).cost).toBe("?g");
  });

  it("opens the Traitwright from its building", () => {
    const store = { buildings: {} } as unknown as DataStore;
    const def: TownBuildingDef = {
      label: "Traitwright's Hall",
      width: 10,
      height: 10,
      opensTraitwright: true,
    };

    expect(townBuildingPlateInfo(store, createNewSave(), def).action).toBe(
      "Traitwright",
    );
    expect(handleTownBuildingTap(store, createNewSave(), def).result.kind).toBe(
      "openTraitwright",
    );
  });

  it("uses the Yard id and a zero level when the def and save omit them", () => {
    const store = {
      buildings: {
        yard: { maxLevel: 3, costByLevel: [10], effect: "fortifyLevel" },
      },
    } as unknown as DataStore;
    const save = { ...createNewSave(), night: 99, gold: 10, buildings: {} };
    const def: TownBuildingDef = {
      label: "Yard",
      width: 10,
      height: 10,
      opensFortify: true,
    };

    const result = handleTownBuildingTap(store, save, def);

    expect(result.result.kind).toBe("upgraded");
    expect(result.save.buildings.yard).toBe(1);
  });

  it("blocks a Yard tap when the building definition is missing", () => {
    const store = { buildings: {} } as unknown as DataStore;
    const save = { ...createNewSave(), night: 99, buildings: {} };
    const def: TownBuildingDef = {
      label: "Yard",
      width: 10,
      height: 10,
      opensFortify: true,
      upgradeId: "yard",
    };

    expect(handleTownBuildingTap(store, save, def).result.kind).toBe("noop");
    expect(upgradeYard(store.buildings, save).result.kind).toBe("blocked");
  });
});
