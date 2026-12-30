import type Phaser from "phaser";
import {
  aggregationKey,
  areDamageNumbersEnabled,
  createDamageNumberState,
  damageNumberAppearance,
  damageNumberKindFromSource,
  damageNumberPose,
  damageNumberQueryFromLocation,
  expireDamageNumbers,
  formatDamageNumberText,
  spawnOrAggregateDamageNumber,
  styleForKind,
  type ActiveDamageNumber,
  type DamageNumberSource,
  type DamageNumberState,
} from "./damageNumbers";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import { prefersReducedMotion } from "../../core/render/hitFeelSettings";
import {
  damageNumbersConfig,
  type DamageNumberKind,
} from "../../config/damageNumbers";
import { uiTextResolution } from "../../core/render/displayScale";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { damageNumberFont, prebakeDamageNumberFonts } from "./damageNumberFont";
import { hitStopClockOffsetMs } from "./hitStopClock";
import {
  displacementForDamageNumber,
  placeDamageNumber,
  type LabelSize,
  type LayoutView,
  type LiveLabel,
} from "./damageNumberLayout";

type TextObj = Phaser.GameObjects.Text;
type BitmapObj = Phaser.GameObjects.BitmapText;
type LabelObj = TextObj | BitmapObj;

type SpriteLike = {
  x: number;
  y: number;
  displayHeight: number;
};

/** BitmapText factory: the lean Phaser types do not list it. */
type BitmapTextFactory = {
  bitmapText?: (
    x: number,
    y: number,
    font: string,
    text?: string,
    size?: number,
  ) => BitmapObj;
};

/** What a pooled label already shows, so an unchanged frame skips the work. */
type LabelState = {
  styleKey: string;
  label: string;
};

/** Label backend: a shared glyph atlas, or one canvas texture per number. */
export type DamageNumberLabels = "bitmap" | "canvas";

export type DamageNumberFxOptions = {
  /**
   * Label backend. Default: glyph atlas when the Phaser build has BitmapText,
   * canvas `Text` otherwise. `"canvas"` is the A/B switch for the perf row.
   */
  labels?: DamageNumberLabels;
  /**
   * Bake every label atlas now (default) instead of on a variant's first hit.
   * `false` keeps the atlases cold, which the perf row uses to time a bake.
   */
  prebake?: boolean;
};

/** True when the build ships BitmapText and a bitmap-font cache. */
function canUseGlyphAtlas(scene: Phaser.Scene): boolean {
  const factory = scene.add as unknown as BitmapTextFactory;
  return (
    typeof factory.bitmapText === "function" && Boolean(scene.cache?.bitmapFont)
  );
}

/**
 * Pooled Phaser floaters for Defense night. Logic lives in
 * `combat/damageNumbers.ts` so unit tests do not need a real scene.
 *
 * Labels are BitmapText from a baked glyph atlas when the Phaser build has it
 * (`damageNumberFont.ts`), because a canvas `Text` re-rasterises on every new
 * number; canvas `Text` stays as the fallback.
 */
export class DamageNumberFx {
  private state: DamageNumberState = createDamageNumberState();
  private readonly texts = new Map<number, LabelObj>();
  private readonly pool: LabelObj[] = [];
  /** Last style and label written per label object. */
  private readonly labelState = new Map<LabelObj, LabelState>();
  private readonly enabled: boolean;
  private readonly bitmap: boolean;

  constructor(
    private readonly scene: Phaser.Scene,
    options: DamageNumberFxOptions = {},
  ) {
    this.enabled = areDamageNumbersEnabled(
      damageNumberQueryFromLocation(
        typeof window === "undefined" ? undefined : window.location.href,
      ),
    );
    const atlas = canUseGlyphAtlas(scene);
    this.bitmap =
      options.labels === undefined
        ? atlas
        : options.labels === "bitmap" && atlas;
    // A variant's first hit would otherwise bake its atlas mid-fight, which
    // measured up to 3.2 ms, a fifth of a frame. Night setup pays it instead.
    if (this.bitmap && this.enabled && options.prebake !== false) {
      prebakeDamageNumberFonts(scene);
    }
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  /** True when labels are glyph-atlas BitmapText, false for canvas `Text`. */
  get usesGlyphAtlas(): boolean {
    return this.bitmap;
  }

  floatFromSource(
    targetId: string,
    sprite: SpriteLike,
    amount: number,
    source: DamageNumberSource,
    isCrit?: boolean,
  ): void {
    this.float(
      targetId,
      sprite,
      amount,
      damageNumberKindFromSource(source),
      isCrit,
      source.incoming === true,
      source.weak === true,
    );
  }

  float(
    targetId: string,
    sprite: SpriteLike,
    amount: number,
    kind: DamageNumberKind,
    isCrit?: boolean,
    incoming = false,
    weak = false,
  ): void {
    if (!this.enabled || amount <= 0) return;
    this.refreshLive();
    const x = sprite.x;
    const y =
      sprite.y -
      sprite.displayHeight * damageNumbersConfig().anchorHeightFrac +
      scaleUiY(damageNumbersConfig().offsetY);
    const req =
      isCrit === true
        ? { targetId, x, y, amount, kind, isCrit: true as const, incoming }
        : { targetId, x, y, amount, kind, incoming };
    const result = spawnOrAggregateDamageNumber(
      this.state,
      weak ? { ...req, weak: true } : req,
      this.now(),
    );
    this.state = result.state;
    for (const evicted of result.evictedIds) this.release(evicted);
    const entry = this.state.active.find((e) => e.id === result.id)!;
    const text = (
      result.action === "aggregate" ? this.texts.get(entry.id) : this.acquire()
    )!;
    this.texts.set(entry.id, text);
    this.syncText(
      text,
      entry.kind,
      entry.amount,
      entry.isCrit,
      entry.incoming === true,
      entry.weak === true,
    );
    if (result.action === "aggregate") {
      delete entry.layoutDx;
      delete entry.layoutDy;
    }
    this.layout(entry, text);
    this.applyPose(entry);
  }

  private readonly sizes = new Map<number, LabelSize>();

  /** Unscaled size; Phaser 4 BitmapText reports its width and height scaled. */
  private measure(text: LabelObj): LabelSize {
    const sx = this.bitmap ? text.scaleX : 1;
    const sy = this.bitmap ? text.scaleY : 1;
    return {
      width: Math.max(8, text.width / sx),
      height: Math.max(8, text.height / sy),
    };
  }

  private view(): LayoutView | undefined {
    const wv = this.scene.cameras?.main?.worldView;
    return wv
      ? { x: wv.x, y: wv.y, right: wv.right, bottom: wv.bottom }
      : undefined;
  }

  private drop(id: number): void {
    this.state = {
      nextId: this.state.nextId,
      active: this.state.active.filter((e) => e.id !== id),
    };
    this.release(id);
  }

  /**
   * Place a label with measured size. If no spot is free, absorb the nearest
   * compatible label on the same target; failing that, remove the fewest
   * colliding labels. The result never overlaps.
   */
  private layout(entry: ActiveDamageNumber, text: LabelObj): void {
    const now = this.now();
    const view = this.view();
    for (;;) {
      const size = this.measure(text);
      this.sizes.set(entry.id, size);
      const live: LiveLabel[] = this.state.active
        .filter((other) => other.id !== entry.id)
        .map((other) => ({
          entry: other,
          size: this.sizes.get(other.id)!,
        }));
      const offset = placeDamageNumber(entry, size, live, now, view);
      if (offset) {
        entry.layoutDx = offset.dx;
        entry.layoutDy = offset.dy;
        return;
      }
      const key = labelKey(entry);
      let nearest: ActiveDamageNumber | undefined;
      let distance = Infinity;
      for (const { entry: other } of live) {
        if (labelKey(other) !== key) continue;
        const d = Math.hypot(
          other.startX - entry.startX,
          other.startY - entry.startY,
        );
        if (d < distance) {
          nearest = other;
          distance = d;
        }
      }
      if (nearest) {
        entry.amount += nearest.amount;
        this.drop(nearest.id);
        this.syncText(
          text,
          entry.kind,
          entry.amount,
          entry.isCrit,
          entry.incoming === true,
          entry.weak === true,
        );
        continue;
      }
      const fallback = displacementForDamageNumber(
        entry,
        size,
        live,
        now,
        view,
      );
      for (const id of fallback.removeIds) this.drop(id);
      entry.layoutDx = fallback.dx;
      entry.layoutDy = fallback.dy;
      return;
    }
  }

  /** Remove expired labels and re-place any whose measured size changed. */
  private refreshLive(): void {
    const expired = expireDamageNumbers(this.state, this.now());
    this.state = expired.state;
    for (const id of expired.expiredIds) this.release(id);
    for (const entry of [...this.state.active]) {
      const text = this.texts.get(entry.id);
      if (!text) continue;
      const size = this.measure(text);
      const prev = this.sizes.get(entry.id)!;
      if (
        Math.abs(size.width - prev.width) > 0.01 ||
        Math.abs(size.height - prev.height) > 0.01
      ) {
        this.layout(entry, text);
        this.applyPose(entry);
      }
    }
  }

  update(): void {
    if (!this.enabled) return;
    this.refreshLive();
    for (const entry of this.state.active) this.applyPose(entry);
  }

  destroy(): void {
    for (const id of [...this.texts.keys()]) this.release(id);
    for (const text of this.pool) text.destroy();
    this.pool.length = 0;
    this.labelState.clear();
    this.state = createDamageNumberState();
  }

  private now(): number {
    // Presentation time keeps running while a hit-stop holds the gameplay clock.
    return this.scene.time.now + hitStopClockOffsetMs(this.scene.registry);
  }

  private acquire(): LabelObj {
    const reused = this.pool.pop();
    if (reused) {
      reused.setActive(true).setVisible(true);
      return reused;
    }
    if (this.bitmap) {
      const font = damageNumberFont(this.scene, "physical", false, false);
      const factory = this.scene.add as unknown as BitmapTextFactory;
      return factory.bitmapText!(0, 0, font.key, "", font.size)
        .setOrigin(0.5, 0.5)
        .setDepth(DEFENSE_RENDER_DEPTH.damageNumber)
        .setScrollFactor(1);
    }
    const text = this.scene.add
      .text(0, 0, "", {
        fontFamily: damageNumbersConfig().fontFamily,
        fontSize: `${scaleUiX(damageNumbersConfig().styles.physical.fontSize)}px`,
        color: damageNumbersConfig().styles.physical.fill,
        stroke: damageNumbersConfig().styles.physical.stroke,
        strokeThickness: Math.max(
          2,
          scaleUiX(damageNumbersConfig().styles.physical.strokeThickness),
        ),
        resolution: uiTextResolution(this.scene),
        align: "center",
        fontStyle: "bold",
      })
      .setOrigin(0.5, 0.5)
      .setDepth(DEFENSE_RENDER_DEPTH.damageNumber)
      .setScrollFactor(1);
    return text;
  }

  private release(id: number): void {
    const text = this.texts.get(id)!;
    this.texts.delete(id);
    this.sizes.delete(id);
    text.setActive(false).setVisible(false);
    this.pool.push(text);
  }

  /**
   * Write the label and style, but only re-render what changed.
   *
   * A canvas `Text` re-draws and re-uploads its own texture on every
   * `setStyle` call, even when the style object is identical, so an
   * unconditional `setStyle` made each number pay twice. A glyph-atlas label
   * pays nothing for a new string at all: `setText` only rebuilds its quads,
   * and the atlas is switched (`setFont`) only when the variant changes.
   */
  private syncText(
    text: LabelObj,
    kind: DamageNumberKind,
    amount: number,
    isCrit: boolean,
    incoming: boolean,
    weak: boolean,
  ): void {
    const cfg = damageNumbersConfig();
    const style = styleForKind(kind);
    const look = damageNumberAppearance(kind, isCrit, incoming, weak, cfg);
    const size = look.fontSize;
    const fill = look.fill;
    const styleKey = `${kind}|${isCrit ? "crit" : "hit"}|${look.variant}|${incoming ? "in" : "out"}|${scaleUiX(size)}px|${fill}|${look.stroke}|${uiTextResolution(this.scene)}`;
    const label = formatDamageNumberText(amount, kind, undefined, incoming);
    const last = this.labelState.get(text);
    const restyle = last?.styleKey !== styleKey;
    if (!restyle && last?.label === label) return;
    this.labelState.set(text, { styleKey, label });
    if (last?.label !== label) text.setText(label);
    if (!restyle) return;
    if (this.bitmap) {
      const font = damageNumberFont(this.scene, kind, isCrit, incoming, weak);
      (text as BitmapObj).setFont(font.key, font.size);
      return;
    }
    (text as TextObj).setStyle({
      fontFamily: cfg.fontFamily,
      fontSize: `${scaleUiX(size)}px`,
      color: fill,
      stroke: look.stroke,
      strokeThickness: Math.max(2, scaleUiX(style.strokeThickness)),
      resolution: uiTextResolution(this.scene),
      align: "center",
      fontStyle: "bold",
    });
  }

  private applyPose(entry: ActiveDamageNumber): void {
    const text = this.texts.get(entry.id)!;
    const reduced =
      (entry.isCrit || entry.weak === true) && prefersReducedMotion();
    const pose = damageNumberPose(entry, this.now(), undefined, reduced);
    text.setPosition(pose.x, pose.y);
    text.setAlpha(pose.alpha);
    text.setScale(pose.scale);
  }
}

function labelKey(e: ActiveDamageNumber): string {
  return aggregationKey(
    e.targetId,
    e.kind,
    e.isCrit,
    e.incoming === true,
    e.weak === true,
  );
}
