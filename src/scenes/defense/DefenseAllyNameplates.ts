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
import type { DefenseAllies } from "./DefenseAllies";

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
      if (!plate) {
        plate = createAllyNameplate(scene, ally.sprite.x, ally.sprite.y, side);
        this.plates.set(ally.id, plate);
        maskWorldObject?.(plate.container);
      }
      updateAllyNameplate(
        scene,
        plate,
        ally.sprite.x,
        ally.sprite.y,
        side,
        ally.damageable,
        allies.dispositionFor(ally),
      );
      if (plate.icon && maskWorldObject && !plate.iconMasked) {
        maskWorldObject(plate.icon);
        plate.iconMasked = true;
      }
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
