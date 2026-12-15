/**
 * One roster row of the endless panel: its plates, faces and the
 * masked hit tests that let a tap land on it.
 */
import Phaser from "phaser";
import { PALETTE } from "../theme/uiPalette";
import { DG_THEME, hexToInt } from "../theme/dgTheme";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { addRosterStepperArt } from "../panels/rosterPanelShared";
import {
  createGroupChevron,
  createRosterCheck,
  type RosterGlyph,
  type RosterGroupRow,
} from "../panels/rosterGroupRows";
import {
  placeRosterLabel,
  type RosterLabelObject,
} from "../panels/rosterLabels";
import { uiTextStyle } from "../layout/uiTextStyle";
import {
  createUiRoundedRect,
  type UiRoundedRect,
} from "../layout/uiRoundedRect";

type HitTest = (
  hitArea: Phaser.Geom.Rectangle,
  x: number,
  y: number,
  gameObject: Phaser.GameObjects.GameObject,
) => boolean;

/** Column / gutter geometry shared by every endless row. */
export type EndlessRowGeo = {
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

export type EnemyRow = RosterGroupRow & {
  label: string;
  bg: Phaser.GameObjects.Rectangle;
  text: RosterLabelObject;
  check: RosterGlyph;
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

export function buildEndlessRow(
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
  const check = createRosterCheck(scene, geo.checkX, cy, scaleUiX(18));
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
export function wireEndlessRowHitTests(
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
