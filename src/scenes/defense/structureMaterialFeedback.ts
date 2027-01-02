import type Phaser from "phaser";
import { getStructuresConfig } from "../../structures/structuresConfig";
import {
  structureWearStage,
  WEAR_STAGE_INDEX,
} from "../../structures/structureWear";
import type {
  StructureDestroyStyle,
  StructureTypeId,
} from "../../structures/structureTypes";
import {
  spawnStructureDestroyFx,
  spawnStructureHitDebris,
} from "../../combat/fx/structureMaterialFx";
import {
  StructureMaterialSfx,
  type StructureSoundEvent,
} from "../../audio/structureMaterialSfx";

export type StructureFeedbackTarget = {
  uid: string;
  typeId: StructureTypeId;
  hpMax: number;
  rect: { x: number; y: number; w: number; h: number };
};

/**
 * Material hit feedback for night structures: debris and a material sound on
 * every hit, a heavier sound when the hit drops a wear stage, and a
 * breaking-apart burst with its own sound when the structure falls. Choices
 * come from `structures.json` -> `materialFeedback` (per `wearMaterial`) and
 * the type's optional `destroyStyle`.
 */
export class StructureMaterialFeedback {
  private readonly sfx: StructureMaterialSfx;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly registerWorld: (go: Phaser.GameObjects.GameObject) => void,
  ) {
    this.sfx = new StructureMaterialSfx(scene);
  }

  private profile(typeId: StructureTypeId) {
    const cfg = getStructuresConfig();
    const material = cfg.types[typeId].wearMaterial ?? "stone";
    return {
      cfg,
      def: cfg.types[typeId],
      profile: cfg.materialFeedback[material],
    };
  }

  /** A hit that removed HP. `destroyed`: this hit felled the structure. */
  onDamaged(
    target: StructureFeedbackTarget,
    hpBefore: number,
    hpAfter: number,
    destroyed: boolean,
  ): void {
    const { cfg, def, profile } = this.profile(target.typeId);
    const { rect } = target;
    // Spray from the upper part of the body, where attackers strike.
    const x = rect.x;
    const y = rect.y - rect.h * 0.1;
    if (destroyed) {
      const style: StructureDestroyStyle = def.destroyStyle ?? profile.destroy;
      spawnStructureDestroyFx(
        this.scene,
        rect.x,
        rect.y,
        style,
        this.registerWorld,
      );
      // The keg keeps its explosion and gets no extra destruction cue.
      if (style !== "none") {
        this.sound(target.uid, profile.sound, "destroy");
      }
      this.sfx.forget(target.uid);
      return;
    }
    spawnStructureHitDebris(
      this.scene,
      target.uid,
      x,
      y,
      profile.debris,
      this.registerWorld,
    );
    const stage = (hp: number) =>
      WEAR_STAGE_INDEX[
        structureWearStage({ hp, hpMax: target.hpMax }, cfg.wearVisuals)
      ];
    const dropped = stage(hpAfter) > stage(hpBefore);
    this.sound(target.uid, profile.sound, dropped ? "stage" : "hit");
  }

  private sound(
    uid: string,
    family: Parameters<StructureMaterialSfx["play"]>[1],
    event: StructureSoundEvent,
  ): void {
    this.sfx.play(uid, family, event);
  }
}
