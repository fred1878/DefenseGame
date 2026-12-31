import fs from 'node:fs';
import path from 'node:path';

// Generate Wall Scorpion base stills and clips with PixelLab.
// The prompt describes the weapon as a ballista: a wall-mounted siege
// bolt-thrower. It never uses animal words.
// Only south and north facings are needed. Both wings use these clips.
// Raw frames go under outputs/wall-scorpion/raw/<direction>/<clip>/.
// Resumable: clips with a done.json (and all frames) are skipped.
const env = fs.readFileSync('.env.local', 'utf8');
const m = env.match(/^PIXELLAB_API_TOKEN=(.*)$/m);
if (!m) throw new Error('no token');
const token = m[1].trim().replace(/^['\"]|['\"]$/g, '');
const API = 'https://api.pixellab.ai/v2';
const OUT_DIR = 'outputs/wall-scorpion';
const RAW_DIR = path.join(OUT_DIR, 'raw');
// Generate directly at the 32x32 runtime frame size. The build downscales the
// silhouette further only when it is wider or taller than 24 px.
const RAW_SIZE = 32;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

const FACINGS = [
  {
    dir: 'south',
    label: 'south (down toward the bottom edge, into the field)',
    field: 'down toward the bottom edge',
    tip: 'at the bottom center of the frame',
  },
  {
    dir: 'north',
    label: 'north (up toward the top edge, into the field)',
    field: 'up toward the top edge',
    tip: 'at the top center of the frame',
  },
];

const basePrompt = (f) =>
  `Pixel-art game turret seen from above at a steep three-quarter angle: a heavy ballista siege engine on a squat stone and dark iron pedestal, facing ${f.label}. One wide horizontal wooden crossbow bow with bronze spring drums spans the front. A thick rectangular timber bed runs back to a round iron winch wheel. A single thick iron-tipped bolt lies along the top of the bed, pointing ${f.field}. It is a machine, not a person: no head, no body, no limbs, no figure, no animal. Blocky shapes, few details. The whole engine fits inside the central 24x24 pixels of a 32x32 canvas, with at least 4 transparent pixels of empty space on every side. Use only dark iron and stone, bronze, orange, pale hot-edge highlights. Crisp hard pixels, flat lighting, transparent background. Isolated wall-top object only: no wall, no ground, no shadow, no glow, no text, no UI.`;

const idlePrompt = (f) =>
  `Six-frame looping idle animation of the wall-mounted ballista siege engine facing ${f.label}. The stone pedestal, timber bed, winch wheel and loaded bolt stay planted. Only the wooden crossbow bow and string flex a little with tension: frames 1 to 3 the bow limbs ease slightly back, frames 4 to 6 they ease forward to the start. Keep the exact canvas size, position, shape, and colors. No drift, no camera move, no firing, no recoil, no new parts, no extra glow, no person, no figure, no limbs, no animal, no wall, no ground, no platform. Frame 6 returns close to frame 1 for a seamless loop.`;

// PixelLab only generates even frame counts. Request 6 frames, then build the
// 5-frame runtime clip from four action frames plus the base rest pose.
const firePrompt = (f) =>
  `Six-frame one-shot firing animation of the wall-mounted ballista siege engine facing ${f.label}. Frame 1 the trigger lever drops. Frame 2 the taut bowstring snaps forward and the wooden crossbow bow limbs kick forward. Frame 3 the heavy bolt releases ${f.field} with a bright hot-edge flash ${f.tip}. Frames 4 and 5 give a heavy recoil kick along the timber bed and settle. Frame 6 returns to the rest pose with a fresh bolt loaded. Keep the exact canvas size, position, shape, and colors. No drift, no camera move, no flying projectile, no smoke, no new parts, no extra glow, no person, no figure, no limbs, no animal, no wall, no ground, no platform.`;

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
  const frameCount = 6;
  const action = clip === 'idle' ? idlePrompt(f) : firePrompt(f);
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
  await makeClip(f, baseBuf, 'fire');
}
console.log('ALL DONE');
