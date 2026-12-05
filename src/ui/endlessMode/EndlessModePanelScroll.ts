import Phaser from "phaser";
import { scaleUiY } from "../../config/uiScale";
import { hitAreaLocalPointToScreen } from "../touch/touchButton";
import {
  endlessRowCenterOverlapsViewport,
  endlessRowVisibleScreenYBand,
  pickEndlessEnemyRowAtScreen,
} from "../panels/endlessModePanelPick";
import { RosterListScroll } from "../panels/rosterListScroll";
import {
  LIST_VIEWPORT_TOP_HIT_SLOP_PX,
  type EndlessListLayout,
  type EnemyRow,
} from "./EndlessModePanelBuild";

type DragSource = "viewport" | "row" | "cap";

/**
 * Endless roster scrolling: scene-level drag listeners shared by rows, cap
 * steppers and the viewport, plus the masked hit tests that keep taps inside
 * the visible viewport.
 */
export class EndlessModePanelScroll extends RosterListScroll<
  EnemyRow,
  EndlessListLayout
> {
  private dragListening = false;
  private dragSource: DragSource | null = null;
  private dragRowEnemyId: string | null = null;

  private readonly onSceneDragMove = (pointer: Phaser.Input.Pointer): void => {
    this.continuePointerDrag(pointer);
  };

  private readonly onSceneDragEnd = (pointer: Phaser.Input.Pointer): void => {
    if (!this.dragPointerMatches(pointer)) return;
    const source = this.dragSource;
    const rowEnemyId = this.dragRowEnemyId;
    this.dragSource = null;
    this.dragRowEnemyId = null;
    const tapped = this.endPointerDrag();
    this.detachSceneDragListeners();
    if (!tapped) return;
    if (source === "row" && rowEnemyId) {
      this.onTapRow(rowEnemyId);
      return;
    }
    if (source === "viewport") {
      const enemyId = this.pickVisibleRowAtScreen(pointer.x, pointer.y);
      if (enemyId) this.onTapRow(enemyId);
    }
  };

  protected override viewportTopSlop(): number {
    return scaleUiY(LIST_VIEWPORT_TOP_HIT_SLOP_PX);
  }

  override destroy(): void {
    this.detachSceneDragListeners();
    super.destroy();
  }

  private attachSceneDragListeners(): void {
    if (this.dragListening) return;
    this.dragListening = true;
    this.scene.input.on("pointermove", this.onSceneDragMove);
    this.scene.input.on("pointerup", this.onSceneDragEnd);
    this.scene.input.on("pointerupoutside", this.onSceneDragEnd);
  }

  private detachSceneDragListeners(): void {
    if (!this.dragListening) return;
    this.dragListening = false;
    this.scene.input.off("pointermove", this.onSceneDragMove);
    this.scene.input.off("pointerup", this.onSceneDragEnd);
    this.scene.input.off("pointerupoutside", this.onSceneDragEnd);
  }

  beginDrag(
    pointer: Phaser.Input.Pointer,
    source: DragSource,
    enemyId?: string,
  ): void {
    this.dragSource = source;
    this.dragRowEnemyId = enemyId ?? null;
    this.beginPointerDrag(pointer);
    this.attachSceneDragListeners();
  }

  /** Viewport scroll catcher: full roster band (row widgets sit above for taps/drags). */
  listViewportHitForScroll(screenX: number, screenY: number): boolean {
    const { listLeft, rowW, listTop, listViewportH } = this.view.layout;
    const topSlop = scaleUiY(LIST_VIEWPORT_TOP_HIT_SLOP_PX);
    if (screenX < listLeft || screenX > listLeft + rowW) return false;
    if (screenY < listTop - topSlop || screenY > listTop + listViewportH) {
      return false;
    }
    return true;
  }

  listViewportPointerToScreen(
    viewport: Phaser.GameObjects.Rectangle,
    localX: number,
    localY: number,
  ): { screenX: number; screenY: number } | null {
    const pt = hitAreaLocalPointToScreen(viewport, localX, localY);
    return pt ? { screenX: pt.x, screenY: pt.y } : null;
  }

  private rowViewportState(row: EnemyRow) {
    const { layout, listContent } = this.view;
    return {
      listTop: layout.listTop,
      listViewportH: layout.listViewportH,
      listContentY: listContent.y,
      rowCenterY: row.bg.y,
      rowH: layout.rowH,
    };
  }

  rowNameHitTest(
    row: EnemyRow,
  ): (
    hitArea: Phaser.Geom.Rectangle,
    x: number,
    y: number,
    gameObject: Phaser.GameObjects.GameObject,
  ) => boolean {
    return (hitArea, x, y, gameObject) => {
      if (!Phaser.Geom.Rectangle.Contains(hitArea, x, y)) return false;
      const pt = hitAreaLocalPointToScreen(gameObject, x, y);
      if (!pt) return false;
      const { layout, listContent, rows } = this.view;
      if (pt.x >= layout.capColLeft) return false;
      if (row.visible === false) return false;
      const rowIndex = row.slot ?? rows.indexOf(row);
      if (rowIndex < 0) return false;
      const bandTop = rowIndex * layout.rowStride;
      const bandBottom = bandTop + layout.rowH;
      const contentY = pt.y - listContent.y;
      if (contentY < bandTop || contentY > bandBottom) return false;
      const topSlop = scaleUiY(LIST_VIEWPORT_TOP_HIT_SLOP_PX);
      const yBand = endlessRowVisibleScreenYBand({
        listTop: layout.listTop,
        listViewportH: layout.listViewportH,
        listContentY: listContent.y,
        rowIndex,
        rowStride: layout.rowStride,
        rowH: layout.rowH,
        topHitSlopPx: topSlop,
      });
      if (yBand == null) return false;
      return pt.y >= yBand.top && pt.y <= yBand.bottom;
    };
  }

  rowCapHitTest(
    row: EnemyRow,
  ): (hitArea: Phaser.Geom.Rectangle, x: number, y: number) => boolean {
    return (hitArea, x, y) => {
      if (!Phaser.Geom.Rectangle.Contains(hitArea, x, y)) return false;
      return endlessRowCenterOverlapsViewport(this.rowViewportState(row));
    };
  }

  pickVisibleRowAtScreen(screenX: number, screenY: number): string | null {
    const { layout, listContent, rows } = this.view;
    return pickEndlessEnemyRowAtScreen({
      screenX,
      screenY,
      capColLeft: layout.capColLeft,
      listTop: layout.listTop,
      listViewportH: layout.listViewportH,
      listContentY: listContent.y,
      rowStride: layout.rowStride,
      rowH: layout.rowH,
      enemyIds: rows.filter((r) => r.visible !== false).map((r) => r.enemyId),
      topHitSlopPx: scaleUiY(LIST_VIEWPORT_TOP_HIT_SLOP_PX),
    });
  }

  /** Screen center of a row's name cell, or null when scrolled out of the viewport. */
  rowScreenCenter(row: EnemyRow): { x: number; y: number } | null {
    if (row.visible === false) return null;
    const { layout, listContent } = this.view;
    const cy = listContent.y + row.bg.y;
    const half = layout.rowH / 2;
    // Fully visible only: a row clipped by the viewport has no reliable tap point.
    if (
      cy - half < layout.listTop ||
      cy + half > layout.listTop + layout.listViewportH
    ) {
      return null;
    }
    return { x: row.bg.x, y: cy };
  }

  capControlCenter(
    row: EnemyRow,
    which: "minus" | "plus",
  ): { x: number; y: number } | null {
    if (row.visible === false) return null;
    const { layout, listContent } = this.view;
    const cy = listContent.y + row.capBg.y;
    const half = layout.rowH / 2;
    if (
      cy - half < layout.listTop ||
      cy + half > layout.listTop + layout.listViewportH
    ) {
      return null;
    }
    const obj = which === "minus" ? row.capMinus : row.capPlus;
    return { x: obj.x, y: cy };
  }
}
