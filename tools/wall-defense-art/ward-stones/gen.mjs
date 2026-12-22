import fs from 'node:fs';
import path from 'node:path';

// Generate Ward Stones base stills and clips with PixelLab.
// Ward Stones is a carved slate standing stone on a squat base with a glowing
// pale cyan rune on its face (a monument, not a creature).
// Only south and north facings are needed. Both wings use these clips.
// Raw frames go under outputs/ward-stones/raw/<direction>/<clip>/.
// Resumable: clips with a done.json (and all frames) are skipped.
const env = fs.readFileSync('.env.local', 'utf8');
const m = env.match(/^PIXELLAB_API_TOKEN=(.*)$/m);
if (!m) throw new Error('no token');
const token = m[1].trim().replace(/^['\"]|['\"]$/g, '');
const API = 'https://api.pixellab.ai/v2';
const OUT_DIR = 'outputs/ward-stones';
const RAW_DIR = path.join(OUT_DIR, 'raw');
// Generate directly at the 32x32 runtime frame size. The build downscales the
// silhouette further only when it is wider or taller than 24 px.
const RAW_SIZE = 32;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

const FACINGS = [
  {
    dir: 'south',
    label: 'south (turned down toward the bottom edge, into the field)',
    field: 'down toward the bottom edge',
    tip: 'the bottom center of the frame',
  },
  {
    dir: 'north',
    label: 'north (turned up toward the top edge, into the field)',
    field: 'up toward the top edge',
    tip: 'the top center of the frame',
  },
];

const basePrompt = (f) =>
  `Top-down three-quarter pixel-art wall defense: a single upright carved slate ward stone, a tall blocky dark blue-grey standing slab on a squat stone base, facing ${f.label}. The slab has straight chipped edges, a flat top, and a bright pale cyan carved rune in the center of the face turned toward the field: a bold angular diamond rune with two short bars. It is a carved standing stone monument, not a person: no head, no body, no limbs, no face, no figure, no animal. Simple blocky shapes, few details. Center the stone on a 32x32 canvas with an empty transparent border; keep the silhouette about 24x24. Use only dark slate, blue-grey slate, pale stone, and pale cyan glyph highlights. Crisp hard pixels, flat lighting, transparent background. Isolated wall-top object only: no wall, no ground, no platform, no shadow, no outer glow halo, no rays, no text, no UI.`;

const idlePrompt = (f) =>
  `Four-frame looping idle animation of the wall-top carved slate ward stone facing ${f.label}. The stone base and slab stay completely still. Only the carved cyan rune pulses: frames 1 and 2 the rune brightens from dim slate blue to bright icy pale cyan, frames 3 and 4 it dims back to the dim start. Keep the exact 32x32 canvas, position, shape, and colors. No drift, no camera move, no sparks, no flash, no new parts, no outer glow halo, no person, no figure, no limbs, no animal, no wall, no ground, no platform. Frame 4 returns close to frame 1 for a seamless loop.`;

// PixelLab only generates even frame counts. Request 6 frames, then build the
// 5-frame runtime proc clip from four action frames plus the base rest pose.
const procPrompt = (f) =>
  `Six-frame one-shot proc animation of the wall-top carved slate ward stone facing ${f.label}. Frame 1 the carved rune glows bright. Frame 2 the rune flashes bright icy white-cyan on the face of the slab. Frame 3 bright cyan sparks and short rays burst out from the rune ${f.field}, toward the field. Frame 4 the sparks spread and fade toward ${f.tip}. Frame 5 the glyph dims back toward dim slate blue. Frame 6 returns to the rest pose. Keep the exact 32x32 canvas, position, shape, and colors. The stone base and slab stay planted. No drift, no camera move, no new parts, no person, no figure, no limbs, no animal, no wall, no ground, no platform.`;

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
  const frameCount = clip === 'idle' ? 4 : 6;
  const action = clip === 'idle' ? idlePrompt(f) : procPrompt(f);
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
  await makeClip(f, baseBuf, 'proc');
}
console.log('ALL DONE');
