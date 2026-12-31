import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';

// Regenerate diagonal fire clips with a stronger 45-degree diagonal prompt.
// For each target, submits two candidates (different seeds), scores each
// candidate's new highlight/flash pixels by alignment with the facing
// diagonal, and keeps the best candidate only if it beats the current clip.
const env = fs.readFileSync('.env.local', 'utf8');
const m = env.match(/^PIXELLAB_API_TOKEN=(.*)$/m);
if (!m) throw new Error('no token');
const token = m[1].trim().replace(/^['\"]|['\"]$/g, '');
const API = 'https://api.pixellab.ai/v2';
const OUT_DIR = 'outputs/wall-sentry-final';
const RAW_DIR = 'outputs/wall-sentry-8dir-raw';
const CONCURRENCY = 4;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

const DIRECTIONS = ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west'];
const TIERS = ['tier1', 'tier2plus'];
const HIGHLIGHT_HEX = { tier1: '#b0c6cc', tier2plus: '#fcfdfc' };

const DIAGONALS = {
  'south-east': { dirText: 'south-east, diagonally down and right', point: 'diagonally down and right', corner: 'lower-right corner', flatA: 'straight down', flatB: 'straight right', vx: 0.7071, vy: 0.7071 },
  'north-east': { dirText: 'north-east, diagonally up and right', point: 'diagonally up and right', corner: 'upper-right corner', flatA: 'straight up', flatB: 'straight right', vx: 0.7071, vy: -0.7071 },
  'north-west': { dirText: 'north-west, diagonally up and left', point: 'diagonally up and left', corner: 'upper-left corner', flatA: 'straight up', flatB: 'straight left', vx: -0.7071, vy: -0.7071 },
  'south-west': { dirText: 'south-west, diagonally down and left', point: 'diagonally down and left', corner: 'lower-left corner', flatA: 'straight down', flatB: 'straight left', vx: -0.7071, vy: 0.7071 },
};

const SEEDS = [3, 11];

const promptFor = (s) =>
  `Eight-frame one-shot firing animation of the wall-top archer facing ${s.dirText} toward the ${s.corner} of the frame. The archer keeps the same diagonal facing direction and body position in every frame. Only a small crossbow shot along that same diagonal: frames 1 and 2 pull the bowstring back a little, frames 3 and 4 release with a small bright flash at the bolt tip toward the ${s.corner} of the frame, frames 5 and 6 make a small shoulder recoil, frames 7 and 8 settle back to the rest pose. The crossbow and bolt always point ${s.point} at 45 degrees, exactly like the first frame. The aim stays on the ${s.point} diagonal; do not flatten the aim to ${s.flatA} or ${s.flatB}, and do not turn the body sideways. Keep the exact 32x32 canvas, position, shape, and colors. No drift, no camera move, no flying projectile, no smoke, no new parts, no extra glow, no wall, no ground, no platform.`;

async function api(method, url, body) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(API + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    if (res.status === 429) {
      await sleep(5000 + attempt * 3000);
      continue;
    }
    if (!res.ok) throw new Error(`${method} ${url} ${res.status}: ${text.slice(0, 400)}`);
    return JSON.parse(text);
  }
  throw new Error(`${method} ${url}: still rate limited`);
}

async function pollJob(id) {
  for (let i = 0; i < 160; i++) {
    const job = await api('GET', `/background-jobs/${id}`);
    const status = job.status || job.state;
    if (status === 'completed') return job;
    if (status === 'failed' || status === 'error') throw new Error('job failed: ' + JSON.stringify(job).slice(0, 400));
    await sleep(3000);
  }
  throw new Error('job timeout');
}

const b64 = (v) => {
  if (!v) return null;
  if (typeof v === 'string') return v.replace(/^data:image\/png;base64,/, '');
  return v.base64 || v.b64 || v.data?.base64 || v.image?.base64 || null;
};

function hexToRgb(h) {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}

const rotManifest = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'rotations-manifest.json'), 'utf8'));
const PALETTES = {};
for (const tier of TIERS) {
  PALETTES[tier] = {
    colors: rotManifest.quantized.tiers[tier].palette.map(hexToRgb),
    highlight: hexToRgb(HIGHLIGHT_HEX[tier]),
  };
}

async function pixelsOf(buf) {
  const img = await loadImage(buf);
  const c = createCanvas(32, 32);
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, 32, 32).data;
}

// Quantize a raw frame to the tier palette and return nearest palette color index.
function quantIndices(data, colors) {
  const out = new Int16Array(1024).fill(-1);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    let bi = 0, bd = Infinity;
    for (let j = 0; j < colors.length; j++) {
      const c = colors[j];
      const d = (c[0] - data[i]) ** 2 + (c[1] - data[i + 1]) ** 2 + (c[2] - data[i + 2]) ** 2;
      if (d < bd) { bd = d; bi = j; }
    }
    out[i / 4] = bi;
  }
  return out;
}

// Score: alignment of new highlight/flash pixels with the expected diagonal.
// Higher is better; perfect diagonal in the right direction scores up to ~6.
async function scoreFrames(frameBufs, tier, spec) {
  const { colors, highlight } = PALETTES[tier];
  const hi = colors.findIndex((c) => c[0] === highlight[0] && c[1] === highlight[1] && c[2] === highlight[2]);
  if (hi < 0) throw new Error(`highlight color not in ${tier} palette`);
  const q = [];
  for (const b of frameBufs) q.push(quantIndices(await pixelsOf(b), colors));
  const base = q[0];
  const baseH = new Set();
  for (let p = 0; p < 1024; p++) if (base[p] === hi) baseH.add(p);
  let sx = 0, sy = 0, sn = 0;
  for (let f = 1; f < q.length; f++) {
    const d = q[f];
    let bx = 0, by = 0, bn = 0, hx = 0, hy = 0, hn = 0;
    for (let p = 0; p < 1024; p++) {
      if (d[p] < 0) continue;
      const x = p % 32, y = (p / 32) | 0;
      bx += x; by += y; bn++;
      if (d[p] === hi && !baseH.has(p)) { hx += x; hy += y; hn++; }
    }
    if (hn > 0) {
      sx += hx - (bx / bn) * hn;
      sy += hy - (by / bn) * hn;
      sn += hn;
    }
  }
  if (!sn) return { score: 0, align: 0, mag: 0, vx: 0, vy: 0 };
  const vx = sx / sn, vy = sy / sn;
  const mag = Math.hypot(vx, vy);
  const align = mag > 0.2 ? (vx / mag) * spec.vx + (vy / mag) * spec.vy : 0;
  const score = align * Math.min(mag, 6);
  return { score: Number(score.toFixed(3)), align: Number(align.toFixed(3)), mag: Number(mag.toFixed(2)), vx: Number(vx.toFixed(2)), vy: Number(vy.toFixed(2)) };
}

const jobs = [];
for (const tier of TIERS) {
  for (const dir of Object.keys(DIAGONALS)) {
    for (const seed of SEEDS) jobs.push({ tier, dir, seed, spec: DIAGONALS[dir] });
  }
}

const results = [];
let next = 0;
async function worker() {
  for (;;) {
    const i = next++;
    if (i >= jobs.length) return;
    const j = jobs[i];
    try {
      const baseIndex = DIRECTIONS.indexOf(j.dir);
      const baseFile = path.join(OUT_DIR, j.tier, 'rotations', `${String(baseIndex).padStart(2, '0')}_${j.dir}.png`);
      const base64 = fs.readFileSync(baseFile).toString('base64');
      console.log(`[start] ${j.tier}/${j.dir} seed=${j.seed}`);
      const r = await api('POST', '/animate-with-text-v3', {
        first_frame: { type: 'base64', base64, format: 'png' },
        action: promptFor(j.spec),
        frame_count: 8,
        no_background: true,
        enhance_prompt: false,
        seed: j.seed,
      });
      const jobId = r.background_job_id || r.id;
      const job = await pollJob(jobId);
      const lr = job.last_response || job.result || job;
      const imgs = lr.images || lr.frames || job.images || [];
      const bufs = imgs.map(b64).filter(Boolean).map((s) => Buffer.from(s, 'base64'));
      if (bufs.length !== 9) throw new Error(`got ${bufs.length} raw frames`);
      const score = await scoreFrames(bufs, j.tier, j.spec);
      console.log(`[done]  ${j.tier}/${j.dir} seed=${j.seed} job=${jobId} score=${score.score} align=${score.align} mag=${score.mag} vec=(${score.vx},${score.vy})`);
      results.push({ tier: j.tier, dir: j.dir, seed: j.seed, jobId, bufs, score });
    } catch (e) {
      console.log(`[fail]  ${j.tier}/${j.dir} seed=${j.seed}: ${e.message}`);
    }
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

const selection = {};
for (const tier of TIERS) {
  for (const dir of Object.keys(DIAGONALS)) {
    const spec = DIAGONALS[dir];
    const clipDir = path.join(RAW_DIR, tier, dir, 'fire');
    const files = fs.readdirSync(clipDir).filter((f) => f.endsWith('.png')).sort();
    const currentBufs = files.map((f) => fs.readFileSync(path.join(clipDir, f)));
    const currentScore = currentBufs.length === 9 ? await scoreFrames(currentBufs, tier, spec) : { score: -1 };
    const cands = results.filter((r) => r.tier === tier && r.dir === dir).sort((a, b) => b.score.score - a.score.score);
    const best = cands[0];
    const useNew = best && best.score.score > currentScore.score + 0.05;
    if (useNew) {
      for (const old of fs.readdirSync(clipDir)) {
        if (old.endsWith('.png')) fs.unlinkSync(path.join(clipDir, old));
      }
      best.bufs.forEach((b, i) => fs.writeFileSync(path.join(clipDir, `frame_${String(i).padStart(2, '0')}.png`), b));
      fs.writeFileSync(path.join(clipDir, 'done.json'), JSON.stringify({ tier, dir, clip: 'fire', jobId: best.jobId, frames: 9, aimLocked: true, score: best.score }, null, 2));
    }
    selection[`${tier}/${dir}`] = {
      current: currentScore,
      candidates: cands.map((c) => ({ seed: c.seed, jobId: c.jobId, score: c.score })),
      chosen: useNew ? { source: 'new', seed: best.seed, jobId: best.jobId, score: best.score } : { source: 'current', score: currentScore },
    };
    console.log(`[pick] ${tier}/${dir}: current=${currentScore.score} bestNew=${best ? best.score.score : 'none'} -> ${useNew ? 'NEW seed ' + best.seed : 'KEEP current'}`);
  }
}
fs.writeFileSync(path.join(RAW_DIR, 'fire-diag-selection.json'), JSON.stringify(selection, null, 2));
console.log('ALL DONE');
