import type Phaser from "phaser";
import { structureWorldRect } from "../../structures/structureRuntime";
import type {
  PlacedStructure,
  StructuresConfig,
} from "../../structures/structureTypes";
import { levelStats } from "../../structures/structureTypes";
import {
  applyStructureLook,
  createStructureArt,
  type StructureArt,
} from "../../world/structureArt";
import {
  palisadeLinkMasks,
  wallTileKey,
} from "../../structures/wallConnections";

/** What the art sync reads from the editor and the scene. */
export type StructureArtSync = {
  cfg: StructuresConfig;
  registry: Phaser.Data.DataManager;
  structures: readonly PlacedStructure[];
  movingUid: string | null;
};

/**
 * Bring the structure sprites in line with the save: create the new ones,
 * reposition and relook the live ones, and destroy the ones that are gone.
 */
export function syncStructureArt(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Layer,
  art: Map<string, StructureArt>,
  p: StructureArtSync,
): void {
  // Walls join their standing neighbours, so a moved, sold or newly placed
  // palisade re-derives the masks of the walls around it on the next sync.
  const masks = palisadeLinkMasks(
    p.structures.filter((s) => s.ruined !== true),
  );
  const live = new Set<string>();
  for (const s of p.structures) {
    live.add(s.uid);
    const rect = structureWorldRect(
      p.cfg,
      s.typeId,
      s.tileX,
      s.tileY,
      p.registry,
    );
    const connections = masks.get(wallTileKey(s.tileX, s.tileY)) ?? 0;
    let sprite = art.get(s.uid);
    if (!sprite) {
      sprite = createStructureArt(
        scene,
        rect,
        s.typeId,
        s.level,
        connections,
      ).setDepth(10);
      layer.add(sprite);
      art.set(s.uid, sprite);
    }
    sprite.setPosition(rect.x, rect.y);
    sprite.setAlpha(p.movingUid === s.uid ? 0.45 : 1);
    applyStructureLook(scene, sprite, {
      typeId: s.typeId,
      level: s.level,
      hp: s.hp,
      hpMax: levelStats(p.cfg.types[s.typeId], s.level).hp,
      ruined: s.ruined === true,
      connections,
    });
  }
  for (const [uid, sprite] of art) {
    if (live.has(uid)) continue;
    sprite.destroy();
    art.delete(uid);
  }
}
