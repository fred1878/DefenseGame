#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const wavesPath = path.join(process.cwd(), "public/data/waves.json");
const waves = JSON.parse(fs.readFileSync(wavesPath, "utf8"));
const template = structuredClone(waves["20"]);

const bumpGruntIndices = new Set([0, 11]);
for (let night = 21; night <= 25; night++) {
  const step = night - 20;
  const w = structuredClone(template);
  w.rewardGold = 2000 + step * 120;
  for (let i = 0; i < w.groups.length; i++) {
    const g = w.groups[i];
    if (
      bumpGruntIndices.has(i) ||
      g.enemyId === "grunt_t3" ||
      g.enemyId === "grunt_t4"
    ) {
      g.count = Math.min(g.count + step, g.count + 3);
    }
    if (step >= 3 && g.enemyId.includes("bruiser")) {
      g.count += 1;
    }
  }
  waves[String(night)] = w;
}

fs.writeFileSync(wavesPath, `${JSON.stringify(waves, null, 2)}\n`);
console.log("Added waves 21–25");
