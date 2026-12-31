import fs from 'node:fs';
import path from 'node:path';

// Regenerate the 8-direction fire clips for the directions that shot sideways
// (south, north, and the four diagonals). Uses a direction-locked prompt:
// keeps the facing pose, names the bolt tip/flash location, and forbids
// turning sideways. East and west clips are unchanged.
const env = fs.readFileSync('.env.local', 'utf8');
const m = env.match(/^PIXELLAB_API_TOKEN=(.*)$/m);
if (!m) throw new Error('no token');
const token = m[1].trim().replace(/^['\"]|['\"]$/g, '');
const API = 'https://api.pixellab.ai/v2';
const OUT_DIR = 'outputs/wall-sentry-final';
const RAW_DIR = 'outputs/wall-sentry-8dir-raw';
const CONCURRENCY = 6;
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
const TIERS = [
  { tier: 'tier1', ver: 'v6' },
  { tier: 'tier2plus', ver: 'v5' },
];

const SPECS = [
  {
    dir: 'south',
    dirText: 'south, straight down toward the bottom edge',
    point: 'straight down',
    tip: 'at the bottom center of the frame',
    negative: 'do not rotate the body, do not turn to the side, do not aim left or right',
  },
  {
    dir: 'north',
    dirText: 'north, straight up toward the top edge',
    point: 'straight up',
    tip: 'at the top center of the frame',
    negative: 'do not rotate the body, do not turn to the side, do not aim left or right',
  },
  {
    dir: 'south-east',
    dirText: 'south-east, diagonally down and right',
    point: 'diagonally down and right',
    tip: 'at the lower right of the frame',
    negative: 'do not rotate the body to face left or right, do not aim straight east or west',
  },
  {
    dir: 'north-east',
    dirText: 'north-east, diagonally up and right',
    point: 'diagonally up and right',
    tip: 'at the upper right of the frame',
    negative: 'do not rotate the body to face left or right, do not aim straight east or west',
  },
  {
    dir: 'north-west',
    dirText: 'north-west, diagonally up and left',
    point: 'diagonally up and left',
    tip: 'at the upper left of the frame',
    negative: 'do not rotate the body to face left or right, do not aim straight east or west',
  },
  {
    dir: 'south-west',
    dirText: 'south-west, diagonally down and left',
    point: 'diagonally down and left',
    tip: 'at the lower left of the frame',
    negative: 'do not rotate the body to face left or right, do not aim straight east or west',
  },
];

const promptFor = (s) =>
  `Eight-frame one-shot firing animation of the wall-top archer facing ${s.dirText}. The archer keeps the same facing direction and body position in every frame. Only a small crossbow shot: frames 1 and 2 pull the bowstring back a little, frames 3 and 4 release with a small bright flash at the bolt tip ${s.tip}, frames 5 and 6 make a small shoulder recoil, frames 7 and 8 settle back to the rest pose. The crossbow and bolt always point ${s.point}; ${s.negative}. Keep the exact 32x32 canvas, position, shape, and colors. No drift, no camera move, no flying projectile, no smoke, no new parts, no extra glow, no wall, no ground, no platform.`;

async function api(method, url, body) {
  const res = await fetch(API + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url} ${res.status}: ${text.slice(0, 500)}`);
  return JSON.parse(text);
}

async function pollJob(id) {
  for (let i = 0; i < 160; i++) {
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

const tasks = [];
for (const { tier, ver } of TIERS) {
  for (const spec of SPECS) tasks.push({ tier, ver, ...spec });
}

let failed = 0;
let done = 0;

async function runTask(t) {
  const clipDir = path.join(RAW_DIR, t.tier, t.dir, 'fire');
  const doneFile = path.join(clipDir, 'done.json');
  if (fs.existsSync(doneFile)) {
    const info = JSON.parse(fs.readFileSync(doneFile, 'utf8'));
    if (info.aimLocked && info.frames === 9 && fs.existsSync(path.join(clipDir, 'frame_08.png'))) {
      done++;
      return;
    }
  }
  const baseIndex = DIRECTIONS.indexOf(t.dir);
  const baseFile = path.join(OUT_DIR, t.tier, 'rotations', `${String(baseIndex).padStart(2, '0')}_${t.dir}.png`);
  const base64 = fs.readFileSync(baseFile).toString('base64');
  try {
    console.log(`[start] ${t.tier}/${t.dir}/fire`);
    const r = await api('POST', '/animate-with-text-v3', {
      first_frame: { type: 'base64', base64, format: 'png' },
      action: promptFor(t),
      frame_count: 8,
      no_background: true,
      enhance_prompt: false,
      seed: 3,
    });
    const jobId = r.background_job_id || r.id;
    if (!jobId) throw new Error('no job id: ' + JSON.stringify(r).slice(0, 300));
    const job = await pollJob(jobId);
    const lr = job.last_response || job.result || job;
    const imgs = lr.images || lr.frames || job.images || [];
    const bufs = imgs.map(b64).filter(Boolean).map((s) => Buffer.from(s, 'base64'));
    if (bufs.length !== 9) throw new Error(`expected 9 raw frames (echo + 8), got ${bufs.length}`);
    fs.mkdirSync(clipDir, { recursive: true });
    for (const old of fs.readdirSync(clipDir)) {
      if (old.endsWith('.png') || old === 'done.json') fs.unlinkSync(path.join(clipDir, old));
    }
    bufs.forEach((b, i) => fs.writeFileSync(path.join(clipDir, `frame_${String(i).padStart(2, '0')}.png`), b));
    fs.writeFileSync(path.join(clipDir, 'done.json'), JSON.stringify({ tier: t.tier, dir: t.dir, clip: 'fire', jobId, frames: bufs.length, aimLocked: true }, null, 2));
    done++;
    console.log(`[done]  ${t.tier}/${t.dir}/fire: ${bufs.length} raw frames (job ${jobId}) [${done}/${tasks.length}]`);
  } catch (e) {
    failed++;
    console.log(`[fail]  ${t.tier}/${t.dir}/fire: ${e.message}`);
  }
}

let next = 0;
async function worker() {
  for (;;) {
    const i = next++;
    if (i >= tasks.length) return;
    await runTask(tasks[i]);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
console.log(`ALL DONE: ${done} ok, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
