import type Phaser from "phaser";
import { PALETTE_CSS } from "../../ui/theme/uiPalette";
import { isNativeApp } from "../../appUpdate/isNativeApp";
import {
  formatUpdateStatus,
  type UpdateStatus,
} from "../../appUpdate/checkForUpdate";
import { getEmbeddedBuildId, townBuildIdLine } from "../../buildId";
import { GAME } from "../../config";
import type { DataStore } from "../../core/data/DataStore";
import type { SaveGame } from "../../core/save/saveTypes";
import {
  fullscreenAvailable,
  toggleFullscreen,
} from "../../ui/layout/fullscreen";
import {
  debugButtonPosition,
  readSafeInsets,
  TOWN_HEADER_ICON,
  TOWN_MENU_BUTTON,
  TOWN_BOTTOM_BAR_H,
  TOWN_NIGHT_PLATE,
  TOWN_PURSE,
  TOWN_TOP_BAR_H,
  townFullscreenButtonPosition,
  townGearButtonPosition,
  townPursePosition,
  townStatusTextTopY,
  townStatusTextX,
  townStatusWrapWidth,
  townTalentsButtonPosition,
  townTitleY,
  townUpdateButtonPosition,
} from "../../ui/layout/screenLayout";
import { uiTextStyle } from "../../ui/layout/uiTextStyle";
import { addUiFrame } from "../../ui/layout/uiFrame";
import { rerenderTextsWhenFontReady } from "../../ui/layout/uiTextStyle";
import { TOWN_STAGE_NAMES } from "../../config/townGrowth";
import { TOWN_ISO_TEXTURE } from "../../content/townIsoAssets";
import { uiPartKey } from "../../content/uiParts";
import type { TownGrowthView } from "../../world/townIso/townGrowth";
import {
  createTownIconButton,
  createTownMenuButton,
  type TouchButton,
} from "./townMenuButtons";

const HUD_DEPTH = 150;
const GOLD_TEXT = "#F2C75C";
const PARCHMENT = "#E8DCC0";
/** Secondary status lines (wall, build) beside the night plate. */
const STATUS_DIM = "#B9AD95";
const NIGHT_LABEL = "#CFE0F7";
const NIGHT_NUMBER = "#F4F9FF";
/** Canvas-renderer fallback for the night plate (nine-slice frames are WebGL only). */
const NIGHT_PLATE_FILL = 0x141c2c;
const NIGHT_PLATE_STROKE = 0xc8963e;
const NIGHT_GAP = 10;

function hudText(
  scene: Phaser.Scene,
  px: number,
  color: string,
): Phaser.Types.GameObjects.Text.TextStyle {
  return uiTextStyle(scene, {
    fontSize: `${px}px`,
    fontStyle: "bold",
    color,
    stroke: "#0b0908",
    strokeThickness: px > 14 ? 4 : 3,
  });
}

/** Gothic bar from a full-width 540 px panel (only the middle rows stretch). */
function addHudBar(
  scene: Phaser.Scene,
  key: string,
  y: number,
  h: number,
  top: number,
  bottom: number,
): void {
  if (!scene.textures?.exists?.(key) || !scene.add?.nineslice) return;
  scene.add
    .nineslice(0, y, key, undefined, GAME.width, h, 16, 16, top, bottom)
    .setOrigin(0)
    .setDepth(HUD_DEPTH);
}

export type TownHud = {
  /** Wall / build lines beside the night plate (also shows transient tap messages). */
  statusText: Phaser.GameObjects.Text;
  /** Night plate, gold purse, town level / growth bar. Town level is a placeholder (config/townGrowth.ts). */
  update: (save: SaveGame, growth: TownGrowthView) => void;
};

/** Gold-trim night plate under the title: "Night" + the night number, centred. */
function createNightPlate(scene: Phaser.Scene): (night: number) => void {
  const P = TOWN_NIGHT_PLATE;
  const frame = addUiFrame(scene, "nightPlate", P.x, P.y, P.width, P.height);
  if (frame) frame.setDepth(HUD_DEPTH + 1);
  else {
    scene.add
      .rectangle(P.x, P.y + 6, P.width, P.height - 6, NIGHT_PLATE_FILL)
      .setOrigin(0)
      .setStrokeStyle(2, NIGHT_PLATE_STROKE)
      .setDepth(HUD_DEPTH + 1);
  }
  // Text centre: the plate body sits under the 15 px crest slice, over the 6 px bottom rim.
  // Nudge 4 px down so the label and number sit optically in the box.
  const midY = P.y + 15 + (P.height - 21) / 2 + 4;
  const label = scene.add
    .text(0, midY, "Night", hudText(scene, 17, NIGHT_LABEL))
    .setOrigin(0, 0.5)
    .setDepth(HUD_DEPTH + 2);
  const num = scene.add
    .text(0, midY, "", hudText(scene, 24, NIGHT_NUMBER))
    .setOrigin(0, 0.5)
    .setDepth(HUD_DEPTH + 2);
  const layout = (): void => {
    const total = label.width + NIGHT_GAP + num.width;
    const left = Math.round(P.x + (P.width - total) / 2);
    label.setX(left);
    num.setX(left + label.width + NIGHT_GAP);
  };
  let shown: number | null = null;
  rerenderTextsWhenFontReady(
    '700 17px "Pixelify Sans"',
    () => [label, num],
    layout,
  );
  return (night: number) => {
    if (night === shown) return;
    shown = night;
    num.setText(String(night));
    layout();
  };
}

/** Gothic top bar (title, night plate, status, gold) and bottom bar (town level + growth). */
export function createTownHeader(scene: Phaser.Scene): TownHud {
  // Camera clear instead of a full-screen rectangle: the baked town world covers the screen,
  // and every full-screen layer is costly under software-rendered WebGL.
  scene.cameras?.main?.setBackgroundColor(0x0e0d10);
  addHudBar(scene, TOWN_ISO_TEXTURE.topBar, 0, TOWN_TOP_BAR_H, 16, 32);
  const bottomY = GAME.height - TOWN_BOTTOM_BAR_H;
  addHudBar(
    scene,
    TOWN_ISO_TEXTURE.bottomBar,
    bottomY,
    TOWN_BOTTOM_BAR_H,
    34,
    16,
  );

  const titleY = townTitleY();
  scene.add
    .image(46, titleY, uiPartKey("ed-moon"))
    .setDisplaySize(20, 20)
    .setDepth(HUD_DEPTH + 1);
  const title = scene.add
    .text(62, titleY, "Town — Day", hudText(scene, 24, GOLD_TEXT))
    .setOrigin(0, 0.5)
    .setDepth(HUD_DEPTH + 1);

  const setNight = createNightPlate(scene);

  const statusText = scene.add
    .text(
      townStatusTextX(),
      townStatusTextTopY(),
      "",
      uiTextStyle(scene, {
        fontSize: "13px",
        color: STATUS_DIM,
        stroke: "#0b0908",
        strokeThickness: 3,
        lineSpacing: 1,
        wordWrap: { width: townStatusWrapWidth() },
      }),
    )
    .setOrigin(0, 0)
    .setDepth(HUD_DEPTH + 1);

  const purse = townPursePosition();
  const goldW = TOWN_PURSE.width;
  const goldH = TOWN_PURSE.height;
  const goldPill = addUiFrame(scene, "plate", purse.x, purse.y, goldW, goldH);
  goldPill?.setDepth(HUD_DEPTH + 1);
  scene.add
    .image(purse.x + 16, titleY, uiPartKey("da-gem-gold"))
    .setDisplaySize(16, 15)
    .setDepth(HUD_DEPTH + 2);
  const goldText = scene.add
    .text(purse.x + goldW - 12, titleY, "0", hudText(scene, 20, "#FBBF24"))
    .setOrigin(1, 0.5)
    .setDepth(HUD_DEPTH + 2);

  const lvY = bottomY + 40;
  const lvText = scene.add
    .text(18, lvY, "", hudText(scene, 18, GOLD_TEXT))
    .setOrigin(0, 0.5)
    .setDepth(HUD_DEPTH + 1);
  const hintText = scene.add
    .text(0, lvY + 1, "", hudText(scene, 13, PARCHMENT))
    .setOrigin(0, 0.5)
    .setDepth(HUD_DEPTH + 1);
  const barX = 16;
  const barY = lvY + 16;
  const barW = GAME.width - 32;
  const barH = 12;
  const track = scene.add
    .rectangle(barX, barY, barW, barH, 0x15120f)
    .setOrigin(0)
    .setStrokeStyle(2, 0x6b5a3a)
    .setDepth(HUD_DEPTH + 1);
  const fill = scene.add
    .image(barX + 2, barY + 2, uiPartKey("da-fill-gold-hi"))
    .setOrigin(0)
    .setDepth(HUD_DEPTH + 2);
  void track;

  let shownGold: number | null = null;
  let shownGrowth = "";
  const update = (save: SaveGame, growth: TownGrowthView): void => {
    setNight(save.night);
    if (save.gold !== shownGold) {
      shownGold = save.gold;
      goldText.setText(String(save.gold));
    }
    const growthKey = `${growth.townLevel}|${growth.stage}|${growth.nextStageTownLevel}|${growth.progress}`;
    if (growthKey === shownGrowth) return;
    shownGrowth = growthKey;
    lvText.setText(`Town Lv ${growth.townLevel}`);
    const stageName = TOWN_STAGE_NAMES[growth.stage];
    hintText.setText(
      growth.nextStageTownLevel === null
        ? `${stageName} · Max stage`
        : `${stageName} · Grows at Town Lv ${growth.nextStageTownLevel}`,
    );
    hintText.setX(lvText.x + lvText.width + 10);
    const w = Math.max(0, (barW - 4) * growth.progress);
    fill.setDisplaySize(Math.max(1, w), barH - 4).setVisible(w > 0);
  };

  rerenderTextsWhenFontReady(
    '700 24px "Pixelify Sans"',
    () => [title, statusText, goldText, lvText, hintText],
    () => hintText.setX(lvText.x + lvText.width + 10),
  );

  return { statusText, update };
}

export type TownHeaderButtons = {
  debugButton: TouchButton;
  gearButton: TouchButton;
  talentsButton: TouchButton;
  fullscreenButton: TouchButton;
  updateButton?: TouchButton;
  /** Show (or hide) the unspent-vigil badge on the Talents button. */
  setTalentVigils: (n: number) => void;
};

/** Debug cog, Talents / Gear menu buttons, fullscreen icon (+ native update icon). */
export function createTownHeaderButtons(
  scene: Phaser.Scene,
  handlers: {
    onDebug: () => void;
    onGear: () => void;
    onTalents: () => void;
    /** Unspent vigils to badge on the Talents button. */
    vigils?: number;
  },
): TownHeaderButtons {
  const safe = readSafeInsets();
  const debugButton = createTownIconButton(scene, {
    pos: debugButtonPosition(scene, safe),
    size: TOWN_MENU_BUTTON.debugSize,
    icon: "dg-debug",
    onTap: () => handlers.onDebug(),
    dim: true,
  });
  const gearButton = createTownMenuButton(scene, {
    pos: townGearButtonPosition(scene, safe),
    width: TOWN_MENU_BUTTON.gearWidth,
    label: "Gear",
    icon: "dg-gear",
    onTap: () => handlers.onGear(),
  });
  gearButton.container.setData("testid", "town-gear");
  const talentsButton = createTownMenuButton(scene, {
    pos: townTalentsButtonPosition(scene, safe),
    width: TOWN_MENU_BUTTON.talentsWidth,
    label: "Talents",
    icon: "dg-talents",
    onTap: () => handlers.onTalents(),
  });
  talentsButton.container.setData("testid", "town-talents");

  // Unspent-vigil badge on the Talents crest, so a night's reward is visible
  // without opening the screen.
  const badge = scene.add.graphics();
  const badgeText = scene.add
    .text(
      0,
      0,
      "",
      uiTextStyle(scene, {
        fontSize: "11px",
        color: "#1A1410",
        fontStyle: "bold",
      }),
    )
    .setOrigin(0.5);
  const badgeNode = scene.add.container(0, 0, [badge, badgeText]);
  badgeNode.setPosition(
    TOWN_MENU_BUTTON.talentsWidth / 2 - 8,
    -TOWN_MENU_BUTTON.height / 2 + 7,
  );
  talentsButton.container.add(badgeNode);
  const setTalentVigils = (n: number): void => {
    const vigils = Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
    badgeNode.setVisible(vigils > 0);
    badge.clear();
    if (vigils <= 0) {
      badgeText.setText("");
      return;
    }
    badge.fillStyle(0xf2c75c, 1).fillCircle(0, 0, 9);
    badge.lineStyle(1.5, 0x1a1410, 1).strokeCircle(0, 0, 9);
    badgeText.setText(vigils > 9 ? "9+" : String(vigils));
  };
  setTalentVigils(handlers.vigils ?? 0);

  const fullscreenButton = createTownIconButton(scene, {
    pos: townFullscreenButtonPosition(),
    size: TOWN_HEADER_ICON,
    icon: "dg-fullscreen",
    onTap: () => toggleFullscreen(scene.scale),
    activateOn: "pointerup",
    // iOS Safari has no Fullscreen API for the canvas: the icon stays, dimmed.
    dim: !fullscreenAvailable(scene.scale),
  });

  const nativeButtons = isNativeApp() ? createTownUpdateButton(scene) : {};

  return {
    debugButton,
    gearButton,
    talentsButton,
    fullscreenButton,
    setTalentVigils,
    ...nativeButtons,
  };
}

/** Native-only update icon left of fullscreen; its status text sits under the top bar. */
function createTownUpdateButton(scene: Phaser.Scene): {
  updateButton: TouchButton;
} {
  const pos = townUpdateButtonPosition();
  const statusText = scene.add
    .text(
      townPursePosition().x + TOWN_PURSE.width,
      TOWN_TOP_BAR_H + 4,
      "",
      uiTextStyle(scene, {
        fontSize: "12px",
        color: PALETTE_CSS.blue300,
        align: "right",
        stroke: "#0b0908",
        strokeThickness: 3,
        wordWrap: { width: 240 },
      }),
    )
    .setOrigin(1, 0)
    .setDepth(200);

  let inFlight = false;
  const setStatus = (status: UpdateStatus): void => {
    statusText.setText(formatUpdateStatus(status));
  };

  const updateButton = createTownIconButton(scene, {
    pos,
    size: TOWN_HEADER_ICON,
    icon: "dg-update",
    onTap: () => {
      if (inFlight) return;
      inFlight = true;
      void import("../../appUpdate/runCheckForUpdate")
        .then(({ runCheckForUpdate }) => runCheckForUpdate(setStatus))
        .catch((err: unknown) => {
          const message =
            err instanceof Error ? err.message : "Update check failed";
          setStatus({ kind: "error", message });
        })
        .finally(() => {
          inFlight = false;
        });
    },
  });

  return { updateButton };
}

/** Status block text: wall and build id lines (night is on its plate, gold in the purse). */
export function formatTownStatus(save: SaveGame, store: DataStore): string {
  const wall = save.buildings.wall ?? 0;
  const wallDef = store.buildings.wall;
  const wallCost =
    wall < (wallDef?.maxLevel ?? 0) ? wallDef?.costByLevel[wall] : undefined;
  const embedded = getEmbeddedBuildId();
  const urlB =
    typeof window !== "undefined"
      ? new URL(window.location.href).searchParams.get("b")
      : null;
  return [
    `Wall L${wall} (HP ${save.townWallHp}/${save.townWallHpMax})${wallCost !== undefined ? ` — next ${wallCost}g` : ""}`,
    townBuildIdLine(embedded, urlB),
  ].join("\n");
}
