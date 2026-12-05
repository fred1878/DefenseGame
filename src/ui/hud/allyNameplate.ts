import type Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import type { Damageable } from "../../combat/rules/DamageSystem";
/** Leash HUD: what the ally is doing this frame (for the plate icon). */
export type AllyHudDisposition = "attacking" | "idle_follow" | "leash_recall";
import {
  talentIconFrame,
  type TalentIconName,
} from "../talentPanel/talentIcons";
import { BAR_ALLY, drawDarkAgesBar } from "./darkAgesBar";
import { uiTextStyle } from "../layout/uiTextStyle";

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
  hpText: Phaser.GameObjects.Text;
  barGfx: Phaser.GameObjects.Graphics;
  icon: Phaser.GameObjects.Image | null;
  barW: number;
  barH: number;
  barY: number;
  iconSlotX: number;
  lastRatio: number;
  lastHpLabel: string;
  lastDisposition: AllyHudDisposition | "";
  lastIconKey: string;
  iconMasked: boolean;
};

function plateOffsetY(spriteDisplaySide: number): number {
  return -spriteDisplaySide * 0.55 - scaleUiY(8);
}

export function createAllyNameplate(
  scene: Phaser.Scene,
  x: number,
  y: number,
  spriteDisplaySide: number,
): AllyNameplate {
  const barW = scaleUiX(52);
  const barH = Math.max(10, scaleUiY(9));
  const iconSize = scaleUiX(14);
  const gap = scaleUiY(2);
  const barY = 0;
  const hpStyle = uiTextStyle(scene, {
    fontSize: "11px",
    color: "#fdf6e3",
    align: "center",
    stroke: "#0b0806",
    strokeThickness: 3,
  });

  const hpText = scene.add
    .text(0, barY + barH / 2, "", hpStyle)
    .setOrigin(0.5, 0.5);
  const barGfx = scene.add.graphics();
  const iconSlotX = -barW / 2 - gap - iconSize / 2;

  const oy = plateOffsetY(spriteDisplaySide);
  const container = scene.add
    .container(x, y + oy, [barGfx, hpText])
    .setDepth(DEFENSE_RENDER_DEPTH.allyNameplate);

  return {
    container,
    hpText,
    barGfx,
    icon: null,
    barW,
    barH,
    barY,
    iconSlotX,
    lastRatio: -1,
    lastHpLabel: "",
    lastDisposition: "",
    lastIconKey: "",
    iconMasked: false,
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

export function updateAllyNameplate(
  scene: Phaser.Scene,
  plate: AllyNameplate,
  x: number,
  y: number,
  spriteDisplaySide: number,
  damageable: Damageable,
  disposition: AllyHudDisposition,
): void {
  const oy = plateOffsetY(spriteDisplaySide);
  plate.container.setPosition(x, y + oy);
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
