import type { DefenseScene } from "../../scenes/DefenseScene";
import { createDefenseSceneE2eHost } from "../../scenes/defense/DefenseSceneE2EHost";
import type { DefenseSceneE2eHost } from "../../scenes/defense/DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "../../scenes/defense/defenseSceneE2eHook";
import type { SaveGame } from "../../core/save/saveTypes";
import { structureWorldRect } from "../../structures/structureRuntime";
import { getStructuresConfig } from "../../structures/structuresConfig";
import { palisadeMaxHp } from "../structuresFixture";
import { seedMathRandom, bootToTown, type TownBoot } from "./townBoot";
import { waitForDefense, tapTown } from "./sceneFlow";

/** A palisade row at tile row 13, leaving the columns in `gaps` open. */
function rowSave(gaps: number[]) {
  return (base: SaveGame): SaveGame => {
    const structures = [];
    for (let x = 0; x < 9; x++) {
      if (gaps.includes(x)) continue;
      structures.push({
        uid: `p${x}`,
        typeId: "palisade" as const,
        tileX: x,
        tileY: 13,
        level: 1,
        hp: palisadeMaxHp(),
      });
    }
    return { ...base, defense: { structures, layouts: [] } };
  };
}

export type BreachNight = {
  boot: TownBoot;
  defense: DefenseScene;
  e2e: DefenseSceneE2eHost;
};

/** Boot a campaign night with a palisade row across the field (and no wave enemies). */
export async function bootBreachNight(gaps: number[]): Promise<BreachNight> {
  registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
  seedMathRandom(5);
  const boot = await bootToTown({ save: rowSave(gaps) });
  tapTown(boot.h, boot.town, "start-night");
  const defense = await waitForDefense(boot.h);
  defense.registry.set("e2eGodMode", true);
  defense.run.spawnPlanComplete = true;
  return { boot, defense, e2e: defense.e2e as DefenseSceneE2eHost };
}

export function endBreachNight(
  b: BreachNight | undefined,
): Promise<void> | undefined {
  registerDefenseSceneE2eHostFactory(null);
  return b?.boot.teardown();
}

/** Spawn an enemy south of the palisade row at tile column `col`. */
export function spawnSouthOf(
  defense: DefenseScene,
  col: number,
  defId: string,
) {
  const at = structureWorldRect(getStructuresConfig(), "palisade", col, 16);
  defense.spawnEnemyAt(at.x, at.y, undefined, defId, 99999);
  const list = defense.run.enemies;
  return list[list.length - 1]!;
}
