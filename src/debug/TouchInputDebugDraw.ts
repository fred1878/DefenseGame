import type Phaser from "phaser";
import { PALETTE } from "../ui/theme/uiPalette";
import type { ScreenRect, VirtualStick } from "../input/VirtualStick";
import { interactiveObjectScreenRect } from "../ui/touch/touchButton";

/**
 * Above menus (500–510), the item-info card (560), the spell drag ghost (600)
 * and the loading / consumable fly layer (900). Under the fatal-error panel
 * (950) so that dialog stays readable.
 */
const SCREEN_DEPTH = 940;
const WORLD_DEPTH = 29;
/** Focus-tap flash lifetime; the ring fades out over it. */
const FLASH_MS = 900;

type StickLayout = NonNullable<ReturnType<VirtualStick["getDebugLayout"]>>;
type StickState = NonNullable<ReturnType<VirtualStick["getDebugState"]>>;

export type FocusTapFlash = {
  screenX: number;
  screenY: number;
  worldX: number;
  worldY: number;
  picked: boolean;
  pickRadiusWorld: number;
  ageMs: number;
};

export type TouchInputDebugFrameOptions = {
  stick?: VirtualStick;
  excludeZones?: ScreenRect[];
  uiScreenRects?: ScreenRect[];
  /** Mirrors gameplay UI hit rules (Defense tap routing). */
  pointerUiBlocked?: (pointer: Phaser.Input.Pointer) => boolean;
  focusFlash?: FocusTapFlash | null;
};

/** Lightweight on-canvas overlay for mobile touch debugging (screen + world layers). */
export class TouchInputDebugDraw {
  private readonly scene: Phaser.Scene;
  private readonly screen: Phaser.GameObjects.Graphics;
  private readonly world: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.screen = scene.add
      .graphics()
      .setScrollFactor(0)
      .setDepth(SCREEN_DEPTH);
    this.world = scene.add.graphics().setDepth(WORLD_DEPTH);
  }

  worldGraphics(): Phaser.GameObjects.Graphics {
    return this.world;
  }

  uiGraphics(): Phaser.GameObjects.Graphics {
    return this.screen;
  }

  clear(): void {
    this.screen.clear();
    this.world.clear();
  }

  destroy(): void {
    this.screen.destroy();
    this.world.destroy();
  }

  draw(options: TouchInputDebugFrameOptions): void {
    this.clear();

    const zones =
      options.excludeZones ??
      options.stick?.getDebugLayout().excludeZones ??
      [];
    const uiRects =
      options.uiScreenRects ??
      options.stick?.getDebugLayout().uiScreenRects ??
      [];

    for (const z of zones) {
      this.screen.fillStyle(0xf59e0b, 0.12);
      this.screen.fillRect(z.x, z.y, z.width, z.height);
      this.screen.lineStyle(1, PALETTE.amber400, 0.55);
      this.screen.strokeRect(z.x, z.y, z.width, z.height);
    }

    for (const z of uiRects) {
      this.screen.lineStyle(1.5, PALETTE.red400, 0.7);
      this.screen.strokeRect(z.x, z.y, z.width, z.height);
    }

    this.drawStick(options);

    this.drawPointers(options);

    this.drawFlash(options.focusFlash ?? null);
  }

  /** Virtual stick: the drag threshold while pending, then the live stick. */
  private drawStick(options: TouchInputDebugFrameOptions): void {
    const layout = options.stick?.getDebugLayout();
    const state = options.stick?.getDebugState();
    if (!layout || !state) return;
    if (state.pending) this.drawStickPending(layout, state);
    if (state.active) this.drawStickActive(layout, state);
  }

  private drawStickPending(layout: StickLayout, state: StickState): void {
    this.screen.lineStyle(1, PALETTE.blue300, 0.65);
    this.screen.strokeCircle(state.downX, state.downY, layout.dragThreshold);
    this.drawCrosshair(state.downX, state.downY, PALETTE.blue400);
  }

  private drawStickActive(layout: StickLayout, state: StickState): void {
    this.screen.fillStyle(0x2a2d38, 0.35);
    this.screen.fillCircle(state.originX, state.originY, layout.radius);
    this.screen.lineStyle(2, PALETTE.softSky, 0.9);
    this.screen.strokeCircle(state.originX, state.originY, layout.radius);
    this.screen.fillStyle(PALETTE.softSky, 0.75);
    this.screen.fillCircle(state.knobX, state.knobY, layout.radius * 0.42);
    this.screen.lineStyle(1, PALETTE.sky100, 0.85);
    this.screen.lineBetween(
      state.originX,
      state.originY,
      state.knobX,
      state.knobY,
    );
  }

  /** Every pointer that is down, its tap routing, and what it hit. */
  private drawPointers(options: TouchInputDebugFrameOptions): void {
    for (const pointer of this.scene.input.manager.pointers) {
      if (!pointer.isDown) continue;
      const blocked = this.pointerBlocked(options, pointer);
      const color = blocked ? PALETTE.rose400 : PALETTE.green400;
      this.drawCrosshair(pointer.x, pointer.y, color);
      if (blocked) this.drawBlockedPointer(pointer, color);
      this.drawPointerHits(pointer);
    }
  }

  /** Same rules gameplay uses to decide a tap is not for the world. */
  private pointerBlocked(
    options: TouchInputDebugFrameOptions,
    pointer: Phaser.Input.Pointer,
  ): boolean {
    const byStick = options.stick?.wouldBlockPointer(pointer) ?? false;
    const byUi = options.pointerUiBlocked?.(pointer) ?? false;
    return byStick || byUi;
  }

  private drawBlockedPointer(
    pointer: Phaser.Input.Pointer,
    color: number,
  ): void {
    this.screen.lineStyle(2, color, 0.85);
    this.screen.strokeCircle(pointer.x, pointer.y, 22);
  }

  /** Outline every interactive object under the pointer. */
  private drawPointerHits(pointer: Phaser.Input.Pointer): void {
    for (const hit of this.scene.input.hitTestPointer(pointer)) {
      const bounds = this.boundsForHit(hit as Phaser.GameObjects.GameObject);
      if (!bounds) continue;
      this.screen.lineStyle(1, 0xf472b6, 0.75);
      this.screen.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height);
    }
  }

  /** Recent focus-tap flash: screen ring plus the world pick radius. */
  private drawFlash(flash: FocusTapFlash | null): void {
    if (!flash || flash.ageMs >= FLASH_MS) return;
    const t = 1 - flash.ageMs / FLASH_MS;
    const alpha = 0.25 + t * 0.55;
    const color = flash.picked ? PALETTE.green400 : PALETTE.yellow400;
    this.screen.lineStyle(2, color, alpha);
    this.screen.strokeCircle(flash.screenX, flash.screenY, 14 + t * 6);
    this.drawCrosshair(flash.screenX, flash.screenY, color);
    this.drawWorldPickFlash(flash, color, alpha);
  }

  private drawWorldPickFlash(
    flash: FocusTapFlash,
    color: number,
    alpha: number,
  ): void {
    this.world.lineStyle(2, color, alpha * 0.85);
    this.world.strokeCircle(flash.worldX, flash.worldY, flash.pickRadiusWorld);
    this.world.lineStyle(1, flash.picked ? 0x86efac : 0xfde047, alpha * 0.6);
    this.world.lineBetween(
      flash.worldX,
      flash.worldY - flash.pickRadiusWorld - 8,
      flash.worldX,
      flash.worldY,
    );
  }

  private drawCrosshair(x: number, y: number, color: number): void {
    const r = 10;
    this.screen.lineStyle(2, color, 0.95);
    this.screen.lineBetween(x - r, y, x + r, y);
    this.screen.lineBetween(x, y - r, x, y + r);
  }

  private boundsForHit(obj: Phaser.GameObjects.GameObject): ScreenRect | null {
    const fromInput = interactiveObjectScreenRect(obj);
    if (fromInput && fromInput.width > 0 && fromInput.height > 0) {
      return fromInput;
    }
    const go = obj as Phaser.GameObjects.Components.Transform &
      Phaser.GameObjects.Components.GetBounds &
      Phaser.GameObjects.GameObject;
    if (typeof go.getBounds !== "function") return null;
    const b = go.getBounds();
    if (b.width <= 0 || b.height <= 0) return null;
    return { x: b.x, y: b.y, width: b.width, height: b.height };
  }
}
