import type Phaser from "phaser";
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
  TOWN_NIGHT_COUNTER,
  TOWN_PURSE,
  TOWN_TOP_BAR_H,
  townBottomBarTop,
  townBottomContentLeft,
  townBottomContentRight,
  townFullscreenButtonPosition,
  townGearButtonPosition,
  townGrowthBarY,
  townLevelRowY,
  townMenuRowBaseline,
  townNightCounterLeft,
  townPursePosition,
  townStatusTextTopY,
  townStatusTextX,
  townStatusWrapWidth,
  townTalentsButtonPosition,
  townTitleY,
} from "../../ui/layout/screenLayout";
import { uiTextStyle } from "../../ui/layout/uiTextStyle";
import { addUiFrame } from "../../ui/layout/uiFrame";
import { rerenderTextsWhenFontReady } from "../../ui/layout/uiTextStyle";
import { TOWN_STAGE_NAMES } from "../../config/townGrowth";
import { TOWN_ISO_TEXTURE } from "../../content/townIsoAssets";
import { uiPartKey } from "../../content/uiParts";
import { uiIconFrame } from "../../ui/icons/uiIcons";
import { fitTextShrinking } from "../../ui/gearPanel/dgPanelKit";
import { DG_THEME, hexToInt } from "../../ui/theme/dgTheme";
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
/** Dim gold for the NIGHT label; the numeral takes the header's bright gold. */
const NIGHT_LABEL = "#C9A45E";
const NIGHT_NUMBER = "#F2C75C";
/** Hairline divider between the text column and the moon. */
const NIGHT_RULE = 0x6e5634;
/**
 * Purse number: shrinks from 20 px down to 10 px before the coin, which keeps a
 * 9-digit purse whole (only absurd amounts trim to "…").
 */
const PURSE_GOLD_PX = 20;
const PURSE_GOLD_MIN_PX = 10;
/** Coin centre 20 px into the 110 px purse plate; the number keeps 5 px off it. */
const PURSE_COIN_X = 20;
const PURSE_COIN_PX = 18;
/** Right inset of the number inside the plate. */
const PURSE_TEXT_R = 12;
/** Widest number that clears the coin: 64 px at the shipped plate size. */
const PURSE_GOLD_MAX_W =
  TOWN_PURSE.width - (PURSE_COIN_X + PURSE_COIN_PX / 2 + 5) - PURSE_TEXT_R;
/** One status line (13 px text with lineSpacing 1). */
const STATUS_LINE_H = 17;
/** Wall-cost cluster: gap after "— next", 12 px coin, gap to the amount. */
const STATUS_COST_GAP = 4;
const STATUS_COIN_PX = 12;
const STATUS_AMOUNT_GAP = 2;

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
  /** Wall line in the header's left column (its cost hangs off it as a coin + amount). */
  statusText: Phaser.GameObjects.Text;
  /** Night counter, gold purse, town level / growth bar. Town level is a placeholder (config/townGrowth.ts). */
  update: (save: SaveGame, growth: TownGrowthView) => void;
  /** Wall + cost and build lines from the save (also restores them after a message). */
  showStatus: (save: SaveGame, store: DataStore) => void;
  /** Transient tap message in place of the status block. */
  showMessage: (message: string) => void;
};

/**
 * Night counter in the bar's centre: NIGHT over the number on the left, a
 * hairline rule, and the moon to its right. The label column is measured and the
 * group recentred when the pixel face lands, so it cannot drift off the box.
 */
function createNightCounter(scene: Phaser.Scene): (night: number) => void {
  const C = TOWN_NIGHT_COUNTER;
  const label = scene.add
    .text(0, C.labelY, "NIGHT", hudText(scene, C.labelSize, NIGHT_LABEL))
    .setOrigin(0)
    .setLetterSpacing(2)
    .setDepth(HUD_DEPTH + 2);
  const num = scene.add
    .text(0, C.numY, "", hudText(scene, C.numSize, NIGHT_NUMBER))
    .setOrigin(0.5, 0)
    .setDepth(HUD_DEPTH + 2);
  const rule = scene.add
    .rectangle(0, C.ruleY, C.ruleWidth, C.ruleH, NIGHT_RULE)
    .setOrigin(0)
    .setDepth(HUD_DEPTH + 1);
  const moon = scene.add
    .image(0, C.moonY, uiPartKey("ed-moon"))
    .setOrigin(0)
    .setDisplaySize(C.moonSize, C.moonSize)
    .setDepth(HUD_DEPTH + 1);
  /** Recentre from the label's current width, then hang the rule and moon off it. */
  const layout = (): void => {
    const left = townNightCounterLeft(label.width);
    label.setX(left);
    num.setX(left + label.width / 2);
    rule.setX(left + label.width + C.gap);
    moon.setX(rule.x + C.ruleWidth + C.gap);
  };
  layout();
  // The pixel face lands after first paint: re-measure and re-centre once it has.
  rerenderTextsWhenFontReady(
    `700 ${C.labelSize}px "Pixelify Sans"`,
    () => [label],
    layout,
  );
  let shown: number | null = null;
  return (night: number) => {
    if (night === shown) return;
    shown = night;
    num.setText(String(night));
  };
}

/** Gothic top bar (status, night counter, gold) and bottom bar (town level + growth). */
export function createTownHeader(scene: Phaser.Scene): TownHud {
  // Camera clear instead of a full-screen rectangle: the baked town world covers the screen,
  // and every full-screen layer is costly under software-rendered WebGL.
  scene.cameras?.main?.setBackgroundColor(0x0e0d10);
  addHudBar(scene, TOWN_ISO_TEXTURE.topBar, 0, TOWN_TOP_BAR_H, 16, 32);
  // The bar and everything it carries ride above the home indicator as one unit.
  const safe = readSafeInsets();
  const bottomY = townBottomBarTop(GAME.height, safe);
  addHudBar(
    scene,
    TOWN_ISO_TEXTURE.bottomBar,
    bottomY,
    TOWN_BOTTOM_BAR_H,
    34,
    16,
  );

  const titleY = townTitleY();

  const setNight = createNightCounter(scene);

  const statusX = townStatusTextX();
  const statusTop = townStatusTextTopY();
  const statusStyle = () =>
    uiTextStyle(scene, {
      fontSize: "13px",
      color: STATUS_DIM,
      stroke: "#0b0908",
      strokeThickness: 3,
      lineSpacing: 1,
      wordWrap: { width: townStatusWrapWidth() },
    });
  const statusText = scene.add
    .text(statusX, statusTop, "", statusStyle())
    .setOrigin(0, 0)
    .setDepth(HUD_DEPTH + 1);
  const buildText = scene.add
    .text(statusX, statusTop + STATUS_LINE_H, "", statusStyle())
    .setOrigin(0, 0)
    .setDepth(HUD_DEPTH + 1);
  // The wall's "— next" cost is its own amount with the gold coin between, so the
  // currency reads like every other gold label in the game.
  const costText = scene.add
    .text(0, statusTop, "", statusStyle())
    .setOrigin(0, 0)
    .setDepth(HUD_DEPTH + 1);
  const costFrame = uiIconFrame(scene, "coins", STATUS_COIN_PX);
  const costIcon = costFrame
    ? scene.add
        .image(0, statusTop + STATUS_LINE_H / 2, costFrame.key, costFrame.frame)
        .setDisplaySize(STATUS_COIN_PX, STATUS_COIN_PX)
        .setTint(hexToInt(DG_THEME.accentGold))
        .setDepth(HUD_DEPTH + 2)
    : null;
  /** Amount hangs off the wall line: [— next] 4 px [coin 12] 2 px [100g]. */
  const layoutStatusCost = (): void => {
    const x = statusText.x + statusText.width + STATUS_COST_GAP;
    costIcon?.setX(x + STATUS_COIN_PX / 2);
    costText.setX(x + STATUS_COIN_PX + STATUS_AMOUNT_GAP);
  };
  const setCostVisible = (visible: boolean): void => {
    costText.setVisible(visible);
    costIcon?.setVisible(visible);
  };
  const showStatus = (save: SaveGame, store: DataStore): void => {
    const view = townStatusView(save, store);
    statusText.setText(view.wall);
    buildText.setText(view.build).setVisible(true);
    costText.setText(view.cost ?? "");
    setCostVisible(view.cost !== null);
    layoutStatusCost();
  };
  /** Transient tap message in place of the status block; the next showStatus restores it. */
  const showMessage = (message: string): void => {
    statusText.setText(message);
    buildText.setVisible(false);
    setCostVisible(false);
  };

  const purse = townPursePosition();
  const goldW = TOWN_PURSE.width;
  const goldH = TOWN_PURSE.height;
  const goldPill = addUiFrame(scene, "plate", purse.x, purse.y, goldW, goldH);
  goldPill?.setDepth(HUD_DEPTH + 1);
  // Same `coins` icon as the trader / blacksmith gold pill (accentGold tint), so the
  // purse reads as the same currency everywhere. It ships with the town boot assets.
  const purseFrame = uiIconFrame(scene, "coins", PURSE_COIN_PX);
  if (purseFrame) {
    scene.add
      .image(purse.x + PURSE_COIN_X, titleY, purseFrame.key, purseFrame.frame)
      .setDisplaySize(PURSE_COIN_PX, PURSE_COIN_PX)
      .setTint(hexToInt(DG_THEME.accentGold))
      .setDepth(HUD_DEPTH + 2);
  }
  const goldText = scene.add
    .text(
      purse.x + goldW - PURSE_TEXT_R,
      titleY,
      "0",
      hudText(scene, PURSE_GOLD_PX, "#FBBF24"),
    )
    .setOrigin(1, 0.5)
    .setDepth(HUD_DEPTH + 2);

  // The level line and the growth bar share the menu row's content column.
  const lvY = townLevelRowY(GAME.height, safe);
  const contentX = townBottomContentLeft(safe);
  const lvText = scene.add
    .text(contentX, lvY, "", hudText(scene, 18, GOLD_TEXT))
    .setOrigin(0, 0.5)
    .setDepth(HUD_DEPTH + 1);
  const hintText = scene.add
    .text(0, lvY + 1, "", hudText(scene, 13, PARCHMENT))
    .setOrigin(0, 0.5)
    .setDepth(HUD_DEPTH + 1);
  const barY = townGrowthBarY(GAME.height, safe);
  const barW = townBottomContentRight(GAME.width, safe) - contentX;
  const barH = 12;
  const track = scene.add
    .rectangle(contentX, barY, barW, barH, 0x15120f)
    .setOrigin(0)
    .setStrokeStyle(2, 0x6b5a3a)
    .setDepth(HUD_DEPTH + 1);
  const fill = scene.add
    .image(contentX + 2, barY + 2, uiPartKey("da-fill-gold-hi"))
    .setOrigin(0)
    .setDepth(HUD_DEPTH + 2);
  void track;

  let shownGold: number | null = null;
  let shownGrowth = "";
  const update = (save: SaveGame, growth: TownGrowthView): void => {
    setNight(save.night);
    if (save.gold !== shownGold) {
      shownGold = save.gold;
      // A big purse shrinks rather than running under the coin; resetting the size
      // first lets it grow back once gold is spent.
      goldText.setFontSize(PURSE_GOLD_PX);
      fitTextShrinking(
        goldText,
        String(save.gold),
        PURSE_GOLD_MAX_W,
        PURSE_GOLD_MIN_PX,
      );
    }
    const growthKey = `${growth.townLevel}|${growth.stage}|${growth.nextStageTownLevel}|${growth.progress}`;
    if (growthKey === shownGrowth) return;
    shownGrowth = growthKey;
    lvText.setText(`Town Lv ${growth.townLevel}`);
    const stageName = TOWN_STAGE_NAMES[growth.stage];
    hintText.setText(stageName);
    hintText.setX(lvText.x + lvText.width + 10);
    const w = Math.max(0, (barW - 4) * growth.progress);
    fill.setDisplaySize(Math.max(1, w), barH - 4).setVisible(w > 0);
  };

  rerenderTextsWhenFontReady(
    '700 24px "Pixelify Sans"',
    () => [statusText, goldText, lvText, hintText, buildText, costText],
    () => {
      hintText.setX(lvText.x + lvText.width + 10);
      layoutStatusCost();
    },
  );

  return { statusText, update, showStatus, showMessage };
}

export type TownHeaderButtons = {
  debugButton: TouchButton;
  gearButton: TouchButton;
  talentsButton: TouchButton;
  settingsButton: TouchButton;
  fullscreenButton: TouchButton;
  /** Show (or hide) the unspent-vigil badge on the Talents button. */
  setTalentVigils: (n: number) => void;
};

/** Debug cog, Talents / Gear menu buttons, fullscreen icon. */
export function createTownHeaderButtons(
  scene: Phaser.Scene,
  handlers: {
    onDebug: () => void;
    onGear: () => void;
    onTalents: () => void;
    onSettings?: () => void;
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

  const SETTINGS_WIDTH = 136;
  const debugPos = debugButtonPosition(scene, safe);
  const settingsButton = createTownMenuButton(scene, {
    pos: {
      x:
        debugPos.x +
        TOWN_MENU_BUTTON.debugSize / 2 +
        TOWN_MENU_BUTTON.gap +
        SETTINGS_WIDTH / 2,
      y:
        townMenuRowBaseline(scene.scale.height, safe) -
        TOWN_MENU_BUTTON.height / 2,
    },
    width: SETTINGS_WIDTH,
    label: "Settings",
    icon: "dg-update",
    onTap: () => handlers.onSettings?.(),
  });
  settingsButton.container.setData("testid", "town-settings");

  const fullscreenButton = createTownIconButton(scene, {
    pos: townFullscreenButtonPosition(),
    size: TOWN_HEADER_ICON,
    icon: "dg-fullscreen",
    onTap: () => toggleFullscreen(scene.scale),
    activateOn: "pointerup",
    // iOS Safari has no Fullscreen API for the canvas: the icon stays, dimmed.
    dim: !fullscreenAvailable(scene.scale),
  });

  return {
    debugButton,
    gearButton,
    talentsButton,
    settingsButton,
    fullscreenButton,
    setTalentVigils,
  };
}

/** Split of the status block so the wall's cost can carry the gold coin. */
export type TownStatusView = {
  /** Wall line, ending in "— next" only when there is an upgrade to price. */
  wall: string;
  /** The upgrade's gold, e.g. "100g"; null at max level. */
  cost: string | null;
  build: string;
};

/** Status block parts: wall (+ its cost) and build id (night is on its plate, gold in the purse). */
export function townStatusView(
  save: SaveGame,
  store: DataStore,
): TownStatusView {
  const wall = save.buildings.wall ?? 0;
  void store;
  const embedded = getEmbeddedBuildId();
  const urlB =
    typeof window !== "undefined"
      ? new URL(window.location.href).searchParams.get("b")
      : null;
  const wallLine = `Wall L${wall} (HP ${save.townWallHp}/${save.townWallHpMax})`;
  return {
    wall: wallLine,
    cost: null,
    build: townBuildIdLine(embedded, urlB),
  };
}
