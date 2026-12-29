import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// Pack outputs/town-building-interiors/<id>/source.png → public/assets/town/interiors/
const ROOT = path.resolve(import.meta.dirname, '../..');
const PUBLIC = path.join(ROOT, 'public/assets/town/interiors');
const OUT_ROOT = path.join(ROOT, 'outputs/town-building-interiors');

for (const id of ['blacksmith', 'trader']) {
  const src = path.join(OUT_ROOT, id, 'source.png');
  if (!fs.existsSync(src)) {
    console.error(`Missing ${src} — run build_placeholder.py or gen.mjs first.`);
    process.exit(1);
  }
}

fs.mkdirSync(PUBLIC, { recursive: true });

for (const id of ['blacksmith', 'trader']) {
  const src = path.join(OUT_ROOT, id, 'source.png');
  const dest = path.join(PUBLIC, `${id}.webp`);
  const r = spawnSync(
    'ffmpeg',
    ['-y', '-i', src, '-vf', 'scale=540:520', '-q:v', '85', dest],
    { stdio: 'inherit' },
  );
  if (r.status !== 0) {
    fs.copyFileSync(src, path.join(PUBLIC, `${id}.png`));
    console.warn(`ffmpeg failed for ${id}, copied PNG`);
  }
}

const manifest = {
  generatedBy: 'tools/town-building-interiors/build.mjs',
  size: { width: 540, height: 520 },
  shops: {
    blacksmith: 'blacksmith.webp',
    trader: 'trader.webp',
  },
};
fs.writeFileSync(path.join(PUBLIC, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log('Wrote', PUBLIC);