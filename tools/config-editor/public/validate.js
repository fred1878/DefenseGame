/* Save-time validation for Config Studio.
 *
 * The editor only writes values into keys that already exist, so the risk is never the
 * file's shape — it is a value that JSON can hold but the game's loader cannot use:
 * `1e999` becomes Infinity (which JSON.stringify quietly writes as null), a text field
 * emptied, a damage of 0, a `null` from a cleared field.
 *
 * The rules here mirror what boot enforces in `src/core/data/normalize*.ts` and
 * `assertEnemyResolvedCombat`, so a save that passes this cannot break the load.
 */
window.CONFIG_VALIDATE = (() => {
  /** Behaviours that must author `combat.melee.meleeChaseStandoffWu` (src/core/enemyTuning.ts). */
  const MELEE_CHASE = new Set(["meleeChaser", "bruiser", "wallSiege", "charger", "ward", "rangedHybrid"]);

  const ENEMY_REQUIRED = [
    "hp",
    "speedWu",
    "damage",
    "bodyRadiusWu",
    "weight",
    "challengeRating",
    "behavior",
    "textureKey",
    "damageType",
    "combat",
  ];

  function walk(value, path, out) {
    if (value === null || value === undefined) {
      out.push({ path, message: "must not be null" });
      return;
    }
    if (typeof value === "number") {
      if (!Number.isFinite(value)) out.push({ path, message: "must be a finite number" });
      return;
    }
    if (typeof value === "string") {
      if (!value.trim()) out.push({ path, message: "must not be empty" });
      return;
    }
    if (typeof value !== "object") return;
    if (Array.isArray(value)) {
      value.forEach((item, i) => walk(item, `${path}[${i}]`, out));
      return;
    }
    for (const [key, item] of Object.entries(value)) walk(item, path ? `${path}.${key}` : key, out);
  }

  function validateEnemies(doc, ctx, out) {
    for (const [id, row] of Object.entries(doc)) {
      if (!row || typeof row !== "object") {
        out.push({ path: id, message: "must be an object" });
        continue;
      }
      for (const key of ENEMY_REQUIRED) {
        if (!(key in row)) out.push({ path: `${id}.${key}`, message: "is required" });
      }
      if (Number.isFinite(row.challengeRating) && row.challengeRating < 0) {
        out.push({ path: `${id}.challengeRating`, message: "must be 0 or more" });
      }
      if (Number.isFinite(row.damage) && !(row.damage > 0)) {
        out.push({ path: `${id}.damage`, message: "must be more than 0" });
      }
      if (Number.isFinite(row.breachDetourCells) && row.breachDetourCells < 0) {
        out.push({ path: `${id}.breachDetourCells`, message: "must be 0 or more" });
      }
      if (Number.isFinite(row.structureDamageMul) && !(row.structureDamageMul > 0)) {
        out.push({ path: `${id}.structureDamageMul`, message: "must be more than 0" });
      }
      if (ctx.behaviors?.length && row.behavior && !ctx.behaviors.includes(row.behavior)) {
        out.push({ path: `${id}.behavior`, message: `must be one of ${ctx.behaviors.join(", ")}` });
      }
      if (ctx.damageTypes?.length && row.damageType && !ctx.damageTypes.includes(row.damageType)) {
        out.push({ path: `${id}.damageType`, message: `must be one of ${ctx.damageTypes.join(", ")}` });
      }
      if (MELEE_CHASE.has(row.behavior)) {
        const gap = row.combat?.melee?.meleeChaseStandoffWu;
        const at = `${id}.combat.melee.meleeChaseStandoffWu`;
        if (gap === undefined) out.push({ path: at, message: "is required for this behaviour" });
        else if (Number.isFinite(gap) && gap < 0) out.push({ path: at, message: "must be 0 or more" });
      }
    }
  }

  /** Mirrors `normalizeStructures`: at least 3 tiers per type, one cap/tier row per Yard level. */
  function validateStructures(doc, _ctx, out) {
    const caps = doc.maxStructuresByYardLevel;
    const tiers = doc.tierByYardLevel;
    const topTier = Math.max(
      3,
      ...Object.values(doc.types || {}).map((t) => (Array.isArray(t?.levels) ? t.levels.length : 0)),
    );
    if (!Array.isArray(caps) || caps.length < 3) {
      out.push({ path: "maxStructuresByYardLevel", message: "needs one entry per yard level (at least 3)" });
    }
    if (!Array.isArray(tiers) || tiers.length < 3) {
      out.push({ path: "tierByYardLevel", message: "needs one entry per yard level (at least 3)" });
    }
    if (Array.isArray(caps) && Array.isArray(tiers) && caps.length !== tiers.length) {
      out.push({ path: "tierByYardLevel", message: `must match maxStructuresByYardLevel (${caps.length} entries)` });
    }
    (Array.isArray(tiers) ? tiers : []).forEach((t, i) => {
      if (!Number.isFinite(t) || t < 1 || t > topTier) {
        out.push({ path: `tierByYardLevel.${i}`, message: `must be a tier 1..${topTier}` });
      }
    });
    for (const [id, t] of Object.entries(doc.types || {})) {
      if (!t || typeof t !== "object") continue;
      const levels = Array.isArray(t.levels) ? t.levels : [];
      if (levels.length < 3) out.push({ path: `types.${id}.levels`, message: "needs at least 3 levels" });
      if (!Number.isInteger(t.w) || !Number.isInteger(t.h) || !(t.w > 0) || !(t.h > 0)) {
        out.push({ path: `types.${id}.w`, message: "footprint must be whole tiles" });
      }
      if (!Number.isFinite(t.yardLevel) || t.yardLevel < 1) {
        out.push({ path: `types.${id}.yardLevel`, message: "must be 1 or more" });
      }
      if (!Number.isFinite(t.maxPerLayout) || t.maxPerLayout < 0) {
        out.push({ path: `types.${id}.maxPerLayout`, message: "must be 0 or more" });
      }
      if (t.solid) {
        levels.forEach((lv, i) => {
          if (!(lv?.hp > 0)) out.push({ path: `types.${id}.levels.${i}.hp`, message: "a solid type needs hp > 0" });
        });
      }
    }
  }

  /** `buildings.json`: every level has a cost, and `maxLevel` counts them. */
  function validateBuildings(doc, _ctx, out) {
    for (const [id, b] of Object.entries(doc)) {
      if (!b || typeof b !== "object") continue;
      const costs = Array.isArray(b.costByLevel) ? b.costByLevel : [];
      if (costs.length < 1) out.push({ path: `${id}.costByLevel`, message: "needs at least 1 level" });
      if (b.maxLevel !== costs.length) {
        out.push({ path: `${id}.maxLevel`, message: `must match costByLevel (${costs.length} levels)` });
      }
      costs.forEach((c, i) => {
        if (!Number.isFinite(c) || c < 0) out.push({ path: `${id}.costByLevel.${i}`, message: "must be 0 or more" });
      });
    }
  }

  const BY_FILE = { "enemies.json": validateEnemies, "structures.json": validateStructures, "buildings.json": validateBuildings };

  /** Issues in one document: [{ path, message }]. `path` matches the editor's data-path. */
  function validate(file, doc, ctx = {}) {
    const out = [];
    walk(doc, "", out);
    BY_FILE[file]?.(doc, ctx, out);
    const seen = new Set();
    return out.filter((issue) => {
      const key = `${issue.path}|${issue.message}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  return { validate, MELEE_CHASE };
})();
