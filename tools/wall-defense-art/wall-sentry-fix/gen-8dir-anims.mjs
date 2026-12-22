import fs from 'node:fs';
import path from 'node:path';

// Generate idle and fire clips for all 8 directions of both Wall Sentry tiers.
// Uses the approved, quantized rotation stills as first_frame so every
// direction animates from the approved look. Raw frames go to
// outputs/wall-sentry-8dir-raw/<tier>/<direction>/<clip>/frame_XX.png.
// Resumable: clips with a done.json are skipped.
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
  { dir: 'south', short: 'S', label: 'south (down toward the bottom edge)' },
  { dir: 'south-east', short: 'SE', label: 'south-east (down and right)' },
  { dir: 'east', short: 'E', label: 'east (right)' },
  { dir: 'north-east', short: 'NE', label: 'north-east (up and right)' },
  { dir: 'north', short: 'N', label: 'north (up toward the top edge)' },
  { dir: 'north-west', short: 'NW', label: 'north-west (up and left)' },
  { dir: 'west', short: 'W', label: 'west (left)' },
  { dir: 'south-west', short: 'SW', label: 'south-west (down and left)' },
];
const TIERS = [
  { tier: 'tier1', ver: 'v6' },
  { tier: 'tier2plus', ver: 'v5' },
];

const promptFor = (clip, label) => {
  if (clip === 'idle') {
    return `Six-frame looping idle animation of the wall-top archer facing ${label}, holding a crossbow. The archer stays planted and only the aim moves: frames 1 to 3 turn the crossbow a little to the left, frames 4 to 6 turn it back to the right and return to the start. The feet stay still. Keep the exact 32x32 canvas, position, shape, and colors. No drift, no camera move, no recoil, no firing, no new parts, no extra glow, no wall, no ground, no platform. Frame 6 returns close to frame 1 for a seamless loop.`;
  }
  return `Eight-frame one-shot firing animation of the wall-top archer facing ${label}, holding a crossbow. Frames 1 and 2 pull the bowstring back. Frames 3 and 4 snap it forward with a bright flash at the bolt tip. Frames 5 and 6 kick the archer's arms and shoulders back. Frames 7 and 8 settle to the rest pose. Keep the exact 32x32 canvas, position, shape, and colors. No drift, no camera move, no flying projectile, no smoke, no new parts, no extra glow, no wall, no ground, no platform.`;
};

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
  for (const d of DIRECTIONS) {
    for (const clip of ['idle', 'fire']) {
      tasks.push({ tier, ver, dir: d.dir, short: d.short, label: d.label, clip });
    }
  }
}

let failed = 0;
let done = 0;

async function runTask(t) {
  const clipDir = path.join(RAW_DIR, t.tier, t.dir, t.clip);
  const doneFile = path.join(clipDir, 'done.json');
  if (fs.existsSync(doneFile)) {
    const info = JSON.parse(fs.readFileSync(doneFile, 'utf8'));
    if (info.frames > 0 && fs.existsSync(path.join(clipDir, 'frame_00.png'))) {
      done++;
      return;
    }
  }
  const baseFile = path.join(OUT_DIR, t.tier, 'rotations', `${String(DIRECTIONS.findIndex((x) => x.dir === t.dir)).padStart(2, '0')}_${t.dir}.png`);
  const base64 = fs.readFileSync(baseFile).toString('base64');
  const frameCount = t.clip === 'idle' ? 6 : 8;
  try {
    console.log(`[start] ${t.tier}/${t.dir}/${t.clip}`);
    const r = await api('POST', '/animate-with-text-v3', {
      first_frame: { type: 'base64', base64, format: 'png' },
      action: promptFor(t.clip, t.label),
      frame_count: frameCount,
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
    if (!bufs.length) throw new Error('no frames: ' + JSON.stringify(job).slice(0, 400));
    fs.mkdirSync(clipDir, { recursive: true });
    for (const old of fs.readdirSync(clipDir)) {
      if (old.endsWith('.png')) fs.unlinkSync(path.join(clipDir, old));
    }
    bufs.forEach((b, i) => fs.writeFileSync(path.join(clipDir, `frame_${String(i).padStart(2, '0')}.png`), b));
    fs.writeFileSync(doneFile, JSON.stringify({ tier: t.tier, dir: t.dir, clip: t.clip, jobId, frames: bufs.length }, null, 2));
    done++;
    console.log(`[done]  ${t.tier}/${t.dir}/${t.clip}: ${bufs.length} raw frames (job ${jobId}) [${done}/${tasks.length}]`);
  } catch (e) {
    failed++;
    console.log(`[fail]  ${t.tier}/${t.dir}/${t.clip}: ${e.message}`);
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
