#!/usr/bin/env node
/**
 * Check the hero clip placement tables in `src/content/playerSpriteSheets.ts`
 * against the packed sheets under `public/assets/sprites/hero/`.
 *
 * For every clip row and frame it measures the hero body the same way the
 * tables were made: erode the opaque mask by 2 px, dilate the solid core back
 * by 3 px inside the opaque pixels (alpha > 128, so raised blades and spell
 * effects fall away), then take the row median of the foot line (bottom + 1) and the body
 * height (bottom - top + 1). Prints the per-clip table, including the foot
 * spread across the frames, and exits 1 when a declared fraction disagrees
 * with the sheet.
 *
 * It also checks every per-frame foot entry in `PLAYER_CLIP_FRAME_FOOT_PX`
 * for the moving clips (`walk`, `run`, `runAttack`, `dash`, `castInstant`).
 *
 * Run: node scripts/assets/validate-hero-clip-metrics.mjs
 */
import {
  fmt,
  fraction,
  measureSheets,
  MOVING_CLIPS,
  TOLERANCE,
} from "./hero-clip-metrics.mjs";

const { rows, declaredFoot, declaredHeight, declaredFrameFoot } =
  await measureSheets();

const outRows = [];
let mismatches = 0;
for (const row of rows) {
  const { clip, dir, cell, count } = row;
  const footOk =
    declaredFoot[clip]?.[dir] !== undefined &&
    Math.abs(declaredFoot[clip][dir] - row.foot / cell) <= TOLERANCE;
  const heightOk =
    declaredHeight[clip]?.[dir] !== undefined &&
    Math.abs(declaredHeight[clip][dir] - row.height / cell) <= TOLERANCE;
  if (!footOk || !heightOk) mismatches += 1;
  outRows.push({
    clip,
    dir,
    count,
    foot: fraction(row.foot, cell),
    footRange: `${fmt(row.footMin)}–${fmt(row.footMax)}`,
    height: fraction(row.height, cell),
    status: footOk && heightOk ? "ok" : "MISMATCH",
  });
}

console.log(
  "| clip | dir | frames | foot (median) | foot range | body height | status |",
);
console.log("|---|---|---|---|---|---|---|");
for (const row of outRows) {
  console.log(
    `| ${row.clip} | ${row.dir} | ${row.count} | ${row.foot} | ${row.footRange} | ${row.height} | ${row.status} |`,
  );
}

const frameMismatches = [];
let frameEntries = 0;
for (const row of rows) {
  if (!MOVING_CLIPS.includes(row.clip)) continue;
  for (const frame of row.frames) {
    frameEntries += 1;
    const declared = declaredFrameFoot[row.clip]?.[row.dir]?.[frame.index];
    if (declared === undefined) {
      frameMismatches.push(
        `${row.clip} ${row.dir} f${frame.index}: missing per-frame foot entry (measured ${frame.foot} px)`,
      );
    } else if (Math.abs(declared - frame.foot) > 1e-9) {
      frameMismatches.push(
        `${row.clip} ${row.dir} f${frame.index}: declared ${declared} px, measured ${frame.foot} px`,
      );
    }
  }
}

for (const line of frameMismatches) console.error(line);
if (frameMismatches.length > 0) {
  console.error(
    `\n${frameMismatches.length} of ${frameEntries} per-frame foot entries disagree with the sheets.`,
  );
}
if (mismatches > 0) {
  console.error(
    `\n${mismatches} clip/facing entries disagree with the sheets.`,
  );
}
if (frameMismatches.length > 0 || mismatches > 0) process.exit(1);

console.log(`\nAll ${outRows.length} clip/facing entries match the sheets.`);
console.log(`All ${frameEntries} per-frame foot entries match the sheets.`);
