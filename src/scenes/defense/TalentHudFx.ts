import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import { DEFENSE_UI_DEPTH } from "../../config/renderDepth";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { uiTextStyle } from "../../ui/layout/uiTextStyle";

/**
 * Survivor's moment-to-moment feedback in the defense scene: the floating
 * callouts (a wind firing, Nine Lives eating a hit, a turned crit, a rebuke
 * wave), the "saved" screen beat, Hold the Line's planted ring and Static
 * Charge's lightning aura.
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

/** Static Charge's aura: a lightning ring that grows and brightens as it charges. */
const CHARGE_HALO = 0x8ee0ff;
const CHARGE_BOLT = 0xdff4ff;
const CHARGE_SPARK = 0xfff3b0;
/** Bolts crawling around the body, and the kinks in each one. */
const CHARGE_BOLTS = 6;
const CHARGE_STEPS = 6;
/** Rings around the torso at rest and at full charge, in logical px. */
const CHARGE_RADIUS_MIN = scaleUiY(20);
const CHARGE_RADIUS_MAX = scaleUiY(34);
/** How often the bolt kinks jump, so the ring crackles instead of sliding. */
const CHARGE_FLICKER_MS = 80;
/** The payoff burst when a full charge lands a spell, and how far it reaches. */
const SURGE_MS = 300;
const SURGE_SPOKES = 10;
const SURGE_REACH = scaleUiY(54);
/**
 * Minimum gap between burst starts. Auto-cast at a full charge lands a spell
 * every ~450 ms, and a 300 ms burst on that rhythm strobes.
 */
const SURGE_GAP_MS = 700;
/** Deterministic 0…1 noise: the same frame draws the same bolts. */
function chargeNoise(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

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
  /** Static Charge's aura, created on the first charged frame. */
  private charge: Phaser.GameObjects.Graphics | null = null;
  private chargeKey = "";
  /** Static Charge's payoff burst, created on the first one. */
  private surge: Phaser.GameObjects.Graphics | null = null;
  private surgeAt: number | null = null;
  /** When the last burst started, so back-to-back casts cannot restart it. */
  private surgeLastAt = Number.NEGATIVE_INFINITY;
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

  /**
   * Static Charge's payoff: a short lightning burst out from the hero. A cast
   * inside {@link SURGE_GAP_MS} of the last one is ignored, so a burst always
   * finishes before the next starts.
   */
  chargeBurst(now: number): void {
    if (now - this.surgeLastAt < SURGE_GAP_MS) return;
    this.surgeLastAt = now;
    this.surgeAt = now;
  }

  /**
   * Per frame: advance callouts, the saved beat and the charge burst, then
   * redraw the rings. `hold` and `charge` are 0…1 ramps; `hold` is null when
   * Hold the Line is not learned, `charge` is 0 when Static Charge is not.
   */
  update(
    now: number,
    player: { x: number; y: number } | null,
    hold: number | null,
    charge = 0,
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
    this.drawCharge(now, player, charge);
    this.drawSurge(now, player);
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
    this.charge?.destroy();
    this.charge = null;
    this.surge?.destroy();
    this.surge = null;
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

  /**
   * Static Charge's aura: a soft glow, the ring, then lightning arcs crawling
   * around it. Radius and brightness follow the ramp, so a standing hero fills
   * up; moving drops the ramp to 0 and the aura with it.
   */
  private drawCharge(
    now: number,
    player: { x: number; y: number } | null,
    ramp: number,
  ): void {
    if (!player || ramp <= 0) {
      if (this.chargeKey === "off") return;
      this.chargeKey = "off";
      this.charge?.clear();
      return;
    }
    const g = this.charge ?? this.makeCharge();
    const radius =
      CHARGE_RADIUS_MIN + (CHARGE_RADIUS_MAX - CHARGE_RADIUS_MIN) * ramp;
    const alpha = 0.45 + ramp * 0.55;
    // Repaint only when a bolt jumps or the ramp moves enough to show.
    const step = Math.floor(now / CHARGE_FLICKER_MS);
    const key = `${step}:${Math.round(ramp * 50)}`;
    if (key === this.chargeKey) return;
    this.chargeKey = key;
    g.clear();
    // The additive glow carries the aura at arm's length; the ring alone
    // vanished against the field at game size.
    g.fillStyle(CHARGE_HALO, 0.04 + ramp * 0.1);
    g.fillCircle(player.x, player.y, radius * 1.25);
    // A wide faint pass under a thin bright one reads as a lit edge.
    g.lineStyle(5, CHARGE_HALO, alpha * 0.4);
    g.strokeCircle(player.x, player.y, radius);
    g.lineStyle(2, CHARGE_BOLT, alpha);
    g.strokeCircle(player.x, player.y, radius);
    this.drawChargeArcs(g, now, player, radius, step, ramp);
    // Loose sparks outside the ring.
    for (let i = 0; i < 4; i++) {
      if (chargeNoise(i * 53 + step * 7) < 0.45) continue;
      const angle = now * 0.0034 + i * Math.PI * 0.5 + chargeNoise(i + step);
      const r = radius * (1.25 + ramp * 0.2);
      g.fillStyle(CHARGE_SPARK, alpha);
      g.fillCircle(
        player.x + Math.cos(angle) * r,
        player.y + Math.sin(angle) * r,
        1.5 + ramp,
      );
    }
  }

  /**
   * One arc per slice of the ring. Each keeps its own offset, length, sweep
   * direction and reach, so the ring never reads as one comb circling.
   */
  private drawChargeArcs(
    g: Phaser.GameObjects.Graphics,
    now: number,
    player: { x: number; y: number },
    radius: number,
    step: number,
    ramp: number,
  ): void {
    const alpha = 0.45 + ramp * 0.55;
    for (let i = 0; i < CHARGE_BOLTS; i++) {
      const seed = i * 7 + step;
      const start =
        (i * Math.PI * 2) / CHARGE_BOLTS +
        (chargeNoise(seed) - 0.5) * 0.8 +
        Math.sin(now * 0.002 + i * 1.9) * 0.45;
      const span =
        Math.PI * (0.2 + 0.45 * chargeNoise(seed + 3)) * (i % 2 === 0 ? 1 : -1);
      const base = radius * (0.9 + 0.2 * chargeNoise(seed + 5));
      g.lineStyle(3, CHARGE_BOLT, alpha);
      g.beginPath();
      for (let s = 0; s <= CHARGE_STEPS; s++) {
        const angle = start + span * (s / CHARGE_STEPS);
        const jitter =
          (chargeNoise(i * 31 + s * 13 + step) - 0.5) * (5 + ramp * 7);
        // The last point reaches past the ring: a spike, not a wobble.
        const r = (base + jitter) * (s === CHARGE_STEPS ? 1.3 : 1);
        const x = player.x + Math.cos(angle) * r;
        const y = player.y + Math.sin(angle) * r;
        if (s === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.strokePath();
    }
  }

  /** The aura layer: world-space, just under the hero's sprite. */
  private makeCharge(): Phaser.GameObjects.Graphics {
    const g = this.chargeLayer(DEFENSE_RENDER_DEPTH.player - 0.5);
    this.charge = g;
    return g;
  }

  /**
   * The payoff burst: a flash on the body, a ring snapping outward and bolts
   * firing out from the hero, all fading over {@link SURGE_MS}. The shape is
   * fixed and its reach grows with the clock, so the burst reads as one snap.
   */
  private drawSurge(
    now: number,
    player: { x: number; y: number } | null,
  ): void {
    if (this.surgeAt === null) return;
    const t = (now - this.surgeAt) / SURGE_MS;
    if (!player || t >= 1) {
      this.surgeAt = null;
      this.surge?.clear();
      return;
    }
    const g = this.surge ?? this.makeSurge();
    const fade = 1 - t;
    const reach = CHARGE_RADIUS_MIN + (SURGE_REACH - CHARGE_RADIUS_MIN) * t;
    g.clear();
    g.fillStyle(CHARGE_HALO, 0.5 * fade * fade);
    g.fillCircle(player.x, player.y, CHARGE_RADIUS_MIN * (1 + t));
    g.lineStyle(5, CHARGE_HALO, 0.5 * fade);
    g.strokeCircle(player.x, player.y, reach);
    g.lineStyle(2, CHARGE_BOLT, fade);
    g.strokeCircle(player.x, player.y, reach);
    // One kinked bolt per spoke of the ring, firing outward.
    const inner = CHARGE_RADIUS_MIN * 0.7;
    const outer = SURGE_REACH * 0.95;
    for (let i = 0; i < SURGE_SPOKES; i++) {
      const angle =
        (i * Math.PI * 2) / SURGE_SPOKES + chargeNoise(i * 5 + 2) * 0.5;
      g.beginPath();
      for (let s = 0; s <= 3; s++) {
        const k = s / 3;
        const jitter = (chargeNoise(i * 13 + s * 7) - 0.5) * 9 * (1 - k * 0.5);
        const r = inner + (outer - inner) * k + jitter;
        const x = player.x + Math.cos(angle) * r;
        const y = player.y + Math.sin(angle) * r;
        if (s === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.strokePath();
    }
  }

  /** The burst layer: world-space above the hero, so the flash reads over him. */
  private makeSurge(): Phaser.GameObjects.Graphics {
    const g = this.chargeLayer(DEFENSE_RENDER_DEPTH.player + 1);
    this.surge = g;
    return g;
  }

  /** Both charge layers glow: world-space, additive, pinned to the world layer. */
  private chargeLayer(depth: number): Phaser.GameObjects.Graphics {
    const g = this.scene.add
      .graphics()
      .setDepth(depth)
      .setScrollFactor(1)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.registerWorld?.(g);
    return g;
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
