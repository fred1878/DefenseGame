import type Phaser from "phaser";
import {
  areDamageNumbersEnabled,
  createDamageNumberState,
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
} from "../../combat/fx/damageNumbers";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  damageNumbersConfig,
  type DamageNumberKind,
} from "../../config/damageNumbers";
import { uiTextResolution } from "../../core/render/displayScale";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { damageNumberFont, prebakeDamageNumberFonts } from "./damageNumberFont";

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
    );
  }

  float(
    targetId: string,
    sprite: SpriteLike,
    amount: number,
    kind: DamageNumberKind,
    isCrit?: boolean,
    incoming = false,
  ): void {
    if (!this.enabled || amount <= 0) return;
    const x = sprite.x;
    const y =
      sprite.y -
      sprite.displayHeight * damageNumbersConfig().anchorHeightFrac +
      scaleUiY(damageNumbersConfig().offsetY);
    const req =
      isCrit === true
        ? { targetId, x, y, amount, kind, isCrit: true as const, incoming }
        : { targetId, x, y, amount, kind, incoming };
    const result = spawnOrAggregateDamageNumber(this.state, req, this.now());
    this.state = result.state;
    for (const evicted of result.evictedIds) this.release(evicted);
    const entry = this.state.active.find((e) => e.id === result.id);
    /* v8 ignore next -- the cap evicts oldest first, so a new id always survives */
    if (!entry) return;
    const text =
      result.action === "aggregate" ? this.texts.get(entry.id) : this.acquire();
    /* v8 ignore next -- an aggregated id was given a label when it spawned */
    if (!text) return;
    this.texts.set(entry.id, text);
    this.syncText(
      text,
      entry.kind,
      entry.amount,
      entry.isCrit,
      entry.incoming === true,
    );
    this.applyPose(entry);
  }

  update(): void {
    if (!this.enabled) return;
    const now = this.now();
    const expired = expireDamageNumbers(this.state, now);
    this.state = expired.state;
    for (const id of expired.expiredIds) this.release(id);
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
    return this.scene.time.now;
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
    const text = this.texts.get(id);
    /* v8 ignore next -- every evicted or expired id still owns its pooled label */
    if (!text) return;
    this.texts.delete(id);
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
  ): void {
    const cfg = damageNumbersConfig();
    const style = styleForKind(kind);
    const size = isCrit ? style.critFontSize : style.fontSize;
    const fill = incoming
      ? cfg.incomingFill
      : isCrit
        ? cfg.critFill
        : style.fill;
    const styleKey = `${kind}|${isCrit ? "crit" : "hit"}|${incoming ? "in" : "out"}|${scaleUiX(size)}px|${fill}|${uiTextResolution(this.scene)}`;
    const label = formatDamageNumberText(amount, kind, undefined, incoming);
    const last = this.labelState.get(text);
    const restyle = last?.styleKey !== styleKey;
    if (!restyle && last?.label === label) return;
    this.labelState.set(text, { styleKey, label });
    if (last?.label !== label) text.setText(label);
    if (!restyle) return;
    if (this.bitmap) {
      const font = damageNumberFont(this.scene, kind, isCrit, incoming);
      (text as BitmapObj).setFont(font.key, font.size);
      return;
    }
    (text as TextObj).setStyle({
      fontFamily: cfg.fontFamily,
      fontSize: `${scaleUiX(size)}px`,
      color: fill,
      stroke: style.stroke,
      strokeThickness: Math.max(2, scaleUiX(style.strokeThickness)),
      resolution: uiTextResolution(this.scene),
      align: "center",
      fontStyle: "bold",
    });
  }

  private applyPose(entry: ActiveDamageNumber): void {
    const text = this.texts.get(entry.id);
    /* v8 ignore next -- a pose is only applied to an entry that has its label */
    if (!text) return;
    const pose = damageNumberPose(entry, this.now());
    text.setPosition(pose.x, pose.y);
    text.setAlpha(pose.alpha);
    text.setScale(pose.scale);
  }
}
