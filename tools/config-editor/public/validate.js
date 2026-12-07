/* Save-time validation for Config Studio.
 *
 * The editor only writes values into keys that already exist (plus rows and keys
 * added on purpose), so the risk is never the file's shape — it is a value that
 * JSON can hold but the game's loader cannot use: `1e999` becomes Infinity (which
 * JSON.stringify quietly writes as null), a text field emptied, a damage of 0, a
 * `null` from a cleared field, a cost written as 12.5 where boot wants a whole
 * number, a wave group pointing at an enemy that was just deleted.
 *
 * The rules here mirror what boot enforces in `src/core/data/normalize*.ts` and
 * `assertEnemyResolvedCombat`, and `validateAll` adds the references that only
 * make sense across files.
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

  const whole = (v) => Number.isInteger(v);

  /** Json with sorted keys, so key order never decides whether two entries match. */
  function stableKey(value) {
    if (Array.isArray(value)) return `[${value.map(stableKey).join(",")}]`;
    if (value && typeof value === "object") {
      const keys = Object.keys(value).sort();
      return `{${keys.map((k) => `${JSON.stringify(k)}:${stableKey(value[k])}`).join(",")}}`;
    }
    return JSON.stringify(value) ?? "null";
  }

  /**
   * One comparable entry per modifier, proc and behaviour, counted rather than
   * deduped: a rank may add a second copy of a bonus it already carries, and
   * dropping one of the copies is still a drop.
   */
  function effectEntries(effect) {
    if (!effect || typeof effect !== "object") return [];
    const out = [];
    for (const m of Array.isArray(effect.modifiers) ? effect.modifiers : []) {
      out.push({ key: `modifier:${stableKey(m)}`, label: `${m?.stat} ${m?.value} (modifier)` });
    }
    for (const p of Array.isArray(effect.procs) ? effect.procs : []) {
      out.push({ key: `proc:${stableKey(p)}`, label: `${p?.kind} (proc)` });
    }
    for (const a of Array.isArray(effect.abilities) ? effect.abilities : []) {
      out.push({ key: `ability:${stableKey(a)}`, label: `${a?.kind} (behaviour)` });
    }
    return out;
  }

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

  /** Root scalars boot requires (`STRUCTURES_ROOT_BOOT_KEYS`). */
  const STRUCTURES_ROOT = [
    "buildRowMin",
    "buildRowMax",
    "buildRowMinYard3",
    "buildRowMaxYard3",
    "heroClearingColMin",
    "heroClearingColMax",
    "heroClearingRowMin",
    "heroClearingRowMax",
    "refundPct",
    "ruinRebuildPct",
    "repairGoldPerHp",
    "repairChargePct",
    "structureWinWearPct",
    "yardUnlockNight",
    "maxStructuresByYardLevel",
    "tierByYardLevel",
    "maxSavedLayouts",
    "layoutNameMaxLen",
    "sandboxMaxStructures",
    "turretBoltSpeedWu",
    "breach",
    "types",
  ];
  const STRUCTURES_WHOLE = [
    "buildRowMin",
    "buildRowMax",
    "buildRowMinYard3",
    "buildRowMaxYard3",
    "heroClearingColMin",
    "heroClearingColMax",
    "heroClearingRowMin",
    "heroClearingRowMax",
    "yardUnlockNight",
    "maxSavedLayouts",
  ];
  const STRUCTURES_NON_NEGATIVE = ["refundPct", "ruinRebuildPct", "repairGoldPerHp", "repairChargePct", "structureWinWearPct"];
  const STRUCTURES_POSITIVE = ["layoutNameMaxLen", "sandboxMaxStructures", "turretBoltSpeedWu"];
  const BREACH_KEYS = [
    "defaultDetourCells",
    "detourScale",
    "hysteresis",
    "committedDiscount",
    "maxDetourCells",
    "structureDmgMul",
    "stallBreachMs",
  ];
  const LEVEL_OPTIONAL = [
    "damage",
    "cooldownMs",
    "charges",
    "rangeWu",
    "minRangeWu",
    "pierce",
    "slowPct",
    "slowMs",
    "radiusWu",
    "triggerWu",
  ];

  /** Mirrors `normalizeStructures`: at least 3 tiers per type, one cap/tier row per Yard level. */
  function validateStructures(doc, _ctx, out) {
    for (const key of STRUCTURES_ROOT) {
      if (!(key in doc)) out.push({ path: key, message: "is required by boot" });
    }
    for (const key of STRUCTURES_WHOLE) {
      if (key in doc && !whole(doc[key])) out.push({ path: key, message: "must be a whole number" });
    }
    for (const key of STRUCTURES_NON_NEGATIVE) {
      if (Number.isFinite(doc[key]) && doc[key] < 0) out.push({ path: key, message: "must be 0 or more" });
    }
    for (const key of STRUCTURES_POSITIVE) {
      if (Number.isFinite(doc[key]) && !(doc[key] > 0)) out.push({ path: key, message: "must be more than 0" });
    }
    if (doc.buildRowMin > doc.buildRowMax) {
      out.push({ path: "buildRowMin", message: "must not be past buildRowMax" });
    }
    if (doc.buildRowMinYard3 > doc.buildRowMaxYard3) {
      out.push({ path: "buildRowMinYard3", message: "must not be past buildRowMaxYard3" });
    }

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
    (Array.isArray(caps) ? caps : []).forEach((c, i) => {
      if (!whole(c) || c < 0) out.push({ path: `maxStructuresByYardLevel.${i}`, message: "must be a whole number, 0 or more" });
    });
    (Array.isArray(tiers) ? tiers : []).forEach((t, i) => {
      if (!whole(t) || t < 1 || t > topTier) {
        out.push({ path: `tierByYardLevel.${i}`, message: `must be a whole tier 1..${topTier}` });
      }
    });

    const breach = doc.breach;
    if (breach && typeof breach === "object") {
      for (const key of BREACH_KEYS) {
        if (!(key in breach)) out.push({ path: `breach.${key}`, message: "is required by boot" });
      }
      for (const key of ["hysteresis", "committedDiscount"]) {
        const v = breach[key];
        if (Number.isFinite(v) && !(v > 0 && v <= 1)) {
          out.push({ path: `breach.${key}`, message: "must be more than 0 and at most 1" });
        }
      }
      for (const key of ["defaultDetourCells", "stallBreachMs"]) {
        if (Number.isFinite(breach[key]) && breach[key] < 0) {
          out.push({ path: `breach.${key}`, message: "must be 0 or more" });
        }
      }
      for (const key of ["detourScale", "maxDetourCells", "structureDmgMul"]) {
        if (Number.isFinite(breach[key]) && !(breach[key] > 0)) {
          out.push({ path: `breach.${key}`, message: "must be more than 0" });
        }
      }
      if (Number.isFinite(breach.defaultDetourCells) && Number.isFinite(breach.maxDetourCells) && breach.defaultDetourCells > breach.maxDetourCells) {
        out.push({ path: "breach.defaultDetourCells", message: "must not exceed breach.maxDetourCells" });
      }
    }

    for (const [id, t] of Object.entries(doc.types || {})) {
      if (!t || typeof t !== "object") continue;
      const levels = Array.isArray(t.levels) ? t.levels : [];
      if (typeof t.solid !== "boolean") out.push({ path: `types.${id}.solid`, message: "must be true or false" });
      if (!Number.isInteger(t.w) || !Number.isInteger(t.h) || !(t.w > 0) || !(t.h > 0)) {
        out.push({ path: `types.${id}.w`, message: "footprint must be whole tiles" });
      }
      if (!whole(t.yardLevel) || t.yardLevel < 1) {
        out.push({ path: `types.${id}.yardLevel`, message: "must be a whole number, 1 or more" });
      }
      if (!whole(t.maxPerLayout) || t.maxPerLayout < 0) {
        out.push({ path: `types.${id}.maxPerLayout`, message: "must be a whole number, 0 or more" });
      }
      if (levels.length < 3) out.push({ path: `types.${id}.levels`, message: "needs at least 3 levels" });
      levels.forEach((lv, i) => {
        const at = `types.${id}.levels.${i}`;
        if (Number.isFinite(lv?.hp) && lv.hp < 0) out.push({ path: `${at}.hp`, message: "must be 0 or more" });
        if (t.solid && !(lv?.hp > 0)) out.push({ path: `${at}.hp`, message: "a solid type needs hp > 0" });
        if (!whole(lv?.cost) || lv.cost < 0) out.push({ path: `${at}.cost`, message: "must be a whole number, 0 or more" });
        for (const key of LEVEL_OPTIONAL) {
          const v = lv?.[key];
          if (v === undefined) continue;
          if (Number.isFinite(v) && v < 0) out.push({ path: `${at}.${key}`, message: "must be 0 or more" });
          if (key === "slowPct" && Number.isFinite(v) && v > 100) out.push({ path: `${at}.${key}`, message: "must be at most 100" });
        }
      });
    }
  }

  /** `buildings.json`: every level has a whole cost, and `maxLevel` counts them. */
  function validateBuildings(doc, _ctx, out) {
    for (const [id, b] of Object.entries(doc)) {
      if (!b || typeof b !== "object") continue;
      const costs = Array.isArray(b.costByLevel) ? b.costByLevel : [];
      if (costs.length < 1) out.push({ path: `${id}.costByLevel`, message: "needs at least 1 level" });
      if (!whole(b.maxLevel) || b.maxLevel !== costs.length) {
        out.push({ path: `${id}.maxLevel`, message: `must be a whole number matching costByLevel (${costs.length} levels)` });
      }
      costs.forEach((c, i) => {
        if (!whole(c) || c < 0) out.push({ path: `${id}.costByLevel.${i}`, message: "must be a whole number, 0 or more" });
      });
    }
  }

  /** Attunement tiers per tree: `ATTUNEMENT_TIERS` in `src/talents/talentTypes.ts`. */
  const ATTUNEMENT_TIERS = 3;

  const TALENTS_CONFIG_KEYS = [
    "pointsPerNightWon",
    "pointsPerNightLost",
    "startingPoints",
    "rowGates",
    "treeCap",
    "capstoneAttunement",
    "pactGates",
    "freeResetAfterLoss",
  ];
  const TALENTS_TREE_KEYS = ["id", "name", "icon", "nodes", "attunement"];
  const TALENTS_NODE_KEYS = ["id", "name", "icon", "station", "maxRank", "description"];

  /** A ladder boot reads as non-empty, non-negative and strictly ascending (`ladder`). */
  function checkLadder(values, path, out) {
    if (!Array.isArray(values)) return;
    if (values.length === 0) {
      out.push({ path, message: "needs at least one rung" });
      return;
    }
    values.forEach((v, i) => {
      if (Number.isFinite(v) && v < 0) out.push({ path: `${path}.${i}`, message: "must be 0 or more" });
      if (i > 0 && Number.isFinite(v) && Number.isFinite(values[i - 1]) && v <= values[i - 1]) {
        out.push({ path: `${path}.${i}`, message: "must be above the rung before it" });
      }
    });
  }

  /**
   * Mirrors `normalizeTalents` (`src/core/data/normalizeTalents.ts`): one
   * attunement row per tree, unique node ids across every tree, chains that
   * point down the same tree (never later, never looping), pick-one groups
   * inside one station, and the pact pairing rules. A talent link is exactly
   * the kind of reference a delete or a hand edit breaks at boot.
   */
  function validateTalents(doc, _ctx, out) {
    const add = (path, message) => out.push({ path, message });
    if (!doc || typeof doc !== "object") return;
    for (const key of ["config", "trees", "pacts"]) {
      if (!(key in doc)) add(key, "is required by boot");
    }
    const config = doc.config && typeof doc.config === "object" ? doc.config : null;
    const gates = Array.isArray(config?.rowGates) ? config.rowGates : [];
    const pactGates = Array.isArray(config?.pactGates) ? config.pactGates : [];
    if (config) {
      for (const key of TALENTS_CONFIG_KEYS) {
        if (!(key in config)) add(`config.${key}`, "is required by boot");
      }
      checkLadder(config.rowGates, "config.rowGates", out);
      checkLadder(config.pactGates, "config.pactGates", out);
      if (config.treeCap !== undefined && !(whole(config.treeCap) && config.treeCap > 0)) {
        add("config.treeCap", "must be a whole number, 1 or more");
      }
      const topGate = gates.length && Number.isFinite(gates[gates.length - 1]) ? gates[gates.length - 1] : null;
      if (topGate !== null && Number.isFinite(config.treeCap) && config.treeCap < topGate) {
        add("config.treeCap", `is below the last station gate (${topGate})`);
      }
    }

    const trees = Array.isArray(doc.trees) ? doc.trees : [];
    /** Node id -> where it sits, so a chain can be resolved across the file. */
    const ids = new Map();
    trees.forEach((tree, ti) => {
      if (!tree || typeof tree !== "object") return;
      const tpath = `trees.${ti}`;
      for (const key of TALENTS_TREE_KEYS) {
        if (!(key in tree)) add(`${tpath}.${key}`, "is required by boot");
      }
      const tiers = Array.isArray(tree.attunement) ? tree.attunement : null;
      if (tiers && tiers.length !== ATTUNEMENT_TIERS) {
        add(`${tpath}.attunement`, `lists ${tiers.length} tiers, boot expects ${ATTUNEMENT_TIERS}`);
      }
      const groups = new Map();
      (Array.isArray(tree.nodes) ? tree.nodes : []).forEach((node, ni) => {
        if (!node || typeof node !== "object") return;
        const npath = `${tpath}.nodes.${ni}`;
        for (const key of TALENTS_NODE_KEYS) {
          if (!(key in node)) add(`${npath}.${key}`, "is required by boot");
        }
        if (node.station !== undefined) {
          if (!(whole(node.station) && node.station > 0)) {
            add(`${npath}.station`, "must be a whole number, 1 or more");
          } else if (gates.length && node.station > gates.length) {
            add(`${npath}.station`, `is past the last station (config.rowGates lists ${gates.length})`);
          }
        }
        if (node.maxRank !== undefined && !(whole(node.maxRank) && node.maxRank > 0)) {
          add(`${npath}.maxRank`, "must be a whole number, 1 or more");
        }
        if (node.attunement !== undefined && !whole(node.attunement)) {
          add(`${npath}.attunement`, "must be a whole number");
        }
        // A pick-one group is one row of the tree, so it cannot span two stations.
        if (typeof node.group === "string" && node.group) {
          const station = whole(node.station) ? node.station : undefined;
          const seen = groups.get(node.group);
          if (seen !== undefined && seen !== station) {
            add(`${npath}.group`, `pick-one group "${node.group}" also sits at station ${seen}`);
          } else {
            groups.set(node.group, station);
          }
        }
        if (typeof node.id === "string" && node.id) {
          const first = ids.get(node.id);
          if (first) add(`${npath}.id`, `duplicate talent id "${node.id}" (also used at ${first.path})`);
          else ids.set(node.id, { treeId: tree.id, station: node.station, path: npath });
        }
      });
    });

    trees.forEach((tree, ti) => {
      if (!tree || typeof tree !== "object") return;
      (Array.isArray(tree.nodes) ? tree.nodes : []).forEach((node, ni) => {
        if (!node || typeof node !== "object") return;
        (Array.isArray(node.requires) ? node.requires : []).forEach((req, ri) => {
          if (!req || typeof req !== "object") return;
          const rpath = `trees.${ti}.nodes.${ni}.requires.${ri}`;
          if (req.minRank !== undefined && !(whole(req.minRank) && req.minRank > 0)) {
            add(`${rpath}.minRank`, "must be a whole number, 1 or more");
          }
          if (typeof req.node !== "string" || !req.node) return;
          const parent = ids.get(req.node);
          if (!parent) {
            add(`${rpath}.node`, `is not a node in talents.json ("${req.node}")`);
            return;
          }
          if (parent.treeId !== tree.id) {
            add(`${rpath}.node`, `"${req.node}" is in tree ${parent.treeId}, not ${tree.id}`);
            return;
          }
          if (whole(parent.station) && whole(node.station) && parent.station > node.station) {
            add(`${rpath}.node`, `"${req.node}" sits at a later station (${parent.station} > ${node.station})`);
          }
        });
      });
    });

    // Same-station chains can loop; every tree's graph must stay acyclic.
    trees.forEach((tree, ti) => {
      if (!tree || !Array.isArray(tree.nodes)) return;
      const entries = tree.nodes
        .map((node, ni) => ({ node, path: `trees.${ti}.nodes.${ni}` }))
        .filter((entry) => entry.node && typeof entry.node.id === "string");
      const byId = new Map(entries.map((entry) => [entry.node.id, entry]));
      const state = new Map();
      let reported = false;
      const visit = (id) => {
        if (reported) return;
        const seen = state.get(id);
        if (seen === "done") return;
        if (seen === "visiting") {
          const entry = byId.get(id);
          if (entry) {
            add(`${entry.path}.requires`, "has a dependency cycle");
            reported = true;
          }
          return;
        }
        state.set(id, "visiting");
        const entry = byId.get(id);
        (Array.isArray(entry?.node.requires) ? entry.node.requires : []).forEach((req) => {
          if (req && typeof req.node === "string" && byId.has(req.node)) visit(req.node);
        });
        state.set(id, "done");
      };
      entries.forEach((entry) => visit(entry.node.id));
    });

    const treeIds = new Set(trees.map((t) => t?.id).filter((id) => typeof id === "string"));
    const pactIds = new Set();
    const pairs = new Set();
    (Array.isArray(doc.pacts) ? doc.pacts : []).forEach((pact, pi) => {
      if (!pact || typeof pact !== "object") return;
      if (typeof pact.id === "string" && pact.id) {
        if (pactIds.has(pact.id)) add(`pacts.${pi}.id`, `duplicate pact id "${pact.id}"`);
        else pactIds.add(pact.id);
      }
      const list = Array.isArray(pact.trees) ? pact.trees : null;
      if (list) {
        if (list.length !== 2) {
          add(`pacts.${pi}.trees`, `needs exactly 2 trees (lists ${list.length})`);
        } else {
          if (list[0] === list[1]) add(`pacts.${pi}.trees`, "pairs a tree with itself");
          // Unknown trees are named by validateAll; only a known pair can repeat.
          if (list.every((id) => treeIds.has(id))) {
            const key = [...list].sort().join("+");
            if (pairs.has(key)) add(`pacts.${pi}.trees`, `duplicate pact for ${key}`);
            else pairs.add(key);
          }
        }
      }
      const ranks = Array.isArray(pact.ranks) ? pact.ranks : null;
      if (ranks && pactGates.length && ranks.length !== pactGates.length) {
        add(`pacts.${pi}.ranks`, `lists ${ranks.length} ranks, config.pactGates lists ${pactGates.length}`);
      }
      // Ranks stack: boot reads only the rank held (`pactEffectWith`), so every
      // rank has to repeat the bonuses below it or the next gate silently
      // un-buys them, and the pact card previews a held bonus as new.
      if (ranks) {
        for (let i = 1; i < ranks.length; i++) {
          const remaining = effectEntries(ranks[i - 1]);
          for (const entry of effectEntries(ranks[i])) {
            const at = remaining.findIndex((e) => e.key === entry.key);
            if (at >= 0) remaining.splice(at, 1);
          }
          if (remaining.length) {
            add(
              `pacts.${pi}.ranks.${i}`,
              `drops ${remaining[0].label} from rank ${i}; every rank must repeat the bonuses of the ranks below it`,
            );
          }
        }
      }
    });
  }

  const BY_FILE = {
    "enemies.json": validateEnemies,
    "structures.json": validateStructures,
    "buildings.json": validateBuildings,
    "talents.json": validateTalents,
  };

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

  /**
   * Every loaded document plus the ids that point between them. A dangling
   * reference is not a schema problem, but it fails at boot exactly the same way
   * — and deleting a row is how such a reference appears.
   */
  function validateAll(docs, ctx = {}) {
    const out = [];
    for (const [file, doc] of Object.entries(docs)) {
      if (doc === undefined || doc === null) continue;
      for (const issue of validate(file, doc, ctx)) out.push({ file, path: issue.path, message: issue.message });
    }
    const add = (file, path, message) => out.push({ file, path, message });
    const keysOf = (file, key) => new Set(Object.keys(docs[file]?.[key] || {}));
    const listOf = (file, key) => (Array.isArray(docs[file]?.[key]) ? docs[file][key] : []);

    const enemies = new Set(Object.keys(docs["enemies.json"] || {}));
    for (const [night, wave] of Object.entries(docs["waves.json"] || {})) {
      (wave?.groups || []).forEach((g, i) => {
        if (g?.enemyId && !enemies.has(g.enemyId)) {
          add("waves.json", `${night}.groups.${i}.enemyId`, `unknown enemy "${g.enemyId}"`);
        }
      });
    }

    const items = docs["items.json"] || {};
    const bases = new Set(Object.keys(items.bases || {}));
    for (const [id, unique] of Object.entries(items.uniques || {})) {
      if (unique?.baseId && !bases.has(unique.baseId)) {
        add("items.json", `uniques.${id}.baseId`, `unknown base "${unique.baseId}"`);
      }
    }
    const rarities = new Set(Object.keys(items.rarities || {}));
    for (const [table, def] of Object.entries(docs["loot.json"]?.tables || {})) {
      (def?.rarityByLevel || []).forEach((band, i) => {
        for (const rarity of Object.keys(band?.weights || {})) {
          if (rarities.size && !rarities.has(rarity)) {
            add("loot.json", `tables.${table}.rarityByLevel.${i}.weights.${rarity}`, `unknown rarity "${rarity}"`);
          }
        }
      });
    }

    const consumables = keysOf("consumables.json", "items");
    for (const [id, shop] of Object.entries(docs["shops.json"] || {})) {
      (shop?.consumables || []).forEach((entry, i) => {
        if (entry?.id && !consumables.has(entry.id)) {
          add("shops.json", `${id}.consumables.${i}.id`, `unknown consumable "${entry.id}"`);
        }
      });
    }

    const townBuildings = new Set(Object.keys(docs["town_buildings.json"] || {}));
    (docs["town_layout.json"]?.slots || []).forEach((slot, i) => {
      if (slot?.buildingId && !townBuildings.has(slot.buildingId)) {
        add("town_layout.json", `slots.${i}.buildingId`, `unknown town building "${slot.buildingId}"`);
      }
    });

    // A town prop's tap action resolves these against the other documents: `opensShop`
    // opens `shops.json[opensShop]`, `upgradeId` buys `buildings.json[upgradeId]`.
    const shopIds = new Set(Object.keys(docs["shops.json"] || {}));
    const buildingIds = new Set(Object.keys(docs["buildings.json"] || {}));
    for (const [id, b] of Object.entries(docs["town_buildings.json"] || {})) {
      if (typeof b?.opensShop === "string" && b.opensShop && !shopIds.has(b.opensShop)) {
        add("town_buildings.json", `${id}.opensShop`, `unknown shop "${b.opensShop}"; shops.json has ${[...shopIds].join(", ") || "none"}`);
      }
      if (typeof b?.upgradeId === "string" && b.upgradeId && !buildingIds.has(b.upgradeId)) {
        add("town_buildings.json", `${id}.upgradeId`, `unknown building "${b.upgradeId}"; buildings.json has ${[...buildingIds].join(", ") || "none"}`);
      }
    }

    // A shop level is bought by a building rung: the game caps purchases at
    // min(maxLevel, levels.length), so a paid level with no override row is inert.
    for (const [id, b] of Object.entries(docs["buildings.json"] || {})) {
      const shop = docs["shops.json"]?.[id];
      const costs = Array.isArray(b?.costByLevel) ? b.costByLevel : null;
      if (!shop || !costs || !costs.length) continue;
      if (!Array.isArray(shop.levels)) {
        add("shops.json", `${id}.levels`, `needs a levels array with one row per ${id} level (${costs.length} costs)`);
      } else if (shop.levels.length !== costs.length) {
        add("shops.json", `${id}.levels`, `needs one row per ${id} level (${costs.length} costs)`);
      }
    }

    const mapIds = new Set((docs["defense-maps.json"]?.maps || []).map((m) => m?.id).filter(Boolean));
    const defaultMap = docs["defense-maps.json"]?.defaultMapId;
    if (defaultMap && !mapIds.has(defaultMap)) {
      add("defense-maps.json", "defaultMapId", `unknown map "${defaultMap}"`);
    }

    const trees = listOf("talents.json", "trees");
    const treeIds = new Set(trees.map((t) => t?.id).filter(Boolean));
    (docs["talents.json"]?.pacts || []).forEach((pact, i) => {
      (pact?.trees || []).forEach((tree, j) => {
        if (!treeIds.has(tree)) add("talents.json", `pacts.${i}.trees.${j}`, `unknown talent tree "${tree}"`);
      });
    });

    const seen = new Set();
    return out.filter((issue) => {
      const key = `${issue.file}|${issue.path}|${issue.message}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  return { validate, validateAll, MELEE_CHASE };
})();
