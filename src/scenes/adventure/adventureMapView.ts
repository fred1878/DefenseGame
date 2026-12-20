import type Phaser from "phaser";
import { GAME } from "../../config";
import type { AdventureBootstrapOk } from "../../systems/adventureBootstrap";
import { uiTextStyle } from "../../ui/layout/uiTextStyle";
import { PALETTE_CSS } from "../../ui/theme/uiPalette";

/** Adventure map stage inset on the 540×1200 UI canvas. */
const MAP_X = 24;
const MAP_Y = 156;
const MAP_W = GAME.width - 48;
const MAP_H = 680;

/**
 * Draw the WP7 placeholder map stage. This is new adventure art (dark moss
 * plate, trail, zone markers), not a defense field or wall kit. Zone markers
 * come from `adventure-maps.json` `spawnZones`.
 */
export function drawAdventureMap(
  scene: Phaser.Scene,
  boot: AdventureBootstrapOk,
): void {
  scene.cameras.main.setBackgroundColor("#0d1612");
  const g = scene.add.graphics().setDepth(0);
  g.fillStyle(0x14231b, 1).fillRect(0, 0, GAME.width, GAME.height);
  g.fillStyle(0x1d3328, 1).fillRoundedRect(MAP_X, MAP_Y, MAP_W, MAP_H, 28);
  g.lineStyle(3, 0x3f6b52, 1).strokeRoundedRect(MAP_X, MAP_Y, MAP_W, MAP_H, 28);

  const startX = MAP_X + 70;
  const startY = MAP_Y + MAP_H - 90;
  g.lineStyle(12, 0x33523f, 1);
  g.beginPath();
  g.moveTo(startX, startY);
  g.lineTo(MAP_X + MAP_W / 2, MAP_Y + MAP_H / 2);
  g.lineTo(MAP_X + MAP_W - 80, MAP_Y + 110);
  g.strokePath();

  boot.map.spawnZones.forEach((zone, index) => {
    const x = MAP_X + 110 + (index % 2) * 210;
    const y = MAP_Y + 130 + Math.floor(index / 2) * 150;
    g.fillStyle(0x4a2e23, 1).fillCircle(x, y, 34);
    g.lineStyle(3, 0xc08a53, 1).strokeCircle(x, y, 34);
    scene.add
      .text(
        x,
        y + 46,
        zone,
        uiTextStyle(scene, { fontSize: "13px", color: PALETTE_CSS.amber200 }),
      )
      .setOrigin(0.5);
  });

  // Player marker at the trail start.
  g.fillStyle(0x3b82f6, 1).fillCircle(startX, startY, 15);
  g.lineStyle(3, 0xffffff, 1).strokeCircle(startX, startY, 15);

  const centerX = GAME.width / 2;
  scene.add
    .text(
      centerX,
      66,
      boot.map.locationLabel,
      uiTextStyle(scene, {
        fontSize: "28px",
        color: PALETTE_CSS.zinc100,
        align: "center",
      }),
    )
    .setOrigin(0.5);
  scene.add
    .text(
      centerX,
      106,
      boot.activity.label,
      uiTextStyle(scene, {
        fontSize: "18px",
        color: PALETTE_CSS.zinc300,
        align: "center",
      }),
    )
    .setOrigin(0.5);
  scene.add
    .text(
      centerX,
      134,
      `HP ${boot.playerHp}/${boot.playerHpMax}`,
      uiTextStyle(scene, {
        fontSize: "14px",
        color: PALETTE_CSS.green400,
        align: "center",
      }),
    )
    .setOrigin(0.5);
}
