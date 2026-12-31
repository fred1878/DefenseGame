import type Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
import { themeInt } from "../theme/dgTheme";
import type { DataStore } from "../../core/data/DataStore";
import type { EndlessRunSelection } from "../../core/defenseRunMode";
import { listPlayableDefenseEnemyIds } from "../../systems/endlessEnemyRoster";
import {
  clampEndlessConcurrent,
  ENDLESS_CONCURRENT_MIN,
} from "../../core/endlessLimits";
import { setRosterLabelText } from "./rosterLabels";
import { paintRosterRowSelection } from "./rosterPanelShared";
import { RosterPanelBase, type RosterChallengeRow } from "./rosterPanelBase";
import type { ScreenRect } from "../layout/screenLayout";
import {
  paintUiRoundedRect,
  type UiRoundedRect,
} from "../layout/uiRoundedRect";
import {
  buildEndlessModePanelUi,
  type EndlessListLayout,
  type EnemyRow,
} from "../endlessMode/EndlessModePanelBuild";
import { LayoutPicker } from "./LayoutPicker";
import { MapPicker } from "./MapPicker";
import { EndlessModePanelScroll } from "../endlessMode/EndlessModePanelScroll";
import {
  endlessPanelE2eScrollState,
  endlessPanelE2eTapTargets,
  type EndlessPanelScrollState,
} from "../endlessMode/EndlessModePanelE2E";
import {
  collectEndlessModeTouchDebugScreenRects,
  type EndlessModeTouchDebugInput,
} from "../endlessMode/EndlessModePanelTouchDebug";

/**
 * Town overlay: multi-select foes, per-type concurrent caps, then start endless defense.
 * UI build, list scrolling and e2e helpers live in `ui/endlessMode/`; selection,
 * challenge rating and teardown come from `RosterPanelBase`.
 */
export class EndlessModePanel extends RosterPanelBase {
  private readonly rows: EnemyRow[];
  /** Every playable id, including tier variants that are not built until expanded. */
  private readonly rosterIds: readonly string[];
  private readonly layoutPicker: LayoutPicker;
  private readonly mapPicker: MapPicker;
  private readonly layout: EndlessListLayout;
  private readonly caps = new Map<string, number>();
  private readonly onStart: (
    selections: EndlessRunSelection[],
    infiniteHp: boolean,
  ) => void;
  private infiniteHp = true;
  private infiniteHpBg!: UiRoundedRect;
  private infiniteHpCheck!: { setText(glyph: string): unknown };
  private pumpRows: () => boolean;
  private infiniteHpRowY = 0;
  private readonly challengeRatingY: number;
  private readonly startButtonY: number;
  private readonly scroll: EndlessModePanelScroll;
  private readonly listViewport: Phaser.GameObjects.Rectangle;
  private readonly scrollTrack: Phaser.GameObjects.Rectangle;
  private readonly scrollThumb: Phaser.GameObjects.Rectangle;

  constructor(
    scene: Phaser.Scene,
    store: DataStore,
    onStart: (selections: EndlessRunSelection[], infiniteHp: boolean) => void,
    onDismiss?: () => void,
    onEditLayout?: () => void,
  ) {
    super(scene, store, onDismiss);
    this.onStart = onStart;

    const enemyIds = listPlayableDefenseEnemyIds(store);
    if (enemyIds.length === 0) enemyIds.push("grunt");
    this.rosterIds = enemyIds;

    const scroll = new EndlessModePanelScroll(scene, (id) =>
      this.toggleSelect(id),
    );
    this.scroll = scroll;
    const ui = buildEndlessModePanelUi(scene, store, enemyIds, this.caps, {
      listViewportHitForScroll: (x, y) => scroll.listViewportHitForScroll(x, y),
      listViewportPointerToScreen: (viewport, lx, ly) =>
        scroll.listViewportPointerToScreen(viewport, lx, ly),
      rowNameHitTest: (row) => scroll.rowNameHitTest(row),
      rowCapHitTest: (row) => scroll.rowCapHitTest(row),
      onBumpCap: (enemyId, delta) => this.bumpCap(enemyId, delta),
      onRowPointerDown: (pointer, enemyId) =>
        scroll.beginDrag(pointer, "row", enemyId),
      onCapPointerDown: (pointer) => scroll.beginDrag(pointer, "cap"),
      onViewportPointerDown: (pointer) => scroll.beginDrag(pointer, "viewport"),
      onGroupLayoutChanged: () => {
        playUiSfx(scene, "tab");
        scroll.applyScroll(scroll.scrollY);
        this.refreshSelection();
      },
      onToggleInfiniteHp: () => this.toggleInfiniteHp(),
      onStartPressed: () => {
        const selections = this.buildSelections();
        if (selections.length === 0) return;
        this.onStart(selections, this.infiniteHp);
        this.destroy();
      },
      onClosePressed: () => this.close(),
    });
    this.root = ui.root;
    const mapIds = store.defenseMaps?.maps.map((m) => m.id) ?? [];
    this.layoutPicker = new LayoutPicker(
      scene,
      ui.root,
      "endless-layout",
      onEditLayout,
      mapIds.length >= 2 ? MapPicker.layoutShiftX() : 0,
    );
    this.mapPicker = new MapPicker(
      scene,
      ui.root,
      "endless-map",
      mapIds,
      store.defenseMaps?.defaultMapId ?? "",
      this.layoutPicker.isVisible,
    );
    this.modal = ui.modal;
    this.rows = ui.rows;
    this.layout = ui.layout;
    this.maskGraphics = ui.maskGraphics;
    this.infiniteHpRowY = ui.infiniteHpRowY;
    this.infiniteHpBg = ui.infiniteHpBg;
    this.infiniteHpCheck = ui.infiniteHpCheck;
    this.challengeRatingY = ui.challengeRatingY;
    this.challengeRatingText = ui.challengeRatingText;
    this.startButtonY = ui.startButtonY;
    this.startBtn = ui.startBtn;
    this.closeBtn = ui.closeBtn;
    this.listViewport = ui.listViewport;
    this.scrollTrack = ui.scrollTrack;
    this.scrollThumb = ui.scrollThumb;
    this.pumpRows = () => ui.pumpIdleRows();
    scroll.afterScroll = () => ui.syncRows(scroll.scrollY);
    scroll.attach({
      listContent: ui.listContent,
      scrollTrack: ui.scrollTrack,
      scrollThumb: ui.scrollThumb,
      layout: ui.layout,
      rows: ui.rows,
    });

    this.selectOnly(enemyIds[0]!);
    this.refreshSelection();
    this.refreshStartButton();
    this.refreshChallengeRating();
    this.refreshInfiniteHpVisuals();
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
    return this.buildSelections().map((s) => ({
      enemyId: s.enemyId,
      count: s.concurrentCap,
    }));
  }

  protected teardownScroll(): void {
    this.scroll.destroy();
  }

  private bumpCap(enemyId: string, delta: number): void {
    playUiSfx(this.scene, "click");
    const cur = this.caps.get(enemyId) ?? ENDLESS_CONCURRENT_MIN;
    const next = clampEndlessConcurrent(cur + delta);
    this.caps.set(enemyId, next);
    const row = this.rows.find((r) => r.enemyId === enemyId);
    if (row) setRosterLabelText(row.capValue, `${next}`);
    this.refreshChallengeRating();
  }

  private buildSelections(): EndlessRunSelection[] {
    return this.selected.map((enemyId) => ({
      enemyId,
      concurrentCap: this.caps.get(enemyId) ?? ENDLESS_CONCURRENT_MIN,
    }));
  }

  protected refreshSelection(): void {
    for (const row of this.rows) {
      const on = this.isSelected(row.enemyId);
      paintRosterRowSelection(row, on);
      row.capBg.setStrokeStyle(
        2,
        on ? themeInt("accentGold") : themeInt("borderIron"),
      );
      row.capMinus.setAlpha(on ? 1 : 0.65);
      row.capPlus.setAlpha(on ? 1 : 0.65);
      row.capMinusArt?.setAlpha(on ? 1 : 0.65);
      row.capPlusArt?.setAlpha(on ? 1 : 0.65);
      row.capMinusGlyph?.setAlpha(on ? 1 : 0.65);
      row.capPlusGlyph?.setAlpha(on ? 1 : 0.65);
      row.capValue.setAlpha(on ? 1 : 0.65);
    }
  }

  private refreshInfiniteHpVisuals(): void {
    paintUiRoundedRect(
      this.infiniteHpBg,
      this.infiniteHp ? themeInt("bgSelected") : themeInt("bgRaised"),
      this.infiniteHp ? themeInt("accentGold") : themeInt("borderIron"),
    );
    this.infiniteHpCheck.setText(this.infiniteHp ? "☑" : "☐");
  }

  private toggleInfiniteHp(): void {
    playUiSfx(this.scene, "click");
    this.infiniteHp = !this.infiniteHp;
    this.refreshInfiniteHpVisuals();
  }

  e2eSelectedEnemyId(): string | null {
    return this.selected[0] ?? null;
  }

  e2eSelectedEnemyIds(): string[] {
    return [...this.selected].sort();
  }

  e2eRosterEnemyIds(): string[] {
    return [...this.rosterIds];
  }

  e2eEnemyConcurrentCap(enemyId: string): number | null {
    return this.caps.get(enemyId) ?? null;
  }

  touchDebugScreenRects(): ScreenRect[] {
    const input: EndlessModeTouchDebugInput = {
      layout: this.layout,
      scroll: this.scroll,
      rows: this.rows,
      listViewport: this.listViewport,
      scrollTrack: this.scrollTrack,
      scrollThumb: this.scrollThumb,
      infiniteHpBg: this.infiniteHpBg,
      startBtn: this.startBtn,
      closeBtn: this.closeBtn,
    };
    return collectEndlessModeTouchDebugScreenRects(input);
  }

  e2eTapTargets(): Record<string, { x: number; y: number }> {
    // A closed panel keeps its objects but is not on screen: report nothing.
    if (!this.isOpen) return {};
    const out = endlessPanelE2eTapTargets({
      rows: this.rows,
      scroll: this.scroll,
      startBtn: this.startBtn,
      closeBtn: this.closeBtn,
      infiniteHpRowY: this.infiniteHpRowY,
      challengeRatingY: this.challengeRatingY,
    });
    this.layoutPicker.e2eTapTargets(out);
    this.mapPicker.e2eTapTargets(out);
    return out;
  }

  e2eFooterLayout(): {
    infiniteHpY: number;
    challengeRatingY: number;
    startY: number;
  } {
    return {
      infiniteHpY: this.infiniteHpRowY,
      challengeRatingY: this.challengeRatingY,
      startY: this.startButtonY,
    };
  }

  e2eInfiniteHpEnabled(): boolean {
    return this.infiniteHp;
  }

  e2eSetInfiniteHp(enabled: boolean): void {
    if (this.infiniteHp !== enabled) this.toggleInfiniteHp();
  }

  e2eScrollEnemyList(deltaY: number): void {
    this.scroll.applyScroll(this.scroll.scrollY + deltaY);
  }

  e2eEnemyListScrollState(): EndlessPanelScrollState {
    return endlessPanelE2eScrollState(this.scroll.scrollY, this.layout);
  }

  e2eStartWithEnemy(enemyId: string, infiniteHp = false): void {
    const defaultCap = clampEndlessConcurrent(
      this.store.player.endlessPanelDefaultConcurrent,
    );
    this.caps.set(enemyId, defaultCap);
    const row = this.rows.find((r) => r.enemyId === enemyId);
    if (row) setRosterLabelText(row.capValue, `${defaultCap}`);
    this.selectOnly(enemyId);
    this.refreshSelection();
    this.refreshChallengeRating();
    this.e2eSetInfiniteHp(infiniteHp);
    const selections = this.buildSelections();
    this.onStart(selections, this.infiniteHp);
    this.destroy();
  }

  e2eToggleEnemy(enemyId: string): void {
    this.toggleSelect(enemyId);
  }

  e2eSetEnemyCap(enemyId: string, cap: number): void {
    this.caps.set(enemyId, clampEndlessConcurrent(cap));
    const row = this.rows.find((r) => r.enemyId === enemyId);
    if (row) setRosterLabelText(row.capValue, `${this.caps.get(enemyId)}`);
  }
}
