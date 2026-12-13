import { createCanvas, loadImage } from "@napi-rs/canvas";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, it } from "vitest";
import { PVFX_TEXTURE } from "../../content/combatPvfxAssets";
import { SPELL_BAR } from "../../config";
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

const MEDIA_DIR =
  process.env.SHADOW_BOLT_PLAYTEST_OUT_DIR ?? "/opt/cursor/artifacts";
const DATE_TAG = "2026-12-10";
const VERSION = process.env.SHADOW_BOLT_PLAYTEST_VERSION ?? "v1";
const CLIP = 220;
const CAPTURE_FRAMES = 36;
const FRAME_STRIDE = 3;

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

async function buildPlaytestSheet(clips: Buffer[]): Promise<Buffer> {
  const pad = 4;
  const labelH = 28;
  const cols = 6;
  const rows = Math.ceil(clips.length / cols);
  const images = await Promise.all(clips.map((b) => loadImage(b)));
  const cellW = images[0]!.width;
  const cellH = images[0]!.height;
  const rowW = cols * (cellW + pad) + pad;
  const rowH = rows * (labelH + cellH + pad) + pad + 18;
  const canvas = createCanvas(rowW, rowH);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#121018";
  ctx.fillRect(0, 0, rowW, rowH);
  ctx.fillStyle = "#d8cce8";
  ctx.font = "13px monospace";
  ctx.fillText(
    `shadow_bolt cast — flight to impact on grunt (origin/main #719 head pin)`,
    pad,
    16,
  );
  for (let i = 0; i < images.length; i += 1) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const dx = pad + col * (cellW + pad);
    const dy = 18 + pad + row * (labelH + cellH + pad);
    ctx.drawImage(images[i]!, dx, dy + labelH, cellW, cellH);
    ctx.fillStyle = "#9a90b0";
    ctx.font = "11px monospace";
    ctx.fillText(`t${i * FRAME_STRIDE}`, dx, dy + 14);
  }
  return canvas.toBuffer("image/png");
}

/** Full cast clip for Peter review (headless Defense; lean install). */
describe.skipIf(!process.env.SHADOW_BOLT_PLAYTEST_CAPTURE)(
  "shadow bolt playtest capture",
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
      const slots = Array.from(
        { length: SPELL_BAR.slotCount },
        () => "",
      ) as string[];
      slots[0] = "shadow_bolt";
      defense.run.save.spellBar.slots = slots;
      defense.run.save.spellBar.autoCastSpellIds = [];
      e2e.setPlayerPosition(0, 0);
      e2e.centerCameraOn(0, 0);
      defense.spawnEnemyAt(150, 0, undefined, "grunt", 80);
      const enemy = defense.run.enemies.find((e) => e.damageable.alive);
      if (enemy) {
        defense.run.targeting.setFocusEnemy(enemy.id);
        defense.run.player.faceToward(enemy.sprite.x, enemy.sprite.y);
      }
      h().step(6);
    });

    afterAll(async () => {
      await boot?.teardown();
      registerDefenseSceneE2eHostFactory(null);
    });

    it("writes a contact sheet of the live cast", async () => {
      const aim = e2e.worldPointToScreen(105, 0);
      e2e.castSpellSlot(0);
      const clips: Buffer[] = [];
      const enemy = defense.run.enemies.find((e) => e.damageable.alive);
      for (let i = 0; i < CAPTURE_FRAMES; i += 1) {
        if (enemy?.damageable.alive && i >= 8) {
          enemy.sprite.y += 2.5;
        }
        h().step(FRAME_STRIDE);
        clips.push(await cropClip(h().renderPng(), aim.x, aim.y));
      }

      mkdirSync(MEDIA_DIR, { recursive: true });
      const out = path.join(
        MEDIA_DIR,
        `shadow-bolt-playtest-main-${DATE_TAG}-${VERSION}.png`,
      );
      writeFileSync(out, await buildPlaytestSheet(clips));
      console.log(JSON.stringify({ playtestOut: out }));
    });
  },
);
