import { createCanvas, loadImage } from "@napi-rs/canvas";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, it } from "vitest";
import { PVFX_TEXTURE } from "../../content/combatPvfxAssets";
import { ICE_FX_TEXTURE } from "../../content/iceFxAssets";
import { setShowHitboxes, setShowTouchInput } from "../../debug/DebugState";
import type { DefenseScene } from "../DefenseScene";
import {
  createDefenseSceneE2eHost,
  type DefenseSceneE2eHost,
} from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";
import type { HeadlessGame } from "../../test/scene/phaserHarness";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../../test/scene/townBoot";
import { startNightFromTown } from "../../test/scene/sceneFlow";

const repoRoot = process.cwd();
const OUT_DIR =
  process.env.IMPACT_CAPTURE_DIR ?? path.join(repoRoot, "captures/impact-dirs");
const CLIP = 140;
/** Contact-sheet zoom so the burst shape reads at a glance. */
const SHEET_ZOOM = Number(process.env.IMPACT_SHEET_ZOOM ?? 2);
const COOLDOWN_FRAMES = 150;
const MAX_CAPTURE_FRAMES = 240;

/** `IMPACT_CAPTURE_ANGLES=0,45,90` swaps the 4 named dirs for any angles. */
const ANGLE_DEGREES = process.env.IMPACT_CAPTURE_ANGLES
  ? process.env.IMPACT_CAPTURE_ANGLES.split(",").map(Number)
  : null;

const DIRECTIONS = ANGLE_DEGREES
  ? ANGLE_DEGREES.map((deg) => {
      const rad = (deg * Math.PI) / 180;
      return {
        name: `${deg}deg`,
        x: Math.cos(rad) * 170,
        y: Math.sin(rad) * 170,
      };
    })
  : [
      { name: "right", x: 170, y: 0 },
      { name: "left", x: -170, y: 0 },
      { name: "up", x: 0, y: -170 },
      { name: "down", x: 0, y: 170 },
    ];

const ALL_SPELLS = [
  { id: "fire_bolt", label: "fire_bolt", impact: PVFX_TEXTURE.fireballImpact },
  {
    id: "shadow_bolt",
    label: "shadow_bolt",
    impact: PVFX_TEXTURE.shadowBoltImpact,
  },
  {
    id: "lightning_bolt",
    label: "lightning_bolt",
    impact: PVFX_TEXTURE.lightningImpact,
  },
  { id: "ice_bolt", label: "ice_bolt", impact: ICE_FX_TEXTURE.boltHit },
] as const;

/** `IMPACT_CAPTURE_SPELLS=fire_bolt` limits the run to the named spells. */
const SPELLS = process.env.IMPACT_CAPTURE_SPELLS
  ? ALL_SPELLS.filter((s) =>
      process.env.IMPACT_CAPTURE_SPELLS!.split(",").includes(s.id),
    )
  : [...ALL_SPELLS];

type Spell = (typeof ALL_SPELLS)[number];
type Direction = (typeof DIRECTIONS)[number];

type CaptureCtx = {
  h: () => HeadlessGame;
  defense: DefenseScene;
  e2e: DefenseSceneE2eHost;
};

async function cropClip(png: Buffer, cx: number, cy: number): Promise<Buffer> {
  const full = await loadImage(png);
  const half = CLIP / 2;
  const x = Math.max(0, Math.round(cx - half));
  const y = Math.max(0, Math.round(cy - half));
  const w = Math.min(CLIP, full.width - x);
  const h = Math.min(CLIP, full.height - y);
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(full, x, y, w, h, 0, 0, w, h);
  return canvas.toBuffer("image/png");
}

/** Contact sheet: one row per direction, one column per animation frame. */
async function buildSheet(
  rows: Array<{ dir: string; clips: Buffer[] }>,
  label: string,
): Promise<Buffer> {
  const pad = 6;
  const labelH = 26;
  const cols = Math.max(1, ...rows.map((r) => r.clips.length));
  const images = await Promise.all(
    rows.flatMap((r) => r.clips.map((b) => loadImage(b))),
  );
  const cellW = (images[0]?.width ?? CLIP) * SHEET_ZOOM;
  const cellH = (images[0]?.height ?? CLIP) * SHEET_ZOOM;
  const width = cols * (cellW + pad) + pad;
  const height = labelH + rows.length * (cellH + pad + 14) + pad;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#121018";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#d8cce8";
  ctx.font = "14px monospace";
  ctx.fillText(label, pad, 18);
  let k = 0;
  rows.forEach((row, r) => {
    const rowY = labelH + r * (cellH + pad + 14);
    row.clips.forEach((_, c) => {
      const image = images[k++]!;
      const dx = pad + c * (cellW + pad);
      ctx.drawImage(image, dx, rowY, cellW, cellH);
      if (r === 0) {
        ctx.fillStyle = "#9a90b0";
        ctx.font = "11px monospace";
        ctx.fillText(`f${c}`, dx, rowY + cellH + 12);
      }
    });
    ctx.fillStyle = "#9a90b0";
    ctx.font = "11px monospace";
    ctx.fillText(row.dir, pad, rowY + cellH + 12);
  });
  return canvas.toBuffer("image/png");
}

/**
 * Animation frame index of the impact sprite in the scene display tree
 * (containers included), or -1 when the impact is not on screen.
 */
function impactFrameIndex(scene: DefenseScene, key: string): number {
  const walk = (objects: readonly unknown[]): number => {
    for (const object of objects) {
      const node = object as {
        texture?: { key?: string };
        list?: unknown[];
        anims?: { currentFrame?: { index?: number } };
      };
      if (node.texture?.key === key) {
        return node.anims?.currentFrame?.index ?? 0;
      }
      if (Array.isArray(node.list)) {
        const hit = walk(node.list);
        if (hit >= 0) return hit;
      }
    }
    return -1;
  };
  return walk(scene.children.list);
}

/** Cast one spell at one enemy and keep one clip per impact animation frame. */
async function captureDirection(
  ctx: CaptureCtx,
  spell: Spell,
  dir: Direction,
): Promise<Buffer[]> {
  const { h, defense, e2e } = ctx;
  e2e.killAllEnemies();
  h().step(2);
  const player = e2e.playerPosition();
  defense.spawnEnemyAt(
    player.x + dir.x,
    player.y + dir.y,
    undefined,
    "grunt",
    999,
  );
  h().step(6);
  // Let any spell cooldown from the previous cast run out.
  h().step(COOLDOWN_FRAMES);
  defense.onSpellCastRequest(spell.id);

  const clips: Buffer[] = [];
  const seen = new Set<number>();
  let center: { x: number; y: number } | null = null;
  for (let f = 0; f < MAX_CAPTURE_FRAMES; f += 1) {
    const png = h().renderPng();
    const frameIndex = impactFrameIndex(defense, spell.impact);
    if (frameIndex < 0) {
      if (clips.length > 0) break;
      continue;
    }
    if (!center) {
      const enemy = e2e.livingEnemyPositions()[0];
      center = e2e.worldPointToScreen(
        enemy?.x ?? player.x + dir.x,
        enemy?.y ?? player.y + dir.y,
      );
    }
    if (seen.has(frameIndex)) continue;
    seen.add(frameIndex);
    clips.push(await cropClip(png, center.x, center.y));
  }
  return clips;
}

/** Capture all 4 directions of one spell, write the frames and the sheet. */
async function captureSpell(
  ctx: CaptureCtx,
  spell: Spell,
  manifest: Record<string, Record<string, string[]>>,
): Promise<void> {
  const rows: Array<{ dir: string; clips: Buffer[] }> = [];
  manifest[spell.label] = {};
  for (const dir of DIRECTIONS) {
    const clips = await captureDirection(ctx, spell, dir);
    const names = clips.map((clip, i) => {
      const name = `${spell.label}-${dir.name}-f${String(i).padStart(2, "0")}.png`;
      writeFileSync(path.join(OUT_DIR, name), clip);
      return name;
    });
    manifest[spell.label]![dir.name] = names;
    rows.push({ dir: dir.name, clips });
    console.log(`captured ${spell.label} ${dir.name}: ${clips.length} frames`);
  }
  const sheet = await buildSheet(
    rows,
    `${spell.label} impact — ${DIRECTIONS.length} travel directions, one row per direction (Defense canvas clip, ${CLIP} px)`,
  );
  writeFileSync(path.join(OUT_DIR, `${spell.label}-sheet.png`), sheet);
}

describe.skipIf(!process.env.IMPACT_DIRECTIONS_CAPTURE)(
  "impact direction capture",
  () => {
    let boot: TownBoot;
    let defense: DefenseScene;
    let e2e: DefenseSceneE2eHost;
    const h = () => boot.h;

    beforeAll(async () => {
      registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
      seedMathRandom(42);
      boot = await bootToTown();
      defense = await startNightFromTown(boot.h, boot.town);
      e2e = defense.e2e as DefenseSceneE2eHost;
      await h().stepUntil(
        () =>
          defense.textures.exists(PVFX_TEXTURE.fireballImpact) &&
          defense.textures.exists(PVFX_TEXTURE.shadowBoltImpact) &&
          defense.textures.exists(PVFX_TEXTURE.lightningImpact) &&
          defense.textures.exists(ICE_FX_TEXTURE.boltHit),
        { timeoutMs: 30_000 },
      );
      defense.registry.set("e2eGodMode", true);
      defense.run.spawnPlanComplete = false;
      defense.run.autoAttackEnabled = false;
      setShowHitboxes(defense.registry, false);
      setShowTouchInput(defense.registry, false);
      defense.e2eSetHudChromeVisible(false);
      e2e.setPlayerPosition(0, 0);
      e2e.centerCameraOn(0, 0);
      h().step(8);
    });

    afterAll(async () => {
      await boot?.teardown();
      registerDefenseSceneE2eHostFactory(null);
    });

    it("captures impact frames for 4 spells x 4 directions", async () => {
      mkdirSync(OUT_DIR, { recursive: true });
      const manifest: Record<string, Record<string, string[]>> = {};
      const ctx: CaptureCtx = { h, defense, e2e };
      for (const spell of SPELLS) {
        await captureSpell(ctx, spell, manifest);
      }
      writeFileSync(
        path.join(OUT_DIR, "manifest.json"),
        JSON.stringify(manifest, null, 2),
      );
    }, 300_000);
  },
);
