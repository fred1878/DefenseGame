import fs from 'node:fs';
import path from 'node:path';
import { decodePng, encodePng } from './png-lib.mjs';

// Repair a PixelLab east/west fire clip while keeping its body motion:
//   1. Measure the raw upper-body offset and move rows 0..23 back so the
//      body sits on the rest position (feet rows 24..31 stay planted).
//   2. Replace the longbow/drift zone with the rest-pose crossbow pixels.
//   3. Remove raw bright flash pixels that have no rest bright pixel nearby.
//   4. Remove detached specks.
//   5. Overlay approved east/west flash pixels for frames 1..6.
// Frame 0 is the untouched rest still. Writes to a NEW folder and refuses to
// overwrite it.
//
// Usage:
//   node fix-ew-round.mjs <east|west> [tier1|tier2plus]
// Default tier is tier2plus.
const key = process.argv[2];
const tier = process.argv[3] || 'tier2plus';
if (!['east', 'west'].includes(key) || !['tier1', 'tier2plus'].includes(tier)) {
  throw new Error('usage: node fix-ew-round.mjs <east|west> [tier1|tier2plus]');
}

const DIR_NAME = { east: 'east', west: 'west' };
const REST_IDX = { east: '02', west: '06' };
const RAW_ROOT = 'outputs/wall-sentry-8dir-raw';
const FINAL_ROOT = 'outputs/wall-sentry-final';
const OUT_SUFFIX = process.env.WALL_FIX_SUFFIX || '';

const BASE = {
  tier2plus: {
    east: {
      weaponZone: (x) => x >= 18,
      bodyNonWeapon: (x) => x <= 17,
      anchor: [24, 19],
    },
    west: {
      weaponZone: (x) => x <= 15,
      bodyNonWeapon: (x) => x >= 16,
      anchor: [9, 18],
    },
  },
  tier1: {
    east: {
      weaponZone: (x) => x >= 19,
      bodyNonWeapon: (x) => x <= 18,
      anchor: [24, 18],
    },
    west: {
      weaponZone: (x) => x <= 14,
      bodyNonWeapon: (x) => x >= 15,
      anchor: [8, 18],
    },
  },
};

// Flash burst growth in front of the rest crossbow tip, frames 1..6.
const FLASH_OFFSETS = {
  1: [[1, 0]],
  2: [
    [1, 0],
    [2, -1],
    [2, 0],
    [2, 1],
    [1, -1],
    [1, 1],
  ],
  3: [
    [1, 0],
    [2, -1],
    [2, 0],
    [2, 1],
    [3, -2],
    [3, -1],
    [3, 0],
    [3, 1],
    [3, 2],
    [4, 0],
  ],
  4: [
    [1, 0],
    [2, -1],
    [2, 0],
    [2, 1],
    [3, 0],
  ],
  5: [
    [1, 0],
    [2, -1],
    [2, 0],
  ],
  6: [[1, 0]],
};

const cfg = BASE[tier][key];
const dir = DIR_NAME[key];
const step = key === 'east' ? 1 : -1;
const RAW_DIR = `${RAW_ROOT}/${tier}/${dir}/fire`;
const REST_FILE = `${FINAL_ROOT}/${tier}/rotations/${REST_IDX[key]}_${dir}.png`;
const OUT_DIR = `outputs/wall-sentry-fix/rounds/ew-${tier}-${key}-fix${OUT_SUFFIX}`;
if (fs.existsSync(OUT_DIR)) throw new Error(`refusing to overwrite: ${OUT_DIR} already exists`);

const flash = {};
for (const [k, offsets] of Object.entries(FLASH_OFFSETS)) {
  flash[k] = offsets.map(([dx, dy]) => [
    cfg.anchor[0] + step * dx,
    cfg.anchor[1] + dy,
  ]);
}

const rest = decodePng(fs.readFileSync(REST_FILE));
const raw = [];
for (let k = 0; k <= 8; k++) raw.push(decodePng(fs.readFileSync(path.join(RAW_DIR, `frame_0${k}.png`))));
for (let i = 0; i < rest.data.length; i++) {
  if (rest.data[i] !== raw[0].data[i]) throw new Error('frame_00 is not the rest still; aborting');
}

const WHITE = [252, 253, 252, 255];
const px = (img, x, y) => {
  if (x < 0 || y < 0 || x >= 32 || y >= 32) return [0, 0, 0, 0];
  const i = (y * 32 + x) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
};
const setpx = (img, x, y, c) => {
  if (x < 0 || y < 0 || x >= 32 || y >= 32) return;
  const i = (y * 32 + x) * 4;
  img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = c[3] ?? 255;
};
const opaque = (img, x, y) => px(img, x, y)[3] >= 128;
const isBright = (c) => c[3] >= 128 && Math.min(c[0], c[1], c[2]) > 200;

const restBright = [];
for (let y = 0; y < 32; y++) {
  for (let x = 0; x < 32; x++) if (isBright(px(rest, x, y))) restBright.push([x, y]);
}

function measureOffset(img) {
  let best = { ox: 0, oy: 0, score: -1 };
  for (let oy = -4; oy <= 4; oy++) {
    for (let ox = -4; ox <= 4; ox++) {
      let inter = 0, uni = 0;
      for (let y = 4; y <= 19; y++) {
        for (let x = 0; x < 32; x++) {
          if (!cfg.bodyNonWeapon(x, y)) continue;
          const a = opaque(img, x - ox, y - oy);
          const r = opaque(rest, x, y);
          if (a && r) inter++;
          if (a || r) uni++;
        }
      }
      const score = uni ? inter / uni : 0;
      if (score > best.score + 1e-9) best = { ox, oy, score: +score.toFixed(3) };
    }
  }
  return best;
}

function stats(img) {
  const colors = new Set();
  let opaqueN = 0, minX = 99, minY = 99, maxX = -1, maxY = -1, bright = 0;
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const c = px(img, x, y);
      if (c[3] < 128) continue;
      opaqueN++;
      colors.add(`${c[0]},${c[1]},${c[2]}`);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      if (Math.min(c[0], c[1], c[2]) > 170) bright++;
    }
  }
  return { opaque: opaqueN, colors: colors.size, bbox: `${maxX - minX + 1}x${maxY - minY + 1} @(${minX},${minY})`, bright };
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

const restMinY = (() => {
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) if (opaque(rest, x, y)) return y;
  }
  return 0;
})();

const frames = [rest];
const meta = [];
for (let k = 1; k <= 8; k++) {
  const src = raw[k];
  const off = measureOffset(src);
  // 1. Align the upper body (rows 0..23) back to rest; feet rows stay raw.
  // Pixels above the rest silhouette's top row are dropped (the raw head can
  // gain 1 px of height, which would break the 24x24 silhouette limit).
  const img = { w: 32, h: 32, data: Buffer.alloc(32 * 32 * 4) };
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const c = y > 23 || y >= restMinY ? (y <= 23 ? px(src, x - off.ox, y - off.oy) : px(src, x, y)) : [0, 0, 0, 0];
      setpx(img, x, y, c);
    }
  }
  // 2. Cleanse raw flash: bright pixels with no rest bright pixel within ~1.5 px
  // become the rest pixel at that spot (drops the longbow arrow and stray dots).
  let cleansed = 0;
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const c = px(img, x, y);
      if (!isBright(c)) continue;
      let near = false;
      for (const [bx, by] of restBright) {
        if ((bx - x) ** 2 + (by - y) ** 2 <= 2.5) { near = true; break; }
      }
      if (!near) { setpx(img, x, y, px(rest, x, y)); cleansed++; }
    }
  }
  // 3. Longbow/drift zone comes from the rest still (aim stays horizontal).
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      if (cfg.weaponZone(x, y)) setpx(img, x, y, px(rest, x, y));
    }
  }
  // 4. Drop tiny detached specks (raw leftover dots that are not part of the
  // body). Keep the largest component; flash is added afterwards.
  {
    const seen = new Uint8Array(1024);
    const comps = [];
    for (let i = 0; i < 1024; i++) {
      if (seen[i] || !opaque(img, i % 32, (i / 32) | 0)) continue;
      const cells = [];
      const stack = [i];
      seen[i] = 1;
      while (stack.length) {
        const q = stack.pop();
        cells.push(q);
        const x = q % 32, y = (q / 32) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= 32 || ny >= 32) continue;
          const ni = ny * 32 + nx;
          if (!seen[ni] && opaque(img, nx, ny)) { seen[ni] = 1; stack.push(ni); }
        }
      }
      comps.push(cells);
    }
    comps.sort((a, b) => b.length - a.length);
    for (let c = 1; c < comps.length; c++) {
      if (comps[c].length < 8) {
        for (const q of comps[c]) setpx(img, q % 32, (q / 32) | 0, [0, 0, 0, 0]);
      }
    }
  }
  // 5. Approved east/west flash overlay.
  for (const [fx, fy] of flash[k] || []) setpx(img, fx, fy, WHITE);
  frames.push(img);
  meta.push({ k, offset: off, cleansed });
}

fs.mkdirSync(OUT_DIR, { recursive: true });
frames.forEach((img, k) => {
  fs.writeFileSync(path.join(OUT_DIR, `frame_0${k}.png`), encodePng(img.w, img.h, img.data));
});
fs.writeFileSync(path.join(OUT_DIR, 'fix.json'), JSON.stringify({
  tier,
  direction: dir,
  sourceDir: RAW_DIR,
  restStill: REST_FILE,
  rules: {
    align: 'upper body rows 0..23 shifted by measured offset; feet rows 24..31 stay raw',
    weaponZone: cfg.weaponZone.toString(),
    flashAnchor: cfg.anchor,
    flash,
  },
  frames: meta,
}, null, 2));

console.log(`${tier} ${key} (${dir}):`);
console.log('k : offset | stats | diff vs prev | diff vs rest');
frames.forEach((img, k) => {
  const m = meta[k - 1];
  console.log(
    `f${k}: ${m ? `o=(${m.offset.ox},${m.offset.oy}) s=${m.offset.score} cleansed=${m.cleansed}` : 'rest'} | ${JSON.stringify(stats(img))} | prev=${k ? diff(img, frames[k - 1]) : 0} | rest=${diff(img, rest)}`,
  );
});
console.log(`wrote ${frames.length} frames -> ${OUT_DIR}`);
