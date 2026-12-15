import Phaser from "phaser";
import { WALL_BAND_TEXTURE, WALL_GATE_SETS } from "../../content/assets";
import type { DefenseScene } from "../../scenes/DefenseScene";
import { DEFENSE_WORLD_LAYER_REGISTRY_KEY } from "../../world/defenseWorldAddHook";

const WALL_KEYS = new Set<string>([
  WALL_BAND_TEXTURE.stone,
  WALL_BAND_TEXTURE.stoneB,
  ...Object.values(WALL_GATE_SETS.wall_gate_night),
]);

/** Wall band pieces the scene drew: stone segments and gate sections. */
export function wallBandPieces(
  defense: DefenseScene,
): Phaser.GameObjects.Image[] {
  const layer = defense.registry.get(DEFENSE_WORLD_LAYER_REGISTRY_KEY) as
    | Phaser.GameObjects.Layer
    | undefined;
  const pieces = (layer?.list ?? []) as Phaser.GameObjects.GameObject[];
  return pieces.filter(
    (go): go is Phaser.GameObjects.Image =>
      go instanceof Phaser.GameObjects.Image && WALL_KEYS.has(go.texture.key),
  );
}
