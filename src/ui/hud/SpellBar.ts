import Phaser from "phaser";
import { PALETTE } from "../theme/uiPalette";
import { DEFENSE_SPELL_BAR, defenseSpellBarIconDisplayPx } from "../../config";
import { autoCastFlagsForSlots } from "../../content/spellBarAutoCast";
import { spellById, type SpellId } from "../../content/spells";
import { spellUsesManualGroundAim } from "../../content/spellTargeting";
import { spellIconTextureKey } from "../../content/assets";
import { scaleUiY } from "../../config/uiScale";
import type { SpellCastController } from "../../combat/rules/SpellCastController";
import {
  bindTapOrLongPress,
  createTouchButton,
  interactiveObjectScreenRect,
} from "../touch/touchButton";
import { buttonTapPoint } from "../panels/panelE2E";
import { readSafeInsets, spellBarSlotCenter } from "../layout/screenLayout";
import { frameTouchButton } from "../layout/uiFrame";
import { uiTextStyle } from "../layout/uiTextStyle";

const SLOT_FILL = 0x1a1512;
const SLOT_FILL_PRESSED = 0x0d0a09;

export type SpellBarCallbacks = {
  onCastRequest: (spellId: SpellId, slotIndex: number) => void;
  onAutoCastToggle: (slotIndex: number) => void;
  onGroundCastArm: (spellId: SpellId, pointer: Phaser.Input.Pointer) => void;
  onGroundCastCancel: () => void;
};

type CooldownVisual = {
  overlay: Phaser.GameObjects.Rectangle;
  /** Seconds left, Departure Mono digits with an outline. */
  label: Phaser.GameObjects.Text;
  /** Last rendered cooldown state; an unchanged frame writes nothing. */
  lastOnCd: boolean | null;
  lastLabel: string;
  lastCoverH: number;
};

type SlotChrome = {
  /** Gold frame + glow while this slot's ground spell is being aimed. */
  aimFrame: Phaser.GameObjects.GameObject[];
  autoBorder: Phaser.GameObjects.Rectangle;
  autoTag: Phaser.GameObjects.Text;
  button: ReturnType<typeof createTouchButton>;
};

/**
 * Ground-aimed spells: a short slot tap auto-aims at the nearest enemy and
 * casts. Press-and-drag arms the reticle without casting and places the spell
 * where the pointer is released, including on empty ground. Releasing back on
 * the bar, or a long-press, cancels the arm.
 */
export class SpellBar {
  private readonly caster: SpellCastController;
  private readonly slots: SpellId[];
  private readonly slotChrome: SlotChrome[] = [];
  private readonly cooldownVisuals: CooldownVisual[] = [];
  private readonly onCastRequest: (spellId: SpellId, slotIndex: number) => void;
  private readonly onAutoCastToggle: (slotIndex: number) => void;
  private readonly onGroundCastArm: (
    spellId: SpellId,
    pointer: Phaser.Input.Pointer,
  ) => void;
  private readonly onGroundCastCancel: () => void;
  private aimedSlot = -1;

  constructor(
    scene: Phaser.Scene,
    slotIds: SpellId[],
    autoCastSpellIds: SpellId[],
    caster: SpellCastController,
    callbacks: SpellBarCallbacks,
    depth = 200,
  ) {
    this.caster = caster;
    this.slots = slotIds.slice(0, DEFENSE_SPELL_BAR.slotCount);
    while (this.slots.length < DEFENSE_SPELL_BAR.slotCount) this.slots.push("");
    const autoFlags = autoCastFlagsForSlots(this.slots, autoCastSpellIds);
    this.onCastRequest = callbacks.onCastRequest;
    this.onAutoCastToggle = callbacks.onAutoCastToggle;
    this.onGroundCastArm = callbacks.onGroundCastArm;
    this.onGroundCastCancel = callbacks.onGroundCastCancel;

    const safe = readSafeInsets();

    for (let i = 0; i < DEFENSE_SPELL_BAR.slotCount; i++) {
      // `slots` is padded to `slotCount` in the constructor.
      const spellId = this.slots[i]!;
      const iconKey = spellId ? spellIconTextureKey(spellId) : "";
      const hasIcon = Boolean(iconKey && scene.textures.exists(iconKey));
      const label = spellId && !hasIcon ? "" : spellId ? "" : "—";
      const { x, y } = spellBarSlotCenter(
        scene,
        safe,
        i,
        DEFENSE_SPELL_BAR.slotSizePx,
        DEFENSE_SPELL_BAR.slotGapPx,
        DEFENSE_SPELL_BAR.rowGapPx,
      );

      const btn = createTouchButton(
        scene,
        x,
        y,
        label,
        this.onGroundCastCancel,
        {
          width: DEFENSE_SPELL_BAR.slotSizePx,
          height: DEFENSE_SPELL_BAR.slotSizePx,
          depth,
          fontSize: DEFENSE_SPELL_BAR.fontSize,
          fillColor: SLOT_FILL,
          strokeColor: 0x3a2f24,
          tapPadding: DEFENSE_SPELL_BAR.tapPaddingPx,
          skipPressBinding: true,
        },
      );
      const slotPx = DEFENSE_SPELL_BAR.slotSizePx;
      frameTouchButton(scene, btn.container, "slot", slotPx + 6, slotPx + 6);
      if (hasIcon) {
        const iconSize = defenseSpellBarIconDisplayPx();
        const icon = scene.add
          .image(0, 0, iconKey!)
          .setDisplaySize(iconSize, iconSize);
        btn.container.add(icon);
        btn.container.bringToTop(icon);
        scene.textures
          .get(iconKey!)
          .setFilter(Phaser.Textures.FilterMode.NEAREST);
        const textObj = btn.container.list.find(
          (o) => o instanceof Phaser.GameObjects.Text,
        ) as Phaser.GameObjects.Text | undefined;
        textObj?.setVisible(false);
      }

      const slotIndex = i;
      bindTapOrLongPress(
        scene,
        btn.container,
        {
          onTap: () => {
            const id = this.slots[slotIndex] ?? "";
            if (!id) return;
            const def = spellById(id);
            if (def && spellUsesManualGroundAim(def)) {
              this.onGroundCastCancel();
            }
            this.onCastRequest(id, slotIndex);
          },
          onLongPress: () => {
            this.onGroundCastCancel();
            this.onAutoCastToggle(slotIndex);
          },
          onPressStart: (pointer) => {
            const id = this.slots[slotIndex] ?? "";
            if (!id) return;
            const def = spellById(id);
            if (!def || !spellUsesManualGroundAim(def)) return;
            this.onGroundCastArm(id, pointer);
          },
          longPressMs: DEFENSE_SPELL_BAR.longPressMs,
        },
        {
          bg: btn.container.list[0] as Phaser.GameObjects.GameObject &
            Phaser.GameObjects.Rectangle,
          colors: { rest: SLOT_FILL, pressed: SLOT_FILL_PRESSED },
          pressScale: 0.88,
        },
      );

      const autoBorder = scene.add
        .rectangle(
          x,
          y,
          DEFENSE_SPELL_BAR.slotSizePx,
          DEFENSE_SPELL_BAR.slotSizePx,
        )
        .setStrokeStyle(
          DEFENSE_SPELL_BAR.autoCastBorderWidthPx,
          DEFENSE_SPELL_BAR.autoCastBorderColor,
          1,
        )
        .setFillStyle(PALETTE.black, 0)
        .setScrollFactor(0)
        .setDepth(depth + 2)
        .setVisible(autoFlags[i]!);
      const half = DEFENSE_SPELL_BAR.slotSizePx / 2;
      const autoTag = scene.add
        .text(
          x - half + 3,
          y - half + 2,
          "AUTO",
          uiTextStyle(scene, {
            fontSize: "12px",
            color: "#f6d77a",
            stroke: "#0b0806",
            strokeThickness: 3,
          }),
        )
        .setScrollFactor(0)
        .setDepth(depth + 3)
        .setVisible(autoFlags[i]!);

      const overlay = scene.add
        .rectangle(
          x,
          y + DEFENSE_SPELL_BAR.slotSizePx / 2,
          DEFENSE_SPELL_BAR.slotSizePx,
          DEFENSE_SPELL_BAR.slotSizePx,
          0x101018,
          0.78,
        )
        .setScrollFactor(0)
        .setDepth(depth + 1)
        .setOrigin(0.5, 1)
        .setVisible(false);

      const cdLabel = scene.add
        .text(
          x,
          y,
          "",
          uiTextStyle(scene, {
            fontSize: "22px",
            color: "#fdf6e3",
            stroke: "#0b0806",
            strokeThickness: 4,
          }),
        )
        .setOrigin(0.5, 0.5)
        .setScrollFactor(0)
        .setDepth(depth + 3)
        .setVisible(false);

      const aimFrame = createAimFrame(scene, x, y, depth + 4);
      this.slotChrome.push({ aimFrame, autoBorder, autoTag, button: btn });
      this.cooldownVisuals.push({
        overlay,
        label: cdLabel,
        lastOnCd: null,
        lastLabel: "",
        lastCoverH: -1,
      });
    }
  }

  getUiContainers(): Phaser.GameObjects.Container[] {
    return this.slotChrome.map((s) => s.button.container);
  }

  /** Every top-level slot object, including cooldown and auto-cast indicators. */
  getUiObjects(): Phaser.GameObjects.GameObject[] {
    return [
      ...this.getUiContainers(),
      ...this.slotChrome.flatMap((s) => [
        s.autoBorder,
        s.autoTag,
        ...s.aimFrame,
      ]),
      ...this.cooldownVisuals.flatMap((v) => [v.overlay, v.label]),
    ];
  }

  /**
   * Place and scale the whole 4×2 grid for a viewport (Adventure HUD layout).
   * Buttons, aim frames, auto-cast marks, cooldown covers and labels move and
   * scale together so the bar stays aligned at every screen size.
   */
  applyViewportLayout(
    centers: readonly { x: number; y: number }[],
    scale: number,
  ): void {
    const half = DEFENSE_SPELL_BAR.slotSizePx / 2;
    for (let i = 0; i < this.slotChrome.length; i++) {
      const chrome = this.slotChrome[i]!;
      const visual = this.cooldownVisuals[i]!;
      const center = centers[i]!;
      placeScaled(chrome.button.container, center.x, center.y, scale);
      placeScaled(chrome.autoBorder, center.x, center.y, scale);
      placeScaled(
        chrome.autoTag,
        center.x - half * scale + 3 * scale,
        center.y - half * scale + 2 * scale,
        scale,
      );
      for (const go of chrome.aimFrame) {
        placeScaled(go, center.x, center.y, scale);
      }
      placeScaled(visual.overlay, center.x, center.y + half * scale, scale);
      placeScaled(visual.label, center.x, center.y, scale);
      visual.lastCoverH = -1;
    }
  }

  /** Aim highlight objects (draw on the UI camera only). */
  getAimHighlightObjects(): Phaser.GameObjects.GameObject[] {
    return this.slotChrome.flatMap((s) => s.aimFrame);
  }

  /**
   * Gold frame on the slot whose ground spell is being aimed (mockup
   * `.spell.armed`); `null` clears it. Only the first slot holding the spell lights.
   */
  setAimedSpell(spellId: SpellId | null): void {
    const next = spellId ? this.slots.indexOf(spellId) : -1;
    if (next === this.aimedSlot) return;
    this.aimedSlot = next;
    for (let i = 0; i < this.slotChrome.length; i++) {
      for (const go of this.slotChrome[i]!.aimFrame) {
        (go as unknown as Phaser.GameObjects.Components.Visible).setVisible(
          i === next,
        );
      }
    }
  }

  /** Slot index lit by {@link setAimedSpell}, or -1. */
  getAimedSlot(): number {
    return this.aimedSlot;
  }

  refreshAutoCastBorders(
    slots: readonly SpellId[],
    autoCastSpellIds: readonly SpellId[],
  ): void {
    const flags = autoCastFlagsForSlots(slots, autoCastSpellIds);
    for (let i = 0; i < this.slotChrome.length; i++) {
      this.slotChrome[i]!.autoBorder.setVisible(Boolean(flags[i]));
      this.slotChrome[i]!.autoTag.setVisible(Boolean(flags[i]));
    }
  }

  /** Screen rect covering the spell row for virtual-stick exclusion. */
  getScreenRect(): { x: number; y: number; width: number; height: number } {
    const pad = scaleUiY(8);
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const { button } of this.slotChrome) {
      const r = interactiveObjectScreenRect(button.container);
      if (!r) continue;
      minX = Math.min(minX, r.x);
      maxX = Math.max(maxX, r.x + r.width);
      minY = Math.min(minY, r.y);
      maxY = Math.max(maxY, r.y + r.height);
    }
    if (!Number.isFinite(minX)) {
      return { x: 0, y: 0, width: 0, height: 0 };
    }
    return {
      x: minX - pad,
      y: minY - pad,
      width: maxX - minX + pad * 2,
      height: maxY - minY + pad * 2,
    };
  }

  e2eSlotTapCenters(): { index: number; x: number; y: number }[] {
    const centers: { index: number; x: number; y: number }[] = [];
    for (let i = 0; i < this.slotChrome.length; i++) {
      const point = buttonTapPoint(this.slotChrome[i]!.button.container);
      if (!point) continue;
      centers.push({ index: i, ...point });
    }
    return centers;
  }

  e2eSlotHitRects(): Array<{
    index: number;
    x: number;
    y: number;
    width: number;
    height: number;
  }> {
    const rects: Array<{
      index: number;
      x: number;
      y: number;
      width: number;
      height: number;
    }> = [];
    for (let i = 0; i < this.slotChrome.length; i++) {
      const r = interactiveObjectScreenRect(
        this.slotChrome[i]!.button.container,
      );
      if (!r) continue;
      rects.push({ index: i, ...r });
    }
    return rects;
  }

  refreshCooldownOverlays(): void {
    const slotH = DEFENSE_SPELL_BAR.slotSizePx;
    for (let i = 0; i < this.slots.length; i++) {
      this.syncCooldownSlot(i, slotH);
    }
  }

  private syncCooldownSlot(i: number, slotH: number): void {
    const id = this.slots[i];
    const remaining = id ? this.caster.getCooldownRemaining(id) : 0;
    const def = id ? spellById(id) : undefined;
    const onCd = remaining > 0 && !!def;
    const btn = this.slotChrome[i]?.button;
    const visual = this.cooldownVisuals[i];
    if (!btn || !visual) return;

    if (visual.lastOnCd !== onCd) {
      visual.lastOnCd = onCd;
      btn.container.setAlpha(onCd ? 0.45 : 1);
      visual.overlay.setVisible(onCd);
      visual.label.setVisible(onCd);
    }
    if (!onCd || !def) return;
    const secs = remaining / 1000;
    const label = secs >= 10 ? String(Math.ceil(secs)) : secs.toFixed(1);
    if (label !== visual.lastLabel) {
      visual.lastLabel = label;
      visual.label.setText(label);
    }

    const ratio = Phaser.Math.Clamp(remaining / def.cooldownMs, 0, 1);
    const coverH = slotH * ratio;
    if (coverH !== visual.lastCoverH) {
      visual.lastCoverH = coverH;
      visual.overlay.setSize(DEFENSE_SPELL_BAR.slotSizePx, coverH);
    }
  }

  destroy(): void {
    for (const v of this.cooldownVisuals) {
      v.overlay.destroy();
      v.label.destroy();
    }
    for (const s of this.slotChrome) {
      s.autoBorder.destroy();
      s.autoTag.destroy();
      for (const go of s.aimFrame) go.destroy();
    }
  }
}

type ScaledHudObject = Phaser.GameObjects.GameObject & {
  setScale: (x: number, y?: number) => unknown;
  setPosition: (x: number, y: number) => unknown;
};

/** Move and scale one HUD object. */
function placeScaled(
  go: Phaser.GameObjects.GameObject,
  x: number,
  y: number,
  scale: number,
): void {
  const t = go as ScaledHudObject;
  t.setScale(scale);
  t.setPosition(x, y);
}

const AIM_GOLD = 0xf2c75c;

/**
 * Hidden gold ring + soft glow around a slot (mockup `.spell.armed`: gold,
 * black, gold rings and a glow). Strokes only, so the spell icon stays visible.
 */
function createAimFrame(
  scene: Phaser.Scene,
  x: number,
  y: number,
  depth: number,
): Phaser.GameObjects.GameObject[] {
  const size = DEFENSE_SPELL_BAR.slotSizePx + 6;
  const ring = (pad: number, width: number, color: number, alpha: number) =>
    scene.add
      .rectangle(x, y, size + pad, size + pad)
      .setStrokeStyle(width, color, alpha)
      .setFillStyle(PALETTE.black, 0)
      .setScrollFactor(0)
      .setDepth(depth)
      .setVisible(false);
  return [
    ring(16, 8, AIM_GOLD, 0.3),
    ring(8, 3, AIM_GOLD, 1),
    ring(3, 2, 0x000000, 1),
    ring(-1, 2, AIM_GOLD, 1),
  ];
}
