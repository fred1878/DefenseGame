import type Phaser from "phaser";
import { SPRITE_DISPLAY } from "../../content/assets";
import { worldDisplayPx } from "../../config/worldScale";
import {
  createAllyNameplate,
  destroyAllyNameplate,
  resetAllyNameplateIconCache,
  updateAllyNameplate,
  type AllyNameplate,
} from "../../ui/hud/allyNameplate";
import { TALENT_ICON_SHEET } from "../../ui/talentPanel/talentIcons";
import type { AllyInstance } from "../../entities/Ally";
import { allyKindDisplayName } from "../../entities/Ally";
import type { DefenseAllies } from "./DefenseAllies";

function allyPlateDisplayName(
  ally: AllyInstance,
  living: AllyInstance[],
): string {
  const base = allyKindDisplayName(ally.kind);
  const peers = living.filter((a) => a.kind === ally.kind);
  if (peers.length < 2) return base;
  const index = peers.findIndex((a) => a.id === ally.id) + 1;
  return `${base} ${index}`;
}

export class DefenseAllyNameplates {
  private plates = new Map<string, AllyNameplate>();
  private listensForIcons = false;

  clear(): void {
    for (const plate of this.plates.values()) destroyAllyNameplate(plate);
    this.plates.clear();
  }

  sync(opts: {
    scene: Phaser.Scene;
    allies: DefenseAllies;
    maskWorldObject?: (go: Phaser.GameObjects.GameObject) => void;
  }): void {
    const { scene, allies, maskWorldObject } = opts;
    this.ensureIconLoadListener(scene);

    const living = allies.livingAllies();
    const liveIds = new Set(living.map((a) => a.id));
    for (const [id, plate] of this.plates) {
      if (!liveIds.has(id)) {
        destroyAllyNameplate(plate);
        this.plates.delete(id);
      }
    }

    const side = worldDisplayPx(SPRITE_DISPLAY.ally, scene.registry);
    for (const ally of living) {
      let plate = this.plates.get(ally.id);
      const displayName = allyPlateDisplayName(ally, living);
      if (!plate) {
        plate = createAllyNameplate(
          scene,
          ally.sprite.x,
          ally.sprite.y,
          displayName,
          side,
        );
        this.plates.set(ally.id, plate);
        maskWorldObject?.(plate.container);
      }
      updateAllyNameplate(
        scene,
        plate,
        ally.sprite.x,
        ally.sprite.y,
        side,
        displayName,
        ally.damageable,
        allies.dispositionFor(ally),
      );
    }
  }

  private ensureIconLoadListener(scene: Phaser.Scene): void {
    if (this.listensForIcons || scene.textures.exists(TALENT_ICON_SHEET.key)) {
      return;
    }
    this.listensForIcons = true;
    scene.textures.once(`addtexture-${TALENT_ICON_SHEET.key}`, () => {
      for (const plate of this.plates.values()) {
        resetAllyNameplateIconCache(plate);
      }
    });
  }
}
