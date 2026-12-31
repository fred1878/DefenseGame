import fs from 'node:fs';
import path from 'node:path';

// Generate Rallying Cry base stills and clips with PixelLab.
// The defense is a tall red rally banner on a dark pole with a gold top rail
// and gold edge trim, mounted on the gate. Only south and north facings are
// needed. A wall has one banner at the gate center (no left/right copy).
// Raw frames go under outputs/rallying-cry/raw/<direction>/<clip>/.
// Resumable: clips with a done.json (and all frames) are skipped.
const env = fs.readFileSync('.env.local', 'utf8');
const m = env.match(/^PIXELLAB_API_TOKEN=(.*)$/m);
if (!m) throw new Error('no token');
const token = m[1].trim().replace(/^['\"]|['\"]$/g, '');
const API = 'https://api.pixellab.ai/v2';
const OUT_DIR = 'outputs/rallying-cry';
const RAW_DIR = path.join(OUT_DIR, 'raw');
// Generate directly at the 32x32 runtime frame size. The build downscales the
// silhouette further only when it is wider or taller than 24 px.
const RAW_SIZE = 32;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

const FACINGS = [
  {
    dir: 'south',
    label: 'south (facing down toward the bottom edge, into the field)',
    field: 'down toward the bottom edge',
    tip: 'along the bottom edge of the red cloth',
  },
  {
    dir: 'north',
    label: 'north (facing up toward the top edge, into the field)',
    field: 'up toward the top edge',
    tip: 'along the top edge of the red cloth',
  },
];

const basePrompt = (f) =>
  `Pixel-art game object seen from above at a steep three-quarter angle: a tall red rally banner on a short dark iron pole, facing ${f.label}. A dark pole with a gold top rail holds a red cloth banner with a bright gold edge trim and one gold diamond emblem. The banner cloth drapes ${f.field}. It is an object, not a person: no head, no body, no limbs, no figure, no animal. Blocky shapes, few details. The whole banner fits inside the central 24x24 pixels of a 32x32 canvas, with at least 4 transparent pixels of empty space on every side. Use only dark iron and stone, deep red, bright red, and gold. Crisp hard pixels, flat lighting, transparent background. Isolated wall-top object only: no wall, no ground, no shadow, no glow, no text, no UI.`;

const idlePrompt = (f) =>
  `Six-frame looping idle animation of the red rally banner on its dark pole facing ${f.label}. The pole, base and gold top rail stay planted. Only the red cloth ripples gently: frames 1 to 3 the cloth sways a little to one side, frames 4 to 6 it sways back to the start. A tiny gold glint moves along the gold edge. Keep the exact canvas size, position, shape, and colors. No drift, no camera move, no snapping, no flash, no new parts, no extra glow, no person, no figure, no limbs, no animal, no wall, no ground, no platform. Frame 6 returns close to frame 1 for a seamless loop.`;

// PixelLab only generates even frame counts. Request 8 frames, then build the
// 8-frame runtime clip from seven action frames plus the base rest pose.
const rallyPrompt = (f) =>
  `Eight-frame one-shot rally animation of the red rally banner on its dark pole facing ${f.label}. Frames 1 and 2 the cloth dips and gathers slightly. Frames 3 and 4 the cloth snaps up and outward ${f.field} with a bright gold edge flash ${f.tip}. Frames 5 and 6 the cloth flutters and settles. Frames 7 and 8 the banner returns to the rest pose. Keep the exact canvas size, position, shape, and colors. No drift, no camera move, no flying sparks, no smoke, no new parts, no extra glow, no person, no figure, no limbs, no animal, no wall, no ground, no platform.`;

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

function saveFrames(dir, frames) {
  fs.mkdirSync(dir, { recursive: true });
  for (const old of fs.readdirSync(dir)) {
    if (old.endsWith('.png') || old === 'done.json') fs.unlinkSync(path.join(dir, old));
  }
  frames.forEach((b, i) => fs.writeFileSync(path.join(dir, `frame_${String(i).padStart(2, '0')}.png`), b));
}

const baseDone = (f) => fs.existsSync(path.join(RAW_DIR, f.dir, 'base.png'));
const clipDone = (f, clip) => {
  const dir = path.join(RAW_DIR, f.dir, clip);
  if (!fs.existsSync(path.join(dir, 'done.json'))) return false;
  return fs.readdirSync(dir).some((x) => x.endsWith('.png'));
};

async function makeBase(f) {
  if (baseDone(f)) {
    console.log(`[skip]  base/${f.dir}`);
    return fs.readFileSync(path.join(RAW_DIR, f.dir, 'base.png'));
  }
  console.log(`[start] base/${f.dir}`);
  const r = await api('POST', '/create-image-pixen', {
    description: basePrompt(f),
    image_size: { width: RAW_SIZE, height: RAW_SIZE },
    no_background: true,
    seed: 3,
  });
  const base = b64(r.image) || b64(r);
  if (!base) throw new Error('no base: ' + JSON.stringify(r).slice(0, 400));
  const buf = Buffer.from(base, 'base64');
  fs.mkdirSync(path.join(RAW_DIR, f.dir), { recursive: true });
  fs.writeFileSync(path.join(RAW_DIR, f.dir, 'base.png'), buf);
  fs.writeFileSync(path.join(RAW_DIR, f.dir, 'base.json'), JSON.stringify({ direction: f.dir, prompt: basePrompt(f), response: r }, null, 2));
  console.log(`[done]  base/${f.dir}: ${buf.length} bytes`);
  return buf;
}

async function makeClip(f, baseBuf, clip) {
  if (clipDone(f, clip)) {
    console.log(`[skip]  ${f.dir}/${clip}`);
    return;
  }
  const clipDir = path.join(RAW_DIR, f.dir, clip);
  const frameCount = clip === 'idle' ? 6 : 8;
  const action = clip === 'idle' ? idlePrompt(f) : rallyPrompt(f);
  console.log(`[start] ${f.dir}/${clip}`);
  const r = await api('POST', '/animate-with-text-v3', {
    first_frame: { type: 'base64', base64: baseBuf.toString('base64'), format: 'png' },
    action,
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
  saveFrames(clipDir, bufs);
  fs.writeFileSync(
    path.join(clipDir, 'done.json'),
    JSON.stringify({ direction: f.dir, clip, frameCount, jobId, frames: bufs.length, action }, null, 2),
  );
  console.log(`[done]  ${f.dir}/${clip}: ${bufs.length} raw frames (job ${jobId})`);
}

const only = process.argv[2];
for (const f of FACINGS) {
  if (only && only !== f.dir && only !== 'base') continue;
  const baseBuf = await makeBase(f);
  if (only === 'base') continue;
  await makeClip(f, baseBuf, 'idle');
  await makeClip(f, baseBuf, 'rally');
}
console.log('ALL DONE');
