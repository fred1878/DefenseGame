import type Phaser from "phaser";
import { GAME } from "../../config";
import type { AdventureBootstrapOk } from "../../systems/adventureBootstrap";
import { uiTextStyle } from "../../ui/layout/uiTextStyle";
import { PALETTE_CSS } from "../../ui/theme/uiPalette";
import {
  ADVENTURE_MAP_RECT as MAP,
  adventureMapLayout,
} from "./adventureLayout";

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

/** Texture key for one map's optional backdrop image. */
export function adventureMapArtKey(mapId: string): string {
  return `adv_art_${mapId.replace(/[^a-z0-9]+/gi, "_")}`;
}

/**
 * Draw the adventure stage: a map backdrop image when the map row names one,
 * else the map's ground colour plate. Props, trail, start and spawn zone
 * markers all come from the map row. The Player entity draws the hero.
 */
export function drawAdventureMap(
  scene: Phaser.Scene,
  boot: AdventureBootstrapOk,
): AdventureMapViewHandle {
  const layout = adventureMapLayout(boot.map);
  scene.cameras.main.setBackgroundColor("#0d1612");
  const bg = scene.add.graphics().setDepth(0);
  bg.fillStyle(0x14231b, 1).fillRect(0, 0, GAME.width, GAME.height);
  const artKey = adventureMapArtKey(boot.map.id);
  if (boot.map.artImage && scene.textures.exists(artKey)) {
    const img = scene.add
      .image(MAP.x + MAP.w / 2, MAP.y + MAP.h / 2, artKey)
      .setDepth(1);
    const scale = Math.max(MAP.w / img.width, MAP.h / img.height);
    img.setScale(scale);
    const maskG = scene.add.graphics();
    maskG
      .fillStyle(0xffffff, 1)
      .fillRoundedRect(MAP.x, MAP.y, MAP.w, MAP.h, 28);
    img.setMask(maskG.createGeometryMask());
  } else {
    bg.fillStyle(layout.ground, 1).fillRoundedRect(
      MAP.x,
      MAP.y,
      MAP.w,
      MAP.h,
      28,
    );
  }
  const g = scene.add.graphics().setDepth(2);
  g.lineStyle(3, layout.accent, 1).strokeRoundedRect(
    MAP.x,
    MAP.y,
    MAP.w,
    MAP.h,
    28,
  );

  const start = layout.playerStart;
  const firstZone = boot.map.spawnZones[0];
  const trailEnd = firstZone
    ? layout.zonePosition(firstZone)
    : { x: MAP.x + MAP.w - 80, y: MAP.y + 110 };
  g.lineStyle(12, layout.accent, 0.75);
  g.beginPath();
  g.moveTo(start.x, start.y);
  g.lineTo(MAP.x + MAP.w / 2, MAP.y + MAP.h / 2);
  g.lineTo(trailEnd.x, trailEnd.y);
  g.strokePath();

  g.fillStyle(0xcaa76a, 0.85);
  g.fillCircle(start.x, start.y, 8);

  // Solid stage props from the map row: visible rocks the nav grid paths around.
  for (const prop of layout.props) {
    g.fillStyle(0x26362e, 1).fillEllipse(prop.x, prop.y, prop.w, prop.h);
    g.lineStyle(3, layout.accent, 1).strokeEllipse(
      prop.x,
      prop.y,
      prop.w,
      prop.h,
    );
    g.fillStyle(0x344d3e, 0.75).fillEllipse(
      prop.x - prop.w * 0.12,
      prop.y - prop.h * 0.14,
      prop.w * 0.45,
      prop.h * 0.35,
    );
  }

  for (const zone of boot.map.spawnZones) {
    const point = layout.zonePosition(zone);
    g.fillStyle(0x4a2e23, 1).fillCircle(point.x, point.y, 34);
    g.lineStyle(3, 0xc08a53, 1).strokeCircle(point.x, point.y, 34);
    scene.add
      .text(
        point.x,
        point.y + 46,
        zone,
        uiTextStyle(scene, { fontSize: "13px", color: PALETTE_CSS.amber200 }),
      )
      .setOrigin(0.5)
      .setDepth(3);
  }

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
