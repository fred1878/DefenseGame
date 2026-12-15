#!/usr/bin/env node
/**
 * Build frame-by-frame videos from the impact-direction capture frames.
 *
 *   IMPACT_DIRECTIONS_CAPTURE=1 npx vitest run src/scenes/defense/impactDirections.scene.test.ts
 *   node scripts/capture/impact-directions-video.mjs
 *
 * One video per spell: a 2x2 grid (right, left, up, down) that holds every
 * impact animation frame for 1/6 s, then holds the last frame for 1 s.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";

const repoRoot = process.cwd();
const DIR =
  process.env.IMPACT_CAPTURE_DIR ?? path.join(repoRoot, "captures/impact-dirs");
const FFMPEG =
  process.env.FFMPEG ??
  path.join(os.homedir(), ".cache/ms-playwright/ffmpeg-1013/ffmpeg-linux");
const FPS = 6;
const HOLD_FRAMES = FPS;
const ZOOM = 2;
const ORDER = ["right", "left", "up", "down"];
const LABEL_H = 22;
const PAD = 4;

// Plain Node has no system fonts: register the game's pixel font for labels.
GlobalFonts.registerFromPath(
  path.join(repoRoot, "public/fonts/pixelify-sans/PixelifySans-Variable.ttf"),
  "Pixelify",
);

const manifest = JSON.parse(
  readFileSync(path.join(DIR, "manifest.json"), "utf8"),
);
const workDir = path.join(DIR, "_video");
rmSync(workDir, { recursive: true, force: true });
mkdirSync(workDir, { recursive: true });

for (const [spell, dirs] of Object.entries(manifest)) {
  const maxFrames = Math.max(...ORDER.map((d) => dirs[d]?.length ?? 0));
  const cellW = 140 * ZOOM;
  const cellH = 140 * ZOOM;
  const width = 2 * (cellW + PAD) + PAD;
  const height = 2 * (cellH + LABEL_H + PAD) + PAD;
  const images = {};
  for (const dir of ORDER) {
    images[dir] = await Promise.all(
      (dirs[dir] ?? []).map((name) => loadImage(path.join(DIR, name))),
    );
  }

  const jpegs = [];
  const total = maxFrames + HOLD_FRAMES;
  for (let i = 0; i < total; i += 1) {
    const frame = Math.min(i, maxFrames - 1);
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#121018";
    ctx.fillRect(0, 0, width, height);
    ORDER.forEach((dir, k) => {
      const col = k % 2;
      const row = Math.floor(k / 2);
      const x = PAD + col * (cellW + PAD);
      const y = PAD + row * (cellH + LABEL_H + PAD);
      const list = images[dir];
      const image = list[Math.min(frame, list.length - 1)];
      if (image) ctx.drawImage(image, x, y + LABEL_H, cellW, cellH);
      ctx.fillStyle = "#d8cce8";
      ctx.font = "18px Pixelify";
      ctx.fillText(`${dir}  f${frame}`, x + 2, y + 18);
    });
    jpegs.push(canvas.toBuffer("image/jpeg", 92));
  }

  const out = path.join(DIR, `${spell}-frames.webm`);
  // The bundled ffmpeg only decodes MJPEG, so feed JPEG frames on a pipe.
  execFileSync(
    FFMPEG,
    [
      "-y",
      "-f",
      "image2pipe",
      "-c:v",
      "mjpeg",
      "-r",
      String(FPS),
      "-i",
      "pipe:0",
      "-c:v",
      "libvpx-vp9",
      "-pix_fmt",
      "yuv420p",
      "-b:v",
      "1200k",
      "-an",
      out,
    ],
    { input: Buffer.concat(jpegs), stdio: ["pipe", "ignore", "ignore"] },
  );
  console.log(`${spell}: ${maxFrames} frames -> ${out}`);
}

rmSync(workDir, { recursive: true, force: true });
