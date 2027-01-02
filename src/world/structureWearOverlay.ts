import type Phaser from "phaser";
import type {
  StructureTypeId,
  StructureWearAppearance,
  StructureWearMaterial,
} from "../structures/structureTypes";
import { getStructuresConfig } from "../structures/structuresConfig";
import {
  spikeAnchorCrumbling,
  visibleWearStage,
  WEAR_STAGE_INDEX,
} from "../structures/structureWear";
import type { StructureArt } from "./structureArt";
import {
  paintWearFrame,
  type PixelCanvas,
  type WearMarkStage,
} from "./structureWearPixels";

/** Body tint per stage (multiply): a subtle darkening that grows with wear. */
export const WEAR_TINT: readonly number[] = [
  0xffffff, 0xded8d0, 0xbeb6ac, 0x968c84,
];

/** Spike hint: warm warning tint and a slight tilt (degrees). */
export const SPIKE_WARNING_TINT = 0xffb060;
export const SPIKE_WARNING_ANGLE = 7;

const OVERLAY_PREFIX = "structure_wear_";

type FrameRect = {
  name: string | number;
  x: number;
  y: number;
  w: number;
  h: number;
};

type TextureLike = {
  frames: Record<
    string,
    { cutX: number; cutY: number; cutWidth: number; cutHeight: number }
  >;
  getFrameNames(): string[];
  getSourceImage(): unknown;
};

type CanvasTextureLike = {
  getContext(): unknown;
  refresh(): void;
  add(
    name: string | number,
    sourceIndex: number,
    x: number,
    y: number,
    w: number,
    h: number,
  ): unknown;
};

function frameRects(texture: TextureLike): FrameRect[] {
  const out: FrameRect[] = [];
  const frames = texture.frames;
  for (const name of texture.getFrameNames()) {
    const f = frames[name]!;
    out.push({ name, x: f.cutX, y: f.cutY, w: f.cutWidth, h: f.cutHeight });
  }
  return out;
}

/**
 * Overlay texture for `baseKey` at a wear stage: the base sheet's own alpha
 * with wear marks painted inside it, and the same frames, so the overlay
 * follows turret facing and attack frames. Null when the scene cannot bake
 * (no canvas), in which case only the tint shows the wear.
 */
export function ensureWearOverlayTexture(
  scene: Phaser.Scene,
  baseKey: string,
  stage: WearMarkStage,
  material: StructureWearMaterial,
): string | null {
  const key = `${OVERLAY_PREFIX}${material}_${stage}_${baseKey}`;
  const textures = scene.textures;
  if (textures.exists(key)) return key;
  if (!textures.exists(baseKey)) return null;
  if (typeof textures.createCanvas !== "function") return null;
  const base = textures.get(baseKey) as TextureLike;
  const source = base.getSourceImage() as CanvasImageSource & {
    width?: number;
    height?: number;
  };
  const width = Math.round(Number(source?.width));
  const height = Math.round(Number(source?.height));
  if (!source || !(width > 0) || !(height > 0)) return null;
  const canvasTexture = textures.createCanvas(
    key,
    width,
    height,
  ) as CanvasTextureLike | null;
  const ctx = canvasTexture?.getContext() as CanvasRenderingContext2D | null;
  if (!canvasTexture || !ctx || typeof ctx.drawImage !== "function") {
    if (canvasTexture) textures.remove(key);
    return null;
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(source, 0, 0);
  const img = ctx.getImageData(0, 0, width, height);
  const pixels: PixelCanvas = { width, height, data: img.data };
  const alpha = new Uint8ClampedArray(width * height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = img.data[i * 4 + 3]!;
  // The overlay carries only the marks, not the body again.
  img.data.fill(0);
  const rects = frameRects(base);
  const frames =
    rects.length > 0
      ? rects
      : [{ name: "__BASE", x: 0, y: 0, w: width, h: height }];
  let seed = 3;
  for (const ch of baseKey) seed = (seed * 31 + ch.charCodeAt(0)) % 9973;
  frames.forEach((f, i) => {
    paintWearFrame(pixels, material, stage, seed + i * 5, f.x, f.y, f.w, f.h);
  });
  // Keep the marks inside the sprite: alpha = min(mark alpha, body alpha).
  for (let i = 0; i < alpha.length; i++) {
    img.data[i * 4 + 3] = Math.min(img.data[i * 4 + 3]!, alpha[i]!);
  }
  ctx.putImageData(img, 0, 0);
  canvasTexture.refresh();
  for (const f of rects) canvasTexture.add(f.name, 0, f.x, f.y, f.w, f.h);
  return key;
}

type ArtLike = StructureArt & {
  frame?: { name: string | number };
  texture: { key: string };
  depth: number;
  alpha: number;
  x: number;
  y: number;
  displayWidth: number;
  displayHeight: number;
  flipX?: boolean;
  setAngle?: (a: number) => unknown;
};

/** One structure's wear overlay (and what it currently shows). */
type WearView = {
  overlay: Phaser.GameObjects.Image | null;
  stage: number;
  baseKey: string;
  material: StructureWearAppearance;
  spikeWarn: boolean;
};

/** What the wear views read about one structure. */
export type WearSubject = {
  uid: string;
  typeId: StructureTypeId;
  hp: number;
  hpMax: number;
  solid: boolean;
  alive: boolean;
  anchorUid?: string | undefined;
};

/**
 * Wear overlays for one scene's structures (Fortify and the night share it).
 * `sync` is cheap when nothing changed: it only swaps an overlay when the
 * stage or the body texture changes, and otherwise just follows the body's
 * frame, position, depth and alpha.
 */
export class StructureWearViews {
  private readonly views = new Map<string, WearView>();
  private artOf: ((uid: string) => StructureArt | undefined) | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly addToWorld: (go: Phaser.GameObjects.GameObject) => void,
  ) {}

  sync(
    subjects: readonly WearSubject[],
    art: (uid: string) => StructureArt | undefined,
    flashing: (uid: string) => boolean = () => false,
  ): void {
    this.artOf = art;
    const cfg = getStructuresConfig();
    const byUid = new Map(subjects.map((s) => [s.uid, s]));
    const live = new Set<string>();
    for (const s of subjects) {
      const body = art(s.uid) as ArtLike | undefined;
      if (!body) continue;
      live.add(s.uid);
      let view = this.views.get(s.uid);
      if (!view) {
        view = {
          overlay: null,
          stage: -1,
          baseKey: "",
          material: "stone",
          spikeWarn: false,
        };
        this.views.set(s.uid, view);
      }
      if (s.typeId === "spike_trap") {
        const anchor =
          s.anchorUid === undefined ? undefined : byUid.get(s.anchorUid);
        this.syncSpike(
          view,
          body,
          spikeAnchorCrumbling(s, anchor, cfg),
          flashing(s.uid),
        );
        continue;
      }
      const stage = WEAR_STAGE_INDEX[visibleWearStage(s, cfg)];
      const material = cfg.types[s.typeId].wearMaterial ?? "stone";
      this.syncSolid(view, body, stage, flashing(s.uid), material);
    }
    for (const [uid, view] of this.views) {
      if (live.has(uid)) continue;
      view.overlay?.destroy();
      this.views.delete(uid);
    }
  }

  private syncSolid(
    view: WearView,
    body: ArtLike,
    stage: number,
    flashing: boolean,
    material: StructureWearAppearance,
  ): void {
    const baseKey = body.texture.key;
    if (
      stage !== view.stage ||
      baseKey !== view.baseKey ||
      material !== view.material
    ) {
      view.stage = stage;
      view.baseKey = baseKey;
      view.material = material;
      view.overlay?.destroy();
      view.overlay = null;
      if (stage > 0 && material !== "tint") {
        const key = ensureWearOverlayTexture(
          this.scene,
          baseKey,
          stage as WearMarkStage,
          material,
        );
        if (key) {
          const overlay = this.scene.add.image(body.x, body.y, key);
          this.addToWorld(overlay);
          view.overlay = overlay;
        }
      }
    }
    if (!flashing && stage > 0 && "setTint" in body) {
      body.setTint(WEAR_TINT[stage]!);
    }
    this.follow(view, body);
  }

  private syncSpike(
    view: WearView,
    body: ArtLike,
    warn: boolean,
    flashing: boolean,
  ): void {
    const wasWarned = view.spikeWarn;
    if (warn !== view.spikeWarn) {
      view.spikeWarn = warn;
      body.setAngle?.(warn ? SPIKE_WARNING_ANGLE : 0);
    }
    if (!flashing && "setTint" in body) {
      if (warn) body.setTint(SPIKE_WARNING_TINT);
      else if (wasWarned && "clearTint" in body) {
        body.clearTint();
      }
    }
  }

  private follow(view: WearView, body: ArtLike): void {
    const o = view.overlay;
    if (!o) return;
    const frame = body.frame?.name;
    if (
      frame !== undefined &&
      o.frame.name !== frame &&
      o.texture.has(String(frame))
    ) {
      o.setFrame(frame);
    }
    o.setPosition(body.x, body.y);
    o.setDisplaySize(body.displayWidth, body.displayHeight);
    o.setDepth(body.depth + 0.01);
    o.setAlpha(body.alpha);
    o.setVisible(body.visible);
    if (body.flipX !== undefined) o.setFlipX(body.flipX);
  }

  /** Keep overlays on the body's current frame, position, depth and alpha. */
  followFrames(): void {
    for (const [uid, view] of this.views) {
      if (!view.overlay) continue;
      const body = this.artOf?.(uid) as ArtLike | undefined;
      if (body) this.follow(view, body);
    }
  }

  destroy(): void {
    for (const view of this.views.values()) view.overlay?.destroy();
    this.views.clear();
  }
}
