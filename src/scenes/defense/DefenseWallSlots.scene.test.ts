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
import { wallDefenseSlotDepth } from "./WallDefenseSlots";

const MAPS = [
  "night-road",
  "night-field",
  "night-crossroads",
  "night-plaza",
] as const;

const SPRITE_PREFIXES = [
  "wallSentry_",
  "pitchSpout_",
  "wallScorpion_",
  "wardStone_",
  "witchfireBrazier_",
  "rallyingCry_",
  "beaconFlare_",
];

/**
 * Every shipped map boots a real night at wall level 10 and must show the
 * wall-defense sprites on its wall band, at the band's depth for that side,
 * with no drawn marker Graphics left behind.
 */
describe("wall defense slots (real Phaser)", () => {
  afterAll(() => registerDefenseSceneE2eHostFactory(null));

  it.each(MAPS)(
    "shows wall defense sprites on %s",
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
        const named = layer.list.filter(
          (
            go: Phaser.GameObjects.GameObject,
          ): go is Phaser.GameObjects.Sprite =>
            go instanceof Phaser.GameObjects.Sprite &&
            SPRITE_PREFIXES.some((prefix) => go.name.startsWith(prefix)),
        );
        for (const prefix of SPRITE_PREFIXES) {
          expect(
            named.some((sprite: Phaser.GameObjects.Sprite) =>
              sprite.name.startsWith(prefix),
            ),
            prefix,
          ).toBe(true);
        }
        const markers = layer.list.filter(
          (go: Phaser.GameObjects.GameObject) =>
            go instanceof Phaser.GameObjects.Graphics &&
            go.name === "wallDefenseMarkers",
        );
        expect(markers).toHaveLength(0);

        const south = defenseWallFieldSign() < 0;
        const depth = wallDefenseSlotDepth(south);
        expect(named[0]!.depth).toBeCloseTo(depth);

        const pieces = wallBandPieces(defense);
        expect(pieces.length).toBeGreaterThan(0);
        for (const piece of pieces) {
          expect(depth).toBeGreaterThan(piece.depth);
        }
        const heroDepth = defense.run.player.sprite.depth;
        if (south) {
          expect(depth).toBeGreaterThan(heroDepth);
          expect(depth).toBeGreaterThan(DEFENSE_RENDER_DEPTH.playerCombatFx);
        } else {
          expect(depth).toBeLessThan(heroDepth);
        }

        const band = defenseWallBandLayout(defense.registry);
        expect(band.width).toBeGreaterThan(0);
      } finally {
        await boot.teardown();
      }
    },
    120_000,
  );
});
