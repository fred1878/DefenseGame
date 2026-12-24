/* Config Studio — editor for public/data.

   Two modes:
   - github:  connected with a token (github.js); Save commits the edited files
              to a new branch and opens a PR.
   - snapshot: offline demo from sample-data.js; edits stay in this tab.
*/
(() => {
  const SNAPSHOT = window.CONFIG_MOCK || null;
  const V = window.CONFIG_VALIDATE;
  const D = {};
  let counts = {};
  let PAGES = [];
  let mode = SNAPSHOT ? "snapshot" : "github";
  const canonical = {};        // data key -> JSON string at load, for Revert
  const fileShas = {};         // data key -> blob sha at load

  /* ------------------------------------------------------------------ model */
  const PAGE_DEFS = [
    { id: "enemies", group: "Content", badge: "EN", title: "Enemies", file: "enemies.json", kind: "enemies", count: () => counts.enemies },
    { id: "items", group: "Content", badge: "IT", title: "Items", file: "items.json", kind: "items", count: () => counts.items },
    { id: "waves", group: "Content", badge: "WV", title: "Waves", file: "waves.json", kind: "waves", count: () => counts.waves },
    { id: "talents", group: "Content", badge: "TA", title: "Talents", file: "talents.json", kind: "talents", count: () => counts.talents },
    { id: "spells", group: "Content", badge: "SP", title: "Spells", file: "spells.json", kind: "spells", count: () => counts.spells },
    { id: "consumables", group: "Content", badge: "CN", title: "Consumables", file: "consumables.json", kind: "consumables", count: () => counts.consumables },

    { id: "gameplay", group: "Rules", badge: "GP", title: "Gameplay", file: "gameplay.json", kind: "settings", count: () => leafCount(D.gameplay) },
    { id: "player", group: "Rules", badge: "PL", title: "Player", file: "player.json", kind: "player", count: () => Object.keys(D.player).length },
    { id: "loot", group: "Rules", badge: "LT", title: "Loot", file: "loot.json", kind: "loot", count: () => Object.keys(D.loot.tables).length },
    { id: "shops", group: "Rules", badge: "SH", title: "Shops", file: "shops.json", kind: "shops", count: () => Object.keys(D.shops).length },
    { id: "buildings", group: "Rules", badge: "BD", title: "Buildings", file: "buildings.json", kind: "buildings", count: () => Object.keys(D.buildings).length },
    { id: "structures", group: "Rules", badge: "ST", title: "Structures", file: "structures.json", kind: "structures", count: () => counts.structures },

    { id: "defense-maps", group: "World", badge: "MP", title: "Defense maps", file: "defense-maps.json", kind: "maps", count: () => counts.maps },
    { id: "town-layout", group: "World", badge: "TW", title: "Town layout", file: "town_layout.json", kind: "town", count: () => D.town_layout.slots.length },
    { id: "town-buildings", group: "World", badge: "TB", title: "Town buildings", file: "town_buildings.json", kind: "townBuildings", count: () => counts.town },

    { id: "damage-numbers", group: "Feel", badge: "DN", title: "Damage numbers", file: "damage-numbers.json", kind: "damage", count: () => Object.keys(D["damage-numbers"].styles).length },
    { id: "hit-flash", group: "Feel", badge: "HF", title: "Hit flash", file: "hit-flash.json", kind: "hitFlash", count: () => Object.keys(D["hit-flash"].families).length },
    {
      id: "enemy-ai", group: "Feel", badge: "AI", title: "Enemy AI", file: "enemy-ai.json", kind: "settings", count: () => leafCount(D["enemy-ai"]),
      sub: "Aggro, pathing and per-behaviour ranges.",
      link: { page: "enemies", label: "Open Enemies →", note: "Per-enemy combat windows live on <b>enemies.json</b>; these are the shared pursuit and pathing values." },
    },
    { id: "entity-physics", group: "Feel", badge: "PH", title: "Entity physics", file: "entity-physics.json", kind: "settings", count: () => leafCount(D["entity-physics"]), sub: "Nav clearance and knockback caps." },
    { id: "spell-input", group: "Feel", badge: "SI", title: "Spell input", file: "spell_input.json", kind: "settings", count: () => leafCount(D.spell_input), sub: "Stick gestures, aim assist and auto-cast." },
  ];

  function buildPages() {
    counts = {
      enemies: Object.keys(D.enemies).length,
      items: Object.keys(D.items.bases).length + Object.keys(D.items.affixes).length + Object.keys(D.items.uniques).length,
      bases: Object.keys(D.items.bases).length,
      affixes: Object.keys(D.items.affixes).length,
      uniques: Object.keys(D.items.uniques).length,
      families: Object.keys(D.items.families || {}).length,
      waves: Object.keys(D.waves).length,
      talents: (D.talents.trees || []).reduce((n, t) => n + (t.nodes || []).length, 0),
      spells: (D.spells.spells || D.spells || []).length,
      consumables: Object.keys(D.consumables.items || D.consumables || {}).length,
      structures: Object.keys(D.structures.types || {}).length,
      maps: D["defense-maps"].maps.length,
      town: Object.keys(D.town_buildings).length,
    };
    PAGES = PAGE_DEFS.map((p) => ({ ...p, count: p.count() }));
  }

  // Page ids that differ from their data key (`_` vs `-`, or a longer name).
  const DATA_KEYS = {
    "town-layout": "town_layout",
    "town-buildings": "town_buildings",
    "defense-maps": "defense-maps",
    "damage-numbers": "damage-numbers",
    "hit-flash": "hit-flash",
    "enemy-ai": "enemy-ai",
    "spell-input": "spell_input",
  };

  const state = {
    page: "enemies",
    mobile: false,
    device: "desktop",
    railOpen: false,
    dirty: 0,
    dirtyPages: new Set(),
    navQuery: "",
    search: "",
    enemy: null,
    enemyView: "list",
    itemTab: "bases",
    itemType: "all",
    item: null,
    night: null,
    group: 0,
    tree: null,
    node: null,
    affix: null,
    shop: null,
    spell: null,
    map: null,
    slot: null,
    damageStyle: null,
    pull: null,
    pullStatus: null,
    savedPull: null,
    sessionBranch: null,  // the branch this session's PR uses, so later saves append to it
    authError: null,      // set when GitHub refuses the saved token
    loadError: null,      // set when the configs could not be read (offline, rate limit, 5xx)
    issues: [],           // { page, path, message } for the loaded documents
    keyTarget: null,      // settings card waiting for a new key (null = root)
    diff: null,           // { docs, entries } waiting on the review sheet
    staleFiles: [],       // files whose base-branch blob changed since this tab read them
  };

  function hydrateState() {
    buildPages();
    buildVocab();
    RARITY_ORDER = Object.keys(D.items.rarities);
    state.enemy = Object.keys(D.enemies)[0];
    state.item = Object.keys(D.items.bases)[0];
    state.affix = Object.keys(D.items.affixes)[0];
    state.night = Object.keys(D.waves)[0];
    state.tree = D.talents.trees[0].id;
    state.shop = Object.keys(D.shops)[0];
    state.spell = D.spells.spells[0].id;
    state.map = D["defense-maps"].maps[0].id;
    state.damageStyle = Object.keys(D["damage-numbers"].styles)[0];
  }

  /* ---------------------------------------------------------------- helpers */
  const $ = (sel) => document.querySelector(sel);
  const esc = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const fmt = (v) => (typeof v === "number" && !Number.isInteger(v) ? String(+v.toFixed(3)) : String(v));
  const note = (html) => `<p class="note">${html}</p>`;

  const LABELS = {
    hp: "Hit points", maxHp: "Max HP", speedWu: "Move speed", damage: "Damage",
    damageType: "Damage type", behavior: "Behaviour", weight: "Loot weight",
    challengeRating: "Challenge rating", bodyRadiusWu: "Body radius", textureKey: "Texture key",
    placeholderArt: "Placeholder art", breachDetourCells: "Breach detour cells",
    displayName: "Display name", triggerRangeWu: "Trigger range", rangeWu: "Strike range",
    arcDeg: "Arc", windupMs: "Windup", activeMs: "Active", recoveryMs: "Recovery",
    cooldownMs: "Cooldown", critChancePct: "Crit chance", critDamagePct: "Crit damage",
    hitRangeWu: "Hit range", damagePct: "Damage", baseHp: "Base HP", hpPerLevel: "HP per level",
    winHealHp: "Win heal", eliteHpMul: "Elite HP multiplier",
    marginXWu: "Side margin", southInsetWu: "South inset", jitterYWu: "Spawn jitter",
    moveSpeedWu: "Move speed", meleeDamage: "Melee damage", rangedDamage: "Ranged damage",
    meleeStrikeRangeWu: "Strike range", meleeArcDeg: "Swing arc", rangedMaxRangeWu: "Max range",
    projectileSpeedWu: "Projectile speed", meleeKnockbackWu: "Melee knockback",
    rangedKnockbackWu: "Ranged knockback", autoAttackRangedRange: "Auto-attack range",
    targetTapRadiusWu: "Tap radius", playerHitInvulnMs: "Hit invulnerability",
    nightSpawnInvulnMs: "Spawn invulnerability", endlessPanelDefaultConcurrent: "Endless default concurrency",
    maxRolls: "Max rolls", minRolls: "Min rolls", rollWeights: "Roll weights",
    minItemLevelOffset: "Min ilvl offset", maxItemLevelOffset: "Max ilvl offset",
    inventoryCapacity: "Inventory capacity", sellBackPct: "Sell-back", lostNightGoldPct: "Gold lost on a lost night",
    itemCount: "Stock size", priceMulPct: "Price multiplier", rerollCost: "Reroll cost",
    requestCount: "Requests", startingPoints: "Starting points", pointsPerNightWon: "Points per night won",
    pointsPerNightLost: "Points per night lost", rowGates: "Station gates",
    capstoneAttunement: "Capstone attunement", pactGates: "Pact gates", freeResetAfterLoss: "Free reset after a loss",
    baseDamage: "Base damage", playerAggroRadiusWu: "Aggro radius", playerChaseMemoryMs: "Chase memory",
    buildRowMin: "Build row min", buildRowMax: "Build row max", buildRowMinYard3: "Build row min (yard 3)",
    buildRowMaxYard3: "Build row max (yard 3)", heroClearingColMin: "Hero clearing col min",
    heroClearingColMax: "Hero clearing col max", heroClearingRowMin: "Hero clearing row min",
    heroClearingRowMax: "Hero clearing row max", refundPct: "Refund", ruinRebuildPct: "Ruin rebuild",
    repairHpPct: "Repair HP % of invested", repairChargePct: "Repair charge", structureWinWearPct: "Win wear",
    yardUnlockNight: "Yard unlock night", maxStructuresByYardLevel: "Max structures by yard level",
    tierByYardLevel: "Tier by yard level", maxSavedLayouts: "Saved layouts", layoutNameMaxLen: "Layout name length",
    sandboxMaxStructures: "Sandbox max structures", turretBoltSpeedWu: "Turret bolt speed",
    buildingDisplayScale: "Building display scale",
  };
  const human = (k) => LABELS[k] || k
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/\bWu\b/g, "WU").replace(/\bMs\b/g, "ms").replace(/\bHp\b/g, "HP")
    .replace(/\bAi\b/g, "AI").replace(/\bPct\b/g, "%").replace(/\bDeg\b/g, "°");
  const unitFor = (k) => {
    if (/Wu$/.test(k)) return "WU";
    if (/Ms$/.test(k)) return "ms";
    if (/Pct$/.test(k)) return "%";
    if (/Deg$/.test(k)) return "°";
    if (/Mul$/.test(k)) return "×";
    if (/Hp$|^hp$/i.test(k)) return "HP";
    return "";
  };
  function leafCount(o) {
    return Object.values(o).reduce((n, v) => n + (v && typeof v === "object" ? leafCount(v) : 1), 0);
  }
  const pageOf = (id) => PAGES.find((p) => p.id === id) || PAGES[0];
  const dataOf = (p) => D[DATA_KEYS[p.id] || p.id];
  const pageRoot = (id) => D[DATA_KEYS[id] || id];
  const keyOfFile = (file) => {
    const page = PAGES.find((p) => p.file === file);
    return page ? DATA_KEYS[page.id] || page.id : null;
  };

  /* ---------------------------------------------------------------- controls */
  let PATH = [];
  const at = (path, fn) => {
    const prev = PATH;
    PATH = path;
    try {
      return fn();
    } finally {
      PATH = prev;
    }
  };
  const pathOf = (key, base = PATH) => [...base, ...String(key).split(".")].join(".");

  function stepper(value, step, path, create = false) {
    return `<div class="stepper">
      <button data-act="step" data-delta="-1" aria-label="Decrease">−</button>
      <input type="number" value="${fmt(value)}" step="${step}" data-dirty-input${create ? " data-create-path" : ""} data-path="${esc(path)}">
      <button data-act="step" data-delta="1" aria-label="Increase">+</button>
    </div>`;
  }
  const toggle = (on, path) => `<button class="toggle ${on ? "on" : ""}" data-act="toggle" role="switch" aria-checked="${on}" data-path="${esc(path)}"></button>`;

  function field({ key, value, label, unit, type, step, options, labels, note: hint, path, create }) {
    const full = path || pathOf(key);
    let control;
    if (type === "bool") control = toggle(Boolean(value), full);
    else if (type === "enum") control = `<select class="select-input" data-dirty-input data-path="${esc(full)}">${(options || []).map((o) => `<option${o === value ? " selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
    else if (type === "text") control = `<input class="text-input" value="${esc(value)}" data-dirty-input data-path="${esc(full)}">`;
    else if (type === "long") control = `<textarea class="text-input textarea" rows="3" data-dirty-input data-path="${esc(full)}">${esc(value)}</textarea>`;
    else if (type === "chips") control = `<div class="chips">${(value || []).map((v) => `<span class="chip tiny">${esc(v)}</span>`).join("") || `<span class="k">—</span>`}</div>`;
    // A list of numbers is editable in place: one box per slot, keyed by its index.
    else if (type === "numbers") control = `<div class="num-array">${(value || []).map((v, i) => `<label class="num-cell">
        <span>${esc(labels?.[i] ?? arraySlotLabel(key, i))}</span>
        <input type="number" value="${fmt(v)}" step="${Number.isInteger(v) ? 1 : 0.1}" data-dirty-input data-path="${esc(`${full}.${i}`)}">
      </label>`).join("")}</div>`;
    else control = stepper(value, step ?? (Number.isInteger(value) ? 1 : 0.1), full, create);
    const u = unit ?? unitFor(key);
    return `<div class="field${type === "chips" || type === "numbers" || type === "long" ? " wide" : ""}${isMarked(full) ? " changed" : ""}">
      <div class="field-label"><span class="name">${esc(label ?? human(key))}</span>${u ? `<span class="unit">${esc(u)}</span>` : ""}</div>
      ${control}
      <div class="field-key">${esc(key)}</div>
      ${hint ? `<div class="field-note">${esc(hint)}</div>` : ""}
    </div>`;
  }
  /** Slot captions for a numeric list: yard-level tables read L1…, everything else 1… */
  const arraySlotLabel = (key, i) => (/ByYardLevel$/.test(key) ? `L${i + 1}` : `#${i + 1}`);
  const isNumberArray = (v) => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === "number");
  const arrayField = (key, value, base = PATH) =>
    field({ key, value, type: isNumberArray(value) ? "numbers" : "chips", path: pathOf(key, base) });
  function autoField(key, value, base = PATH) {
    if (Array.isArray(value)) return arrayField(key, value, base);
    if (typeof value === "boolean") return field({ key, value, type: "bool", path: pathOf(key, base) });
    if (typeof value === "number") return field({ key, value, path: pathOf(key, base) });
    return field({ key, value, type: "text", path: pathOf(key, base) });
  }
  const isScalar = (v) => v === null || typeof v !== "object";
  const isGroup = (v) => v && typeof v === "object" && !Array.isArray(v);
  const onHitPlayerKitIds = () =>
    (window.CONFIG_VALIDATE && window.CONFIG_VALIDATE.ENEMY_COMBAT_ON_HIT_KITS) || [];

  function isOnHitCombatKit(base) {
    const path = base.join(".");
    return onHitPlayerKitIds().some((kit) => path.endsWith(`.combat.${kit}`));
  }

  function onHitPlayerDebuffActions(arrayPath) {
    return `<div class="card-actions"><button class="btn subtle small" data-act="debuff-add" data-debuff-array-path="${esc(arrayPath)}">+ Player debuff</button></div>`;
  }

  function rowsOf(obj, skip = [], base = PATH) {
    const rows = Object.entries(obj)
      .filter(([k, v]) => !skip.includes(k) && (isScalar(v) || Array.isArray(v)))
      .map(([k, v]) => {
        if (k === "onHitPlayer" && Array.isArray(v)) {
          const arrayPath = [...base, k].join(".");
          const drop = (i) =>
            `<div class="card-actions"><button class="btn subtle danger small" data-act="debuff-del" data-debuff-array-path="${esc(arrayPath)}" data-debuff-index="${i}">Remove</button></div>`;
          return objectList(v, [...base, k], "Player debuff", drop) + onHitPlayerDebuffActions(arrayPath);
        }
        return autoField(k, v, base);
      })
      .join("");
    if (isOnHitCombatKit(base) && !Object.prototype.hasOwnProperty.call(obj, "onHitPlayer")) {
      const arrayPath = [...base, "onHitPlayer"].join(".");
      return `${rows}<div class="subhead">Player debuffs on hit</div><div class="k">None.</div>${onHitPlayerDebuffActions(arrayPath)}`;
    }
    return rows;
  }
  /** Smallest legal `onHitPlayer` row for a debuff kind (mirrors boot). */
  function debuffTemplate(kind) {
    const row = { kind, ms: 1000 };
    if (kind === "grievous") row.healReceivedPct = 25;
    else if (kind === "chilled" || kind === "dazed") row.slowPct = 25;
    else if (kind === "weakened") row.damageDealtPct = 25;
    return row;
  }

  function debuffRowsAt(arrayPath) {
    const segs = String(arrayPath).split(".");
    let node = dataRoot();
    for (const seg of segs.slice(0, -1)) node = node?.[seg];
    const key = segs[segs.length - 1];
    if (!node || typeof node !== "object") return null;
    if (!Array.isArray(node[key])) node[key] = [];
    return node[key];
  }

  function addOnHitPlayerDebuff(arrayPath) {
    const rows = debuffRowsAt(arrayPath);
    if (!rows) return;
    const template = debuffTemplate("grievous");
    const last = rows[rows.length - 1];
    if (last && typeof last === "object") rows.push(clone(last));
    else rows.push(template);
    structural(`${arrayPath}.${rows.length - 1}`);
    refresh();
    focusFirstUnder(`${arrayPath}.${rows.length - 1}`);
    toast("Added a player debuff row — set kind and duration");
  }

  function removeOnHitPlayerDebuff(arrayPath, index) {
    const segs = String(arrayPath).split(".");
    let parent = dataRoot();
    for (const seg of segs.slice(0, -1)) parent = parent?.[seg];
    const key = segs[segs.length - 1];
    const rows = parent?.[key];
    if (!Array.isArray(rows) || !rows[index]) return;
    rows.splice(index, 1);
    if (!rows.length) delete parent[key];
    structural(arrayPath);
    forgetAbsentRow(state.page, arrayPath);
    refresh();
  }

  function setDebuffKind(arrayPath, index, kind) {
    const segs = String(arrayPath).split(".");
    let node = dataRoot();
    for (const seg of segs) node = node?.[seg];
    const rows = Array.isArray(node) ? node : null;
    const row = rows?.[index];
    if (!row || typeof row !== "object") return;
    const next = debuffTemplate(kind);
    if (Number.isFinite(row.ms)) next.ms = row.ms;
    for (const key of Object.keys(next)) {
      if (key !== "kind" && row[key] !== undefined && key in next) next[key] = row[key];
    }
    if (JSON.stringify(next) === JSON.stringify(row)) return;
    rows[index] = next;
    structural(`${arrayPath}.${index}`);
    refresh();
  }

  /** An array of small objects (modifiers, mechanics, ranks, set thresholds): scalars editable. */
  function objectList(list, base, title, actions) {
    const debuffKinds = () =>
      (window.CONFIG_VALIDATE && window.CONFIG_VALIDATE.ON_HIT_PLAYER_DEBUFF_KINDS) || [];
    const arrayPath = base.join(".");
    const isDebuffList = arrayPath.endsWith(".onHitPlayer");
    return (list || []).map((entry, i) => {
      const rowBase = [...base, i];
      const kinds = debuffKinds();
      const kindRow =
        entry && typeof entry === "object" && "kind" in entry && kinds.length
          ? isDebuffList
            ? `<div class="field${isMarked(pathOf("kind", rowBase)) ? " changed" : ""}">
                <div class="field-label"><span class="name">Kind</span></div>
                <select class="select-input" data-debuff-kind data-debuff-index="${i}" data-debuff-array-path="${esc(arrayPath)}">
                  ${kinds.map((k) => `<option${k === entry.kind ? " selected" : ""}>${esc(k)}</option>`).join("")}
                </select>
                <div class="field-key">kind</div>
              </div>`
            : field({
                key: "kind",
                value: entry.kind,
                type: "enum",
                options: kinds,
                path: pathOf("kind", rowBase),
              })
          : "";
      return `<div class="subblock">
      <div class="subhead">${esc(title)} ${i + 1}</div>
      ${kindRow}
      ${rowsOf(entry || {}, ["kind"], rowBase)}
      ${actions ? actions(i) : ""}
    </div>`;
    }).join("");
  }

  /* ---------------------------------------------------------------- editing */
  function dataRoot() {
    return dataOf(pageOf(state.page));
  }

  /** Write a dotted path into one document root; only keys that already exist. */
  function setPathIn(root, pathStr, raw) {
    const segs = String(pathStr).split(".");
    let node = root;
    for (let i = 0; i < segs.length - 1; i += 1) {
      if (node == null) return false;
      node = node[segs[i]];
    }
    const last = segs[segs.length - 1];
    if (node == null || !(last in node)) return false;
    const current = node[last];
    // A blank number input is not 0: a number input rejects "1e999" and reports "",
    // and writing 0 there would silently commit a value nobody typed.
    if (typeof current === "number") {
      const num = typeof raw === "string" && !raw.trim() ? NaN : Number(raw);
      if (!Number.isFinite(num)) return false;
      if (current === num) return false;
      node[last] = num;
      return true;
    }
    const value = typeof current === "boolean" ? Boolean(raw) : String(raw);
    if (current === value) return false;
    node[last] = value;
    return true;
  }

  /** Write a dotted path (relative to the page's data root) into the live doc. */
  const setPath = (pathStr, raw) => setPathIn(dataRoot(), pathStr, raw);

  /** Write a value, creating a key that is missing (used when re-applying edits). */
  function putPath(root, pathStr, value) {
    const segs = String(pathStr).split(".");
    let node = root;
    for (let i = 0; i < segs.length - 1; i += 1) {
      if (node == null || typeof node !== "object") return false;
      node = node[segs[i]];
    }
    if (node == null || typeof node !== "object") return false;
    node[segs[segs.length - 1]] = value;
    return true;
  }

  function valueAt(root, pathStr) {
    return String(pathStr).split(".").reduce((node, seg) => (node == null ? undefined : node[seg]), root);
  }

  /** Remove a leaf key (optional fields); returns false when nothing was deleted. */
  function deletePathIn(root, pathStr) {
    const segs = String(pathStr).split(".");
    let node = root;
    for (let i = 0; i < segs.length - 1; i += 1) {
      if (node == null) return false;
      node = node[segs[i]];
    }
    const last = segs[segs.length - 1];
    if (node == null || !(last in node)) return false;
    delete node[last];
    return true;
  }

  const deletePath = (pathStr) => deletePathIn(dataRoot(), pathStr);

  const clone = (value) => JSON.parse(JSON.stringify(value));

  /** `base`, or `base_2`, `base_3`… so a duplicate never overwrites its source. */
  function uniqueId(map, base) {
    if (!(base in map)) return base;
    let n = 2;
    while (`${base}_${n}` in map) n += 1;
    return `${base}_${n}`;
  }

  const fmtChange = (value) => {
    if (value === undefined) return "∅";
    if (value && typeof value === "object") return Array.isArray(value) ? `[${value.length}]` : "{…}";
    return String(value);
  };

  /** Flag the field the input belongs to without touching the loaded document. */
  function markFieldInvalid(el, message) {
    const field = el.closest(".field");
    if (!field) return;
    field.classList.add("invalid");
    field.title = `${el.dataset.path} ${message}`;
    el.setAttribute("aria-invalid", "true");
  }
  /**
   * Write one input's value into the live doc. Typing and the stepper buttons both
   * come through here, so an opt-in key (`data-create-path`) is created either way
   * and a blank number box is refused instead of written as 0.
   */
  function commitInput(el) {
    if (el.type === "number" && el.value.trim() === "") {
      if (el.hasAttribute("data-optional-clear") && deletePath(el.dataset.path)) {
        markDirty(el);
        return refresh();
      }
      return markFieldInvalid(el, "must be a number");
    }
    if (el.type === "number" && !Number.isFinite(Number(el.value))) {
      return markFieldInvalid(el, "must be a number");
    }
    if (el.hasAttribute("data-create-path") && valueAt(dataRoot(), el.dataset.path) === undefined) {
      const raw = el.type === "number" ? Number(el.value) : el.value;
      if (putPath(dataRoot(), el.dataset.path, raw)) markDirty(el);
      return undefined;
    }
    if (setPath(el.dataset.path, el.value)) markDirty(el);
    return undefined;
  }

  function derivedField(label, value, unit = "") {
    return `<div class="field">
      <div class="field-label"><span class="name">${esc(label)}</span>${unit ? `<span class="unit">${esc(unit)}</span>` : ""}</div>
      <div class="field-value">${esc(value)}</div>
      <div class="field-key">derived</div>
    </div>`;
  }
  function card(title, body, hint = "") {
    return `<section class="card"><header class="card-head"><span class="card-title">${esc(title)}</span>${hint ? `<span class="hint">${esc(hint)}</span>` : ""}</header><div class="card-body">${body}</div></section>`;
  }
  function pageHead(title, count, sub, actions = "") {
    return `<div class="page-head">
      <div><div class="page-title">${esc(title)} <span class="count">${esc(count)}</span></div>
      ${sub ? `<div class="page-sub">${sub}</div>` : ""}</div>
      ${actions ? `<div class="actions">${actions}</div>` : ""}
    </div>`;
  }
  const searchBox = (placeholder, value) => `<label class="search"><span>⌕</span><input placeholder="${esc(placeholder)}" value="${esc(value)}" data-act="search"></label>`;
  const valColors = (v) => (v > 0 ? "var(--green)" : v < 0 ? "var(--red)" : "var(--muted)");

  /* ---------------------------------------------------------------- chrome */
  function renderNav() {
    const q = state.navQuery.trim().toLowerCase();
    let html = "";
    let lastGroup = "";
    for (const p of PAGES) {
      if (q && !`${p.title} ${p.file} ${p.group}`.toLowerCase().includes(q)) continue;
      if (p.group !== lastGroup) {
        html += `<div class="nav-group">${p.group}</div>`;
        lastGroup = p.group;
      }
      const dirty = state.dirtyPages.has(p.id);
      html += `<button class="nav-item ${p.id === state.page ? "active" : ""} ${dirty ? "dirty" : ""}" data-act="page" data-page="${p.id}">
        <span class="nav-badge">${p.badge}</span>
        <span class="nav-label">${esc(p.title)}</span>
        <span class="nav-meta">${dirty ? `<i class="nav-dot"></i>` : ""}${p.count}</span>
      </button>`;
    }
    $("#nav").innerHTML = html || note(`No config matches “${esc(state.navQuery)}”.`);
  }

  function paintSave() {
    $("#saveBtn").innerHTML = state.dirty ? `Save changes <span class="n">${state.dirty}</span>` : "Saved";
    $("#saveBtn").disabled = state.dirty === 0;
    $("#dirtyFlag").textContent = state.dirty ? `${state.dirty} unsaved` : "all changes saved";
    $("#dirtyFlag").className = state.dirty ? "live" : "ok";
  }

  function paintSchema() {
    const n = state.issues.length;
    const pill = $("#schemaPill");
    pill.classList.toggle("bad", n > 0);
    pill.innerHTML = n ? `<span>!</span> ${n} issue${n === 1 ? "" : "s"}` : "<span>✓</span> schema ok";
    pill.title = n ? state.issues.slice(0, 5).map((i) => `${i.path} ${i.message}`).join("\n") : "";
  }

  /** Outline the fields on this page that the save would reject. */
  function paintIssues() {
    const here = new Map(state.issues.filter((i) => i.page === state.page).map((i) => [i.path, i.message]));
    for (const el of document.querySelectorAll("#page [data-path]")) {
      const field = el.closest(".field");
      const message = here.get(el.dataset.path);
      // Tables have no `.field` wrapper, so the input itself carries the mark.
      field?.classList.toggle("invalid", Boolean(message));
      el.classList.toggle("invalid-input", Boolean(message));
      if (message) {
        const note = `${el.dataset.path} ${message}`;
        if (field) field.title = note;
        el.title = note;
        el.setAttribute("aria-invalid", "true");
      } else {
        if (field) field.removeAttribute("title");
        el.removeAttribute("title");
        el.removeAttribute("aria-invalid");
      }
    }
  }

  /** Validate every loaded document (plus references between them), and paint it. */
  function validateDocs() {
    const docs = {};
    for (const p of PAGES) docs[p.file] = dataOf(p);
    const pageByFile = new Map(PAGES.map((p) => [p.file, p.id]));
    state.issues = V.validateAll(docs, { behaviors: BEHAVIORS, damageTypes: DAMAGE_TYPES })
      .map((issue) => ({ page: pageByFile.get(issue.file) || state.page, ...issue }));
    paintSchema();
    paintIssues();
    return state.issues;
  }

  function updateCrumb(p) {
    $("#crumbGroup").textContent = p.group;
    $("#crumbFile").textContent = p.file;
    $("#fileStatus").textContent = `public/data/${p.file}`;
    $("#rowStatus").textContent = `${p.count} entries`;
  }

  /**
   * A scroll offset lives on the node, so rebuilding the page drops it: picking
   * a night near the bottom of the night selector threw the list back to the
   * top. Elements marked `data-keep-scroll` keep the offset they had.
   */
  function pageScroll() {
    return [...$("#page").querySelectorAll("[data-keep-scroll]")].map((el) => ({
      key: el.dataset.keepScroll,
      top: el.scrollTop,
      left: el.scrollLeft,
    }));
  }

  function restorePageScroll(kept) {
    for (const { key, top, left } of kept) {
      const el = $("#page").querySelector(`[data-keep-scroll="${key}"]`);
      if (!el) continue;
      el.scrollTop = top;
      el.scrollLeft = left;
    }
  }

  function rerender() {
    const page = $("#page");
    const kept = pageScroll();
    page.innerHTML = renderPage(pageOf(state.page));
    restorePageScroll(kept);
    paintSave();
    paintSchema();
    paintIssues();
  }

  function setPage(id) {
    state.page = id;
    state.search = "";
    state.enemyView = "list";
    state.keyTarget = null;
    const p = pageOf(id);
    rerender();
    renderNav();
    updateCrumb(p);
    $("#page").scrollTop = 0;
    closeRail();
  }

  function closeRail() {
    state.railOpen = false;
    $("#rail").classList.remove("open");
    if (!$("#jsonDrawer").classList.contains("on")) $("#scrim").classList.remove("on");
  }

  /* ---------------------------------------------------------------- page: enemies */
  const ENEMY_LEAD = ["combat", "displayName", "behavior", "damageType", "textureKey", "placeholderArt", "weight", "challengeRating", "breachDetourCells"];
  let BEHAVIORS = [];
  let DAMAGE_TYPES = [];
  function buildVocab() {
    BEHAVIORS = [...new Set(Object.values(D.enemies).map((e) => e.behavior).filter(Boolean))];
    DAMAGE_TYPES = [...new Set(Object.values(D.enemies).map((e) => e.damageType).filter(Boolean))];
  }
  const enemyInitials = (e) => (e.displayName || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  function renderEnemies() {
    const all = Object.entries(D.enemies);
    const q = state.search.trim().toLowerCase();
    const list = all.filter(([id, e]) => !q || `${id} ${e.displayName || ""}`.toLowerCase().includes(q));
    if (!D.enemies[state.enemy] && all.length) state.enemy = all[0][0];

    const listHtml = list
      .map(([id, e]) => `<button class="entity-row ${id === state.enemy ? "on" : ""}" data-act="enemy" data-id="${id}">
        <span class="avatar">${esc(enemyInitials(e))}</span>
        <span class="entity-copy">
          <span class="entity-name">${esc(e.displayName || id)}</span>
          <span class="entity-id">${id}</span>
        </span>
        <span class="entity-vitals"><span class="vital hp">${e.hp}hp</span><span class="vital dmg">${e.damage}</span></span>
      </button>`)
      .join("");

    if (state.mobile) {
      if (state.enemyView === "detail") return renderEnemyDetail(state.enemy, D.enemies[state.enemy] || {});
      return pageHead("Enemies", counts.enemies, "Tap a body to edit its profile.", `<button class="btn" data-act="add">+ New enemy</button>`)
        + `<div class="list-toolbar">${searchBox("Search id or name…", state.search)}</div>`
        + `<div class="entity-list">${listHtml}</div>`
        + `<p class="note">Snapshot shows ${all.length} of ${counts.enemies} rows. The list shows HP, contact damage and tier at a glance; the editor is one tap away.</p>`;
    }
    return `<div class="split">
      <div class="split-list">
        <div class="list-toolbar">${searchBox("Search enemies…", state.search)}<span class="count">${list.length}/${counts.enemies}</span><button class="btn subtle small" data-act="add">+ New enemy</button></div>
        <div class="entity-list">${listHtml}</div>
      </div>
      <div class="split-detail">${renderEnemyDetail(state.enemy, D.enemies[state.enemy] || {})}</div>
    </div>`;
  }

  function renderEnemyDetail(id, e) {
    if (!Object.keys(e).length) return note("No enemy selected.");
    const coreKeys = Object.keys(e).filter((k) => !ENEMY_LEAD.includes(k) && typeof e[k] !== "object");
    const otherCombat = Object.entries(e.combat || {}).filter(([k]) => k !== "melee" && k !== "wall");
    const back = state.mobile ? `<div class="back-bar"><button data-act="back">← All enemies</button><span class="k">${esc(id)}</span></div>` : "";
    PATH = [id];

    return `${back}
      <div class="detail-head">
        <div>
          <h1>${esc(e.displayName || id)}</h1>
          <div class="id">${esc(id)}</div>
          <div class="chips">
            <span class="chip gold">${esc(e.behavior || "behaviour")}</span>
            <span class="chip blue">${esc(e.damageType || "untyped")}</span>
            <span class="chip">weight ${e.weight ?? "—"}</span>
            ${e.placeholderArt ? `<span class="chip amber">placeholder art</span>` : ""}
          </div>
        </div>
        <div class="actions">
          <button class="mini-btn" title="Duplicate" aria-label="Duplicate ${esc(id)}" data-act="enemy-dup" data-id="${esc(id)}">⧉</button>
          <button class="mini-btn" title="Delete" aria-label="Delete ${esc(id)}" data-act="enemy-del" data-id="${esc(id)}">🗑</button>
        </div>
      </div>

      <div class="hero-stats">
        <div class="hero-stat hp"><div class="lbl">Hit points</div><div class="val">${e.hp}<small>hp</small></div></div>
        <div class="hero-stat dmg"><div class="lbl">Damage</div><div class="val">${e.damage}<small>${esc(e.damageType || "")}</small></div></div>
        <div class="hero-stat spd"><div class="lbl">Move speed</div><div class="val">${e.speedWu}<small>WU/s</small></div></div>
        <div class="hero-stat"><div class="lbl">Challenge</div><div class="val">${e.challengeRating ?? "—"}</div></div>
      </div>

      <div class="grid-2">
        ${card("Identity", `
          ${field({ key: "displayName", value: e.displayName || "", type: "text", label: "Display name" })}
          ${field({ key: "behavior", value: e.behavior || BEHAVIORS[0], type: "enum", options: BEHAVIORS, label: "Behaviour" })}
          ${field({ key: "damageType", value: e.damageType || DAMAGE_TYPES[0], type: "enum", options: DAMAGE_TYPES, label: "Damage type" })}
          ${field({ key: "textureKey", value: e.textureKey || "", type: "text", label: "Texture key" })}
          ${field({ key: "placeholderArt", value: !!e.placeholderArt, type: "bool", label: "Placeholder art" })}
        `, "row fields")}
        ${card("Core stats", `
          ${coreKeys.map((k) => autoField(k, e[k])).join("")}
          ${field({ key: "weight", value: e.weight ?? 100, label: "Loot weight" })}
          ${field({ key: "bodyRadiusWu", value: e.bodyRadiusWu ?? 0, label: "Body radius" })}
          ${field({ key: "breachDetourCells", value: e.breachDetourCells ?? 0, label: "Breach detour cells", note: "Cells a breaching body walks around the wall." })}
        `, "shared row")}
        ${card("Melee attack", e.combat?.melee ? at([id, "combat", "melee"], () => rowsOf(e.combat.melee)) : note("This body has no melee block."), "combat.melee")}
        ${card("Wall attack", e.combat?.wall ? at([id, "combat", "wall"], () => rowsOf(e.combat.wall)) : note("No wall attack."), "combat.wall")}
        ${otherCombat
          .map(([k, v]) => at([id, "combat", k], () => card(human(k), isGroup(v) ? rowsOf(v) : autoField(k, v), `combat.${k}`)))
          .join("")}
        ${card("Behaviour link", `${note(`Behaviour <b>${esc(e.behavior)}</b> reads aggro, pathing and standoff values from <b>enemy-ai.json</b>.`)}<button class="btn" data-act="page" data-page="enemy-ai">Open Enemy AI →</button>`, "shared")}
      </div>`;
  }

  /* ---------------------------------------------------------------- page: items */
  const ITEM_TYPE_LABEL = { meleeWeapon: "Melee weapon", rangedWeapon: "Ranged weapon", helm: "Helm", chest: "Chest", hands: "Hands", legs: "Legs", boots: "Boots", ring: "Ring", trinket: "Trinket" };
  const itemTypeLabel = (t) => ITEM_TYPE_LABEL[t] || t;
  let RARITY_ORDER = [];
  const rarityColor = (r) => D.items.rarities[r]?.color || "#d4d4d8";

  // One profile per base: the short grid string and the inspector's stat lines.
  function baseProfile(b) {
    if (b.melee) {
      const d = b.melee;
      return {
        short: `${d.damage} dmg · ${((d.windupMs + d.activeMs + d.recoveryMs) / 1000).toFixed(2)}s · ${d.rangeWu} WU`,
        lines: [
          ["Damage", d.damage],
          ["Swing phases", `${d.windupMs} · ${d.activeMs} · ${d.recoveryMs} ms`],
          ["Range", `${d.rangeWu} WU · ${d.arcDeg}°`],
        ],
      };
    }
    if (b.ranged) {
      const d = b.ranged;
      return {
        short: `${d.damage} dmg · ${d.rangeWu} WU · ${d.projectileSpeedWu} WU/s`,
        lines: [
          ["Damage", d.damage],
          ["Range", `${d.rangeWu} WU`],
          ["Projectile", `${d.projectileSpeedWu} WU/s · ${esc(d.projectile || "")}`],
        ],
      };
    }
    const mods = b.modifiers || [];
    return {
      short: mods.map((m) => `${human(m.stat)} ${m.value > 0 ? "+" : ""}${m.value}`).join(" · ") || "—",
      lines: mods.map((m) => [human(m.stat), `${m.value > 0 ? "+" : ""}${m.value}`]),
    };
  }

  function renderItems() {
    const tabs = [
      ["bases", "Bases", counts.bases],
      ["affixes", "Affixes", counts.affixes],
      ["uniques", "Uniques", counts.uniques],
      ["families", "Families", Object.keys(D.items.families).length],
    ];
    const bodies = { bases: renderBases, affixes: renderAffixes, uniques: renderUniques, families: renderFamilies };

    return pageHead("Items", counts.bases + counts.affixes + counts.uniques,
      `${tabs.length} collections in <code>items.json</code> — one dense grid, one inspector.`,
      `<button class="btn" data-act="import-json">Import JSON</button><input id="itemsImport" type="file" accept="application/json,.json" hidden><button class="btn" data-act="add">+ Add base</button>`)
      + `<div class="tabs">${tabs
        .map(([id, label, n]) => `<button class="tab ${state.itemTab === id ? "on" : ""}" data-act="item-tab" data-tab="${id}">${label}<span class="n">${n}</span></button>`)
        .join("")}</div>`
      + (bodies[state.itemTab] || renderBases)();
  }

  function renderBases() {
    const bases = Object.entries(D.items.bases);
    const types = ["all", ...Object.keys(ITEM_TYPE_LABEL).filter((t) => bases.some(([, b]) => b.type === t))];
    const rows = bases.filter(([, b]) => state.itemType === "all" || b.type === state.itemType);
    if (!D.items.bases[state.item]) state.item = bases[0][0];
    const sel = D.items.bases[state.item];

    const table = `<div class="table-wrap">
      <table>
        <thead><tr>
          <th>Base</th><th>Slot</th><th class="hide-m">Subtype</th>
          <th class="num">ilvl</th><th class="num">Price</th><th class="hide-m">Stats</th>
        </tr></thead>
        <tbody>${rows
          .map(([id, b]) => `<tr class="row-click ${id === state.item ? "on" : ""}" data-act="item" data-id="${id}">
            <td><span class="row-name">${esc(b.name)}</span><span class="id block">${id}</span></td>
            <td><span class="chip tiny">${itemTypeLabel(b.type)}</span></td>
            <td class="hide-m"><span class="k">${esc(b.subtype || "—")}</span></td>
            <td class="num"><input class="cell-input" type="number" value="${b.minItemLevel ?? 1}" data-dirty-input data-path="bases.${id}.minItemLevel"></td>
            <td class="num"><input class="cell-input" type="number" value="${b.price ?? 0}" data-dirty-input data-path="bases.${id}.price"></td>
            <td class="hide-m"><span class="table-stat">${baseProfile(b).short}</span></td>
          </tr>`)
          .join("")}</tbody>
      </table>
    </div>`;

    const profile = sel ? baseProfile(sel) : null;
    const preview = profile ? `<aside class="item-preview" aria-label="Selected base">
      <div class="item-card">
        <div class="slot">${itemTypeLabel(sel.type)}${sel.subtype ? ` · ${esc(sel.subtype)}` : ""}</div>
        <h3>${esc(sel.name)}</h3>
        <div class="price">${sel.price}g · ilvl ${sel.minItemLevel}</div>
        <div class="item-stats">
          ${profile.lines.map(([k, v]) => `<div class="item-stat"><span>${esc(k)}</span><b>${v}</b></div>`).join("")}
        </div>
        <div class="note-line">Bases roll affixes; uniques are authored on top of them.</div>
      </div>
      <p class="note">Editing a base never touches authored uniques: they keep their own price and stats.</p>
    </aside>` : "";

    return `<div class="items-layout">
      <div class="stack">
        <div class="filter-row">
          ${types.map((t) => `<button class="chip ${state.itemType === t ? "gold" : ""}" data-act="item-type" data-type="${t}">${t === "all" ? "All slots" : itemTypeLabel(t)}</button>`).join("")}
          <span class="k filter-count">${rows.length} shown</span>
        </div>
        ${table}
        ${note(`Snapshot shows ${bases.length} of ${counts.bases} bases. Price and item level are editable in the table; pick a row to see its full stats.`)}
      </div>
      ${preview}
    </div>`;
  }

  const effectLabel = (effect) => effect?.stat
    || (effect?.proc ? `proc · ${effect.proc}` : "")
    || (effect?.mechanic ? `mechanic · ${typeof effect.mechanic === "string" ? effect.mechanic : effect.mechanic.kind}` : "")
    || (effect?.split ? `${effect.split} · ${effect.to}` : "")
    || "—";

  // Which params an effect carries comes from `V.affixParamKeys`, the same list
  // `validate.js` checks, so the inspector and the schema pill cannot drift.

  /** The value at `affixes.<id>.effect.<key>`, one segment at a time (keys hold dots). */
  const effectAt = (id, key) => key.split(".").reduce((node, seg) => (node == null ? undefined : node[seg]), D.items.affixes[id]?.effect);

  /**
   * One effect param: a band shows an editable `min`/`max` pair, a plain number
   * keeps the stepper. A count or a millisecond window is whole by boot's rule,
   * so its ends step by 1; every other value may carry fractional ends (2.5–3.5).
   */
  function paramControl(id, key, value) {
    const base = `affixes.${id}.effect.${key}`;
    const whole = V.isWholeBandParam(key);
    if (typeof value !== "object" || value === null) {
      return `<div class="param">${stepper(value ?? 0, whole ? 1 : 0.1, base)}
        <button class="mini-btn" data-act="param-band" data-path="${esc(base)}" title="Roll a band instead" aria-label="Make ${esc(key)} a rolled band">band</button>
      </div>`;
    }
    const step = whole ? 1 : 0.1;
    return `<div class="param band">
      <label class="param-end"><span>min</span><input class="cell-input" type="number" step="${step}" value="${fmt(value.min)}" data-dirty-input data-path="${esc(`${base}.min`)}"></label>
      <span class="x">–</span>
      <label class="param-end"><span>max</span><input class="cell-input" type="number" step="${step}" value="${fmt(value.max)}" data-dirty-input data-path="${esc(`${base}.max`)}"></label>
      <span class="chip tiny ${whole ? "amber" : "green"}">${whole ? "whole" : "2dp"}</span>
      <button class="mini-btn" data-act="param-fixed" data-path="${esc(base)}" title="Collapse to one value (keeps min)" aria-label="Make ${esc(key)} a fixed value">fixed</button>
    </div>`;
  }

  function paramField(id, key, value) {
    const path = `affixes.${id}.effect.${key}`;
    const leaf = key.split(".").pop();
    const label = key.startsWith("rider.") ? `Rider ${human(leaf)}` : human(leaf);
    // `human` already spells "decayMs" as "Decay ms" and "chancePct" as "Chance %",
    // so a separate unit chip would read "Decay msms".
    const unit = unitFor(leaf);
    const showUnit = unit && !label.toLowerCase().endsWith(unit.toLowerCase());
    return `<div class="field wide${isMarked(path) ? " changed" : ""}">
      <div class="field-label"><span class="name">${esc(label)}</span>${showUnit ? `<span class="unit">${esc(unit)}</span>` : ""}</div>
      ${paramControl(id, key, value)}
      <div class="field-key">${esc(path)}</div>
    </div>`;
  }

  function affixInspector(id) {
    const a = D.items.affixes[id];
    if (!a) return "";
    const effectKeys = V.affixParamKeys(a.effect);
    const effectCard = effectKeys.length
      ? card("Effect params", effectKeys.map((key) => paramField(id, key, effectAt(id, key))).join(""), "number or band")
      : card("Effect params", note(`${esc(effectLabel(a.effect))} carries no rolled band: boot reads its fixed fields as authored.`), "none");
    const tiers = (a.tiers || []).map((t, i) => `<tr>
      <td class="from"><input class="cell-input" type="number" min="1" step="1" value="${fmt(t.minItemLevel)}" data-dirty-input data-path="affixes.${id}.tiers.${i}.minItemLevel" aria-label="${esc(id)} tier ${i + 1} item level"></td>
      <td class="num"><input class="cell-input" type="number" step="${Number.isInteger(t.min) ? 1 : 0.1}" value="${fmt(t.min)}" data-dirty-input data-path="affixes.${id}.tiers.${i}.min" aria-label="${esc(id)} tier ${i + 1} min"></td>
      <td class="num"><input class="cell-input" type="number" step="${Number.isInteger(t.max) ? 1 : 0.1}" value="${fmt(t.max)}" data-dirty-input data-path="affixes.${id}.tiers.${i}.max" aria-label="${esc(id)} tier ${i + 1} max"></td>
    </tr>`).join("");
    return `<div class="stack spaced">
      ${card(`${a.label} · ${id}`, `<div class="chips">
        <span class="chip tiny ${a.position === "prefix" ? "gold" : "violet"}">${esc(a.position)}</span>
        <span class="chip tiny">${esc(effectLabel(a.effect))}</span>
        <span class="chip tiny">${(a.tiers || []).length} tiers</span>
        ${a.pool ? `<span class="chip tiny">${esc(a.pool)} pool</span>` : ""}
        ${a.trigger ? `<span class="chip tiny">${esc(a.trigger)}</span>` : ""}
      </div>`, "items.json")}
      <div class="grid-2">
        ${effectCard}
        ${card("Tiers", `<div class="table-wrap"><table>
          <thead><tr><th class="from">ilvl</th><th class="num">min</th><th class="num">max</th></tr></thead>
          <tbody>${tiers}</tbody>
        </table></div>`, "tiers[]")}
      </div>
    </div>`;
  }

  function renderAffixes() {
    const ids = Object.keys(D.items.affixes);
    if (!D.items.affixes[state.affix]) state.affix = ids[0] ?? null;
    const selected = state.affix;
    return `<div class="table-wrap"><table>
      <thead><tr><th>Affix</th><th>Position</th><th class="hide-m">Allowed slots</th><th class="num">Weight</th><th>Effect</th><th class="num hide-m">Tiers</th></tr></thead>
      <tbody>${Object.entries(D.items.affixes).map(([id, a]) => `<tr class="row-click ${id === selected ? "on" : ""}" data-act="affix" data-id="${id}">
        <td><span class="row-name">${esc(a.label)}</span><span class="id block">${id}</span></td>
        <td><span class="chip tiny ${a.position === "prefix" ? "gold" : "violet"}">${esc(a.position)}</span></td>
        <td class="hide-m"><span class="k">${(a.types || []).length} slots</span></td>
        <td class="num"><input class="cell-input" type="number" value="${a.weight ?? 0}" data-dirty-input data-path="affixes.${id}.weight"></td>
        <td>${esc(effectLabel(a.effect))}</td>
        <td class="num hide-m"><span class="k">${(a.tiers || []).length}</span></td>
      </tr>`).join("")}</tbody>
    </table></div>
    ${note(`Weights are relative inside one drop band. Pick a row to edit its effect params and tiers; a value field takes a band (<code class="k">{ min, max }</code>) whose ends may be fractional, while a count or millisecond window stays whole.`)}
    ${selected ? affixInspector(selected) : ""}`;
  }

  function renderUniques() {
    return `<div class="table-wrap"><table>
      <thead><tr><th>Unique</th><th>Rarity</th><th class="hide-m">Base</th><th class="num">ilvl</th><th class="num">Price</th><th>Payload</th></tr></thead>
      <tbody>${Object.entries(D.items.uniques).map(([id, u]) => `<tr>
        <td><span class="row-name">${esc(u.name)}</span><span class="id block">${id}</span></td>
        <td><span class="row-name"><i class="rarity-dot" style="background:${rarityColor(u.rarity)}"></i>${esc(u.rarity)}</span></td>
        <td class="hide-m"><span class="k">${esc(u.baseId)}</span></td>
        <td class="num"><input class="cell-input" type="number" value="${u.itemLevel}" data-dirty-input data-path="uniques.${id}.itemLevel"></td>
        <td class="num"><input class="cell-input" type="number" value="${u.price}" data-dirty-input data-path="uniques.${id}.price"></td>
        <td><span class="k">${(u.modifiers || []).length} modifiers · ${(u.procs || []).length} procs</span></td>
      </tr>`).join("")}</tbody>
    </table></div>
    ${note(`Unique chance comes from <code class="k">uniqueChanceByRarity</code> (magic 20% → legendary 100%), shifted by roll source.`)}`;
  }

  function renderFamilies() {
    return `<div class="grid-2">${Object.entries(D.items.families)
      .map(([id, f]) => at(["families", id], () => card(f.label || id, `
        ${field({ key: "label", value: f.label || "", type: "text", label: "Label" })}
        ${(f.bonuses || []).map((b, i) => `<div class="subblock">
          <div class="subhead">Threshold ${i + 1}</div>
          ${field({ key: "pieces", value: b.pieces, path: pathOf(`bonuses.${i}.pieces`), label: "Pieces" })}
          ${field({ key: "label", value: b.label || "", type: "text", path: pathOf(`bonuses.${i}.label`), label: "Shown as" })}
          ${objectList(b.modifiers, [...PATH, "bonuses", i, "modifiers"], "Modifier")}
          ${objectList(b.mechanics, [...PATH, "bonuses", i, "mechanics"], "Mechanic")}
        </div>`).join("")}
        <div class="k">${esc(id)} · ${(f.bonuses || []).length} thresholds · items.json</div>`, "bonuses")))
      .join("")}</div>
      ${note("Families count equipped pieces; bonuses apply at each threshold. A threshold's modifiers and mechanics here are what the set adds when it is met.")}`;
  }

  /* ---------------------------------------------------------------- page: waves */
  const FACTION_COLORS = [
    [/archer|sentry/, { color: "#c9a24a", bg: "rgba(201,162,74,.22)", border: "#8a6c2a" }],
    [/siege|ward|lobber/, { color: "#a78bfa", bg: "rgba(167,139,250,.18)", border: "#5f4b8c" }],
    [/sapper|charger|skirmisher/, { color: "#6ea8fe", bg: "rgba(110,168,254,.16)", border: "#3c5b83" }],
    [/reaver|bruiser/, { color: "#e5533d", bg: "rgba(229,83,61,.18)", border: "#7c3a2d" }],
  ];
  const enemyFamily = (id) => FACTION_COLORS.find(([re]) => re.test(id))?.[1]
    || { color: "#d4a64a", bg: "rgba(212,166,74,.16)", border: "#6d5427" };

  const groupLength = (g) => Math.max(1, g.count || 1) - 1;
  const groupDuration = (g) => Math.max(400, groupLength(g) * (g.intervalMs || 0) + 500);
  function waveStats(w) {
    const groups = w.groups || [];
    // Challenge rating is authored per enemy, so a night's total is what it
    // spawns: every group's bodies times the rating of the enemy in it.
    const cr = groups.reduce(
      (sum, g) =>
        sum + (g.count || 0) * (D.enemies[g.enemyId]?.challengeRating ?? 0),
      0,
    );
    return {
      bodies: groups.reduce((n, g) => n + (g.count || 0), 0),
      groups: groups.length,
      cr: Math.round(cr * 100) / 100,
      end: Math.max(0, ...groups.map((g) => (g.atMs || 0) + groupLength(g) * (g.intervalMs || 0))),
    };
  }
  function packLanes(groups) {
    const lanes = [];
    const placed = [...groups]
      .sort((a, b) => (a.atMs || 0) - (b.atMs || 0))
      .map((g) => {
        const start = g.atMs || 0;
        const end = start + groupDuration(g);
        let lane = lanes.findIndex((last) => last <= start);
        if (lane === -1) lane = lanes.length;
        lanes[lane] = end;
        return { g, start, end, lane };
      });
    return { placed, laneCount: Math.max(1, lanes.length) };
  }

  function renderWaves() {
    const nights = Object.keys(D.waves);
    if (!D.waves[state.night]) state.night = nights[0];
    const w = D.waves[state.night];
    PATH = [state.night];
    const stats = waveStats(w);
    const groups = w.groups || [];
    if (state.group >= groups.length) state.group = 0;
    const chosen = groups[state.group] || null;

    const nightList = nights
      .map((n) => {
        const s = waveStats(D.waves[n]);
        return `<button class="night-row ${n === state.night ? "on" : ""}" data-act="night" data-id="${n}">
          <span class="night-n">${n}</span>
          <span class="night-main"><span class="night-name">Night ${n}</span>
          <span class="night-sub">${s.bodies} bodies · ${s.groups} group${s.groups === 1 ? "" : "s"}</span></span>
          <span class="night-gold">${D.waves[n].rewardGold}g</span>
        </button>`;
      })
      .join("");

    return pageHead("Waves", `${counts.waves} nights`,
      "A night is a set of timed spawn groups, so it is drawn on a timeline, not in a table.",
      `<button class="btn" data-act="page" data-page="enemy-ai">Enemy AI →</button><button class="btn" data-act="night-add">+ Night</button><button class="btn primary" data-act="add">+ Add group</button>`)
      + `<div class="waves-layout">
        <div><div class="night-list" data-keep-scroll="nights">${nightList}</div><p class="note">Nights 1–${nights.length} of ${counts.waves} in the snapshot.</p></div>
        <div class="stack">
          <section class="card">
            <header class="card-head">
              <span class="card-title">Night ${state.night}</span>
              <span class="chip gold" title="Total challenge rating of the enemies this night spawns">CR ${fmt(stats.cr)}</span>
              <span class="hint">${stats.bodies} bodies · ${stats.groups} group${stats.groups === 1 ? "" : "s"} · ${(stats.end / 1000).toFixed(1)}s window</span>
            </header>
            <div class="card-body">
              <div class="grid-3">
                ${field({ key: "rewardGold", value: w.rewardGold, label: "Reward gold" })}
                ${derivedField("Bodies", stats.bodies, "count")}
                ${derivedField("Last spawn", (stats.end / 1000).toFixed(1), "s")}
              </div>
              ${renderTimeline(w, groups, chosen)}
            </div>
          </section>
          ${chosen ? renderGroupEditor(chosen, state.group) : note("This night has no spawn groups. Add one to start the timeline.")}
        </div>
      </div>`;
  }

  function renderTimeline(w, groups, chosen) {
    const maxT = Math.max(9000, waveStats(w).end + 1000);
    const { placed, laneCount } = packLanes(groups);
    const ticks = [];
    for (let t = 0; t <= maxT; t += 3000) ticks.push(t);
    const tickLabels = ticks.map((t) => `<span>${(t / 1000).toFixed(0)}s</span>`).join("");

    const lanes = Array.from({ length: laneCount }, (_, lane) => `<div class="lane">${placed
      .filter((p) => p.lane === lane)
      .map((p) => {
        const f = enemyFamily(p.g.enemyId);
        const tick = Math.max(1.5, ((p.g.intervalMs || 0) / maxT) * 100);
        const cadence = p.g.intervalMs
          ? `repeating-linear-gradient(90deg, rgba(255,255,255,.32) 0 1px, transparent 1px ${tick}%)`
          : "none";
        return `<button class="wave-block ${chosen === p.g ? "on" : ""}"
          style="left:${(p.start / maxT) * 100}%;width:${Math.max(5, ((p.end - p.start) / maxT) * 100)}%;background:${cadence}, ${f.bg};border-color:${f.border}"
          data-act="group" data-idx="${groups.indexOf(p.g)}" title="${esc(p.g.enemyId)} ×${p.g.count}">
          <span class="bl-name">${esc(p.g.enemyId)} ×${p.g.count}</span>
          <span class="bl-meta">${p.g.intervalMs ? `every ${(p.g.intervalMs / 1000).toFixed(1)}s` : "one volley"}</span>
        </button>`;
      })
      .join("")}</div>`).join("");

    return `<div class="timeline desktop-only">
      <div class="ruler">${tickLabels}</div>
      <div class="lanes">${lanes}</div>
      <div class="tl-axis">${tickLabels}</div>
      <div class="legend">
        <span><i style="background:#d4a64a"></i>core</span>
        <span><i style="background:#6ea8fe"></i>fast</span>
        <span><i style="background:#c9a24a"></i>ranged</span>
        <span><i style="background:#a78bfa"></i>siege / ward</span>
        <span><i style="background:#e5533d"></i>heavy</span>
        <span class="legend-hint">click a block to edit that group</span>
      </div>
    </div>
    ${renderMobileWaveStack(groups, chosen, maxT)}`;
  }

  function renderMobileWaveStack(groups, chosen, maxT) {
    return `<div class="mobile-only">
      <div class="wave-stack">${groups.map((g, i) => {
        const f = enemyFamily(g.enemyId);
        const start = g.atMs || 0;
        const dur = groupDuration(g);
        return `<button class="wave-stack-row ${chosen === g ? "on" : ""}" data-act="group" data-idx="${i}">
          <span class="t">${(start / 1000).toFixed(1)}s</span>
          <span class="wave-stack-copy"><span class="en" style="color:${f.color}">${esc(g.enemyId)} ×${g.count}</span>
          <span class="sub">${g.intervalMs ? `every ${(g.intervalMs / 1000).toFixed(1)}s` : "single volley"} · ${(dur / 1000).toFixed(1)}s long</span></span>
          <span class="bar" aria-hidden="true"><i style="left:${(start / maxT) * 100}%;width:${Math.max(3, (dur / maxT) * 100)}%;background:${f.color}"></i></span>
        </button>`;
      }).join("")}</div>
      <div class="wave-stack-scale"><span>0s</span><span>${(maxT / 1000).toFixed(0)}s</span></div>
      <div class="legend"><span class="legend-hint">tap a row to edit it</span></div>
    </div>`;
  }

  function renderGroupEditor(g, index) {
    return at([state.night, "groups", index], () => `<section class="card">
      <header class="card-head"><span class="card-title">Spawn group ${state.group + 1}</span><span class="hint">${esc(g.enemyId)}</span></header>
      <div class="card-body">
        <div class="wave-detail">
          ${field({ key: "enemyId", value: g.enemyId, type: "enum", options: Object.keys(D.enemies), label: "Enemy" })}
          ${field({ key: "count", value: g.count, label: "Bodies" })}
          ${field({ key: "atMs", value: g.atMs ?? 0, label: "Starts at", unit: "ms" })}
          ${field({ key: "intervalMs", value: g.intervalMs ?? 0, label: "Interval", unit: "ms", note: "0 spawns the whole group at once." })}
          ${field({ key: "hpMul", value: g.hpMul ?? 1, label: "HP multiplier" })}
          ${field({ key: "damageMul", value: g.damageMul ?? 1, label: "Damage multiplier" })}
        </div>
        <div class="group-footer">
          <label class="elite-label"><button class="toggle ${(g.hpMul ?? 1) >= 2 ? "on" : ""}" data-act="elite" data-idx="${index}" role="switch" aria-checked="${(g.hpMul ?? 1) >= 2}" aria-label="Elite group"></button> Elite group <span class="k">hpMul ≥ 2</span></label>
          <button class="btn subtle" data-act="group-dup" data-idx="${index}">Duplicate</button>
          <button class="btn subtle danger" data-act="group-del" data-idx="${index}">Remove</button>
        </div>
      </div>
    </section>`);
  }

  /* ---------------------------------------------------------------- page: talents */
  /** The node's own fields, all editable: the panel is the node's editor. */
  function nodeFields(node, base) {
    // `group` and `attunement` are optional in the file, so the panel creates them
    // as well as dropping them again. Boot requires `description`, so it can be
    // added but not removed.
    const drop = (key, label) => `<div class="card-actions"><button class="btn subtle danger small" data-act="node-key-del" data-key="${key}">Remove ${esc(label)}</button></div>`;
    const add = (key, label) => `<div class="card-actions"><button class="btn subtle small" data-act="node-key-add" data-key="${key}">+ ${esc(label)}</button></div>`;
    return at(base, () => `
      ${field({ key: "name", value: node.name, type: "text", label: "Name" })}
      ${field({ key: "icon", value: node.icon || "", type: "text", label: "Icon" })}
      ${field({ key: "station", value: node.station, label: "Station", note: "I–V: the tree row the node sits on." })}
      ${field({ key: "maxRank", value: node.maxRank, label: "Max rank" })}
      ${"group" in node ? field({ key: "group", value: node.group, type: "text", label: "Pick-one group", note: "Nodes sharing a key at one station are pick-one." }) + drop("group", "pick-one group") : add("group", "Pick-one group")}
      ${"attunement" in node ? field({ key: "attunement", value: node.attunement, label: "Attunement tier", note: "0 opts out of the capstone rule." }) + drop("attunement", "attunement tier") : add("attunement", "Attunement tier")}
      ${"description" in node ? field({ key: "description", value: node.description, type: "long", label: "Description" }) : add("description", "Description")}
    `);
  }

  /** Each per-rank list the node really carries, with the label for one entry. */
  const NODE_EFFECTS = [["modifiers", "Modifier"], ["abilities", "Ability"], ["procs", "Proc"]];

  /** Boot's per-kind ability fields; validate.js publishes the table it checks saves with. */
  const abilitySpecs = () => (window.CONFIG_VALIDATE && window.CONFIG_VALIDATE.ABILITY_SPECS) || {};

  /**
   * A fresh row for `kind` holding every key boot reads, at its smallest legal
   * value. A number list gets one value per rank the node sells, because a short
   * list silently repeats its last value past the end (`abilityAtRank`).
   */
  function abilityTemplate(kind, ranks) {
    const spec = abilitySpecs()[kind] || {};
    const length = Number.isInteger(ranks) && ranks > 0 ? ranks : 1;
    const row = { kind };
    for (const key of spec.ints || []) row[key] = 1;
    for (const key of spec.nums || []) row[key] = 0;
    for (const key of spec.arrays || []) row[key] = Array.from({ length }, () => 0);
    return row;
  }

  /**
   * An ability row reads a different key set per `kind` (`normalizeAbility`), so
   * the row renders the kind picker plus exactly the fields that kind needs. A
   * generic key walk would keep the previous kind's numbers in view and hide the
   * ones the new kind requires.
   */
  function abilityList(rows, base, drop) {
    const specs = abilitySpecs();
    const kinds = Object.keys(specs);
    return rows.map((row, i) => {
      const path = [...base, i];
      const spec = specs[row.kind];
      const known = new Set(["kind"]);
      const fields = [];
      if (spec) {
        for (const key of spec.ints || []) {
          known.add(key);
          fields.push(field({ key, value: row[key] ?? 1, path: pathOf(key, path), create: true }));
        }
        for (const key of spec.nums || []) {
          known.add(key);
          fields.push(field({ key, value: row[key] ?? 0, path: pathOf(key, path), create: true }));
        }
        for (const key of spec.bools || []) {
          known.add(key);
          // A flag boot only reads as `true`: switching it off drops the key, so a
          // save never carries `chain: false` that boot and the designer disagree on.
          fields.push(`<div class="field">
            <div class="field-label"><span class="name">${esc(human(key))}</span></div>
            <button class="toggle ${row[key] ? "on" : ""}" data-act="ability-flag" data-idx="${i}" data-key="${esc(key)}" role="switch" aria-checked="${Boolean(row[key])}"></button>
            <div class="field-key">${esc(key)}</div>
          </div>`);
        }
        for (const key of spec.arrays || []) {
          known.add(key);
          const values = Array.isArray(row[key]) ? row[key] : [];
          fields.push(values.length
            ? field({ key, value: values, type: "numbers", labels: values.map((_, n) => `Rank ${n + 1}`), path: pathOf(key, path), note: "One value per rank the node sells." })
            : `<div class="field"><div class="field-label"><span class="name">${esc(human(key))}</span></div><div class="field-value">—</div><div class="field-key">${esc(key)}</div></div>`);
          fields.push(`<div class="card-actions"><button class="btn subtle small" data-act="ability-value-add" data-idx="${i}" data-key="${esc(key)}">+ Value</button><button class="btn subtle danger small" data-act="ability-value-drop" data-idx="${i}" data-key="${esc(key)}">− Value</button></div>`);
        }
      }
      const extras = Object.keys(row).filter((key) => !known.has(key));
      const options = row.kind && !spec ? [row.kind, ...kinds] : kinds;
      return `<div class="subblock">
        <div class="subhead">Ability ${i + 1}</div>
        <div class="field${isMarked(pathOf("kind", path)) ? " changed" : ""}">
          <div class="field-label"><span class="name">Kind</span></div>
          <select class="select-input" data-path="${esc(pathOf("kind", path))}" data-ability-kind="${i}">
            ${options.map((kind) => `<option${kind === row.kind ? " selected" : ""}>${esc(kind)}</option>`).join("")}
          </select>
          <div class="field-key">kind</div>
          <div class="field-note">${spec ? "The fields below are the ones boot reads for this kind." : "Not a kind boot knows — pick one before saving."}</div>
        </div>
        ${fields.join("")}
        ${extras.length ? `<div class="field-note">Boot ignores ${esc(extras.join(", "))} on ${esc(row.kind || "this kind")}.</div>` : ""}
        ${drop(i)}
      </div>`;
    }).join("");
  }

  function nodeEffects(node, base) {
    const per = node.perRank || {};
    return NODE_EFFECTS.map(([key, one]) => {
      const rows = Array.isArray(per[key]) ? per[key] : [];
      const drop = (i) => `<div class="card-actions"><button class="btn subtle danger small" data-act="node-effect-del" data-kind="${key}" data-idx="${i}">Remove</button></div>`;
      const body = rows.length
        ? (key === "abilities" ? abilityList(rows, [...base, "perRank", key], drop) : objectList(rows, [...base, "perRank", key], one, drop))
        : `<div class="k">None.</div>`;
      return `<div class="subblock">
        <div class="subhead">Per rank · ${key}</div>
        ${body}
        <div class="card-actions"><button class="btn subtle small" data-act="node-effect-add" data-kind="${key}">+ ${one}</button></div>
      </div>`;
    }).join("");
  }

  /** The parent nodes a node needs, picked from its own tree. */
  function nodeRequires(node, tree, base) {
    const reqs = node.requires || [];
    const addLink = `<div class="card-actions"><button class="btn subtle small" data-act="require-add">+ Add prerequisite</button></div>`;
    if (!reqs.length) return `<div class="k">No prerequisites — the station gate is the only lock.</div>${addLink}`;
    // A node cannot require itself, so it is left out of the list; a parent that
    // is not in this tree still shows, so the loaded value is never hidden.
    const ids = tree.nodes.map((n) => n.id).filter((id) => id !== node.id);
    return `<div class="subhead">Requires</div>${reqs.map((req, i) => at([...base, "requires", i], () => {
      const outside = Boolean(req.node) && !ids.includes(req.node);
      return `<div class="subblock">
      ${field({ key: "node", value: req.node, type: "enum", options: outside ? [req.node, ...ids] : ids, label: "Parent node" })}
      ${field({ key: "minRank", value: req.minRank, label: "Min rank" })}
      ${outside ? `<div class="field-note">Not a node in ${esc(tree.name)} — boot rejects a prerequisite from another tree.</div>` : ""}
      <div class="card-actions"><button class="btn subtle danger small" data-act="require-del" data-idx="${i}">Remove</button></div>
    </div>`;
    })).join("")}${addLink}`;
  }

  /** The tree the page is showing, picked by the tree tabs. */
  function selectedTree() {
    const trees = D.talents.trees;
    const tree = trees.find((x) => x.id === state.tree) || trees[0];
    return { tree, treeIndex: trees.indexOf(tree) };
  }

  /** The node the inspector edits; the tree's first node stands in when none is picked. */
  function selectedNode() {
    const { tree, treeIndex } = selectedTree();
    const nodeIndex = Math.max(0, (tree?.nodes || []).findIndex((n) => n.id === state.node));
    return { tree, node: tree?.nodes?.[nodeIndex], treeIndex, nodeIndex };
  }

  function renderTalents() {
    const t = D.talents;
    const { tree, node, treeIndex, nodeIndex } = selectedNode();
    const cfg = t.config;
    const gates = cfg.rowGates || [];
    const stations = new Map();
    for (const n of tree.nodes) stations.set(n.station || 1, [...(stations.get(n.station || 1) || []), n]);
    const nodeAt = ["trees", treeIndex, "nodes", nodeIndex];

    const treeTabs = t.trees
      .map((x) => `<button class="tab ${x.id === tree.id ? "on" : ""}" data-act="tree" data-id="${x.id}"><i class="tree-dot"></i>${esc(x.name)}<span class="n">${x.nodes.length}</span></button>`)
      .join("");

    const stationBlocks = [...stations.keys()].sort((a, b) => a - b)
      .map((s) => `<div class="station">
        <div class="station-head"><span class="station-n">STATION ${["I", "II", "III", "IV", "V"][s - 1] || s}</span><span class="station-rule"></span><span class="station-gate">opens at ${gates[s - 1] ?? 0} pts</span></div>
        <div class="node-grid">${stations.get(s).map((n) => `<button class="node ${state.node === n.id ? "on" : ""}" data-act="node" data-id="${n.id}">
          <span class="nm">${esc(n.name)}</span>
          <span class="meta"><span>0/${n.maxRank}</span><span>${esc(n.icon || "")}</span></span>
        </button>`).join("")}</div>
      </div>`)
      .join("");

    const tierBlocks = (tree.attunement || []).map((tier, i) => at(["trees", treeIndex, "attunement", i], () => {
      const drop = (kind) => (row) => `<div class="card-actions"><button class="btn subtle danger small" data-act="tier-effect-del" data-kind="${kind}" data-tier="${i}" data-idx="${row}">Remove</button></div>`;
      // Boot fixes the tier count (ATTUNEMENT_TIERS = 3), so the editor edits what
      // a tier holds: modifier rows, proc rows, or both.
      return `<div class="subblock">
      <div class="subhead">Tier ${i + 1}</div>
      ${Array.isArray(tier.modifiers) && tier.modifiers.length ? objectList(tier.modifiers, [...PATH, "modifiers"], "Modifier", drop("modifiers")) : ""}
      ${Array.isArray(tier.procs) && tier.procs.length ? objectList(tier.procs, [...PATH, "procs"], "Proc", drop("procs")) : ""}
      <div class="card-actions">
        <button class="btn subtle small" data-act="tier-effect-add" data-kind="modifiers" data-tier="${i}">+ Modifier</button>
        <button class="btn subtle small" data-act="tier-effect-add" data-kind="procs" data-tier="${i}">+ Proc</button>
      </div>
    </div>`;
    })).join("");

    const inspector = `<aside class="talent-inspector desktop-only stack">
      ${card("Node", `<div class="node-title">${esc(node.name)}</div>
        <div class="k">${esc(node.id)} · ${esc(node.icon || "no icon")}</div>
        ${nodeFields(node, nodeAt)}
        ${nodeEffects(node, nodeAt)}
        ${nodeRequires(node, tree, nodeAt)}
        <div class="card-actions">
          <button class="btn subtle danger small" data-act="node-del" data-id="${esc(node.id)}">Delete node</button>
        </div>`)}
    </aside>`;

    return pageHead("Talents", `${counts.talents} nodes`,
      "A tree is spatial, so the editor mirrors the game's station grid — not a flat list.",
      `<button class="btn" data-act="add">+ Node</button>`)
      + `<div class="tabs">${treeTabs}</div>
      <div class="grid-3 talent-config">
        ${at(["config"], () => `${field({ key: "startingPoints", value: cfg.startingPoints, label: "Starting points" })}
        ${field({ key: "pointsPerNightWon", value: cfg.pointsPerNightWon, label: "Per night won" })}
        ${field({ key: "rowGates", value: cfg.rowGates, type: "numbers", labels: ["I", "II", "III", "IV", "V"], note: "Vigils spent in the tree to open each station." })}`)}
      </div>
      <div class="spaced">${card("Attunement", `<div class="grid-3">${tierBlocks}</div>
        <div class="k">A tree ships three tiers — the passive set the whole tree shares; a tier holds modifiers, a proc, or both.</div>`, tree.name)}</div>
      <div class="talent-layout">
        <div>${stationBlocks}</div>
        ${inspector}
      </div>
      <div class="mobile-only spaced">${card("Selected node", `<div class="node-title">${esc(node.name)}</div><div class="k">${esc(node.id)}</div>
        ${nodeFields(node, nodeAt)}${nodeEffects(node, nodeAt)}${nodeRequires(node, tree, nodeAt)}`, "tap any node")}</div>
      <div class="spaced">${card("Pacts", `<div class="grid-2">${t.pacts.map((p, i) => at(["pacts", i], () => `<div class="subblock">
          <div class="subhead">${esc(p.name || p.id)}</div>
          ${field({ key: "name", value: p.name || "", type: "text", label: "Name" })}
          ${field({ key: "icon", value: p.icon || "", type: "text", label: "Icon" })}
          <div class="chips">${t.trees.map((tree) => `<button class="chip ${p.trees.includes(tree.id) ? "gold" : ""}" data-act="pact-tree" data-idx="${i}" data-id="${esc(tree.id)}" title="Pair with ${esc(tree.name)}">${esc(tree.name)}</button>`).join("")}</div>
          <div class="k">tap a tree to pair or swap it; a pact needs two different trees</div>
          ${(p.ranks || []).map((rank, r) => `<div class="subblock">
            <div class="subhead">Rank ${r + 1}</div>
            ${objectList(rank.modifiers, [...PATH, "ranks", r, "modifiers"], "Modifier")}
            ${objectList(rank.procs, [...PATH, "ranks", r, "procs"], "Proc")}
          </div>`).join("")}
        </div>`)).join("")}</div>`, `${t.pacts.length} pairs`)}</div>`;
  }

  /* ---------------------------------------------------------------- page: player */
  function renderPlayer() {
    const p = D.player;
    const meleeCycle = (p.meleeWindupMs + p.meleeActiveMs + p.meleeRecoveryMs) / 1000;
    const rangedCycle = (p.rangedWindupMs + p.rangedActiveMs + p.rangedRecoveryMs) / 1000;
    const assigned = new Set();

    const panels = [
      ["Melee", "#e5533d", ["meleeDamage", "meleeStrikeRangeWu", "meleeArcDeg", "meleeWindupMs", "meleeActiveMs", "meleeRecoveryMs", "meleeKnockbackWu", "meleeEngageTargetRadiusWu", "meleeActivationSlackWu"]],
      ["Ranged", "#6ea8fe", ["rangedDamage", "rangedMaxRangeWu", "projectileSpeedWu", "rangedWindupMs", "rangedActiveMs", "rangedRecoveryMs", "rangedKnockbackWu", "autoAttackRangedRange"]],
      ["Defence", "#5fbf8a", ["maxHp", "playerHitInvulnMs", "nightSpawnInvulnMs", "critChancePct", "critDamagePct", "bodyRadiusWu"]],
      ["Movement & targeting", "#a78bfa", ["moveSpeedWu", "targetTapRadiusWu", "endlessPanelDefaultConcurrent"]],
    ].map(([title, color, keys]) => {
      const fields = keys.filter((k) => k in p);
      fields.forEach((k) => assigned.add(k));
      return `<section class="card"><header class="card-head"><span class="panel-title"><i class="dot" style="background:${color}"></i><span class="card-title">${esc(title)}</span></span></header>
        <div class="card-body">${fields.map((k) => autoField(k, p[k])).join("")}</div></section>`;
    });

    const rest = Object.keys(p).filter((k) => !assigned.has(k));
    const vitals = [
      ["Max HP", p.maxHp, "before gear", "#e79a88"],
      ["Melee DPS", (p.meleeDamage / meleeCycle).toFixed(1), `${p.meleeDamage} dmg / ${meleeCycle.toFixed(2)}s cycle`, "#e8bd62"],
      ["Ranged DPS", (p.rangedDamage / rangedCycle).toFixed(1), `${p.rangedDamage} dmg / ${rangedCycle.toFixed(2)}s cycle`, "#8fb6dd"],
      ["Move speed", p.moveSpeedWu, "WU per second", "#86c8a8"],
    ].map(([label, value, sub, color]) => `<div class="sheet-vital"><div class="l">${label}</div><div class="v" style="color:${color}">${value}</div><div class="s">${sub}</div></div>`).join("");

    const reaches = [
      ["Melee reach", p.meleeStrikeRangeWu, "#e5533d"],
      ["Auto-attack", p.autoAttackRangedRange, "#c9a24a"],
      ["Max range", p.rangedMaxRangeWu, "#6ea8fe"],
    ].map(([label, wu, color]) => `<div><div class="k">${label} · ${wu} WU</div>
      <div class="bar tall"><i style="width:${Math.min(100, (wu / p.rangedMaxRangeWu) * 100)}%;background:${color}"></i></div></div>`).join("");

    return pageHead("Player", `${Object.keys(p).length} fields`, "Attack phases, range and body — with the derived numbers you actually tune against.")
      + `<div class="sheet-top">${vitals}</div>
      <div class="grid-2">${panels.join("")}</div>
      <div class="grid-2 spaced">
        ${rest.length ? card("Other", rowsOf(Object.fromEntries(rest.map((k) => [k, p[k]])))) : ""}
        ${card("Reach", `<div class="reach-list">${reaches}</div>
          ${note("The field is 9 × 22 tiles, so 340 WU covers a little over half a lane. Bars are relative to <code class=\"k\">rangedMaxRangeWu</code>.")}`, "derived")}
      </div>`;
  }

  /* ---------------------------------------------------------------- page: loot */
  function lootMatrix(table, label, base) {
    const rows = table.rarityByLevel || [];
    const bands = table.rollsByLevel || [];
    // `rollsByLevel` overrides the flat min/max once it is present, so show the ramp.
    const rolls = bands.length
      ? `${bands.map((b, i) => `${b.minRolls}–${b.maxRolls}${i ? "" : " items"} at level ${b.fromLevel}`).join(" · ")}`
      : `${table.minRolls}–${table.maxRolls} items`;
    return card(label, `<div class="table-wrap flush-wrap">
      <table class="matrix">
        <thead><tr><th>ilvl from</th>${RARITY_ORDER.map((r) => `<th class="num" style="color:${rarityColor(r)}">${r}</th>`).join("")}<th>mix</th></tr></thead>
        <tbody>${rows.map((r) => {
          const total = RARITY_ORDER.reduce((n, k) => n + (r.weights[k] || 0), 0) || 1;
          return `<tr>
            <td class="from"><input class="cell-input" type="number" value="${r.fromLevel}" data-dirty-input data-path="tables.${base}.rarityByLevel.${rows.indexOf(r)}.fromLevel"></td>
            ${RARITY_ORDER.map((k) => `<td class="num"><input class="cell-input" type="number" value="${r.weights[k] ?? 0}" data-dirty-input data-path="tables.${base}.rarityByLevel.${rows.indexOf(r)}.weights.${k}"></td>`).join("")}
            <td><div class="stack-bar">${RARITY_ORDER.map((k) => `<i style="width:${((r.weights[k] || 0) / total) * 100}%;background:${rarityColor(k)}"></i>`).join("")}</div></td>
          </tr>`;
        }).join("")}
          <tr class="total"><td class="from">rolls</td>
            <td colspan="${RARITY_ORDER.length}">${rolls} · ilvl ${fmt(table.minItemLevelOffset)}…${fmt(table.maxItemLevelOffset)}</td>
            <td><span class="k">${rows.length} bands</span></td></tr>
        </tbody>
      </table>
    </div>`, "rarityByLevel");
  }

  function renderLoot() {
    const l = D.loot;
    return pageHead("Loot", `${Object.keys(l.tables).length} tables`,
      "Weights only mean something next to each other, so each band is a row with its mix drawn beside it.")
      + `<div class="grid-3 spaced-sm">
        ${field({ key: "inventoryCapacity", value: l.inventoryCapacity, label: "Inventory capacity" })}
        ${field({ key: "sellBackPct", value: l.sellBackPct, label: "Sell-back" })}
        ${field({ key: "lostNightGoldPct", value: l.lostNightGoldPct, label: "Gold lost on a lost night" })}
      </div>
      <div class="stack">${lootMatrix(l.tables.nightWon, "Night won", "nightWon")}${lootMatrix(l.tables.nightLost, "Night lost", "nightLost")}</div>
      <p class="note">Rows are keyed by <b>item level</b>, not night. A rarity missing from a band has weight 0. Night lost rolls nothing today (<code class="k">maxRolls: 0</code>); its bands stay in the file for design work. A table with <code class="k">rollsByLevel</code> takes its item count from those bands — each steps in at a drop level, the night number today — and only falls back to <code class="k">minRolls</code>/<code class="k">maxRolls</code> when it has none.</p>`;
  }

  /* ---------------------------------------------------------------- page: shops */
  /** Fields a shop's upgrade row can override (mirrors normalizeShops.ts). */
  const SHOP_LEVEL_FIELDS = {
    trader: ["itemCount", "priceMulPct", "minItemLevelOffset", "maxItemLevelOffset", "rerollCost", "requestCount"],
    blacksmith: ["priceMulPct", "stockCount", "stockItemLevelOffset", "unlockNightsEarly"],
  };

  function renderShops() {
    const shops = D.shops;
    const id = state.shop in shops ? state.shop : Object.keys(shops)[0];
    const s = shops[id];
    const weights = s.rarityWeights || s.stockRarityWeights || {};
    const wTotal = Object.values(weights).reduce((a, b) => a + b, 0) || 1;
    const stockKeys = Object.keys(s).filter((k) => isScalar(s[k]));
    const levels = s.levels || [];
    const weightKey = s.rarityWeights ? "rarityWeights" : "stockRarityWeights";
    const levelFields = SHOP_LEVEL_FIELDS[id] || [];
    const weightKeys = Object.keys(weights).sort((a, b) => RARITY_ORDER.indexOf(a) - RARITY_ORDER.indexOf(b));

    // A shop level is authored in two files: the overrides here and the building
    // cost that buys it, so this card shows every field the level can override.
    const levelCards = levels.map((lv, i) => {
      const path = (key) => `${id}.levels.${i}.${key}`;
      const lvWeights = lv[weightKey];
      return `<div class="level-row">
        <div class="level-row-head"><span class="lv">L${i + 2}</span><span class="k">levels[${i}] · costs ${D.buildings[id]?.costByLevel?.[i] ?? "—"}g</span></div>
        <div class="grid-2">
          ${levelFields.map((k) => (k in lv
            ? field({ key: k, value: lv[k], path: path(k) })
            : `<div class="field"><div class="field-label"><span class="name">${esc(human(k))}</span></div>
               <button class="btn subtle small" data-act="level-key" data-path="${esc(path(k))}" data-value="${esc(String(s[k] ?? 0))}">+ set</button>
               <div class="field-key">inherits L1 (${esc(String(s[k] ?? "—"))})</div></div>`)).join("")}
        </div>
        <div class="level-weights">
          <div class="field-label"><span class="name">${id === "trader" ? "Rarity weights" : "Stock rarity weights"}</span></div>
          ${lvWeights
            ? `<div class="weight-rows">${weightKeys.map((r) => `<div class="weight-row">
                <span class="row-name"><i class="rarity-dot" style="background:${rarityColor(r)}"></i>${esc(r)}</span>
                <span class="k">L1 ${esc(String(weights[r] ?? 0))}</span>
                ${r in lvWeights
                  ? `<input class="cell-input" type="number" value="${esc(String(lvWeights[r]))}" data-dirty-input data-path="${esc(`${path(weightKey)}.${r}`)}" aria-label="${esc(`${id} L${i + 2} ${r} weight`)}">`
                  : `<button class="btn subtle small" data-act="level-key" data-path="${esc(`${path(weightKey)}.${r}`)}" data-value="0">+ 0</button>`}
              </div>`).join("")}</div>`
            : `<button class="btn subtle small" data-act="level-weights" data-id="${esc(id)}" data-idx="${i}">+ Copy L1 rarity spread</button>`}
        </div>
      </div>`;
    }).join("");

    return pageHead("Shops", Object.keys(shops).length, "Stock size, price and rarity odds per shop level — every level's values edit in place below.")
      + `<div class="tabs">${Object.keys(shops).map((k) => `<button class="tab ${k === id ? "on" : ""}" data-act="shop" data-id="${k}">${esc(shops[k].title || k)}<span class="n">${(shops[k].levels || []).length} levels</span></button>`).join("")}</div>
      <div class="grid-2">
        ${card("Stock", at([id], () => `${stockKeys.map((k) => autoField(k, s[k])).join("")}<div class="k">Max item level today: night + ${s.maxItemLevelOffset ?? 0}</div>`), id)}
        ${card("Rarity weights", `<div class="weight-rows">${weightKeys
          .map((r) => `<div class="weight-row">
            <span class="row-name"><i class="rarity-dot" style="background:${rarityColor(r)}"></i>${r}</span>
            <div class="bar"><i style="width:${(weights[r] / wTotal) * 100}%;background:${rarityColor(r)}"></i></div>
            <input class="cell-input" type="number" value="${weights[r]}" data-dirty-input data-path="${id}.${weightKey}.${r}">
          </div>`).join("")}</div>
          <div class="k">weights sum to ${wTotal}%</div>`, "relative")}
        ${s.consumables ? card("Consumables on the shelf", `<div class="table-wrap flush-wrap"><table><tbody>${s.consumables.map((c) => `<tr>
          <td><span class="row-name">${esc(c.id)}</span></td>
          <td class="num"><span class="k">×${c.qty}</span></td>
          <td class="num"><span class="chip tiny ${c.chancePct >= 100 ? "green" : ""}">${c.chancePct}%</span></td>
        </tr>`).join("")}</tbody></table></div><div class="k">Prices and stack sizes are edited on the Consumables page.</div><button class="btn subtle small" data-act="page" data-page="consumables">Manage consumables →</button>`, `${s.consumables.length} rows`) : ""}
        ${s.requests ? card("Requests", `${rowsOf(s.requests, ["kindWeights", "minRarityWeights"], [id, "requests"])}<div class="k">kind weights</div>${rowsOf(s.requests.kindWeights, [], [id, "requests", "kindWeights"])}`, "trader errands") : ""}
      </div>
      ${card("Upgrade levels", `<div class="level-editor">${levelCards || `<p class="k">No upgrade rows yet.</p>`}</div>
        <div class="card-actions">
          <button class="btn subtle small" data-act="shop-level-add" data-id="${esc(id)}">+ Level</button>
          <button class="btn subtle danger small" data-act="shop-level-remove" data-id="${esc(id)}"${levels.length <= 1 ? " disabled" : ""}>− Level</button>
          <span class="k">${levels.length} overrides · L2–L${levels.length + 1} · ${D.buildings[id]?.maxLevel ?? "?"} building levels</span>
        </div>
        <div class="k">A level only lists what it overrides; a missing key inherits L1. Levels and the building's cost rungs are added and removed together.</div>`, "shops.json + buildings.json")}`;
  }

  /* ---------------------------------------------------------------- page: buildings */
  function renderBuildings() {
    const entries = Object.entries(D.buildings);
    return pageHead("Buildings", entries.length, "Upgrade curves: a level is a cost, so the card draws the ramp instead of hiding it in an array.",
      `<button class="btn" data-act="add">+ Building</button>`)
      + `<div class="grid-2">${entries.map(([id, b]) => {
        const costs = b.costByLevel || [];
        const max = Math.max(...costs, 1);
        const total = costs.reduce((a, c) => a + c, 0);
        return card(human(id), `
          <div class="build-head"><div class="build-effect">${esc(b.effect || "—")}</div>
            <label class="build-max">max level
              <input class="cell-input" type="number" min="1" step="1" value="${fmt(b.maxLevel)}" data-dirty-input data-path="${esc(`${id}.maxLevel`)}" aria-label="${esc(id)} max level">
            </label>
          </div>
          <div class="cost-bars">${costs.map((c, i) => `<div class="cost-bar" title="L${i + 1} · ${c}g">
            <input class="cell-input cost-input" type="number" min="0" step="1" value="${fmt(c)}" data-dirty-input data-path="${esc(`${id}.costByLevel.${i}`)}" aria-label="${esc(id)} L${i + 1} cost">
            <i style="height:${Math.max(4, (c / max) * 100)}%"></i><span>L${i + 1}</span>
          </div>`).join("")}</div>
          <div class="total-row"><span>${costs.length} levels</span><b>${total}g to max</b></div>
          <div class="card-actions">
            <button class="btn subtle small" data-act="level-add" data-kind="building" data-id="${id}">+ Level</button>
            <button class="btn subtle danger small" data-act="level-remove" data-kind="building" data-id="${id}"${costs.length <= 1 ? " disabled" : ""}>− Level</button>
            <span class="k">${id} · costByLevel[${costs.length}]</span>
          </div>`, "cost curve");
      }).join("")}</div>
      ${note(`Each rung's number is its cost. <b>+ Level</b> adds the next rung and raises <code class="k">maxLevel</code> with it, so <code class="k">yard</code> can reach L5 — then add matching Yard rows on <b>Structures</b>. For <b>trader</b> and <b>blacksmith</b> it also adds the matching shop level, so the new level's item count, price and rarity spread are editable on <b>Shops</b>.`)}`;
  }

  /* ---------------------------------------------------------------- page: structures */
  function renderStructures() {
    const s = D.structures;
    const typeRows = Object.entries(s.types || {});
    const columns = Math.max(0, ...typeRows.map(([, t]) => (t.levels || []).length));
    const yardLevels = (s.maxStructuresByYardLevel || []).length;
    const ladderHead = Array.from({ length: columns }, (_, i) => (i === 0
      ? `<th class="num">L1 hp / cost</th>`
      : `<th class="num" title="Optional Yard for this tier; blank uses tierByYardLevel">L${i + 1} hp / cost / yard</th>`)).join("");

    // hp and cost per tier are one editable pair; L2+ may set an optional yard override.
    const ladderCells = (id, levels) => Array.from({ length: columns }, (_, i) => {
      const lv = levels[i];
      if (!lv) return `<td class="num"><span class="k">—</span></td>`;
      const base = `types.${id}.levels.${i}`;
      const yard = i === 0 ? "" : `<label class="ladder-pair"><span>yard</span><input class="cell-input" type="number" min="1" step="1" value="${lv.yardLevel !== undefined ? fmt(lv.yardLevel) : ""}" placeholder="—"${lv.yardLevel === undefined ? " data-create-path" : " data-optional-clear"} data-dirty-input data-path="${esc(`${base}.yardLevel`)}" aria-label="${esc(id)} L${i + 1} yard (optional)" title="Clear to use global tierByYardLevel"></label>`;
      return `<td class="num"><div class="pair">
        <label class="ladder-pair"><span>hp</span><input class="cell-input" type="number" min="0" step="1" value="${fmt(lv.hp)}" data-dirty-input data-path="${esc(`${base}.hp`)}" aria-label="${esc(id)} L${i + 1} HP"></label>
        <label class="ladder-pair"><span>cost</span><input class="cell-input" type="number" min="0" step="1" value="${fmt(lv.cost)}" data-dirty-input data-path="${esc(`${base}.cost`)}" aria-label="${esc(id)} L${i + 1} cost"></label>
        ${yard}
      </div></td>`;
    }).join("");

    const table = `<div class="table-wrap"><table>
      <thead><tr>
        <th>Type</th><th title="Shown in build UI">Label</th><th class="num">Solid</th><th class="num">W × H</th>
        <th class="num" title="Per-type cap on one layout; 0 = only the total cap applies">Max</th>
        <th class="num" title="Yard level that unlocks this type">Yard</th>
        ${ladderHead}<th class="num">Levels</th>
      </tr></thead>
      <tbody>${typeRows.map(([id, t]) => {
        const levels = t.levels || [];
        const base = `types.${id}`;
        return `<tr>
          <td><span class="id block">${id}</span></td>
          <td><input class="cell-input" type="text" value="${esc(t.label || "")}" data-dirty-input data-path="${esc(`${base}.label`)}" aria-label="${esc(id)} label"></td>
          <td class="num">${toggle(Boolean(t.solid), `${base}.solid`)}</td>
          <td class="num"><div class="pair">
            <input class="cell-input" type="number" min="1" step="1" value="${fmt(t.w)}" data-dirty-input data-path="${esc(`${base}.w`)}" aria-label="${esc(id)} width">
            <span class="x">×</span>
            <input class="cell-input" type="number" min="1" step="1" value="${fmt(t.h)}" data-dirty-input data-path="${esc(`${base}.h`)}" aria-label="${esc(id)} height">
          </div></td>
          <td class="num"><input class="cell-input" type="number" min="0" step="1" value="${fmt(t.maxPerLayout)}" data-dirty-input data-path="${esc(`${base}.maxPerLayout`)}" aria-label="${esc(id)} max per layout"></td>
          <td class="num"><input class="cell-input" type="number" min="1" step="1" value="${fmt(t.yardLevel)}" data-dirty-input data-path="${esc(`${base}.yardLevel`)}" aria-label="${esc(id)} yard level"></td>
          ${ladderCells(id, levels)}
          <td class="num"><div class="pair">
            <button class="mini-btn" data-act="level-add" data-kind="type" data-id="${id}" title="Add a level to this ladder" aria-label="Add a level to ${esc(id)}">+</button>
            <button class="mini-btn" data-act="level-remove" data-kind="type" data-id="${id}" title="Remove the last level" aria-label="Remove the last ${esc(id)} level"${levels.length <= 1 ? " disabled" : ""}>−</button>
          </div></td>
        </tr>`;
      }).join("")}</tbody>
    </table></div>`;

    return pageHead("Structures", `${typeRows.length} types`, "Every cap, size and ladder rung is editable in place.")
      + `<div class="settings-grid">
        ${card("Rules", rowsOf(s, ["types", "breach"]) + `<div class="num-array-foot">
          <span class="k">${yardLevels} yard levels · cap ${(s.maxStructuresByYardLevel || []).join(" / ")} · tier ${(s.tierByYardLevel || []).join(" / ")}</span>
          <button class="btn subtle small" data-act="yard-add">+ Yard level</button>
          <button class="btn subtle danger small" data-act="yard-remove"${yardLevels <= 3 ? " disabled" : ""}>− Yard level</button>
        </div>`, "placement, economy & repair")}
        ${s.breach ? card("Breach", rowsOf(s.breach, [], ["breach"]), "breach") : ""}
        <div class="wide">${table}</div>
      </div>
      ${note(`Each type needs at least <b>1</b> ladder rung (boot). <b>L2+ yard</b> on a level row overrides <code class="k">tierByYardLevel</code> for that tier only (e.g. ballista L2 at Yard 3); leave blank for the global gate. <b>+ Yard level</b> adds cap/tier rows (at least <b>3</b>). Yard top level is <code class="k">buildings.json → yard.maxLevel</code>.`)}`;
  }

  /* ---------------------------------------------------------------- page: spells */
  function renderSpells() {
    const spells = D.spells.spells;
    const chosen = spells.find((sp) => sp.id === state.spell) || spells[0];
    const index = spells.indexOf(chosen);
    const element = (sp) => (sp.damageType === "fire" ? "amber" : sp.damageType === "frost" ? "blue" : "violet");

    const cards = spells.map((sp) => {
      const hits = Object.entries(sp.onHit || {});
      return `<section class="card spell-card ${sp === chosen ? "on" : ""}" data-act="spell" data-id="${esc(sp.id)}" role="button" tabindex="0" aria-pressed="${sp === chosen}" title="Edit ${esc(sp.name)}">
        <header class="card-head"><span class="name">${esc(sp.name)}</span><span class="hint">${esc(sp.id)}</span></header>
        <div class="card-body">
          <div class="spell-damage"><span class="dmg">${sp.baseDamage ?? sp.healAmount ?? "—"}</span>
            <span class="chip ${element(sp)}">${esc(sp.damageType || "utility")}</span></div>
          <div class="spell-meta"><span>${esc(sp.mechanicType || "—")}</span><span>${sp.castMs ?? 0} ms cast</span></div>
          ${hits.length ? `<div class="spell-tags">${hits.map(([k, v]) => `<span class="chip tiny">${esc(k)} ${esc(v)}</span>`).join("")}</div>` : `<span class="k">no on-hit payload</span>`}
          <div class="spell-tags spell-footer">
            <span class="chip tiny">cd ${sp.cooldownMs ?? 0} ms</span>
            <span class="chip tiny">${sp.projectileSpeedWu ? `${sp.projectileSpeedWu} WU/s` : `range ${sp.blastRadiusWu ?? "—"}`}</span>
            ${sp.castableInDefense === false ? `<span class="chip tiny red">town only</span>` : ""}
          </div>
        </div>
      </section>`;
    });

    const editor = chosen
      ? `<div class="spell-editor">${at(["spells", index], () => card(`Edit ${chosen.name}`,
        `${field({ key: "name", value: chosen.name, type: "text", label: "Name" })}
        ${rowsOf(chosen, ["id", "name", "onHit"])}
        ${chosen.onHit ? `<div class="subhead">On hit</div>${rowsOf(chosen.onHit, [], ["spells", index, "onHit"])}` : ""}`,
        chosen.id))}</div>`
      : "";
    // The editor is a grid item straight after the card it edits, so it opens on
    // the row under that spell instead of under the whole deck.
    const cells = cards.flatMap((html, i) => (i === index ? [html, editor] : [html]));

    return pageHead("Spells", spells.length, "One card per spell — tap a card to edit its numbers right under it.", `<button class="btn" data-act="add">+ Spell</button>`)
      + `<div class="grid-3">${cells.join("")}</div>`;
  }

  /* ---------------------------------------------------------------- page: consumables */
  function renderConsumables() {
    const items = Object.entries(D.consumables.items);
    return pageHead("Consumables", items.length, "Short rows: price, stack, cooldown, payload.", `<button class="btn" data-act="add">+ Consumable</button>`)
      + `<div class="table-wrap"><table>
        <thead><tr><th>Item</th><th>Kind</th><th class="num">Price</th><th class="num">Stack</th><th class="num">Cooldown</th><th>Payload</th></tr></thead>
        <tbody>${items.map(([id, c]) => {
          const payload = c.healHp ? `heal ${c.healHp} HP` : c.bomb ? `bomb ${c.bomb.damage} dmg · ${c.bomb.radiusWu} WU` : "—";
          return `<tr>
            <td><span class="row-name">${esc(c.name)}</span><span class="id block">${id}</span></td>
            <td><span class="chip tiny ${c.kind === "heal" ? "green" : "amber"}">${esc(c.kind)}</span></td>
            <td class="num"><input class="cell-input" type="number" value="${c.price}" data-dirty-input data-path="items.${id}.price"></td>
            <td class="num"><input class="cell-input" type="number" value="${c.maxStack}" data-dirty-input data-path="items.${id}.maxStack"></td>
            <td class="num"><span class="k">${c.cooldownMs} ms</span></td>
            <td><span class="k">${esc(payload)}</span></td>
          </tr>`;
        }).join("")}</tbody>
      </table></div>`;
  }

  /* ---------------------------------------------------------------- page: maps */
  // `map-art-preview.js` is the browser twin of src/world/mapArtPlan.ts; the
  // catalog and plan are pinned to the game by mapArtPreview.test.ts.
  const MAP_ART = window.MAP_ART_PREVIEW || {
    groundTiles: [],
    gateSets: [],
    plan: () => ({ ground: [], features: [] }),
    groundFile: () => null,
  };
  const GROUND_KEYS = MAP_ART.groundTiles.map((tile) => tile.key);

  function artTextureOptions(value) {
    return GROUND_KEYS.map(
      (key) =>
        `<option value="${esc(key)}"${key === value ? " selected" : ""}>${esc(key)}</option>`,
    ).join("");
  }

  function artKeyList(mapIndex, layerIndex, listKey, values, label, min) {
    const path = `maps.${mapIndex}.art.layers.${layerIndex}.${listKey}`;
    const rows = values.length
      ? values
          .map(
            (value, i) => `<div class="art-row">
          <select class="select-input" data-dirty-input data-path="${path}.${i}">
            ${artTextureOptions(value)}
          </select>
          ${
            values.length > min
              ? `<button class="mini-btn" data-act="art-key-del" data-map="${mapIndex}" data-layer="${layerIndex}" data-list="${listKey}" data-idx="${i}" aria-label="Remove ${esc(value)}">×</button>`
              : `<span class="k">required</span>`
          }
        </div>`,
          )
          .join("")
      : `<div class="k">none</div>`;
    return `<div class="art-field">
      <div class="field-label"><span class="name">${esc(label)}</span><span class="unit">${values.length}/8</span></div>
      <div class="art-list">${rows}</div>
      ${
        values.length < 8
          ? `<button class="btn subtle small" data-act="art-key-add" data-map="${mapIndex}" data-layer="${layerIndex}" data-list="${listKey}">+ tile</button>`
          : ""
      }
    </div>`;
  }

  function optionalArtSelect(mapIndex, layerIndex, key, label, options, current) {
    return `<div class="field wide">
      <div class="field-label"><span class="name">${esc(label)}</span></div>
      <select class="select-input" data-art-layer-select="${key}" data-map="${mapIndex}" data-layer="${layerIndex}">
        <option value="">— none —</option>
        ${options
          .map(
            (value) =>
              `<option value="${esc(value)}"${value === current ? " selected" : ""}>${esc(value)}</option>`,
          )
          .join("")}
      </select>
      <div class="field-key">${esc(key)}</div>
    </div>`;
  }

  function artNum(mapIndex, layerIndex, key, value, label, step = 1) {
    return field({
      key,
      value,
      label,
      unit: "tiles",
      step,
      path: `maps.${mapIndex}.art.layers.${layerIndex}.${key}`,
    });
  }

  function artLayerFields(mapIndex, layerIndex, layer) {
    const base = `maps.${mapIndex}.art.layers.${layerIndex}`;
    if (layer.kind === "scatter") {
      return `<div class="art-numbers">
          ${artNum(mapIndex, layerIndex, "area.x", layer.area.x, "Area X")}
          ${artNum(mapIndex, layerIndex, "area.y", layer.area.y, "Area Y")}
          ${artNum(mapIndex, layerIndex, "area.w", layer.area.w, "Area width")}
          ${artNum(mapIndex, layerIndex, "area.h", layer.area.h, "Area height")}
        </div>
        ${artKeyList(mapIndex, layerIndex, "textureKeys", layer.textureKeys || [], "Floor tiles", 1)}`;
    }
    if (layer.kind === "strip") {
      return `<div class="field wide">
          <div class="field-label"><span class="name">Axis</span></div>
          <select class="select-input" data-dirty-input data-path="${base}.axis">
            <option value="v"${layer.axis === "v" ? " selected" : ""}>vertical</option>
            <option value="h"${layer.axis === "h" ? " selected" : ""}>horizontal</option>
          </select>
          <div class="field-key">axis</div>
        </div>
        <div class="art-numbers">
          ${artNum(mapIndex, layerIndex, "x", layer.x, "X", 0.5)}
          ${artNum(mapIndex, layerIndex, "y", layer.y, "Y")}
          ${artNum(mapIndex, layerIndex, "lengthTiles", layer.lengthTiles, "Length")}
          ${artNum(mapIndex, layerIndex, "widthTiles", layer.widthTiles, "Width")}
        </div>
        ${artKeyList(mapIndex, layerIndex, "textureKeys", layer.textureKeys || [], "Surface tiles", 1)}
        ${artKeyList(mapIndex, layerIndex, "edgeTextureKeys", layer.edgeTextureKeys || [], "Shoulder tiles", 0)}
        ${optionalArtSelect(mapIndex, layerIndex, "tracksTextureKey", "Tracks overlay", GROUND_KEYS, layer.tracksTextureKey || "")}`;
    }
    const tiles = layer.tiles || [];
    const rows = tiles
      .map(
        (tile, tileIndex) => `<div class="art-tile-row">
          <input class="cell-input" type="number" value="${fmt(tile.x)}" step="0.5" data-dirty-input data-path="${base}.tiles.${tileIndex}.x" aria-label="tile x">
          <input class="cell-input" type="number" value="${fmt(tile.y)}" step="0.5" data-dirty-input data-path="${base}.tiles.${tileIndex}.y" aria-label="tile y">
          <select class="select-input" data-dirty-input data-path="${base}.tiles.${tileIndex}.textureKey">${artTextureOptions(tile.textureKey)}</select>
          <select class="select-input" data-art-tile-angle="${mapIndex}" data-map="${mapIndex}" data-layer="${layerIndex}" data-tile="${tileIndex}" aria-label="tile angle">
            ${[0, 90, 180, 270]
              .map(
                (angle) =>
                  `<option value="${angle}"${(tile.angle ?? 0) === angle ? " selected" : ""}>${angle}°</option>`,
              )
              .join("")}
          </select>
          <button class="toggle ${tile.flipX ? "on" : ""}" data-act="art-tile-flip" data-axis="x" data-map="${mapIndex}" data-layer="${layerIndex}" data-tile="${tileIndex}" role="switch" aria-checked="${Boolean(tile.flipX)}" aria-label="flip x"></button>
          <button class="toggle ${tile.flipY ? "on" : ""}" data-act="art-tile-flip" data-axis="y" data-map="${mapIndex}" data-layer="${layerIndex}" data-tile="${tileIndex}" role="switch" aria-checked="${Boolean(tile.flipY)}" aria-label="flip y"></button>
          <button class="mini-btn" data-act="art-tile-del" data-map="${mapIndex}" data-layer="${layerIndex}" data-tile="${tileIndex}" aria-label="Remove tile">×</button>
        </div>`,
      )
      .join("");
    return `<div class="art-tile-head k"><span>x</span><span>y</span><span>texture</span><span>angle</span><span>fx</span><span>fy</span><span></span></div>
      <div class="art-tiles">${rows || `<div class="k">No tiles yet.</div>`}</div>
      <button class="btn subtle small" data-act="art-tile-add" data-map="${mapIndex}" data-layer="${layerIndex}">+ tile</button>`;
  }

  function artLayerCard(mapIndex, layer, layerIndex, count) {
    const hint =
      layer.kind === "scatter"
        ? "under decor"
        : layer.kind === "strip"
          ? `${layer.lengthTiles} × ${layer.widthTiles}`
          : `${(layer.tiles || []).length} tiles`;
    return `<section class="card art-layer" data-layer="${layerIndex}">
      <header class="card-head">
        <span class="card-title">Layer ${layerIndex + 1} · ${esc(layer.kind)}</span>
        <span class="hint">${esc(hint)}</span>
      </header>
      <div class="card-body">
        <div class="art-layer-tools">
          <button class="mini-btn" data-act="art-layer-move" data-dir="-1" data-map="${mapIndex}" data-layer="${layerIndex}"${layerIndex === 0 ? " disabled" : ""} aria-label="Move layer up">↑</button>
          <button class="mini-btn" data-act="art-layer-move" data-dir="1" data-map="${mapIndex}" data-layer="${layerIndex}"${layerIndex === count - 1 ? " disabled" : ""} aria-label="Move layer down">↓</button>
          <button class="btn subtle danger small" data-act="art-layer-del" data-map="${mapIndex}" data-layer="${layerIndex}">Remove</button>
        </div>
        ${artLayerFields(mapIndex, layerIndex, layer)}
      </div>
    </section>`;
  }

  function defaultArtLayer(kind, fieldSpec) {
    const floor = ["ground_night_grass", "ground_night_grass_b", "ground_night_grass_c", "ground_night_grass_d"].filter((key) => MAP_ART.groundFile(key));
    const road = ["ground_night_road", "ground_night_road_b", "ground_night_road_c", "ground_night_road_d"].filter((key) => MAP_ART.groundFile(key));
    const cols = Math.max(1, fieldSpec.cols);
    const rows = Math.max(1, fieldSpec.rows);
    const width = Math.min(4, cols);
    if (kind === "scatter") {
      return {
        kind: "scatter",
        area: { x: 0, y: 0, w: cols, h: rows },
        textureKeys: floor.length ? floor : GROUND_KEYS.slice(0, 1),
      };
    }
    if (kind === "place") {
      return {
        kind: "place",
        tiles: [
          { x: 0, y: 0, textureKey: GROUND_KEYS[0] || "ground_0", angle: 0 },
        ],
      };
    }
    return {
      kind: "strip",
      axis: "v",
      x: (cols - width) / 2,
      y: 0,
      lengthTiles: rows,
      widthTiles: width,
      textureKeys: road.length ? road : floor.slice(0, 1),
    };
  }

  function artDefaults(map) {
    return {
      layers: [
        defaultArtLayer("scatter", map.field),
        defaultArtLayer("strip", map.field),
      ],
    };
  }

  function applyLayerSelect(el) {
    const layer =
      D["defense-maps"].maps[Number(el.dataset.map)]?.art?.layers?.[
        Number(el.dataset.layer)
      ];
    if (!layer) return;
    const key = el.dataset.artLayerSelect;
    if (el.value) layer[key] = el.value;
    else delete layer[key];
    structural(
      `maps.${el.dataset.map}.art.layers.${el.dataset.layer}.${key}`,
    );
    refresh();
  }

  function applyGate(el) {
    const art = D["defense-maps"].maps[Number(el.dataset.artGate)]?.art;
    if (!art) return;
    if (!el.value) delete art.gate;
    else
      art.gate = {
        textureKey: el.value,
        tilesWide: art.gate?.tilesWide ?? 4,
      };
    structural(`maps.${el.dataset.artGate}.art.gate`);
    refresh();
  }

  function applyTileAngle(el) {
    const tile =
      D["defense-maps"].maps[Number(el.dataset.map)]?.art?.layers?.[
        Number(el.dataset.layer)
      ]?.tiles?.[Number(el.dataset.tile)];
    if (!tile) return;
    tile.angle = Number(el.value);
    structural(
      `maps.${el.dataset.map}.art.layers.${el.dataset.layer}.tiles.${el.dataset.tile}.angle`,
    );
    refresh();
  }

  /** The art preview: the same layer plan the game draws. */
  function mapArtPreview(map, mapIndex) {
    const art = map.art;
    if (!art) {
      return `<div class="lane-preview map-art-preview"><div class="lane-title">Art preview</div>
        ${note("This map has no <b>art</b> block: it uses the shared ground and wall band.")}
        <button class="btn" data-act="art-create" data-map="${mapIndex}">Add map art</button></div>`;
    }
    const { cols, rows } = map.field;
    const layers = art.layers || [];
    const plan = MAP_ART.plan({
      layers,
      overlays: art.overlays || [],
      cols,
      rows,
      textureExists: (key) => Boolean(MAP_ART.groundFile(key)),
    });
    // Shipped beside the editor (and checked byte-for-byte against
    // public/assets by mapArtPreview.test.ts), because Config Studio is served
    // with public/ as its root, where a repo-relative path would not resolve.
    const base = "assets/tilesets/ground/";
    const fileOf = (key) => {
      const file = MAP_ART.groundFile(key);
      return file ? `${base}${file}` : null;
    };
    const hue = (key) =>
      [...String(key)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0);
    const sharedFloor = plan.ground.length === 0;
    const fallbackFloor = sharedFloor ? fileOf("ground_0") : null;
    const tileHtml = (tile) => {
      const file = fileOf(tile.textureKey);
      const fallback =
        tile.role === "edge"
          ? `hsl(${78 + (hue(tile.textureKey) % 24)} 14% 23%)`
          : tile.role === "scatter"
            ? `hsl(88 9% ${15 + (hue(tile.textureKey) % 10)}%)`
            : `hsl(30 16% ${16 + (hue(tile.textureKey) % 14)}%)`;
      const transform = `rotate(${tile.angle}deg) scale(${tile.flipX ? -1 : 1},${tile.flipY ? -1 : 1})`;
      return `<div class="map-art-tile" data-role="${tile.role}" data-layer="${tile.layer}" title="${esc(tile.textureKey)}" style="left:calc(var(--map-cell) * ${tile.x});top:calc(var(--map-cell) * ${tile.y});background:${fallback}">${
        file
          ? `<img src="${esc(file)}" alt="" loading="lazy" style="transform:${transform}" onerror="this.remove()">`
          : ""
      }</div>`;
    };
    const features = plan.features
      .map((item) => {
        if (item.kind === "tile") return tileHtml(item.tile);
        const o = item.overlay;
        const file = fileOf(o.textureKey);
        return `<div class="map-art-tile map-art-overlay" data-role="overlay" data-layer="${o.layer}" title="${esc(o.textureKey)}" style="left:calc(var(--map-cell) * ${o.cx - o.widthTiles / 2});top:calc(var(--map-cell) * ${o.cy - o.heightTiles / 2});width:calc(var(--map-cell) * ${o.widthTiles});height:calc(var(--map-cell) * ${o.heightTiles});transform:rotate(${o.angle}deg) scale(${o.flipX ? -1 : 1},${o.flipY ? -1 : 1})">${
          file
            ? `<img src="${esc(file)}" alt="" loading="lazy" onerror="this.remove()">`
            : ""
        }</div>`;
      })
      .join("");
    const featureTiles = plan.features.filter(
      (item) => item.kind === "tile",
    ).length;
    return `<div class="lane-preview map-art-preview">
      <div class="lane-title">Art preview <span class="k">${layers.length} layers · ${sharedFloor ? "shared floor" : `${plan.ground.length} floor`} · ${featureTiles} feature tiles</span></div>
      <div class="map-art-board" style="width:calc(var(--map-cell) * ${cols});height:calc(var(--map-cell) * ${rows})${fallbackFloor ? `;background-image:url('${fallbackFloor}');background-size:calc(var(--map-cell)) calc(var(--map-cell))` : ""}">
        ${plan.ground.map(tileHtml).join("")}
        ${features}
      </div>
      <div class="lane-legend"><span><i class="legend-field"></i>scatter / floor</span><span><i class="legend-road"></i>strip</span><span><i class="legend-shoulder"></i>shoulder</span><span><i class="legend-place"></i>place</span></div>
    </div>`;
  }

  function renderMaps() {
    const maps = D["defense-maps"].maps;
    const map = maps.find((m) => m.id === state.map) || maps[0];
    const obstacles = map.obstacles || [];
    const obstacleAt = new Set(obstacles.map((o) => `${o.tileX},${o.tileY}`));
    const { cols, rows } = map.field;
    const mapIndex = maps.indexOf(map);
    const cells = Array.from({ length: rows * cols }, (_, i) => {
      const x = i % cols;
      const y = Math.floor(i / cols);
      const obstacle = obstacleAt.has(`${x},${y}`);
      return `<div class="map-cell${obstacle ? " obstacle" : ""}" title="${obstacle ? "obstacle" : `tile ${x},${y}`}"></div>`;
    }).join("");

    return pageHead("Defense maps", maps.length, "Obstacle coordinates are hard to read as JSON, so the map is drawn at tile scale.", `<button class="btn" data-act="add">+ Map</button>`)
      + `<div class="tabs">${maps.map((m) => `<button class="tab ${m.id === map.id ? "on" : ""}" data-act="map" data-id="${m.id}">${esc(m.id)}<span class="n">${m.obstacles.length}</span></button>`).join("")}</div>
      <div class="map-layout">
        <div class="stack">
          <div class="map-stage"><div>
            <div class="map-grid" style="grid-template-columns:repeat(${cols}, var(--map-cell))">${cells}</div>
            <div class="map-legend"><span><i class="legend-field"></i>field</span><span><i class="legend-rock"></i>obstacle</span><span class="k">${cols} × ${rows} tiles</span></div>
          </div>${mapArtPreview(map, mapIndex)}</div>
          <div class="table-wrap"><table>
            <thead><tr><th class="num">Column</th><th class="num">Row</th><th>Texture</th><th></th></tr></thead>
            <tbody>${obstacles.map((o) => `<tr>
              <td class="num"><input class="cell-input" type="number" value="${o.tileX}" data-dirty-input data-path="maps.${mapIndex}.obstacles.${obstacles.indexOf(o)}.tileX"></td>
              <td class="num"><input class="cell-input" type="number" value="${o.tileY}" data-dirty-input data-path="maps.${mapIndex}.obstacles.${obstacles.indexOf(o)}.tileY"></td>
              <td><span class="chip tiny">${esc(o.textureKey)}</span></td>
              <td class="num"><button class="btn subtle danger small" data-act="obstacle-del" data-idx="${obstacles.indexOf(o)}">Remove</button></td>
            </tr>`).join("")}</tbody>
          </table></div>
        </div>
        <div class="stack">
          ${card("Field", at(["maps", mapIndex, "field"], () => `${field({ key: "cols", value: cols, label: "Columns" })}${field({ key: "rows", value: rows, label: "Rows" })}`), "tile grid")}
          ${card("Default", field({ key: "defaultMapId", value: D["defense-maps"].defaultMapId, type: "enum", options: maps.map((m) => m.id), label: "Default map" }), "boot")}
          ${map.art
            ? card("Art layers", `
                <div class="art-actions">
                  ${["scatter", "strip", "place"].map((kind) => `<button class="btn subtle small" data-act="art-layer-add" data-map="${mapIndex}" data-kind="${kind}">+ ${kind}</button>`).join("")}
                </div>
                <div class="field wide">
                  <div class="field-label"><span class="name">Gate set</span></div>
                  <select class="select-input" data-art-gate="${mapIndex}">
                    <option value="">— none —</option>
                    ${MAP_ART.gateSets.map((key) => `<option value="${esc(key)}"${key === map.art.gate?.textureKey ? " selected" : ""}>${esc(key)}</option>`).join("")}
                  </select>
                  <div class="field-key">gate.textureKey</div>
                </div>
                ${map.art.gate ? field({ key: "gate.tilesWide", value: map.art.gate.tilesWide, path: `maps.${mapIndex}.art.gate.tilesWide`, label: "Gate width", unit: "wall tiles" }) : ""}
                <div class="art-layers">${(map.art.layers || []).map((layer, layerIndex) => artLayerCard(mapIndex, layer, layerIndex, (map.art.layers || []).length)).join("")}</div>
                ${note("Scatter layers draw under ground decor; strip and place layers draw over it, in this order. A bend or fork is two overlapping strips: a shoulder is skipped where another strip covers the tile outside it.")}`, "ordered")
            : card("Art layers", `${note("This map draws the shared ground and wall band.")}<button class="btn" data-act="art-create" data-map="${mapIndex}">Add map art</button>`, "optional")}
          ${note("Tiles are one WU-grid cell. Obstacles block pathing; hero and spawn bands are derived from the field in code.")}
        </div>
      </div>`;
  }

  /* ---------------------------------------------------------------- page: town */
  function renderTown() {
    const t = D.town_layout;
    const maxX = Math.max(...t.slots.map((s) => s.x), 540);
    const maxY = Math.max(...t.slots.map((s) => s.y), 1000);
    const buildings = D.town_buildings;
    const labelOf = (s) => buildings[s.buildingId]?.label || s.buildingId;

    const slots = t.slots.map((s, i) => `<button class="town-slot ${state.slot === i ? "on" : ""}" data-act="slot" data-idx="${i}"
      style="left:${(s.x / maxX) * 100}%;top:${(s.y / maxY) * 100}%" title="${esc(labelOf(s))}">
      <i>${esc(labelOf(s).slice(0, 2).toUpperCase())}</i>
      ${state.slot === i ? `<span>${esc(labelOf(s))}</span>` : ""}
    </button>`).join("");

    // The select action is its own button: an input nested in a button is not
    // focusable in practice, because clicking it also selects the row and the
    // re-render then throws the typed coordinate away.
    const rows = t.slots.map((s, i) => `<div class="slot-row ${state.slot === i ? "on" : ""}">
      <button class="slot-pick" data-act="slot" data-idx="${i}" title="Show ${esc(labelOf(s))} on the map"><span class="nm">${esc(labelOf(s))}</span></button>
      <input class="cell-input" type="number" value="${fmt(s.x)}" data-dirty-input data-path="slots.${i}.x" aria-label="${esc(labelOf(s))} x">
      <input class="cell-input" type="number" value="${fmt(s.y)}" data-dirty-input data-path="slots.${i}.y" aria-label="${esc(labelOf(s))} y">
      <button class="slot-del" data-act="slot-del" data-idx="${i}" title="Remove ${esc(labelOf(s))}" aria-label="Remove ${esc(labelOf(s))}">×</button>
    </div>`).join("");

    return pageHead("Town layout", `${t.slots.length} slots`, "Coordinates only make sense on the map — pick a dot, then type exact x/y.",
      `<button class="btn" data-act="slot-add">+ Slot</button>`)
      + `<div class="grid-2 stretch">
        <div class="town-canvas">${slots}</div>
        <div class="stack">
          ${card("Placement", `${field({ key: "buildingDisplayScale", value: t.buildingDisplayScale, label: "Building display scale" })}<div class="k">Positions are in the town's design space; the glow marks the selected slot.</div>`, "town_layout")}
          ${card("Slots", `<div class="slot-head k"><span>building</span><span>x · y</span></div><div class="slot-rows">${rows}</div>`, `${t.slots.length} rows`)}
        </div>
      </div>`;
  }

  function renderTownBuildings() {
    const entries = Object.entries(D.town_buildings);
    return pageHead("Town buildings", entries.length, "Props, their footprint and what interacting with them unlocks — every field edits in place.")
      + `<div class="grid-3">${entries.map(([id, b]) => card(b.label || id, at([id], () => `
        ${field({ key: "label", value: b.label || "", type: "text", label: "Label" })}
        ${field({ key: "width", value: b.width, label: "Width", unit: "px" })}
        ${field({ key: "height", value: b.height, label: "Height", unit: "px" })}
        ${Object.keys(b).filter((k) => !["label", "width", "height"].includes(k)).map((k) => autoField(k, b[k])).join("")}
        <div class="k">${esc(id)} · town_buildings.json</div>`), "town prop")).join("")}</div>`;
  }

  /* ---------------------------------------------------------------- page: damage numbers */
  function renderDamage() {
    const dn = D["damage-numbers"];
    const styles = Object.entries(dn.styles);
    const [name, st] = styles.find(([k]) => k === state.damageStyle) || styles[0];
    const previewStyle = (s) => `color:${s.fill};-webkit-text-stroke:${s.strokeThickness || 0}px ${s.stroke};paint-order:stroke fill;font-weight:800`;

    return pageHead("Damage numbers", `${styles.length} styles`, "Colour and motion are the config — preview them on the actual numbers.")
      + `<div class="dmg-preview">
        ${styles.slice(0, 7).map(([k, s]) => `<div class="dmg-sample"><span class="num" style="${previewStyle(s)};font-size:${Math.min(30, s.fontSize || 18)}px">${Math.round((s.fontSize || 18) * 1.4)}</span><span class="lbl" style="color:${s.fill}">${esc(k)}</span></div>`).join("")}
        <div class="dmg-sample"><span class="num" style="${previewStyle(styles[0][1])};color:${dn.critFill};font-size:30px">84</span><span class="lbl">crit</span></div>
        <div class="dmg-sample"><span class="num" style="color:${dn.incomingFill};font-size:24px">−12</span><span class="lbl">incoming</span></div>
      </div>
      <div class="grid-2 spaced-sm">
        ${card("Global", `
          ${field({ key: "enabled", value: dn.enabled, type: "bool", label: "Enabled" })}
          ${field({ key: "maxActive", value: dn.maxActive, label: "Max active" })}
          ${field({ key: "aggregateWindowMs", value: dn.aggregateWindowMs, label: "Aggregation window", unit: "ms" })}
          ${field({ key: "offsetY", value: dn.offsetY, label: "Vertical offset", unit: "px" })}
          ${field({ key: "anchorHeightFrac", value: dn.anchorHeightFrac, label: "Anchor height", unit: "×body" })}
          <div class="field wide"><div class="field-label"><span class="name">Fixed colours</span></div>
            <div class="swatch-row">
              <i class="swatch" style="background:${dn.critFill}"></i><input class="text-input short" value="${dn.critFill}" data-dirty-input data-path="critFill">
              <i class="swatch" style="background:${dn.incomingFill}"></i><input class="text-input short" value="${dn.incomingFill}" data-dirty-input data-path="incomingFill">
            </div><div class="field-key">critFill · incomingFill</div>
          </div>`, "damage-numbers.json")}
                  ${card("Style", `${at(["styles", name], () => `
          <div class="chips">${styles.map(([k, s]) => `<button class="chip ${k === name ? "gold" : ""}" data-act="damage-style" data-id="${k}"><i class="rarity-dot" style="background:${s.fill}"></i>${esc(k)}</button>`).join("")}</div>
          ${field({ key: "fontSize", value: st.fontSize, label: "Font size", unit: "px" })}
          ${field({ key: "critFontSize", value: st.critFontSize, label: "Crit font size", unit: "px" })}
          ${field({ key: "strokeThickness", value: st.strokeThickness, label: "Outline", unit: "px" })}
          ${field({ key: "motion.durationMs", value: st.motion?.durationMs ?? 0, label: "Rise duration", unit: "ms" })}
          ${field({ key: "motion.fadeStartT", value: st.motion?.fadeStartT ?? 0, label: "Fade start", unit: "0–1", step: 0.05 })}
          ${field({ key: "motion.driftY", value: st.motion?.driftY ?? 0, label: "Drift", unit: "px" })}
          ${field({ key: "motion.popScale", value: st.motion?.popScale ?? 1, label: "Pop scale" })}`)}`, name)}
      </div>`;
  }

  function renderHitFlash() {
    const hf = D["hit-flash"];
    const families = Object.entries(hf.families);
    const hex = (n) => `#${(Number(n) >>> 0).toString(16).padStart(6, "0")}`;

    return pageHead("Hit flash", `${families.length} families`, "A tint number is unreadable, so each family shows its actual flash colour.")
      + `<div class="grid-3 spaced-sm">
        ${field({ key: "durationMs", value: hf.durationMs, label: "Default duration", unit: "ms" })}
        ${derivedField("Families", families.length)}
      </div>
      <div class="flash-grid">${families.map(([k, f]) => `<div class="flash-tile">
        <div class="flash-swatch" style="background:linear-gradient(135deg, ${hex(f.tint)}, ${hex(f.tint)}aa 55%, #17120f)"></div>
        <div class="flash-body">
          <div class="flash-name">${esc(k)}</div>
          <div class="flash-meta"><span>${esc(f.mode)}</span><span>${hex(f.tint)}</span></div>
          <div class="spell-tags tight">
            <span class="chip tiny ${f.alphaFade ? "green" : ""}">alpha</span>
            <span class="chip tiny ${f.colorFade ? "violet" : ""}">colour</span>
            <span class="chip tiny">${f.peakAlpha}</span>
          </div>
          ${field({ key: `families.${k}.durationMs`, value: f.durationMs ?? hf.durationMs, label: "Flash", unit: "ms", create: true })}
        </div>
      </div>`).join("")}</div>
      ${card("Behaviour", `${note(`A tint is multiplied or filled over the body for that family's <b>Flash</b> duration — the <b>Default duration</b> when a family has none. <b>mode</b> picks fill vs multiply; <b>colorFade</b> eases the tint back, <b>alphaFade</b> fades the overlay out.`)}
        ${note("Each tile shows its decimal tint as the colour it actually paints, so you can tune it without guessing hex.")}`, "per family")}`;
  }

  /* ---------------------------------------------------------------- generic settings */
  const keyButton = (target) => `<div class="key-add"><button class="btn subtle small" data-act="key-new" data-target="${esc(target ?? "")}">+ Key</button>${state.keyTarget === target ? keyForm(target) : ""}</div>`;

  function keyForm(target) {
    return `<div class="key-form">
      <input class="text-input" id="newKeyName" placeholder="keyName" autocomplete="off" spellcheck="false" aria-label="New key name">
      <select class="select-input" id="newKeyType" aria-label="New key type">
        <option value="number">number</option><option value="text">text</option><option value="bool">true / false</option>
      </select>
      <input class="text-input" id="newKeyValue" placeholder="0" autocomplete="off" spellcheck="false" aria-label="New key value">
      <button class="btn primary small" data-act="key-add" data-target="${esc(target ?? "")}">Add key</button>
      <button class="btn subtle small" data-act="key-cancel">Cancel</button>
    </div>`;
  }

  function renderSettings(p) {
    const data = dataOf(p);
    const scalars = Object.keys(data).filter((k) => isScalar(data[k]));
    const groups = Object.keys(data).filter((k) => isGroup(data[k]));
    const arrays = Object.keys(data).filter((k) => Array.isArray(data[k]));

    const groupCards = groups.map((k) => {
      const entries = Object.entries(data[k]);
      const body = [
        ...entries.filter(([, v]) => isScalar(v)).map(([ik, iv]) => autoField(ik, iv, [k])),
        ...entries.filter(([, v]) => Array.isArray(v)).map(([ik, iv]) => arrayField(ik, iv, [k])),
        ...entries.filter(([, v]) => isGroup(v)).map(([ik, iv]) => `<div class="subhead">${esc(human(ik))}</div>${rowsOf(iv, [], [k, ik])}`),
      ].join("");
      return card(k, body + keyButton(k), `${entries.length} fields`);
    }).join("");

    return pageHead(p.title, `${p.count} fields`, p.sub)
      + `<div class="settings-grid">
        ${scalars.length ? card("Global", scalars.map((k) => autoField(k, data[k])).join("") + keyButton(null), `${scalars.length} fields`) : ""}
        ${groupCards}
        ${arrays.length ? card("Lists", arrays.map((k) => arrayField(k, data[k])).join(""), "one box per slot") : ""}
        ${p.link ? card("Cross-links", `${note(p.link.note)}<button class="btn" data-act="page" data-page="${p.link.page}">${esc(p.link.label)}</button>`, "shared") : ""}
      </div>`;
  }

  /* ---------------------------------------------------------------- router */
  const RENDERERS = {
    enemies: renderEnemies, items: renderItems, waves: renderWaves, talents: renderTalents,
    player: renderPlayer, loot: renderLoot, shops: renderShops, buildings: renderBuildings,
    structures: renderStructures, spells: renderSpells, consumables: renderConsumables,
    maps: renderMaps, town: renderTown, townBuildings: renderTownBuildings,
    damage: renderDamage, hitFlash: renderHitFlash,
  };
  const renderPage = (p) => at([], () => (RENDERERS[p.kind] || renderSettings)(p));

  /* ---------------------------------------------------------------- events */
  let toastTimer;
  function toast(msg) {
    const el = $("#toast");
    el.innerHTML = `<span class="dot"></span>${esc(msg)}`;
    el.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("on"), 2600);
  }

  const changedPaths = new Set();
  function markDirty(el) {
    if (el?.dataset.path) changedPaths.add(`${state.page}:${el.dataset.path}`);
    reconcileEdits();
    // Typing the loaded value back clears the marker on the field in hand, not just
    // on the next render.
    if (el?.closest) el.closest(".field")?.classList.toggle("changed", isMarked(el?.dataset.path));
    paintSave();
    renderNav();
    validateDocs();
    scheduleDraft();
  }

  /** Dirty bookkeeping for a change that is not a single input (array length edits). */
  function touchPath(path) {
    changedPaths.add(`${state.page}:${path}`);
    reconcileEdits();
    paintSave();
    renderNav();
    validateDocs();
    scheduleDraft();
  }

  /**
   * Is this path among the recorded edits? Renders ask this, so a change made with a
   * stepper button (which re-renders at once) keeps its marker like a typed one.
   */
  function isMarked(path) {
    const key = `${state.page}:${path}`;
    if (changedPaths.has(key)) return true;
    for (const entry of changedPaths) if (entry.startsWith(`${key}.`)) return true;
    return false;
  }

  /** One edit can span two documents (a shop level is also a building cost rung). */
  function touchPathOn(pageId, path) {
    if (!path) return;
    changedPaths.add(`${pageId}:${path}`);
    reconcileEdits();
  }

  /** Each file as it was loaded, parsed once per load (the text changes on reload). */
  const loadedCache = new Map();
  function loadedDoc(dataKey) {
    const text = canonical[dataKey];
    if (!text) return null;
    const hit = loadedCache.get(dataKey);
    if (hit && hit.text === text) return hit.doc;
    let doc = null;
    try {
      doc = JSON.parse(text);
    } catch {
      doc = null;
    }
    loadedCache.set(dataKey, { text, doc });
    return doc;
  }

  function dataKeyOf(pageId) {
    const page = PAGES.find((p) => p.id === pageId);
    return page ? DATA_KEYS[page.id] || page.id : null;
  }

  /**
   * Does this path hold the value its file was loaded with? A path that resolves in
   * neither document (`add.<key>`, `obstacles.remove`) is bookkeeping for a row that
   * was added or removed, so it is never settled here and keeps its entry.
   */
  function matchesLoaded(pageId, path) {
    const dataKey = dataKeyOf(pageId);
    if (!dataKey) return false;
    const before = valueAt(loadedDoc(dataKey), path);
    const after = valueAt(pageRoot(pageId), path);
    if (before === undefined && after === undefined) return false;
    return JSON.stringify(before) === JSON.stringify(after);
  }

  /** A marker path neither the file nor the live page resolves, like `add.<id>`. */
  function resolvesNowhere(pageId, path) {
    const dataKey = dataKeyOf(pageId);
    if (!dataKey) return false;
    return (
      valueAt(pageRoot(pageId), path) === undefined &&
      valueAt(loadedDoc(dataKey), path) === undefined
    );
  }

  /** Is the whole page back to the document its file loaded, value for value? */
  function pageMatchesLoaded(pageId) {
    const dataKey = dataKeyOf(pageId);
    const loaded = dataKey ? loadedDoc(dataKey) : null;
    if (!loaded) return false;
    return JSON.stringify(pageRoot(pageId)) === JSON.stringify(loaded);
  }

  /**
   * Forget the markers under a row that the file never had and the live tree no longer
   * has either: a row added and then removed again is not a change, but its paths
   * resolve in neither document, so `matchesLoaded` cannot settle them on its own.
   * Only the code that removed the row knows both sides are empty. A deletion of a row
   * the file did have keeps its entry, so this is a no-op for it.
   */
  function forgetAbsentRow(pageId, path) {
    if (valueAt(pageRoot(pageId), path) !== undefined) return;
    const dataKey = dataKeyOf(pageId);
    if (!dataKey || valueAt(loadedDoc(dataKey), path) !== undefined) return;
    const key = `${pageId}:${path}`;
    for (const entry of [...changedPaths]) {
      if (entry === key || entry.startsWith(`${key}.`)) changedPaths.delete(entry);
    }
    reconcileEdits();
  }

  /**
   * Forget edits that are back to the loaded file (55 → 56 → 55), so the unsaved
   * count and the review sheet only cover what a save would really commit.
   */
  function reconcileEdits() {
    const pages = new Set();
    const stuck = new Set();
    for (const entry of [...changedPaths]) {
      const cut = entry.indexOf(":");
      if (cut < 1) continue;
      const pageId = entry.slice(0, cut);
      const path = entry.slice(cut + 1);
      if (matchesLoaded(pageId, path)) {
        changedPaths.delete(entry);
        continue;
      }
      pages.add(pageId);
      if (resolvesNowhere(pageId, path)) stuck.add(pageId);
    }
    // A row added and removed again leaves markers like `add.<id>` or `groups.remove`,
    // which name no value either document has, so no single path can settle them.
    // When the page's whole document is back to its file, nothing on it is pending.
    for (const pageId of stuck) {
      if (!pageMatchesLoaded(pageId)) continue;
      const prefix = `${pageId}:`;
      for (const entry of [...changedPaths]) {
        if (entry.startsWith(prefix)) changedPaths.delete(entry);
      }
      pages.delete(pageId);
    }
    state.dirtyPages = pages;
    state.dirty = changedPaths.size;
  }

  /** Next rung of a ladder: continue the step of the last two levels, never shrink. */
  function stepValue(last, prev, floor) {
    const value = last ?? floor;
    if (value === 0 && floor === 0) return 0; // traps keep hp 0
    const gap = value - (prev ?? value);
    return Math.max(floor, Math.round(value + (gap > 0 ? gap : Math.max(1, value * 0.4))));
  }

  /** Add or remove the last level of one structure type (its hp/cost ladder). */
  function changeTypeLevels(id, dir) {
    const type = D.structures.types?.[id];
    if (!type || !Array.isArray(type.levels)) return null;
    const levels = type.levels;
    if (dir > 0) {
      const last = levels[levels.length - 1] || { hp: 0, cost: 1 };
      const prev = levels[levels.length - 2];
      levels.push({ ...last, hp: stepValue(last.hp, prev?.hp, 0), cost: stepValue(last.cost, prev?.cost, 1) });
      return `types.${id}.levels.${levels.length - 1}.hp`;
    }
    // Boot needs at least one level per type (`normalizeStructures.ts`).
    if (levels.length <= 1) return null;
    levels.pop();
    return `types.${id}.levels.${levels.length - 1}.cost`;
  }

  /**
   * A shop's upgrade level lives in two files: `shops.<id>.levels[i]` is what
   * L(i+2) overrides, and `buildings.<id>.costByLevel[i]` is what buys it. The
   * game caps purchases at `min(maxLevel, levels.length)`, so the rows move together.
   *
   * A hand-authored shop can be missing rows for levels it already pays for. Rows
   * are safe to synthesize — an empty row inherits L1 — unlike a cost, which is
   * real data, so the shop side is the one that gets padded.
   */
  function padShopRows(id, target) {
    const shop = D.shops?.[id];
    const costs = D.buildings?.[id]?.costByLevel;
    if (!shop || !Array.isArray(costs) || !costs.length) return 0;
    if (!Array.isArray(shop.levels)) shop.levels = [];
    let padded = 0;
    while (shop.levels.length < target) {
      shop.levels.push({});
      padded += 1;
    }
    return padded;
  }

  /** Append the override row for one level, copying the row below it. */
  function addShopRow(id) {
    const shop = D.shops?.[id];
    if (!shop) return null;
    if (!Array.isArray(shop.levels)) shop.levels = [];
    shop.levels.push(clone(shop.levels[shop.levels.length - 1] ?? {}));
    return `${id}.levels.${shop.levels.length - 1}`;
  }

  /** Add or remove the last shop override row (the building rung is the caller's). */
  function growShopLevels(id, dir) {
    const levels = D.shops?.[id]?.levels;
    if (!Array.isArray(levels)) return null;
    if (dir > 0) return addShopRow(id);
    if (levels.length <= 1) return null;
    levels.pop();
    return `${id}.levels.${levels.length - 1}`;
  }

  /** Add or remove the last upgrade level of a town building (the Yard's top level). */
  function changeBuildingLevels(id, dir) {
    const building = D.buildings[id];
    if (!building) return null;
    if (!Array.isArray(building.costByLevel)) building.costByLevel = [];
    const costs = building.costByLevel;
    if (dir > 0) {
      // Pad first: there must be a row for every level the shop already pays for,
      // or the new rung is a second paid level with no override behind it.
      const padded = padShopRows(id, costs.length);
      const last = costs[costs.length - 1] ?? 10;
      costs.push(stepValue(last, costs[costs.length - 2], 1));
      building.maxLevel = costs.length;
      return { path: `${id}.costByLevel.${costs.length - 1}`, shopPath: growShopLevels(id, 1), padded };
    }
    if (costs.length <= 1) return null;
    costs.pop();
    building.maxLevel = costs.length;
    return { path: `${id}.maxLevel`, shopPath: growShopLevels(id, -1) };
  }

  /** Add or remove a shop level (and the building rung that buys it). */
  function changeShopLevels(id, dir) {
    const shop = D.shops?.[id];
    const building = D.buildings?.[id];
    if (!shop) return null;
    if (!Array.isArray(shop.levels)) shop.levels = [];
    const levels = shop.levels;
    const costs = Array.isArray(building?.costByLevel) ? building.costByLevel : null;
    let buildingPath = null;
    if (dir > 0) {
      const padded = padShopRows(id, costs ? costs.length : levels.length);
      levels.push(clone(levels[levels.length - 1] ?? {}));
      let cost = null;
      if (costs) {
        const last = costs[costs.length - 1] ?? 10;
        costs.push(stepValue(last, costs[costs.length - 2], 1));
        building.maxLevel = costs.length;
        buildingPath = `${id}.costByLevel.${costs.length - 1}`;
        cost = costs[costs.length - 1];
      }
      return { path: `${id}.levels.${levels.length - 1}`, buildingPath, cost, padded };
    }
    if (levels.length <= 1) return null;
    levels.pop();
    if (costs && costs.length > 1) {
      costs.pop();
      building.maxLevel = costs.length;
      buildingPath = `${id}.maxLevel`;
    }
    return { path: `${id}.levels.${levels.length - 1}`, buildingPath };
  }

  /** Add or remove a Yard level: the cap and tier tables always grow together. */
  function changeYardLevels(dir) {
    const s = D.structures;
    const caps = s?.maxStructuresByYardLevel;
    const tiers = s?.tierByYardLevel;
    if (!Array.isArray(caps) || !Array.isArray(tiers)) return null;
    if (dir > 0) {
      const lastCap = caps[caps.length - 1] ?? 0;
      caps.push(stepValue(lastCap, caps[caps.length - 2], 1));
      const top = Math.max(
        tiers[tiers.length - 1] ?? 1,
        ...Object.values(s.types || {}).map((t) => (t.levels || []).length),
      );
      // A new Yard level unlocks one tier above the last, when a ladder has it.
      tiers.push(Math.min(top, (tiers[tiers.length - 1] ?? 1) + 1));
      return `maxStructuresByYardLevel.${caps.length - 1}`;
    }
    if (caps.length <= 3) return null;
    caps.pop();
    tiers.pop();
    return `maxStructuresByYardLevel.${caps.length - 1}`;
  }

  /* ------------------------------------------------------------- add & delete */
  /** A change that is a new or removed row rather than one typed value. */
  function structural(path) {
    touchPath(path);
    updateCrumb(pageOf(state.page));
  }

  function addEnemy() {
    const template = Object.values(D.enemies)[0];
    if (!template) return toast("No enemy to model the new one on");
    const id = uniqueId(D.enemies, "enemy");
    D.enemies[id] = { ...clone(template), displayName: "New enemy", placeholderArt: true };
    state.enemy = id;
    state.enemyView = state.mobile ? "detail" : "list";
    buildPages();
    buildVocab();
    structural(`add.${id}`);
    refresh();
    renderNav();
    toast("New enemy added — edit it, then Save");
  }

  function duplicateEnemy(id) {
    const source = D.enemies[id];
    if (!source) return;
    const next = uniqueId(D.enemies, `${id}_copy`);
    D.enemies[next] = { ...clone(source), displayName: `${source.displayName || id} copy` };
    state.enemy = next;
    state.enemyView = state.mobile ? "detail" : "list";
    buildPages();
    buildVocab();
    structural(`duplicate.${id}`);
    refresh();
    renderNav();
    toast(`Duplicated ${id} → ${next}`);
  }

  function deleteEnemy(id) {
    const row = D.enemies[id];
    if (!row) return;
    if (Object.keys(D.enemies).length <= 1) return toast("Keep at least one enemy");
    const name = row.displayName || id;
    const used = Object.values(D.waves).some((w) => (w.groups || []).some((g) => g.enemyId === id));
    if (!confirm(`Delete ${name}${used ? " — it is used by a wave group, which will fail the save" : ""}?`)) return;
    delete D.enemies[id];
    if (state.enemy === id) state.enemy = Object.keys(D.enemies)[0];
    buildPages();
    buildVocab();
    structural(`delete.${id}`);
    refresh();
    renderNav();
    toast(`Deleted ${name}`);
  }

  function addGroup() {
    const night = D.waves[state.night];
    if (!night) return;
    if (!Array.isArray(night.groups)) night.groups = [];
    const groups = night.groups;
    const end = groups.reduce(
      (n, g) => Math.max(n, (g.atMs || 0) + Math.max(0, (g.count || 1) - 1) * (g.intervalMs || 0)),
      0,
    );
    const last = groups[groups.length - 1];
    groups.push({
      enemyId: last?.enemyId || Object.keys(D.enemies)[0],
      count: 5,
      atMs: end + 1000,
      intervalMs: last?.intervalMs || 1200,
      hpMul: 1,
      damageMul: 1,
    });
    state.group = groups.length - 1;
    buildPages();
    structural("groups.add");
    refresh();
    renderNav();
    toast("Spawn group added — pick its enemy and timing");
  }

  function duplicateGroup(index) {
    const night = D.waves[state.night];
    const group = night?.groups?.[index];
    if (!group) return;
    night.groups.splice(index + 1, 0, clone(group));
    state.group = index + 1;
    buildPages();
    structural("groups.duplicate");
    refresh();
    renderNav();
  }

  function removeGroup(index) {
    const night = D.waves[state.night];
    const group = night?.groups?.[index];
    if (!group) return;
    if (!confirm(`Remove ${group.enemyId} ×${group.count} from night ${state.night}?`)) return;
    night.groups.splice(index, 1);
    state.group = Math.max(0, Math.min(index, night.groups.length - 1));
    // An emptied list is dropped so a night the file has without groups reads like it;
    // a night the file ships with `groups: []` keeps the key it had.
    if (!night.groups.length) {
      const loadedNight = loadedDoc("waves")?.[state.night];
      if (loadedNight && Object.hasOwn(loadedNight, "groups")) night.groups = [];
      else delete night.groups;
    }
    buildPages();
    structural("groups.remove");
    refresh();
    renderNav();
  }

  /** Collections the game's items loader reads; a file missing one is not items. */
  const ITEMS_FILE_KEYS = ["rarities", "bases", "affixes", "uniques"];

  /** Open the file picker behind the Items header's Import JSON button. */
  function importItems() {
    $("#itemsImport")?.click();
  }

  /** Load a whole `items.json` over the open one; Save still validates it. */
  async function loadItemsFile(file) {
    if (!file) return;
    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch (error) {
      return toast(`${file.name} is not JSON: ${error.message}`);
    }
    const missing = ITEMS_FILE_KEYS.filter((k) => !isPlainObject(parsed?.[k]));
    if (missing.length) {
      return toast(`${file.name} is not an items file — no ${missing.join(", ")}`);
    }
    // Replace in place: every page and the save diff read this same doc object.
    for (const key of Object.keys(D.items)) delete D.items[key];
    Object.assign(D.items, parsed);
    RARITY_ORDER = Object.keys(D.items.rarities);
    state.itemTab = "bases";
    state.itemType = "all";
    state.item = Object.keys(D.items.bases)[0] ?? null;
    buildPages();
    buildVocab();
    structural("items.import");
    refresh();
    renderNav();
    updateCrumb(pageOf(state.page));
    toast(`Loaded ${file.name} — ${Object.keys(D.items.bases).length} bases; Save to commit`);
  }

  function addNight() {
    const last = Math.max(
      0,
      ...Object.keys(D.waves).map(Number).filter(Number.isFinite),
    );
    const id = String(last + 1);
    D.waves[id] = { rewardGold: 0, groups: [] };
    state.night = id;
    state.group = 0;
    buildPages();
    structural(`night.add.${id}`);
    refresh();
    // The list keeps its offset now, so bring the row just added into view.
    $(".night-row.on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
    renderNav();
    updateCrumb(pageOf(state.page));
    toast(`Night ${id} added — set its reward and spawn groups`);
  }

  function addSlot() {
    const t = D.town_layout;
    const used = new Set(t.slots.map((s) => s.buildingId));
    const free = Object.keys(D.town_buildings).find((id) => !used.has(id));
    const buildingId = free || Object.keys(D.town_buildings)[0];
    if (!buildingId) return toast("No town building to place");
    // The map is the design's own space (540 × 1000), so a new slot lands centred.
    t.slots.push({ buildingId, x: 270, y: 500 });
    state.slot = t.slots.length - 1;
    buildPages();
    structural(`slots.add.${state.slot}`);
    refresh();
    renderNav();
    updateCrumb(pageOf(state.page));
    toast(`Placed ${buildingId}${free ? "" : " again"} — type its x and y, then Save`);
  }

  function removeSlot(index) {
    const t = D.town_layout;
    const slot = t.slots[index];
    if (!slot) return;
    const label = D.town_buildings[slot.buildingId]?.label || slot.buildingId;
    if (!confirm(`Remove ${label} from the town map?`)) return;
    t.slots.splice(index, 1);
    state.slot = t.slots.length
      ? Math.max(0, Math.min(index, t.slots.length - 1))
      : null;
    buildPages();
    structural("slots.remove");
    refresh();
    renderNav();
    updateCrumb(pageOf(state.page));
    toast(`Removed ${label}`);
  }

  function deleteNode(id) {
    const tree = D.talents.trees.find((t) =>
      (t.nodes || []).some((n) => n.id === id),
    );
    const node = tree?.nodes?.find((n) => n.id === id);
    if (!tree || !node) return;
    if (tree.nodes.length <= 1) {
      return toast(`Keep at least one node in ${tree.name}`);
    }
    // Dependents may sit in any tree: a link to a deleted node is dangling either way.
    const dependents = D.talents.trees.flatMap((t) =>
      (t.nodes || []).filter((n) => (n.requires || []).some((r) => r.node === id)),
    );
    const warning = dependents.length
      ? ` — ${dependents.map((n) => n.name).join(", ")} need it, their links are removed`
      : "";
    if (!confirm(`Delete ${node.name} from ${tree.name}${warning}?`)) return;
    tree.nodes = tree.nodes.filter((n) => n.id !== id);
    for (const t of D.talents.trees) {
      for (const n of t.nodes || []) {
        if (Array.isArray(n.requires)) {
          n.requires = n.requires.filter((r) => r.node !== id);
        }
      }
    }
    if (state.node === id) state.node = tree.nodes[0]?.id ?? null;
    buildPages();
    structural(`nodes.delete.${id}`);
    refresh();
    renderNav();
    updateCrumb(pageOf(state.page));
    toast(`Deleted ${node.name} from ${tree.name}`);
  }

  /** Add a prerequisite link; the nearest earlier station is the usual parent. */
  function addRequirement() {
    const { tree, node, treeIndex, nodeIndex } = selectedNode();
    if (!tree || !node) return toast("Pick a node first");
    const taken = new Set((node.requires || []).map((r) => r.node));
    const others = tree.nodes.filter((n) => n.id !== node.id && !taken.has(n.id));
    if (!others.length) return toast(`Every other node in ${tree.name} is already a prerequisite`);
    const station = node.station || 1;
    // Boot allows a parent on the child's station or an earlier one, never a later
    // one, so prefer the nearest earlier station and only then the same row.
    const earlier = others
      .filter((n) => (n.station || 1) < station)
      .sort((a, b) => (b.station || 1) - (a.station || 1))[0];
    const sameStation = others.find((n) => (n.station || 1) === station);
    const parent = earlier || sameStation || others[0];
    if (!Array.isArray(node.requires)) node.requires = [];
    node.requires.push({ node: parent.id, minRank: 1 });
    structural(`trees.${treeIndex}.nodes.${nodeIndex}.requires`);
    refresh();
    toast(`Prerequisite added to ${node.name} — pick its parent`);
  }

  /** Drop one link; an emptied list is removed so the node reads like the file again. */
  function removeRequirement(index) {
    const { node, treeIndex, nodeIndex } = selectedNode();
    const link = node?.requires?.[index];
    if (!node || !link) return;
    node.requires.splice(index, 1);
    if (!node.requires.length) delete node.requires;
    const path = `trees.${treeIndex}.nodes.${nodeIndex}.requires`;
    structural(path);
    // A link added and then removed puts the node back where the file started.
    forgetAbsentRow(state.page, path);
    refresh();
    toast(`Removed the ${link.node} prerequisite from ${node.name}`);
  }

  /** Clone the first row of a kind the document already carries, so a new row starts valid. */
  function effectRowTemplate(kind) {
    const seen = [];
    const collect = (effects) => {
      const rows = effects?.[kind];
      if (Array.isArray(rows) && rows.length) seen.push(rows[0]);
    };
    for (const tree of D.talents.trees) {
      for (const node of tree.nodes || []) collect(node.perRank);
      for (const tier of tree.attunement || []) collect(tier);
    }
    for (const pact of D.talents.pacts || []) {
      for (const rank of pact.ranks || []) collect(rank);
    }
    if (seen.length) return clone(seen[0]);
    return kind === "modifiers" ? { stat: "", value: 1 } : { kind: "" };
  }

  function addNodeEffect(kind) {
    const { node, treeIndex, nodeIndex } = selectedNode();
    if (!node) return toast("Pick a node first");
    if (!node.perRank) node.perRank = {};
    if (!Array.isArray(node.perRank[kind])) node.perRank[kind] = [];
    node.perRank[kind].push(effectRowTemplate(kind));
    const path = `trees.${treeIndex}.nodes.${nodeIndex}.perRank.${kind}`;
    structural(path);
    refresh();
    focusFirstUnder(`${path}.${node.perRank[kind].length - 1}`);
    toast(`Added a row to ${node.name} — set its fields`);
  }

  function removeNodeEffect(kind, index) {
    const { node, treeIndex, nodeIndex } = selectedNode();
    const rows = node?.perRank?.[kind];
    if (!Array.isArray(rows) || !rows[index]) return;
    rows.splice(index, 1);
    if (!rows.length) delete node.perRank[kind];
    if (node.perRank && !Object.keys(node.perRank).length) delete node.perRank;
    const path = `trees.${treeIndex}.nodes.${nodeIndex}.perRank.${kind}`;
    structural(path);
    forgetAbsentRow(state.page, path);
    refresh();
  }

  /**
   * Reshape an ability row for a newly picked kind, keeping any value the new
   * kind also reads. Boot switches on `kind` and reads a fixed key set, so the
   * old kind's keys would be dead weight and the new ones would be missing.
   */
  function setAbilityKind(index, kind) {
    const { node, treeIndex, nodeIndex } = selectedNode();
    const rows = node?.perRank?.abilities;
    const row = rows?.[index];
    if (!row) return;
    const next = abilityTemplate(kind, node.maxRank);
    for (const key of Object.keys(next)) {
      if (key !== "kind" && row[key] !== undefined) next[key] = clone(row[key]);
    }
    if (JSON.stringify(next) === JSON.stringify(row)) return;
    rows[index] = next;
    const path = `trees.${treeIndex}.nodes.${nodeIndex}.perRank.abilities.${index}`;
    structural(path);
    refresh();
    focusFirstUnder(path);
    toast(`${kind} reads ${Math.max(0, Object.keys(next).length - 1)} field(s)`);
  }

  /** Toggle a boolean flag on an ability row, dropping the key when it is off. */
  function toggleAbilityFlag(index, key) {
    const { node, treeIndex, nodeIndex } = selectedNode();
    const row = node?.perRank?.abilities?.[index];
    if (!row) return;
    if (row[key]) delete row[key];
    else row[key] = true;
    const path = `trees.${treeIndex}.nodes.${nodeIndex}.perRank.abilities.${index}`;
    structural(path);
    forgetAbsentRow(state.page, `${path}.${key}`);
    refresh();
  }

  /** One more value at the end of an ability's per-rank list (copying the last). */
  function addAbilityValue(index, key) {
    const { node, treeIndex, nodeIndex } = selectedNode();
    const row = node?.perRank?.abilities?.[index];
    if (!row) return;
    const values = Array.isArray(row[key]) ? row[key] : [];
    row[key] = [...values, values.length ? values[values.length - 1] : 0];
    const path = `trees.${treeIndex}.nodes.${nodeIndex}.perRank.abilities.${index}.${key}`;
    structural(path);
    refresh();
    focusPath(`${path}.${row[key].length - 1}`);
  }

  function dropAbilityValue(index, key) {
    const { node, treeIndex, nodeIndex } = selectedNode();
    const row = node?.perRank?.abilities?.[index];
    const values = row?.[key];
    if (!Array.isArray(values) || !values.length) return;
    values.pop();
    const path = `trees.${treeIndex}.nodes.${nodeIndex}.perRank.abilities.${index}.${key}`;
    structural(path);
    forgetAbsentRow(state.page, path);
    refresh();
  }

  function addTierEffect(tierIndex, kind) {
    const { tree, treeIndex } = selectedTree();
    const tier = tree?.attunement?.[tierIndex];
    if (!tier) return;
    if (!Array.isArray(tier[kind])) tier[kind] = [];
    tier[kind].push(effectRowTemplate(kind));
    const path = `trees.${treeIndex}.attunement.${tierIndex}.${kind}`;
    structural(path);
    refresh();
    focusFirstUnder(`${path}.${tier[kind].length - 1}`);
  }

  function removeTierEffect(tierIndex, kind, index) {
    const { tree, treeIndex } = selectedTree();
    const tier = tree?.attunement?.[tierIndex];
    const rows = tier?.[kind];
    if (!Array.isArray(rows) || !rows[index]) return;
    rows.splice(index, 1);
    if (!rows.length) delete tier[kind];
    const path = `trees.${treeIndex}.attunement.${tierIndex}.${kind}`;
    structural(path);
    forgetAbsentRow(state.page, path);
    refresh();
  }

  /** Optional node keys: `group` and `attunement` can go back to absent. */
  function addNodeKey(key) {
    const { tree, node, treeIndex, nodeIndex } = selectedNode();
    if (!node) return toast("Pick a node first");
    if (key in node) return;
    if (key === "group") {
      const station = node.station || 1;
      const sibling = (tree.nodes || []).find((n) => n !== node && n.group && (n.station || 1) === station);
      node.group = sibling?.group || `${tree.id}_${station}`;
    } else if (key === "attunement") {
      node.attunement = 1;
    } else if (key === "description") {
      node.description = "";
    } else {
      return;
    }
    const path = `trees.${treeIndex}.nodes.${nodeIndex}.${key}`;
    structural(path);
    refresh();
    focusPath(path);
    toast(key === "description" ? `Type ${node.name}'s description` : `Added ${key} to ${node.name}`);
  }

  function removeNodeKey(key) {
    const { node, treeIndex, nodeIndex } = selectedNode();
    if (!node || !(key in node)) return;
    delete node[key];
    const path = `trees.${treeIndex}.nodes.${nodeIndex}.${key}`;
    structural(path);
    forgetAbsentRow(state.page, path);
    refresh();
    toast(`Removed ${key} from ${node.name}`);
  }

  function addBuilding() {
    const template = Object.values(D.buildings)[0];
    if (!template) return toast("No building to model the new one on");
    const id = uniqueId(D.buildings, "new_building");
    D.buildings[id] = {
      ...clone(template),
      costByLevel: [Math.max(1, template.costByLevel?.[0] ?? 100)],
      maxLevel: 1,
    };
    buildPages();
    structural(`buildings.add.${id}`);
    refresh();
    renderNav();
    updateCrumb(pageOf(state.page));
    toast(`Added ${id} — set its max level and cost rungs`);
  }

  function addSpell() {
    const list = D.spells.spells;
    const template = list?.[0];
    if (!template) return toast("No spell to model the new one on");
    const map = Object.fromEntries(list.map((sp) => [sp.id, sp]));
    const id = uniqueId(map, "spell");
    list.push({ ...clone(template), id, name: "New spell" });
    state.spell = id;
    buildPages();
    structural("spells.add");
    refresh();
    renderNav();
    toast("Spell added — edit its damage, cast and cooldown below");
  }

  function addConsumable() {
    const items = D.consumables.items;
    const template = Object.values(items)[0];
    if (!template) return toast("No consumable to model the new one on");
    const id = uniqueId(items, "new_consumable");
    // Clone a real row: kind decides which payload the game reads, so a blank
    // item would load with neither heal nor bomb and fail the schema check.
    items[id] = { ...clone(template), name: "New consumable" };
    buildPages();
    structural(`consumables.add.${id}`);
    refresh();
    renderNav();
    updateCrumb(pageOf(state.page));
    toast(`Added ${id} — edit its price, stack and payload, then Save`);
  }

  function addBase() {
    const bases = D.items.bases;
    const template = Object.values(bases)[0];
    if (!template) return toast("No item base to model the new one on");
    const id = uniqueId(bases, "new_base");
    bases[id] = { ...clone(template), name: "New base" };
    // The new row must be visible even if the table was filtered to another slot.
    state.itemTab = "bases";
    state.itemType = "all";
    state.item = id;
    buildPages();
    structural(`bases.add`);
    refresh();
    renderNav();
    updateCrumb(pageOf(state.page));
    toast("New base added — edit its slot, price and stats");
  }

  function addMap() {
    const maps = D["defense-maps"].maps;
    const template = maps?.[0];
    if (!template) return toast("No map to model the new one on");
    const id = uniqueId(Object.fromEntries(maps.map((m) => [m.id, m])), "map");
    maps.push({ id, field: clone(template.field), obstacles: [] });
    state.map = id;
    buildPages();
    structural("maps.add");
    refresh();
    renderNav();
    updateCrumb(pageOf(state.page));
    toast("Map added — its field is empty; set the tile grid and obstacles");
  }

  /** Node ids are read across the whole catalog, not just one tree. */
  function uniqueNodeId(base) {
    const taken = new Set(D.talents.trees.flatMap((t) => (t.nodes || []).map((n) => n.id)));
    if (!taken.has(base)) return base;
    let n = 2;
    while (taken.has(`${base}_${n}`)) n += 1;
    return `${base}_${n}`;
  }

  function addNode() {
    const tree = D.talents.trees.find((t) => t.id === state.tree) || D.talents.trees[0];
    const template = tree?.nodes?.[0];
    if (!template) return toast("No talent node to model the new one on");
    const id = uniqueNodeId("new_node");
    // Drop the chain and pick-one links: a clone should stand on its own.
    const node = { ...clone(template), id, name: "New node", description: "New talent node.", requires: [] };
    delete node.group;
    tree.nodes.push(node);
    state.node = id;
    buildPages();
    structural("nodes.add");
    refresh();
    renderNav();
    updateCrumb(pageOf(state.page));
    toast(`Node added to ${tree.name} — tune its station, rank and per-rank effect`);
  }

  function removeObstacle(index) {
    const maps = D["defense-maps"].maps || [];
    const map = maps.find((m) => m.id === state.map) || maps[0];
    if (!map?.obstacles?.[index]) return;
    map.obstacles.splice(index, 1);
    buildPages();
    structural("obstacles.remove");
    refresh();
    renderNav();
  }

  function addKey(target) {
    const container = target ? dataRoot()?.[target] : dataRoot();
    if (!container || typeof container !== "object") return toast("That card cannot take a new key");
    const name = $("#newKeyName")?.value.trim() || "";
    const type = $("#newKeyType")?.value || "number";
    const raw = $("#newKeyValue")?.value ?? "";
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) {
      return toast("Key names start with a letter and use letters, digits or _");
    }
    if (name in container) return toast(`${name} already exists here`);
    let value;
    if (type === "bool") value = /^true$/i.test(raw.trim());
    else if (type === "number") {
      value = Number(raw);
      if (raw.trim() === "" || !Number.isFinite(value)) return toast("Enter a number for the new key");
    } else value = raw;
    container[name] = value;
    state.keyTarget = null;
    buildPages();
    structural(`key.${target ? `${target}.` : ""}${name}`);
    refresh();
    renderNav();
    toast(`Added ${target ? `${target}.` : ""}${name}`);
  }

  /* ------------------------------------------------------------------ drafts */
  const DRAFT_KEY = "config-studio.draft";
  let draftTimer = 0;

  /** What a discarded tab would need to put its edits back. */
  function draftPayload() {
    if (!state.dirty) return null;
    const conn = GH.current();
    const docs = {};
    for (const pageId of state.dirtyPages) docs[pageId] = pageRoot(pageId);
    return {
      savedAt: Date.now(),
      mode,
      repo: conn ? `${conn.owner}/${conn.repo}` : null,
      base: conn?.base || null,
      docs,
      changedPaths: [...changedPaths],
      dirtyPages: [...state.dirtyPages],
    };
  }

  function writeDraft() {
    try {
      const payload = draftPayload();
      if (payload) localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
      else localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* storage full or private mode: the edits still live in this tab */
    }
  }

  function scheduleDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(writeDraft, 400);
  }

  function readDraft() {
    try {
      return JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
    } catch {
      return null;
    }
  }

  function clearDraft() {
    clearTimeout(draftTimer);
    draftTimer = 0;
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* nothing stored */
    }
    const bar = $("#draftBar");
    if (bar) bar.hidden = true;
  }

  /** Offer the stored draft only when it came from the same place these docs did. */
  function paintDraft() {
    const bar = $("#draftBar");
    if (!bar) return;
    const draft = readDraft();
    if (!draft?.changedPaths?.length) {
      bar.hidden = true;
      return;
    }
    const conn = GH.current();
    const repo = conn ? `${conn.owner}/${conn.repo}` : null;
    if (draft.mode !== mode || (mode === "github" && draft.repo !== repo)) {
      bar.hidden = true;
      return;
    }
    const when = new Date(draft.savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const n = draft.changedPaths.length;
    bar.hidden = false;
    bar.innerHTML = `<span class="pr-resume-label">Unsaved edits</span>
      <span class="draft-copy">${n} change${n === 1 ? "" : "s"} from ${esc(when)}${mode === "snapshot" ? " (snapshot)" : ""}</span>
      <button class="btn subtle small" data-act="draft-restore">Restore</button>
      <button class="btn subtle small" data-act="draft-discard">Discard</button>`;
  }

  function restoreDraft() {
    const draft = readDraft();
    if (!draft) return;
    for (const pageId of draft.dirtyPages || []) {
      const key = DATA_KEYS[pageId] || pageId;
      if (draft.docs?.[pageId] !== undefined) D[key] = draft.docs[pageId];
    }
    changedPaths.clear();
    for (const entry of draft.changedPaths || []) changedPaths.add(entry);
    reconcileEdits();
    buildPages();
    buildVocab();
    validateDocs();
    paintSave();
    renderNav();
    rerender();
    $("#draftBar").hidden = true;
    toast(`Restored ${state.dirty} unsaved change${state.dirty === 1 ? "" : "s"}`);
  }

  function clearDirty() {
    changedPaths.clear();
    state.dirty = 0;
    state.dirtyPages.clear();
    state.issues = [];
    paintSave();
    paintSchema();
    renderNav();
  }

  /** Put the caret in a box a button just created, so a new rung is edited at once. */
  function focusPath(path) {
    const el = [...document.querySelectorAll("#page [data-path]")].find((node) => node.dataset.path === path);
    if (!el) return;
    el.scrollIntoView({ block: "nearest", inline: "center" });
    el.focus({ preventScroll: true });
    if (typeof el.select === "function") el.select();
  }

  /** Focus the first input of a newly created row (a shop level has many fields). */
  function focusFirstUnder(prefix) {
    const el = [...document.querySelectorAll("#page [data-path]")].find((node) => node.dataset.path.startsWith(`${prefix}.`));
    if (!el) return;
    el.scrollIntoView({ block: "nearest" });
    el.focus({ preventScroll: true });
    if (typeof el.select === "function") el.select();
  }

  function refresh() {
    const y = $("#page").scrollTop;
    rerender();
    $("#page").scrollTop = y;
  }

  /* ---------------------------------------------------------------- saving */
  /** The documents a save would commit, keyed by file name. */
  function dirtyDocs() {
    const docs = {};
    for (const pageId of state.dirtyPages) docs[pageOf(pageId).file] = pageRoot(pageId);
    return docs;
  }

  /**
   * Save now does three things before it commits: validate, make sure nobody
   * else changed these files on the base branch, and show the values that are
   * about to land. The commit itself is `commitDocs`.
   */
  async function saveAll() {
    if (!state.dirty) return;
    // Never commit a value the game's loader would reject.
    const issues = validateDocs();
    if (issues.length) return showIssues(issues);
    if (mode !== "github" || !GH.isConnected()) {
      toast("Offline snapshot — connect GitHub to save this edit");
      openConnect();
      if (state.authError) showConnectError(state.authError);
      return;
    }
    const docs = dirtyDocs();
    const btn = $("#saveBtn");
    btn.disabled = true;
    btn.textContent = "Checking…";
    try {
      const live = await GH.dataShas();
      const stale = Object.keys(docs).filter((file) => {
        const key = keyOfFile(file);
        const known = key ? fileShas[key] : null;
        // Missing on main counts: somebody moved or deleted the file.
        return Boolean(known) && live[file] !== known;
      });
      if (stale.length) return showStale(stale);
      showDiff(docs);
    } catch (error) {
      if (!noteAuthFailure(error) && !noteLoadFailure(error)) {
        toast(`Could not check ${GH.current()?.base || "main"}: ${error.message}`);
      }
    } finally {
      paintSave();
    }
  }

  const isPlainObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);

  /**
   * Leaves of a value that exists only on one side. A new shop level is a whole
   * object, so reviewing it as `{…}` would hide the values being committed.
   */
  function addedLeaves(value, path, file, out) {
    if (Array.isArray(value) && value.length) {
      value.forEach((item, i) => addedLeaves(item, `${path}.${i}`, file, out));
      return;
    }
    if (isPlainObject(value) && Object.keys(value).length) {
      for (const [key, item] of Object.entries(value)) addedLeaves(item, `${path}.${key}`, file, out);
      return;
    }
    out.push({ file, path, before: undefined, after: value, kind: "added" });
  }

  /** Every leaf that differs between the loaded document and the live one. */
  function diffDocs(before, after, path, file, out) {
    if (isPlainObject(before) && isPlainObject(after)) {
      const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
      for (const key of keys) {
        const at = path ? `${path}.${key}` : key;
        if (!(key in after)) out.push({ file, path: at, before: before[key], after: undefined, kind: "removed" });
        else if (!(key in before)) addedLeaves(after[key], at, file, out);
        else diffDocs(before[key], after[key], at, file, out);
      }
      return;
    }
    if (Array.isArray(before) && Array.isArray(after)) {
      const length = Math.max(before.length, after.length);
      for (let i = 0; i < length; i += 1) {
        const at = `${path}.${i}`;
        if (i >= after.length) out.push({ file, path: at, before: before[i], after: undefined, kind: "removed" });
        else if (i >= before.length) addedLeaves(after[i], at, file, out);
        else diffDocs(before[i], after[i], at, file, out);
      }
      return;
    }
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      out.push({ file, path: path || "(root)", before, after, kind: "changed" });
    }
  }

  function showDiff(docs) {
    const entries = [];
    for (const [file, doc] of Object.entries(docs)) {
      let before = null;
      try {
        before = JSON.parse(canonical[keyOfFile(file)] || "null");
      } catch {
        before = null;
      }
      diffDocs(before, doc, "", file, entries);
    }
    state.diff = { docs, entries };
    const rows = [];
    let lastFile = "";
    for (const entry of entries.slice(0, 150)) {
      if (entry.file !== lastFile) {
        rows.push(`<div class="diff-file">${esc(entry.file)}</div>`);
        lastFile = entry.file;
      }
      rows.push(`<div class="diff-row ${entry.kind}">
        <span class="diff-path" title="${esc(entry.path)}">${esc(entry.path)}</span>
        <span class="diff-before">${esc(fmtChange(entry.before))}</span>
        <span class="diff-arrow">→</span>
        <span class="diff-after">${esc(fmtChange(entry.after))}</span>
      </div>`);
    }
    const more = entries.length > 150 ? `<p class="k">…and ${entries.length - 150} more</p>` : "";
    $("#diffTitle").textContent = `${entries.length} change${entries.length === 1 ? "" : "s"}`;
    $("#diffCopy").textContent = `Committing to a branch on ${GH.current()?.owner}/${GH.current()?.repo} — the pull request's checks still gate the merge.`;
    $("#diffBody").innerHTML = rows.join("") + more || `<p class="k">No value differs from the loaded files.</p>`;
    $("#diffCommit").textContent = `Commit ${entries.length} change${entries.length === 1 ? "" : "s"}`;
    $("#diffSheet").hidden = false;
  }

  function showStale(files) {
    state.staleFiles = files;
    const base = GH.current()?.base || "main";
    $("#staleCopy").textContent =
      `${files.join(", ")} changed on ${base} since this tab loaded it. Reloading re-applies the values you typed; rows you added or removed cannot be carried over.`;
    $("#staleSheet").hidden = false;
  }

  /** Reload the base branch, then replay the scalar edits this tab still holds. */
  async function reloadKeepingEdits() {
    const kept = [];
    for (const entry of changedPaths) {
      const cut = entry.indexOf(":");
      const pageId = entry.slice(0, cut);
      const path = entry.slice(cut + 1);
      const value = valueAt(pageRoot(pageId), path);
      if (value !== undefined) kept.push({ pageId, path, value });
    }
    const before = kept.length;
    $("#staleSheet").hidden = true;
    try {
      await loadFromGitHub(GH.current());
    } catch (error) {
      if (!noteAuthFailure(error)) noteLoadFailure(error);
      return;
    }
    let applied = 0;
    for (const { pageId, path, value } of kept) {
      const root = pageRoot(pageId);
      if (!root || valueAt(root, path) === undefined) continue;
      if (putPath(root, path, value)) {
        changedPaths.add(`${pageId}:${path}`);
        state.dirtyPages.add(pageId);
        applied += 1;
      }
    }
    reconcileEdits();
    validateDocs();
    paintSave();
    renderNav();
    rerender();
    const skipped = before - applied;
    toast(`Reloaded ${applied} edit${applied === 1 ? "" : "s"}${skipped ? `, skipped ${skipped}` : ""}`);
  }

  /** The commit itself, after validation, the stale check and the review sheet. */
  async function commitDocs() {
    const docs = state.diff?.docs || dirtyDocs();
    const count = Object.keys(docs).length;
    const entries = state.diff?.entries || [];
    const note = entries
      .slice(0, 12)
      .map((e) => `- \`${e.path}\` ${fmtChange(e.before)} → ${fmtChange(e.after)}`)
      .join("\n");
    const message = `Update ${count === 1 ? Object.keys(docs)[0] : `${count} configs`} from Config Studio`;
    const btn = $("#saveBtn");
    btn.disabled = true;
    btn.textContent = "Committing…";
    try {
      // One PR per session: a second save appends to the branch this browser
      // already opened instead of spending another full CI run.
      const session = state.sessionBranch || GH.savedPull()?.branch;
      let result;
      if (session) {
        try {
          result = await GH.commitToBranch(session, docs, message, note);
        } catch (error) {
          if (![404, 409, 422].includes(error.status)) throw error;
          result = await GH.commitFiles(docs, message, note);
        }
      } else {
        result = await GH.commitFiles(docs, message, note);
      }
      state.sessionBranch = result.branch;
      state.loadError = null;
      paintAuth();
      await snapshotDocuments();
      clearDirty();
      clearDraft();
      state.diff = null;
      state.pull = result.pull;
      recordPull(result.pull, result.branch);
      state.pullBranch = result.branch;
      showPull(result.pull, result.branch);
      toast(`Committed to ${result.branch} — PR #${result.pull.number} ${result.reused ? "updated" : "opened"}`);
    } catch (error) {
      paintSave();
      // A refused token is why the save failed: say so and offer a new one.
      if (noteAuthFailure(error)) {
        openConnect(false);
        showConnectError(state.authError);
        return;
      }
      if (!noteLoadFailure(error)) toast(`Save failed: ${error.message}`);
    } finally {
      paintSave();
    }
  }

  function showIssues(issues) {
    const first = issues[0];
    if (first.page !== state.page) setPage(first.page);
    paintIssues();
    const el = [...document.querySelectorAll("#page [data-path]")].find((node) => node.dataset.path === first.path);
    el?.scrollIntoView({ block: "center" });
    el?.focus();
    const more = issues.length > 1 ? ` (+${issues.length - 1} more)` : "";
    toast(`${pageOf(first.page).file} · ${first.path} ${first.message}${more}`);
  }

  function revertAll() {
    for (const pageId of state.dirtyPages) {
      const key = DATA_KEYS[pageId] || pageId;
      if (canonical[key]) D[key] = JSON.parse(canonical[key]);
    }
    clearDirty();
    clearDraft();
    rerender();
    toast(mode === "github" ? "Reverted to the files loaded from GitHub" : "Reverted to the offline snapshot");
  }

  let pollTimer = 0;
  let resumeTimer = 0;
  function stopPolling() {
    clearTimeout(pollTimer);
    pollTimer = 0;
  }

  /** Keep the branch, number and last check state for the PR this browser opened. */
  function recordPull(pull, branch, status) {
    const conn = GH.current();
    if (!conn || !pull?.number || !branch) return;
    const previous = GH.savedPull();
    const checks = status?.checks || [];
    GH.rememberPull({
      owner: conn.owner,
      repo: conn.repo,
      base: conn.base,
      number: pull.number,
      branch,
      url: pull.html_url || previous?.url || "",
      title: pull.title || previous?.title || "",
      openedAt: previous?.number === pull.number ? previous.openedAt : Date.now(),
      checkState: status?.state || "none",
      passed: checks.filter((c) => c.conclusion === "success").length,
      total: checks.length,
    });
  }

  /** Show a bar for the remembered PR when it belongs to the connected repository. */
  function paintResume() {
    const saved = GH.savedPull();
    const conn = GH.current();
    const bar = $("#prResume");
    state.savedPull = saved && conn && saved.owner === conn.owner && saved.repo === conn.repo ? saved : null;
    if (!state.savedPull) {
      bar.hidden = true;
      return;
    }
    const pull = state.savedPull;
    const copy =
      pull.checkState === "success"
        ? "checks passed — ready to merge"
        : pull.checkState === "failure"
          ? "a check failed"
          : pull.total
            ? `${pull.passed}/${pull.total} checks passed`
            : "checks starting";
    bar.hidden = false;
    bar.className = `pr-resume${pull.checkState === "success" ? " ok" : pull.checkState === "failure" ? " bad" : ""}`;
    bar.innerHTML = `<span class="pr-resume-label">PR #${pull.number}</span>
      <span class="pr-resume-branch">${esc(pull.branch)}</span>
      <span class="pr-resume-state">${esc(copy)}</span>
      <span class="pr-resume-open">Reopen</span>`;
    bar.title = `${pull.branch} → ${pull.base} · tap to reopen PR #${pull.number}`;
    scheduleResume();
  }

  /** Keep the remembered status honest while a PR is still running checks. */
  function scheduleResume() {
    clearTimeout(resumeTimer);
    resumeTimer = 0;
    const saved = state.savedPull;
    const settled = !saved || saved.checkState === "success" || saved.checkState === "failure";
    if (settled || !$("#prSheet").hidden) return;
    resumeTimer = setTimeout(async () => {
      if ($("#prSheet").hidden) await refreshResume(true);
      scheduleResume();
    }, 10000);
  }

  /** Paint the remembered PR, and optionally confirm it is still open on GitHub. */
  async function refreshResume(verify) {
    paintResume();
    const saved = state.savedPull;
    if (!verify || !saved) return;
    let status;
    try {
      status = await GH.pullStatus(saved.number);
    } catch (error) {
      if (noteAuthFailure(error)) return;
      // A remembered PR that no longer exists is not a failure to read the configs.
      if (error.status === 404) {
        GH.forgetPull();
        state.savedPull = null;
        paintResume();
        return;
      }
      noteLoadFailure(error);
      return; // keep the remembered state; the sheet shows the real error
    }
    if (status.merged || status.open === false) {
      GH.forgetPull();
      state.savedPull = null;
      paintResume();
      if (!status.merged) toast(`PR #${saved.number} was closed — nothing to merge`);
      return;
    }
    recordPull({ number: saved.number, html_url: saved.url, title: saved.title }, saved.branch, status);
    paintResume();
  }

  async function resumePull() {
    const saved = state.savedPull || GH.savedPull();
    if (!saved) return toast("No remembered pull request");
    return showPull({ number: saved.number, html_url: saved.url, merged: false }, saved.branch);
  }

  async function openPullStatus(pull, branch) {
    state.pull = pull;
    state.pullBranch = branch;
    stopPolling();
    $("#prTitle").textContent = `PR #${pull.number}`;
    $("#prLink").href = pull.html_url;
    $("#prBody").innerHTML = `<div class="pr-branch">${esc(branch)} → ${esc(GH.current()?.base || "main")}</div><p class="k">Loading checks…</p>`;
    $("#prError").hidden = true;
    $("#prSync").hidden = true;
    $("#prMerge").disabled = true;
    $("#prCheck").disabled = true;
    $("#prSheet").hidden = false;
  }

  async function showPull(pull, branch, silent) {
    if (!pull) return;
    if (!silent) openPullStatus(pull, branch);
    let status;
    try {
      status = await GH.pullStatus(pull.number);
    } catch (error) {
      stopPolling();
      $("#prCheck").disabled = false;
      noteAuthFailure(error);
      $("#prBody").innerHTML = `<div class="pr-branch">${esc(branch)}</div><p class="sheet-error">${esc(error.message)}</p>`;
      return;
    }
    state.pullStatus = status;
    // The tab can die before the checks finish, so every look updates the
    // remembered PR (or drops it once it is merged or closed).
    if (status.merged || status.open === false) {
      GH.forgetPull();
      paintResume();
    } else {
      recordPull(pull, branch, status);
      paintResume();
    }
    const rows = status.checks.length
      ? status.checks
          .map((c) => {
            const label = c.status !== "completed" ? "running" : c.conclusion === "success" ? "passed" : c.conclusion;
            const cls = c.status !== "completed" ? "wait" : c.conclusion === "success" ? "ok" : "bad";
            return `<div class="pr-check"><span>${esc(c.name)}</span><span class="${cls}">${esc(label)}</span></div>`;
          })
          .join("")
      : `<div class="pr-check"><span>no checks yet</span><span class="wait">waiting</span></div>`;
    const base = GH.current()?.base || "main";
    const behind = !status.merged && status.mergeableState === "behind";
    const line = status.merged
      ? "Merged"
      : behind
        ? "Checks passed on an older commit"
        : status.state === "success"
          ? "All checks passed — ready to merge"
          : status.state === "failure"
            ? "A check failed"
            : status.checks.length
              ? "Checks running…"
              : "Waiting for checks to start…";
    const ruled = status.mergeableState === "dirty"
      ? "This branch has conflicts — resolve them on GitHub, then re-check."
      : status.mergeableState === "blocked"
        ? "A branch rule holds the merge until the checks pass."
        : "";
    $("#prBody").innerHTML = `
      <div class="pr-branch">${esc(branch)} → ${esc(base)}</div>
      <div class="k">${line}</div>
      ${behind ? `<p class="pr-note">${esc(base)} moved on — this branch is behind. Update it to rerun the checks, then merge.</p>` : ""}
      ${ruled ? `<p class="pr-note">${esc(ruled)}</p>` : ""}
      <div class="pr-checks">${rows}</div>`;
    $("#prSync").hidden = status.merged || !behind;
    $("#prSync").disabled = false;
    $("#prMerge").disabled = status.merged || behind || !(status.state === "success" && status.mergeable !== false);
    $("#prCheck").disabled = false;
    stopPolling();
    // GitHub starts the check runs after the commit lands, so the first look is almost
    // always empty or running: keep asking while the sheet is open.
    if (!status.merged && status.state !== "success" && status.state !== "failure" && !$("#prSheet").hidden) {
      pollTimer = setTimeout(() => showPull(pull, branch, true), 4000);
    }
  }

  async function mergePull() {
    const pull = state.pull;
    if (!pull) return;
    const btn = $("#prMerge");
    btn.disabled = true;
    btn.textContent = "Merging…";
    showPrError("");
    try {
      await GH.mergePull(pull.number, state.pullStatus?.sha);
      stopPolling();
      GH.forgetPull();
      state.sessionBranch = null;
      state.savedPull = null;
      paintResume();
      toast(`PR #${pull.number} merged`);
      closeSheets();
      await loadFromGitHub(GH.current());
    } catch (error) {
      // GitHub refuses the merge once the base moved on. Say so in the sheet and
      // offer the branch update that fixes it, instead of only a toast under the blur.
      const base = GH.current()?.base || "main";
      const message = movedOn(error)
        ? `${base} moved on — update the branch, then merge again`
        : `Merge failed: ${error.message}`;
      showPrError(message);
      noteAuthFailure(error);
      if (movedOn(error)) $("#prSync").hidden = false;
      else toast(message);
      btn.disabled = false;
      $("#prCheck").disabled = false;
    } finally {
      btn.textContent = "Merge";
    }
  }

  /** GitHub's "not up to date" refusal: a 409, or a 405 naming the base branch. */
  function movedOn(error) {
    const message = String(error?.message || "");
    return error?.status === 409 || /base branch was modified|not up to date|behind/i.test(message);
  }

  /** Sheet-level error line, so an open sheet's blur never hides the reason. */
  function showPrError(message) {
    const el = $("#prError");
    if (!el) return;
    el.hidden = !message;
    el.textContent = message || "";
  }

  /** Merge the base branch into the PR's head, then re-check on the new commit. */
  async function updatePullBranch() {
    const pull = state.pull;
    const btn = $("#prSync");
    if (!pull) return;
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Updating…";
    showPrError("");
    try {
      await GH.updateBranch(pull.number, state.pullStatus?.sha);
      toast(`Branch updated from ${GH.current()?.base || "main"} — checks restarting`);
      // GitHub answers 202 before the merge commit exists; give it a moment.
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await showPull(pull, state.pullBranch, true);
    } catch (error) {
      showPrError(`Update failed: ${error.message}`);
      noteAuthFailure(error);
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  function applyViewport() {
    const app = $("#app");
    const mobile = app.clientWidth < 900;
    app.classList.toggle("mobile", mobile);
    if (mobile === state.mobile) return;
    state.mobile = mobile;
    state.enemyView = "list";
    rerender();
  }

  function openJson() {
    const p = pageOf(state.page);
    $("#jsonBody").innerHTML = highlight(dataOf(p));
    $("#jsonTitle").textContent = p.file;
    $("#jsonMeta").textContent = `${p.count} entries · read-only view`;
    $("#jsonDrawer").classList.add("on");
    $("#scrim").classList.add("on");
  }

  function closeJson() {
    $("#jsonDrawer").classList.remove("on");
    if (!state.railOpen) $("#scrim").classList.remove("on");
  }

  function highlight(obj) {
    return JSON.stringify(obj, null, 2)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/("(?:\\u[\da-f]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g, (m) => {
        if (/^"/.test(m)) return /:$/.test(m) ? `<span class="j-k">${m}</span>` : `<span class="j-s">${m}</span>`;
        if (/true|false|null/.test(m)) return `<span class="j-b">${m}</span>`;
        return `<span class="j-n">${m}</span>`;
      });
  }

  document.addEventListener("click", (e) => {
    const target = e.target.closest("[data-act]");
    if (!target) return;
    const act = target.dataset.act;

    if (act === "page") return setPage(target.dataset.page);
    if (act === "step") {
      const input = target.parentElement.querySelector("input");
      const step = Number(input.step) || 1;
      const decimals = (String(step).split(".")[1] || "").length;
      input.value = String(+((Number(input.value) || 0) + Number(target.dataset.delta) * step).toFixed(Math.max(decimals, 3)));
      commitInput(input);
      return refresh();
    }
    if (act === "toggle") {
      const on = target.classList.toggle("on");
      target.setAttribute("aria-checked", String(on));
      if (setPath(target.dataset.path, on)) markDirty(target);
      return refresh();
    }
    if (act === "device") {
      state.device = target.dataset.device;
      document.body.classList.toggle("device", state.device === "mobile");
      document.querySelectorAll("[data-act='device']").forEach((b) => b.classList.toggle("on", b.dataset.device === state.device));
      return applyViewport();
    }
    if (act === "menu") {
      state.railOpen = true;
      $("#rail").classList.add("open");
      $("#scrim").classList.add("on");
      return;
    }
    if (act === "close-rail" || act === "scrim") return closeRail();
    if (act === "json") return openJson();
    if (act === "json-close") return closeJson();
    if (act === "save") return saveAll();
    if (act === "revert") return revertAll();
    if (act === "github") return openConnect();
    if (act === "connect") return runConnect();
    if (act === "demo-mode") return useSnapshot();
    if (act === "reconnect") {
      openConnect();
      if (state.authError) showConnectError(state.authError);
      return;
    }
    if (act === "retry-load") return retryLoad();
    if (act === "draft-restore") return restoreDraft();
    if (act === "draft-discard") {
      clearDraft();
      return toast("Discarded the stored draft");
    }
    if (act === "diff-cancel") {
      state.diff = null;
      $("#diffSheet").hidden = true;
      return;
    }
    if (act === "diff-commit") {
      $("#diffSheet").hidden = true;
      return commitDocs();
    }
    if (act === "stale-cancel") {
      state.staleFiles = [];
      $("#staleSheet").hidden = true;
      return;
    }
    if (act === "stale-reload") return reloadKeepingEdits();
    if (act === "sheet-close") return closeSheets();
    if (act === "pr-check") return showPull(state.pull, state.pullBranch, true);
    if (act === "pr-merge") return mergePull();
    if (act === "pr-sync") return updatePullBranch();
    if (act === "pr-resume") return resumePull();
    if (act === "level-add" || act === "level-remove") {
      const dir = act === "level-add" ? 1 : -1;
      if (target.dataset.kind === "building") {
        const change = changeBuildingLevels(target.dataset.id, dir);
        if (!change) return;
        touchPath(change.path);
        if (change.shopPath) {
          touchPathOn("shops", change.shopPath);
          paintSave();
          renderNav();
          const filled = change.padded ? ` (${change.padded} missing row${change.padded > 1 ? "s" : ""} filled in)` : "";
          toast(`Shop level ${dir > 0 ? "added" : "removed"} too — tune it on Shops${filled}`);
        }
        refresh();
        if (dir > 0) focusPath(change.path);
        return;
      }
      const path = changeTypeLevels(target.dataset.id, dir);
      if (!path) return;
      touchPath(path);
      refresh();
      if (dir > 0) focusPath(path);
      return;
    }
    if (act === "shop-level-add" || act === "shop-level-remove") {
      const dir = act === "shop-level-add" ? 1 : -1;
      const change = changeShopLevels(target.dataset.id, dir);
      if (!change) return;
      touchPath(change.path);
      if (change.buildingPath) {
        touchPathOn("buildings", change.buildingPath);
        paintSave();
        renderNav();
        if (dir > 0) toast(`Cost rung ${change.cost}g added too — tune it on Buildings`);
      }
      refresh();
      if (dir > 0) focusFirstUnder(change.path);
      return;
    }
    if (act === "level-key") {
      const path = target.dataset.path;
      const raw = target.dataset.value ?? "";
      const value = raw !== "" && Number.isFinite(Number(raw)) ? Number(raw) : raw;
      if (!putPath(dataRoot(), path, value)) return;
      touchPath(`add.${path}`);
      refresh();
      focusPath(path);
      return;
    }
    if (act === "level-weights") {
      const shop = D.shops?.[target.dataset.id];
      const level = shop?.levels?.[Number(target.dataset.idx)];
      const base = shop?.rarityWeights || shop?.stockRarityWeights;
      if (!level || !base) return;
      const key = shop.rarityWeights ? "rarityWeights" : "stockRarityWeights";
      level[key] = clone(base);
      touchPath(`${target.dataset.id}.levels.${target.dataset.idx}.${key}`);
      return refresh();
    }
    if (act === "pact-tree") {
      const pact = D.talents.pacts[Number(target.dataset.idx)];
      if (!pact || !Array.isArray(pact.trees)) return;
      const treeId = target.dataset.id;
      const found = pact.trees.indexOf(treeId);
      if (found >= 0) {
        if (pact.trees.length <= 1) return toast("A pact needs two trees");
        pact.trees.splice(found, 1);
      } else if (pact.trees.length < 2) {
        pact.trees.push(treeId);
      } else {
        const dropped = pact.trees[1];
        pact.trees[1] = treeId;
        toast(`Swapped ${dropped} for ${treeId}`);
      }
      touchPath(`pacts.${target.dataset.idx}.trees`);
      return refresh();
    }
    if (act === "yard-add" || act === "yard-remove") {
      const path = changeYardLevels(act === "yard-add" ? 1 : -1);
      if (!path) return;
      touchPath(path);
      refresh();
      if (act === "yard-add") focusPath(path);
      return;
    }
    if (act === "copy") {
      navigator.clipboard?.writeText($("#jsonBody").textContent)
        .then(() => toast("Copied JSON"), () => toast("Copy blocked by the browser"));
      return;
    }
    if (act === "add") {
      if (state.page === "enemies") return addEnemy();
      if (state.page === "waves") return addGroup();
      if (state.page === "spells") return addSpell();
      if (state.page === "items") return addBase();
      if (state.page === "consumables") return addConsumable();
      if (state.page === "defense-maps") return addMap();
      if (state.page === "talents") return addNode();
      if (state.page === "buildings") return addBuilding();
      return toast("Adding rows is not available on this page");
    }
    if (act === "import-json") return importItems();
    if (act === "night-add") return addNight();
    if (act === "slot-add") return addSlot();
    if (act === "slot-del") return removeSlot(Number(target.dataset.idx));
    if (act === "node-del") return deleteNode(target.dataset.id);
    if (act === "require-add") return addRequirement();
    if (act === "require-del") return removeRequirement(Number(target.dataset.idx));
    if (act === "node-effect-add") return addNodeEffect(target.dataset.kind);
    if (act === "node-effect-del") return removeNodeEffect(target.dataset.kind, Number(target.dataset.idx));
    if (act === "debuff-add") return addOnHitPlayerDebuff(target.dataset.debuffArrayPath);
    if (act === "debuff-del") {
      return removeOnHitPlayerDebuff(target.dataset.debuffArrayPath, Number(target.dataset.debuffIndex));
    }
    if (act === "ability-flag") return toggleAbilityFlag(Number(target.dataset.idx), target.dataset.key);
    if (act === "ability-value-add") return addAbilityValue(Number(target.dataset.idx), target.dataset.key);
    if (act === "ability-value-drop") return dropAbilityValue(Number(target.dataset.idx), target.dataset.key);
    if (act === "tier-effect-add") return addTierEffect(Number(target.dataset.tier), target.dataset.kind);
    if (act === "tier-effect-del") return removeTierEffect(Number(target.dataset.tier), target.dataset.kind, Number(target.dataset.idx));
    if (act === "node-key-add") return addNodeKey(target.dataset.key);
    if (act === "node-key-del") return removeNodeKey(target.dataset.key);
    if (act === "enemy-dup") return duplicateEnemy(target.dataset.id);
    if (act === "enemy-del") return deleteEnemy(target.dataset.id);
    if (act === "group-dup") return duplicateGroup(Number(target.dataset.idx));
    if (act === "group-del") return removeGroup(Number(target.dataset.idx));
    if (act === "obstacle-del") return removeObstacle(Number(target.dataset.idx));
    if (act === "art-create") {
      const map = D["defense-maps"].maps[Number(target.dataset.map)];
      if (!map) return;
      map.art = artDefaults(map);
      structural(`maps.${target.dataset.map}.art`);
      refresh();
      toast("Map art added — add scatter, strip and place layers");
      return;
    }
    if (act === "art-layer-add") {
      const mapIndex = Number(target.dataset.map);
      const map = D["defense-maps"].maps[mapIndex];
      if (!map?.art) return;
      map.art.layers = map.art.layers || [];
      map.art.layers.push(defaultArtLayer(target.dataset.kind, map.field));
      structural(`maps.${mapIndex}.art.layers`);
      refresh();
      return;
    }
    if (act === "art-layer-del") {
      const mapIndex = Number(target.dataset.map);
      const layerIndex = Number(target.dataset.layer);
      const layers = D["defense-maps"].maps[mapIndex]?.art?.layers;
      if (!Array.isArray(layers)) return;
      layers.splice(layerIndex, 1);
      structural(`maps.${mapIndex}.art.layers`);
      refresh();
      return;
    }
    if (act === "art-layer-move") {
      const mapIndex = Number(target.dataset.map);
      const from = Number(target.dataset.layer);
      const to = from + Number(target.dataset.dir);
      const layers = D["defense-maps"].maps[mapIndex]?.art?.layers;
      if (!Array.isArray(layers) || to < 0 || to >= layers.length) return;
      const [layer] = layers.splice(from, 1);
      layers.splice(to, 0, layer);
      structural(`maps.${mapIndex}.art.layers`);
      refresh();
      return;
    }
    if (act === "art-key-add") {
      const mapIndex = Number(target.dataset.map);
      const layerIndex = Number(target.dataset.layer);
      const list = target.dataset.list;
      const layer =
        D["defense-maps"].maps[mapIndex]?.art?.layers?.[layerIndex];
      if (!layer || !list) return;
      const values = Array.isArray(layer[list])
        ? layer[list]
        : (layer[list] = []);
      const used = new Set(values);
      const next = MAP_ART.groundTiles.find((tile) => !used.has(tile.key));
      if (!next) return toast("Every ground tile is already in this list");
      values.push(next.key);
      structural(`maps.${mapIndex}.art.layers.${layerIndex}.${list}`);
      refresh();
      return;
    }
    if (act === "art-key-del") {
      const mapIndex = Number(target.dataset.map);
      const layerIndex = Number(target.dataset.layer);
      const list = target.dataset.list;
      const layer =
        D["defense-maps"].maps[mapIndex]?.art?.layers?.[layerIndex];
      const values = layer?.[list];
      if (!Array.isArray(values)) return;
      if (list === "textureKeys" && values.length <= 1) {
        return toast("Keep at least one tile in this list");
      }
      values.splice(Number(target.dataset.idx), 1);
      if (list === "edgeTextureKeys" && values.length === 0) delete layer[list];
      structural(`maps.${mapIndex}.art.layers.${layerIndex}.${list}`);
      refresh();
      return;
    }
    if (act === "art-tile-add") {
      const mapIndex = Number(target.dataset.map);
      const layerIndex = Number(target.dataset.layer);
      const layer =
        D["defense-maps"].maps[mapIndex]?.art?.layers?.[layerIndex];
      if (!layer?.tiles) return;
      layer.tiles.push({
        x: 0,
        y: 0,
        textureKey: GROUND_KEYS[0] || "ground_0",
        angle: 0,
      });
      structural(`maps.${mapIndex}.art.layers.${layerIndex}.tiles`);
      refresh();
      return;
    }
    if (act === "art-tile-del") {
      const mapIndex = Number(target.dataset.map);
      const layerIndex = Number(target.dataset.layer);
      const tileIndex = Number(target.dataset.tile);
      const layer =
        D["defense-maps"].maps[mapIndex]?.art?.layers?.[layerIndex];
      if (!Array.isArray(layer?.tiles)) return;
      layer.tiles.splice(tileIndex, 1);
      structural(`maps.${mapIndex}.art.layers.${layerIndex}.tiles`);
      refresh();
      return;
    }
    if (act === "art-tile-flip") {
      const mapIndex = Number(target.dataset.map);
      const layerIndex = Number(target.dataset.layer);
      const tileIndex = Number(target.dataset.tile);
      const tile =
        D["defense-maps"].maps[mapIndex]?.art?.layers?.[layerIndex]?.tiles?.[
          tileIndex
        ];
      if (!tile) return;
      const key = target.dataset.axis === "x" ? "flipX" : "flipY";
      if (tile[key]) delete tile[key];
      else tile[key] = true;
      structural(
        `maps.${mapIndex}.art.layers.${layerIndex}.tiles.${tileIndex}.${key}`,
      );
      refresh();
      return;
    }
    if (act === "elite") {
      const group = D.waves[state.night]?.groups?.[Number(target.dataset.idx)];
      if (!group) return;
      group.hpMul = (group.hpMul ?? 1) >= 2 ? 1 : 2;
      touchPath(`groups.${target.dataset.idx}.hpMul`);
      return refresh();
    }
    if (act === "key-new") {
      state.keyTarget = target.dataset.target || null;
      refresh();
      $("#newKeyName")?.focus();
      return;
    }
    if (act === "param-band" || act === "param-fixed") {
      const path = target.dataset.path;
      const current = valueAt(dataRoot(), path);
      const next = act === "param-band"
        ? (typeof current === "number" ? { min: current, max: current } : undefined)
        : (current && typeof current === "object" ? current.min : undefined);
      if (next === undefined) return;
      if (putPath(dataRoot(), path, next)) touchPath(path);
      return refresh();
    }
    if (act === "key-add") return addKey(target.dataset.target || null);
    if (act === "key-cancel") {
      state.keyTarget = null;
      return refresh();
    }

    const selections = {
      enemy: () => { state.enemy = target.dataset.id; if (state.mobile) state.enemyView = "detail"; },
      "item-tab": () => { state.itemTab = target.dataset.tab; },
      "item-type": () => { state.itemType = target.dataset.type; },
      item: () => { state.item = target.dataset.id; },
      affix: () => { state.affix = target.dataset.id; },
      night: () => { state.night = target.dataset.id; state.group = 0; },
      group: () => { state.group = Number(target.dataset.idx); },
      tree: () => { state.tree = target.dataset.id; state.node = null; },
      node: () => { state.node = target.dataset.id; },
      shop: () => { state.shop = target.dataset.id; },
      map: () => { state.map = target.dataset.id; },
      slot: () => { state.slot = Number(target.dataset.idx); },
      "damage-style": () => { state.damageStyle = target.dataset.id; },
      spell: () => { state.spell = target.dataset.id; },
    };
    if (act === "back") {
      state.enemyView = "list";
      return rerender();
    }
    if (selections[act]) {
      // Picking a row from one of its own inputs (a weight, an ilvl, a price)
      // would re-render the table and take the caret out of the box the person
      // just clicked into, so a click that starts in a form control is not a pick.
      if (e.target.closest("input, select, textarea")) return;
      selections[act]();
      return rerender();
    }
  });

  document.addEventListener("input", (e) => {
    const el = e.target;
    if (el.dataset.act === "search") {
      state.search = el.value;
      $("#page").innerHTML = renderPage(pageOf(state.page));
      const again = $("[data-act='search']");
      if (again) {
        again.focus();
        again.value = state.search;
      }
      return;
    }
    if (el.closest(".nav-search")) {
      state.navQuery = el.value;
      renderNav();
      const input = $(".nav-search input");
      if (input) {
        input.focus();
        input.value = state.navQuery;
      }
      return;
    }
    // Optional art keys are cleared by deleting the property, which `setPath`
    // cannot express (it only writes keys that already exist).
    if (el.dataset.artLayerSelect !== undefined) return applyLayerSelect(el);
    if (el.dataset.artGate !== undefined) return applyGate(el);
    if (el.dataset.artTileAngle !== undefined) return applyTileAngle(el);
    // The ability kind is not a plain write: `setAbilityKind` reshapes the row on
    // `change`, so committing the pick first would leave the old keys for a moment.
    if (el.dataset.abilityKind !== undefined) return undefined;
    if (el.dataset.debuffKind !== undefined) return undefined;
    if (el.matches("input, select, textarea") && el.dataset.path) return commitInput(el);
  });

  document.addEventListener("change", (e) => {
    if (e.target.id === "itemsImport") return loadItemsFile(e.target.files?.[0]);
    // An ability's kind decides which fields boot reads, so the row is rebuilt.
    if (e.target.dataset.abilityKind !== undefined) {
      return setAbilityKind(Number(e.target.dataset.abilityKind), e.target.value);
    }
    if (e.target.dataset.debuffKind !== undefined) {
      return setDebuffKind(
        e.target.dataset.debuffArrayPath,
        Number(e.target.dataset.debuffIndex),
        e.target.value,
      );
    }
    if (e.target.matches("[data-path]")) refresh();
  });

  document.addEventListener("keydown", (e) => {
    // A card that behaves like a button still needs Enter/Space to select it.
    if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-act][role='button']")) {
      e.preventDefault();
      e.target.click();
      return;
    }
    if (e.key === "/" && !/input|select|textarea/i.test(document.activeElement.tagName)) {
      e.preventDefault();
      $(".nav-search input")?.focus();
    }
    if (e.key === "Escape") {
      closeJson();
      closeRail();
    }
  });

  /* ---------------------------------------------------------------- connection */

  /** A 401, or a 403 that names the credentials, means the stored token is dead. */
  function isAuthError(error) {
    if (!error) return false;
    const message = String(error.message || "");
    return error.status === 401 || /bad credentials|token (?:was|is) (?:expired|revoked|invalid)/i.test(message);
  }

  /**
   * Anything else that stops the configs loading — offline, rate limit, a 5xx —
   * needs the same treatment as a refused token: a reason on screen, not a
   * toast that disappears over a read-only snapshot.
   */
  function noteLoadFailure(error) {
    if (!error || isAuthError(error)) return false;
    const message = String(error.message || "");
    state.loadError = error.status === 0
      ? "Could not reach GitHub — check the connection, then retry."
      : /rate limit/i.test(message)
        ? "GitHub's API rate limit is exhausted — wait a minute, then retry."
        : `GitHub could not load the configs: ${message}`;
    paintAuth();
    paintChrome();
    return true;
  }

  /**
   * A refused token used to drop the editor to the read-only snapshot behind a
   * toast, so unsaved edits only surfaced when Save did nothing. Keep the reason
   * on screen, with the path to a new token.
   */
  function noteAuthFailure(error) {
    if (!isAuthError(error)) return false;
    const where = mode === "github"
      ? "Saving is blocked until you paste a new token."
      : "You are on the read-only snapshot, so edits will not save.";
    state.authError =
      "GitHub refused the saved token — it may have expired or been revoked. " +
      `${where} Paste a new token to keep editing.`;
    paintAuth();
    paintChrome();
    return true;
  }

  function paintAuth() {
    const el = $("#authBanner");
    if (!el) return;
    const message = state.authError || state.loadError;
    el.hidden = !message;
    if (!message) return;
    $("#authText").textContent = message;
    const reconnect = el.querySelector("[data-act='reconnect']");
    const retry = el.querySelector("[data-act='retry-load']");
    if (reconnect) reconnect.hidden = !state.authError;
    if (retry) retry.hidden = Boolean(state.authError) || !state.loadError;
  }

  /** Try the stored connection again after an offline or rate-limited load. */
  async function retryLoad() {
    state.loadError = null;
    paintAuth();
    if (!GH.isConnected()) return openConnect();
    $("#modeStatus").textContent = "loading configs…";
    try {
      await loadFromGitHub(GH.current());
      await refreshResume(true);
      state.loadError = null;
      paintAuth();
      paintChrome();
      toast("Reloaded from GitHub");
    } catch (error) {
      if (!noteAuthFailure(error)) noteLoadFailure(error);
    }
  }

  function showConnectError(message) {
    const el = $("#connectError");
    el.hidden = false;
    el.textContent = message;
  }

  function openConnect(focus = true) {
    const c = GH.current();
    if (c) {
      $("#ghOwner").value = c.owner;
      $("#ghRepo").value = c.repo;
      $("#ghBase").value = c.base;
    }
    $("#connectError").hidden = true;
    $("#connectSheet").hidden = false;
    // Focusing on load would throw up the phone keyboard and zoom the page.
    if (focus) $("#ghToken").focus();
  }

  function closeSheets() {
    stopPolling();
    $("#connectSheet").hidden = true;
    $("#prSheet").hidden = true;
    $("#diffSheet").hidden = true;
    $("#staleSheet").hidden = true;
    // The sheet's own poll stops here; hand the bar its timer back so a pending
    // PR stays fresh without the sheet open.
    scheduleResume();
  }

  async function runConnect() {
    const token = $("#ghToken").value.trim();
    if (!token) return showConnectError("Paste a fine-grained token first.");
    const owner = $("#ghOwner").value.trim();
    const repo = $("#ghRepo").value.trim();
    const base = $("#ghBase").value.trim();
    const button = $("[data-act='connect']");
    button.disabled = true;
    button.textContent = "Connecting…";
    try {
      const info = await GH.connect({ token, owner, repo, base });
      state.authError = null;
      state.loadError = null;
      state.sessionBranch = null;
      paintAuth();
      $("#ghToken").value = "";
      closeSheets();
      await loadFromGitHub(info);
      await refreshResume(true);
      toast(`Connected to ${info.repo} · ${info.base}`);
    } catch (error) {
      if (!noteAuthFailure(error)) noteLoadFailure(error);
      showConnectError(error.message);
    } finally {
      button.disabled = false;
      button.textContent = "Connect";
    }
  }

  function paintChrome() {
    const c = GH.current();
    const live = mode === "github" && c;
    const refused = Boolean(state.authError);
    $("#repoBtn").classList.toggle("live", Boolean(live) && !refused);
    $("#repoLabel").textContent = live ? `${c.owner}/${c.repo}` : "Connect GitHub";
    $("#repoMeta").textContent = live ? `base ${c.base}` : "offline snapshot";
    const unreachable = Boolean(state.loadError);
    $("#repoState").textContent = refused
      ? "token refused"
      : unreachable ? "unreachable" : live ? "connected" : "read-only";
    $("#repoState").classList.toggle("bad", refused || unreachable);
    $("#repoState").classList.toggle("ok", !refused && !unreachable);
    $("#modeStatus").textContent = refused
      ? "token refused — not saving"
      : unreachable ? "github unreachable — not saving"
        : live ? "commits to a branch" : "read-only snapshot";
    $("#syncStatus").textContent = live ? `github · ${c.base}` : "snapshot";
  }

  function snapshotDocuments() {
    for (const key of Object.keys(D)) canonical[key] = JSON.stringify(D[key]);
  }

  async function loadFromGitHub(info) {
    const conn = info || GH.current();
    if (!conn) return;
    $("#modeStatus").textContent = "loading configs…";
    const loaded = await GH.loadFiles(PAGE_DEFS.map((p) => p.file));
    for (const def of PAGE_DEFS) {
      const key = DATA_KEYS[def.id] || def.id;
      D[key] = loaded[def.file].doc;
      canonical[key] = JSON.stringify(loaded[def.file].doc);
      fileShas[key] = loaded[def.file].sha;
    }
    mode = "github";
    state.loadError = null;
    hydrateState();
    clearDirty();
    paintAuth();
    paintChrome();
    renderNav();
    rerender();
    updateCrumb(pageOf(state.page));
    validateDocs();
    paintDraft();
  }

  function loadSnapshot() {
    if (!SNAPSHOT) return false;
    for (const [key, doc] of Object.entries(SNAPSHOT.data)) {
      D[key] = JSON.parse(JSON.stringify(doc));
      canonical[key] = JSON.stringify(doc);
    }
    mode = "snapshot";
    hydrateState();
    clearDirty();
    return true;
  }

  function useSnapshot() {
    GH.disconnect();
    state.authError = null;
    state.loadError = null;
    state.sessionBranch = null;
    clearDraft();
    paintAuth();
    paintResume();
    closeSheets();
    loadSnapshot();
    paintChrome();
    renderNav();
    rerender();
    validateDocs();
    toast("Offline snapshot — connect GitHub to save edits");
  }

  /* ---------------------------------------------------------------- boot */
  async function boot() {
    $("#modeStatus").textContent = "loading configs…";
    let ready = false;
    if (GH.isConnected()) {
      try {
        await loadFromGitHub(GH.current());
        await refreshResume(true);
        ready = true;
      } catch (error) {
        // A refused token or an unreachable API: keep the reason visible, not just a toast.
        if (!noteAuthFailure(error)) {
          noteLoadFailure(error);
          toast(`GitHub: ${error.message}`);
        }
      }
    }
    if (!ready) {
      if (!loadSnapshot()) {
        $("#page").innerHTML = `<p class="note">No configs loaded. Connect GitHub to read <code>public/data</code>.</p>`;
        paintChrome();
        openConnect();
        return;
      }
      paintChrome();
      renderNav();
      rerender();
      updateCrumb(pageOf(state.page));
      validateDocs();
      paintDraft();
    }
    // With nothing saved, or with a refused token, there is nowhere useful to
    // land: ask for a token straight away instead of a snapshot nobody can save.
    if (!GH.isConnected() || state.authError) {
      openConnect(false);
      if (state.authError) showConnectError(state.authError);
    }
    paintAuth();
    paintSave();
    new ResizeObserver(applyViewport).observe($("#app"));
    window.addEventListener("resize", applyViewport);
    requestAnimationFrame(applyViewport);
    // Late layout (fonts, mobile browser chrome) can settle after first paint.
    setTimeout(applyViewport, 300);
  }

  boot();
})();
