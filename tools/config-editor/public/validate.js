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
  const MELEE_CHASE = new Set(["meleeChaser", "bruiser", "wallSiege", "charger", "ward", "rangedHybrid", "shieldBearer", "blinkStalker"]);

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

  /** Combat kits that may carry `onHitPlayer` (`normalizeEnemyCombat.ts`). */
  const ENEMY_COMBAT_ON_HIT_KITS = ["melee", "stationaryRanged", "caster", "artillery"];

  /** Debuff kinds `parseOnHitPlayerDebuffs` accepts (`normalizeEnemyOnHitPlayer.ts`). */
  const ON_HIT_PLAYER_DEBUFF_KINDS = ["grievous", "chilled", "dazed", "weakened", "silence"];

  /** Required scalar keys per `combat.<kit>` block (mirrors `ENEMY_COMBAT_KIT_KEY_LISTS`). */
  const ENEMY_COMBAT_KIT_KEYS = {
    wall: ["damage", "triggerRangeWu", "hitRangeWu"],
    melee: [
      "critChancePct",
      "critDamagePct",
      "triggerRangeWu",
      "rangeWu",
      "arcDeg",
      "windupMs",
      "activeMs",
      "recoveryMs",
      "cooldownMs",
      "fxStartMs",
      "vfxDisplayW",
      "vfxDisplayH",
      "vfxOffsetWu",
    ],
    arrowRain: [
      "damage",
      "critChancePct",
      "critDamagePct",
      "preferredRangeWu",
      "attackTriggerRangeWu",
      "kiteBandSlackWu",
      "windupMs",
      "activeMs",
      "recoveryMs",
      "cooldownMs",
      "zoneRadiusWu",
      "tickIntervalMs",
      "tickDamageScale",
      "maxTicks",
    ],
    javelineer: [
      "damage",
      "critChancePct",
      "critDamagePct",
      "minRangeWu",
      "maxRangeWu",
      "kiteBandSlackWu",
      "strafeSpeedMul",
      "orbitFlipMs",
      "windupMs",
      "activeMs",
      "recoveryMs",
      "cooldownMs",
      "projectileSpeedWu",
      "projectileMaxTravelWu",
    ],
    stationaryRanged: [
      "damage",
      "critChancePct",
      "critDamagePct",
      "preferredRangeWu",
      "attackTriggerRangeWu",
      "kiteBandSlackWu",
      "windupMs",
      "activeMs",
      "recoveryMs",
      "cooldownMs",
      "projectileSpeedWu",
      "projectileMaxTravelWu",
    ],
    wallSiege: ["playerAggroRadiusWu"],
    charger: [
      "chargeDamage",
      "critChancePct",
      "critDamagePct",
      "dashMinRangeWu",
      "dashTriggerRangeWu",
      "dashWindupMs",
      "dashDurationMs",
      "dashSpeedMul",
      "dashCooldownMs",
      "dashOvershootRangeWu",
      "chargeHitSlackWu",
    ],
    lobber: [
      "damage",
      "critChancePct",
      "critDamagePct",
      "preferredRangeWu",
      "attackTriggerRangeWu",
      "kiteBandSlackWu",
      "windupMs",
      "activeMs",
      "recoveryMs",
      "cooldownMs",
      "projectileSpeedWu",
      "blastRadiusWu",
      "blastDamageScale",
      "impactVfxBlastMul",
      "attackCreepSpeedMul",
    ],
    caster: [
      "damage",
      "critChancePct",
      "critDamagePct",
      "preferredRangeWu",
      "attackTriggerRangeWu",
      "kiteBandSlackWu",
      "castRangeWu",
      "zoneRadiusWu",
      "structureDamageScale",
      "windupMs",
      "activeMs",
      "recoveryMs",
      "cooldownMs",
    ],
    artillery: [
      "damage",
      "critChancePct",
      "critDamagePct",
      "preferredRangeWu",
      "attackTriggerRangeWu",
      "kiteBandSlackWu",
      "castRangeWu",
      "zoneRadiusWu",
      "structureDamageScale",
      "windupMs",
      "activeMs",
      "recoveryMs",
      "cooldownMs",
    ],
    ward: [
      "protectRadiusWu",
      "screenOffsetWu",
      "playerAggroRadiusWu",
      "postHoldRadiusWu",
      "postHoldExitRadiusWu",
      "postBreakMoveWu",
      "postGraceMs",
      "postFacingSlackDeg",
    ],
    hybrid: ["closeMeleeRadiusWu", "preferredRangeWu", "maxMeleeSwings", "retreatRangeSlackWu"],
    shield: ["blockRadiusWu", "blockCooldownMs"],
    blink: [
      "blinkMinRangeWu",
      "blinkMaxRangeWu",
      "blinkWindupMs",
      "blinkCooldownMs",
      "blinkLandingRangeWu",
    ],
    aura: ["radiusWu", "speedMul"],
    split: ["count", "hpPct", "radiusWu", "maxDepth"],
    heal: ["radiusWu", "amount", "cooldownMs"],
  };

  const ENEMY_ATTACK_MOVEMENT_KEYS = ["windupMul", "activeMul", "recoveryMul"];

  const GEAR_SHOP_CATEGORIES = ["weapons", "armour", "jewellery"];

  const whole = (v) => Number.isInteger(v);

  /** Mirrors `parseOnHitPlayerDebuffs` for save-time checks. */
  function validateOnHitPlayer(raw, path, out) {
    if (raw === undefined) return;
    if (!Array.isArray(raw)) {
      out.push({ path, message: "must be an array" });
      return;
    }
    if (raw.length === 0) return;
    raw.forEach((row, i) => {
      const at = `${path}[${i}]`;
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        out.push({ path: at, message: "must be an object" });
        return;
      }
      const kind = row.kind;
      if (typeof kind !== "string" || !ON_HIT_PLAYER_DEBUFF_KINDS.includes(kind)) {
        out.push({
          path: `${at}.kind`,
          message: `must be one of ${ON_HIT_PLAYER_DEBUFF_KINDS.join(", ")}`,
        });
        return;
      }
      if (!Number.isFinite(row.ms)) {
        out.push({ path: `${at}.ms`, message: "must be a number" });
      }
      if (kind === "grievous" && !Number.isFinite(row.healReceivedPct)) {
        out.push({ path: `${at}.healReceivedPct`, message: "is required by boot" });
      }
      if ((kind === "chilled" || kind === "dazed") && !Number.isFinite(row.slowPct)) {
        out.push({ path: `${at}.slowPct`, message: "is required by boot" });
      }
      if (kind === "weakened" && !Number.isFinite(row.damageDealtPct)) {
        out.push({ path: `${at}.damageDealtPct`, message: "is required by boot" });
      }
    });
  }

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
      const combat = row.combat;
      if (combat && typeof combat === "object") {
        for (const kit of ENEMY_COMBAT_ON_HIT_KITS) {
          const block = combat[kit];
          if (block && typeof block === "object" && block.onHitPlayer !== undefined) {
            validateOnHitPlayer(block.onHitPlayer, `${id}.combat.${kit}.onHitPlayer`, out);
          }
        }
        for (const [kit, block] of Object.entries(combat)) {
          if (!block || typeof block !== "object" || !block.attackMovement) continue;
          const movement = block.attackMovement;
          if (typeof movement !== "object") continue;
          for (const key of ENEMY_ATTACK_MOVEMENT_KEYS) {
            const v = movement[key];
            if (v === undefined) continue;
            const at = `${id}.combat.${kit}.attackMovement.${key}`;
            if (!Number.isFinite(v)) out.push({ path: at, message: "must be a number" });
            else if (v < 0) out.push({ path: at, message: "must be 0 or more" });
          }
        }
      }
    }
  }

  /** Trader spread knobs on `shops.json` (`normalizeShops.ts`). */
  function validateShops(doc, _ctx, out) {
    const trader = doc?.trader;
    if (!trader || typeof trader !== "object") return;
    const tw = trader.typeWeights;
    if (tw !== undefined) {
      if (!tw || typeof tw !== "object" || Array.isArray(tw)) {
        out.push({ path: "trader.typeWeights", message: "must be an object" });
      } else {
        for (const cat of GEAR_SHOP_CATEGORIES) {
          const key = cat;
          if (!(key in tw)) out.push({ path: `trader.typeWeights.${key}`, message: "is required by boot" });
          else if (!Number.isFinite(tw[key])) out.push({ path: `trader.typeWeights.${key}`, message: "must be a number" });
        }
      }
    }
    const sub = trader.typeSubtypeWeights;
    if (sub !== undefined) {
      if (!sub || typeof sub !== "object" || Array.isArray(sub)) {
        out.push({ path: "trader.typeSubtypeWeights", message: "must be an object" });
      } else {
        if (sub.weapons !== undefined) {
          const w = sub.weapons;
          if (!w || typeof w !== "object") {
            out.push({ path: "trader.typeSubtypeWeights.weapons", message: "must be an object" });
          } else {
            for (const key of ["meleeWeapon", "rangedWeapon"]) {
              const v = w[key];
              if (v !== undefined && !Number.isFinite(v)) {
                out.push({ path: `trader.typeSubtypeWeights.weapons.${key}`, message: "must be a number" });
              }
            }
          }
        }
        if (sub.jewellery !== undefined) {
          const w = sub.jewellery;
          if (!w || typeof w !== "object") {
            out.push({ path: "trader.typeSubtypeWeights.jewellery", message: "must be an object" });
          } else {
            for (const key of ["ring", "trinket"]) {
              const v = w[key];
              if (v !== undefined && !Number.isFinite(v)) {
                out.push({ path: `trader.typeSubtypeWeights.jewellery.${key}`, message: "must be a number" });
              }
            }
          }
        }
      }
    }
    const jewelFrom = trader.guaranteedJewelleryFromLevel;
    if (jewelFrom !== undefined && !Number.isFinite(jewelFrom)) {
      out.push({ path: "trader.guaranteedJewelleryFromLevel", message: "must be a number" });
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
    "repairHpPct",
    "repairChargePct",
    "structureWinWearPct",
    "wearVisuals",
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
  const STRUCTURES_NON_NEGATIVE = ["refundPct", "ruinRebuildPct", "repairHpPct", "repairChargePct", "structureWinWearPct"];
  const STRUCTURES_POSITIVE = ["layoutNameMaxLen", "sandboxMaxStructures", "turretBoltSpeedWu"];
  const BREACH_KEYS = [
    "defaultDetourCells",
    "detourScale",
    "hysteresis",
    "committedDiscount",
    "maxDetourCells",
    "structureDmgMul",
    "stallBreachMs",
    "sapperTurretPathMarginCells",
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
    "yardLevel",
  ];

  /** Mirrors `normalizeStructures`: at least 1 level per type, three or more Yard cap/tier rows. */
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

    const wear = doc.wearVisuals;
    if (wear && typeof wear === "object") {
      const keys = ["scuffedBelowPct", "crackedBelowPct", "crumblingBelowPct"];
      for (const key of keys) {
        if (!(key in wear)) out.push({ path: `wearVisuals.${key}`, message: "is required by boot" });
        const v = wear[key];
        if (Number.isFinite(v) && !(v > 0 && v < 100)) {
          out.push({ path: `wearVisuals.${key}`, message: "must be a percent above 0 and below 100" });
        }
      }
      if (
        Number.isFinite(wear.scuffedBelowPct) &&
        Number.isFinite(wear.crackedBelowPct) &&
        Number.isFinite(wear.crumblingBelowPct) &&
        !(wear.scuffedBelowPct > wear.crackedBelowPct && wear.crackedBelowPct > wear.crumblingBelowPct)
      ) {
        out.push({ path: "wearVisuals", message: "thresholds must decrease: scuffedBelowPct > crackedBelowPct > crumblingBelowPct" });
      }
    }

    const feedback = doc.materialFeedback;
    if (feedback !== undefined) {
      if (!feedback || typeof feedback !== "object" || Array.isArray(feedback)) {
        out.push({ path: "materialFeedback", message: "must be an object keyed by material" });
      } else {
        const choices = {
          debris: ["chips", "splinters", "sparks"],
          sound: ["stone", "wood", "metal"],
          destroy: ["rubble", "planks", "splinters", "plates", "none"],
        };
        for (const [material, row] of Object.entries(feedback)) {
          if (!["stone", "wood", "metal", "tint"].includes(material)) {
            out.push({ path: `materialFeedback.${material}`, message: "must be stone, wood, metal or tint" });
            continue;
          }
          if (!row || typeof row !== "object" || Array.isArray(row)) {
            out.push({ path: `materialFeedback.${material}`, message: "must be an object" });
            continue;
          }
          for (const [key, value] of Object.entries(row)) {
            if (!(key in choices)) {
              out.push({ path: `materialFeedback.${material}.${key}`, message: "is not a known field" });
            } else if (!choices[key].includes(value)) {
              out.push({ path: `materialFeedback.${material}.${key}`, message: `must be ${choices[key].join(", ")}` });
            }
          }
        }
      }
    }

    for (const [id, t] of Object.entries(doc.types || {})) {
      if (!t || typeof t !== "object") continue;
      const levels = Array.isArray(t.levels) ? t.levels : [];
      if (typeof t.solid !== "boolean") out.push({ path: `types.${id}.solid`, message: "must be true or false" });
      if (t.wearMaterial !== undefined && !["stone", "wood", "metal", "tint"].includes(t.wearMaterial)) {
        out.push({ path: `types.${id}.wearMaterial`, message: "must be stone, wood, metal or tint" });
      }
      if (t.destroyStyle !== undefined && !["rubble", "planks", "splinters", "plates", "none"].includes(t.destroyStyle)) {
        out.push({ path: `types.${id}.destroyStyle`, message: "must be rubble, planks, splinters, plates or none" });
      }
      if (!Number.isInteger(t.w) || !Number.isInteger(t.h) || !(t.w > 0) || !(t.h > 0)) {
        out.push({ path: `types.${id}.w`, message: "footprint must be whole tiles" });
      }
      if (!whole(t.yardLevel) || t.yardLevel < 1) {
        out.push({ path: `types.${id}.yardLevel`, message: "must be a whole number, 1 or more" });
      }
      if (!whole(t.maxPerLayout) || t.maxPerLayout < 0) {
        out.push({ path: `types.${id}.maxPerLayout`, message: "must be a whole number, 0 or more" });
      }
      if (levels.length < 1) out.push({ path: `types.${id}.levels`, message: "needs at least 1 level" });
      levels.forEach((lv, i) => {
        const at = `types.${id}.levels.${i}`;
        if (Number.isFinite(lv?.hp) && lv.hp < 0) out.push({ path: `${at}.hp`, message: "must be 0 or more" });
        if (t.solid && !(lv?.hp > 0)) out.push({ path: `${at}.hp`, message: "a solid type needs hp > 0" });
        if (!whole(lv?.cost) || lv.cost < 0) out.push({ path: `${at}.cost`, message: "must be a whole number, 0 or more" });
        for (const key of LEVEL_OPTIONAL) {
          const v = lv?.[key];
          if (v === undefined) continue;
          if (key === "yardLevel") {
            if (!whole(v) || v < 1) out.push({ path: `${at}.yardLevel`, message: "must be a whole number, 1 or more" });
            continue;
          }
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
    "capstoneAttunement",
    "pactGates",
    "freeResetAfterLoss",
  ];
  const TALENTS_TREE_KEYS = ["id", "name", "icon", "nodes", "attunement"];
  const TALENTS_NODE_KEYS = ["id", "name", "icon", "station", "maxRank", "description"];

  /* ------------------------------------------------------------------ talents
   * The vocabulary boot resolves a talent effect against. `normalizeAbility`
   * switches on `kind` and reads a fixed key set per kind, `normalizeStatModifier`
   * resolves `stat` against `FLAT_STAT_IDS` (plus four stat ids that carry a
   * companion key), and `normalizeOnHitProc` takes one of three proc kinds. A
   * kind, key or stat name outside these lists is a load error, so a save that
   * gets past this file has to stay inside them.
   *
   * `talentVocabulary.test.ts` re-derives all of it from `src/**` and fails when
   * one side moves without the other, so this is a cache, not a second source.
   */
  const TALENT_STATS = [
    "meleeDamage", "rangedDamage", "damagePct", "attackSpeedPct", "maxHp", "maxHpPct",
    "armour", "moveSpeedPct", "spellPowerPct", "lifestealPct", "meleeArcPct",
    "rangedRangePct", "meleeRangePct", "flatDamageReduction", "cooldownPct",
    "critChancePct", "critDamagePct", "bombDamagePct", "bombRangePct", "bombRadiusPct",
    "bombKnockbackPct", "blastDamagePct", "dotDamagePct", "windupPct", "recoveryPct",
    "knockbackPct", "projectileSpeedPct", "armourPct", "spellVampPct", "allyArmour",
    "allyArmourPct", "allyMaxHpPct", "allyFlatReduction", "allyLifeStealPct",
    "allyDamagePct", "allyAttackSpeedPct", "allyFrostRiderPct",
  ];
  const DAMAGE_TYPES = ["impact", "slashing", "piercing", "bludgeoning", "fire", "frost", "lightning", "water", "shadow", "arcane"];
  const DAMAGE_CLASSES = ["physical", "magic"];
  const SPELL_SCHOOLS = ["physical", "fire", "frost", "lightning", "shadow", "arcane", "heal"];
  /** Stats that are not plain numbers: boot also reads the companion key. */
  const STAT_COMPANIONS = {
    elementDamagePct: { key: "element", oneOf: DAMAGE_TYPES },
    classDamagePct: { key: "class", oneOf: DAMAGE_CLASSES },
    spellDamagePct: { key: "spell" },
    spellCooldownPct: { key: "school", oneOf: SPELL_SCHOOLS, or: "spell" },
  };
  const PROC_KINDS = ["dot", "slow", "stun"];

  /**
   * One entry per `case` in `normalizeAbility`: `ints` are read with
   * `requirePositiveInt`, `nums` with `requireNonNegative`, `bools` are flags
   * (`row.key === true`), `arrays` are number lists and `optional` keys may be
   * absent even though they appear in `nums`.
   */
  const ABILITY_SPECS = {
    wideArcStacks: { ints: ["maxStacks", "ms"], nums: ["pctPerStack"] },
    sweepingStrikes: { nums: ["chancePct"] },
    riposte: { ints: ["windowMs", "cooldownMs", "stunMs"], nums: ["damagePct"], optional: ["damagePct"] },
    riposteWard: { ints: ["invulnMs"] },
    hangOn: { nums: ["maxMultiplier"] },
    heavyBlow: { nums: ["chancePct", "multiplier"] },
    flurryStacks: { ints: ["maxStacks", "ms"], nums: ["pctPerStack"] },
    momentumStacks: { ints: ["maxStacks", "ms"], nums: ["pctPerStack"] },
    crushingBlow: { nums: ["knockbackPct"] },
    bloodthirst: { ints: ["hpPerKill"] },
    spellEcho: { nums: ["chancePct", "powerPct"], bools: ["chain"] },
    stillness: { ints: ["rampMs"], nums: ["maxSpellDamagePct", "lightningKnockbackPct"] },
    combustion: { nums: ["critChancePct", "critDamagePct"] },
    frostBrittle: { ints: ["ms"], nums: ["pct"] },
    spellCritBurn: { nums: ["pctPerSec"] },
    powderKeg: { ints: ["fuseMs"], nums: ["damage", "radiusWu"] },
    damageVsControlPct: { nums: ["pct"] },
    critVsControlPct: { nums: ["pct"] },
    meleeCritChance: { nums: ["pct"] },
    critDamageOnMeleeKill: { ints: ["maxStacks", "ms"], nums: ["pctPerStack"] },
    meleeCritBleed: { ints: ["ms"], nums: ["pct"] },
    meleeHasteOnHit: { ints: ["ms"], nums: ["attackSpeedPct", "moveSpeedPct"] },
    meleeDamageVsControl: { nums: ["pct"] },
    meleeDamageVsBurning: { nums: ["pct"] },
    spellDamageInMeleeRange: { nums: ["pct"] },
    meleeCooldownRefund: { ints: ["ms"] },
    meleeElementalRider: {},
    spellPhysicalRider: { nums: ["rangeWu"] },
    armourPerEnemyInRange: { nums: ["armour", "rangeWu"] },
    armourFromMaxHp: { nums: ["pct"] },
    lifestealFromMaxHp: { nums: ["pct"] },
    allyKillWeaponDamage: { nums: ["pctPerKill"] },
    meleeKillHealAllies: { nums: ["healPct"] },
    elementSpellBurn: { ints: ["burnMs"], nums: ["burnPct", "explodePct", "radiusWu"] },
    controlDuration: { nums: ["pct"] },
    critMoveSpeed: { ints: ["ms"], nums: ["meleePct", "spellPct"] },
    frostCritDamage: { nums: ["pctOfFrost"] },
    controlCrit: {},
    lowHpNova: { nums: ["hpPct", "radiusMult"], strings: ["spellId"] },
    spellCritChance: { nums: ["pct"] },
    spellCritDamage: { nums: ["pct", "pctPerKill"] },
    coinHeadsFreeSpell: { strings: ["spellId"] },
    lowHpFreeCasts: { ints: ["casts", "intervalMs"], nums: ["hpPct"], strings: ["spellId"] },
    empoweredBomb: { ints: ["cooldownMs"], nums: ["multiplier"] },
    rewind: { ints: ["windowMs", "wardMs"] },
    refuseDeath: { ints: ["wardMs"], nums: ["hpFloor"] },
    stillField: { ints: ["stillMs"], nums: ["multiplier"] },
    timeStop: { ints: ["cooldownMs", "stunMs"], nums: ["radiusWu"] },
    movingSpeed: { ints: ["rampMs"], nums: ["minPct", "maxPct"] },
    cooldownReset: { ints: ["cooldownMs"] },
    enemyPhase: {},
    dodgeHit: { nums: ["chancePct"] },
    reflectIgnoredHit: { ints: ["stunMs"] },
    stunDurationDouble: { nums: ["chancePct", "multiplier"] },
    slowTrail: { ints: ["dropMs", "lifeMs"], nums: ["radiusWu", "slowPct"] },
    slowStrength: { nums: ["pctPerRank", "aoeRadiusPct"] },
    lineStun: {
      ints: ["stunMs"],
      nums: ["chancePct", "widthWu", "lengthWu"],
      optional: ["stunMs"],
    },
    critReroll: { nums: ["chancePct"] },
    critHaste: { ints: ["ms"], nums: ["attackSpeedPct", "moveSpeedPct"] },
    loadedDeck: { ints: ["maxStacks"], nums: ["chancePct", "damagePct", "fullDeckCritChancePct"] },
    wildcard: { nums: ["chancePct"] },
    coinFlip: { ints: ["payoutMs", "penaltyMs"], nums: ["winChancePct"] },
    coinBias: { nums: ["chancePct"] },
    coinDouble: { nums: ["multiplier"] },
    coinGold: { ints: ["gold"] },
    coinHeadsHaste: { nums: ["attackSpeedPct", "moveSpeedPct"] },
    sureCrit: { ints: ["hits"] },
    critWeaponDamage: { nums: ["damage", "perCritPct"] },
    snakeEyes: {},
    luckySeven: { ints: ["every"], arrays: ["pctByRank"] },
    critDamageAtLowHp: { nums: ["maxPct"] },
    doubleCrit: { nums: ["bonusPct"] },
    fateRoll: { ints: ["wardMs"] },
    holdTheLine: { ints: ["stepMs", "decayMs", "maxSteps"] },
    lowHpReduction: { nums: ["maxBonus", "fromHpPct"] },
    gritStacks: { ints: ["maxStacks", "holdMs"], nums: ["perStack"] },
    windHeal: { ints: ["ms"], nums: ["hpPct", "healPct"] },
    healingReceived: { nums: ["pct"] },
    slashingArmour: { nums: ["armour"] },
    outOfCombatRegen: { ints: ["delayMs"], nums: ["hpPctPerSec"] },
    mailRangedGuard: { nums: ["reductionPct"] },
    critIgnore: { nums: ["chancePct"] },
    thunderousRebuke: { ints: ["hits"], nums: ["weaponDamagePct", "maxHpPct", "knockbackWu", "radiusWu"] },
    lowHpMeleeDamage: { nums: ["maxBonusPct", "fromHpPct"] },
    nineLives: { ints: ["hits"] },
    cornered: { nums: ["hpPct", "damagePct", "flatReduction"] },
    armourStacks: { ints: ["maxStacks", "ms"], nums: ["armourPerRank"] },
    channelGuard: { nums: ["damageTakenMult"] },
    castGuard: { nums: ["pctPerRank"] },
    risenZombie: { ints: ["count"] },
    risenWraith: { ints: ["count"], nums: ["lifeStealPct"], optional: ["lifeStealPct"] },
    zombieRevive: { ints: ["kills", "allyKillsCount"], nums: ["reductionPerRank"] },
    allyOnHitSlow: { ints: ["ms", "windowMs"], nums: ["slowPct"] },
    spellVampOnAllyHit: { ints: ["ms"], nums: ["pct"] },
    summonMaxHp: { ints: ["hp"] },
    chorusSpeed: { nums: ["pctPerAlly"] },
    frostShadowRider: { nums: ["pct"] },
    boneWall: { ints: ["ms", "debuffMs"], nums: ["hp", "damage", "slowPct", "cursePct"] },
    gravePact: { ints: ["ms"], nums: ["healPct", "damageTakenMult"] },
    deathlessShadowform: { ints: ["durationMs"], nums: ["shadowDamagePct", "boltPowerPct", "moveSpeedPct"] },
    allyDamageHeal: { nums: ["healPct"] },
    allySlowAura: { nums: ["radiusWu", "slowPct"] },
    coinHeadsSpellVamp: { nums: ["pct"] },
    lowHpSpellVamp: { nums: ["maxPct", "fromHpPct"] },
    allyCrit: { nums: ["chancePct", "damagePct"] },
    summonedMaxHp: { nums: ["pctPerAlly"] },
  };

  /** One stat modifier row (`normalizeStatModifier`). */
  function checkModifier(row, path, add) {
    const stat = row.stat;
    if (typeof stat !== "string" || !stat) {
      add(`${path}.stat`, "must name a stat");
      return;
    }
    const companion = STAT_COMPANIONS[stat];
    if (companion) {
      const value = row[companion.key];
      if (companion.oneOf) {
        if (value === undefined) add(`${path}.${companion.key}`, `is required when stat is ${stat}`);
        else if (!companion.oneOf.includes(value)) add(`${path}.${companion.key}`, `must be one of ${companion.oneOf.join(", ")}`);
        return;
      }
      if (typeof value === "string" && value.trim()) return;
      const alt = companion.or && typeof row[companion.or] === "string" && row[companion.or].trim();
      if (!alt) {
        add(`${path}.${companion.key}`, `is required when stat is ${stat}${companion.or ? ` (or name a ${companion.or})` : ""}`);
      }
      return;
    }
    if (!TALENT_STATS.includes(stat)) add(`${path}.stat`, `is not a stat boot knows ("${stat}")`);
  }

  /** One on-hit proc row (`normalizeOnHitProc`). */
  function checkProc(row, path, add) {
    const kind = row.kind;
    if (!PROC_KINDS.includes(kind)) {
      add(`${path}.kind`, `must be one of ${PROC_KINDS.join(", ")}`);
      return;
    }
    if (!Number.isFinite(row.chancePct)) add(`${path}.chancePct`, "must be a finite number");
    if (!Number.isFinite(row.ms)) add(`${path}.ms`, "must be a finite number");
    if (kind === "dot") {
      if (!DAMAGE_TYPES.includes(row.damageType)) add(`${path}.damageType`, `must be one of ${DAMAGE_TYPES.join(", ")}`);
      if (!Number.isFinite(row.dps)) add(`${path}.dps`, "must be a finite number");
    }
    if (kind === "slow" && !Number.isFinite(row.slowPct)) add(`${path}.slowPct`, "must be a finite number");
  }

  /**
   * One ability row (`normalizeAbility`). `ranks` is the node's `maxRank` when
   * the row sits on a node: a value list has to cover every rank the node sells,
   * because `abilityAtRank` clamps past its end and silently repeats the last one.
   */
  function checkAbility(row, path, add, ranks) {
    const spec = ABILITY_SPECS[row.kind];
    if (!spec) {
      add(`${path}.kind`, typeof row.kind === "string" && row.kind ? `is not an ability boot knows ("${row.kind}")` : "must name an ability kind");
      return;
    }
    for (const key of spec.ints || []) {
      if ((spec.optional || []).includes(key) && row[key] === undefined) continue;
      if (!(key in row)) add(`${path}.${key}`, "is required by boot");
      else if (!whole(row[key]) || row[key] < 1) add(`${path}.${key}`, "must be a whole number, 1 or more");
    }
    for (const key of spec.nums || []) {
      if ((spec.optional || []).includes(key) && row[key] === undefined) continue;
      if (!(key in row)) add(`${path}.${key}`, "is required by boot");
      else if (!Number.isFinite(row[key]) || row[key] < 0) add(`${path}.${key}`, "must be a number, 0 or more");
    }
    for (const key of spec.strings || []) {
      if (!(key in row)) add(`${path}.${key}`, "is required by boot");
      else if (typeof row[key] !== "string" || !row[key].trim()) add(`${path}.${key}`, "must name one");
    }
    for (const key of spec.bools || []) {
      if (row[key] !== undefined && typeof row[key] !== "boolean") add(`${path}.${key}`, "must be true or false");
    }
    for (const key of spec.arrays || []) {
      const values = row[key];
      if (!Array.isArray(values) || values.length === 0) {
        add(`${path}.${key}`, "must list at least one number");
        continue;
      }
      values.forEach((value, i) => {
        if (!Number.isFinite(value) || value < 0) add(`${path}.${key}.${i}`, "must be a number, 0 or more");
      });
      if (whole(ranks) && ranks > 0 && values.length !== ranks) {
        add(`${path}.${key}`, `lists ${values.length} values but the node sells ${ranks} ranks`);
      }
    }
  }

  /** Every effect block a talent row can carry: `{ modifiers, procs, abilities }`. */
  function checkTalentEffect(effect, path, add, ranks) {
    if (!effect || typeof effect !== "object" || Array.isArray(effect)) return;
    for (const key of ["modifiers", "procs", "abilities"]) {
      const rows = effect[key];
      if (rows === undefined) continue;
      if (!Array.isArray(rows)) {
        add(`${path}.${key}`, "must be an array");
        continue;
      }
      rows.forEach((row, i) => {
        const at = `${path}.${key}.${i}`;
        if (!row || typeof row !== "object" || Array.isArray(row)) {
          add(at, "must be an object");
          return;
        }
        if (key === "modifiers") checkModifier(row, at, add);
        else if (key === "procs") checkProc(row, at, add);
        else checkAbility(row, at, add, ranks);
      });
    }
  }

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
      (tiers || []).forEach((tier, i) => checkTalentEffect(tier, `${tpath}.attunement.${i}`, add));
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
        checkTalentEffect(node.perRank, `${npath}.perRank`, add, node.maxRank);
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
      (ranks || []).forEach((rank, r) => checkTalentEffect(rank, `pacts.${pi}.ranks.${r}`, add));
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

  /**
   * Affix effect params boot reads, by effect shape: the fields `param()` parses
   * in `normalizeItems` and `bandParams` rolls in `itemGen`. Keys with dots are
   * nested under the effect (`rider.args.pct`).
   */
  function affixParamKeys(effect) {
    if (!effect || typeof effect !== "object") return [];
    if (effect.proc) return ["chancePct", ...("ms" in effect ? ["ms"] : [])];
    if (effect.mechanic && typeof effect.mechanic === "object") {
      const m = effect.mechanic;
      if (m.kind === "execute") return ["belowPct"];
      if (m.kind === "wallbond") return ["rangeWu"];
      if (m.kind === "flurry" || m.kind === "momentum") return ["maxStacks", "durationMs"];
      return [];
    }
    if (!effect.stat) return [];
    const out = [];
    if (effect.rider) out.push("rider.value", ...Object.keys(effect.rider.args || {}).map((k) => `rider.args.${k}`));
    if (effect.ramp) out.push("ramp.perStack", "ramp.maxStacks", "ramp.decayMs");
    return out;
  }

  /**
   * Band params whose value can only be a whole number, mirroring
   * `WHOLE_BAND_PARAM_KEYS` in `src/gear/gearTypes.ts`: stack caps, counts and
   * millisecond windows. Every other param is a percentage, distance or stat
   * value, so its band may carry fractional ends and rolls to 2 decimals.
   */
  const AFFIX_WHOLE_PARAMS = new Set([
    "ms",
    "maxStacks",
    "durationMs",
    "rider.args.ms",
    "rider.args.n",
    "ramp.maxStacks",
    "ramp.decayMs",
  ]);

  const isWholeBandParam = (key) => AFFIX_WHOLE_PARAMS.has(key);

  /** Bounds `param()` enforces for each affix param key. */
  const AFFIX_PARAM_BOUNDS = {
    chancePct: { maxPct: true },
    belowPct: { maxPct: true },
    "rider.args.pct": { maxPct: true },
    "rider.value": { min: 0 },
    "rider.args.ms": { min: 0 },
    "rider.args.n": { min: 0 },
    "rider.args.wu": { min: 0 },
    "rider.args.value": { min: 0 },
    "ramp.perStack": { min: 0 },
    "ramp.maxStacks": { min: 1 },
    "ramp.decayMs": { min: 1 },
    ms: { min: 0 },
    maxStacks: { min: 1 },
    durationMs: { min: 0 },
    rangeWu: { min: 0 },
  };

  /** One affix param value: a fixed number, or a band whose ends are values too. */
  function affixParamValue(effect, key) {
    return key.split(".").reduce((node, seg) => (node == null ? undefined : node[seg]), effect);
  }

  function validateAffixParam(key, value, path, out) {
    const bounds = AFFIX_PARAM_BOUNDS[key] || {};
    const band = value && typeof value === "object" && !Array.isArray(value);
    const ends = band
      ? [[`${path}.min`, value.min], [`${path}.max`, value.max]]
      : [[path, value]];
    for (const [at, n] of ends) {
      if (typeof n !== "number" || !Number.isFinite(n)) continue; // walk() reports these
      if (isWholeBandParam(key) && !Number.isInteger(n)) {
        out.push({ path: at, message: "must be a whole number (a count or a millisecond window)" });
      }
      if (bounds.maxPct && (n < 0 || n > 100)) out.push({ path: at, message: "must be 0–100" });
      if (bounds.min !== undefined && n < bounds.min) out.push({ path: at, message: `must be >= ${bounds.min}` });
    }
    if (band && Number.isFinite(value.min) && Number.isFinite(value.max) && value.min > value.max) {
      out.push({ path, message: "min must be <= max" });
    }
  }

  /** Affix tiers and effect params: the ranges boot parses and the precision it rolls. */
  function validateItems(doc, _ctx, out) {
    const affixes = doc?.affixes;
    if (!affixes || typeof affixes !== "object") return;
    for (const [id, affix] of Object.entries(affixes)) {
      const base = `affixes.${id}`;
      const tiers = Array.isArray(affix?.tiers) ? affix.tiers : [];
      if (tiers.length === 0) out.push({ path: `${base}.tiers`, message: "must list at least one tier" });
      // No tier min/max order rule: boot sorts tiers by item level and rolls the
      // range as authored, so an inverted rung loads and the editor reports only
      // what boot refuses.
      for (const key of affixParamKeys(affix?.effect)) {
        validateAffixParam(key, affixParamValue(affix.effect, key), `${base}.effect.${key}`, out);
      }
    }
  }

  /**
   * `loot.json` drop tables (`normalizeLoot`): a table carries a numeric
   * `minRolls`/`maxRolls` with the max on top, `rollsByLevel` and `rollWeights`
   * are alternatives, a band carries all three of its numbers (numbers, not
   * strings), its max never sits below its min, its `fromLevel` rises down the
   * list, a `rollWeights` list has one weight per count from min to max with no
   * negative weight, and a first-item multiplier is never negative. Known rarity
   * ids need the other files, so `validateAll` checks those.
   */
  function validateLoot(doc, _ctx, out) {
    for (const [table, def] of Object.entries(doc.tables || {})) {
      if (!def || typeof def !== "object") {
        out.push({ path: `tables.${table}`, message: "must be an object" });
        continue;
      }
      const base = `tables.${table}`;
      for (const key of ["minRolls", "maxRolls"]) {
        if (!(key in def)) out.push({ path: `${base}.${key}`, message: "is required by boot" });
        else if (!Number.isFinite(def[key])) out.push({ path: `${base}.${key}`, message: "must be a number" });
      }
      if (Number.isFinite(def.minRolls) && Number.isFinite(def.maxRolls) && def.maxRolls < def.minRolls) {
        out.push({ path: `${base}.maxRolls`, message: "must be >= minRolls" });
      }
      if (def.rollsByLevel !== undefined && def.rollWeights !== undefined) {
        out.push({ path: base, message: "cannot set both rollsByLevel and rollWeights" });
      }
      if (def.rollWeights !== undefined) {
        const expected = Number.isFinite(def.minRolls) && Number.isFinite(def.maxRolls)
          ? def.maxRolls - def.minRolls + 1
          : null;
        if (!Array.isArray(def.rollWeights) || (expected !== null && def.rollWeights.length !== expected)) {
          out.push({
            path: `${base}.rollWeights`,
            message: expected === null ? "must list one weight per count" : `must list ${expected} weights (minRolls..maxRolls)`,
          });
        }
        (Array.isArray(def.rollWeights) ? def.rollWeights : []).forEach((weight, i) => {
          if (!Number.isFinite(weight)) out.push({ path: `${base}.rollWeights.${i}`, message: "must be a number" });
          else if (weight < 0) out.push({ path: `${base}.rollWeights.${i}`, message: "must be 0 or more" });
        });
      }
      for (const [rarity, value] of Object.entries(def.firstRollRarityMul || {})) {
        if (Number.isFinite(value) && value < 0) {
          out.push({ path: `${base}.firstRollRarityMul.${rarity}`, message: "must be 0 or more" });
        }
      }
      if (def.rollsByLevel === undefined) continue;
      if (!Array.isArray(def.rollsByLevel) || def.rollsByLevel.length === 0) {
        out.push({ path: `${base}.rollsByLevel`, message: "must be a non-empty array" });
        continue;
      }
      def.rollsByLevel.forEach((band, i) => {
        const at = `${base}.rollsByLevel.${i}`;
        if (!band || typeof band !== "object") {
          out.push({ path: at, message: "must be an object" });
          return;
        }
        for (const key of ["fromLevel", "minRolls", "maxRolls"]) {
          if (!(key in band)) out.push({ path: `${at}.${key}`, message: "is required by boot" });
          else if (!Number.isFinite(band[key])) out.push({ path: `${at}.${key}`, message: "must be a number" });
        }
        if (Number.isFinite(band.minRolls) && Number.isFinite(band.maxRolls) && band.maxRolls < band.minRolls) {
          out.push({ path: `${at}.maxRolls`, message: "must be >= minRolls" });
        }
        // Boot sorts the bands by `fromLevel`; the editor asks for the list to be
        // in order so the ramp reads the way it rolls.
        const prev = def.rollsByLevel[i - 1];
        if (Number.isFinite(band.fromLevel) && Number.isFinite(prev?.fromLevel) && band.fromLevel < prev.fromLevel) {
          out.push({ path: `${at}.fromLevel`, message: "must not sit below the band before it" });
        }
      });
    }
  }

  const BY_FILE = {
    "enemies.json": validateEnemies,
    "items.json": validateItems,
    "shops.json": validateShops,
    "structures.json": validateStructures,
    "buildings.json": validateBuildings,
    "talents.json": validateTalents,
    "loot.json": validateLoot,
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
    const lootTables = new Set(Object.keys(docs["loot.json"]?.tables || {}));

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
    const gearIds = new Set([
      ...bases,
      ...Object.keys(items.uniques || {}),
      ...Object.keys(items.traits || {}),
    ]);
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
      for (const rarity of Object.keys(def?.firstRollRarityMul || {})) {
        if (rarities.size && !rarities.has(rarity)) {
          add("loot.json", `tables.${table}.firstRollRarityMul.${rarity}`, `unknown rarity "${rarity}"`);
        }
      }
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

    const dayActivities = listOf("day_activities.json", "activities");
    const dayActivityIds = new Set(dayActivities.map((a) => a?.id).filter(Boolean));
    const adventureMaps = listOf("adventure-maps.json", "maps");
    const adventureMapIds = new Set(adventureMaps.map((m) => m?.id).filter(Boolean));
    const defenseMapIds = new Set(listOf("defense-maps.json", "maps").map((m) => m?.id).filter(Boolean));
    const dayDefenseEncounterIds = new Set(listOf("day_defense_encounters.json", "encounters").map((e) => e?.id).filter(Boolean));
    const zonesByMap = new Map(adventureMaps.map((m) => [m?.id, new Set(Array.isArray(m?.spawnZones) ? m.spawnZones : [])]));
    adventureMaps.forEach((map, mi) => {
      const at = `maps.${mi}.zonePositions`;
      if (!map?.zonePositions || typeof map.zonePositions !== "object") return;
      const zones = zonesByMap.get(map.id) || new Set();
      Object.keys(map.zonePositions).forEach((zone) => {
        if (!zones.has(zone)) {
          add("adventure-maps.json", `${at}.${zone}`, `unknown spawn zone "${zone}" on map "${map.id}"`);
        }
      });
    });
    const refSet = (file, key) => new Set(listOf(file, key).map((row) => row?.id).filter(Boolean));
    const requireRef = (file, path, value, known, label) => {
      if (typeof value === "string" && value && !known.has(value)) {
        add(file, path, `unknown ${label} "${value}"`);
      }
    };
    const requireLootTable = (file, path, loot) => {
      if (!loot || typeof loot !== "object") return;
      if (typeof loot.tableId !== "string" || !loot.tableId) {
        add(file, path, "needs a loot table id");
        return;
      }
      if (!lootTables.has(loot.tableId)) {
        add(file, path, `unknown loot table "${loot.tableId}"`);
      }
    };
    const routeIds = refSet("adventure_routes.json", "routes");
    const profileIds = refSet("day_reward_profiles.json", "profiles");
    const buffIds = refSet("night_buffs.json", "buffs");
    // Mirrors NIGHT_BUFF_HANDLERS in src/systems/applyNightBuffMods.ts.
    const NIGHT_BUFF_HANDLER_IDS = new Set([
      "structureRepairDiscount25",
      "townWallHpMaxMul095",
      "spellDamagePct15",
      "memorialCourage",
      "wellWard",
      "comebackMorale",
      "swarmWeak",
    ]);
    listOf("night_buffs.json", "buffs").forEach((buff, i) => {
      const at = `buffs.${i}.handler`;
      if (typeof buff?.handler !== "string" || !buff.handler) {
        add("night_buffs.json", at, "needs a handler id");
      } else if (!NIGHT_BUFF_HANDLER_IDS.has(buff.handler)) {
        add("night_buffs.json", at, `unknown night buff handler "${buff.handler}"`);
      }
    });
    const materialIds = refSet("town_materials.json", "materials");
    const allyIds = refSet("allies.json", "allies");
    const permanentIds = refSet("permanents.json", "permanents");
    const dayShopIds = refSet("day_shops.json", "shops");
    const checkDayRewards = (file, base, rewards) => {
      if (!Array.isArray(rewards)) return;
      rewards.forEach((reward, i) => {
        const at = `${base}.${i}`;
        const kind = reward?.kind;
        if (kind === "nightBuff") requireRef(file, `${at}.buffId`, reward.buffId, buffIds, "night buff");
        else if (kind === "townMaterial") requireRef(file, `${at}.materialId`, reward.materialId, materialIds, "material");
        else if (kind === "unlockShop") requireRef(file, `${at}.shopId`, reward.shopId, dayShopIds, "day shop");
        else if (kind === "allyContract" || kind === "allyUnlock") requireRef(file, `${at}.allyId`, reward.allyId, allyIds, "ally");
        else if (kind === "permanentUpgrade") requireRef(file, `${at}.upgradeId`, reward.upgradeId, permanentIds, "permanent");
        else if (kind === "loot") {
          if (typeof reward.uniqueId === "string" && reward.uniqueId) {
            const uniques = docs["items.json"]?.uniques;
            if (uniques && !uniques[reward.uniqueId]) {
              add(file, `${at}.uniqueId`, `unknown unique "${reward.uniqueId}"`);
            }
          } else {
            requireLootTable(file, `${at}.tableId`, reward);
          }
        }
      });
    };
    const DAY_FLAG_PREFIXES = ["quest_", "activity_", "scout_", "shop_", "rumour_"];
    const hasDayFlagPrefix = (flag) => DAY_FLAG_PREFIXES.some((prefix) => flag.startsWith(prefix));

    dayActivities.forEach((activity, i) => {
      const at = `activities.${i}`;
      if (activity?.adventureMapId) requireRef("day_activities.json", `${at}.adventureMapId`, activity.adventureMapId, adventureMapIds, "adventure map");
      if (activity?.defenseMapId) requireRef("day_activities.json", `${at}.defenseMapId`, activity.defenseMapId, defenseMapIds, "defense map");
      if (activity?.defenseEncounterId) requireRef("day_activities.json", `${at}.defenseEncounterId`, activity.defenseEncounterId, dayDefenseEncounterIds, "day defense encounter");
      if (activity?.routeId) requireRef("day_activities.json", `${at}.routeId`, activity.routeId, routeIds, "adventure route");
      if (activity?.rewardsProfile) requireRef("day_activities.json", `${at}.rewardsProfile`, activity.rewardsProfile, profileIds, "reward profile");
      if (activity?.setsFlagOnComplete && !hasDayFlagPrefix(activity.setsFlagOnComplete)) {
        add("day_activities.json", `${at}.setsFlagOnComplete`, `flag "${activity.setsFlagOnComplete}" needs a daytime prefix (${DAY_FLAG_PREFIXES.join(", ")})`);
      }
      checkDayRewards("day_activities.json", `${at}.rewards`, activity?.rewards);
    });

    listOf("adventure_routes.json", "routes").forEach((route, ri) => {
      (Array.isArray(route?.legs) ? route.legs : []).forEach((leg, li) => {
        const at = `routes.${ri}.legs.${li}`;
        if (leg?.adventureMapId) requireRef("adventure_routes.json", `${at}.adventureMapId`, leg.adventureMapId, adventureMapIds, "adventure map");
        const kind = leg?.travel?.kind;
        if (kind && !["cutscene", "menu", "townGate"].includes(kind)) {
          add("adventure_routes.json", `${at}.travel.kind`, `unknown travel kind "${kind}"`);
        }
      });
    });

    listOf("adventure_encounters.json", "encounters").forEach((encounter, ei) => {
      const at = `encounters.${ei}`;
      if (encounter?.adventureMapId) requireRef("adventure_encounters.json", `${at}.adventureMapId`, encounter.adventureMapId, adventureMapIds, "adventure map");
      const zones = zonesByMap.get(encounter?.adventureMapId);
      (Array.isArray(encounter?.groups) ? encounter.groups : []).forEach((group, gi) => {
        const gat = `${at}.groups.${gi}`;
        if (group?.enemyId) requireRef("adventure_encounters.json", `${gat}.enemyId`, group.enemyId, enemies, "enemy");
        const zone = group?.spawn?.zone;
        if (zone && zones && !zones.has(zone)) {
          add("adventure_encounters.json", `${gat}.spawn.zone`, `unknown spawn zone "${zone}" on map "${encounter.adventureMapId}"`);
        }
      });
      if (encounter?.objective?.bossEnemyId) requireRef("adventure_encounters.json", `${at}.objective.bossEnemyId`, encounter.objective.bossEnemyId, enemies, "enemy");
      const exitZone = encounter?.objective?.exitZone;
      if (exitZone && zones && !zones.has(exitZone)) {
        add("adventure_encounters.json", `${at}.objective.exitZone`, `unknown exit zone "${exitZone}" on map "${encounter.adventureMapId}"`);
      }
      (Array.isArray(encounter?.chests) ? encounter.chests : []).forEach((chest, ci) => {
        requireLootTable("adventure_encounters.json", `${at}.chests.${ci}.loot.tableId`, chest?.loot);
      });
      requireLootTable("adventure_encounters.json", `${at}.lootOnComplete.tableId`, encounter?.lootOnComplete);
    });

    listOf("day_reward_profiles.json", "profiles").forEach((profile, pi) => {
      (Array.isArray(profile?.bands) ? profile.bands : []).forEach((band, bi) => {
        checkDayRewards("day_reward_profiles.json", `profiles.${pi}.bands.${bi}.rewards`, band?.rewards);
      });
    });

    listOf("adventure_random_events.json", "events").forEach((event, ei) => {
      if (event?.activityId) requireRef("adventure_random_events.json", `events.${ei}.activityId`, event.activityId, dayActivityIds, "day activity");
    });

    const quests = listOf("quests.json", "quests");
    const questIds = new Set(quests.map((q) => q?.id).filter(Boolean));
    quests.forEach((quest, qi) => {
      const at = `quests.${qi}`;
      if (!quest?.expiresAfterNights && !quest?.expiresAtNight) {
        add("quests.json", at, `quest "${quest?.id}" needs expiresAfterNights or expiresAtNight`);
      }
      if (quest?.activate !== "story" && quest?.activate !== "side") {
        add("quests.json", `${at}.activate`, `quest "${quest?.id}" needs activate "story" or "side"`);
      }
      if (quest?.giver && quest.giver !== "evening_board" && !townBuildings.has(quest.giver)) {
        add("quests.json", `${at}.giver`, `unknown giver "${quest.giver}"`);
      }
      (Array.isArray(quest?.prerequisiteQuestIds) ? quest.prerequisiteQuestIds : []).forEach((id, i) => {
        requireRef("quests.json", `${at}.prerequisiteQuestIds.${i}`, id, questIds, "quest");
      });
      if (quest?.setsFlagOnComplete && !quest.setsFlagOnComplete.startsWith("quest_")) {
        add("quests.json", `${at}.setsFlagOnComplete`, `quest flag "${quest.setsFlagOnComplete}" needs the quest_ prefix`);
      }
      (Array.isArray(quest?.steps) ? quest.steps : []).forEach((step, si) => {
        const sat = `${at}.steps.${si}`;
        if (step?.activityId) requireRef("quests.json", `${sat}.activityId`, step.activityId, dayActivityIds, "day activity");
        if (step?.kind === "deliverItem") {
          if (!step.itemId) add("quests.json", `${sat}.itemId`, "deliverItem step needs itemId");
          else if (!gearIds.has(step.itemId)) add("quests.json", `${sat}.itemId`, `unknown gear id "${step.itemId}"`);
        }
        checkDayRewards("quests.json", `${sat}.rewards`, step?.rewards);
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

  return {
    validate,
    validateAll,
    affixParamKeys,
    isWholeBandParam,
    AFFIX_WHOLE_PARAMS,
    MELEE_CHASE,
    ENEMY_COMBAT_KIT_KEYS,
    ENEMY_COMBAT_ON_HIT_KITS,
    ENEMY_ATTACK_MOVEMENT_KEYS,
    ON_HIT_PLAYER_DEBUFF_KINDS,
    STRUCTURES_ROOT,
    STRUCTURES_BREACH_BOOT_KEYS: BREACH_KEYS,
    STRUCTURES_LEVEL_OPTIONAL_KEYS: LEVEL_OPTIONAL,
    STRUCTURES_TYPE_BOOT_KEYS: ["label", "w", "h", "solid", "yardLevel", "maxPerLayout", "levels"],
    GEAR_SHOP_CATEGORIES,
    ABILITY_SPECS,
    TALENT_STATS,
    DAMAGE_TYPES,
    DAMAGE_CLASSES,
    SPELL_SCHOOLS,
    PROC_KINDS,
  };
})();
