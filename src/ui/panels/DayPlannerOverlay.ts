import type Phaser from "phaser";
import { playMusic, stopMusic } from "../../audio/music";
import { playUiSfx } from "../../audio/uiSfx";
import type { AlliesConfig } from "../../core/data/normalizeAllies";
import type { QuestsConfig } from "../../core/data/normalizeQuests";
import { peekDataStore } from "../../core/registryKeys";
import type { DaySegment, SaveGame } from "../../core/save/saveTypes";
import { getDayActivitiesConfig } from "../../content/dayActivitiesConfig";
import { INPUT_MODALITY } from "../../input/inputModality";
import { commitActivity } from "../../systems/dayRules";
import { acceptQuest } from "../../systems/questRules";
import { hasPermanent } from "../../systems/permanents";
import { DG_THEME } from "../theme/dgTheme";
import type { Box, Button, DgKit, Tap } from "../gearPanel/dgPanelKit";
import type { CardLabel } from "../gearPanel/cardLabelAtlas";
import { createOverlayRoot } from "../gearPanel/gearPanelChrome";
import { playPanelSfx } from "../gearPanel/panelSfx";
import { addTapTarget, type E2eTapTargets } from "./panelE2E";
import {
  dayPlannerView,
  type DayPlannerCard,
  type DayPlannerQuestCard,
  type DayPlannerTab,
  type DayPlannerView,
  type DaySegmentPill,
} from "./dayPlannerView";

/**
 * Segment indicators: Morning / Afternoon / Evening. Each is a status dot and
 * a caption, not a button, so it draws no slot and no border.
 */
const SEG_Y = 108;
const SEG_H = 32;
/** Left edge of the segment strip and of the tabs, inset from the panel edge. */
const ROW_INSET = 32;
/** Three cells fill the row between the insets. */
const SEG_W = 154;
const SEG_GAP = 6;
/** Diameter of the status dot at the left of each segment caption. */
const SEG_DOT = 12;
/** Gap between a status dot and its caption. */
const SEG_LABEL_GAP = 8;
/** Tabs: Activities | Quests. */
const TAB_Y = 148;
const TAB_H = 34;
const TAB_W = 236;
/** Resume banner shown when a committed outing waits. */
const BANNER_Y = 190;
const BANNER_H = 32;
/** Activity cards: up to five without paging. */
const CARDS_TOP = 232;
const CARD_H = 112;
const CARD_GAP = 8;
const MAX_CARDS = 5;
const ROW_X = 16;
const ROW_W = 508;
/** Pager for more than five cards. */
const PAGER_Y = 846;
/** Active contract roster between the pager and the note line. */
const CONTRACTS_Y = 908;
/** Note line and pinned Start night button. */
const NOTE_Y = 964;
const BTN_Y = 1006;
const BTN_H = 56;
const STAY_W = 170;

/** Dot ring and caption ink for a segment in its current, spent or later state. */
function segmentInk(pill: DaySegmentPill): { ring: string; caption: string } {
  if (pill.current)
    return {
      ring: DG_THEME.accentGoldBright,
      caption: DG_THEME.accentGoldBright,
    };
  if (pill.spent)
    return { ring: DG_THEME.accentGold, caption: DG_THEME.textMuted };
  return { ring: DG_THEME.borderSteel, caption: DG_THEME.textSecondary };
}

type SegmentCell = {
  id: DaySegment;
  box: Box;
  label: CardLabel;
  tap: Tap;
};

type TabCell = {
  id: DayPlannerTab;
  box: Box;
  label: CardLabel;
  tap: Tap;
};

export type DayPlannerOverlayOptions = {
  /** Ally catalog for contract names; falls back to the loaded DataStore. */
  allies?: AlliesConfig | undefined;
  /** Quest catalog for the Quests tab. */
  quests?: QuestsConfig | undefined;
  /** Opens the talent panel after `talent_lecture` commits. */
  onTalentLecture?: (() => void) | undefined;
  /** Runs a ready evening turn-in; the Turn in button hides without it. */
  onQuestTurnIn?: ((questId: string) => void) | undefined;
  /** Opens the rolled special shop overlay after a shopSession commit. */
  onOpenShopSession?: ((shopId: string) => void) | undefined;
};

type CellCard = DayPlannerCard | DayPlannerQuestCard;

function isQuestCard(card: CellCard): card is DayPlannerQuestCard {
  return "canTurnIn" in card;
}

type CardCell = {
  /** Card id, or empty string when the slot is empty. */
  id: string;
  /** True when the slot shows a quest instead of an activity. */
  quest: boolean;
  /** Quest action for the current card, or null when none is ready. */
  questAction: "accept" | "turnIn" | null;
  box: Box;
  title: CardLabel;
  meta: Phaser.GameObjects.Text;
  chips: Phaser.GameObjects.Text;
  detail: Phaser.GameObjects.Text;
  button: Button;
  /** Presence marker for the `day-activity-{id}` or `day-quest-{id}` test id. */
  marker: { x: number; y: number };
};

/**
 * Day planner overlay, opened from Gallows Square on a calendar day
 * (`docs/ADVENTURE.md`): segment strip, tabs, activity cards, pinned Start
 * night. Committing an activity charges its segments at once.
 */
export class DayPlannerOverlay {
  private readonly root: Phaser.GameObjects.Container;
  private readonly kit: DgKit;
  private readonly lease: ReturnType<typeof createOverlayRoot>["lease"];
  private readonly subtitle: CardLabel;
  private readonly gold: CardLabel;
  private readonly closeTap: Tap;
  private readonly segmentCells: SegmentCell[];
  private readonly tabCells: TabCell[];
  private readonly bannerBox: Box;
  private readonly bannerLabel: CardLabel;
  private readonly emptyLabel: Phaser.GameObjects.Text;
  private readonly cells: CardCell[];
  private readonly prevButton: Button;
  private readonly nextButton: Button;
  private readonly pageLabel: CardLabel;
  private readonly stayButton: Button;
  private readonly startButton: Button;
  private readonly contractsText: Phaser.GameObjects.Text;
  private readonly note: Phaser.GameObjects.Text;
  private readonly visibleCards: (CellCard | null)[] = [];
  private readonly visibleActiveResume: boolean[] = [];
  private readonly quests: QuestsConfig;
  private readonly allies: AlliesConfig;
  private tab: DayPlannerTab = "activities";
  private page = 0;
  private confirming = false;
  private noteText: string | null = null;
  private intelText = "";
  private intelPending = false;
  private tornDown = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly getSave: () => SaveGame,
    private readonly onSaveChange: (save: SaveGame) => void,
    private readonly onDismiss: (() => void) | undefined,
    private readonly onStartNight: () => void,
    private readonly onResume?: ((activityId: string) => void) | undefined,
    private readonly onStartAdventure?:
      | ((activityId: string) => void)
      | undefined,
    private readonly options: DayPlannerOverlayOptions = {},
  ) {
    const o = createOverlayRoot(this.scene, INPUT_MODALITY.townDayPlanner);
    this.quests = options.quests ?? { quests: [] };
    this.allies = options.allies ??
      peekDataStore(this.scene.registry)?.allies ?? { allies: [] };
    playUiSfx(this.scene, "panelOpen");
    playMusic(this.scene, "day_planner");
    this.root = o.root;
    this.kit = o.kit;
    this.lease = o.lease;
    const kit = this.kit;

    const head = kit.header("Day Planner", () => this.destroy());
    this.subtitle = head.subtitle;
    this.gold = head.gold;
    this.closeTap = head.close;
    this.subtitle.shrink("", 200);

    this.segmentCells = this.buildSegmentCells(kit);
    this.tabCells = this.buildTabCells(kit);
    const banner = this.buildBanner(kit);
    this.bannerBox = banner.box;
    this.bannerLabel = banner.label;
    this.emptyLabel = kit.text(270, CARDS_TOP + 80, "", {
      size: 12,
      color: DG_THEME.textSecondary,
      originX: 0.5,
      originY: 0.5,
    });
    this.cells = this.buildCardCells(kit);
    const pager = this.buildPager(kit);
    this.prevButton = pager.prev;
    this.nextButton = pager.next;
    this.pageLabel = pager.pageLabel;
    this.contractsText = kit.text(270, CONTRACTS_Y, "", {
      size: 12,
      color: DG_THEME.textSecondary,
      originX: 0.5,
      originY: 0.5,
      wrap: 480,
    });
    this.contractsText.setData("testid", "day-contracts");
    this.note = kit.text(270, NOTE_Y, "", {
      size: 12,
      color: DG_THEME.textSecondary,
      originX: 0.5,
      originY: 0.5,
      wrap: 480,
    });
    const footer = this.buildFooter(kit);
    this.stayButton = footer.stay;
    this.startButton = footer.start;
    this.startButton.tap.zone.setData("testid", "day-start-night");

    this.refresh();
    kit.whenTitleFontReady(() => {
      if (!this.tornDown) this.refresh();
    });
  }

  private buildSegmentCells(kit: DgKit): SegmentCell[] {
    const out: SegmentCell[] = [];
    for (let i = 0; i < 3; i++) {
      const x = ROW_INSET + i * (SEG_W + SEG_GAP);
      const id = (["morning", "afternoon", "evening"] as const)[i]!;
      const box = kit.box(x, SEG_Y + (SEG_H - SEG_DOT) / 2, SEG_DOT, SEG_DOT, {
        fill: DG_THEME.bgSlot,
        stroke: DG_THEME.borderIron,
        strokeWidth: 2,
        radius: SEG_DOT / 2,
      });
      const label = kit.label(
        x + SEG_DOT + SEG_LABEL_GAP,
        SEG_Y + SEG_H / 2,
        "",
        {
          size: 11,
          title: true,
          originX: 0,
          originY: 0.5,
        },
      );
      const tap = kit.tap(x, SEG_Y, SEG_W, SEG_H, () => undefined);
      out.push({ id, box, label, tap });
    }
    return out;
  }

  private buildTabCells(kit: DgKit): TabCell[] {
    const out: TabCell[] = [];
    for (let i = 0; i < 2; i++) {
      const id: DayPlannerTab = i === 0 ? "activities" : "quests";
      const x = ROW_INSET + i * (TAB_W + 4);
      const box = kit.box(x, TAB_Y, TAB_W, TAB_H, {
        fill: DG_THEME.bgSlot,
        stroke: DG_THEME.borderIron,
        strokeWidth: 1,
        radius: 9,
      });
      const label = kit.label(x + TAB_W / 2, TAB_Y + TAB_H / 2, "", {
        size: 10,
        title: true,
        originX: 0.5,
        originY: 0.5,
      });
      const tap = kit.tap(x, TAB_Y, TAB_W, TAB_H, () => this.setTab(id));
      out.push({ id, box, label, tap });
    }
    return out;
  }

  private buildBanner(kit: DgKit): { box: Box; label: CardLabel } {
    return {
      box: kit.box(ROW_X, BANNER_Y, ROW_W, BANNER_H, {
        fill: DG_THEME.bgRaised,
        stroke: DG_THEME.accentGold,
        strokeWidth: 1,
        radius: 10,
      }),
      label: kit.label(
        ROW_X + 14,
        BANNER_Y + BANNER_H / 2,
        "Continue your outing",
        {
          size: 11,
          bold: true,
          color: DG_THEME.accentGoldBright,
          originY: 0.5,
        },
      ),
    };
  }

  private buildCardCells(kit: DgKit): CardCell[] {
    const out: CardCell[] = [];
    for (let i = 0; i < MAX_CARDS; i++) {
      const y = CARDS_TOP + i * (CARD_H + CARD_GAP);
      const cell: CardCell = {
        id: "",
        quest: false,
        questAction: null,
        box: kit.box(ROW_X, y, ROW_W, CARD_H, {
          fill: DG_THEME.bgRaised,
          stroke: DG_THEME.borderIron,
          radius: 10,
        }),
        title: kit.label(ROW_X + 18, y + 20, "", {
          size: 15,
          bold: true,
          originX: 0,
          originY: 0.5,
        }),
        meta: kit.text(ROW_X + 18, y + 36, "", {
          size: 11,
          color: DG_THEME.accentGoldBright,
          originX: 0,
          originY: 0,
        }),
        chips: kit.text(ROW_X + 18, y + 56, "", {
          size: 10,
          color: DG_THEME.textSecondary,
          originX: 0,
          originY: 0,
        }),
        detail: kit.text(ROW_X + 18, y + 74, "", {
          size: 11,
          color: DG_THEME.accentGoldBright,
          originX: 0,
          originY: 0,
          wrap: 330,
          lineSpacing: 2,
        }),
        button: kit.button(
          ROW_X + 364,
          y + 34,
          126,
          44,
          "Commit",
          "equip",
          null,
          () => this.onCellTap(cell),
          { size: 13 },
        ),
        marker: { x: ROW_X + 60, y: y + 22 },
      };
      out.push(cell);
    }
    return out;
  }

  private buildPager(kit: DgKit): {
    prev: Button;
    next: Button;
    pageLabel: CardLabel;
  } {
    const prev = kit.button(
      ROW_X,
      PAGER_Y,
      120,
      34,
      "‹ Prev",
      "neutral",
      null,
      () => this.turnPage(-1),
      { size: 11 },
    );
    const next = kit.button(
      ROW_X + ROW_W - 120,
      PAGER_Y,
      120,
      34,
      "Next ›",
      "neutral",
      null,
      () => this.turnPage(1),
      { size: 11 },
    );
    const pageLabel = kit.label(270, PAGER_Y + 17, "", {
      size: 11,
      color: DG_THEME.textSecondary,
      originX: 0.5,
      originY: 0.5,
    });
    return { prev, next, pageLabel };
  }

  private buildFooter(kit: DgKit): { stay: Button; start: Button } {
    const stay = kit.button(
      ROW_X,
      BTN_Y,
      STAY_W,
      BTN_H,
      "Stay",
      "neutral",
      null,
      () => {
        playPanelSfx(this.kit.scene, "click");
        this.confirming = false;
        this.noteText = null;
        this.refresh();
      },
      { size: 14 },
    );
    const start = kit.button(
      ROW_X,
      BTN_Y,
      ROW_W,
      BTN_H,
      "Start night",
      "buy",
      "sword",
      () => this.onStartNightTap(),
      { size: 16 },
    );
    return { stay, start };
  }

  private setTab(tab: DayPlannerTab): void {
    if (this.tab === tab) return;
    this.tab = tab;
    this.page = 0;
    this.noteText = null;
    playPanelSfx(this.kit.scene, "tab");
    this.refresh();
  }

  private turnPage(delta: number): void {
    playPanelSfx(this.kit.scene, "click");
    this.page += delta;
    this.refresh();
  }

  private onCellTap(cell: CardCell): void {
    if (cell.quest) {
      if (cell.questAction === "accept") {
        this.onQuestAccept(cell.id);
        return;
      }
      playPanelSfx(this.kit.scene, "click");
      this.options.onQuestTurnIn?.(cell.id);
      this.refresh();
      return;
    }
    this.onCardTap(cell.id);
  }

  private onQuestAccept(id: string): void {
    const save = this.getSave();
    const next = acceptQuest(save, id, this.quests);
    if (next === save) {
      playPanelSfx(this.kit.scene, "error");
      this.noteText = "This quest cannot be accepted.";
      this.refresh();
      return;
    }
    playPanelSfx(this.kit.scene, "equip");
    this.noteText = null;
    this.onSaveChange(next);
    this.refresh();
  }

  private onCardTap(id: string): void {
    const save = this.getSave();
    const activeRunId = save.day?.activeRun?.activityId;
    if (this.onResume && activeRunId === id) {
      playPanelSfx(this.kit.scene, "click");
      this.destroy(true);
      this.onResume(id);
      return;
    }
    const result = commitActivity(save, id, getDayActivitiesConfig());
    if (!result.ok) {
      playPanelSfx(this.kit.scene, "error");
      this.noteText = result.message;
      this.refresh();
      return;
    }
    playPanelSfx(this.kit.scene, "equip");
    this.onSaveChange(result.save);
    if (result.def.kind === "adventure" || result.def.kind === "defense") {
      this.destroy(true);
      this.onStartAdventure?.(id);
      return;
    }
    if (result.def.kind === "shopSession") {
      const shopId = result.def.shopId;
      if (shopId && this.options.onOpenShopSession) {
        this.destroy(true);
        this.options.onOpenShopSession(shopId);
        return;
      }
    }
    if (result.def.id === "talent_lecture") {
      this.destroy(true);
      this.options.onTalentLecture?.();
      return;
    }
    this.noteText = result.message;
    this.confirming = false;
    this.refresh();
  }

  private onStartNightTap(): void {
    if (this.getSave().day?.activeRun && !this.confirming) {
      playPanelSfx(this.kit.scene, "click");
      this.confirming = true;
      this.noteText = "You'll finish this outing tomorrow.";
      this.refresh();
      return;
    }
    this.destroy();
    this.onStartNight();
  }

  private refresh(): void {
    const v = dayPlannerView(
      this.getSave(),
      getDayActivitiesConfig(),
      this.tab,
      this.quests,
      this.allies,
      {
        maps: peekDataStore(this.scene.registry)?.adventureMaps,
        routes: peekDataStore(this.scene.registry)?.adventureRoutes,
        profiles: peekDataStore(this.scene.registry)?.dayRewardProfiles,
        wave: peekDataStore(this.scene.registry)?.getWaveForNight?.(
          this.getSave().night,
        ),
        enemies: peekDataStore(this.scene.registry)?.enemies,
      },
    );
    this.intelText = v.intelText;
    this.paintChrome(v);
    this.paintCards(v);
    this.paintContracts(v);
    this.paintFooter();
    this.ensureWaveIntel();
  }

  /** Wave rows load with defense data, which Town may still be fetching. */
  private ensureWaveIntel(): void {
    if (this.intelPending) return;
    if (!hasPermanent(this.getSave(), "wave_intel")) return;
    const store = peekDataStore(this.scene.registry);
    if (!store || store.defenseDataReady) return;
    const load = store.ensureDefenseDataLoaded?.(import.meta.env.BASE_URL);
    if (!load) return;
    this.intelPending = true;
    void load.then(
      () => {
        this.intelPending = false;
        if (!this.tornDown) this.refresh();
      },
      () => {
        this.intelPending = false;
      },
    );
  }

  private paintChrome(v: DayPlannerView): void {
    this.subtitle.shrink(`Night ${v.night}`, 200);
    this.gold.setText(v.goldLabel);
    for (const seg of this.segmentCells) {
      const pill = v.segments.find((p) => p.id === seg.id)!;
      const ink = segmentInk(pill);
      seg.label.setText(pill.label);
      seg.box.paint({
        fill: pill.spent ? DG_THEME.accentGold : DG_THEME.bgSlot,
        fillAlpha: pill.spent ? 0.6 : 1,
        stroke: ink.ring,
        strokeWidth: pill.current ? 2 : 1,
        radius: SEG_DOT / 2,
      });
      seg.label.setColor(ink.caption);
    }
    for (const tab of this.tabCells) {
      const on = tab.id === this.tab;
      tab.label.setText(tab.id.toUpperCase());
      tab.box.paint({
        fill: on ? DG_THEME.bgRaised : DG_THEME.bgSlot,
        stroke: on ? DG_THEME.accentGoldBright : DG_THEME.borderIron,
        strokeWidth: 1,
        radius: 9,
      });
      tab.label.setColor(
        on ? DG_THEME.accentGoldBright : DG_THEME.textSecondary,
      );
    }
    const waiting = v.activeRunId !== null;
    this.bannerBox.g.setVisible(waiting);
    this.bannerLabel.setVisible(waiting);
  }

  private paintCards(v: DayPlannerView): void {
    const cards: CellCard[] = this.tab === "activities" ? v.cards : v.quests;
    const pages = Math.max(1, Math.ceil(cards.length / MAX_CARDS));
    if (this.page >= pages) this.page = pages - 1;
    const paged = cards.length > MAX_CARDS;
    const shown = cards.slice(
      this.page * MAX_CARDS,
      (this.page + 1) * MAX_CARDS,
    );
    this.emptyLabel.setText(paged ? "" : v.emptyText);
    this.pageLabel.setText(paged ? `${this.page + 1} / ${pages}` : "");
    this.prevButton.set({ visible: paged, enabled: this.page > 0 });
    this.nextButton.set({
      visible: paged,
      enabled: this.page < pages - 1,
    });
    this.cells.forEach((cell, i) => {
      this.paintCell(cell, i, shown[i] ?? null, v.activeRunId);
    });
  }

  private paintCell(
    cell: CardCell,
    index: number,
    card: CellCard | null,
    activeRunId: string | null,
  ): void {
    const resume =
      card !== null &&
      !isQuestCard(card) &&
      this.onResume !== undefined &&
      card.id === activeRunId;
    cell.id = card?.id ?? "";
    cell.quest = card !== null && isQuestCard(card);
    cell.questAction = null;
    this.visibleCards[index] = card;
    this.visibleActiveResume[index] = resume;
    const on = card !== null;
    cell.box.g.setVisible(on);
    cell.title.setVisible(on);
    cell.meta.setVisible(on);
    cell.chips.setVisible(on);
    cell.detail.setVisible(on);
    if (!card) {
      cell.button.set({ visible: false, enabled: false, label: "Commit" });
      return;
    }
    cell.title.setText(card.label);
    cell.meta.setText(card.meta);
    if (isQuestCard(card)) {
      // Accept is local; do not show a turn-in button until a handler is wired.
      const canTurnIn =
        card.canTurnIn && this.options.onQuestTurnIn !== undefined;
      const action = card.canAccept ? "accept" : canTurnIn ? "turnIn" : null;
      cell.questAction = action;
      cell.chips.setText(card.objective);
      cell.detail.setText(card.detail);
      cell.button.set({
        visible: action !== null,
        label: action === "accept" ? "Accept" : "Turn in",
        style: "equip",
        icon: null,
        enabled: action !== null,
      });
      return;
    }
    cell.chips.setText(card.chips);
    cell.detail.setText(
      resume ? "On the outing." : card.detail || card.preview,
    );
    cell.button.set({
      visible: true,
      label: resume ? "Resume" : "Commit",
      style: "equip",
      icon: null,
      enabled: resume || card.ready,
    });
  }

  /** Show active contracts and highlight the line when one is on its last night. */
  private paintContracts(v: DayPlannerView): void {
    this.contractsText.setText(v.contracts.line);
    this.contractsText.setColor(
      v.contracts.hasExpiring
        ? DG_THEME.accentGoldBright
        : DG_THEME.textSecondary,
    );
  }

  private paintFooter(): void {
    const confirming = this.confirming;
    this.stayButton.set({ visible: confirming });
    this.startButton.set({
      x: confirming ? ROW_X + STAY_W + 12 : ROW_X,
      w: confirming ? ROW_W - STAY_W - 12 : ROW_W,
      label: confirming ? "Start night anyway" : "Start night",
    });
    this.note.setText(this.noteText ?? this.intelText);
  }

  destroy(silent = false): void {
    if (this.tornDown) return;
    this.tornDown = true;
    if (!silent) playUiSfx(this.kit.scene, "panelClose");
    stopMusic(this.kit.scene);
    this.lease.release();
    if (this.root.active) this.root.destroy();
    this.onDismiss?.();
  }

  e2eTapTargets(): E2eTapTargets {
    const out: E2eTapTargets = { "day-planner-overlay": { x: 270, y: 60 } };
    addTapTarget(out, "day-planner-close", this.closeTap);
    for (const seg of this.segmentCells) {
      addTapTarget(out, `day-segment-${seg.id}`, seg.tap);
    }
    for (const tab of this.tabCells) {
      addTapTarget(out, `day-tab-${tab.id}`, tab.tap);
    }
    this.cells.forEach((cell, i) => {
      const card = this.visibleCards[i] ?? null;
      if (!card) return;
      if (isQuestCard(card)) {
        out[`day-quest-${card.id}`] = cell.marker;
        if (cell.questAction === "accept") {
          addTapTarget(out, `day-quest-accept-${card.id}`, cell.button.tap);
        } else if (cell.button.enabled) {
          addTapTarget(out, "evening-board-turn-in", cell.button.tap);
        }
        return;
      }
      out[`day-activity-${card.id}`] = cell.marker;
      if (cell.button.enabled) {
        addTapTarget(out, `day-activity-commit-${card.id}`, cell.button.tap);
        if (this.visibleActiveResume[i]) {
          out[`day-activity-resume-${card.id}`] = cell.marker;
        }
      }
    });
    if (this.prevButton.visible && this.prevButton.enabled) {
      addTapTarget(out, "day-pager-prev", this.prevButton.tap);
    }
    if (this.nextButton.visible && this.nextButton.enabled) {
      addTapTarget(out, "day-pager-next", this.nextButton.tap);
    }
    if (this.stayButton.visible) {
      addTapTarget(out, "day-start-night-stay", this.stayButton.tap);
    }
    addTapTarget(out, "day-start-night", this.startButton.tap);
    return out;
  }
}
