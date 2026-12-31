import fs from 'node:fs';
import path from 'node:path';

// Generate Pitch Spouts base stills and clips with PixelLab.
// Only south and north facings are needed. Both wings use these clips.
// Raw frames go under outputs/pitch-spouts/raw/<direction>/<clip>/.
// Resumable: clips with a done.json (and all frames) are skipped.
const env = fs.readFileSync('.env.local', 'utf8');
const m = env.match(/^PIXELLAB_API_TOKEN=(.*)$/m);
if (!m) throw new Error('no token');
const token = m[1].trim().replace(/^['\"]|['\"]$/g, '');
const API = 'https://api.pixellab.ai/v2';
const OUT_DIR = 'outputs/pitch-spouts';
const RAW_DIR = path.join(OUT_DIR, 'raw');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

const FACINGS = [
  {
    dir: 'south',
    label: 'south (down toward the bottom edge, into the field)',
    field: 'down toward the bottom edge',
    tip: 'at the bottom center of the frame',
    drip: 'below the two spout holes',
  },
  {
    dir: 'north',
    label: 'north (up toward the top edge, into the field)',
    field: 'up toward the top edge',
    tip: 'at the top center of the frame',
    drip: 'above the two spout holes',
  },
];

const basePrompt = (f) =>
  `Top-down three-quarter pixel-art wall defense: two round pitch spout holes set side by side in a short dark iron and stone mount, facing ${f.label}. Each spout is a deep pitch-black opening with a thick warm bronze rim, filled with bubbling amber pitch. A small amber drip hangs ${f.drip}. Simple blocky shapes, few details. Center the two holes on a 32x32 canvas with an empty transparent border; keep the silhouette about 24x24. Use only pitch black, dark iron, warm bronze rim, amber, and pale amber highlights. Crisp hard pixels, flat lighting, transparent background. Isolated wall-top object only: no wall, no ground, no platform, no shadow, no glow, no text or UI.`;

const idlePrompt = (f) =>
  `Four-frame looping idle animation of the wall-top pitch spouts facing ${f.label}. The two dark spout holes and bronze rims stay still and only the amber pitch moves: frames 1 to 2 a bubble swells in the left hole, frames 3 to 4 the bubble pops in the right hole and the pitch settles back. Keep the exact 32x32 canvas, position, shape, and colors. No drift, no camera move, no spraying, no new parts, no extra glow, no wall, no ground, no platform. Frame 4 returns close to frame 1 for a seamless loop.`;

const sprayPrompt = (f) =>
  `Six-frame one-shot spraying animation of the wall-top pitch spouts facing ${f.label}. The mount stays planted and the pitch sprays ${f.field}. Frames 1 and 2 pitch wells up into both holes. Frames 3 and 4 a short thick arc of amber and black pitch bursts out of both holes toward ${f.field}, with the spray tip ${f.tip}. Frames 5 and 6 the spray breaks into drops and falls back, settling to the rest pose. Keep the exact 32x32 canvas, position, shape, and colors. No drift, no camera move, no wall, no ground, no platform, no new holes, no extra glow.`;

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
    image_size: { width: 32, height: 32 },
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
  const frameCount = clip === 'idle' ? 4 : 6;
  const action = clip === 'idle' ? idlePrompt(f) : sprayPrompt(f);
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
  if (only && only !== f.dir) continue;
  const baseBuf = await makeBase(f);
  await makeClip(f, baseBuf, 'idle');
  await makeClip(f, baseBuf, 'spray');
}
console.log('ALL DONE');
