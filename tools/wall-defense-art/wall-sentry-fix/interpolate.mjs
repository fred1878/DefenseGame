import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';

// Usage: node interpolate.mjs <start.png> <end.png> <action> <outDir> [seed]
const [startFile, endFile, action, outDir, seedArg] = process.argv.slice(2);
if (!startFile || !endFile || !action || !outDir) {
  console.error('usage: node interpolate.mjs <start.png> <end.png> <action> <outDir> [seed]');
  process.exit(1);
}
const env = fs.readFileSync('.env.local', 'utf8');
const m = env.match(/^PIXELLAB_API_TOKEN=(.*)$/m);
if (!m) throw new Error('no token');
const token = m[1].trim().replace(/^['"]|['"]$/g, '');
const API = 'https://api.pixellab.ai/v2';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

async function api(method, url, body) {
  const res = await fetch(API + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url} ${res.status}: ${text.slice(0, 500)}`);
  return JSON.parse(text);
}
async function pollJob(id) {
  for (let i = 0; i < 120; i++) {
    const job = await api('GET', `/background-jobs/${id}`);
    const status = job.status || job.state;
    if (status === 'completed') return job;
    if (status === 'failed' || status === 'error') throw new Error('job failed: ' + JSON.stringify(job).slice(0, 500));
    await sleep(4000);
  }
  throw new Error('job timeout');
}
const b64 = (v) => {
  if (!v) return null;
  if (typeof v === 'string') return v.replace(/^data:image\/png;base64,/, '');
  return v.base64 || v.b64 || v.data?.base64 || v.image?.base64 || null;
};
const keyframe = (file) => {
  const b64s = fs.readFileSync(file).toString('base64');
  const img = { type: 'base64', base64: b64s, format: 'png' };
  return { image: img, size: { width: 32, height: 32 } };
};

if (fs.existsSync(path.join(outDir, 'frames', 'frame_00.png')) && fs.existsSync(path.join(outDir, 'done.json'))) {
  console.log('already generated:', outDir);
  process.exit(0);
}

console.log('submitting interpolation...');
const r = await api('POST', '/interpolation-v2', {
  start_image: keyframe(startFile),
  end_image: keyframe(endFile),
  action,
  image_size: { width: 32, height: 32 },
  no_background: true,
  seed: seedArg !== undefined ? Number(seedArg) : 3,
});
console.log('job:', r.background_job_id || r.id, 'usage:', JSON.stringify(r.usage || null));
const job = await pollJob(r.background_job_id || r.id);
const lr = job.last_response || job.result || job;
const imgs = lr.images || lr.frames || job.images || [];
const bufs = imgs.map(b64).filter(Boolean).map((s) => Buffer.from(s, 'base64'));
if (!bufs.length) throw new Error('no frames: ' + JSON.stringify(job).slice(0, 600));

const framesDir = path.join(outDir, 'frames');
fs.mkdirSync(framesDir, { recursive: true });
bufs.forEach((b, i) => fs.writeFileSync(path.join(framesDir, `frame_${String(i).padStart(2, '0')}.png`), b));
fs.writeFileSync(path.join(outDir, 'done.json'), JSON.stringify({ startFile, endFile, action, frames: bufs.length, usage: lr.usage || job.usage || r.usage || null, jobKeys: Object.keys(job) }, null, 2));
console.log('done, frames:', bufs.length, 'usage:', JSON.stringify(lr.usage || job.usage || null));

// contact sheet: start, all received frames, end. 5 cols, 5x scale, labels.
const all = [{ label: 'START', buf: fs.readFileSync(startFile) }];
bufs.forEach((b, i) => all.push({ label: `i${i}`, buf: b }));
all.push({ label: 'END', buf: fs.readFileSync(endFile) });
const scale = 6, S = 32 * scale, pad = 24, cols = 5, rows = Math.ceil(all.length / cols);
const c = createCanvas(cols * (S + 8) + 8, rows * (S + pad + 8) + 8);
const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = false;
ctx.fillStyle = '#2a2720'; ctx.fillRect(0, 0, c.width, c.height);
ctx.fillStyle = '#e6dfcf'; ctx.font = '16px sans-serif';
for (let i = 0; i < all.length; i++) {
  const col = i % cols, row = Math.floor(i / cols);
  const x = 8 + col * (S + 8), y = 8 + row * (S + pad + 8);
  const img = await loadImage(all[i].buf);
  ctx.drawImage(img, x, y + pad, S, S);
  ctx.fillText(all[i].label, x + 4, y + 18);
}
fs.writeFileSync(path.join(outDir, 'sheet.png'), c.toBuffer('image/png'));
console.log('sheet:', path.join(outDir, 'sheet.png'));
