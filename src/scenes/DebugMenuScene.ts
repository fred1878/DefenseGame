import Phaser from "phaser";
import {
  setShowCombatRanges,
  setShowEnemyPaths,
  setShowFpsCounter,
  setShowHitboxes,
  setShowMinimap,
  setShowTouchInput,
  showCombatRanges,
  showEnemyPaths,
  showFpsCounter,
  showHitboxes,
  showMinimap,
  showTouchInput,
} from "../debug/DebugState";
import { configureSceneInput } from "../input/inputTuning";
import { collectInteractiveScreenRects } from "../debug/collectInteractiveScreenRects";
import { TouchInputDebugDraw } from "../debug/TouchInputDebugDraw";
import { readSafeInsets } from "../ui/layout/screenLayout";
import { uiTextStyle } from "../ui/layout/uiTextStyle";
import { setDebugWorldPixelScale } from "../core/render/worldPixelScale";
import { getWorldPixelScale } from "../config/worldScale";
import { DEBUG_MENU_CLOSE } from "../debug/debugMenuLifecycle";
import { debugMenuPushedRow, layoutDebugMenu } from "../debug/debugMenuLayout";
import type { WorldTextureFilterMode } from "../core/render/pixelArtTextures";
import { addUiFrame } from "../ui/layout/uiFrame";
import { transitionDefenseToTown } from "./defense/DefenseNightEnd";
import {
  applyPixelRenderDebugSettings,
  getDebugCameraRoundPixels,
  getDebugRendererRoundPixels,
  getDebugScaleAutoRound,
  getDebugWorldTextureFilter,
  setDebugCameraRoundPixels,
  setDebugRendererRoundPixels,
  setDebugScaleAutoRound,
  setDebugWorldTextureFilter,
} from "../core/render/pixelRenderDebug";
import {
  debugDisablePlayerAggro,
  debugInfiniteStructureHp,
  debugInfiniteWallHp,
  debugZeroSpellCooldown,
  setDebugDisablePlayerAggro,
  setDebugInfiniteStructureHp,
  setDebugInfiniteWallHp,
  setDebugZeroSpellCooldown,
} from "../debug/debugCombat";
import {
  debugInfiniteGold,
  debugInfiniteTalentPoints,
  setDebugInfiniteGold,
  setDebugInfiniteTalentPoints,
} from "../debug/debugEconomy";
import { refreshMusicVolume } from "../audio/music";
import {
  getMusicVolumePercent,
  MUSIC_VOLUME_STEPS,
  setMusicVolumePercent,
} from "../audio/musicVolume";
import {
  getSfxVolumePercent,
  SFX_VOLUME_STEPS,
  setSfxVolumePercent,
} from "../audio/sfxVolume";
import { gameplaySeed } from "../core/rng";
import { applySandboxNightCheats } from "../debug/debugPresets";
import {
  type DebugMenuRowCtx,
  actionButtonRow,
  footerButton,
  fullscreenRow,
  seedRow,
  segmentedRow,
  toggleRow,
} from "./debugMenu/debugMenuRows";
import { DebugMenuFpsStrip } from "./debugMenu/debugMenuFpsStrip";
import { C, DEPTH, debugMenuItems, INFO_R } from "./debugMenu/debugMenuTheme";
import { buildDebugTooltip } from "./debugMenu/debugMenuTooltip";
import { isPointerOverInteractive } from "./debugMenu/debugMenuPointer";

/** Plain, big-text debug sheet (DefenseUIbot mockup `debug-menu.html`). */
export class DebugMenuScene extends Phaser.Scene {
  private touchDebug!: TouchInputDebugDraw;
  private tooltip: Phaser.GameObjects.GameObject[] = [];
  private tooltipFor: string | null = null;
  /** Set for the tap that opened a tooltip, so the backdrop's pointerup keeps it. */
  private keepTooltip = false;
  /** Objects per row (by row centre y), shifted down while a tooltip is open. */
  private rowGroups: Array<{
    y: number;
    pushed: boolean;
    objects: Array<{
      go: Phaser.GameObjects.GameObject &
        Phaser.GameObjects.Components.Transform &
        Phaser.GameObjects.Components.Visible;
      baseY: number;
      shown: boolean;
    }>;
  }> = [];
  private rowH = 0;
  private rowLimitY = 0;
  private readonly fpsStrip = new DebugMenuFpsStrip();

  constructor() {
    super({ key: "DebugMenu" });
  }

  create(): void {
    configureSceneInput(this);
    this.tooltip = [];
    this.tooltipFor = null;
    this.rowGroups = [];
    const safe = readSafeInsets();
    const w = this.scale.width;
    const h = this.scale.height;
    const fromDefense =
      this.scene.get("Defense")?.scene.isPaused("Defense") === true;
    const reg = this.game.registry;
    const items = debugMenuItems();
    const L = layoutDebugMenu(w, h, safe, items);
    this.rowH = L.rowH;
    this.rowLimitY = L.footerY - 40;

    this.add
      .rectangle(0, 0, w, h, 0x000000, 0.65)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(400)
      .setInteractive()
      .on("pointerup", () => {
        if (!this.keepTooltip) this.hideTooltip();
      });

    const sheetBg = this.add
      .rectangle(L.sheet.x, L.sheet.y, L.sheet.w, L.sheet.h, 0x161a19, 1)
      .setOrigin(0)
      .setDepth(DEPTH)
      .setScrollFactor(0);
    sheetBg.setStrokeStyle(2, 0x3d342c);
    const frame = addUiFrame(
      this,
      "dark",
      L.sheet.x,
      L.sheet.y,
      L.sheet.w,
      L.sheet.h,
    );
    frame?.setDepth(DEPTH).setScrollFactor(0);

    const rules = this.add.graphics().setDepth(DEPTH).setScrollFactor(0);
    this.label(30, L.titleY, "Debug", 30, C.gold).setOrigin(0, 0.5);
    rules.fillStyle(C.rule, 1).fillRect(24, L.titleY + 28, w - 48, 1);

    items.forEach((it, i) => {
      if (it.kind !== "section") return;
      const sy = L.y[`section:${i}`]!;
      this.captureRow(sy, () =>
        this.label(30, sy, it.label, 14, C.gold)
          .setOrigin(0, 0.5)
          .setLetterSpacing(2),
      );
    });
    const rowY = (id: string) => L.y[id]!;
    // Hairlines between rows (one per row so they move with an open tooltip).
    for (const it of items) {
      if (it.kind !== "row") continue;
      this.captureRow(rowY(it.id), () =>
        this.add
          .rectangle(24, rowY(it.id) + L.rowH / 2, w - 48, 1, C.rule, 0.6)
          .setOrigin(0)
          .setScrollFactor(0)
          .setDepth(DEPTH),
      );
    }

    const ctx: DebugMenuRowCtx = {
      scene: this,
      registry: this.registry,
      rowH: L.rowH,
      captureRow: (y, build) => this.captureRow(y, build),
      label: (x, y, str, size, color) => this.label(x, y, str, size, color),
      zone: (x, y, zw, zh, onTap) => this.zone(x, y, zw, zh, onTap),
      infoButton: (id, cx, cy, rowH) => this.infoButton(id, cx, cy, rowH),
    };

    toggleRow(
      ctx,
      "hitboxes",
      rowY("hitboxes"),
      "Hitboxes",
      () => showHitboxes(this.registry),
      (on) => setShowHitboxes(this.registry, on),
    );
    toggleRow(
      ctx,
      "ranges",
      rowY("ranges"),
      "Combat ranges",
      () => showCombatRanges(this.registry),
      (on) => setShowCombatRanges(this.registry, on),
    );
    toggleRow(
      ctx,
      "touch",
      rowY("touch"),
      "Touch input",
      () => showTouchInput(this.registry),
      (on) => setShowTouchInput(this.registry, on),
    );
    toggleRow(
      ctx,
      "paths",
      rowY("paths"),
      "Enemy paths",
      () => showEnemyPaths(this.registry),
      (on) => setShowEnemyPaths(this.registry, on),
    );
    toggleRow(
      ctx,
      "fps",
      rowY("fps"),
      "FPS / frame time",
      () => showFpsCounter(this.registry),
      (on) => setShowFpsCounter(this.registry, on),
    );
    toggleRow(
      ctx,
      "minimap",
      rowY("minimap"),
      "Minimap",
      () => showMinimap(this.registry),
      (on) => setShowMinimap(this.registry, on),
    );
    segmentedRow(
      ctx,
      "filter",
      rowY("filter"),
      "Texture filter",
      [
        { label: "Nearest", value: "nearest" },
        { label: "Linear", value: "linear" },
        { label: "Hybrid", value: "hybrid" },
      ],
      () => getDebugWorldTextureFilter(reg),
      (v) => setDebugWorldTextureFilter(this.game, v as WorldTextureFilterMode),
      76,
    );
    const pixelToggle = (
      get: (r: typeof reg) => boolean,
      set: (r: typeof reg, on: boolean) => void,
    ) =>
      [
        () => get(reg),
        (on: boolean) => {
          set(reg, on);
          applyPixelRenderDebugSettings(this.game);
        },
      ] as const;
    toggleRow(
      ctx,
      "cam",
      rowY("cam"),
      "Camera round px",
      ...pixelToggle(getDebugCameraRoundPixels, setDebugCameraRoundPixels),
    );
    toggleRow(
      ctx,
      "renderer",
      rowY("renderer"),
      "Renderer round px",
      ...pixelToggle(getDebugRendererRoundPixels, setDebugRendererRoundPixels),
    );
    toggleRow(
      ctx,
      "autoround",
      rowY("autoround"),
      "Scale auto-round",
      ...pixelToggle(getDebugScaleAutoRound, setDebugScaleAutoRound),
    );
    segmentedRow(
      ctx,
      "world",
      rowY("world"),
      "World scale",
      [1, 2, 3].map((n) => ({ label: `${n}×`, value: String(n) })),
      () => String(getWorldPixelScale(this.registry)),
      (v) => setDebugWorldPixelScale(this.game, Number(v)),
      40,
    );
    fullscreenRow(ctx, "fullscreen", rowY("fullscreen"));
    segmentedRow(
      ctx,
      "sfx",
      rowY("sfx"),
      "SFX volume",
      SFX_VOLUME_STEPS.map((n) => ({ label: String(n), value: String(n) })),
      () => String(getSfxVolumePercent()),
      (v) => {
        setSfxVolumePercent(Number(v));
      },
      34,
    );
    segmentedRow(
      ctx,
      "music",
      rowY("music"),
      "Music volume",
      MUSIC_VOLUME_STEPS.map((n) => ({ label: String(n), value: String(n) })),
      () => String(getMusicVolumePercent()),
      (v) => {
        setMusicVolumePercent(Number(v));
        refreshMusicVolume();
      },
      34,
    );
    // Read-only: the seed this run's gameplay rolls come from (`?seed=` replays it).
    seedRow(ctx, rowY("seed"), gameplaySeed());
    toggleRow(
      ctx,
      "gold",
      rowY("gold"),
      "Infinite gold",
      () => debugInfiniteGold(reg),
      (on) => setDebugInfiniteGold(reg, on),
    );
    toggleRow(
      ctx,
      "talents",
      rowY("talents"),
      "Infinite talent points",
      () => debugInfiniteTalentPoints(reg),
      (on) => setDebugInfiniteTalentPoints(reg, on),
    );
    toggleRow(
      ctx,
      "zerocd",
      rowY("zerocd"),
      "Zero spell cooldown",
      () => debugZeroSpellCooldown(reg),
      (on) => setDebugZeroSpellCooldown(reg, on),
    );
    toggleRow(
      ctx,
      "noaggro",
      rowY("noaggro"),
      "Ignore player aggro",
      () => debugDisablePlayerAggro(reg),
      (on) => setDebugDisablePlayerAggro(reg, on),
    );
    toggleRow(
      ctx,
      "infwall",
      rowY("infwall"),
      "Infinite wall HP",
      () => debugInfiniteWallHp(reg),
      (on) => setDebugInfiniteWallHp(reg, on),
    );
    toggleRow(
      ctx,
      "infstruct",
      rowY("infstruct"),
      "Infinite building HP",
      () => debugInfiniteStructureHp(reg),
      (on) => setDebugInfiniteStructureHp(reg, on),
    );
    actionButtonRow(
      ctx,
      "sandbox",
      rowY("sandbox"),
      "Sandbox night",
      "Apply",
      () => applySandboxNightCheats(reg),
    );

    // Footer.
    const fy = L.footerY;
    rules.fillStyle(C.rule, 1).fillRect(24, fy - 40, w - 48, 1);
    const bw = (w - 60 - 12) / 2;
    if (fromDefense) {
      footerButton(ctx, 30, fy, bw, "Go to town", "btnRed", () =>
        this.leaveDefenseForTown(),
      );
      footerButton(ctx, 30 + bw + 12, fy, bw, "Close", "btnDark", () =>
        this.closeMenu(),
      );
    } else {
      footerButton(ctx, w / 2 - bw / 2, fy, bw, "Close", "btnDark", () =>
        this.closeMenu(),
      );
    }

    this.fpsStrip.create(this, safe.top + 4);

    this.touchDebug = new TouchInputDebugDraw(this);
    this.events.on("shutdown", () => this.touchDebug.destroy());
  }

  private label(
    x: number,
    y: number,
    str: string,
    size: number,
    color: string,
  ): Phaser.GameObjects.Text {
    return this.add
      .text(
        x,
        y,
        str,
        uiTextStyle(this, { fontSize: `${size}px`, color, fontStyle: "bold" }),
      )
      .setScrollFactor(0)
      .setDepth(DEPTH + 1);
  }

  private zone(
    x: number,
    y: number,
    w: number,
    h: number,
    onTap: () => void,
  ): void {
    this.add
      .rectangle(x + w / 2, y + h / 2, w, h, 0x000000, 0.001)
      .setScrollFactor(0)
      .setDepth(DEPTH + 2)
      .setInteractive()
      .on("pointerup", () => {
        this.hideTooltip();
        onTap();
      });
  }

  private infoButton(id: string, cx: number, cy: number, rowH: number): void {
    const g = this.add
      .graphics()
      .setScrollFactor(0)
      .setDepth(DEPTH + 1);
    const t = this.label(cx, cy + 1, "i", 18, C.text).setOrigin(0.5);
    const paint = () => {
      const open = this.tooltipFor === id;
      g.clear();
      g.fillStyle(open ? C.goldInt : 0x1a1613, 1).fillCircle(cx, cy, INFO_R);
      g.lineStyle(2, open ? 0xfbbf24 : 0x9a8f82, 1).strokeCircle(
        cx,
        cy,
        INFO_R,
      );
      t.setColor(open ? "#1a1613" : C.text);
    };
    paint();
    this.add
      .rectangle(cx, cy, rowH, rowH, 0x000000, 0.001)
      .setScrollFactor(0)
      .setDepth(DEPTH + 2)
      .setInteractive()
      .on("pointerup", () => {
        const wasOpen = this.tooltipFor === id;
        this.hideTooltip();
        if (!wasOpen) {
          this.showTooltip(id, cy + rowH / 2 + 4);
          this.keepTooltip = true;
          this.time.delayedCall(0, () => {
            this.keepTooltip = false;
          });
        }
        paint();
        this.events.once("debug-tooltip-hidden", paint);
      });
  }

  private showTooltip(id: string, top: number): void {
    const built = buildDebugTooltip(
      {
        scene: this,
        label: (x, y, str, size, color) => this.label(x, y, str, size, color),
      },
      id,
      top,
      () => this.hideTooltip(),
    );
    if (!built) return;
    this.tooltipFor = id;
    this.tooltip = built.parts;
    // Push the rows below down so the tooltip never covers them.
    this.pushRowsBelow(top - this.rowH / 2 - 4, built.height + 8);
  }

  /** Tag every object `build` creates as part of the row centred at `y`. */
  private captureRow<T>(y: number, build: () => T): T {
    const before = new Set(this.children.list);
    const out = build();
    const objects = this.children.list
      .filter((go) => !before.has(go))
      .map((go) => {
        const t =
          go as DebugMenuScene["rowGroups"][number]["objects"][number]["go"];
        return { go: t, baseY: t.y, shown: t.visible };
      });
    this.rowGroups.push({ y, pushed: false, objects });
    return out;
  }

  private pushRowsBelow(anchorY: number, push: number): void {
    for (const row of this.rowGroups) {
      const { dy, visible } = debugMenuPushedRow(
        row.y,
        anchorY,
        push,
        this.rowH,
        this.rowLimitY,
      );
      if (dy === 0 && !row.pushed) continue;
      for (const o of row.objects) {
        if (!o.go.active) continue;
        if (dy > 0 && !row.pushed) o.shown = o.go.visible;
        o.go.setY(o.baseY + dy);
        o.go.setVisible(o.shown && (dy === 0 || visible));
      }
      row.pushed = dy > 0;
    }
  }

  private hideTooltip(): void {
    if (!this.tooltipFor) return;
    for (const p of this.tooltip) p.destroy();
    this.tooltip = [];
    this.tooltipFor = null;
    this.pushRowsBelow(0, 0);
    this.events.emit("debug-tooltip-hidden");
  }

  override update(_time: number, delta: number): void {
    this.fpsStrip.tick(this.registry, delta, this.game.loop.actualFps);
    if (!showTouchInput(this.registry)) {
      this.touchDebug.clear();
      return;
    }
    this.touchDebug.draw({
      pointerUiBlocked: (pointer) => isPointerOverInteractive(this, pointer),
      uiScreenRects: collectInteractiveScreenRects(this, {
        skip: [this.touchDebug.uiGraphics(), this.touchDebug.worldGraphics()],
      }),
    });
  }

  private closeMenu(): void {
    this.game.events.emit(DEBUG_MENU_CLOSE);
    this.scene.stop("DebugMenu");
  }

  /** Mid-night exit — same deferred Town transition as Return to town (#169). */
  private leaveDefenseForTown(): void {
    const defense = this.scene.get("Defense");
    if (!defense?.scene.isPaused("Defense")) return;
    transitionDefenseToTown(defense);
  }
}
