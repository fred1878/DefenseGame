import type Phaser from "phaser";
import { SPRITE_DISPLAY } from "../../content/assets";
import { worldDisplayPx } from "../../config/worldScale";
import {
  createAllyNameplate,
  destroyAllyNameplate,
  resetAllyNameplateIconCache,
  updateAllyNameplate,
  type AllyHudDisposition,
  type AllyNameplate,
} from "../../ui/hud/allyNameplate";
import { TALENT_ICON_SHEET } from "../../ui/talentPanel/talentIcons";
import type { AllyInstance } from "../../entities/Ally";
import { allyKindDisplayName } from "../../entities/Ally";
import type { DefenseAllies } from "./DefenseAllies";
import type { DefenseContractAllies } from "./DefenseContractAllies";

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

type PlateEntry = {
  id: string;
  x: number;
  y: number;
  damageable: AllyInstance["damageable"];
  displayName: string;
  disposition: AllyHudDisposition;
};

export class DefenseAllyNameplates {
  private plates = new Map<string, AllyNameplate>();
  private listensForIcons = false;

  clear(): void {
    for (const plate of this.plates.values()) destroyAllyNameplate(plate);
    this.plates.clear();
  }

  sync(opts: {
    scene: Phaser.Scene;
    allies?: DefenseAllies | undefined;
    contractAllies?: DefenseContractAllies | undefined;
    maskWorldObject?: (go: Phaser.GameObjects.GameObject) => void;
  }): void {
    const { scene, allies, contractAllies, maskWorldObject } = opts;
    this.ensureIconLoadListener(scene);

    const choir = allies?.livingAllies() ?? [];
    const contracts = contractAllies?.livingAllies() ?? [];
    const entries: PlateEntry[] = [
      ...choir.map((ally) => ({
        id: ally.id,
        x: ally.sprite.x,
        y: ally.sprite.y,
        damageable: ally.damageable,
        displayName: allyPlateDisplayName(ally, choir),
        disposition: allies!.dispositionFor(ally),
      })),
      ...contracts.map((ally) => ({
        id: ally.id,
        x: ally.sprite.x,
        y: ally.sprite.y,
        damageable: ally.damageable,
        displayName: ally.displayName,
        disposition: contractAllies!.dispositionFor(ally),
      })),
    ];
    const liveIds = new Set(entries.map((entry) => entry.id));
    for (const [id, plate] of this.plates) {
      if (!liveIds.has(id)) {
        destroyAllyNameplate(plate);
        this.plates.delete(id);
      }
    }

    const side = worldDisplayPx(SPRITE_DISPLAY.ally, scene.registry);
    for (const entry of entries) {
      let plate = this.plates.get(entry.id);
      if (!plate) {
        plate = createAllyNameplate(
          scene,
          entry.x,
          entry.y,
          entry.displayName,
          side,
        );
        this.plates.set(entry.id, plate);
        maskWorldObject?.(plate.container);
      }
      updateAllyNameplate(
        scene,
        plate,
        entry.x,
        entry.y,
        side,
        entry.displayName,
        entry.damageable,
        entry.disposition,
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
