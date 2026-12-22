import fs from "node:fs";
import path from "node:path";

const INDEX = "tools/wall-defense-art/sprite-sheet-index.json";
const index = JSON.parse(fs.readFileSync(INDEX, "utf8"));
const { frameSize } = index;

function pngSize(file) {
  const buf = fs.readFileSync(file);
  // PNG IHDR width/height at bytes 16-24.
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

let errors = 0;
for (const sheet of index.sheets) {
  for (const tier of sheet.tiers ?? [null]) {
    for (const direction of sheet.directions) {
      for (const [clip, info] of Object.entries(sheet.clips)) {
        const file = path.join(
          sheet.root,
          sheet.filePattern
            .replace("{tier}", tier ?? "")
            .replace("{direction}", direction)
            .replace("{clip}", clip),
        );
        const key = tier
          ? `${tier}/${direction}_${clip}`
          : `${direction}_${clip}`;
        const frames = sheet.frameOverrides?.[key] ?? info.frames;
        const [w, h] = pngSize(file);
        if (w !== frames * frameSize || h !== frameSize) {
          console.error(
            `MISMATCH ${file}: ${w}x${h} expected ${frames * frameSize}x${frameSize}`,
          );
          errors++;
        }
      }
    }
  }
}
if (errors) {
  console.error(`${errors} mismatches`);
  process.exit(1);
}
console.log("sprite sheet index: all dimensions match");
