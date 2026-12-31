import type Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
import type { DataStore } from "../../core/data/DataStore";
import type { ModalPanel } from "../../input/modalBackdrop";
import { sumChallengeRating } from "../../systems/challengeRating";
import type { createTouchButton } from "../touch/touchButton";
import { setRosterLabelText, type RosterLabelObject } from "./rosterLabels";
import { setRosterStartEnabled } from "./rosterPanelShared";

/** One counted selection: the endless per-enemy cap, or the planner count. */
export type RosterChallengeRow = { enemyId: string; count: number };

/**
 * Skeleton shared by the town roster overlays (endless mode, wave planner): the
 * selected-id set, challenge-rating line, Start enabled state and modal
 * teardown. Subclasses own their rows, steppers, list build and scroll wiring.
 */
export abstract class RosterPanelBase {
  private readonly selectedIds = new Set<string>();
  private readonly onDismiss: (() => void) | undefined;
  private tornDown = false;
  /** Closed but kept built; `reopen()` shows it again without rebuilding. */
  private closed = false;

  protected readonly store: DataStore;
  protected root!: Phaser.GameObjects.Container;
  protected maskGraphics!: Phaser.GameObjects.Graphics;
  protected challengeRatingText!: RosterLabelObject;
  protected modal!: ModalPanel;
  protected startBtn: ReturnType<typeof createTouchButton> | null = null;
  protected closeBtn: ReturnType<typeof createTouchButton> | null = null;

  constructor(
    protected readonly scene: Phaser.Scene,
    store: DataStore,
    onDismiss?: () => void,
  ) {
    this.store = store;
    this.onDismiss = onDismiss;
    playUiSfx(scene, "panelOpen");
  }

  /** Selected ids in insertion order. */
  protected get selected(): readonly string[] {
    return [...this.selectedIds];
  }

  protected isSelected(enemyId: string): boolean {
    return this.selectedIds.has(enemyId);
  }

  /** Make `enemyId` the only selected row (e2e helpers). */
  protected selectOnly(enemyId: string): void {
    this.selectedIds.clear();
    this.selectedIds.add(enemyId);
  }

  /** Counted selections feeding the challenge rating. */
  protected abstract challengeRows(): readonly RosterChallengeRow[];

  /** Repaint selected / unselected row chrome. */
  protected abstract refreshSelection(): void;

  /** Release the list scrolling the subclass wired up. */
  protected abstract teardownScroll(): void;

  /** True while the panel is on screen (closed panels stay built for reuse). */
  get isOpen(): boolean {
    return !this.closed && !this.tornDown;
  }

  protected toggleSelect(enemyId: string): void {
    playUiSfx(this.scene, "click");
    if (this.selectedIds.has(enemyId)) {
      this.selectedIds.delete(enemyId);
    } else {
      this.selectedIds.add(enemyId);
    }
    this.refreshSelection();
    this.refreshStartButton();
    this.refreshChallengeRating();
  }

  protected refreshStartButton(): void {
    setRosterStartEnabled(this.startBtn, this.selectedIds.size > 0);
  }

  protected refreshChallengeRating(): void {
    const total = sumChallengeRating(this.store, [...this.challengeRows()]);
    setRosterLabelText(this.challengeRatingText, `Challenge rating: ${total}`);
  }

  /**
   * Close without destroying: release the modal input and hide the overlay, so
   * `reopen()` costs one refresh instead of a rebuild (the warm open the
   * benchmark measures).
   */
  close(): void {
    if (this.tornDown || this.closed) return;
    this.closed = true;
    playUiSfx(this.scene, "panelClose");
    this.modal.suspend();
    this.onDismiss?.();
  }

  /** Show a closed panel again on the current store (selection and scroll kept). */
  reopen(): void {
    if (this.tornDown) throw new Error("RosterPanel.reopen after destroy");
    if (!this.closed) return;
    this.closed = false;
    playUiSfx(this.scene, "panelOpen");
    this.modal.resume();
    this.refreshStartButton();
    this.refreshChallengeRating();
    this.refreshSelection();
    this.afterReopen();
  }

  /** Subclass hook: re-clamp scrolling or repaint state a reopen must show. */
  protected abstract afterReopen(): void;

  destroy(): void {
    if (this.tornDown) return;
    const wasOpen = !this.closed;
    this.tornDown = true;
    this.modal.close();
    this.teardownScroll();
    if (this.maskGraphics.active) this.maskGraphics.destroy();
    if (this.startBtn?.container.active) this.startBtn.container.destroy();
    if (this.closeBtn?.container.active) this.closeBtn.container.destroy();
    if (this.root.active) this.root.destroy();
    if (wasOpen) {
      playUiSfx(this.scene, "panelClose");
      this.onDismiss?.();
    }
  }
}
