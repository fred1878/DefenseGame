import type Phaser from "phaser";
import { GAME } from "../../config";
import type { AdventureBootstrapOk } from "../../systems/adventureBootstrap";
import { uiTextStyle } from "../../ui/layout/uiTextStyle";
import { PALETTE_CSS } from "../../ui/theme/uiPalette";
import { ADVENTURE_MAP_RECT as MAP } from "./adventureLayout";

export type AdventureMapViewHandle = {
  playerHpText: Phaser.GameObjects.Text;
};

/**
 * Draw the WP7/WP8 adventure stage: new adventure art (dark moss plate, trail,
 * zone markers), not a defense field or wall kit. Zone markers come from
 * `adventure-maps.json` `spawnZones`. The Player entity draws the hero.
 */
export function drawAdventureMap(
  scene: Phaser.Scene,
  boot: AdventureBootstrapOk,
): AdventureMapViewHandle {
  scene.cameras.main.setBackgroundColor("#0d1612");
  const g = scene.add.graphics().setDepth(0);
  g.fillStyle(0x14231b, 1).fillRect(0, 0, GAME.width, GAME.height);
  g.fillStyle(0x1d3328, 1).fillRoundedRect(MAP.x, MAP.y, MAP.w, MAP.h, 28);
  g.lineStyle(3, 0x3f6b52, 1).strokeRoundedRect(MAP.x, MAP.y, MAP.w, MAP.h, 28);

  const startX = MAP.x + 70;
  const startY = MAP.y + MAP.h - 90;
  g.lineStyle(12, 0x33523f, 1);
  g.beginPath();
  g.moveTo(startX, startY);
  g.lineTo(MAP.x + MAP.w / 2, MAP.y + MAP.h / 2);
  g.lineTo(MAP.x + MAP.w - 80, MAP.y + 110);
  g.strokePath();

  boot.map.spawnZones.forEach((zone, index) => {
    const x = MAP.x + 110 + (index % 2) * 210;
    const y = MAP.y + 130 + Math.floor(index / 2) * 150;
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

  const centerX = GAME.width / 2;
  const routeObjective = boot.route?.objective;
  scene.add
    .text(
      centerX,
      routeObjective ? 56 : 66,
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
      routeObjective ? 86 : 106,
      boot.activity.label,
      uiTextStyle(scene, {
        fontSize: "18px",
        color: PALETTE_CSS.zinc300,
        align: "center",
      }),
    )
    .setOrigin(0.5);
  if (routeObjective) {
    scene.add
      .text(
        centerX,
        108,
        routeObjective,
        uiTextStyle(scene, {
          fontSize: "13px",
          color: PALETTE_CSS.amber200,
          align: "center",
        }),
      )
      .setOrigin(0.5);
  }
  const playerHpText = scene.add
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
  return { playerHpText };
}
