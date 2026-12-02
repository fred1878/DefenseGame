import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import { DEFENSE_UI_DEPTH } from "../../config/renderDepth";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { uiTextStyle } from "../../ui/layout/uiTextStyle";

/**
 * Survivor's moment-to-moment feedback in the defense scene: the floating
 * callouts (a wind firing, Nine Lives eating a hit, a turned crit, a rebuke
 * wave), the "saved" screen beat and Hold the Line's planted ring.
 *
 * Everything is driven from `update(now)` rather than tweens, so the timings
 * are deterministic and the module can be exercised with the test scene fakes.
 */
type ActiveCallout = {
  text: Phaser.GameObjects.Text;
  startedAt: number;
  startY: number;
};

/** How long a callout lives, in ms. */
const CALLOUT_MS = 900;
const RISE_PX = 26;
/** The saved beat: the edge fades faster than the wash it accompanies. */
const EDGE_BEAT_MS = 420;
const WASH_BEAT_MS = 520;
const EDGE_PEAK = 0.9;
const WASH_PEAK = 0.5;
/** A quick rise then a long fall, clamped to 0…1. */
const beatPulse = (t: number) =>
  Math.max(0, t < 0.25 ? t / 0.25 : 1 - (t - 0.25) / 0.75);

export class TalentHudFx {
  private readonly ring: Phaser.GameObjects.Graphics;
  private readonly edge: Phaser.GameObjects.Rectangle;
  private readonly wash: Phaser.GameObjects.Rectangle;
  private readonly callouts: ActiveCallout[] = [];
  private readonly pool: Phaser.GameObjects.Text[] = [];
  private readonly scene: Phaser.Scene;
  private readonly registerWorld:
    | ((go: Phaser.GameObjects.GameObject) => void)
    | undefined;
  private ringKey = "";
  /** When the saved beat started; null while it is not running. */
  private beatAt: number | null = null;

  /**
   * `registerUi` pins the two full-screen beat layers to the UI camera. The
   * ring and the callouts are world-space and stay on the scene's world layer.
   */
  constructor(
    scene: Phaser.Scene,
    registerUi?: (go: Phaser.GameObjects.GameObject) => void,
    registerWorld?: (go: Phaser.GameObjects.GameObject) => void,
  ) {
    this.scene = scene;
    this.registerWorld = registerWorld;
    this.ring = scene.add
      .graphics()
      .setDepth(DEFENSE_RENDER_DEPTH.damageNumber - 1)
      .setScrollFactor(1);
    const w = scene.scale.width;
    const h = scene.scale.height;
    this.edge = scene.add
      .rectangle(w / 2, h / 2, w, h, 0x000000, 0)
      .setStrokeStyle(scaleUiX(10), 0xa8d8ff, 1)
      .setScrollFactor(0)
      .setDepth(DEFENSE_UI_DEPTH.hud + 1)
      .setAlpha(0);
    // A grey wash over the whole screen with SATURATION blending pulls the
    // colour out of what is behind it: the "saved" beat desaturates the frame
    // while the edge pulse lands.
    this.wash = scene.add
      .rectangle(w / 2, h / 2, w, h, 0x808080, 1)
      .setScrollFactor(0)
      .setDepth(DEFENSE_UI_DEPTH.hud)
      .setAlpha(0);
    registerUi?.(this.edge);
    registerUi?.(this.wash);
    // The ring and the callouts live in world coordinates, so pin them to the
    // world layer explicitly instead of relying on the scene's add hook.
    this.registerWorld?.(this.ring);
    const blend = (Phaser.BlendModes as unknown as Record<string, number>)
      .SATURATION;
    if (typeof blend === "number") {
      this.wash.setBlendMode(blend as unknown as Phaser.BlendModes);
    }
  }

  /** Floating text above a world point (the player, usually). */
  showCallout(
    x: number,
    y: number,
    text: string,
    color: string,
    now: number,
  ): void {
    const label = this.pool.pop() ?? this.makeText();
    label
      .setText(text)
      .setColor(color)
      .setPosition(x, y)
      .setAlpha(1)
      .setScale(1)
      .setVisible(true);
    this.callouts.push({ text: label, startedAt: now, startY: y });
  }

  /** The Nine Lives save: a cold edge pulse plus a desaturating wash. */
  savedBeat(now: number): void {
    this.beatAt = now;
  }

  /** Per frame: advance callouts and the saved beat, then redraw the ring. */
  update(
    now: number,
    player: { x: number; y: number } | null,
    hold: number | null,
  ): void {
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i]!;
      const t = (now - c.startedAt) / CALLOUT_MS;
      if (t >= 1) {
        c.text.setVisible(false);
        this.pool.push(c.text);
        this.callouts.splice(i, 1);
        continue;
      }
      c.text.setPosition(c.text.x, c.startY - RISE_PX * t);
      c.text.setAlpha(Math.max(0, 1 - t * t));
    }
    this.updateBeat(now);
    this.drawRing(player, hold);
  }

  private updateBeat(now: number): void {
    if (this.beatAt === null) return;
    const t = now - this.beatAt;
    this.edge.setAlpha(EDGE_PEAK * beatPulse(t / EDGE_BEAT_MS));
    this.wash.setAlpha(WASH_PEAK * beatPulse(t / WASH_BEAT_MS));
    if (t >= WASH_BEAT_MS) this.beatAt = null;
  }

  destroy(): void {
    this.ring.destroy();
    this.edge.destroy();
    this.wash.destroy();
    for (const c of this.callouts) c.text.destroy();
    this.callouts.length = 0;
    for (const text of this.pool) text.destroy();
    this.pool.length = 0;
  }

  private makeText(): Phaser.GameObjects.Text {
    const text = this.scene.add
      .text(
        0,
        0,
        "",
        uiTextStyle(this.scene, {
          fontSize: `${scaleUiX(13)}px`,
          color: "#f4ead8",
          stroke: "#0b0806",
          strokeThickness: 3,
        }),
      )
      .setOrigin(0.5, 0.5)
      .setDepth(DEFENSE_RENDER_DEPTH.damageNumber)
      .setVisible(false);
    this.registerWorld?.(text);
    return text;
  }

  private drawRing(
    player: { x: number; y: number } | null,
    hold: number | null,
  ): void {
    const filled = player && hold !== null ? hold : 0;
    const key = player && filled > 0 ? `${Math.round(filled * 100)}` : "off";
    if (key === this.ringKey) return;
    this.ringKey = key;
    this.ring.clear();
    if (!player || filled <= 0) return;
    const radius = scaleUiY(28);
    // Round the feet, not the torso: the ring must read as ground planted.
    const cy = player.y + scaleUiY(16);
    // The unbanked track, then the share Hold the Line has actually planted.
    this.ring.lineStyle(3, 0x3a312a, 0.7);
    this.ring.strokeCircle(player.x, cy, radius);
    this.ring.lineStyle(3, 0xe8c46a, 0.9);
    this.ring.beginPath();
    this.ring.arc(
      player.x,
      cy,
      radius,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * filled,
      false,
    );
    this.ring.strokePath();
  }
}
