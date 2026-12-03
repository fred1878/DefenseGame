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

  const BY_FILE = { "enemies.json": validateEnemies };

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
