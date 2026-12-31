import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// Pack outputs/town-building-interiors/<id>/source.png → public/assets/town/interiors/
const ROOT = path.resolve(import.meta.dirname, '../..');
const PUBLIC = path.join(ROOT, 'public/assets/town/interiors');
const OUT_ROOT = path.join(ROOT, 'outputs/town-building-interiors');
const W = 540;
const H = 1200;

for (const id of ['blacksmith', 'trader']) {
  const src = path.join(OUT_ROOT, id, 'source.png');
  if (!fs.existsSync(src)) {
    console.error(`Missing ${src} — run build_placeholder.py or gen.mjs first.`);
    process.exit(1);
  }
}

fs.mkdirSync(PUBLIC, { recursive: true });

const py = `
from PIL import Image
import sys
src, dest, w, h = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
im = Image.open(src).convert("RGBA")
scale = max(w / im.width, h / im.height)
nw, nh = max(1, round(im.width * scale)), max(1, round(im.height * scale))
im = im.resize((nw, nh), Image.NEAREST)
left, top = (nw - w) // 2, (nh - h) // 2
im.crop((left, top, left + w, top + h)).save(dest, "WEBP", quality=85, method=6)
`;

for (const id of ['blacksmith', 'trader']) {
  const src = path.join(OUT_ROOT, id, 'source.png');
  const dest = path.join(PUBLIC, `${id}.webp`);
  const r = spawnSync('python3', ['-c', py, src, dest, String(W), String(H)], {
    stdio: 'inherit',
  });
  if (r.status !== 0) {
    console.error(`Failed to pack ${id}`);
    process.exit(1);
  }
}

const manifest = {
  generatedBy: 'tools/town-building-interiors/build.mjs',
  size: { width: W, height: H },
  shops: {
    blacksmith: 'blacksmith.webp',
    trader: 'trader.webp',
  },
};
fs.writeFileSync(path.join(PUBLIC, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log('Wrote', PUBLIC);
