import type Phaser from "phaser";
import type { UiFrameName } from "../../content/uiParts";
import type { TalentLabel } from "./talentPanelDraw";

/**
 * What a talent-screen painting module may use. The modules take this narrow
 * view of the panel instead of the panel class, so the panel and its painters
 * never import one another.
 */
export type TalentPanelPaintCtx = {
  readonly scene: Phaser.Scene;
  /** Text into `layer`, styled like the rest of the screen. */
  text(
    layer: Phaser.GameObjects.Container,
    x: number,
    y: number,
    value: string,
    size: number,
    color: string | number,
    extra?: Phaser.Types.GameObjects.Text.TextStyle,
  ): TalentLabel;
  add(
    layer: Phaser.GameObjects.Container,
    obj: Phaser.GameObjects.GameObject,
  ): void;
  /** Nine-slice frame into `layer`; false when the part has not loaded. */
  frame(
    layer: Phaser.GameObjects.Container,
    name: UiFrameName,
    x: number,
    y: number,
    w: number,
    h: number,
  ): boolean;
  icon(
    layer: Phaser.GameObjects.Container,
    x: number,
    y: number,
    icon: string,
    size: number,
    tint: number,
    alpha?: number,
  ): Phaser.GameObjects.Image | null;
  tap(
    id: string,
    x: number,
    y: number,
    w: number,
    h: number,
    onTap: () => void,
  ): void;
  clear(layer: Phaser.GameObjects.Container): void;
  /** Drop every tap rectangle registered by the last paint. */
  clearTaps(): void;
};
