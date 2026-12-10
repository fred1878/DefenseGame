import { createCanvas, loadImage } from "@napi-rs/canvas";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, it } from "vitest";
import { PVFX_TEXTURE } from "../../content/combatPvfxAssets";
import { setShowHitboxes, setShowTouchInput } from "../../debug/DebugState";
import type { DefenseScene } from "../DefenseScene";
import {
  createDefenseSceneE2eHost,
  type DefenseSceneE2eHost,
} from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../../test/scene/townBoot";
import { startNightFromTown } from "../../test/scene/sceneFlow";

const REVIEW_DIR = "/opt/cursor/artifacts/review";
const DATE_TAG = "2026-12-10";
const VERSION = process.env.SHADOW_BOLT_FRAMES_VERSION ?? "v1";
const CLIP = 200;
const FLIGHT_FRAMES = 8;
const IMPACT_FRAMES = 10;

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

async function buildContactSheet(
  clips: Buffer[],
  label: string,
): Promise<Buffer> {
  const pad = 6;
  const labelH = 22;
  const images = await Promise.all(clips.map((b) => loadImage(b)));
  const cellW = images[0]!.width;
  const cellH = images[0]!.height;
  const rowW = clips.length * (cellW + pad) + pad;
  const rowH = labelH + cellH + pad * 2 + 14;
  const canvas = createCanvas(rowW, rowH);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#121018";
  ctx.fillRect(0, 0, rowW, rowH);
  ctx.fillStyle = "#d8cce8";
  ctx.font = "13px monospace";
  ctx.fillText(label, pad, 16);
  for (let i = 0; i < images.length; i += 1) {
    const dx = pad + i * (cellW + pad);
    const dy = labelH + pad;
    ctx.drawImage(images[i]!, dx, dy, cellW, cellH);
    ctx.fillStyle = "#9a90b0";
    ctx.font = "11px monospace";
    ctx.fillText(`f${i}`, dx, dy + cellH + 12);
  }
  return canvas.toBuffer("image/png");
}

/** Headless Defense renders — same VFX path as live play; run via capture script. */
describe.skipIf(!process.env.SHADOW_BOLT_INGAME_CAPTURE)(
  "shadow bolt ingame frame capture",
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
          defense.textures.exists(PVFX_TEXTURE.shadowBoltFlight) &&
          defense.textures.exists(PVFX_TEXTURE.shadowBoltImpact),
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

    it("writes flight and impact contact sheets", async () => {
      const screen = e2e.worldPointToScreen(0, 0);
      const flightClips: Buffer[] = [];
      for (let f = 0; f < FLIGHT_FRAMES; f += 1) {
        e2e.previewShadowBoltFx("flight", f);
        h().step(4);
        flightClips.push(await cropClip(h().renderPng(), screen.x, screen.y));
      }
      const impactClips: Buffer[] = [];
      for (let f = 0; f < IMPACT_FRAMES; f += 1) {
        e2e.previewShadowBoltFx("impact", f);
        h().step(4);
        impactClips.push(await cropClip(h().renderPng(), screen.x, screen.y));
      }

      mkdirSync(REVIEW_DIR, { recursive: true });
      const flightOut = path.join(
        REVIEW_DIR,
        `shadow-bolt-ingame-flight-frames-${DATE_TAG}-${VERSION}.png`,
      );
      const impactOut = path.join(
        REVIEW_DIR,
        `shadow-bolt-ingame-impact-frames-${DATE_TAG}-${VERSION}.png`,
      );
      writeFileSync(
        flightOut,
        await buildContactSheet(
          flightClips,
          "shadow_bolt flight — Defense canvas clip per frame (player centre, east)",
        ),
      );
      writeFileSync(
        impactOut,
        await buildContactSheet(
          impactClips,
          "shadow_bolt impact — Defense canvas clip per frame (player centre, east)",
        ),
      );
      console.log(JSON.stringify({ flightOut, impactOut }));
    });
  },
);
