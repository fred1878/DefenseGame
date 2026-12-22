import fs from 'node:fs';
import path from 'node:path';

// Non-destructive PixelLab animation generator.
// Every run writes into its own new round folder. It never overwrites or
// deletes existing raw frames: the target folder must not exist before the
// job starts. Raw frames, the input still, the prompt and the job info are
// all saved in the round folder.
//
// Usage:
//   node outputs/wall-sentry-fix/gen-8dir-round.mjs \
//     --round <label> --tier <tier1|tier2plus> --dir <direction> \
//     --clip <idle|fire> [--seed 3] [--prompt "..."]
const env = fs.readFileSync('.env.local', 'utf8');
const m = env.match(/^PIXELLAB_API_TOKEN=(.*)$/m);
if (!m) throw new Error('no token');
const token = m[1].trim().replace(/^['"]|['"]$/g, '');
const API = 'https://api.pixellab.ai/v2';
const OUT_DIR = 'outputs/wall-sentry-final';
const ROUNDS_DIR = 'outputs/wall-sentry-8dir-raw/rounds';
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
const LABELS = {
  'south': 'south (down toward the bottom edge)',
  'south-east': 'south-east (down and right)',
  'east': 'east (right)',
  'north-east': 'north-east (up and right)',
  'north': 'north (up toward the top edge)',
  'north-west': 'north-west (up and left)',
  'west': 'west (left)',
  'south-west': 'south-west (down and left)',
};
const TIERS = ['tier1', 'tier2plus'];
const CLIPS = ['idle', 'fire'];

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith('--')) throw new Error(`unexpected arg: ${a}`);
  const k = a.slice(2);
  const v = process.argv[i + 1];
  if (v === undefined || v.startsWith('--')) throw new Error(`missing value for --${k}`);
  args[k] = v;
  i++;
}
const { round, tier, dir, clip } = args;
if (!round || !/^[a-z0-9][a-z0-9-]*$/.test(round)) throw new Error('need --round <label> (lowercase letters, digits, dash)');
if (!TIERS.includes(tier)) throw new Error(`--tier must be one of ${TIERS.join(', ')}`);
if (!DIRECTIONS.includes(dir)) throw new Error(`--dir must be one of ${DIRECTIONS.join(', ')}`);
if (!CLIPS.includes(clip)) throw new Error(`--clip must be one of ${CLIPS.join(', ')}`);
const seed = args.seed !== undefined ? Number(args.seed) : 3;
if (!Number.isInteger(seed)) throw new Error('--seed must be an integer');

const promptFor = (c, label) => {
  if (c === 'idle') {
    return `Six-frame looping idle animation of the wall-top archer facing ${label}, holding a crossbow. The archer stays planted and only the aim moves: frames 1 to 3 turn the crossbow a little to the left, frames 4 to 6 turn it back to the right and return to the start. The feet stay still. Keep the exact 32x32 canvas, position, shape, and colors. No drift, no camera move, no recoil, no firing, no new parts, no extra glow, no wall, no ground, no platform. Frame 6 returns close to frame 1 for a seamless loop.`;
  }
  return `Eight-frame one-shot firing animation of the wall-top archer facing ${label}, holding a crossbow. Frames 1 and 2 pull the bowstring back. Frames 3 and 4 snap it forward with a bright flash at the bolt tip. Frames 5 and 6 kick the archer's arms and shoulders back. Frames 7 and 8 settle to the rest pose. Keep the exact 32x32 canvas, position, shape, and colors. No drift, no camera move, no flying projectile, no smoke, no new parts, no extra glow, no wall, no ground, no platform.`;
};
const prompt = args.prompt || promptFor(clip, LABELS[dir]);
if (prompt.length > 1000) throw new Error(`prompt too long: ${prompt.length}`);

const clipDir = path.join(ROUNDS_DIR, round, tier, dir, clip);
if (fs.existsSync(clipDir) || fs.existsSync(path.join(ROUNDS_DIR, round, tier, dir)) || fs.existsSync(path.join(ROUNDS_DIR, round, tier))) {
  throw new Error(`refusing to overwrite: ${clipDir} or a parent already exists`);
}

async function api(method, url, body) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(API + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    if (res.status === 429) {
      await sleep(5000 + attempt * 3000);
      continue;
    }
    if (!res.ok) throw new Error(`${method} ${url} ${res.status}: ${text.slice(0, 500)}`);
    return JSON.parse(text);
  }
  throw new Error(`${method} ${url}: still rate limited`);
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

const idx = DIRECTIONS.indexOf(dir);
const baseFile = path.join(OUT_DIR, tier, 'rotations', `${String(idx).padStart(2, '0')}_${dir}.png`);
const baseBuf = fs.readFileSync(baseFile);
const frameCount = clip === 'idle' ? 6 : 8;

console.log(`[start] round=${round} ${tier}/${dir}/${clip} seed=${seed} frames=${frameCount}`);
const r = await api('POST', '/animate-with-text-v3', {
  first_frame: { type: 'base64', base64: baseBuf.toString('base64'), format: 'png' },
  action: prompt,
  frame_count: frameCount,
  no_background: true,
  enhance_prompt: false,
  seed,
});
const jobId = r.background_job_id || r.id;
if (!jobId) throw new Error('no job id: ' + JSON.stringify(r).slice(0, 300));
console.log(`[job] ${jobId}`);
const job = await pollJob(jobId);
const lr = job.last_response || job.result || job;
const imgs = lr.images || lr.frames || job.images || [];
const bufs = imgs.map(b64).filter(Boolean).map((s) => Buffer.from(s, 'base64'));
const expected = frameCount + 1;
if (bufs.length !== expected) throw new Error(`expected ${expected} raw frames (echo + ${frameCount}), got ${bufs.length}`);

// Final guard: never write into an existing folder.
if (fs.existsSync(clipDir)) throw new Error(`refusing to overwrite: ${clipDir} appeared while the job ran`);
fs.mkdirSync(clipDir, { recursive: true });
fs.writeFileSync(path.join(clipDir, 'input_still.png'), baseBuf);
fs.writeFileSync(path.join(clipDir, 'prompt.txt'), prompt + '\n');
bufs.forEach((b, i) => fs.writeFileSync(path.join(clipDir, `frame_${String(i).padStart(2, '0')}.png`), b));
fs.writeFileSync(path.join(clipDir, 'done.json'), JSON.stringify({
  round,
  tier,
  dir,
  clip,
  jobId,
  seed,
  frames: bufs.length,
  frameCount,
  model: 'animate-with-text-v3',
  inputStill: baseFile,
  prompt,
  createdAt: new Date().toISOString(),
}, null, 2));
console.log(`[done] ${bufs.length} raw frames -> ${clipDir}`);
console.log('ALL DONE');
