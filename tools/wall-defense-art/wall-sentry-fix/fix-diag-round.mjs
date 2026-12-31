import fs from 'node:fs';
import path from 'node:path';
import { decodePng, encodePng } from './png-lib.mjs';

// Repair a PixelLab diagonal fire round while keeping its body motion:
//   1. Measure the raw upper-body offset and move rows 0..23 back so the
//      body sits on the rest position (feet rows 24..31 stay planted).
//   2. Replace the weapon/drift zone with rest-pose crossbow pixels.
//   3. Optionally restore a rest-pose box (tier 2+ helmet plume).
//   4. Remove raw bright flash pixels that have no rest bright pixel nearby.
//   5. Remove detached specks; keep the largest body component.
//   6. Overlay the approved diagonal flash pixels for frames 1..6.
// Frame 0 is the untouched rest still. Writes to a NEW folder and refuses to
// overwrite it.
//
// Usage:
//   node fix-diag-round.mjs <se|ne|nw|sw> [tier1|tier2plus]
// Default tier is tier2plus (rounds se-test, nw-test, sw-test). Tier 1 reads
// the t1-<dir> rounds. Existing output folders are never overwritten.
const key = process.argv[2];
const tier = process.argv[3] || 'tier2plus';
if (!['se', 'ne', 'nw', 'sw'].includes(key) || !['tier1', 'tier2plus'].includes(tier)) {
  throw new Error('usage: node fix-diag-round.mjs <se|ne|nw|sw> [tier1|tier2plus]');
}

// Approved diagonal flash sets (tier 2+ coordinates).
const FLASH = {
  se: {
    1: [[23, 23]],
    2: [[24, 22], [23, 23], [24, 23], [22, 24], [23, 24], [24, 24]],
    3: [[23, 22], [22, 23], [23, 23], [24, 23], [21, 24], [22, 24], [23, 24], [25, 24], [22, 25], [24, 25], [23, 26], [25, 26]],
    4: [[22, 22], [22, 23], [23, 23], [20, 24], [21, 24], [22, 24], [21, 25], [23, 25]],
    5: [[22, 22], [22, 23], [20, 24], [21, 24], [22, 24]],
    6: [[22, 23]],
  },
  nw: {
    1: [[7, 12]],
    2: [[6, 11], [8, 11], [7, 12], [6, 13]],
    3: [[5, 9], [7, 9], [6, 10], [8, 10], [5, 11], [7, 11], [9, 11], [6, 12], [8, 12], [7, 13]],
    4: [[7, 10], [9, 10], [8, 11], [10, 11], [7, 12], [9, 12], [8, 13]],
    5: [[8, 11], [10, 11], [9, 12], [8, 13]],
    6: [[8, 12]],
  },
  sw: {
    1: [[7, 22]],
    2: [[6, 21], [7, 22], [6, 23], [8, 23]],
    3: [[7, 21], [6, 22], [8, 22], [5, 23], [7, 23], [9, 23], [6, 24], [8, 24], [5, 25], [7, 25]],
    4: [[8, 21], [7, 22], [9, 22], [8, 23], [10, 23], [7, 24], [9, 24]],
    5: [[8, 21], [9, 22], [8, 23], [10, 23]],
    6: [[8, 22]],
  },
  ne: {
    1: [[24, 12]],
    2: [[23, 11], [25, 11], [24, 12], [25, 13]],
    3: [[24, 9], [26, 9], [23, 10], [25, 10], [22, 11], [24, 11], [26, 11], [23, 12], [25, 12], [22, 13], [24, 13]],
    4: [[22, 10], [24, 10], [21, 11], [23, 11], [22, 12], [24, 12], [21, 13], [23, 13]],
    5: [[21, 11], [23, 11], [22, 12], [21, 13], [23, 13]],
    6: [[23, 12]],
  },
};

const shiftFlash = (base, dx, dy) => {
  const out = {};
  for (const [k, pixels] of Object.entries(base)) {
    out[k] = pixels.map(([x, y]) => [x + dx, y + dy]);
  }
  return out;
};

const DIR_NAMES = { se: 'south-east', ne: 'north-east', nw: 'north-west', sw: 'south-west' };
const REST_IDX = { se: '01', ne: '03', nw: '05', sw: '07' };

const BASE = {
  tier2plus: {
    se: {
      rawRound: 'se-test',
      weaponZone: (x) => x >= 19,
      bodyNonWeapon: (x) => x <= 18,
      plumeBox: { x0: 16, x1: 22, y0: 3, y1: 6 },
      // The raw bow arm bulges out of the back shoulder; keep it at rest.
      armPatch: { x0: 0, x1: 10, y0: 9, y1: 23 },
      flashShift: [0, 0],
    },
    nw: {
      rawRound: 'nw-test',
      weaponZone: (x, y) => x <= 13 || (x <= 16 && y >= 13 && y <= 19),
      bodyNonWeapon: (x) => x >= 14,
      plumeBox: { x0: 21, x1: 25, y0: 3, y1: 6 },
      flashShift: [0, 0],
    },
    sw: {
      rawRound: 'sw-test',
      weaponZone: (x) => x <= 13,
      bodyNonWeapon: (x) => x >= 14,
      plumeBox: { x0: 9, x1: 14, y0: 3, y1: 6 },
      // The raw bow arm bulges out of the back shoulder; keep it at rest.
      armPatch: { x0: 21, x1: 31, y0: 8, y1: 23 },
      flashShift: [0, 0],
    },
  },
  tier1: {
    se: {
      rawRound: 't1-se',
      weaponZone: (x) => x >= 17,
      bodyNonWeapon: (x) => x <= 16,
      plumeBox: null,
      flashShift: [0, 1],
    },
    ne: {
      rawRound: 't1-ne',
      weaponZone: (x) => x >= 19,
      bodyNonWeapon: (x) => x <= 18,
      plumeBox: null,
      flashShift: [-1, 1],
    },
    nw: {
      rawRound: 't1-nw',
      weaponZone: (x, y) => x <= 13 || (x <= 16 && y >= 13 && y <= 21),
      bodyNonWeapon: (x) => x >= 14,
      plumeBox: null,
      flashShift: [2, 1],
    },
    sw: {
      rawRound: 't1-sw',
      weaponZone: (x) => x <= 13,
      bodyNonWeapon: (x) => x >= 14,
      plumeBox: null,
      flashShift: [0, 0],
    },
  },
};

const cfg = BASE[tier][key];
if (!cfg) throw new Error(`no config for ${tier}/${key}`);
const dir = DIR_NAMES[key];
const firstRound = tier === 'tier1' ? 't1' : null;
const RAW_DIR = `outputs/wall-sentry-8dir-raw/rounds/${cfg.rawRound}/${tier}/${dir}/fire`;
const REST_FILE = `outputs/wall-sentry-final/${tier}/rotations/${REST_IDX[key]}_${dir}.png`;
const outSuffix = process.env.WALL_FIX_SUFFIX || '';
const OUT_DIR = (firstRound ? `outputs/wall-sentry-fix/rounds/${firstRound}-${key}-fix` : `outputs/wall-sentry-fix/rounds/${key}-test-fix`) + outSuffix;
const flash = shiftFlash(FLASH[key], cfg.flashShift[0], cfg.flashShift[1]);
if (fs.existsSync(OUT_DIR)) throw new Error(`refusing to overwrite: ${OUT_DIR} already exists`);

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

// Rest bright pixels (plume, bolt, highlights) for the flash cleanse.
const restBright = [];
for (let y = 0; y < 32; y++) {
  for (let x = 0; x < 32; x++) if (isBright(px(rest, x, y))) restBright.push([x, y]);
}

function measureOffset(img) {
  // Offset o such that raw body sits at rest + o. Scored on body pixels
  // (rows 4..19, non-weapon columns).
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
  // 4. Cleanse raw flash: bright pixels with no rest bright pixel within ~1.5 px
  // become the rest pixel at that spot (drops the chest flash, stray dots).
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
  // 2. Weapon/drift zone comes from the rest still (aim stays diagonal).
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      if (cfg.weaponZone(x, y)) setpx(img, x, y, px(rest, x, y));
    }
  }
  // 2b. Optional arm patch: restore the back shoulder/arm from rest so a raw
  // bow-arm bulge cannot read as a lump.
  if (cfg.armPatch) {
    const { x0, x1, y0, y1 } = cfg.armPatch;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) setpx(img, x, y, px(rest, x, y));
    }
  }
  // 3. Optional box (helmet plume): clear the box, stamp rest pixels there.
  if (cfg.plumeBox) {
    for (let y = cfg.plumeBox.y0; y <= cfg.plumeBox.y1; y++) {
      for (let x = cfg.plumeBox.x0; x <= cfg.plumeBox.x1; x++) setpx(img, x, y, [0, 0, 0, 0]);
    }
    for (let y = cfg.plumeBox.y0; y <= cfg.plumeBox.y1; y++) {
      for (let x = cfg.plumeBox.x0; x <= cfg.plumeBox.x1; x++) {
        const c = px(rest, x, y);
        if (c[3] >= 128) setpx(img, x, y, c);
      }
    }
  }
  // 5. Drop tiny detached specks (raw leftover dots that are not part of the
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
  // 6. Approved diagonal flash overlay.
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
  sourceRound: cfg.rawRound,
  sourceDir: RAW_DIR,
  restStill: REST_FILE,
  rules: {
    align: 'upper body rows 0..23 shifted by measured offset; feet rows 24..31 stay raw',
    weaponZone: cfg.weaponZone.toString(),
    armPatch: cfg.armPatch ?? null,
    plumeBox: cfg.plumeBox,
    flashShift: cfg.flashShift,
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
