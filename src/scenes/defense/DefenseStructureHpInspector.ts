import type Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config/renderDepth";
import { prefersReducedMotion } from "../../core/render/hitFeelSettings";
import { blocksBaseLayerInput } from "../../input/inputModality";
import type { StructureRuntime } from "../../structures/structureRuntime";
import { uiTextStyle } from "../../ui/layout/uiTextStyle";
import { defenseWorldToScreen } from "../../world/defenseCamera";
import type { StructureArt } from "../../world/structureArt";
import type { DefenseScene } from "../DefenseScene";

/** A still press shows the label after this long, and keeps it while held. */
export const STRUCTURE_HP_HOLD_MS = 300;
/** Time the label stays fully visible after the finger lifts. */
const STEADY_MS = 1450;
const FADE_MS = 350;
const PLATE_H = 34;
const GAP = 10;
const MARGIN = 6;
const DEPTH = DEFENSE_RENDER_DEPTH.damageNumber + 1;

type Pointer = Phaser.Input.Pointer;

export type InspectableStructure = {
  runtime: StructureRuntime;
  art: StructureArt;
};

export type StructureHpHost = {
  scene: Phaser.Scene;
  registerWorld: (go: Phaser.GameObjects.GameObject) => void;
  structures: () => readonly InspectableStructure[];
  /** Night over, modal open or a ground spell armed. */
  blocked: () => boolean;
  /** The night is over: remove any visible label. */
  ended: () => boolean;
  overUi: (p: Pointer) => boolean;
  enemyAt: (x: number, y: number) => boolean;
  dragThreshold: number;
};

type Gesture = {
  pointerId: number;
  subject: InspectableStructure;
  x: number;
  y: number;
  start: number;
  shown: boolean;
};

type Label = {
  subject: InspectableStructure;
  held: boolean;
  releasedAt: number;
  text: string;
};

type View = {
  plate: Phaser.GameObjects.Graphics;
  text: Phaser.GameObjects.Text;
};

function standing(s: InspectableStructure): boolean {
  return s.runtime.alive && s.runtime.hp > 0 && s.art.active;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** Dark plate with a gold rim and stepped, pixel-style corners. */
function drawPlate(g: Phaser.GameObjects.Graphics, width: number): void {
  const x = -Math.round(width / 2);
  const y = -PLATE_H / 2;
  g.clear();
  g.fillStyle(0x0b0806, 0.96);
  g.fillRect(x + 1, y - 2, width - 2, PLATE_H + 4);
  g.fillRect(x - 2, y + 1, width + 4, PLATE_H - 2);
  g.fillStyle(0xd8b45c, 1);
  g.fillRect(x + 2, y, width - 4, PLATE_H);
  g.fillRect(x, y + 2, width, PLATE_H - 4);
  g.fillStyle(0x1c140d, 0.96);
  g.fillRect(x + 2, y + 2, width - 4, PLATE_H - 4);
  g.fillStyle(0xd8b45c, 1);
  g.fillRect(-4, PLATE_H / 2, 8, 3);
  g.fillRect(-2, PLATE_H / 2 + 3, 4, 3);
}

/**
 * Tap or hold a player structure at night to read its exact HP.
 * The listeners only observe input: every event still reaches the stick,
 * targeting and spells. One label at a time, driven by post-update frames so
 * it keeps running through a hit-stop freeze.
 */
export class DefenseStructureHpInspector {
  private readonly scene: Phaser.Scene;
  private now = 0;
  private gesture: Gesture | null = null;
  private label: Label | null = null;
  private view: View | null = null;

  constructor(private readonly host: StructureHpHost) {
    this.scene = host.scene;
    const input = this.scene.input;
    input.on("pointerdown", this.down);
    input.on("pointermove", this.move);
    input.on("pointerup", this.up);
    input.on("pointerupoutside", this.cancel);
    input.on("pointercancel", this.cancel);
    const events = this.scene.events;
    events.on("postupdate", this.update);
    events.on("pause", this.clear);
    events.on("sleep", this.clear);
    events.once("shutdown", this.destroy);
    events.once("destroy", this.destroy);
  }

  private readonly down = (p: Pointer): void => {
    if (this.gesture && this.gesture.pointerId !== p.id) return;
    this.gesture = null;
    if (this.host.blocked() || this.host.overUi(p)) return;
    const world = this.scene.cameras.main.getWorldPoint(p.x, p.y);
    let best: InspectableStructure | null = null;
    for (const s of this.host.structures()) {
      if (s.runtime.hpMax <= 0 || !standing(s) || !s.art.visible) continue;
      if (!s.art.getBounds().contains(world.x, world.y)) continue;
      if (!best || s.art.depth > best.art.depth) best = s;
    }
    if (best) {
      this.gesture = {
        pointerId: p.id,
        subject: best,
        x: p.x,
        y: p.y,
        start: this.now,
        shown: false,
      };
    }
  };

  private dragged(g: Gesture, p: Pointer): boolean {
    return Math.hypot(p.x - g.x, p.y - g.y) >= this.host.dragThreshold;
  }

  private readonly move = (p: Pointer): void => {
    const g = this.gesture;
    if (!g || g.pointerId !== p.id || !this.dragged(g, p)) return;
    this.gesture = null;
    // The press became a movement drag: get the label out of the way.
    if (g.shown) this.hide();
  };

  private readonly up = (p: Pointer): void => {
    const g = this.gesture;
    if (!g || g.pointerId !== p.id) return;
    this.gesture = null;
    if (g.shown) {
      this.release();
      return;
    }
    if (
      this.dragged(g, p) ||
      this.host.blocked() ||
      this.host.overUi(p) ||
      !standing(g.subject)
    ) {
      return;
    }
    // A quick tap that focuses an enemy stays an enemy tap. Holding the
    // structure still reads its HP while enemies are attacking it.
    const world = this.scene.cameras.main.getWorldPoint(p.x, p.y);
    if (this.host.enemyAt(world.x, world.y)) return;
    this.show(g.subject, false);
  };

  private readonly cancel = (p: Pointer): void => {
    const g = this.gesture;
    if (!g || g.pointerId !== p.id) return;
    this.gesture = null;
    if (g.shown) this.release();
  };

  private show(subject: InspectableStructure, held: boolean): void {
    if (!this.view) {
      const plate = this.scene.add
        .graphics()
        .setDepth(DEPTH)
        .setName("structure-hp-plate");
      const text = this.scene.add
        .text(
          0,
          0,
          "",
          uiTextStyle(this.scene, {
            fontSize: "22px",
            color: "#fdf6e3",
            align: "center",
          }),
        )
        .setOrigin(0.5, 0.5)
        .setDepth(DEPTH + 0.01)
        .setName("structure-hp-text");
      this.host.registerWorld(plate);
      this.host.registerWorld(text);
      this.view = { plate, text };
    }
    this.label = { subject, held, releasedAt: this.now, text: "" };
    this.render();
  }

  private release(): void {
    // Only a gesture that showed the current label releases it.
    const label = this.label!;
    label.held = false;
    label.releasedAt = this.now;
  }

  private hide(): void {
    this.label = null;
    if (this.view) {
      this.view.plate.setVisible(false);
      this.view.text.setVisible(false);
    }
  }

  private readonly update = (_time: number, delta: number): void => {
    this.now += Math.max(0, delta);
    const g = this.gesture;
    if (g) {
      if (this.host.blocked() || !standing(g.subject)) {
        this.gesture = null;
        if (g.shown) this.release();
      } else if (!g.shown && this.now - g.start >= STRUCTURE_HP_HOLD_MS) {
        g.shown = true;
        this.show(g.subject, true);
      }
    }
    if (this.label) this.render();
  };

  private render(): void {
    const label = this.label!;
    const view = this.view!;
    const s = label.subject;
    const age = this.now - label.releasedAt;
    if (
      !standing(s) ||
      this.host.ended() ||
      (!label.held && age >= STEADY_MS + FADE_MS)
    ) {
      this.hide();
      return;
    }
    let alpha = 1;
    if (!label.held && age >= STEADY_MS) {
      if (prefersReducedMotion()) {
        this.hide();
        return;
      }
      alpha = 1 - (age - STEADY_MS) / FADE_MS;
    }
    const text = `${Math.round(s.runtime.hp)} / ${Math.round(s.runtime.hpMax)}`;
    if (label.text !== text) {
      label.text = text;
      view.text.setText(text);
      drawPlate(view.plate, Math.ceil(view.text.width) + 24);
    }
    const width = Math.ceil(view.text.width) + 24;

    const cam = this.scene.cameras.main;
    const b = s.art.getBounds();
    const anchor = defenseWorldToScreen(cam, b.centerX, b.top);
    const half = width / 2;
    const sx = clamp(
      anchor.x,
      cam.x + MARGIN + half,
      cam.x + cam.width - MARGIN - half,
    );
    let sy = anchor.y - GAP - PLATE_H / 2;
    // Not enough room under the top HUD: show it just below the structure.
    if (sy - PLATE_H / 2 < cam.y + MARGIN) {
      sy = defenseWorldToScreen(cam, b.centerX, b.bottom).y + GAP + PLATE_H / 2;
    }
    sy = clamp(
      sy,
      cam.y + MARGIN + PLATE_H / 2,
      cam.y + cam.height - MARGIN - PLATE_H / 2,
    );
    const onScreen =
      b.bottom >= cam.worldView.y &&
      b.top <= cam.worldView.bottom &&
      b.right >= cam.worldView.x &&
      b.x <= cam.worldView.right;
    const x = Math.round((sx - cam.x) / cam.zoom + cam.scrollX);
    const y = Math.round((sy - cam.y) / cam.zoom + cam.scrollY);
    view.plate.setPosition(x, y).setAlpha(alpha).setVisible(onScreen);
    view.text.setPosition(x, y).setAlpha(alpha).setVisible(onScreen);
  }

  private readonly clear = (): void => {
    this.gesture = null;
    this.hide();
  };

  readonly destroy = (): void => {
    const input = this.scene.input;
    input?.off("pointerdown", this.down);
    input?.off("pointermove", this.move);
    input?.off("pointerup", this.up);
    input?.off("pointerupoutside", this.cancel);
    input?.off("pointercancel", this.cancel);
    const events = this.scene.events;
    events.off("postupdate", this.update);
    events.off("pause", this.clear);
    events.off("sleep", this.clear);
    events.off("shutdown", this.destroy);
    events.off("destroy", this.destroy);
    this.clear();
    if (this.view) {
      this.view.plate.destroy();
      this.view.text.destroy();
      this.view = null;
    }
  };
}

/** Wire the inspector into a Defense night that has player structures. */
export function installStructureHpInspector(
  scene: DefenseScene,
  registerWorld: (go: Phaser.GameObjects.GameObject) => void,
): void {
  const structures = scene.run.structures;
  if (!structures) return;
  const entries = structures.inspectionViews();
  new DefenseStructureHpInspector({
    scene,
    registerWorld,
    structures: () => entries,
    blocked: () =>
      !scene.run.playerCanAct ||
      blocksBaseLayerInput(scene) ||
      scene.run.pendingGroundCast !== null,
    ended: () => !scene.run.playerCanAct,
    overUi: (p) =>
      scene.run.stick.wouldBlockPointer(p) ||
      scene.run.targeting.isPointerOverUi(p),
    enemyAt: (x, y) =>
      scene.run.targeting.findEnemyNearWorldPoint(x, y) !== null,
    dragThreshold: scene.run.stick.getDebugLayout().dragThreshold,
  });
}
