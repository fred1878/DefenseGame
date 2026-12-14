import Phaser from "phaser";
import { PALETTE } from "../theme/uiPalette";
import { DG_THEME } from "../theme/dgTheme";
import { GAME } from "../../config";
import type { DataStore } from "../../core/data/DataStore";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { INPUT_MODALITY } from "../../input/inputModality";
import { openModalPanel, type ModalPanel } from "../../input/modalBackdrop";
import {
  addRosterListChrome,
  addRosterPanelCard,
} from "../panels/rosterPanelShared";
import {
  addRosterRowParts,
  createRosterCheck,
  enemyLines,
  type EnemyLine,
} from "../panels/rosterGroupRows";
import { RosterListWindow } from "../panels/rosterListWindow";
import {
  placeRosterLabel,
  type RosterLabelObject,
} from "../panels/rosterLabels";
import { enemyTierBaseId } from "../../systems/endlessEnemyRoster";
import {
  createTouchButton,
  hitAreaLocalPointToScreen,
} from "../touch/touchButton";
import {
  createUiRoundedRect,
  type UiRoundedRect,
} from "../layout/uiRoundedRect";
import { frameTouchButton } from "../layout/uiFrame";
import {
  buildEndlessRow,
  wireEndlessRowHitTests,
  type EndlessRowGeo,
  type EndlessModePanelBuildHandlers,
  type EnemyRow,
} from "./endlessPanelRow";

/** Rows visible when the list fills its band but the roster is shorter. */
export const MAX_VISIBLE_ROWS = 6;

/** Lenient top edge for the invisible list hit layer (matches HUD tap padding). */
export const LIST_VIEWPORT_TOP_HIT_SLOP_PX = 4;

/** Roster list geometry shared by the panel, scroll/drag and e2e helpers. */
export type EndlessListLayout = {
  listTop: number;
  listViewportH: number;
  contentHeight: number;
  rowH: number;
  rowStride: number;
  rowW: number;
  nameColW: number;
  capColW: number;
  listLeft: number;
  /** Screen x where the concurrent-cap column begins (taps right of this do not toggle selection). */
  capColLeft: number;
  maxScroll: number;
  /** Whole rows that fit the viewport (before any line is expanded). */
  maxVisibleRows?: number;
};

export type EndlessModePanelUi = {
  root: Phaser.GameObjects.Container;
  modal: ModalPanel;
  listViewport: Phaser.GameObjects.Rectangle;
  listContent: Phaser.GameObjects.Container;
  rows: EnemyRow[];
  layout: EndlessListLayout;
  scrollTrack: Phaser.GameObjects.Rectangle;
  scrollThumb: Phaser.GameObjects.Rectangle;
  maskGraphics: Phaser.GameObjects.Graphics;
  infiniteHpRowY: number;
  infiniteHpBg: UiRoundedRect;
  infiniteHpCheck: ReturnType<typeof createRosterCheck>;
  /** Builds the rest of the list after the first frame, one row at a time. */
  pumpIdleRows(): boolean;
  /** Parent the rows around `scrollY` and report the full list height. */
  syncRows(scrollY: number): void;
  challengeRatingY: number;
  challengeRatingText: RosterLabelObject;
  startButtonY: number;
  startBtn: ReturnType<typeof createTouchButton>;
  closeBtn: ReturnType<typeof createTouchButton>;
};

/**
 * Build the endless modal: dim + modal lease, title, roster rows with cap steppers,
 * scroll track, Infinite HP toggle, challenge rating and Start / Close buttons.
 * Seeds `caps` with the default concurrent cap for each roster row.
 */
export function buildEndlessModePanelUi(
  scene: Phaser.Scene,
  store: DataStore,
  enemyIds: readonly string[],
  caps: Map<string, number>,
  h: EndlessModePanelBuildHandlers,
): EndlessModePanelUi {
  const modal = openModalPanel(scene, { token: INPUT_MODALITY.townEndless });
  const root = modal.root;

  // Gothic header card, matching the Trader / Inventory panels.
  addRosterPanelCard(scene, root, scaleUiY(46), scaleUiY(60));
  root.add(
    placeRosterLabel(
      scene,
      root,
      GAME.width / 2,
      scaleUiY(76),
      "Endless training",
      {
        size: scaleUiX(26),
        color: DG_THEME.accentGoldBright,
        title: true,
        originX: 0.5,
        originY: 0.5,
      },
    ),
  );

  const rowW = GAME.width - scaleUiX(48);
  const capColW = scaleUiX(96);
  const nameColW = rowW - capColW - scaleUiX(4);
  const listLeft = (GAME.width - rowW) / 2;
  const capColLeft = listLeft + nameColW + scaleUiX(4);
  const capCx = capColLeft + capColW / 2;
  const rowH = scaleUiY(44);
  const gap = scaleUiY(8);
  const rowStride = rowH + gap;
  const lines = enemyLines(enemyIds);

  const infiniteRowH = scaleUiY(44);
  const crLineHalf = scaleUiY(11);
  const gapAfterInfinite = scaleUiY(16);
  const gapCrToStart = scaleUiY(12);
  const startBtnH = scaleUiY(48);
  const closeBtnH = scaleUiY(40);
  const footerBlockH =
    scaleUiY(12) +
    infiniteRowH +
    gapAfterInfinite +
    crLineHalf * 2 +
    gapCrToStart +
    startBtnH +
    scaleUiY(56) +
    closeBtnH +
    scaleUiY(28);
  const listTop = scaleUiY(122);
  const listBottom = GAME.height - footerBlockH;
  const listBudget = Math.max(scaleUiY(120), listBottom - listTop);
  const collapsedContentH = Math.max(rowH, lines.length * rowStride - gap);
  // Fill the card with whole rows (the old fixed six-row cap left a large empty
  // band above the footer); the list only scrolls when the lines overflow.
  const rowsFit = Math.max(1, Math.floor(listBudget / rowStride));
  const listViewportH = Math.min(rowsFit * rowStride, collapsedContentH);

  // Gothic card behind the roster, its footer and the challenge rating.
  const cardTop = listTop - scaleUiY(26);
  addRosterPanelCard(
    scene,
    root,
    cardTop,
    GAME.height - scaleUiY(18) - cardTop,
  );

  const listHitTopSlop = scaleUiY(LIST_VIEWPORT_TOP_HIT_SLOP_PX);
  const listViewport = scene.add.rectangle(
    GAME.width / 2,
    listTop + listViewportH / 2,
    rowW,
    listViewportH,
    PALETTE.black,
    0,
  );
  const listHitW = rowW;
  const listHitH = listViewportH + listHitTopSlop;
  const listViewportHit = new Phaser.Geom.Rectangle(
    -listHitW / 2,
    -listHitH / 2 - listHitTopSlop,
    listHitW,
    listHitH,
  );
  listViewport.setInteractive(listViewportHit, (hitArea, x, y, gameObject) => {
    if (!Phaser.Geom.Rectangle.Contains(hitArea, x, y)) return false;
    const viewport = gameObject as Phaser.GameObjects.Rectangle;
    const mapped = h.listViewportPointerToScreen(viewport, x, y);
    const pt =
      mapped != null
        ? { x: mapped.screenX, y: mapped.screenY }
        : hitAreaLocalPointToScreen(viewport, x, y);
    if (!pt) return false;
    return h.listViewportHitForScroll(pt.x, pt.y);
  });
  root.add(listViewport);

  const listContent = scene.add.container(0, listTop);
  root.add(listContent);

  // "CAP" column label above the concurrent-cap steppers.
  root.add(
    placeRosterLabel(scene, root, capCx, listTop - scaleUiY(8), "CAP", {
      size: scaleUiX(11),
      color: DG_THEME.accentGold,
      originX: 0.5,
      originY: 0.5,
      letterSpacing: 1,
    }),
  );

  const geo: EndlessRowGeo = {
    listLeft,
    rowW,
    rowH,
    nameColW,
    capColW,
    rowStride,
    chevronX: listLeft + scaleUiX(14),
    checkX: listLeft + scaleUiX(42),
    nameX: listLeft + scaleUiX(62),
    tierIndent: scaleUiX(14),
    capCx,
    capMinusX: capCx - scaleUiX(24),
    capPlusX: capCx + scaleUiX(24),
    capBtnW: scaleUiX(28),
    capBtnH: scaleUiY(30),
  };

  const rows: EnemyRow[] = [];
  /** UI seed from `player.json` only — defense spawns use `buildSelections()` caps. */
  const capDefault = store.player.endlessPanelDefaultConcurrent;
  const mountRow = (
    enemyId: string,
    index: number,
    line: EnemyLine,
  ): EnemyRow => {
    const def = store.enemies[enemyId];
    const label =
      index === 0
        ? (store.enemies[line.baseId]?.displayName ??
          def?.displayName ??
          enemyId)
        : (def?.displayName ?? enemyId);
    /* v8 ignore next -- every id in `lines` is seeded below before any row mounts */
    caps.set(enemyId, caps.get(enemyId) ?? capDefault);
    const tier = enemyTierBaseId(enemyId) !== undefined;
    const { row, objects } = buildEndlessRow(scene, listContent, geo, {
      enemyId,
      label,
      baseId: line.baseId,
      isGroupHeader: index === 0,
      variantIds: line.ids.slice(1),
      tier,
      cy: 0,
      /* v8 ignore next -- the seed loop above fills every mounted id */
      capDefault: caps.get(enemyId) ?? capDefault,
      onBumpCap: (delta) => h.onBumpCap(enemyId, delta),
      onToggleGroup: () => toggleGroup(line.baseId),
    });
    wireEndlessRowHitTests(h, row, geo);
    addRosterRowParts(listContent, row, row.centerY, objects);
    return row;
  };
  for (const line of lines) {
    for (const enemyId of line.ids) caps.set(enemyId, capDefault);
  }

  const rowWindow = new RosterListWindow(lines, rows, mountRow, listContent, {
    rowH,
    rowStride,
    gap,
    viewportH: listViewportH,
  });
  const applyWindow = (scrollY: number): void => {
    const laid = rowWindow.sync(scrollY);
    layout.contentHeight = laid.contentHeight;
    layout.maxScroll = laid.maxScroll;
  };
  const layout: EndlessListLayout = {
    listTop,
    listViewportH,
    contentHeight: rowWindow.contentHeight(),
    rowH,
    rowStride,
    rowW,
    nameColW,
    capColW,
    listLeft,
    capColLeft,
    maxScroll: Math.max(0, rowWindow.contentHeight() - listViewportH),
    maxVisibleRows: Math.min(rowsFit, lines.length),
  };
  applyWindow(0);

  function toggleGroup(baseId: string): void {
    const laid = rowWindow.toggle(baseId);
    /* v8 ignore next -- only a header with variants draws the chevron that calls this */
    if (!laid) return;
    layout.contentHeight = laid.contentHeight;
    layout.maxScroll = laid.maxScroll;
    h.onGroupLayoutChanged();
  }

  const { scrollTrack, scrollThumb, maskGraphics } = addRosterListChrome(
    scene,
    root,
    listContent,
    { listLeft, listTop, rowW, listViewportH, maxScroll: layout.maxScroll },
  );

  listViewport.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
    h.onViewportPointerDown(pointer);
  });

  const infiniteHpRowY = listBottom + scaleUiY(12) + infiniteRowH / 2;
  const infiniteHpBg = createUiRoundedRect(
    scene,
    rowW,
    infiniteRowH,
    PALETTE.zinc800,
    PALETTE.zinc600,
  );
  const footerDepth = 502;
  infiniteHpBg
    .setPosition(GAME.width / 2, infiniteHpRowY)
    .setDepth(footerDepth)
    .setInteractive(
      new Phaser.Geom.Rectangle(
        -rowW / 2,
        -infiniteRowH / 2,
        rowW,
        infiniteRowH,
      ),
      Phaser.Geom.Rectangle.Contains,
    );
  infiniteHpBg.on("pointerup", () => h.onToggleInfiniteHp());
  const infiniteHpCheck = createRosterCheck(
    scene,
    listLeft + scaleUiX(14),
    infiniteHpRowY,
    scaleUiX(18),
  );
  infiniteHpCheck.setDepth(footerDepth + 1);
  const infiniteLabel = placeRosterLabel(
    scene,
    root,
    listLeft + scaleUiX(36),
    infiniteHpRowY,
    "Infinite HP",
    {
      size: scaleUiX(15),
      color: DG_THEME.textPrimary,
      originX: 0,
      originY: 0.5,
    },
    { depth: footerDepth + 1 },
  );
  root.add([infiniteHpBg, infiniteHpCheck, infiniteLabel]);

  const crY =
    listBottom + scaleUiY(12) + infiniteRowH + gapAfterInfinite + crLineHalf;
  const challengeRatingText = placeRosterLabel(
    scene,
    root,
    GAME.width / 2,
    crY,
    "Challenge rating: 0",
    {
      size: scaleUiX(14),
      color: DG_THEME.accentGoldBright,
      originX: 0.5,
      originY: 0.5,
    },
    { depth: footerDepth + 4 },
  );
  root.add(challengeRatingText);

  const startY = crY + crLineHalf + gapCrToStart + startBtnH / 2;
  const startBtn = createTouchButton(
    scene,
    GAME.width / 2,
    startY,
    "Start endless",
    () => h.onStartPressed(),
    {
      width: scaleUiX(200),
      height: startBtnH,
      depth: footerDepth + 2,
      fontSize: `${scaleUiX(16)}px`,
      fillColor: PALETTE.green700,
      strokeColor: PALETTE.green400,
    },
  );
  frameTouchButton(
    scene,
    startBtn.container,
    "btnGreen",
    scaleUiX(200),
    startBtnH,
  );
  const closeBtn = createTouchButton(
    scene,
    GAME.width / 2,
    startY + scaleUiY(56),
    "Close",
    () => h.onClosePressed(),
    {
      width: scaleUiX(120),
      height: closeBtnH,
      depth: footerDepth + 2,
      fontSize: `${scaleUiX(14)}px`,
      fillColor: PALETTE.zinc600,
      strokeColor: PALETTE.zinc400,
    },
  );
  frameTouchButton(
    scene,
    closeBtn.container,
    "btnDark",
    scaleUiX(120),
    closeBtnH,
  );
  root.add([startBtn.container, closeBtn.container]);
  root.bringToTop(challengeRatingText);

  return {
    root,
    modal,
    listViewport,
    listContent,
    rows,
    layout,
    scrollTrack,
    scrollThumb,
    maskGraphics,
    infiniteHpRowY,
    infiniteHpBg,
    infiniteHpCheck,
    challengeRatingY: crY,
    challengeRatingText,
    startButtonY: startY,
    startBtn,
    closeBtn,
    pumpIdleRows: () => rowWindow.pump(),
    syncRows: applyWindow,
  };
}

export type { EnemyRow } from "./endlessPanelRow";
