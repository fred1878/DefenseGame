import type Phaser from "phaser";
import type { DataStore, WaveGroup } from "../../core/data/DataStore";
import { listPlayableDefenseEnemyIds } from "../../systems/endlessEnemyRoster";
import {
  clampWavePlannerCount,
  clampWavePlannerTimeMs,
  WAVE_PLANNER_COUNT_MIN,
  WAVE_PLANNER_DEFAULT_AT_MS,
  WAVE_PLANNER_DEFAULT_INTERVAL_MS,
  WAVE_PLANNER_TIME_STEP_MS,
} from "../../core/wavePlannerTiming";
import { paintRosterRowSelection } from "./rosterPanelShared";
import { RosterPanelBase, type RosterChallengeRow } from "./rosterPanelBase";
import { addButtonTapTarget, type E2eTapTargets } from "./panelE2E";
import {
  buildWavePlannerPanelUi,
  type NumField,
  type PlannerRow,
} from "../wavePlanner/WavePlannerPanelBuild";
import { setRosterLabelText } from "./rosterLabels";
import { LayoutPicker } from "./LayoutPicker";
import { MapPicker } from "./MapPicker";
import { WavePlannerPanelScroll } from "../wavePlanner/WavePlannerPanelScroll";

/**
 * Town overlay: pick foes, counts, spawn timing, then run a simulated defense wave.
 * UI build and list scrolling live in `ui/wavePlanner/`; selection, challenge
 * rating and teardown come from `RosterPanelBase`.
 */
export class WavePlannerPanel extends RosterPanelBase {
  private readonly rows: PlannerRow[];
  private readonly counts = new Map<string, number>();
  private readonly atMs = new Map<string, number>();
  private readonly intervalMs = new Map<string, number>();
  private readonly onStart: (groups: WaveGroup[]) => void;
  private readonly layoutPicker: LayoutPicker;
  private readonly mapPicker: MapPicker;
  private readonly scroll: WavePlannerPanelScroll;
  private pumpRows: () => boolean = () => false;

  constructor(
    scene: Phaser.Scene,
    store: DataStore,
    onStart: (groups: WaveGroup[]) => void,
    onDismiss?: () => void,
    onEditLayout?: () => void,
  ) {
    super(store, onDismiss);
    this.onStart = onStart;

    const enemyIds = listPlayableDefenseEnemyIds(store);
    if (enemyIds.length === 0) enemyIds.push("grunt");

    const scroll = new WavePlannerPanelScroll(scene, (id) =>
      this.toggleSelect(id),
    );
    this.scroll = scroll;
    const ui = buildWavePlannerPanelUi(
      scene,
      store,
      enemyIds,
      { counts: this.counts, atMs: this.atMs, intervalMs: this.intervalMs },
      {
        onBumpField: (enemyId, field, delta) =>
          this.bumpField(enemyId, field, delta),
        onGroupLayoutChanged: () => {
          scroll.applyScroll(scroll.scrollY);
          this.refreshSelection();
        },
        wireListViewport: (listViewport) =>
          scroll.wireListViewportDrag(listViewport),
        onStartPressed: () => {
          const groups = this.buildGroups();
          if (groups.length === 0) return;
          this.onStart(groups);
          this.destroy();
        },
        onClosePressed: () => this.close(),
      },
    );
    this.root = ui.root;
    const mapIds = store.defenseMaps?.maps.map((m) => m.id) ?? [];
    this.layoutPicker = new LayoutPicker(
      scene,
      ui.root,
      "wave-planner-layout",
      onEditLayout,
      mapIds.length >= 2 ? MapPicker.layoutShiftX() : 0,
    );
    this.mapPicker = new MapPicker(
      scene,
      ui.root,
      "wave-planner-map",
      mapIds,
      store.defenseMaps?.defaultMapId ?? "",
      this.layoutPicker.isVisible,
    );
    this.modal = ui.modal;
    this.rows = ui.rows;
    this.maskGraphics = ui.maskGraphics;
    this.challengeRatingText = ui.challengeRatingText;
    this.startBtn = ui.startBtn;
    this.closeBtn = ui.closeBtn;
    this.pumpRows = () => ui.pumpIdleRows();
    scroll.afterScroll = () => ui.syncRows(scroll.scrollY);
    scroll.attach({
      listContent: ui.listContent,
      scrollTrack: ui.scrollTrack,
      scrollThumb: ui.scrollThumb,
      layout: ui.layout,
      rows: ui.rows,
    });

    const first = enemyIds[0];
    /* v8 ignore next -- the panel fills the list with "grunt" when empty */
    if (first) this.selectOnly(first);
    this.refreshSelection();
    this.refreshStartButton();
    this.refreshChallengeRating();
    scroll.applyScroll(0);
    scroll.bindWheel();
  }

  /**
   * The frame that shows the panel again is a refresh, not a build. Idle
   * construction resumes on the frame after, so a warm open measures nothing.
   */
  private skipIdle = false;

  /** Build one not-yet-mounted roster row. The setup scene calls this each frame. */
  pumpIdle(): void {
    if (this.skipIdle) {
      this.skipIdle = false;
      return;
    }
    this.pumpRows();
  }

  protected override afterReopen(): void {
    this.skipIdle = true;
    this.scroll.applyScroll(this.scroll.scrollY);
    this.layoutPicker.refresh();
    this.mapPicker.setSharedRow(this.layoutPicker.isVisible);
    this.mapPicker.refresh();
  }

  protected challengeRows(): RosterChallengeRow[] {
    return this.buildGroups().map((g) => ({
      enemyId: g.enemyId,
      count: g.count,
    }));
  }

  protected teardownScroll(): void {
    this.scroll.unbindWheel();
  }

  private bumpField(enemyId: string, field: NumField, delta: number): void {
    if (field === "count") {
      const next = clampWavePlannerCount(
        (this.counts.get(enemyId) ?? WAVE_PLANNER_COUNT_MIN) + delta,
      );
      this.counts.set(enemyId, next);
    } else if (field === "atMs") {
      const next = clampWavePlannerTimeMs(
        (this.atMs.get(enemyId) ?? 0) + delta * WAVE_PLANNER_TIME_STEP_MS,
      );
      this.atMs.set(enemyId, next);
    } else {
      const next = clampWavePlannerTimeMs(
        (this.intervalMs.get(enemyId) ?? WAVE_PLANNER_DEFAULT_INTERVAL_MS) +
          delta * WAVE_PLANNER_TIME_STEP_MS,
      );
      this.intervalMs.set(enemyId, next);
    }
    const row = this.rows.find((r) => r.enemyId === enemyId);
    if (row) {
      setRosterLabelText(row.values.count, `${this.counts.get(enemyId)}`);
      setRosterLabelText(row.values.atMs, `${this.atMs.get(enemyId)}`);
      setRosterLabelText(
        row.values.intervalMs,
        `${this.intervalMs.get(enemyId)}`,
      );
    }
    this.refreshChallengeRating();
  }

  private buildGroups(): WaveGroup[] {
    return this.selected.map((enemyId) => ({
      enemyId,
      count: this.counts.get(enemyId) ?? WAVE_PLANNER_COUNT_MIN,
      atMs: this.atMs.get(enemyId) ?? WAVE_PLANNER_DEFAULT_AT_MS,
      intervalMs:
        this.intervalMs.get(enemyId) ?? WAVE_PLANNER_DEFAULT_INTERVAL_MS,
    }));
  }

  protected refreshSelection(): void {
    for (const row of this.rows) {
      const on = this.isSelected(row.enemyId);
      paintRosterRowSelection(row, on);
      const alpha = on ? 1 : 0.55;
      for (const key of ["count", "atMs", "intervalMs"] as const) {
        row.minus[key].setAlpha(alpha);
        row.plus[key].setAlpha(alpha);
        row.minusArt[key]?.setAlpha(alpha);
        row.plusArt[key]?.setAlpha(alpha);
        row.minusGlyph[key]?.setAlpha(alpha);
        row.plusGlyph[key]?.setAlpha(alpha);
        row.values[key].setAlpha(alpha);
      }
    }
  }

  e2eTapTargets(): E2eTapTargets {
    // A closed panel keeps its objects but is not on screen: report nothing.
    if (!this.isOpen) return {};
    const out: E2eTapTargets = {};
    addButtonTapTarget(out, "wave-planner-start", this.startBtn?.container);
    addButtonTapTarget(out, "wave-planner-close", this.closeBtn?.container);
    this.layoutPicker.e2eTapTargets(out);
    this.mapPicker.e2eTapTargets(out);
    return out;
  }
}
