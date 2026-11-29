import type Phaser from "phaser";

let defenseScenePromise: Promise<void> | null = null;
let debugMenuScenePromise: Promise<void> | null = null;
let endlessSetupScenePromise: Promise<void> | null = null;
let wavePlannerSetupScenePromise: Promise<void> | null = null;
let fortifyScenePromise: Promise<void> | null = null;

export async function ensureDefenseScene(game: Phaser.Game): Promise<void> {
  if (game.scene.getScene("Defense")) return;
  if (!defenseScenePromise) {
    defenseScenePromise = import("../DefenseScene").then(({ DefenseScene }) => {
      game.scene.add("Defense", DefenseScene, false);
    });
  }
  await defenseScenePromise;
}

export async function ensureDebugMenuScene(game: Phaser.Game): Promise<void> {
  if (game.scene.getScene("DebugMenu")) return;
  if (!debugMenuScenePromise) {
    debugMenuScenePromise = import("../DebugMenuScene").then(
      ({ DebugMenuScene }) => {
        game.scene.add("DebugMenu", DebugMenuScene, false);
      },
    );
  }
  await debugMenuScenePromise;
}

export async function ensureEndlessModeSetupScene(
  game: Phaser.Game,
): Promise<void> {
  const key = "TownEndlessSetup";
  if (game.scene.getScene(key)) return;
  if (!endlessSetupScenePromise) {
    endlessSetupScenePromise = import("../EndlessModeSetupScene").then(
      ({ EndlessModeSetupScene }) => {
        game.scene.add(key, EndlessModeSetupScene, false);
      },
    );
  }
  await endlessSetupScenePromise;
}

export async function ensureWavePlannerSetupScene(
  game: Phaser.Game,
): Promise<void> {
  const key = "TownWavePlannerSetup";
  if (game.scene.getScene(key)) return;
  if (!wavePlannerSetupScenePromise) {
    wavePlannerSetupScenePromise = import("../WavePlannerSetupScene").then(
      ({ WavePlannerSetupScene }) => {
        game.scene.add(key, WavePlannerSetupScene, false);
      },
    );
  }
  await wavePlannerSetupScenePromise;
}

export async function ensureFortifyScene(game: Phaser.Game): Promise<void> {
  const key = "TownFortify";
  if (game.scene.getScene(key)) return;
  if (!fortifyScenePromise) {
    fortifyScenePromise = import("../FortifyScene").then(({ FortifyScene }) => {
      game.scene.add(key, FortifyScene, false);
    });
  }
  await fortifyScenePromise;
}

export function resetLazyScenesForTests(): void {
  defenseScenePromise = null;
  debugMenuScenePromise = null;
  endlessSetupScenePromise = null;
  wavePlannerSetupScenePromise = null;
  fortifyScenePromise = null;
}
