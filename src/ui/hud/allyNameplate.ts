import type Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import type { Damageable } from "../../combat/rules/DamageSystem";
import {
  talentIconFrame,
  type TalentIconName,
} from "../talentPanel/talentIcons";
import { BAR_ALLY, drawDarkAgesBar } from "./darkAgesBar";
import { uiSmallLabelShadow, uiTextStyle } from "../layout/uiTextStyle";
import { nameplateScale, type PlateLabel } from "./enemyNameplate";
import { ensurePlateFont } from "./plateBitmapFont";

/** Leash HUD: what the ally is doing this frame (for the plate icon). */
export type AllyHudDisposition = "attacking" | "idle_follow" | "leash_recall";

const PLATE_STROKE = "#0b0806";
const NAME_FONT = "dg-plate-name";
const HP_FONT = "dg-plate-hp";

/** Talent-strip icons for the three leash states. */
export const ALLY_DISPOSITION_ICON: Record<AllyHudDisposition, TalentIconName> =
  {
    attacking: "crossed-swords",
    idle_follow: "footprint",
    leash_recall: "backward-time",
  };

export const ALLY_DISPOSITION_TINT: Record<AllyHudDisposition, number> = {
  attacking: 0xf4ead8,
  idle_follow: 0xa8a29e,
  leash_recall: 0xfbbf24,
};

export type AllyNameplate = {
  container: Phaser.GameObjects.Container;
  nameText: PlateLabel;
  hpText: PlateLabel;
  barGfx: Phaser.GameObjects.Graphics;
  icon: Phaser.GameObjects.Image | null;
  barW: number;
  barH: number;
  barY: number;
  iconSlotX: number;
  lastRatio: number;
  lastHpLabel: string;
  lastDisplayName: string;
  lastDisposition: AllyHudDisposition | "";
  lastIconKey: string;
};

function plateOffsetY(spriteDisplaySide: number): number {
  return -spriteDisplaySide * 0.55 - scaleUiY(10);
}

type BitmapTextFactory = {
  bitmapText?: (
    x: number,
    y: number,
    font: string,
    text?: string,
    size?: number,
  ) => Phaser.GameObjects.BitmapText;
};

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
  const hp = scene.add
    .text(0, barY + barH / 2, "", hpStyle)
    .setOrigin(0.5, 0.5);
  return [name, hp];
}

export function createAllyNameplate(
  scene: Phaser.Scene,
  x: number,
  y: number,
  displayName: string,
  spriteDisplaySide: number,
): AllyNameplate {
  const barW = scaleUiX(52);
  const barH = Math.max(10, scaleUiY(9));
  const iconSize = scaleUiX(14);
  const gap = scaleUiY(2);
  const barY = gap;
  const nameStyle = uiTextStyle(scene, {
    fontSize: `${scaleUiX(10)}px`,
    color: "#f4ead8",
    align: "center",
    stroke: PLATE_STROKE,
    strokeThickness: 3,
    shadow: uiSmallLabelShadow(),
  });
  const hpStyle = uiTextStyle(scene, {
    fontSize: "11px",
    color: "#fdf6e3",
    align: "center",
    stroke: PLATE_STROKE,
    strokeThickness: 3,
  });

  const [nameText, hpText] = plateLabels(
    scene,
    displayName,
    barY,
    barH,
    nameStyle,
    hpStyle,
  );
  const barGfx = scene.add.graphics();
  const iconSlotX = -barW / 2 - gap - iconSize / 2;

  const oy = plateOffsetY(spriteDisplaySide);
  const container = scene.add
    .container(x, y + oy, [nameText, barGfx, hpText])
    .setDepth(DEFENSE_RENDER_DEPTH.allyNameplate)
    .setScale(nameplateScale(scene));

  return {
    container,
    nameText,
    hpText,
    barGfx,
    icon: null,
    barW,
    barH,
    barY,
    iconSlotX,
    lastRatio: -1,
    lastHpLabel: "",
    lastDisplayName: displayName,
    lastDisposition: "",
    lastIconKey: "",
  };
}

function drawHpBar(plate: AllyNameplate, ratio: number): void {
  const { barGfx, barW, barH, barY } = plate;
  drawDarkAgesBar(
    barGfx,
    Math.round(-barW / 2),
    barY,
    barW,
    barH,
    ratio,
    BAR_ALLY,
  );
}

function syncDispositionIcon(
  scene: Phaser.Scene,
  plate: AllyNameplate,
  disposition: AllyHudDisposition,
): void {
  const iconName = ALLY_DISPOSITION_ICON[disposition];
  const art = talentIconFrame(scene, iconName);
  const iconKey = art ? `${art.key}:${art.frame}` : "";
  const dispositionChanged =
    disposition !== plate.lastDisposition || iconKey !== plate.lastIconKey;

  if (!art) {
    plate.icon?.setVisible(false);
    plate.lastDisposition = disposition;
    plate.lastIconKey = "";
    return;
  }

  const iconSize = scaleUiX(14);
  if (!plate.icon) {
    plate.icon = scene.add
      .image(plate.iconSlotX, plate.barY + plate.barH / 2, art.key, art.frame)
      .setOrigin(0.5, 0.5);
    plate.container.addAt(plate.icon, 0);
  } else if (dispositionChanged) {
    plate.icon.setTexture(art.key, art.frame);
  }
  plate.icon
    .setDisplaySize(iconSize, iconSize)
    .setTint(ALLY_DISPOSITION_TINT[disposition])
    .setVisible(true);
  plate.lastDisposition = disposition;
  plate.lastIconKey = iconKey;
}

/** Force a full icon repaint (e.g. when the talent icon strip finishes loading). */
export function resetAllyNameplateIconCache(plate: AllyNameplate): void {
  plate.lastDisposition = "";
  plate.lastIconKey = "";
}

function syncDisplayName(plate: AllyNameplate, displayName: string): void {
  if (displayName === plate.lastDisplayName) return;
  plate.lastDisplayName = displayName;
  plate.nameText.setText(displayName);
}

export function updateAllyNameplate(
  scene: Phaser.Scene,
  plate: AllyNameplate,
  x: number,
  y: number,
  spriteDisplaySide: number,
  displayName: string,
  damageable: Damageable,
  disposition: AllyHudDisposition,
): void {
  const oy = plateOffsetY(spriteDisplaySide);
  plate.container.setPosition(x, y + oy);
  syncDisplayName(plate, displayName);
  syncDispositionIcon(scene, plate, disposition);

  const hp = Math.max(0, Math.floor(damageable.hp));
  const maxHp = Math.max(1, Math.floor(damageable.maxHp));
  const label = `${hp}/${maxHp}`;
  if (label !== plate.lastHpLabel) {
    plate.lastHpLabel = label;
    plate.hpText.setText(label);
  }
  const ratio = hp / maxHp;
  if (ratio !== plate.lastRatio) {
    plate.lastRatio = ratio;
    drawHpBar(plate, ratio);
  }
}

export function destroyAllyNameplate(plate: AllyNameplate | undefined): void {
  plate?.container.destroy(true);
}
