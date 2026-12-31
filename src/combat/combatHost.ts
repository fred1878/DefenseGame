import type Phaser from "phaser";
import { worldUnit } from "../config/worldScale";
import type { DefenseSpellDirectorHost } from "../scenes/defense/DefenseSpellDirector";

export type { DefenseSpellDirectorHost } from "../scenes/defense/DefenseSpellDirector";

export type CombatFieldBounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

/**
 * Shared host surface for combat scenes. AdventureCombatStage and DefenseRunState
 * both extend this; only map bounds (and a few service hooks in defense) differ.
 * `fieldBounds` is the playfield rect used for blink/totem clamping; `null`
 * means "use the defense field" (the DefenseSpellResolve default).
 */
export abstract class CombatHostBase
  implements Partial<DefenseSpellDirectorHost>
{
  scene: Phaser.Scene;

  wu = (n: number): number => worldUnit(n, this.scene.registry);

  maskWorldObject = (_go: Phaser.GameObjects.GameObject): void => {};

  registerWorldDraw = (_go: Phaser.GameObjects.GameObject): void => {};

  timeNow = (): number => this.scene.time.now;

  delayedCall = (ms: number, fn: () => void): void => {
    this.scene.time.delayedCall(ms, fn);
  };

  fieldBounds: CombatFieldBounds | null;

  constructor(
    scene: Phaser.Scene,
    fieldBounds: CombatFieldBounds | null = null,
  ) {
    this.scene = scene;
    this.fieldBounds = fieldBounds;
  }
}
