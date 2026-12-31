import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';

// Generate the 8-direction rotation set for the approved Wall Sentry base stills.
// Calls POST /generate-8-rotations-v3, polls the background job, saves the 8
// frames (clockwise from south), builds a strip and a labeled preview sheet.
const env = fs.readFileSync('.env.local', 'utf8');
const m = env.match(/^PIXELLAB_API_TOKEN=(.*)$/m);
if (!m) throw new Error('no token');
const token = m[1].trim().replace(/^['"]|['"]$/g, '');
const API = 'https://api.pixellab.ai/v2';
const OUT_DIR = 'outputs/wall-sentry-final';
const PREVIEW_DIR = path.join(OUT_DIR, 'preview');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

const DIRECTIONS = [
  'south',
  'south-east',
  'east',
  'north-east',
  'north',
  'north-west',
  'west',
  'south-west',
];
const SHORT = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW'];

async function api(method, url, body) {
  const res = await fetch(API + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url} ${res.status}: ${text.slice(0, 500)}`);
  return JSON.parse(text);
}

async function pollJob(id) {
  for (let i = 0; i < 100; i++) {
    const job = await api('GET', `/background-jobs/${id}`);
    const status = job.status || job.state;
    if (status === 'completed') return job;
    if (status === 'failed' || status === 'error') throw new Error('job failed: ' + JSON.stringify(job).slice(0, 500));
    await sleep(3000);
  }
  throw new Error('job timeout');
}

const b64 = (v) => {
  if (!v) return null;
  if (typeof v === 'string') return v.replace(/^data:image\/png;base64,/, '');
  return v.base64 || v.b64 || v.data?.base64 || v.image?.base64 || null;
};

const TIERS = [
  {
    tier: 'tier1',
    ver: 'v6',
    description: 'Wall-top archer in a smooth dark rounded hood holding a crossbow, facing south.',
  },
  {
    tier: 'tier2plus',
    ver: 'v5',
    description: 'Wall-top archer in a dark horned helmet holding a crossbow, facing south.',
  },
];

async function labelSheet(frames, outFile, title) {
  const scale = 6, S = 32 * scale, pad = 26, gap = 8;
  const c = createCanvas(frames.length * (S + gap) + gap, S + pad + gap + 26);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#2a2720'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#e6dfcf'; ctx.font = '16px sans-serif';
  ctx.fillText(title, 8, 18);
  for (let i = 0; i < frames.length; i++) {
    const x = gap + i * (S + gap), y = 26 + gap;
    const img = await loadImage(frames[i].buf);
    ctx.drawImage(img, x, y + pad, S, S);
    ctx.fillStyle = '#e6dfcf';
    ctx.fillText(`${SHORT[i]} (${frames[i].dir})`, x + 2, y + 17);
  }
  fs.writeFileSync(outFile, c.toBuffer('image/png'));
}

async function buildTier({ tier, ver, description }) {
  const baseFile = path.join(OUT_DIR, tier, 'wall_sentry_base.png');
  const baseBuf = fs.readFileSync(baseFile);
  const base64 = baseBuf.toString('base64');
  console.log(`${tier} (${ver}): submit...`);
  const r = await api('POST', '/generate-8-rotations-v3', {
    first_frame: { type: 'base64', base64, format: 'png' },
    first_frame_direction: 'south',
    description,
    no_background: true,
    seed: 3,
  });
  const jobId = r.background_job_id || r.id;
  if (!jobId) throw new Error(`${tier}: no job id: ` + JSON.stringify(r).slice(0, 300));
  console.log(`${tier}: job ${jobId}`);
  const job = await pollJob(jobId);
  const lr = job.last_response || job.result || job;
  const imgs = lr.images || lr.frames || job.images || [];
  const bufs = imgs.map(b64).filter(Boolean).map((s) => Buffer.from(s, 'base64'));
  if (bufs.length !== 8) throw new Error(`${tier}: expected 8 frames, got ${bufs.length}: ` + JSON.stringify(job).slice(0, 400));

  const rotDir = path.join(OUT_DIR, tier, 'rotations');
  fs.mkdirSync(rotDir, { recursive: true });
  const frames = [];
  for (let i = 0; i < 8; i++) {
    const dir = DIRECTIONS[i];
    const file = path.join(rotDir, `${String(i).padStart(2, '0')}_${dir}.png`);
    fs.writeFileSync(file, bufs[i]);
    frames.push({ dir, buf: bufs[i] });
  }

  // Strip: 8 cells of 32x32, left to right clockwise from south.
  const strip = createCanvas(32 * 8, 32);
  const sctx = strip.getContext('2d');
  sctx.imageSmoothingEnabled = false;
  for (let i = 0; i < 8; i++) sctx.drawImage(await loadImage(bufs[i]), i * 32, 0);
  fs.writeFileSync(path.join(OUT_DIR, tier, 'wall_sentry_rotations_strip.png'), strip.toBuffer('image/png'));

  // Labeled sheet for the preview page.
  await labelSheet(frames, path.join(PREVIEW_DIR, `${tier}_rotations_labeled.png`), `${tier} (${ver}) 8-direction rotations (clockwise from south)`);

  // Check frame 0 against the base still.
  const basePix = await loadImage(baseFile);
  const c0 = createCanvas(32, 32); const ctx0 = c0.getContext('2d'); ctx0.drawImage(basePix, 0, 0);
  const d0 = ctx0.getImageData(0, 0, 32, 32).data;
  const c1 = createCanvas(32, 32); const ctx1 = c1.getContext('2d'); ctx1.drawImage(await loadImage(bufs[0]), 0, 0);
  const d1 = ctx1.getImageData(0, 0, 32, 32).data;
  let diff = 0;
  for (let i = 0; i < d0.length; i += 4) {
    if (Math.abs(d0[i] - d1[i]) + Math.abs(d0[i + 1] - d1[i + 1]) + Math.abs(d0[i + 2] - d1[i + 2]) + Math.abs(d0[i + 3] - d1[i + 3]) > 24) diff++;
  }
  const sizes = [];
  for (let i = 0; i < 8; i++) {
    const img = await loadImage(bufs[i]);
    sizes.push(`${img.width}x${img.height}`);
  }
  console.log(`${tier}: saved 8 frames to ${rotDir} | sizes=${[...new Set(sizes)].join(',')} | frame0 vs base diff px=${diff}`);
  return { tier, jobId, diff, sizes: [...new Set(sizes)] };
}

const results = await Promise.all(TIERS.map(buildTier));
fs.writeFileSync(path.join(OUT_DIR, 'rotations-manifest.json'), JSON.stringify({ directions: DIRECTIONS, results }, null, 2));
console.log('ALL DONE');
