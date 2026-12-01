import type Phaser from "phaser";
import { RosterListScroll } from "../panels/rosterListScroll";
import type {
  PlannerRow,
  WavePlannerListLayout,
} from "./WavePlannerPanelBuild";

/**
 * Wave planner roster scrolling: drag-to-scroll on the list viewport (a tap
 * toggles the row under it), wheel scrolling and the scrollbar.
 */
export class WavePlannerPanelScroll extends RosterListScroll<
  PlannerRow,
  WavePlannerListLayout
> {
  wireListViewportDrag(listViewport: Phaser.GameObjects.Rectangle): void {
    listViewport.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      this.beginPointerDrag(pointer);
    });
    listViewport.on("pointermove", (pointer: Phaser.Input.Pointer) => {
      this.continuePointerDrag(pointer);
    });
    listViewport.on("pointerup", (pointer: Phaser.Input.Pointer) => {
      if (!this.dragPointerMatches(pointer)) return;
      if (!this.endPointerDrag()) return;
      if (pointer.x >= this.view.layout.numericColLeft) return;
      const enemyId = this.pickVisibleRowAtScreen(pointer.x, pointer.y);
      if (enemyId) this.onTapRow(enemyId);
    });
  }

  private pickVisibleRowAtScreen(
    screenX: number,
    screenY: number,
  ): string | null {
    const { layout, listContent, rows } = this.view;
    if (screenX >= layout.numericColLeft) return null;
    if (
      screenY < layout.listTop ||
      screenY > layout.listTop + layout.listViewportH
    ) {
      return null;
    }
    const contentY = screenY - listContent.y;
    const index = Math.floor(contentY / layout.rowStride);
    // Collapsed lines are skipped, so only visible rows occupy list slots.
    const visible = rows.filter((row) => row.visible !== false);
    if (index < 0 || index >= visible.length) return null;
    return visible[index]!.enemyId;
  }
}
