/**
 * Optional PixelLab pass for reverse-siege ground tiles (create-image-pixen).
 * Run from repo root with PIXELLAB_API_TOKEN in .env.local, then `node tools/reverse-siege-art/build.mjs`.
 */
import fs from 'node:fs';

const envPath = '.env.local';
if (!fs.existsSync(envPath)) {
  console.log('[skip] no .env.local — use build.mjs procedural tiles');
  process.exit(0);
}
const env = fs.readFileSync(envPath, 'utf8');
const m = env.match(/^PIXELLAB_API_TOKEN=(.*)$/m);
if (!m) {
  console.log('[skip] no PIXELLAB_API_TOKEN — use build.mjs procedural tiles');
  process.exit(0);
}
console.log('PixelLab gen not required; procedural build.mjs ships the committed art.');