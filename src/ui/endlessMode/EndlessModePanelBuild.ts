import Phaser from "phaser";
import { PALETTE } from "../theme/uiPalette";
import { DG_THEME, hexToInt } from "../theme/dgTheme";
import { GAME } from "../../config";
import type { DataStore } from "../../core/data/DataStore";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { INPUT_MODALITY } from "../../input/inputModality";
import { openModalPanel, type ModalPanel } from "../../input/modalBackdrop";
import {
  addRosterListChrome,
  addRosterPanelCard,
  addRosterStepperArt,
} from "../panels/rosterPanelShared";
import {
  addRosterRowParts,
  createGroupChevron,
  enemyLines,
  insertHiddenVariants,
  layoutRosterGroupRows,
  type EnemyLine,
  type RosterGroupRow,
} from "../panels/rosterGroupRows";
import {
  placeRosterLabel,
  type RosterLabelObject,
} from "../panels/rosterLabels";
import { enemyTierBaseId } from "../../systems/endlessEnemyRoster";
import {
  createTouchButton,
  hitAreaLocalPointToScreen,
} from "../touch/touchButton";
import { uiTextStyle } from "../layout/uiTextStyle";
import {
  createUiRoundedRect,
  type UiRoundedRect,
} from "../layout/uiRoundedRect";
import { frameTouchButton } from "../layout/uiFrame";

/** Rows visible when the list fills its band but the roster is shorter. */
export const MAX_VISIBLE_ROWS = 6;
/** Lenient top edge for the invisible list hit layer (matches HUD tap padding). */
export const LIST_VIEWPORT_TOP_HIT_SLOP_PX = 4;

export type EnemyRow = RosterGroupRow & {
  label: string;
  bg: Phaser.GameObjects.Rectangle;
  text: RosterLabelObject;
  check: Phaser.GameObjects.Text;
  capBg: Phaser.GameObjects.Rectangle;
  capMinus: UiRoundedRect;
  capPlus: UiRoundedRect;
  capMinusArt: Phaser.GameObjects.Image | null;
  capPlusArt: Phaser.GameObjects.Image | null;
  /** `−` / `+` fallbacks; null while the painted stepper art draws the glyph. */
  capMinusGlyph: Phaser.GameObjects.Text | null;
  capPlusGlyph: Phaser.GameObjects.Text | null;
  capValue: RosterLabelObject;
};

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

type HitTest = (
  hitArea: Phaser.Geom.Rectangle,
  x: number,
  y: number,
  gameObject: Phaser.GameObjects.GameObject,
) => boolean;

/** Panel callbacks wired while building (all invoked later, on input). */
export type EndlessModePanelBuildHandlers = {
  listViewportHitForScroll: (screenX: number, screenY: number) => boolean;
  rowNameHitTest: (row: EnemyRow) => HitTest;
  rowCapHitTest: (row: EnemyRow) => HitTest;
  listViewportPointerToScreen: (
    viewport: Phaser.GameObjects.Rectangle,
    localX: number,
    localY: number,
  ) => { screenX: number; screenY: number } | null;
  onBumpCap: (enemyId: string, delta: number) => void;
  onRowPointerDown: (pointer: Phaser.Input.Pointer, enemyId: string) => void;
  onCapPointerDown: (pointer: Phaser.Input.Pointer) => void;
  onViewportPointerDown: (pointer: Phaser.Input.Pointer) => void;
  /** Called after a line expands/collapses so the panel can re-clamp scrolling. */
  onGroupLayoutChanged(): void;
  onToggleInfiniteHp: () => void;
  onStartPressed: () => void;
  onClosePressed: () => void;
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
  infiniteHpCheck: Phaser.GameObjects.Text;
  challengeRatingY: number;
  challengeRatingText: RosterLabelObject;
  startButtonY: number;
  startBtn: ReturnType<typeof createTouchButton>;
  closeBtn: ReturnType<typeof createTouchButton>;
};

/** Column / gutter geometry shared by every endless row. */
type EndlessRowGeo = {
  listLeft: number;
  rowW: number;
  rowH: number;
  nameColW: number;
  capColW: number;
  rowStride: number;
  chevronX: number;
  checkX: number;
  nameX: number;
  tierIndent: number;
  capCx: number;
  capMinusX: number;
  capPlusX: number;
  capBtnW: number;
  capBtnH: number;
};

type EndlessRowSpec = {
  enemyId: string;
  label: string;
  baseId: string;
  isGroupHeader: boolean;
  variantIds: readonly string[];
  tier: boolean;
  cy: number;
  capDefault: number;
  onBumpCap: (delta: number) => void;
  onToggleGroup: () => void;
};

function buildEndlessRow(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  geo: EndlessRowGeo,
  spec: EndlessRowSpec,
): { row: EnemyRow; objects: Phaser.GameObjects.GameObject[] } {
  const cy = spec.cy;
  const nameCx = geo.listLeft + geo.nameColW / 2;
  const bg = scene.add
    .rectangle(nameCx, cy, geo.nameColW, geo.rowH, hexToInt(DG_THEME.bgSlot), 1)
    .setStrokeStyle(2, hexToInt(DG_THEME.borderIron));
  const canExpand = spec.isGroupHeader && spec.variantIds.length > 0;
  const chevron = canExpand
    ? createGroupChevron(
        scene,
        geo.chevronX,
        cy,
        16,
        { w: scaleUiX(32), h: scaleUiY(40) },
        spec.onToggleGroup,
      )
    : null;
  const check = scene.add
    .text(
      geo.checkX,
      cy,
      "☐",
      uiTextStyle(scene, {
        fontSize: `${scaleUiX(18)}px`,
        color: DG_THEME.textMuted,
      }),
    )
    .setOrigin(0.5);
  const namePx = scaleUiX(spec.tier ? 14 : 15);
  const indent = spec.tier ? geo.tierIndent : 0;
  const text = placeRosterLabel(
    scene,
    layer,
    geo.nameX + indent,
    cy,
    spec.label,
    {
      size: namePx,
      color: spec.tier ? DG_THEME.textSecondary : DG_THEME.textPrimary,
      originX: 0,
      originY: 0.5,
    },
    {
      maxW: geo.nameColW - (geo.nameX - geo.listLeft) - indent - scaleUiX(8),
      minPx: 10,
    },
  );

  const capBg = scene.add
    .rectangle(
      geo.capCx,
      cy,
      geo.capColW,
      geo.rowH,
      hexToInt(DG_THEME.bgRaised),
      1,
    )
    .setStrokeStyle(2, hexToInt(DG_THEME.borderIron));

  const capMinus = createUiRoundedRect(
    scene,
    geo.capBtnW,
    geo.capBtnH,
    PALETTE.zinc700,
    PALETTE.zinc500,
  );
  capMinus.setPosition(geo.capMinusX, cy);
  const capPlus = createUiRoundedRect(
    scene,
    geo.capBtnW,
    geo.capBtnH,
    PALETTE.zinc700,
    PALETTE.zinc500,
  );
  capPlus.setPosition(geo.capPlusX, cy);
  // Painted stepper art; the vector button + glyph stay as the fallback.
  const capMinusArt = addRosterStepperArt(
    scene,
    geo.capMinusX,
    cy,
    "less",
    geo.capBtnW,
    geo.capBtnH,
  );
  const capPlusArt = addRosterStepperArt(
    scene,
    geo.capPlusX,
    cy,
    "more",
    geo.capBtnW,
    geo.capBtnH,
  );
  // Painted art draws the glyph, so the Text fallback is not built at all: a
  // hidden Text still costs its canvas, texture and upload on every open.
  const capGlyphStyle = {
    fontSize: `${scaleUiX(16)}px`,
    color: DG_THEME.textPrimary,
  };
  const capMinusGlyph = capMinusArt
    ? null
    : scene.add
        .text(geo.capMinusX, cy, "−", uiTextStyle(scene, capGlyphStyle))
        .setOrigin(0.5);
  const capPlusGlyph = capPlusArt
    ? null
    : scene.add
        .text(geo.capPlusX, cy, "+", uiTextStyle(scene, capGlyphStyle))
        .setOrigin(0.5);
  if (capMinusArt) capMinus.setVisible(false);
  if (capPlusArt) capPlus.setVisible(false);
  const capValue = placeRosterLabel(
    scene,
    layer,
    geo.capCx,
    cy,
    `${spec.capDefault}`,
    {
      size: scaleUiX(15),
      color: DG_THEME.textPrimary,
      originX: 0.5,
      originY: 0.5,
    },
  );

  const onCapMinus = (pointer: Phaser.Input.Pointer) => {
    pointer.event.stopPropagation();
    spec.onBumpCap(-1);
  };
  const onCapPlus = (pointer: Phaser.Input.Pointer) => {
    pointer.event.stopPropagation();
    spec.onBumpCap(1);
  };
  const capArtHit = new Phaser.Geom.Rectangle(
    -geo.capBtnW / 2,
    -geo.capBtnH / 2,
    geo.capBtnW,
    geo.capBtnH,
  );
  capMinusArt
    ?.setInteractive(capArtHit, Phaser.Geom.Rectangle.Contains)
    .on("pointerup", onCapMinus);
  capPlusArt
    ?.setInteractive(capArtHit, Phaser.Geom.Rectangle.Contains)
    .on("pointerup", onCapPlus);

  const row: EnemyRow = {
    enemyId: spec.enemyId,
    baseId: spec.baseId,
    isGroupHeader: spec.isGroupHeader,
    variantIds: [...spec.variantIds],
    rowH: geo.rowH,
    rowStride: geo.rowStride,
    centerY: cy,
    slot: -1,
    visible: true,
    parts: [],
    chevron,
    label: spec.label,
    bg,
    text,
    check,
    capBg,
    capMinus,
    capPlus,
    capMinusArt,
    capPlusArt,
    capMinusGlyph,
    capPlusGlyph,
    capValue,
  };
  // The cap controls still need the row for their masked hit tests; the caller
  // wires those once it has the finished row.
  capMinus.on("pointerup", onCapMinus);
  capPlus.on("pointerup", onCapPlus);
  const raw: (Phaser.GameObjects.GameObject | null)[] = [
    bg,
    chevron,
    check,
    text,
    capBg,
    capMinus,
    capMinusGlyph,
    capMinusArt,
    capValue,
    capPlus,
    capPlusGlyph,
    capPlusArt,
  ];
  const objects = raw.filter(
    (o): o is Phaser.GameObjects.GameObject => o !== null,
  );
  return { row, objects };
}

/** Masked hit tests so taps only land on rows inside the clipped viewport. */
function wireEndlessRowHitTests(
  h: EndlessModePanelBuildHandlers,
  row: EnemyRow,
  geo: EndlessRowGeo,
): void {
  row.bg.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
    pointer.event.stopPropagation();
    h.onRowPointerDown(pointer, row.enemyId);
  });
  row.capBg.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
    pointer.event.stopPropagation();
    h.onCapPointerDown(pointer);
  });
  row.bg.setInteractive(
    new Phaser.Geom.Rectangle(
      -geo.nameColW / 2,
      -geo.rowH / 2,
      geo.nameColW,
      geo.rowH,
    ),
    h.rowNameHitTest(row),
  );
  row.capBg.setInteractive(
    new Phaser.Geom.Rectangle(
      -geo.capColW / 2,
      -geo.rowH / 2,
      geo.capColW,
      geo.rowH,
    ),
    h.rowCapHitTest(row),
  );
  const capBtnHit = new Phaser.Geom.Rectangle(
    -geo.capBtnW / 2,
    -geo.capBtnH / 2,
    geo.capBtnW,
    geo.capBtnH,
  );
  row.capMinus.setInteractive(capBtnHit, h.rowCapHitTest(row));
  row.capPlus.setInteractive(capBtnHit, h.rowCapHitTest(row));
  row.capMinusArt?.setInteractive(capBtnHit, h.rowCapHitTest(row));
  row.capPlusArt?.setInteractive(capBtnHit, h.rowCapHitTest(row));
}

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
  const expanded = new Set<string>();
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
    const headerId = line.ids[0];
    if (headerId) rows.push(mountRow(headerId, 0, line));
  }

  let contentHeight = Math.max(
    rowH,
    layoutRosterGroupRows(rows, expanded, gap),
  );
  const layout: EndlessListLayout = {
    listTop,
    listViewportH,
    contentHeight,
    rowH,
    rowStride,
    rowW,
    nameColW,
    capColW,
    listLeft,
    capColLeft,
    maxScroll: Math.max(0, contentHeight - listViewportH),
    maxVisibleRows: Math.min(rowsFit, lines.length),
  };

  function toggleGroup(baseId: string): void {
    const header = rows.find(
      (row) => row.isGroupHeader && row.baseId === baseId,
    );
    if (!header || header.variantIds.length === 0) return;
    const open = !expanded.has(baseId);
    if (open) {
      expanded.add(baseId);
      const line = lines.find((entry) => entry.baseId === baseId);
      if (line) {
        insertHiddenVariants(rows, line, (enemyId, index) =>
          mountRow(enemyId, index, line),
        );
      }
    } else expanded.delete(baseId);
    header.chevron?.setText(open ? "▾" : "▸");
    contentHeight = Math.max(rowH, layoutRosterGroupRows(rows, expanded, gap));
    layout.contentHeight = contentHeight;
    layout.maxScroll = Math.max(0, contentHeight - listViewportH);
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
  const infiniteHpCheck = scene.add
    .text(
      listLeft + scaleUiX(14),
      infiniteHpRowY,
      "☐",
      uiTextStyle(scene, {
        fontSize: `${scaleUiX(18)}px`,
        color: DG_THEME.textMuted,
      }),
    )
    .setOrigin(0.5)
    .setDepth(footerDepth + 1);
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
  };
}
