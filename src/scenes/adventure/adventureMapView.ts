import type Phaser from "phaser";
import { GAME } from "../../config";
import type { AdventureBootstrapOk } from "../../systems/adventureBootstrap";
import { uiTextStyle } from "../../ui/layout/uiTextStyle";
import { PALETTE_CSS } from "../../ui/theme/uiPalette";
import { ADVENTURE_MAP_RECT as MAP, ADVENTURE_PROPS } from "./adventureLayout";

export type AdventureMapViewHandle = {
  playerHpText: Phaser.GameObjects.Text;
};

/** Top HUD rows, kept inside the Defense top band above its frame edge. */
export const ADVENTURE_TOP_HUD_Y = {
  title: 36,
  activity: 64,
  route: 84,
  hpRoute: 101,
  hp: 92,
  objective: 120,
  info: 142,
} as const;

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
  const bg = scene.add.graphics().setDepth(0);
  bg.fillStyle(0x14231b, 1).fillRect(0, 0, GAME.width, GAME.height);
  // Mist hunt map art: use the generated grove background when it is loaded,
  // falling back to the flat moss plate otherwise.
  if (scene.textures.exists("adv_mist_hunt_map")) {
    const img = scene.add
      .image(MAP.x + MAP.w / 2, MAP.y + MAP.h / 2, "adv_mist_hunt_map")
      .setDepth(1);
    const scale = Math.max(MAP.w / img.width, MAP.h / img.height);
    img.setScale(scale);
    const maskG = scene.add.graphics();
    maskG
      .fillStyle(0xffffff, 1)
      .fillRoundedRect(MAP.x, MAP.y, MAP.w, MAP.h, 28);
    img.setMask(maskG.createGeometryMask());
  } else {
    bg.fillStyle(0x1d3328, 1).fillRoundedRect(MAP.x, MAP.y, MAP.w, MAP.h, 28);
  }
  const g = scene.add.graphics().setDepth(2);
  g.lineStyle(3, 0x3f6b52, 1).strokeRoundedRect(MAP.x, MAP.y, MAP.w, MAP.h, 28);

  const startX = MAP.x + 70;
  const startY = MAP.y + MAP.h - 90;
  g.lineStyle(12, 0x33523f, 1);
  g.beginPath();
  g.moveTo(startX, startY);
  g.lineTo(MAP.x + MAP.w / 2, MAP.y + MAP.h / 2);
  g.lineTo(MAP.x + MAP.w - 80, MAP.y + 110);
  g.strokePath();

  // Solid stage props: visible rocks the nav grid paths around.
  for (const prop of ADVENTURE_PROPS) {
    g.fillStyle(0x26362e, 1).fillEllipse(prop.x, prop.y, prop.w, prop.h);
    g.lineStyle(3, 0x4d6a58, 1).strokeEllipse(prop.x, prop.y, prop.w, prop.h);
    g.fillStyle(0x344d3e, 0.75).fillEllipse(
      prop.x - prop.w * 0.12,
      prop.y - prop.h * 0.14,
      prop.w * 0.45,
      prop.h * 0.35,
    );
  }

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
      .setOrigin(0.5)
      .setDepth(3);
  });

  // Top HUD band copy (depth 200, over the combat chrome at depth 40).
  const centerX = GAME.width / 2;
  const routeObjective = boot.route?.objective;
  scene.add
    .text(
      centerX,
      ADVENTURE_TOP_HUD_Y.title,
      boot.map.locationLabel,
      uiTextStyle(scene, {
        fontSize: "26px",
        color: "#e8c46a",
        align: "center",
      }),
    )
    .setOrigin(0.5)
    .setDepth(200);
  scene.add
    .text(
      centerX,
      ADVENTURE_TOP_HUD_Y.activity,
      boot.activity.label,
      uiTextStyle(scene, {
        fontSize: "16px",
        color: PALETTE_CSS.zinc300,
        align: "center",
      }),
    )
    .setOrigin(0.5)
    .setDepth(200);
  if (routeObjective) {
    scene.add
      .text(
        centerX,
        ADVENTURE_TOP_HUD_Y.route,
        routeObjective,
        uiTextStyle(scene, {
          fontSize: "12px",
          color: PALETTE_CSS.amber200,
          align: "center",
        }),
      )
      .setOrigin(0.5)
      .setDepth(200);
  }
  const playerHpText = scene.add
    .text(
      centerX,
      routeObjective ? ADVENTURE_TOP_HUD_Y.hpRoute : ADVENTURE_TOP_HUD_Y.hp,
      `HP ${boot.playerHp}/${boot.playerHpMax}`,
      uiTextStyle(scene, {
        fontSize: "13px",
        color: PALETTE_CSS.green400,
        align: "center",
      }),
    )
    .setOrigin(0.5)
    .setDepth(200);
  return { playerHpText };
}
