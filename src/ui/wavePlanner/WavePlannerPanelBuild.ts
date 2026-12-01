import Phaser from "phaser";
import { PALETTE } from "../theme/uiPalette";
import { DG_THEME, DG_TITLE_FONT, hexToInt } from "../theme/dgTheme";
import { GAME } from "../../config";
import type { DataStore } from "../../core/data/DataStore";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { INPUT_MODALITY } from "../../input/inputModality";
import {
  openModalPanel,
  type ModalInputLease,
} from "../../input/modalBackdrop";
import {
  WAVE_PLANNER_COUNT_MIN,
  WAVE_PLANNER_DEFAULT_AT_MS,
  WAVE_PLANNER_DEFAULT_INTERVAL_MS,
} from "../../core/wavePlannerTiming";
import {
  addRosterListChrome,
  addRosterPanelCard,
  addRosterStepperArt,
} from "../panels/rosterPanelShared";
import {
  addRosterRowParts,
  createGroupChevron,
  enemyLines,
  layoutRosterGroupRows,
  type RosterGroupRow,
} from "../panels/rosterGroupRows";
import { enemyTierBaseId } from "../../systems/endlessEnemyRoster";
import { createTouchButton } from "../touch/touchButton";
import { uiTextStyle } from "../layout/uiTextStyle";
import { createUiRoundedRect } from "../layout/uiRoundedRect";
import { frameTouchButton } from "../layout/uiFrame";

export type NumField = "count" | "atMs" | "intervalMs";

export type PlannerRow = RosterGroupRow & {
  bg: Phaser.GameObjects.Rectangle;
  check: Phaser.GameObjects.Text;
  text: Phaser.GameObjects.Text;
  minus: Record<NumField, ReturnType<typeof createUiRoundedRect>>;
  plus: Record<NumField, ReturnType<typeof createUiRoundedRect>>;
  minusArt: Record<NumField, Phaser.GameObjects.Image | null>;
  plusArt: Record<NumField, Phaser.GameObjects.Image | null>;
  minusGlyph: Record<NumField, Phaser.GameObjects.Text | null>;
  plusGlyph: Record<NumField, Phaser.GameObjects.Text | null>;
  values: Record<NumField, Phaser.GameObjects.Text>;
};

/** Roster list geometry shared by the panel and its scroll controller. */
export type WavePlannerListLayout = {
  listTop: number;
  listViewportH: number;
  contentHeight: number;
  rowStride: number;
  numericColLeft: number;
  maxScroll: number;
};

export type WavePlannerPanelBuildHandlers = {
  onBumpField(enemyId: string, field: NumField, delta: number): void;
  /** Called after a line expands/collapses so the panel can re-clamp scrolling. */
  onGroupLayoutChanged(): void;
  /** Called right after the list mask is set (original drag wiring point). */
  wireListViewport(listViewport: Phaser.GameObjects.Rectangle): void;
  onStartPressed(): void;
  onClosePressed(): void;
};

export type WavePlannerPanelUi = {
  root: Phaser.GameObjects.Container;
  modalLease: ModalInputLease;
  listContent: Phaser.GameObjects.Container;
  rows: PlannerRow[];
  layout: WavePlannerListLayout;
  scrollTrack: Phaser.GameObjects.Rectangle;
  scrollThumb: Phaser.GameObjects.Rectangle;
  maskGraphics: Phaser.GameObjects.Graphics;
  challengeRatingText: Phaser.GameObjects.Text;
  startBtn: ReturnType<typeof createTouchButton>;
  closeBtn: ReturnType<typeof createTouchButton>;
};

/** Small centred glyph inside a stepper button (fallback art). */
function stepperGlyph(
  scene: Phaser.Scene,
  x: number,
  y: number,
  glyph: string,
): Phaser.GameObjects.Text {
  return scene.add
    .text(
      x,
      y,
      glyph,
      uiTextStyle(scene, {
        fontSize: `${scaleUiX(14)}px`,
        color: DG_THEME.textPrimary,
      }),
    )
    .setOrigin(0.5);
}

type StepperField = {
  minus: ReturnType<typeof createUiRoundedRect>;
  plus: ReturnType<typeof createUiRoundedRect>;
  minusArt: Phaser.GameObjects.Image | null;
  plusArt: Phaser.GameObjects.Image | null;
  minusGlyph: Phaser.GameObjects.Text | null;
  plusGlyph: Phaser.GameObjects.Text | null;
  value: Phaser.GameObjects.Text;
};

/**
 * One stepper group: painted −/+ art over vector fallbacks, side by side under
 * the value, with the value kept inside its column width.
 */
function buildStepperField(
  scene: Phaser.Scene,
  o: {
    cx: number;
    cy: number;
    btnW: number;
    btnH: number;
    btnOffsetX: number;
    btnOffsetY: number;
    valueOffsetY: number;
    valueMaxW: number;
    initial: string;
    onBump: (delta: number) => void;
  },
): StepperField {
  const { cx, cy, btnW, btnH } = o;
  const btnY = cy + o.btnOffsetY;
  const minusX = cx - o.btnOffsetX;
  const plusX = cx + o.btnOffsetX;
  const hit = new Phaser.Geom.Rectangle(-btnW / 2, -btnH / 2, btnW, btnH);
  const makeButton = () =>
    createUiRoundedRect(scene, btnW, btnH, PALETTE.zinc700, PALETTE.zinc500);
  const minus = makeButton();
  const plus = makeButton();
  minus
    .setPosition(minusX, btnY)
    .setInteractive(hit, Phaser.Geom.Rectangle.Contains);
  plus
    .setPosition(plusX, btnY)
    .setInteractive(hit, Phaser.Geom.Rectangle.Contains);
  // Painted stepper art (it carries its own glyph); the vector buttons and glyph
  // text are only built as the fallback when the art is missing, so a menu open
  // does not create six hidden texts per row it will never draw.
  const minusArt = addRosterStepperArt(scene, minusX, btnY, "less", btnW, btnH);
  const plusArt = addRosterStepperArt(scene, plusX, btnY, "more", btnW, btnH);
  const minusGlyph = minusArt ? null : stepperGlyph(scene, minusX, btnY, "−");
  const plusGlyph = plusArt ? null : stepperGlyph(scene, plusX, btnY, "+");
  if (minusArt) minus.setVisible(false);
  if (plusArt) plus.setVisible(false);
  const onMinus = (pointer: Phaser.Input.Pointer) => {
    pointer.event.stopPropagation();
    o.onBump(-1);
  };
  const onPlus = (pointer: Phaser.Input.Pointer) => {
    pointer.event.stopPropagation();
    o.onBump(1);
  };
  minus.on("pointerup", onMinus);
  plus.on("pointerup", onPlus);
  // Phaser skips hidden objects in hit tests, so the painted art carries the
  // taps when it is present; the vector buttons stay as the fallback.
  minusArt
    ?.setInteractive(hit, Phaser.Geom.Rectangle.Contains)
    .on("pointerup", onMinus);
  plusArt
    ?.setInteractive(hit, Phaser.Geom.Rectangle.Contains)
    .on("pointerup", onPlus);
  const value = scene.add
    .text(
      cx,
      cy + o.valueOffsetY,
      o.initial,
      uiTextStyle(scene, {
        fontSize: `${scaleUiX(12)}px`,
        color: DG_THEME.textPrimary,
      }),
    )
    .setOrigin(0.5);
  value.setData("basePx", scaleUiX(12));
  value.setData("maxW", o.valueMaxW);
  fitPlannerValue(value);
  return { minus, plus, minusArt, plusArt, minusGlyph, plusGlyph, value };
}

/** Gold column labels for the three stepper groups, in numeric-column order. */
function addPlannerColumnLabels(
  scene: Phaser.Scene,
  root: Phaser.GameObjects.Container,
  centers: readonly number[],
  y: number,
): void {
  ["Count", "At (ms)", "Every (ms)"].forEach((label, i) => {
    root.add(
      scene.add
        .text(
          centers[i]!,
          y,
          label.toUpperCase(),
          uiTextStyle(scene, {
            fontSize: `${scaleUiX(11)}px`,
            color: DG_THEME.accentGold,
          }),
        )
        .setOrigin(0.5)
        .setLetterSpacing(1),
    );
  });
}

/** Shrink a long roster name a pixel at a time so it stays inside its plate. */
function fitRowName(t: Phaser.GameObjects.Text, maxW: number): void {
  const basePx = (t.getData("basePx") as number | undefined) ?? 13;
  t.setFontSize(basePx);
  let px = basePx;
  while (px > 9 && (t.width || 0) > maxW) {
    px -= 1;
    t.setFontSize(px);
  }
}

export function fitPlannerValue(t: Phaser.GameObjects.Text): void {
  const basePx = (t.getData("basePx") as number | undefined) ?? 12;
  const maxW = (t.getData("maxW") as number | undefined) ?? Infinity;
  t.setFontSize(basePx);
  let px = basePx;
  while (px > 9 && (t.width || 0) > maxW) {
    px -= 1;
    t.setFontSize(px);
  }
}

/** Column / gutter geometry shared by every planner row. */
type PlannerRowGeo = {
  listLeft: number;
  rowW: number;
  rowH: number;
  nameColW: number;
  colCenters: readonly number[];
  chevronX: number;
  checkX: number;
  nameX: number;
  tierIndent: number;
  btnW: number;
  btnH: number;
  btnOffsetX: number;
  btnOffsetY: number;
  valueOffsetY: number;
  valueMaxW: number;
};

type PlannerRowSpec = {
  enemyId: string;
  label: string;
  baseId: string;
  isGroupHeader: boolean;
  variantIds: readonly string[];
  tier: boolean;
  cy: number;
  initial: Record<NumField, number>;
  onBumpField: (field: NumField, delta: number) => void;
  onToggleGroup: () => void;
};

function buildPlannerRow(
  scene: Phaser.Scene,
  geo: PlannerRowGeo,
  spec: PlannerRowSpec,
): { row: PlannerRow; objects: Phaser.GameObjects.GameObject[] } {
  const cy = spec.cy;
  const { listLeft, rowH, rowW } = geo;
  const bg = scene.add
    .rectangle(GAME.width / 2, cy, rowW, rowH, hexToInt(DG_THEME.bgSlot), 1)
    .setStrokeStyle(2, hexToInt(DG_THEME.borderIron));
  const canExpand = spec.isGroupHeader && spec.variantIds.length > 0;
  const chevron = canExpand
    ? createGroupChevron(
        scene,
        geo.chevronX,
        cy,
        15,
        { w: scaleUiX(30), h: scaleUiY(36) },
        spec.onToggleGroup,
      )
    : null;
  const check = scene.add
    .text(
      geo.checkX,
      cy,
      "☐",
      uiTextStyle(scene, {
        fontSize: `${scaleUiX(16)}px`,
        color: DG_THEME.textMuted,
      }),
    )
    .setOrigin(0.5);
  const namePx = scaleUiX(spec.tier ? 12 : 13);
  const indent = spec.tier ? geo.tierIndent : 0;
  const text = scene.add
    .text(
      geo.nameX + indent,
      cy,
      spec.label,
      uiTextStyle(scene, {
        fontSize: `${namePx}px`,
        color: spec.tier ? DG_THEME.textSecondary : DG_THEME.textPrimary,
      }),
    )
    .setOrigin(0, 0.5);
  text.setData("basePx", namePx);
  fitRowName(
    text,
    geo.nameColW - (geo.nameX - listLeft) - indent - scaleUiX(8),
  );

  const minus = {} as PlannerRow["minus"];
  const plus = {} as PlannerRow["plus"];
  const minusArt = {} as PlannerRow["minusArt"];
  const plusArt = {} as PlannerRow["plusArt"];
  const minusGlyph = {} as PlannerRow["minusGlyph"];
  const plusGlyph = {} as PlannerRow["plusGlyph"];
  const values = {} as PlannerRow["values"];
  const fields: { key: NumField; centerIndex: number }[] = [
    { key: "count", centerIndex: 0 },
    { key: "atMs", centerIndex: 1 },
    { key: "intervalMs", centerIndex: 2 },
  ];
  for (const { key, centerIndex } of fields) {
    const parts = buildStepperField(scene, {
      cx: geo.colCenters[centerIndex]!,
      cy,
      btnW: geo.btnW,
      btnH: geo.btnH,
      btnOffsetX: geo.btnOffsetX,
      btnOffsetY: geo.btnOffsetY,
      valueOffsetY: geo.valueOffsetY,
      valueMaxW: geo.valueMaxW,
      initial: String(spec.initial[key]),
      onBump: (delta) => spec.onBumpField(key, delta),
    });
    minus[key] = parts.minus;
    plus[key] = parts.plus;
    minusArt[key] = parts.minusArt;
    plusArt[key] = parts.plusArt;
    minusGlyph[key] = parts.minusGlyph;
    plusGlyph[key] = parts.plusGlyph;
    values[key] = parts.value;
  }

  const row: PlannerRow = {
    enemyId: spec.enemyId,
    baseId: spec.baseId,
    isGroupHeader: spec.isGroupHeader,
    variantIds: [...spec.variantIds],
    rowH,
    rowStride: rowH + scaleUiY(8),
    centerY: cy,
    slot: -1,
    visible: true,
    parts: [],
    chevron,
    bg,
    check,
    text,
    minus,
    plus,
    minusArt,
    plusArt,
    minusGlyph,
    plusGlyph,
    values,
  };
  const raw: (Phaser.GameObjects.GameObject | null)[] = [
    bg,
    chevron,
    check,
    text,
    values.count,
    minus.count,
    minusGlyph.count,
    minusArt.count,
    plus.count,
    plusGlyph.count,
    plusArt.count,
    values.atMs,
    minus.atMs,
    minusGlyph.atMs,
    minusArt.atMs,
    plus.atMs,
    plusGlyph.atMs,
    plusArt.atMs,
    values.intervalMs,
    minus.intervalMs,
    minusGlyph.intervalMs,
    minusArt.intervalMs,
    plus.intervalMs,
    plusGlyph.intervalMs,
    plusArt.intervalMs,
  ];
  const objects = raw.filter(
    (o): o is Phaser.GameObjects.GameObject => o !== null,
  );
  return { row, objects };
}

/**
 * Builds the wave planner overlay (dim + modal lease, title, roster rows with
 * count/at/interval steppers, scrollbar, mask, challenge rating, Start/Close)
 * in the original creation order. Seeds the per-enemy maps.
 */
export function buildWavePlannerPanelUi(
  scene: Phaser.Scene,
  store: DataStore,
  enemyIds: readonly string[],
  fields: {
    counts: Map<string, number>;
    atMs: Map<string, number>;
    intervalMs: Map<string, number>;
  },
  handlers: WavePlannerPanelBuildHandlers,
): WavePlannerPanelUi {
  const { counts, atMs, intervalMs } = fields;
  const rows: PlannerRow[] = [];
  const modal = openModalPanel(scene, {
    token: INPUT_MODALITY.townWavePlanner,
  });
  const root = modal.root;
  const modalLease = modal.lease;

  // Gothic header card, the same kit as the Trader / Inventory panels.
  addRosterPanelCard(scene, root, scaleUiY(46), scaleUiY(60));
  root.add(
    scene.add
      .text(
        GAME.width / 2,
        scaleUiY(76),
        "Wave planner",
        uiTextStyle(scene, {
          fontFamily: DG_TITLE_FONT,
          fontStyle: "bold",
          fontSize: `${scaleUiX(26)}px`,
          color: DG_THEME.accentGoldBright,
        }),
      )
      .setOrigin(0.5),
  );

  const rowW = GAME.width - scaleUiX(48);
  // Lines are collapsed to their base body, so only those rows take space.
  const lines = enemyLines(enemyIds);
  const nameColW = scaleUiX(150);
  const listLeft = (GAME.width - rowW) / 2;
  const numericColLeft = listLeft + nameColW;
  const rowH = scaleUiY(50);
  const gap = scaleUiY(8);
  const rowStride = rowH + gap;

  const footerBlockH =
    scaleUiY(22) + scaleUiY(48) + scaleUiY(56) + scaleUiY(36);
  const listTop = scaleUiY(130);
  const listBottom = GAME.height - footerBlockH;
  const listBudget = Math.max(scaleUiY(100), listBottom - listTop);
  const collapsedContentH = Math.max(rowH, lines.length * rowStride - gap);
  const fitRows = Math.max(
    1,
    Math.floor((listBudget - scaleUiY(22)) / rowStride),
  );
  const listViewportH = Math.min(fitRows * rowStride, collapsedContentH);

  // Gothic card behind the roster, its footer and the challenge rating.
  const cardTop = listTop - scaleUiY(26);
  addRosterPanelCard(
    scene,
    root,
    cardTop,
    GAME.height - scaleUiY(18) - cardTop,
  );

  const listViewport = scene.add
    .rectangle(
      GAME.width / 2,
      listTop + listViewportH / 2,
      rowW,
      listViewportH,
      PALETTE.black,
      0,
    )
    .setInteractive({ draggable: false });
  root.add(listViewport);

  const listContent = scene.add.container(0, listTop);
  root.add(listContent);

  const numColW = (rowW - nameColW) / 3;
  const colCenters = [0, 1, 2].map(
    (i) => numericColLeft + numColW * i + numColW / 2,
  );
  const btnW = scaleUiX(22);
  const btnH = scaleUiY(22);
  const btnGap = scaleUiX(6);
  const geo: PlannerRowGeo = {
    listLeft,
    rowW,
    rowH,
    nameColW,
    colCenters,
    chevronX: listLeft + scaleUiX(12),
    checkX: listLeft + scaleUiX(34),
    nameX: listLeft + scaleUiX(52),
    tierIndent: scaleUiX(12),
    btnW,
    btnH,
    btnOffsetX: (btnW + btnGap) / 2,
    btnOffsetY: scaleUiY(9),
    valueOffsetY: -scaleUiY(12),
    valueMaxW: numColW - scaleUiX(8),
  };

  addPlannerColumnLabels(scene, root, colCenters, listTop - scaleUiY(14));

  const expanded = new Set<string>();
  const seedCount = Math.max(
    WAVE_PLANNER_COUNT_MIN,
    store.player.endlessPanelDefaultConcurrent,
  );
  for (const line of lines) {
    line.ids.forEach((enemyId, index) => {
      const def = store.enemies[enemyId];
      const label =
        index === 0
          ? (store.enemies[line.baseId]?.displayName ??
            def?.displayName ??
            enemyId)
          : (def?.displayName ?? enemyId);
      const initial = {
        count: seedCount,
        atMs: WAVE_PLANNER_DEFAULT_AT_MS,
        intervalMs: WAVE_PLANNER_DEFAULT_INTERVAL_MS,
      };
      counts.set(enemyId, initial.count);
      atMs.set(enemyId, initial.atMs);
      intervalMs.set(enemyId, initial.intervalMs);
      const tier = enemyTierBaseId(enemyId) !== undefined;
      const { row, objects } = buildPlannerRow(scene, geo, {
        enemyId,
        label,
        baseId: line.baseId,
        isGroupHeader: index === 0,
        variantIds: line.ids.slice(1),
        tier,
        cy: 0,
        initial,
        onBumpField: (field, delta) =>
          handlers.onBumpField(enemyId, field, delta),
        onToggleGroup: () => toggleGroup(line.baseId),
      });
      rows.push(row);
      addRosterRowParts(listContent, row, row.centerY, objects);
    });
  }

  let contentHeight = Math.max(
    rowH,
    layoutRosterGroupRows(rows, expanded, gap),
  );
  const layout: WavePlannerListLayout = {
    listTop,
    listViewportH,
    contentHeight,
    rowStride,
    numericColLeft,
    maxScroll: Math.max(0, contentHeight - listViewportH),
  };

  function toggleGroup(baseId: string): void {
    const header = rows.find(
      (row) => row.isGroupHeader && row.baseId === baseId,
    );
    if (!header || header.variantIds.length === 0) return;
    const open = !expanded.has(baseId);
    if (open) expanded.add(baseId);
    else expanded.delete(baseId);
    header.chevron?.setText(open ? "▾" : "▸");
    contentHeight = Math.max(rowH, layoutRosterGroupRows(rows, expanded, gap));
    layout.contentHeight = contentHeight;
    layout.maxScroll = Math.max(0, contentHeight - listViewportH);
    handlers.onGroupLayoutChanged();
  }

  const { scrollTrack, scrollThumb, maskGraphics } = addRosterListChrome(
    scene,
    root,
    listContent,
    { listLeft, listTop, rowW, listViewportH, maxScroll: layout.maxScroll },
  );

  handlers.wireListViewport(listViewport);

  const footerAnchorY = listBottom + scaleUiY(11);
  const crTextY = footerAnchorY - scaleUiY(9);
  const challengeRatingText = scene.add
    .text(
      GAME.width / 2,
      crTextY,
      "Challenge rating: 0",
      uiTextStyle(scene, {
        fontSize: `${scaleUiX(14)}px`,
        color: DG_THEME.accentGoldBright,
      }),
    )
    .setOrigin(0.5);
  root.add(challengeRatingText);

  const startY = footerAnchorY + scaleUiY(26);
  const startBtn = createTouchButton(
    scene,
    GAME.width / 2,
    startY,
    "Start wave",
    () => handlers.onStartPressed(),
    {
      width: scaleUiX(200),
      height: scaleUiY(48),
      depth: 510,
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
    scaleUiY(48),
  );
  const closeBtn = createTouchButton(
    scene,
    GAME.width / 2,
    startY + scaleUiY(56),
    "Close",
    () => handlers.onClosePressed(),
    {
      width: scaleUiX(120),
      height: scaleUiY(40),
      depth: 510,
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
    scaleUiY(40),
  );
  root.add([startBtn.container, closeBtn.container]);

  return {
    root,
    modalLease,
    listContent,
    rows,
    layout,
    scrollTrack,
    scrollThumb,
    maskGraphics,
    challengeRatingText,
    startBtn,
    closeBtn,
  };
}
