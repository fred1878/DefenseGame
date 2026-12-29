import type Phaser from "phaser";
import { createDefaultAutoCastSpellIds } from "../../content/spellBarAutoCast";
import { createDefaultSpellBarSlots } from "../../content/spells";
import type { DataStore, WaveDef } from "../../core/data/DataStore";
import { getDayActivitiesConfig } from "../../content/dayActivitiesConfig";
import type { SaveGame } from "../../core/save/saveTypes";
import type { DefenseLayoutRef } from "../../structures/structureTypes";
import {
  type EndlessRunSelection,
  readDefenseRunMode,
  resolveEndlessRunSelections,
} from "../../core/defenseRunMode";

export type DefenseRunSetup = {
  endless: boolean;
  wavePlanner: boolean;
  reverseSiege: boolean;
  reverseSiegeActivityId: string | null;
  endlessSelections: EndlessRunSelection[] | null;
  endlessInfiniteHp: boolean;
  /** Wave to schedule (campaign night or wave planner); undefined for endless. */
  wave: WaveDef | undefined;
  /** Gold paid for winning (0 for endless / wave planner / no wave data). */
  rewardGold: number;
  /** Structures the run starts with (debug runs use a throw-away full-HP copy). */
  layout: DefenseLayoutRef;
};

function resolveReverseSiegeEncounterId(activityId: string): string {
  const activity = getDayActivitiesConfig().activities.find(
    (row) => row.id === activityId,
  );
  return activity?.defenseEncounterId ?? "";
}

/** Resolve run mode (campaign night, endless, wave planner) at `DefenseScene.create`. */
export function resolveDefenseRunSetup(
  registry: Phaser.Data.DataManager,
  store: DataStore,
  night: number,
): DefenseRunSetup {
  const runMode = readDefenseRunMode(registry);
  if (runMode.kind === "reverseSiege") {
    const encounterId = resolveReverseSiegeEncounterId(runMode.activityId);
    const encounter = store.getDayDefenseEncounter(encounterId);
    if (!encounter?.wave?.groups.length) {
      throw new Error(
        `Reverse siege has no wave for activity ${runMode.activityId}`,
      );
    }
    return {
      endless: false,
      wavePlanner: false,
      reverseSiege: true,
      reverseSiegeActivityId: runMode.activityId,
      endlessSelections: null,
      endlessInfiniteHp: false,
      wave: encounter.wave,
      rewardGold: 0,
      layout: { kind: "base" },
    };
  }
  if (runMode.kind === "endless") {
    return {
      endless: true,
      wavePlanner: false,
      reverseSiege: false,
      reverseSiegeActivityId: null,
      endlessSelections: resolveEndlessRunSelections(runMode.selections),
      endlessInfiniteHp: runMode.infiniteHp === true,
      wave: undefined,
      rewardGold: 0,
      layout: runMode.layout ?? { kind: "base" },
    };
  }
  if (runMode.kind === "wavePlanner") {
    return {
      endless: false,
      wavePlanner: true,
      reverseSiege: false,
      reverseSiegeActivityId: null,
      endlessSelections: null,
      endlessInfiniteHp: false,
      wave: { rewardGold: 0, groups: runMode.groups },
      rewardGold: 0,
      layout: runMode.layout ?? { kind: "base" },
    };
  }
  const wave = store.getWaveForNight(night);
  return {
    endless: false,
    wavePlanner: false,
    reverseSiege: false,
    reverseSiegeActivityId: null,
    endlessSelections: null,
    endlessInfiniteHp: false,
    wave,
    rewardGold: wave?.rewardGold ?? 0,
    layout: { kind: "base" },
  };
}

/** Fill in default spell-bar slots / auto-cast ids on the scene's save copy. */
export function ensureDefenseSaveSpellBar(save: SaveGame): void {
  if (!save.spellBar?.slots?.length) {
    save.spellBar = {
      slots: createDefaultSpellBarSlots(),
      autoCastSpellIds: createDefaultAutoCastSpellIds(),
    };
  }
  if (!save.spellBar.autoCastSpellIds) {
    save.spellBar.autoCastSpellIds = createDefaultAutoCastSpellIds();
  }
}
