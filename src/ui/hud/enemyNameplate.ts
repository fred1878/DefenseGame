import type Phaser from "phaser";
import { adventureActorScale } from "../../config/worldScale";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import type { Damageable } from "../../combat/rules/DamageSystem";
import {
  BAR_RED,
  drawDarkAgesBar,
  type DarkAgesBarColors,
} from "./darkAgesBar";
import { uiSmallLabelShadow, uiTextStyle } from "../layout/uiTextStyle";
import { ensurePlateFont } from "./plateBitmapFont";

/** Canvas Text fallback, or a BitmapText from the baked plate fonts. */
export type PlateLabel =
  | Phaser.GameObjects.Text
  | Phaser.GameObjects.BitmapText;

export type EnemyNameplate = {
  container: Phaser.GameObjects.Container;
  nameText: PlateLabel;
  hpText: PlateLabel;
  barGfx: Phaser.GameObjects.Graphics;
  barW: number;
  barH: number;
  barY: number;
  dying: boolean;
  /** Last painted HP state, so an unchanged frame skips the graphics redraw. */
  lastRatio: number;
  lastColors: DarkAgesBarColors;
  lastHpLabel: string;
};

/** Smallest name/HP plate scale on scaled-down adventure maps, so labels stay readable. */
export const NAMEPLATE_MIN_SCALE = 0.6;

/** Name and HP plates shrink with the actors, but never below NAMEPLATE_MIN_SCALE. */
export function nameplateScale(scene: Phaser.Scene): number {
  return Math.max(adventureActorScale(scene.registry), NAMEPLATE_MIN_SCALE);
}

function plateOffsetY(spriteDisplaySide: number): number {
  return -spriteDisplaySide * 0.55 - scaleUiY(10);
}

/** 1px dark outline for small labels over world art (#381 / mockup). */
const PLATE_STROKE = "#0b0806";
const NAME_FONT = "dg-plate-name";
const HP_FONT = "dg-plate-hp";

type BitmapTextFactory = {
  bitmapText?: (
    x: number,
    y: number,
    font: string,
    text?: string,
    size?: number,
  ) => Phaser.GameObjects.BitmapText;
};

/**
 * Plate labels as BitmapText (one shared glyph atlas per style, no texture
 * re-upload when HP changes) when the Phaser build has it; else canvas Text.
 */
function plateLabels(
  scene: Phaser.Scene,
  displayName: string,
  barY: number,
  barH: number,
  nameStyle: Phaser.Types.GameObjects.Text.TextStyle,
  hpStyle: Phaser.Types.GameObjects.Text.TextStyle,
): [PlateLabel, PlateLabel] {
  const factory = scene.add as unknown as BitmapTextFactory;
  if (typeof factory.bitmapText === "function" && scene.cache?.bitmapFont) {
    const namePx = parseFloat(String(nameStyle.fontSize));
    const shadow = uiSmallLabelShadow();
    const res = ensurePlateFont(scene, NAME_FONT, {
      fontPx: namePx,
      color: String(nameStyle.color),
      stroke: PLATE_STROKE,
      strokeThickness: 3,
      shadow: {
        offsetX: shadow.offsetX ?? 0,
        offsetY: shadow.offsetY ?? 0,
        color: String(shadow.color),
        blur: shadow.blur ?? 0,
      },
    });
    ensurePlateFont(scene, HP_FONT, {
      fontPx: 12,
      color: String(hpStyle.color),
      stroke: PLATE_STROKE,
      strokeThickness: 3,
    });
    const name = factory
      .bitmapText(0, 0, NAME_FONT, displayName, Math.round(namePx * res) / res)
      .setOrigin(0.5, 1);
    const hp = factory
      .bitmapText(0, barY + barH / 2, HP_FONT, "", Math.round(12 * res) / res)
      .setOrigin(0.5, 0.5);
    return [name, hp];
  }
  const name = scene.add.text(0, 0, displayName, nameStyle).setOrigin(0.5, 1);
  // HP digits sit inside the bar, WoW nameplate style.
  const hp = scene.add
    .text(0, barY + barH / 2, "", hpStyle)
    .setOrigin(0.5, 0.5);
  return [name, hp];
}

export function createEnemyNameplate(
  scene: Phaser.Scene,
  x: number,
  y: number,
  displayName: string,
  spriteDisplaySide: number,
): EnemyNameplate {
  const barW = scaleUiX(60);
  const barH = Math.max(12, scaleUiY(10));
  const gap = scaleUiY(2);
  const nameStyle = uiTextStyle(scene, {
    fontSize: `${scaleUiX(10)}px`,
    color: "#f4ead8",
    align: "center",
    stroke: PLATE_STROKE,
    strokeThickness: 3,
    shadow: uiSmallLabelShadow(),
  });
  const hpStyle = uiTextStyle(scene, {
    fontSize: "12px",
    color: "#fdf6e3",
    align: "center",
    stroke: PLATE_STROKE,
    strokeThickness: 3,
  });

  const barY = gap;
  const [nameText, hpText] = plateLabels(
    scene,
    displayName,
    barY,
    barH,
    nameStyle,
    hpStyle,
  );
  const barGfx = scene.add.graphics();

  const oy = plateOffsetY(spriteDisplaySide);
  const container = scene.add
    .container(x, y + oy, [nameText, barGfx, hpText])
    .setDepth(DEFENSE_RENDER_DEPTH.enemyNameplate)
    .setScale(nameplateScale(scene));

  return {
    container,
    nameText,
    hpText,
    barGfx,
    barW,
    barH,
    barY,
    dying: false,
    lastRatio: -1,
    lastColors: BAR_RED,
    lastHpLabel: "",
  };
}

function drawHpBar(
  plate: EnemyNameplate,
  ratio: number,
  colors: DarkAgesBarColors,
): void {
  const { barGfx, barW, barH, barY } = plate;
  drawDarkAgesBar(
    barGfx,
    Math.round(-barW / 2),
    barY,
    barW,
    barH,
    ratio,
    colors,
  );
}

export function updateEnemyNameplate(
  plate: EnemyNameplate,
  x: number,
  y: number,
  spriteDisplaySide: number,
  damageable: Damageable,
  alpha = 1,
  colors: DarkAgesBarColors = BAR_RED,
): void {
  if (plate.dying) return;
  const oy = plateOffsetY(spriteDisplaySide);
  plate.container.setPosition(x, y + oy);
  plate.container.setAlpha(alpha);
  const hp = Math.max(0, Math.floor(damageable.hp));
  const maxHp = Math.max(1, Math.floor(damageable.maxHp));
  // The bar is a Graphics clear + repaint, so only redraw when HP or the status colour moves
  // (nameplates are pooled; the last drawing stays valid while HP is static).
  const label = `${hp}/${maxHp}`;
  if (label !== plate.lastHpLabel) {
    plate.lastHpLabel = label;
    plate.hpText.setText(label);
  }
  const ratio = hp / maxHp;
  if (ratio !== plate.lastRatio || colors !== plate.lastColors) {
    plate.lastRatio = ratio;
    plate.lastColors = colors;
    drawHpBar(plate, ratio, colors);
  }
}

/** Fade nameplate on death, then stash hidden for the inactive pool (PR12). */
export function recycleEnemyNameplateAfterDeath(
  plate: EnemyNameplate | undefined,
  scene: Phaser.Scene,
  onComplete: () => void,
): void {
  if (!plate || plate.dying) {
    onComplete();
    return;
  }
  plate.dying = true;
  scene.tweens.killTweensOf(plate.container);
  scene.tweens.add({
    targets: plate.container,
    alpha: 0,
    duration: 160,
    ease: "Quad.Out",
    onComplete: () => {
      stashEnemyNameplateForPool(plate, scene);
      onComplete();
    },
  });
}

/** Kill death tweens and hide until the shell respawns from the pool. */
export function stashEnemyNameplateForPool(
  plate: EnemyNameplate,
  scene: Phaser.Scene,
): void {
  scene.tweens.killTweensOf(plate.container);
  plate.dying = false;
  plate.container.setAlpha(0);
  plate.container.setVisible(false);
}

/** Call when reconfiguring a pooled enemy so nameplate sync cannot be skipped. */
export function prepareEnemyNameplateForRespawn(
  plate: EnemyNameplate,
  scene: Phaser.Scene,
): void {
  stashEnemyNameplateForPool(plate, scene);
  plate.container.setVisible(true);
  plate.container.setAlpha(1);
  // The shell may come back with the same HP as its last life; force a repaint.
  plate.lastRatio = -1;
  plate.lastHpLabel = "";
}

export function destroyEnemyNameplate(plate: EnemyNameplate | undefined): void {
  if (!plate) return;
  plate.container.destroy(true);
}
