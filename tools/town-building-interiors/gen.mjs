import fs from 'node:fs';
import path from 'node:path';

// Generate one town shop interior still with ArtGenerationPipeline (create-image-pixen).
// Usage: node tools/town-building-interiors/gen.mjs <blacksmith|trader>
const id = process.argv[2];
const SPECS = {
  blacksmith: {
    out: 'blacksmith',
    seed: 41,
    description: `Interior of a small fantasy blacksmith forge at night, 2:1 isometric-leaning pixel art, warm orange forge glow from a round brazier and an anvil in the center, stone walls, hanging tongs and horseshoe on the back wall, wooden beam ceiling, cool blue moonlight from a small window upper left. Cozy cramped room, no characters, no text, no UI. Crisp hard pixels, limited palette: charcoal stone, rust iron, amber fire, deep blue shadows. Portrait-friendly composition: interesting detail in the upper two-thirds, darker floor band at the bottom for HUD overlap.`,
  },
  trader: {
    out: 'trader',
    seed: 52,
    description: `Interior of a covered night market stall, pixel art, striped awning folds at the top, wooden counter across the middle with bottles, scrolls, bundles and a small scale, lantern warm light from above, crates stacked to the sides, night blue visible past the awning opening. No vendor character, no text, no UI. Crisp pixels, cozy cluttered trader nook, darker shelf along the bottom edge for HUD overlap.`,
  },
};

if (!SPECS[id]) {
  console.error('Usage: node gen.mjs <blacksmith|trader>');
  process.exit(1);
}

const spec = SPECS[id];
const OUT_DIR = path.join('outputs/town-building-interiors', spec.out);
fs.mkdirSync(OUT_DIR, { recursive: true });

let token;
try {
  const env = fs.readFileSync('.env.local', 'utf8');
  const m = env.match(/^PIXELLAB_API_TOKEN=(.*)$/m);
  if (m) token = m[1].trim().replace(/^['"]|['"]$/g, '');
} catch {
  // no .env.local
}

if (!token) {
  console.error(
    'No PIXELLAB_API_TOKEN in .env.local — run build_placeholder.py then build.mjs instead.',
  );
  process.exit(1);
}

const API = 'https://api.pixellab.ai/v2';
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

const r = await fetch(API + '/create-image-pixen', {
  method: 'POST',
  headers,
  body: JSON.stringify({
    description: spec.description,
    image_size: { width: 540, height: 520 },
    no_background: false,
    seed: spec.seed,
  }),
});
const text = await r.text();
if (!r.ok) throw new Error(`create-image-pixen ${r.status}: ${text.slice(0, 500)}`);
const json = JSON.parse(text);
const b64 =
  (typeof json.image === 'string' ? json.image : null)?.replace(/^data:image\/png;base64,/, '') ||
  json.base64 ||
  json.image?.base64;
if (!b64) throw new Error('no image in response: ' + text.slice(0, 300));

const buf = Buffer.from(b64, 'base64');
fs.writeFileSync(path.join(OUT_DIR, 'source.png'), buf);
fs.writeFileSync(
  path.join(OUT_DIR, 'meta.json'),
  JSON.stringify({ id, prompt: spec.description, seed: spec.seed }, null, 2),
);
console.log(`Wrote ${OUT_DIR}/source.png (${buf.length} bytes)`);