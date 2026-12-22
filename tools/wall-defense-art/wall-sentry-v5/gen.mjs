import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const env = fs.readFileSync('.env.local', 'utf8');
const m = env.match(/^PIXELLAB_API_TOKEN=(.*)$/m);
if (!m) throw new Error('no token');
const token = m[1].trim().replace(/^['"]|['"]$/g, '');
const API = 'https://api.pixellab.ai/v2';
const out = 'outputs/wall-sentry-v5';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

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

const STILL = `Top-down three-quarter pixel-art wall sentry: a small archer standing, facing down toward the bottom edge, holding a crossbow aimed down. A person with a head, shoulders, two arms, and two legs, wearing a simple dark hood and leather tunic. No horns, no animal features. Simple blocky shapes, few details. Center the figure on a 32x32 canvas with an empty transparent border; keep the silhouette about 24x24. Use only a dark outline, dark leather, warm wood, light brass, and pale steel. Crisp hard pixels, flat lighting, transparent background. Isolated character only: no wall, no ground, no platform, no shadow, no glow, no text or UI.`;
const IDLE = `Six-frame looping idle animation of the wall-top archer facing down, holding a crossbow. The archer stays planted and only the aim moves: frames 1 to 3 turn the crossbow a little to the left, frames 4 to 6 turn it back to the right and return to the start. The feet stay still and the bolt keeps pointing down. Keep the exact 32x32 canvas, position, shape, and colors. No drift, no camera move, no recoil, no firing, no new parts, no extra glow, no wall, no ground, no platform. Frame 6 returns close to frame 1 for a seamless loop.`;
const FIRE = `Eight-frame one-shot firing animation of the wall-top archer facing down, holding a crossbow. Frames 1 and 2 pull the bowstring back. Frames 3 and 4 snap it forward with a bright flash at the bolt tip. Frames 5 and 6 kick the archer's arms and shoulders back. Frames 7 and 8 settle to the rest pose. Keep the exact 32x32 canvas, position, shape, and colors. No drift, no camera move, no flying projectile, no smoke, no new parts, no extra glow, no wall, no ground, no platform.`;

console.log('base...');
const baseRes = await api('POST', '/create-image-pixen', {
  description: STILL, image_size: { width: 32, height: 32 }, no_background: true, seed: 3,
});
const base = b64(baseRes.image) || b64(baseRes);
if (!base) throw new Error('no base: ' + JSON.stringify(baseRes).slice(0, 300));
fs.writeFileSync(path.join(out, 'wall_sentry_base.png'), Buffer.from(base, 'base64'));
console.log('base saved');

async function animate(name, action, frames) {
  console.log(name, 'start...');
  const r = await api('POST', '/animate-with-text-v3', {
    first_frame: { type: 'base64', base64: base, format: 'png' },
    action, frame_count: frames, no_background: true, enhance_prompt: false, seed: 3,
  });
  const job = await pollJob(r.background_job_id || r.id);
  const lr = job.last_response || job.result || job;
  let imgs = lr.images || lr.frames || job.images || [];
  let bufs = imgs.map(b64).filter(Boolean).map((s) => Buffer.from(s, 'base64'));
  if (!bufs.length) throw new Error(name + ' no frames: ' + JSON.stringify(job).slice(0, 400));
  const rawDir = path.join(out, 'raw', name);
  fs.mkdirSync(rawDir, { recursive: true });
  bufs.forEach((b, i) => fs.writeFileSync(path.join(rawDir, `frame_${String(i).padStart(2, '0')}.png`), b));
  if (bufs.length > frames) bufs = bufs.slice(bufs.length - frames);
  // strip
  const canvas = createCanvas(32 * frames, 32);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  for (let i = 0; i < frames; i++) ctx.drawImage(await loadImage(bufs[i]), i * 32, 0);
  fs.writeFileSync(path.join(out, `wall_sentry_${name}_strip.png`), canvas.toBuffer('image/png'));
  console.log(name, 'done', bufs.length, 'frames');
  return bufs;
}

const [idle, fire] = await Promise.all([animate('idle', IDLE, 6), animate('fire', FIRE, 8)]);

// preview: rows = idle (6), fire (8), 5x scale, padded to 8 cols, checker bg
const scale = 5, S = 32 * scale, cols = 8, rows = 3;
const pv = createCanvas(cols * S, rows * S);
const pctx = pv.getContext('2d');
pctx.fillStyle = '#3a3a3a';
pctx.fillRect(0, 0, pv.width, pv.height);
pctx.imageSmoothingEnabled = false;
const put = async (bufs, row) => {
  for (let i = 0; i < bufs.length; i++) {
    const img = await loadImage(bufs[i]);
    pctx.drawImage(img, i * S, row * S, S, S);
  }
};
await put(idle, 0); await put(fire, 1);
await put([Buffer.from(base, 'base64'), Buffer.from(base, 'base64')], 2);
fs.writeFileSync(path.join(out, 'wall_sentry_preview.png'), pv.toBuffer('image/png'));
console.log('ALL DONE');
