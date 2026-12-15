#!/usr/bin/env node
/**
 * One-shot generator: ilvl 23–25 armour (×4 subtypes ×5 slots), weapons, jewellery.
 * Run: node scripts/gen-ascendant-bases.mjs
 */
import fs from "node:fs";
import path from "node:path";

const itemsPath = path.join(process.cwd(), "public/data/items.json");
const data = JSON.parse(fs.readFileSync(itemsPath, "utf8"));

function arm(id, name, type, subtype, ilvl, price, mods) {
  data.bases[id] = {
    name,
    type,
    subtype,
    minItemLevel: ilvl,
    price,
    modifiers: mods,
  };
}

function melee(id, name, subtype, ilvl, price, melee) {
  data.bases[id] = {
    name,
    type: "meleeWeapon",
    subtype,
    minItemLevel: ilvl,
    price,
    melee: { style: melee.style, ...melee },
  };
}

function ranged(id, name, subtype, ilvl, price, ranged) {
  data.bases[id] = {
    name,
    type: "rangedWeapon",
    subtype,
    minItemLevel: ilvl,
    price,
    ranged,
  };
}

// —— Plate 23 / 24 / 25 ——
const plate = [
  [
    23,
    [
      [
        "judicator_crown",
        "Judicator Crown",
        "helm",
        410,
        [
          { stat: "armour", value: 36 },
          { stat: "maxHp", value: 52 },
          { stat: "flatDamageReduction", value: 2 },
        ],
      ],
      [
        "cataclysm_cuirass",
        "Cataclysm Cuirass",
        "chest",
        485,
        [
          { stat: "armour", value: 51 },
          { stat: "maxHp", value: 66 },
          { stat: "flatDamageReduction", value: 2 },
        ],
      ],
      [
        "judicator_gauntlets",
        "Judicator Gauntlets",
        "hands",
        365,
        [
          { stat: "armour", value: 20 },
          { stat: "meleeDamage", value: 9 },
          { stat: "rangedDamage", value: 7 },
        ],
      ],
      [
        "judicator_greaves",
        "Judicator Greaves",
        "legs",
        375,
        [
          { stat: "armour", value: 27 },
          { stat: "maxHp", value: 36 },
          { stat: "flatDamageReduction", value: 2 },
        ],
      ],
      [
        "judicator_sabatons",
        "Judicator Sabatons",
        "boots",
        345,
        [
          { stat: "armour", value: 16 },
          { stat: "maxHp", value: 18 },
          { stat: "moveSpeedPct", value: 7 },
        ],
      ],
    ],
  ],
  [
    24,
    [
      [
        "annihilator_crown",
        "Annihilator Crown",
        "helm",
        440,
        [
          { stat: "armour", value: 38 },
          { stat: "maxHp", value: 56 },
          { stat: "flatDamageReduction", value: 3 },
        ],
      ],
      [
        "annihilator_plate",
        "Annihilator Plate",
        "chest",
        520,
        [
          { stat: "armour", value: 54 },
          { stat: "maxHp", value: 70 },
          { stat: "flatDamageReduction", value: 2 },
        ],
      ],
      [
        "annihilator_gauntlets",
        "Annihilator Gauntlets",
        "hands",
        395,
        [
          { stat: "armour", value: 21 },
          { stat: "meleeDamage", value: 9 },
          { stat: "rangedDamage", value: 7 },
        ],
      ],
      [
        "annihilator_greaves",
        "Annihilator Greaves",
        "legs",
        405,
        [
          { stat: "armour", value: 29 },
          { stat: "maxHp", value: 40 },
          { stat: "flatDamageReduction", value: 3 },
        ],
      ],
      [
        "annihilator_sabatons",
        "Annihilator Sabatons",
        "boots",
        375,
        [
          { stat: "armour", value: 17 },
          { stat: "maxHp", value: 20 },
          { stat: "moveSpeedPct", value: 7 },
          { stat: "flatDamageReduction", value: 2 },
        ],
      ],
    ],
  ],
  [
    25,
    [
      [
        "last_bastion_crown",
        "Last Bastion Crown",
        "helm",
        475,
        [
          { stat: "armour", value: 40 },
          { stat: "maxHp", value: 62 },
          { stat: "flatDamageReduction", value: 3 },
        ],
      ],
      [
        "last_bastion_plate",
        "Last Bastion Plate",
        "chest",
        565,
        [
          { stat: "armour", value: 57 },
          { stat: "maxHp", value: 76 },
          { stat: "flatDamageReduction", value: 3 },
        ],
      ],
      [
        "last_bastion_gauntlets",
        "Last Bastion Gauntlets",
        "hands",
        425,
        [
          { stat: "armour", value: 22 },
          { stat: "meleeDamage", value: 10 },
          { stat: "rangedDamage", value: 8 },
        ],
      ],
      [
        "last_bastion_greaves",
        "Last Bastion Greaves",
        "legs",
        435,
        [
          { stat: "armour", value: 31 },
          { stat: "maxHp", value: 44 },
          { stat: "flatDamageReduction", value: 3 },
        ],
      ],
      [
        "last_bastion_sabatons",
        "Last Bastion Sabatons",
        "boots",
        405,
        [
          { stat: "armour", value: 18 },
          { stat: "maxHp", value: 22 },
          { stat: "moveSpeedPct", value: 7 },
          { stat: "flatDamageReduction", value: 2 },
        ],
      ],
    ],
  ],
];
for (const [ilvl, rows] of plate) {
  for (const [id, name, slot, price, mods] of rows) {
    arm(id, name, slot, "plate", ilvl, price, mods);
  }
}

// —— Mail ——
const mail = [
  [23, "skyforge", 405, 475, 380, 355, 350],
  [24, "rift", 435, 510, 410, 385, 380],
  [25, "stormheart", 475, 555, 445, 420, 415],
];
const mailHelmSpell = { 23: 14, 24: 16, 25: 18 };
for (const [ilvl, prefix, helmP, chestP, handsP, legsP, bootsP] of mail) {
  arm(
    `${prefix}_coif`,
    `${prefix === "skyforge" ? "Skyforge" : prefix === "rift" ? "Rift" : "Stormheart"} Coif`,
    "helm",
    "mail",
    ilvl,
    helmP,
    [
      { stat: "armour", value: 18 + (ilvl - 22) * 2 },
      { stat: "maxHp", value: 30 + (ilvl - 22) * 4 },
      { stat: "spellPowerPct", value: mailHelmSpell[ilvl] },
    ],
  );
  arm(
    `${prefix}_hauberk`,
    `${prefix === "skyforge" ? "Skyforge" : prefix === "rift" ? "Rift" : "Stormheart"} Hauberk`,
    "chest",
    "mail",
    ilvl,
    chestP,
    [
      { stat: "armour", value: 31 + (ilvl - 22) * 2 },
      { stat: "maxHp", value: 42 + (ilvl - 22) * 4 },
    ],
  );
  arm(
    `${prefix}_vambraces`,
    `${prefix === "skyforge" ? "Skyforge" : prefix === "rift" ? "Rift" : "Stormheart"} Vambraces`,
    "hands",
    "mail",
    ilvl,
    handsP,
    [
      { stat: "armour", value: 14 + (ilvl - 22) },
      { stat: "meleeDamage", value: 6 + (ilvl - 22) },
      { stat: "maxHp", value: 14 + (ilvl - 22) * 2 },
    ],
  );
  arm(
    `${prefix}_chausses`,
    `${prefix === "skyforge" ? "Skyforge" : prefix === "rift" ? "Rift" : "Stormheart"} Chausses`,
    "legs",
    "mail",
    ilvl,
    legsP,
    [
      { stat: "armour", value: 20 + (ilvl - 22) * 2 },
      { stat: "maxHp", value: 32 + (ilvl - 22) * 4 },
    ],
  );
  arm(
    `${prefix}_treads`,
    `${prefix === "skyforge" ? "Skyforge" : prefix === "rift" ? "Rift" : "Stormheart"} Treads`,
    "boots",
    "mail",
    ilvl,
    bootsP,
    [
      { stat: "armour", value: 11 + (ilvl - 22) },
      { stat: "maxHp", value: 20 + (ilvl - 22) * 2 },
      { stat: "moveSpeedPct", value: 8 + (ilvl - 22) },
    ],
  );
}

// —— Leather ——
const leaNames = { 23: "tempest", 24: "mistwalker", 25: "wind_sovereign" };
const leaLabel = {
  tempest: "Tempest",
  mistwalker: "Mistwalker",
  wind_sovereign: "Wind Sovereign",
};
for (const ilvl of [23, 24, 25]) {
  const p = leaNames[ilvl];
  const L = leaLabel[p];
  const d = ilvl - 22;
  arm(`${p}_mask`, `${L} Mask`, "helm", "leather", ilvl, 320 + d * 30, [
    { stat: "armour", value: 10 + d },
    { stat: "moveSpeedPct", value: 15 + d },
    { stat: "critChancePct", value: 7 + d },
  ]);
  arm(`${p}_jerkin`, `${L} Jerkin`, "chest", "leather", ilvl, 340 + d * 35, [
    { stat: "armour", value: 19 + d },
    { stat: "moveSpeedPct", value: 13 + d },
    { stat: "maxHp", value: 12 + d * 2 },
  ]);
  arm(`${p}_gloves`, `${L} Gloves`, "hands", "leather", ilvl, 300 + d * 30, [
    { stat: "armour", value: 8 + d },
    { stat: "moveSpeedPct", value: 6 + d },
    { stat: "meleeDamage", value: 5 + d },
  ]);
  arm(`${p}_leggings`, `${L} Leggings`, "legs", "leather", ilvl, 310 + d * 30, [
    { stat: "armour", value: 9 + d },
    { stat: "moveSpeedPct", value: 9 + d },
  ]);
  arm(`${p}_boots`, `${L} Boots`, "boots", "leather", ilvl, 328 + d * 35, [
    { stat: "armour", value: 12 + d },
    { stat: "moveSpeedPct", value: 16 + d },
  ]);
}

// —— Cloth ——
const clothNames = { 23: "eventide", 24: "planeweaver", 25: "archon" };
const clothLabel = {
  eventide: "Eventide",
  planeweaver: "Planeweaver",
  archon: "Archon",
};
for (const ilvl of [23, 24, 25]) {
  const p = clothNames[ilvl];
  const L = clothLabel[p];
  const d = ilvl - 22;
  arm(`${p}_circlet`, `${L} Circlet`, "helm", "cloth", ilvl, 340 + d * 35, [
    { stat: "armour", value: 7 + d },
    { stat: "spellPowerPct", value: 26 + d * 2 },
    { stat: "moveSpeedPct", value: 9 + d },
  ]);
  arm(`${p}_robes`, `${L} Robes`, "chest", "cloth", ilvl, 395 + d * 40, [
    { stat: "armour", value: 20 + d },
    { stat: "maxHp", value: 24 + d * 2 },
    { stat: "spellPowerPct", value: 22 + d * 2 },
    { stat: "moveSpeedPct", value: 9 + d },
  ]);
  arm(`${p}_gloves`, `${L} Gloves`, "hands", "cloth", ilvl, 295 + d * 30, [
    { stat: "armour", value: 7 + d },
    { stat: "spellPowerPct", value: 24 + d * 2 },
  ]);
  arm(`${p}_leggings`, `${L} Leggings`, "legs", "cloth", ilvl, 315 + d * 35, [
    { stat: "armour", value: 8 + d },
    { stat: "spellPowerPct", value: 22 + d * 2 },
    { stat: "moveSpeedPct", value: 9 + d },
  ]);
  arm(`${p}_slippers`, `${L} Slippers`, "boots", "cloth", ilvl, 305 + d * 30, [
    { stat: "armour", value: 7 + d },
    { stat: "spellPowerPct", value: 20 + d * 2 },
    { stat: "moveSpeedPct", value: 11 + d },
  ]);
}

// —— Weapon capstones ——
melee("sovereign_blade", "Sovereign Blade", "sword", 25, 560, {
  style: "sword",
  damage: 58,
  windupMs: 118,
  activeMs: 120,
  recoveryMs: 245,
  rangeWu: 106,
  arcDeg: 132,
  knockbackWu: 305,
});
melee("cataclysm_war_axe", "Cataclysm War Axe", "axe", 25, 555, {
  style: "axe",
  damage: 62,
  windupMs: 138,
  activeMs: 130,
  recoveryMs: 310,
  rangeWu: 105,
  arcDeg: 170,
  knockbackWu: 400,
});
melee("sky_piercer", "Sky Piercer", "spear", 25, 545, {
  style: "spear",
  damage: 58,
  windupMs: 106,
  activeMs: 118,
  recoveryMs: 280,
  rangeWu: 138,
  arcDeg: 110,
  knockbackWu: 270,
});
melee("cataclysm_greatsword", "Cataclysm Greatsword", "greatsword", 25, 565, {
  style: "sword",
  damage: 85,
  windupMs: 198,
  activeMs: 122,
  recoveryMs: 322,
  rangeWu: 117,
  arcDeg: 158,
  knockbackWu: 410,
});
melee("cataclysm_maul", "Cataclysm Maul", "hammer", 25, 570, {
  style: "hammer",
  damage: 98,
  windupMs: 288,
  activeMs: 142,
  recoveryMs: 448,
  rangeWu: 102,
  arcDeg: 158,
  knockbackWu: 540,
});
ranged("horizon_bow", "Horizon Bow", "bow", 25, 555, {
  style: "bow",
  damage: 44,
  windupMs: 118,
  activeMs: 50,
  recoveryMs: 325,
  rangeWu: 510,
  projectileSpeedWu: 720,
  knockbackWu: 115,
  projectile: "stoneThrow",
  projectileTint: "#e7c98f",
});
ranged("fortress_ballista", "Fortress Ballista", "crossbow", 25, 575, {
  style: "crossbow",
  damage: 92,
  windupMs: 225,
  activeMs: 50,
  recoveryMs: 710,
  rangeWu: 500,
  projectileSpeedWu: 880,
  knockbackWu: 285,
  projectile: "stoneThrow",
  projectileTint: "#9ca3af",
});
ranged("sky_javelins", "Sky Javelins", "javelin", 23, 480, {
  style: "javelin",
  damage: 48,
  windupMs: 145,
  activeMs: 50,
  recoveryMs: 470,
  rangeWu: 340,
  projectileSpeedWu: 420,
  knockbackWu: 265,
  projectile: "stoneThrow",
  projectileTint: "#a16207",
});
ranged("storm_javelins", "Storm Javelins", "javelin", 25, 530, {
  style: "javelin",
  damage: 55,
  windupMs: 140,
  activeMs: 50,
  recoveryMs: 455,
  rangeWu: 355,
  projectileSpeedWu: 440,
  knockbackWu: 280,
  projectile: "stoneThrow",
  projectileTint: "#a16207",
});
ranged("storm_sling", "Storm Sling", "sling", 23, 420, {
  style: "sling",
  damage: 26,
  windupMs: 92,
  activeMs: 50,
  recoveryMs: 335,
  rangeWu: 380,
  projectileSpeedWu: 480,
  knockbackWu: 140,
  projectile: "stoneThrow",
});
ranged("cataclysm_sling", "Cataclysm Sling", "sling", 25, 465, {
  style: "sling",
  damage: 30,
  windupMs: 88,
  activeMs: 50,
  recoveryMs: 320,
  rangeWu: 400,
  projectileSpeedWu: 500,
  knockbackWu: 155,
  projectile: "stoneThrow",
});

// —— Jewellery ——
data.bases.eclipse_band = {
  name: "Eclipse Band",
  type: "ring",
  minItemLevel: 23,
  price: 380,
  modifiers: [
    { stat: "critChancePct", value: 6 },
    { stat: "spellPowerPct", value: 8 },
    { stat: "damagePct", value: 6 },
  ],
};
data.bases.crown_sigil = {
  name: "Crown Sigil",
  type: "ring",
  minItemLevel: 25,
  price: 480,
  modifiers: [
    { stat: "damagePct", value: 14 },
    { stat: "maxHp", value: 16 },
    { stat: "critDamagePct", value: 24 },
  ],
};
data.bases.void_idol = {
  name: "Void Idol",
  type: "trinket",
  minItemLevel: 24,
  price: 420,
  modifiers: [
    { stat: "spellPowerPct", value: 16 },
    { stat: "elementDamagePct", element: "shadow", value: 18 },
  ],
};
data.bases.tempest_relic = {
  name: "Tempest Relic",
  type: "trinket",
  minItemLevel: 25,
  price: 495,
  modifiers: [
    { stat: "spellPowerPct", value: 20 },
    { stat: "damagePct", value: 10 },
    { stat: "elementDamagePct", element: "lightning", value: 12 },
  ],
};

fs.writeFileSync(itemsPath, `${JSON.stringify(data, null, 2)}\n`);
console.log("Updated bases in", itemsPath);
