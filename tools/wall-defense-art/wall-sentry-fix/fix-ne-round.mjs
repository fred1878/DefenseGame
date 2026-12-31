import fs from 'node:fs';
import path from 'node:path';
import { decodePng, encodePng } from './png-lib.mjs';

// Repair a PixelLab diagonal fire round while keeping its body motion.
// Takes the raw NE fire frames from round ne-test and:
//   1. Keeps the PixelLab torso, arms and legs at x <= 18.
//   2. Replaces x >= 19 with the rest-pose NE crossbow pixels (the PixelLab
//      longbow there aims east and later frames keep the wrong bow shape).
//   3. Removes stray warm (brown) pixels outside the rest silhouette on the left.
//   4. Reattaches the rest helmet plume (frames 3..8 lose it and get 2 px shorter).
//   5. Overlays the approved NE diagonal flash pixels for frames 1..6.
// Frames 7 and 8 get no flash; frame 8 body already returns close to rest.
// Frame 0 is the untouched rest still (the PixelLab echo frame).
// Writes to a NEW folder and refuses to overwrite it.
const RAW_DIR = 'outputs/wall-sentry-8dir-raw/rounds/ne-test/tier2plus/north-east/fire';
const REST_FILE = 'outputs/wall-sentry-final/tier2plus/rotations/03_north-east.png';
const OUT_DIR = 'outputs/wall-sentry-fix/rounds/ne-test-fix';

if (fs.existsSync(OUT_DIR)) throw new Error(`refusing to overwrite: ${OUT_DIR} already exists`);

const rest = decodePng(fs.readFileSync(REST_FILE));
const raw = [];
for (let k = 0; k <= 8; k++) raw.push(decodePng(fs.readFileSync(path.join(RAW_DIR, `frame_0${k}.png`))));
for (let i = 0; i < rest.data.length; i++) {
  if (rest.data[i] !== raw[0].data[i]) throw new Error('frame_00 is not the rest still; aborting');
}

const WHITE = [252, 253, 252, 255];
// Rest helmet plume pixels: [x, y, rgba] in the rest pose.
const REST_HEAD_LEFT = 11;
const PLUME = [
  [10, 4, [252, 253, 252, 255]],
  [9, 5, [101, 59, 40, 255]],
  [10, 5, [252, 253, 252, 255]],
  [9, 6, [101, 59, 40, 255]],
  [10, 6, [155, 107, 75, 255]],
];
// Same flash pixel sets as the approved synthetic NE fire clip.
const FLASH = {
  1: [[24, 12]],
  2: [[23, 11], [25, 11], [24, 12], [25, 13]],
  3: [[24, 9], [26, 9], [23, 10], [25, 10], [22, 11], [24, 11], [26, 11], [23, 12], [25, 12], [22, 13], [24, 13]],
  4: [[22, 10], [24, 10], [21, 11], [23, 11], [22, 12], [24, 12], [21, 13], [23, 13]],
  5: [[21, 11], [23, 11], [22, 12], [21, 13], [23, 13]],
  6: [[23, 12]],
};

const px = (img, x, y) => {
  const i = (y * img.w + x) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
};
const setpx = (img, x, y, c) => {
  const i = (y * img.w + x) * 4;
  img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = c[3] ?? 255;
};

function stats(img) {
  const colors = new Set();
  let opaque = 0, minX = 99, minY = 99, maxX = -1, maxY = -1, bright = 0;
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const c = px(img, x, y);
      if (c[3] < 128) continue;
      opaque++;
      colors.add(`${c[0]},${c[1]},${c[2]}`);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      if (Math.min(c[0], c[1], c[2]) > 170) bright++;
    }
  }
  return { opaque, colors: colors.size, bbox: `${maxX - minX + 1}x${maxY - minY + 1} @(${minX},${minY})`, bright };
}
function diff(a, b) {
  let n = 0;
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const p = px(a, x, y), q = px(b, x, y);
      if (p[3] < 128 && q[3] < 128) continue;
      if (p[3] < 128 || q[3] < 128) { n++; continue; }
      if (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) > 24) n++;
    }
  }
  return n;
}

const frames = [rest];
const removed = {};
for (let k = 1; k <= 8; k++) {
  const img = { w: raw[k].w, h: raw[k].h, data: Buffer.from(raw[k].data) };
  // 1+2. Right zone becomes the rest-pose NE crossbow and silhouette.
  for (let y = 0; y < 32; y++) {
    for (let x = 19; x < 32; x++) setpx(img, x, y, px(rest, x, y));
  }
  // 3. Drop stray warm pixels left of the body (not in rest pose).
  const gone = [];
  for (let y = 0; y <= 18; y++) {
    for (let x = 0; x <= 9; x++) {
      const c = px(img, x, y);
      const rc = px(rest, x, y);
      // Only warm pixels that are NOT part of the rest silhouette (the rest
      // helmet feather is warm and must stay).
      if (c[3] >= 128 && c[0] > c[2] + 12 && rc[3] < 128) {
        setpx(img, x, y, [0, 0, 0, 0]);
        gone.push(`${x},${y}`);
      }
    }
  }
  removed[k] = gone;
  // 4. Reattach the rest helmet plume, shifted to the frame's helmet left edge.
  {
    // Clear native bright plume bits in the plume zone (x 8..11, y 3..6).
    for (let y = 3; y <= 6; y++) {
      for (let x = 8; x <= 11; x++) {
        const c = px(img, x, y);
        if (c[3] >= 128 && Math.min(c[0], c[1], c[2]) > 170) setpx(img, x, y, [0, 0, 0, 0]);
      }
    }
    // Helmet left edge: first opaque non-warm, non-bright pixel in rows 5..7.
    let headLeft = -1;
    for (let y = 5; y <= 7 && headLeft < 0; y++) {
      for (let x = 8; x <= 16; x++) {
        const c = px(img, x, y);
        if (c[3] >= 128 && c[0] <= c[2] + 12 && Math.min(c[0], c[1], c[2]) <= 170) { headLeft = x; break; }
      }
    }
    const dx = headLeft - REST_HEAD_LEFT;
    for (const [ox, oy, col] of PLUME) setpx(img, ox + dx, oy, col);
  }
  // 5. NE diagonal flash.
  for (const [fx, fy] of FLASH[k] || []) setpx(img, fx, fy, WHITE);
  frames.push(img);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
frames.forEach((img, k) => {
  fs.writeFileSync(path.join(OUT_DIR, `frame_0${k}.png`), encodePng(img.w, img.h, img.data));
});
fs.writeFileSync(path.join(OUT_DIR, 'fix.json'), JSON.stringify({
  sourceRound: 'ne-test',
  sourceDir: RAW_DIR,
  restStill: REST_FILE,
  rules: {
    bodyKeep: 'x <= 18 from PixelLab raw frames',
    rightZone: 'x >= 19 replaced with rest-pose crossbow pixels',
    leftStray: 'warm pixels (R > B+12) at x <= 9, y <= 18 removed',
    plume: 'rest plume reattached for frames 1..8 at helmet left edge',
    flash: FLASH,
  },
  removedLeftPixels: removed,
}, null, 2));

console.log('k : stats | diff vs prev | diff vs rest');
frames.forEach((img, k) => {
  console.log(
    `f${k}: ${JSON.stringify(stats(img))} | prev=${k ? diff(img, frames[k - 1]) : 0} | rest=${diff(img, rest)}` +
    (removed[k] && removed[k].length ? ` | removedLeft=${removed[k].join(' ')}` : ''),
  );
});
console.log(`wrote ${frames.length} frames -> ${OUT_DIR}`);
