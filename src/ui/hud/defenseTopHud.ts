import type Phaser from "phaser";
import { uiPartKey, type UiPartName } from "../../content/uiParts";
import { addUiFrame, hasUiPart } from "../layout/uiFrame";
import { uiTextStyle } from "../layout/uiTextStyle";

/** Night status shown in the defense top bar (crest, enemies, wall/hero bars, progress). */
export type DefenseTopHudState = {
  title: string;
  subtitle: string;
  livingEnemies: number;
  wallHp: number;
  wallHpMax: number;
  playerHp: number;
  playerHpMax: number;
  /** "∞" / "(i-frames)" style tags appended to the hero value. */
  heroTag: string;
  spawned: number;
  /** Enemies killed so far this night; fills the progress bar red. */
  slain: number;
  /** 0 when the run has no fixed spawn plan (endless / e2e). */
  spawnTotal: number;
};

export type DefenseTopHudLayout = {
  top: number;
  height: number;
  width: number;
  pad: number;
  row1Y: number;
  /** Height of the enemies plate and the Debug button on the crest row. */
  row1H: number;
  barsY: number;
  barH: number;
  /** Top of the night progress row (track is 14 px tall). */
  progressY: number;
  /** Night progress track, between the killed count and "x/y spawned". */
  progX: number;
  progW: number;
  enemiesX: number;
  enemiesW: number;
  debugX: number;
  debugW: number;
  debugY: number;
  debugH: number;
};

/** Room for the killed count / "17/29 spawned" on either side of the track. */
const PROGRESS_LABEL_W = 104;

/** Pure top-bar geometry in logical px (top band = `top .. top + height`). */
export function defenseTopHudLayout(
  width: number,
  safeTop: number,
  bandHeight: number,
): DefenseTopHudLayout {
  const top = safeTop;
  const height = Math.max(96, bandHeight - safeTop);
  const pad = 12;
  const debugW = 58;
  const enemiesW = 112;
  const debugX = width - pad - debugW;
  const enemiesX = debugX - 8 - enemiesW;
  const row1Y = top + 10;
  const barH = 28;
  const progressY = top + height - 24;
  const barsY = row1Y + Math.round((progressY - row1Y) * 0.58);
  const row1H = Math.max(36, Math.min(54, barsY - row1Y - 8));
  const progX = pad + PROGRESS_LABEL_W + 16;
  const progW = width - pad * 2 - (PROGRESS_LABEL_W + 16) * 2;
  return {
    top,
    height,
    width,
    pad,
    row1Y,
    row1H,
    barsY,
    barH,
    progressY,
    progX,
    progW,
    enemiesX,
    enemiesW,
    debugX,
    debugW,
    debugY: row1Y,
    debugH: row1H,
  };
}

/** Campaign subtitle with the night's gold reward ("Campaign · 85g reward"). */
export function campaignHudSubtitle(base: string, rewardGold: number): string {
  const g = Math.floor(rewardGold);
  return g > 0 ? `${base} · ${g}g reward` : base;
}

/** "17/29" with a spawn plan, "17" without one (endless / e2e). */
export function formatSpawnProgress(spawned: number, total: number): string {
  const n = formatCount(spawned);
  return total > 0 ? `${n}/${formatCount(total)}` : n;
}

/** Clamp a bar ratio into 0..1 (0 for a non-positive max). */
export function barRatio(value: number, max: number): number {
  if (!(max > 0)) return 0;
  return Math.max(0, Math.min(1, value / max));
}

/** A progress-bar counter ("17"): never negative, whole numbers only. */
export function formatCount(n: number): string {
  return String(Math.max(0, Math.floor(n)));
}

const OUTLINE = "#0b0806";
const GOLD = "#e8c46a";

type Bar = {
  fill: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle;
  innerX: number;
  innerW: number;
  value: Phaser.GameObjects.Text;
  /** Painted fill width and value text, so an unchanged frame touches nothing. */
  lastW: number;
  lastText: string;
};

export type DefenseTopHud = {
  roots: Phaser.GameObjects.GameObject[];
  layout: DefenseTopHudLayout;
  update: (s: DefenseTopHudState) => void;
  setVisible: (visible: boolean) => void;
};

/** WoW-style night status bar inside the defense top band (Dark Ages / Gothic parts). */
export function createDefenseTopHud(
  scene: Phaser.Scene,
  layout: DefenseTopHudLayout,
  depth = 200,
): DefenseTopHud {
  const L = layout;
  const roots: Phaser.GameObjects.GameObject[] = [];
  const keep = <T extends Phaser.GameObjects.GameObject>(go: T): T => {
    (
      go as unknown as Phaser.GameObjects.Components.ScrollFactor
    ).setScrollFactor?.(0);
    (go as unknown as Phaser.GameObjects.Components.Depth).setDepth?.(depth);
    roots.push(go);
    return go;
  };
  const text = (
    x: number,
    y: number,
    size: number,
    color: string,
    originX = 0,
    originY = 0,
  ) =>
    keep(
      scene.add
        .text(
          x,
          y,
          "",
          uiTextStyle(scene, {
            fontSize: `${size}px`,
            color,
            stroke: OUTLINE,
            strokeThickness: size <= 16 ? 2 : 3,
          }),
        )
        .setOrigin(originX, originY),
    );
  const part = (
    name: UiPartName,
    x: number,
    y: number,
    w: number,
    h: number,
  ) =>
    hasUiPart(scene, name)
      ? keep(scene.add.image(x, y, uiPartKey(name)).setDisplaySize(w, h))
      : null;
  const frame = (
    name: Parameters<typeof addUiFrame>[1],
    x: number,
    y: number,
    w: number,
    h: number,
  ) => {
    const ns = addUiFrame(scene, name, x, y, w, h);
    if (ns) keep(ns);
    return ns;
  };

  // Crest + night title.
  const crestX = L.pad + 24;
  const crestY = L.row1Y + L.row1H / 2;
  part("gp-oval", crestX, crestY, 42, 52);
  part("ed-moon", crestX, crestY, 26, 26);
  const title = text(L.pad + 54, crestY - 28, 28, GOLD);
  const subtitle = text(L.pad + 55, crestY + 8, 14, "#cdbf9f");

  // Enemies-left plate: enemy icon, count and label.
  const plateH = L.row1H;
  frame("dark", L.enemiesX, L.row1Y, L.enemiesW, plateH);
  part("dg-enemy", L.enemiesX + 22, L.row1Y + plateH / 2, 22, 22);
  const plateMidX = L.enemiesX + 40 + (L.enemiesW - 40) / 2;
  const enemies = text(
    plateMidX,
    L.row1Y + plateH / 2 - 6,
    22,
    "#f4ead8",
    0.5,
    0.5,
  );
  const enemiesLbl = text(
    plateMidX,
    L.row1Y + plateH / 2 + 13,
    12,
    "#cdbf9f",
    0.5,
    0.5,
  );
  enemiesLbl.setText("ENEMIES");

  // Wall / hero bars.
  const half = Math.floor((L.width - L.pad * 2 - 8) / 2);
  const makeBar = (
    x: number,
    w: number,
    fillPart: UiPartName,
    fallback: number,
    label: string,
    icon: UiPartName | null,
  ): Bar => {
    const y = L.barsY;
    const h = L.barH;
    frame("bar", x, y, w, h);
    const innerX = x + 8;
    const innerW = w - 16;
    const fy = y + 5;
    const fh = h - 10;
    const fill = hasUiPart(scene, fillPart)
      ? keep(
          scene.add
            .image(innerX, fy, uiPartKey(fillPart))
            .setOrigin(0, 0)
            .setDisplaySize(innerW, fh),
        )
      : keep(
          scene.add.rectangle(innerX, fy, innerW, fh, fallback).setOrigin(0, 0),
        );
    let lx = x + 12;
    if (icon) {
      part(icon, x + 14, y + h / 2, 12, 18);
      lx = x + 24;
    }
    text(lx, y + h / 2, 12, "#f4ead8", 0, 0.5).setText(label);
    const value = text(x + w - 12, y + h / 2, 15, "#fdf6e3", 1, 0.5);
    return { fill, innerX, innerW, value, lastW: -1, lastText: "" };
  };
  const wall = makeBar(L.pad, half, "da-fill-gold-hi", 0xc9a35a, "WALL", null);
  const hero = makeBar(
    L.pad + half + 8,
    half,
    "da-fill-red-hi",
    0xb91c1c,
    "HERO",
    "ed-heart",
  );

  // Night progress: [skull] killed [gem][track][gem] "17/29 spawned". The
  // track shows spawned in purple and, over it, enemies slain in red.
  const rowMidY = L.progressY + 7;
  part("dg-slain", L.pad + 8, rowMidY, 16, 16);
  const slainCount = text(L.pad + 22, rowMidY, 14, "#f4ead8", 0, 0.5);
  const progX = L.progX;
  const progW = L.progW;
  const progFillW = progW - 16;
  part("da-gem-gold", progX - 9, rowMidY, 10, 10);
  part("da-gem-gold", progX + progW + 9, rowMidY, 10, 10);
  frame("bar", progX, L.progressY, progW, 14);
  const spawnedWord = text(L.width - L.pad, rowMidY, 13, "#cdbf9f", 1, 0.5);
  spawnedWord.setText("spawned");
  const spawnedCount = text(
    L.width - L.pad - (spawnedWord.width || 56) - 5,
    rowMidY,
    14,
    "#fdf6e3",
    1,
    0.5,
  );
  const progFill = (
    key: UiPartName,
    fallback: number,
  ): Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle =>
    hasUiPart(scene, key)
      ? keep(
          scene.add
            .image(progX + 8, L.progressY + 4, uiPartKey(key))
            .setOrigin(0, 0)
            .setDisplaySize(progFillW, 6),
        )
      : keep(
          scene.add
            .rectangle(progX + 8, L.progressY + 4, progFillW, 6, fallback)
            .setOrigin(0, 0),
        );
  const spawnedFill = progFill("da-fill-purple-hi", 0x7c3aed);
  const slainFill = progFill("da-fill-red-hi", 0xb91c1c);

  /**
   * An empty fill is hidden rather than resized to 0 px (it keeps its last
   * width), so showing the HUD again must not blindly re-show the fills.
   */
  let hudShown = true;

  /** Resizing a fill is the expensive part; skip it when the width is unchanged. */
  const setFill = (b: Bar, ratio: number) => {
    const w = Math.round(b.innerW * ratio);
    if (w === b.lastW) return;
    b.lastW = w;
    b.fill.setVisible(hudShown && w > 0);
    if (w > 0) b.fill.setDisplaySize(w, b.fill.displayHeight);
  };

  const progShown = { spawned: -1, slain: -1 };
  /** Resize a progress fill only when its pixel width changed. */
  const setProgFill = (
    fill: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle,
    ratio: number,
    key: "spawned" | "slain",
  ) => {
    const w = Math.round(progFillW * ratio);
    if (w === progShown[key]) return;
    progShown[key] = w;
    fill.setVisible(hudShown && w > 0);
    if (w > 0) fill.setDisplaySize(w, 6);
  };
  /** Text last written per field (Phaser regenerates a text texture on setText). */
  const shown = {
    title: "",
    subtitle: "",
    enemies: "",
    spawned: "",
    slain: "",
  };

  const update = (s: DefenseTopHudState) => {
    if (s.title !== shown.title) {
      shown.title = s.title;
      title.setText(s.title);
    }
    if (s.subtitle !== shown.subtitle) {
      shown.subtitle = s.subtitle;
      subtitle.setText(s.subtitle);
    }
    const living = String(s.livingEnemies);
    if (living !== shown.enemies) {
      shown.enemies = living;
      enemies.setText(living);
    }
    const wallNow = Math.max(0, Math.floor(s.wallHp));
    const wallMax = Math.max(wallNow, Math.floor(s.wallHpMax));
    const wallLabel = `${wallNow}/${wallMax}`;
    if (wallLabel !== wall.lastText) {
      wall.lastText = wallLabel;
      wall.value.setText(wallLabel);
    }
    setFill(wall, barRatio(wallNow, wallMax));
    const hp = Math.max(0, Math.floor(s.playerHp));
    const heroLabel = `${hp}/${s.playerHpMax}${s.heroTag}`;
    if (heroLabel !== hero.lastText) {
      hero.lastText = heroLabel;
      hero.value.setText(heroLabel);
    }
    setFill(hero, barRatio(hp, s.playerHpMax));
    setProgFill(spawnedFill, barRatio(s.spawned, s.spawnTotal), "spawned");
    setProgFill(slainFill, barRatio(s.slain, s.spawnTotal), "slain");
    const slainLabel = formatCount(s.slain);
    if (slainLabel !== shown.slain) {
      shown.slain = slainLabel;
      slainCount.setText(slainLabel);
    }
    const spawnedLabel = formatSpawnProgress(s.spawned, s.spawnTotal);
    if (spawnedLabel !== shown.spawned) {
      shown.spawned = spawnedLabel;
      spawnedCount.setText(spawnedLabel);
    }
  };

  return {
    roots,
    layout: L,
    update,
    setVisible: (visible) => {
      hudShown = visible;
      for (const r of roots) {
        (r as unknown as Phaser.GameObjects.Components.Visible).setVisible?.(
          visible,
        );
      }
      if (!visible) return;
      // A never-updated fill (width -1) keeps its default full-width look.
      for (const b of [wall, hero]) if (b.lastW === 0) b.fill.setVisible(false);
      if (progShown.spawned === 0) spawnedFill.setVisible(false);
      if (progShown.slain === 0) slainFill.setVisible(false);
    },
  };
}

/** "Endless · Ghoul +1" → title "Endless", subtitle "Ghoul +1"; otherwise the fallback subtitle. */
export function splitHudHeader(
  header: string,
  fallbackSubtitle: string,
): { title: string; subtitle: string } {
  const i = header.indexOf(" · ");
  if (i < 0) return { title: header, subtitle: fallbackSubtitle };
  return { title: header.slice(0, i), subtitle: header.slice(i + 3) };
}
