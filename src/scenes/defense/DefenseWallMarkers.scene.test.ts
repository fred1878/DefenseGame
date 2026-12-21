import { afterAll, describe, expect, it } from "vitest";
import Phaser from "phaser";
import type { DefenseScene } from "../DefenseScene";
import { createDefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";
import { bootToTown, seedMathRandom } from "../../test/scene/townBoot";
import { startNightFromTown } from "../../test/scene/sceneFlow";
import { DEFENSE_WORLD_LAYER_REGISTRY_KEY } from "../../world/defenseWorldAddHook";
import {
  defenseWallBandLayout,
  defenseWallFieldSign,
} from "../../config/defense";
import { DEFENSE_RENDER_DEPTH } from "../../config/renderDepth";
import { wallBandPieces } from "../../test/scene/wallBandPieces";
import { resetGameAssetLoaderForTests } from "../loading/GameAssetLoader";
import {
  WALL_DEFENSE_MARKERS_NAME,
  wallDefenseMarkerDepth,
} from "./WallDefenseMarkers";

const MAPS = [
  "night-road",
  "night-field",
  "night-crossroads",
  "night-plaza",
] as const;

/**
 * Every shipped map boots a real night at wall level 10 and must draw the
 * wall-defense markers on its wall band, at the band's depth for that side.
 */
describe("wall defense markers (real Phaser)", () => {
  afterAll(() => registerDefenseSceneE2eHostFactory(null));

  it.each(MAPS)(
    "draws wall defense markers on %s",
    async (mapId) => {
      window.history.replaceState({}, "", `/?e2e=1&map=${mapId}`);
      resetGameAssetLoaderForTests();
      registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
      seedMathRandom(5);
      const boot = await bootToTown({
        save: (save) => ({
          ...save,
          buildings: { ...save.buildings, wall: 10 },
        }),
      });
      try {
        const defense: DefenseScene = await startNightFromTown(
          boot.h,
          boot.town,
        );
        defense.registry.set("e2eGodMode", true);
        const layer = defense.registry.get(
          DEFENSE_WORLD_LAYER_REGISTRY_KEY,
        ) as Phaser.GameObjects.Layer;
        const markers = layer.list.filter(
          (
            go: Phaser.GameObjects.GameObject,
          ): go is Phaser.GameObjects.Graphics =>
            go instanceof Phaser.GameObjects.Graphics &&
            go.name === WALL_DEFENSE_MARKERS_NAME,
        );
        expect(markers).toHaveLength(1);
        const marker = markers[0]!;
        const south = defenseWallFieldSign() < 0;
        expect(marker.depth).toBeCloseTo(wallDefenseMarkerDepth(south));

        const pieces = wallBandPieces(defense);
        expect(pieces.length).toBeGreaterThan(0);
        for (const piece of pieces) {
          expect(marker.depth).toBeGreaterThan(piece.depth);
        }
        const heroDepth = defense.run.player.sprite.depth;
        if (south) {
          expect(marker.depth).toBeGreaterThan(heroDepth);
          expect(marker.depth).toBeGreaterThan(
            DEFENSE_RENDER_DEPTH.playerCombatFx,
          );
        } else {
          expect(marker.depth).toBeLessThan(heroDepth);
        }

        const band = defenseWallBandLayout(defense.registry);
        expect(band.width).toBeGreaterThan(0);
        const commandBuffer = (
          marker as unknown as { commandBuffer?: unknown[] }
        ).commandBuffer;
        expect(commandBuffer?.length ?? 0).toBeGreaterThan(0);
      } finally {
        await boot.teardown();
      }
    },
    120_000,
  );
});
