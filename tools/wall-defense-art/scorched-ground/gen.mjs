import fs from 'node:fs';
import path from 'node:path';

// Generate Scorched Ground tile art with PixelLab.
//  - Four 64x64 scorched tile variants: two scorched floor/grass tiles and two
//    scorched road tiles (the plaza uses the road and grass tiles too).
// The shared 4-frame ember overlay loop is drawn locally by build.mjs (sparse
// 1-3 px embers), because PixelLab filled the overlay instead of leaving it
// transparent. Raw tiles go under outputs/scorched-ground/raw/.
// Resumable: tiles with a done.json and base.png are skipped.
const env = fs.readFileSync('.env.local', 'utf8');
const m = env.match(/^PIXELLAB_API_TOKEN=(.*)$/m);
if (!m) throw new Error('no token');
const token = m[1].trim().replace(/^['\"]|['\"]$/g, '');
const API = 'https://api.pixellab.ai/v2';
const OUT_DIR = 'outputs/scorched-ground';
const RAW_DIR = path.join(OUT_DIR, 'raw');
const SIZE = 64;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

const TILES = [
  { id: 'tile_00', role: 'floor', seed: 11, kind: 'floor' },
  { id: 'tile_01', role: 'floor', seed: 17, kind: 'floor' },
  { id: 'tile_02', role: 'road', seed: 3, kind: 'road' },
  { id: 'tile_03', role: 'road', seed: 31, kind: 'road_dirt' },
];

const promptFor = (kind) =>
  kind === 'floor'
    ? `Top-down pixel-art ground texture for a dark fantasy night game: scorched burnt dirt floor, flat charred near-black-brown soil with thin cracks, scattered grey ash patches and two tiny faint orange ember specks. No stones, no cobblestones, no bricks, no grass, no plants. Flat even lighting, no vignette, no border, no text. A seamless repeating texture that tiles edge to edge in every direction. Use only dark char brown, near-black cracks, grey ash, and faint ember orange. Crisp hard pixels, no anti-aliasing.`
    : kind === 'road_dirt'
      ? `Top-down pixel-art ground texture for a dark fantasy night game: scorched burnt dirt road, even mottled charred dark brown packed earth with small clumps and lumps, thin cracks, grey ash dust and two tiny faint orange ember specks. No stones, no cobblestones, no bricks, no paving, no tiles, no straight lines, no ruts, no wheel tracks, no grid pattern, no grass. Flat even lighting, no vignette, no border, no text. A seamless repeating texture that tiles edge to edge in every direction. Use only dark char brown, near-black cracks, grey ash, and faint ember orange. Crisp hard pixels, no anti-aliasing.`
      : `Top-down pixel-art ground tile for a dark fantasy night game: scorched burnt cobblestone road, dark charred flat cobbles with near-black cracked seams, grey ash dust over the stones and a faint orange ember glow in one or two gaps. Flat even lighting, no vignette, no border, no text. A seamless repeating texture that tiles edge to edge in every direction. Use only dark char brown, near-black seams, grey ash, and faint ember orange. Crisp hard pixels, no anti-aliasing.`;

async function api(method, url, body) {
  const res = await fetch(API + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url} ${res.status}: ${text.slice(0, 500)}`);
  return JSON.parse(text);
}

const b64 = (v) => {
  if (!v) return null;
  if (typeof v === 'string') return v.replace(/^data:image\/png;base64,/, '');
  return v.base64 || v.b64 || v.data?.base64 || v.image?.base64 || null;
};

const done = (dir, needFrames = false) => {
  if (!fs.existsSync(path.join(dir, 'done.json'))) return false;
  if (!needFrames) return fs.existsSync(path.join(dir, 'base.png'));
  return fs.readdirSync(dir).some((x) => x.endsWith('.png'));
};

async function createImage(dir, prompt, opts) {
  const target = path.join(dir, 'base.png');
  if (done(dir)) {
    console.log(`[skip]  ${path.basename(path.dirname(dir))}/${path.basename(dir)}`);
    return fs.readFileSync(target);
  }
  console.log(`[start] ${path.relative(OUT_DIR, dir)}`);
  const r = await api('POST', '/create-image-pixen', {
    description: prompt,
    image_size: { width: SIZE, height: SIZE },
    no_background: opts.noBackground,
    seed: opts.seed,
  });
  const base = b64(r.image) || b64(r);
  if (!base) throw new Error('no image: ' + JSON.stringify(r).slice(0, 400));
  const buf = Buffer.from(base, 'base64');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(target, buf);
  fs.writeFileSync(
    path.join(dir, 'done.json'),
    JSON.stringify({ prompt, seed: opts.seed, noBackground: opts.noBackground, response: r }, null, 2),
  );
  console.log(`[done]  ${path.relative(OUT_DIR, dir)}: ${buf.length} bytes`);
  return buf;
}

for (const tile of TILES) {
  await createImage(path.join(RAW_DIR, tile.id), promptFor(tile.kind), {
    noBackground: false,
    seed: tile.seed,
  });
}
console.log('ALL DONE');
