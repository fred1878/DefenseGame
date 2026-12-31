import type Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
import { GAME } from "../../config";
import { DgKit, type Tap } from "../../ui/gearPanel/dgPanelKit";
import { DG_THEME, hexToInt } from "../../ui/theme/dgTheme";

export type RenamePanelHandlers = {
  /** Save pressed with the typed text (trimmed by the caller's rules). */
  onSubmit(name: string): void;
  onCancel(): void;
};

const DEPTH = 450;
const PAD = 16;
/** Key rows of the on-screen keyboard. */
const ROWS = ["1234567890", "qwertyuiop", "asdfghjkl", "zxcvbnm"] as const;
const KEY_H = 52;
const KEY_GAP = 6;
const FIELD_Y = 330;
const KEYS_TOP = FIELD_Y + 96;
const BUTTONS_Y = KEYS_TOP + 5 * (KEY_H + KEY_GAP) + 18;

/**
 * In-game text entry for a layout name: an on-screen keyboard drawn with the
 * DG kit (works on touch and under test) plus hardware keys on desktop. There
 * is no DOM input, so the field is part of the canvas like the rest of the UI.
 */
export class FortifyRenamePanel {
  private readonly root: Phaser.GameObjects.Container;
  private readonly kit: DgKit;
  private readonly field: Phaser.GameObjects.Text;
  private readonly keyLayer: Phaser.GameObjects.Container;
  private keyKit: DgKit;
  private readonly keyTaps: Array<{ id: string; tap: Tap }> = [];
  private readonly extraTaps: Array<{ id: string; tap: Tap }> = [];
  private text: string;
  private upper = true;
  private caretOn = true;
  private readonly caretTimer: Phaser.Time.TimerEvent;
  private readonly onKey = (e: KeyboardEvent): void => this.handleKey(e);

  constructor(
    private readonly scene: Phaser.Scene,
    initial: string,
    private readonly maxLen: number,
    private readonly handlers: RenamePanelHandlers,
    registerUi: (go: Phaser.GameObjects.GameObject) => void,
  ) {
    const { width, height } = GAME;
    this.text = initial.slice(0, maxLen);
    this.root = scene.add.container(0, 0).setDepth(DEPTH).setScrollFactor(0);
    registerUi(this.root);
    const block = scene.add
      .rectangle(width / 2, height / 2, width, height, 0x0c0a09, 1)
      .setInteractive();
    this.root.add(block);
    this.kit = new DgKit(scene, this.root);
    const kit = this.kit;
    const head = kit.header("Rename", () => handlers.onCancel(), {
      pill: false,
    });
    head.subtitle.setText("Name this layout");

    kit.box(PAD, FIELD_Y, width - 2 * PAD, 72, {
      fill: DG_THEME.bgSlot,
      stroke: DG_THEME.accentGold,
      strokeWidth: 1.5,
      radius: 12,
      frame: "dark",
    });
    // Canvas: a free-text field (a hardware keyboard can type any character,
    // and the atlas only carries the panel's own glyph set).
    this.field = kit.text(PAD + 22, FIELD_Y + 36, "", {
      size: 24,
      title: true,
      color: DG_THEME.textPrimary,
      originY: 0.5,
    });
    kit.label(width - PAD - 20, FIELD_Y + 62, `${maxLen} max`, {
      size: 11,
      color: DG_THEME.textMuted,
      originX: 1,
      originY: 1,
    });

    this.keyLayer = scene.add.container(0, 0);
    this.root.add(this.keyLayer);
    this.keyKit = new DgKit(scene, this.keyLayer);

    const gap = 8;
    const w3 = (width - 2 * PAD - 2 * gap) / 3;
    const act = (
      id: string,
      label: string,
      slot: number,
      style: "equip" | "neutral" | "sell",
      onTap: () => void,
    ): void => {
      const b = kit.button(
        PAD + slot * (w3 + gap),
        BUTTONS_Y,
        w3,
        46,
        label,
        style,
        null,
        onTap,
        { size: 16 },
      );
      this.extraTaps.push({ id, tap: b.tap });
    };
    act("rename:cancel", "Cancel", 0, "neutral", () => handlers.onCancel());
    act("rename:clear", "Clear", 1, "sell", () => {
      playUiSfx(scene, "click");
      this.text = "";
      this.upper = true;
      this.paint();
    });
    act("rename:ok", "Save", 2, "equip", () => this.submit());
    this.paint();
    this.caretTimer = scene.time.addEvent({
      delay: 450,
      loop: true,
      callback: () => {
        this.caretOn = !this.caretOn;
        this.paintField();
      },
    });
    scene.input.keyboard?.on("keydown", this.onKey);
  }

  /** Current text (for tests and tap targets). */
  value(): string {
    return this.text;
  }

  private submit(): void {
    this.handlers.onSubmit(this.text);
  }

  private handleKey(e: KeyboardEvent): void {
    if (e.key === "Enter") this.submit();
    else if (e.key === "Escape") this.handlers.onCancel();
    else if (e.key === "Backspace") this.backspace();
    else if (e.key.length === 1) this.type(e.key);
  }

  private type(ch: string): void {
    if (this.text.length >= this.maxLen) return;
    this.text += ch;
    this.paint();
  }

  private backspace(): void {
    this.text = this.text.slice(0, -1);
    this.paint();
  }

  private paintField(): void {
    this.field.setText(`${this.text}${this.caretOn ? "|" : " "}`);
  }

  private paint(): void {
    this.caretOn = true;
    this.paintField();
    this.drawKeys();
  }

  private drawKeys(): void {
    this.keyLayer.removeAll(true);
    this.keyTaps.length = 0;
    const kit = this.keyKit;
    const { width } = GAME;
    const top = KEYS_TOP;
    ROWS.forEach((letters, r) => {
      const keys = [...letters];
      const rowKeys = r === ROWS.length - 1 ? keys.length + 2 : keys.length;
      const kw = Math.min(
        (width - 2 * PAD - KEY_GAP * (10 - 1)) / 10,
        (width - 2 * PAD - KEY_GAP * (rowKeys - 1)) / rowKeys,
      );
      const total = kw * rowKeys + KEY_GAP * (rowKeys - 1);
      let x = (width - total) / 2;
      const y = top + r * (KEY_H + KEY_GAP);
      const key = (
        id: string,
        label: string,
        onTap: () => void,
        w = kw,
      ): void => {
        const tapKey = (): void => {
          playUiSfx(this.scene, "click");
          onTap();
        };
        kit.box(x, y, w, KEY_H, {
          fill: DG_THEME.buttonNeutral,
          stroke: DG_THEME.borderSteel,
          strokeWidth: 1,
          radius: 8,
          frame: "btn",
        });
        kit.label(x + w / 2, y + KEY_H / 2, label, {
          size: 20,
          title: true,
          originX: 0.5,
          originY: 0.5,
        });
        const tap = kit.tap(x, y, w, KEY_H, tapKey);
        this.keyTaps.push({ id, tap });
        x += w + KEY_GAP;
      };
      if (r === ROWS.length - 1) {
        key("rename:shift", this.upper ? "Aa" : "aA", () => {
          this.upper = !this.upper;
          this.drawKeys();
        });
      }
      for (const ch of keys) {
        const shown = this.upper ? ch.toUpperCase() : ch;
        key(`rename:key:${ch}`, shown, () => {
          // One-shot shift, like a phone keyboard.
          this.upper = false;
          this.type(shown);
        });
      }
      if (r === ROWS.length - 1)
        key("rename:back", "<", () => this.backspace());
    });
    const spaceY = top + ROWS.length * (KEY_H + KEY_GAP);
    const sw = width - 2 * PAD;
    kit.box(PAD, spaceY, sw, KEY_H, {
      fill: DG_THEME.buttonNeutral,
      stroke: DG_THEME.borderSteel,
      strokeWidth: 1,
      radius: 8,
      frame: "btn",
    });
    const line = this.scene.add.graphics();
    line.lineStyle(2, hexToInt(DG_THEME.textSecondary), 1);
    line.lineBetween(
      width / 2 - 60,
      spaceY + KEY_H / 2 + 6,
      width / 2 + 60,
      spaceY + KEY_H / 2 + 6,
    );
    this.keyLayer.add(line);
    this.keyTaps.push({
      id: "rename:space",
      tap: kit.tap(PAD, spaceY, sw, KEY_H, () => {
        playUiSfx(this.scene, "click");
        this.type(" ");
      }),
    });
  }

  tapTargets(): Record<string, { x: number; y: number }> {
    const out: Record<string, { x: number; y: number }> = {};
    for (const t of [...this.keyTaps, ...this.extraTaps]) {
      out[t.id] = t.tap.center();
    }
    return out;
  }

  destroy(): void {
    this.caretTimer.remove(false);
    this.scene.input.keyboard?.off("keydown", this.onKey);
    this.root.destroy();
  }
}
