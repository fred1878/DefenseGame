import type Phaser from "phaser";
import { GAME } from "../../config";
import { playUiSfx } from "../../audio/uiSfx";
import { DG_THEME } from "../theme/dgTheme";
import type { Button, Tap } from "../gearPanel/dgPanelKit";
import { createOverlayRoot } from "../gearPanel/gearPanelChrome";
import { playPanelSfx } from "../gearPanel/panelSfx";
import { addTapTarget, type E2eTapTargets } from "./panelE2E";

const ROW_X = 16;
const ROW_W = 508;
const BTN_H = 56;
const RESUME_Y = 700;
const SETTINGS_Y = 772;
const ABANDON_Y = 844;
const NOTE_Y = 934;
const HALF_W = 246;

const PAUSE_MODAL = { id: "adventure:pause", layer: "modal" as const };

export type AdventurePauseOverlayOptions = {
  /** Place name shown under the title. */
  locationLabel?: string;
  onResume: () => void;
  onAbandon: () => void;
  onSettings: () => void;
};

/**
 * In-run pause menu for an adventure. It pauses the fight behind a full-screen
 * blocker and offers Resume, Settings, and a two-step "Abandon outing" that
 * restores the pre-commit day through `dayRules.abandonRun`.
 */
export class AdventurePauseOverlay {
  private readonly root: Phaser.GameObjects.Container;
  private readonly lease: ReturnType<typeof createOverlayRoot>["lease"];
  private readonly closeTap: Tap;
  private readonly resumeButton: Button;
  private readonly settingsButton: Button;
  private readonly abandonButton: Button;
  private readonly stayButton: Button;
  private readonly confirmButton: Button;
  private readonly note: Phaser.GameObjects.Text;
  private confirming = false;
  private covered = false;
  private tornDown = false;

  constructor(
    scene: Phaser.Scene,
    private readonly options: AdventurePauseOverlayOptions,
  ) {
    const o = createOverlayRoot(scene, PAUSE_MODAL);
    playUiSfx(scene, "panelOpen");
    this.root = o.root;
    this.lease = o.lease;
    const kit = o.kit;
    const blocker = scene.add
      .rectangle(
        GAME.width / 2,
        GAME.height / 2,
        GAME.width,
        GAME.height,
        0,
        0.001,
      )
      .setInteractive();
    this.root.add(blocker);
    const head = kit.header("Paused", () => this.resume(), "sparkles", {
      pill: false,
    });
    this.closeTap = head.close;
    head.subtitle.shrink(options.locationLabel ?? "", 200);
    kit.box(ROW_X, 360, ROW_W, 220, {
      fill: DG_THEME.bgRaised,
      stroke: DG_THEME.borderIron,
      strokeWidth: 1,
      radius: 12,
    });
    kit.text(270, 440, "The fight waits.", {
      size: 16,
      bold: true,
      originX: 0.5,
      originY: 0.5,
    });
    kit.text(
      270,
      500,
      "Resume the outing, or abandon it to get the day back.",
      {
        size: 12,
        color: DG_THEME.textSecondary,
        originX: 0.5,
        originY: 0.5,
        wrap: 440,
      },
    );
    this.note = kit.text(270, NOTE_Y, "", {
      size: 12,
      color: DG_THEME.accentGoldBright,
      originX: 0.5,
      originY: 0.5,
      wrap: 480,
    });

    this.resumeButton = kit.button(
      ROW_X,
      RESUME_Y,
      ROW_W,
      BTN_H,
      "Resume",
      "equip",
      "sword",
      () => this.resume(),
      { size: 16 },
    );
    this.settingsButton = kit.button(
      ROW_X,
      SETTINGS_Y,
      ROW_W,
      BTN_H,
      "Settings",
      "neutral",
      null,
      () => this.openSettings(),
      { size: 16 },
    );
    this.abandonButton = kit.button(
      ROW_X,
      ABANDON_Y,
      ROW_W,
      BTN_H,
      "Abandon outing",
      "sell",
      null,
      () => this.askAbandon(),
      { size: 16 },
    );
    this.stayButton = kit.button(
      ROW_X,
      ABANDON_Y,
      HALF_W,
      BTN_H,
      "Stay",
      "neutral",
      null,
      () => this.cancelAbandon(),
      { size: 16 },
    );
    this.confirmButton = kit.button(
      ROW_X + HALF_W + 16,
      ABANDON_Y,
      HALF_W,
      BTN_H,
      "Abandon anyway",
      "sell",
      null,
      () => this.abandon(),
      { size: 14 },
    );
    this.resumeButton.tap.zone.setData("testid", "adventure-resume");
    this.settingsButton.tap.zone.setData("testid", "adventure-settings");
    this.abandonButton.tap.zone.setData("testid", "adventure-abandon");
    this.stayButton.tap.zone.setData("testid", "adventure-abandon-stay");
    this.confirmButton.tap.zone.setData("testid", "adventure-abandon-confirm");
    this.refresh();
  }

  private askAbandon(): void {
    playPanelSfx(this.root.scene, "click");
    this.confirming = true;
    this.note.setText("Abandon this outing? No time will be spent.");
    this.refresh();
  }

  private cancelAbandon(): void {
    playPanelSfx(this.root.scene, "click");
    this.confirming = false;
    this.note.setText("");
    this.refresh();
  }

  private openSettings(): void {
    playPanelSfx(this.root.scene, "click");
    this.options.onSettings();
  }

  private refresh(): void {
    const normal = !this.covered && !this.confirming;
    const confirm = !this.covered && this.confirming;
    this.resumeButton.set({ visible: normal, enabled: normal });
    this.settingsButton.set({ visible: normal, enabled: normal });
    this.abandonButton.set({ visible: normal, enabled: normal });
    this.stayButton.set({ visible: confirm, enabled: confirm });
    this.confirmButton.set({ visible: confirm, enabled: confirm });
    if (this.covered) this.closeTap.setEnabled(false);
    else this.closeTap.setEnabled(true);
  }

  /** Hide the menu while the Settings sheet sits on top; restore it after. */
  setCovered(covered: boolean): void {
    this.covered = covered;
    this.root.setVisible(!covered);
    this.refresh();
  }

  /** Close from the header or Resume: clear the menu and unfreeze the run. */
  resume(): void {
    if (this.tornDown) return;
    playUiSfx(this.root.scene, "panelClose");
    this.close();
    this.options.onResume();
  }

  /** Confirm Abandon: close the menu and let the host roll the day back. */
  abandon(): void {
    if (this.tornDown) return;
    playUiSfx(this.root.scene, "panelClose");
    this.close();
    this.options.onAbandon();
  }

  private close(): void {
    this.tornDown = true;
    this.lease.release();
    this.root.destroy();
  }

  /** Tear the overlay down without calling a host callback (scene shutdown). */
  destroy(): void {
    if (this.tornDown) return;
    this.close();
  }

  e2eTapTargets(): E2eTapTargets {
    const out: E2eTapTargets = {};
    if (this.tornDown || this.covered) return out;
    out["adventure-pause-overlay"] = { x: 270, y: 60 };
    addTapTarget(out, "adventure-pause-close", this.closeTap);
    if (this.confirming) {
      addTapTarget(out, "adventure-abandon-stay", this.stayButton.tap);
      addTapTarget(out, "adventure-abandon-confirm", this.confirmButton.tap);
    } else {
      addTapTarget(out, "adventure-resume", this.resumeButton.tap);
      addTapTarget(out, "adventure-settings", this.settingsButton.tap);
      addTapTarget(out, "adventure-abandon", this.abandonButton.tap);
    }
    return out;
  }
}
