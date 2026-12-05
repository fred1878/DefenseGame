import Phaser from "phaser";
import { writeTouchDebugClip } from "../../debug/touchDebugClip";
import { syncListInputToViewport } from "./scrollListInput";
import { layoutRosterScrollbar } from "./rosterPanelShared";

/** Tap-vs-drag slop: a press that travels further than this is a scroll, not a tap. */
const TAP_DRAG_THRESHOLD_PX = 10;
/** Wheel delta → roster scroll px. */
const WHEEL_SCROLL_FACTOR = 0.35;

/** List geometry the scroll controller needs (each panel adds its own columns). */
type RosterScrollLayout = {
  listTop: number;
  listViewportH: number;
  contentHeight: number;
  rowStride: number;
  maxScroll: number;
  /** Present on the real roster layouts; used to clip debug outlines. */
  listLeft?: number;
  rowW?: number;
};

/** List widgets the scroll controller drives (set once by `attach`). */
type RosterScrollView<TRow, TLayout extends RosterScrollLayout> = {
  listContent: Phaser.GameObjects.Container;
  scrollTrack: Phaser.GameObjects.Rectangle;
  scrollThumb: Phaser.GameObjects.Rectangle;
  layout: TLayout;
  rows: readonly TRow[];
};

/**
 * Roster list scrolling shared by the endless and wave-planner overlays:
 * clamped scroll with scrollbar layout, wheel scrolling and the tap-vs-drag
 * accumulator. Subclasses own the pointer listeners (masked rows + viewport vs
 * a draggable viewport) and decide which row a screen point picks.
 */
export abstract class RosterListScroll<
  TRow,
  TLayout extends RosterScrollLayout,
> {
  protected view!: RosterScrollView<TRow, TLayout>;
  private scrollYValue = 0;
  private dragPointerId: number | null = null;
  private dragStartScroll = 0;
  private dragStartPointerY = 0;
  private dragAccum = 0;
  /** Parent the visible rows after the scroll position changes. */
  afterScroll: (() => void) | null = null;
  private readonly onWheel = (
    _pointer: Phaser.Input.Pointer,
    _objects: Phaser.GameObjects.GameObject[],
    _dx: number,
    deltaY: number,
  ): void => {
    if (deltaY === 0) return;
    this.applyScroll(this.scrollYValue + deltaY * WHEEL_SCROLL_FACTOR);
  };

  constructor(
    protected readonly scene: Phaser.Scene,
    /** Called when a tap (not a drag) lands on a roster row's name column. */
    protected readonly onTapRow: (enemyId: string) => void,
  ) {}

  attach(view: RosterScrollView<TRow, TLayout>): void {
    this.view = view;
  }

  get scrollY(): number {
    return this.scrollYValue;
  }

  bindWheel(): void {
    this.scene.input.on("wheel", this.onWheel);
  }

  unbindWheel(): void {
    this.scene.input.off("wheel", this.onWheel);
  }

  destroy(): void {
    this.unbindWheel();
  }

  /** Extra pixels above the list that still count as a touch (endless top slop). */
  protected viewportTopSlop(): number {
    return 0;
  }

  applyScroll(next: number): void {
    const { layout, listContent } = this.view;
    this.scrollYValue = Phaser.Math.Clamp(next, 0, layout.maxScroll);
    listContent.y = layout.listTop - this.scrollYValue;
    this.refreshScrollbar();
    // Parent the window first so the hit sync only enables rows on screen.
    this.afterScroll?.();
    const top = layout.listTop - this.viewportTopSlop();
    const bottom = layout.listTop + layout.listViewportH;
    syncListInputToViewport(listContent, top, bottom);
    const left = layout.listLeft;
    const width = layout.rowW;
    writeTouchDebugClip(listContent, {
      top,
      bottom,
      ...(left != null && width != null ? { left, right: left + width } : {}),
    });
  }

  private refreshScrollbar(): void {
    const { layout, scrollTrack, scrollThumb } = this.view;
    layoutRosterScrollbar(layout, this.scrollYValue, scrollTrack, scrollThumb);
  }

  /** Remember the press point (and current scroll) for the drag that follows. */
  protected beginPointerDrag(pointer: Phaser.Input.Pointer): void {
    this.dragPointerId = pointer.id;
    this.dragStartScroll = this.scrollYValue;
    this.dragStartPointerY = pointer.y;
    this.dragAccum = 0;
  }

  protected dragPointerMatches(pointer: Phaser.Input.Pointer): boolean {
    return this.dragPointerId === pointer.id;
  }

  /** Scroll by the pointer's travel; ignored for a pointer that is not dragging. */
  protected continuePointerDrag(pointer: Phaser.Input.Pointer): void {
    if (!this.dragPointerMatches(pointer)) return;
    const dy = pointer.y - this.dragStartPointerY;
    this.dragAccum = Math.max(this.dragAccum, Math.abs(dy));
    this.applyScroll(this.dragStartScroll - dy);
  }

  /** End the drag; returns true while it still counts as a tap. */
  protected endPointerDrag(): boolean {
    const tapped = this.dragAccum < TAP_DRAG_THRESHOLD_PX;
    this.dragPointerId = null;
    this.dragAccum = 0;
    return tapped;
  }
}
