import type Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
import {
  MUSIC_VOLUME_STEPS,
  getMusicVolumePercent,
  setMusicVolumePercent,
} from "../../audio/musicVolume";
import { refreshMusicVolume } from "../../audio/music";
import {
  SFX_VOLUME_STEPS,
  getSfxVolumePercent,
  setSfxVolumePercent,
} from "../../audio/sfxVolume";
import {
  isHitFeelOptionEnabled,
  setHitFeelOption,
  type HitFeelOption,
} from "../../core/render/hitFeelSettings";
import type { Button, Tap } from "../gearPanel/dgPanelKit";
import { createOverlayRoot } from "../gearPanel/gearPanelChrome";
import { playPanelSfx } from "../gearPanel/panelSfx";
import { DG_THEME } from "../theme/dgTheme";
import { addTapTarget, type E2eTapTargets } from "./panelE2E";

const ROW_X = 16;
const ROW_W = 508;
const ROW_H = 176;
const ROW_TOP = 176;
const ROW_GAP = 24;
const STEP_BTN_W = 80;
const STEP_BTN_H = 46;
const STEP_BTN_GAP = 12;
const STEP_BTN_X = ROW_X + 38;
const CLOSE_Y = 1042;
const CLOSE_H = 56;
const COMBAT_Y = ROW_TOP + 2 * (ROW_H + ROW_GAP) + 12;
const COMBAT_OPTIONS: readonly {
  option: HitFeelOption;
  title: string;
  detail: string;
}[] = [
  {
    option: "screenShake",
    title: "Screen shake",
    detail: "A light shake on critical hits.",
  },
  {
    option: "hitStop",
    title: "Hit-stop",
    detail: "A very brief visual pause on big hits and crits.",
  },
];
const SETTINGS_MODAL = { id: "town:settings", layer: "modal" as const };

type VolumeRow = {
  value: Phaser.GameObjects.Text;
  buttons: Button[];
  steps: readonly number[];
};

/**
 * Player-facing Settings overlay (Town header): separate SFX and music volume
 * buttons, applied at once. Music volume is saved on the device.
 */
export class SettingsOverlay {
  private readonly root: Phaser.GameObjects.Container;
  private readonly lease: ReturnType<typeof createOverlayRoot>["lease"];
  private readonly closeTap: Tap;
  private readonly closeButton: Button;
  private readonly sfxRow: VolumeRow;
  private readonly musicRow: VolumeRow;
  private readonly combatButtons: {
    option: HitFeelOption;
    on: Button;
    off: Button;
  }[] = [];
  private tornDown = false;

  constructor(
    scene: Phaser.Scene,
    private readonly onDismiss?: (() => void) | undefined,
  ) {
    const o = createOverlayRoot(scene, SETTINGS_MODAL);
    playUiSfx(scene, "panelOpen");
    this.root = o.root;
    this.lease = o.lease;
    const kit = o.kit;
    const head = kit.header("Settings", () => this.destroy(), {
      pill: false,
    });
    this.closeTap = head.close;
    kit.label(ROW_X, 140, "Sound", {
      size: 11,
      color: DG_THEME.textSecondary,
      originY: 0.5,
    });
    this.sfxRow = this.buildRow(
      kit,
      0,
      "Sound effects",
      "Melee, spells and UI sounds.",
      SFX_VOLUME_STEPS,
      "settings-sfx",
      (step) => this.setVolume(true, step),
    );
    this.musicRow = this.buildRow(
      kit,
      1,
      "Music",
      "Loops for Town, Defense and adventures.",
      MUSIC_VOLUME_STEPS,
      "settings-music",
      (step) => this.setVolume(false, step),
    );
    this.buildCombatSettings(scene, kit);
    kit.text(
      270,
      930,
      "Changes apply at once. Music volume and combat effects are saved on this device.",
      {
        size: 12,
        color: DG_THEME.textSecondary,
        originX: 0.5,
        originY: 0.5,
        wrap: 480,
      },
    );
    this.closeButton = kit.button(
      ROW_X,
      CLOSE_Y,
      ROW_W,
      CLOSE_H,
      "Close",
      "neutral",
      null,
      () => this.destroy(),
      { size: 16 },
    );
    this.closeButton.tap.zone.setData("testid", "settings-close-button");
    this.refresh();
  }

  private buildRow(
    kit: ReturnType<typeof createOverlayRoot>["kit"],
    index: number,
    title: string,
    detail: string,
    steps: readonly number[],
    prefix: string,
    onPick: (step: number) => void,
  ): VolumeRow {
    const y = ROW_TOP + index * (ROW_H + ROW_GAP);
    kit.box(ROW_X, y, ROW_W, ROW_H, {
      fill: DG_THEME.bgRaised,
      stroke: DG_THEME.borderIron,
      strokeWidth: 1,
      radius: 12,
    });
    kit.label(ROW_X + 22, y + 30, title, { size: 16, bold: true });
    const value = kit.text(ROW_X + ROW_W - 22, y + 30, "", {
      size: 16,
      color: DG_THEME.accentGoldBright,
      originX: 1,
      originY: 0.5,
    });
    kit.text(ROW_X + 22, y + 58, detail, {
      size: 11,
      color: DG_THEME.textSecondary,
      originY: 0.5,
      wrap: ROW_W - 44,
    });
    const buttons = steps.map((step, i) => {
      const button = kit.button(
        STEP_BTN_X + i * (STEP_BTN_W + STEP_BTN_GAP),
        y + 102,
        STEP_BTN_W,
        STEP_BTN_H,
        String(step),
        "neutral",
        null,
        () => onPick(step),
        { size: 13 },
      );
      button.tap.zone.setData("testid", `${prefix}-${step}`);
      return button;
    });
    return { value, buttons, steps };
  }

  private buildCombatSettings(
    scene: Phaser.Scene,
    kit: ReturnType<typeof createOverlayRoot>["kit"],
  ): void {
    kit.label(ROW_X, COMBAT_Y - 12, "Combat", {
      size: 11,
      color: DG_THEME.textSecondary,
      originY: 0.5,
    });
    kit.box(ROW_X, COMBAT_Y + 4, ROW_W, 216, {
      fill: DG_THEME.bgRaised,
      stroke: DG_THEME.borderIron,
      strokeWidth: 1,
      radius: 12,
    });
    COMBAT_OPTIONS.forEach(({ option, title, detail }, i) => {
      const y = COMBAT_Y + 4 + i * 92;
      kit.label(ROW_X + 22, y + 30, title, { size: 16, bold: true });
      kit.text(ROW_X + 22, y + 56, detail, {
        size: 11,
        color: DG_THEME.textSecondary,
        originY: 0.5,
        wrap: 290,
      });
      const make = (enabled: boolean): Button => {
        const button = kit.button(
          ROW_X + 326 + (enabled ? 0 : 80),
          y + 20,
          70,
          STEP_BTN_H,
          enabled ? "On" : "Off",
          "neutral",
          null,
          () => {
            setHitFeelOption(scene, option, enabled);
            playPanelSfx(this.root.scene, "click");
            this.refresh();
          },
          { size: 13 },
        );
        button.tap.zone.setData(
          "testid",
          `settings-${option}-${enabled ? "on" : "off"}`,
        );
        return button;
      };
      this.combatButtons.push({ option, on: make(true), off: make(false) });
    });
    kit.text(
      ROW_X + 22,
      COMBAT_Y + 196,
      "Both are off automatically when your device prefers reduced motion.",
      {
        size: 11,
        color: DG_THEME.textSecondary,
        originY: 0.5,
        wrap: ROW_W - 44,
      },
    );
  }

  private setVolume(sfx: boolean, step: number): void {
    if (sfx) setSfxVolumePercent(step);
    else setMusicVolumePercent(step);
    refreshMusicVolume();
    playPanelSfx(this.root.scene, "click");
    this.refresh();
  }

  private refresh(): void {
    const sfx = getSfxVolumePercent();
    const music = getMusicVolumePercent();
    this.sfxRow.value.setText(`${sfx}%`);
    this.musicRow.value.setText(`${music}%`);
    this.paintRow(this.sfxRow, sfx);
    this.paintRow(this.musicRow, music);
    for (const row of this.combatButtons) {
      const on = isHitFeelOptionEnabled(this.root.scene, row.option);
      row.on.set({ style: on ? "equip" : "neutral" });
      row.off.set({ style: on ? "neutral" : "equip" });
    }
  }

  private paintRow(row: VolumeRow, percent: number): void {
    row.buttons.forEach((button, i) => {
      button.set({ style: row.steps[i] === percent ? "equip" : "neutral" });
    });
  }

  destroy(): void {
    if (this.tornDown) return;
    this.tornDown = true;
    playUiSfx(this.root.scene, "panelClose");
    this.lease.release();
    if (this.root.active) this.root.destroy();
    this.onDismiss?.();
  }

  e2eTapTargets(): E2eTapTargets {
    const out: E2eTapTargets = { "settings-panel": { x: 270, y: 60 } };
    addTapTarget(out, "settings-close", this.closeTap);
    addTapTarget(out, "settings-close-button", this.closeButton.tap);
    const addRow = (prefix: string, row: VolumeRow): void => {
      row.buttons.forEach((button, i) => {
        addTapTarget(out, `${prefix}-${row.steps[i]}`, button.tap);
      });
    };
    addRow("settings-sfx", this.sfxRow);
    addRow("settings-music", this.musicRow);
    for (const row of this.combatButtons) {
      addTapTarget(out, `settings-${row.option}-on`, row.on.tap);
      addTapTarget(out, `settings-${row.option}-off`, row.off.tap);
    }
    return out;
  }
}
