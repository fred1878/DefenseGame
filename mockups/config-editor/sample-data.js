// Snapshot of public/data/*.json for the config-editor mockup (read-only).
// Generated from the repo's data at mockup time; the mockup never writes files.
window.CONFIG_MOCK = {
  "counts": {
    "enemies": 36,
    "bases": 50,
    "affixes": 66,
    "uniques": 78,
    "traits": 13,
    "waves": 20,
    "talents": 127,
    "spells": 23,
    "consumables": 5,
    "structures": 6,
    "town": 10,
    "maps": 1
  },
  "data": {
    "enemies": {
      "grunt": {
        "hp": 55,
        "speedWu": 77,
        "damage": 8,
        "damageType": "impact",
        "behavior": "meleeChaser",
        "textureKey": "enemy_grunt",
        "placeholderArt": true,
        "displayName": "Grunt",
        "breachDetourCells": 30,
        "combat": {
          "wall": {
            "damage": 6,
            "triggerRangeWu": 48,
            "hitRangeWu": 40
          },
          "melee": {
            "critChancePct": 10,
            "critDamagePct": 50,
            "triggerRangeWu": 72,
            "rangeWu": 68,
            "meleeChaseStandoffWu": 5,
            "arcDeg": 70,
            "windupMs": 160,
            "activeMs": 150,
            "recoveryMs": 300,
            "cooldownMs": 350,
            "fxStartMs": 160,
            "fxDurationMs": 417,
            "fxRecycleOnDeath": false,
            "fxSurvivesStun": false,
            "vfxDisplayW": 112,
            "vfxDisplayH": 112,
            "vfxOffsetWu": 26,
            "attackMovement": {
              "windupMul": 0,
              "activeMul": 0,
              "recoveryMul": 0
            }
          }
        },
        "weight": 100,
        "challengeRating": 10,
        "bodyRadiusWu": 24
      },
      "grunt_t2": {
        "hp": 75,
        "speedWu": 86,
        "damage": 14,
        "damageType": "impact",
        "behavior": "meleeChaser",
        "textureKey": "enemy_grunt_t2",
        "placeholderArt": true,
        "displayName": "Grunt Veteran",
        "breachDetourCells": 30,
        "combat": {
          "wall": {
            "damage": 7,
            "triggerRangeWu": 48,
            "hitRangeWu": 40
          },
          "melee": {
            "triggerRangeWu": 72,
            "rangeWu": 68,
            "meleeChaseStandoffWu": 5,
            "arcDeg": 78,
            "windupMs": 140,
            "activeMs": 150,
            "recoveryMs": 270,
            "cooldownMs": 330,
            "fxStartMs": 160,
            "fxDurationMs": 417,
            "fxRecycleOnDeath": false,
            "fxSurvivesStun": false,
            "vfxDisplayW": 112,
            "vfxDisplayH": 112,
            "vfxOffsetWu": 26,
            "attackMovement": {
              "windupMul": 0,
              "activeMul": 0,
              "recoveryMul": 0
            },
            "critChancePct": 10,
            "critDamagePct": 50
          }
        },
        "weight": 110,
        "challengeRating": 16,
        "bodyRadiusWu": 24
      },
      "skirmisher": {
        "hp": 34,
        "speedWu": 119,
        "damage": 7,
        "damageType": "impact",
        "behavior": "meleeChaser",
        "textureKey": "enemy_skirmisher",
        "placeholderArt": true,
        "displayName": "Skirmisher",
        "breachDetourCells": 40,
        "combat": {
          "wall": {
            "damage": 4,
            "triggerRangeWu": 38,
            "hitRangeWu": 30
          },
          "melee": {
            "critChancePct": 0,
            "critDamagePct": 0,
            "triggerRangeWu": 60,
            "rangeWu": 53,
            "meleeChaseStandoffWu": 2,
            "arcDeg": 30,
            "windupMs": 150,
            "activeMs": 80,
            "recoveryMs": 120,
            "cooldownMs": 180,
            "fxStartMs": 100,
            "fxDurationMs": 200,
            "fxRecycleOnDeath": true,
            "fxSurvivesStun": false,
            "vfxDisplayW": 78,
            "vfxDisplayH": 28,
            "vfxOffsetWu": 26,
            "attackMovement": {
              "windupMul": 0,
              "activeMul": 0,
              "recoveryMul": 0
            }
          }
        },
        "weight": 70,
        "challengeRating": 10,
        "bodyRadiusWu": 27
      },
      "sentry_archer": {
        "hp": 24,
        "speedWu": 40,
        "damage": 10,
        "damageType": "impact",
        "behavior": "stationaryRanged",
        "textureKey": "enemy_sentry_archer",
        "placeholderArt": true,
        "displayName": "Sentry Archer",
        "breachDetourCells": 60,
        "combat": {
          "wall": {
            "damage": 5,
            "triggerRangeWu": 40,
            "hitRangeWu": 32
          },
          "stationaryRanged": {
            "critChancePct": 0,
            "critDamagePct": 0,
            "damage": 10,
            "preferredRangeWu": 210,
            "attackTriggerRangeWu": 290,
            "kiteBandSlackWu": 22,
            "windupMs": 540,
            "activeMs": 70,
            "recoveryMs": 500,
            "cooldownMs": 1500,
            "projectileSpeedWu": 500,
            "projectileMaxTravelWu": 490,
            "attackMovement": {
              "windupMul": 0,
              "activeMul": 0,
              "recoveryMul": 0.2
            }
          }
        },
        "weight": 100,
        "challengeRating": 12,
        "bodyRadiusWu": 20
      },
      "arrow_rain_archer": {
        "hp": 40,
        "speedWu": 48,
        "damage": 4,
        "damageType": "impact",
        "behavior": "arrowRainArcher",
        "textureKey": "enemy_arrow_rain_archer",
        "placeholderArt": true,
        "displayName": "Arrow Rain Archer",
        "breachDetourCells": 60,
        "combat": {
          "wall": {
            "damage": 6,
            "triggerRangeWu": 42,
            "hitRangeWu": 34
          },
          "arrowRain": {
            "critChancePct": 0,
            "critDamagePct": 0,
            "damage": 4,
            "preferredRangeWu": 150,
            "attackTriggerRangeWu": 200,
            "kiteBandSlackWu": 24,
            "windupMs": 900,
            "activeMs": 1300,
            "recoveryMs": 520,
            "cooldownMs": 2100,
            "zoneRadiusWu": 72,
            "tickIntervalMs": 300,
            "tickDamageScale": 0.55,
            "maxTicks": 4,
            "attackMovement": {
              "windupMul": 0,
              "activeMul": 0,
              "recoveryMul": 0
            }
          }
        },
        "weight": 80,
        "challengeRating": 15,
        "bodyRadiusWu": 25
      },
      "bruiser": {
        "hp": 299,
        "speedWu": 49,
        "damage": 14,
        "damageType": "impact",
        "behavior": "bruiser",
        "textureKey": "enemy_bruiser",
        "placeholderArt": true,
        "displayName": "Bruiser",
        "breachDetourCells": 20,
        "combat": {
          "wall": {
            "damage": 8,
            "triggerRangeWu": 52,
            "hitRangeWu": 44
          },
          "melee": {
            "critChancePct": 20,
            "critDamagePct": 50,
            "triggerRangeWu": 90,
            "rangeWu": 84,
            "meleeChaseStandoffWu": 5,
            "arcDeg": 100,
            "windupMs": 480,
            "activeMs": 130,
            "recoveryMs": 600,
            "cooldownMs": 520,
            "fxStartMs": 480,
            "fxDurationMs": 667,
            "fxRecycleOnDeath": false,
            "fxSurvivesStun": false,
            "vfxDisplayW": 72,
            "vfxDisplayH": 58,
            "vfxOffsetWu": 27,
            "attackMovement": {
              "windupMul": 0.5,
              "activeMul": 0.5,
              "recoveryMul": 0.5
            }
          }
        },
        "weight": 170,
        "challengeRating": 26,
        "bodyRadiusWu": 28
      },
      "slow_siege": {
        "hp": 92,
        "speedWu": 27,
        "damage": 14,
        "damageType": "impact",
        "behavior": "wallSiege",
        "textureKey": "enemy_slow_siege",
        "placeholderArt": true,
        "displayName": "Slow Siege",
        "breachDetourCells": 6,
        "structureDamageMul": 6,
        "combat": {
          "wall": {
            "damage": 12,
            "triggerRangeWu": 58,
            "hitRangeWu": 48
          },
          "melee": {
            "critChancePct": 0,
            "critDamagePct": 0,
            "triggerRangeWu": 60,
            "rangeWu": 46,
            "meleeChaseStandoffWu": 2,
            "arcDeg": 64,
            "windupMs": 300,
            "activeMs": 140,
            "recoveryMs": 620,
            "cooldownMs": 480,
            "fxStartMs": 133,
            "fxDurationMs": 667,
            "fxRecycleOnDeath": true,
            "fxSurvivesStun": false,
            "vfxDisplayW": 50,
            "vfxDisplayH": 34,
            "vfxOffsetWu": 16,
            "attackMovement": {
              "windupMul": 0,
              "activeMul": 0,
              "recoveryMul": 0.1
            }
          },
          "wallSiege": {
            "playerAggroRadiusWu": 90
          }
        },
        "weight": 300,
        "challengeRating": 11,
        "bodyRadiusWu": 25
      },
      "charger_t2": {
        "hp": 105,
        "speedWu": 92,
        "damage": 14,
        "damageType": "impact",
        "behavior": "charger",
        "textureKey": "enemy_charger_t2",
        "placeholderArt": true,
        "displayName": "Charger Ravager",
        "breachDetourCells": 14,
        "combat": {
          "wall": {
            "damage": 8,
            "triggerRangeWu": 46,
            "hitRangeWu": 38
          },
          "melee": {
            "triggerRangeWu": 80,
            "rangeWu": 75,
            "meleeChaseStandoffWu": 2,
            "arcDeg": 92,
            "windupMs": 300,
            "activeMs": 100,
            "recoveryMs": 520,
            "cooldownMs": 380,
            "fxStartMs": 193,
            "fxDurationMs": 667,
            "fxRecycleOnDeath": true,
            "fxSurvivesStun": false,
            "vfxDisplayW": 120,
            "vfxDisplayH": 72,
            "vfxOffsetWu": 40,
            "attackMovement": {
              "windupMul": 0,
              "activeMul": 0,
              "recoveryMul": 0
            },
            "critChancePct": 0,
            "critDamagePct": 0
          },
          "charger": {
            "chargeDamage": 30,
            "dashMinRangeWu": 120,
            "dashTriggerRangeWu": 280,
            "dashWindupMs": 360,
            "dashDurationMs": 2000,
            "dashSpeedMul": 3.4,
            "dashCooldownMs": 2600,
            "dashOvershootRangeWu": 100,
            "critChancePct": 0,
            "critDamagePct": 0
          }
        },
        "weight": 135,
        "challengeRating": 24,
        "bodyRadiusWu": 24
      },
      "lobber_t2": {
        "hp": 38,
        "speedWu": 46,
        "damage": 9,
        "damageType": "impact",
        "behavior": "lobber",
        "textureKey": "enemy_lobber_t2",
        "placeholderArt": true,
        "displayName": "Lobber Mortar",
        "breachDetourCells": 55,
        "combat": {
          "wall": {
            "damage": 7,
            "triggerRangeWu": 42,
            "hitRangeWu": 34
          },
          "lobber": {
            "damage": 14,
            "preferredRangeWu": 210,
            "attackTriggerRangeWu": 235,
            "kiteBandSlackWu": 22,
            "windupMs": 1150,
            "activeMs": 140,
            "recoveryMs": 600,
            "cooldownMs": 2300,
            "projectileSpeedWu": 180,
            "blastRadiusWu": 105,
            "blastDamageScale": 0.92,
            "impactVfxBlastMul": 3,
            "attackMovement": {
              "windupMul": 0,
              "activeMul": 0,
              "recoveryMul": 0
            },
            "attackCreepSpeedMul": 0,
            "critChancePct": 40,
            "critDamagePct": 50
          }
        },
        "weight": 120,
        "challengeRating": 18,
        "bodyRadiusWu": 15
      },
      "ward": {
        "hp": 94,
        "speedWu": 49,
        "damage": 12,
        "damageType": "impact",
        "behavior": "ward",
        "textureKey": "enemy_ward",
        "placeholderArt": true,
        "displayName": "Ward",
        "breachDetourCells": 45,
        "combat": {
          "wall": {
            "damage": 5,
            "triggerRangeWu": 42,
            "hitRangeWu": 34
          },
          "melee": {
            "critChancePct": 0,
            "critDamagePct": 0,
            "triggerRangeWu": 65,
            "rangeWu": 60,
            "meleeChaseStandoffWu": 2,
            "arcDeg": 68,
            "windupMs": 400,
            "activeMs": 110,
            "recoveryMs": 900,
            "cooldownMs": 360,
            "fxStartMs": 317,
            "fxDurationMs": 1084,
            "fxRecycleOnDeath": true,
            "fxSurvivesStun": false,
            "vfxDisplayW": 44,
            "vfxDisplayH": 32,
            "vfxOffsetWu": 16,
            "attackMovement": {
              "windupMul": 0,
              "activeMul": 0,
              "recoveryMul": 0
            }
          },
          "ward": {
            "protectRadiusWu": 230,
            "screenOffsetWu": 80,
            "playerAggroRadiusWu": 110,
            "postHoldRadiusWu": 22,
            "postHoldExitRadiusWu": 34,
            "postBreakMoveWu": 44,
            "postGraceMs": 1600,
            "postFacingSlackDeg": 14
          }
        },
        "weight": 300,
        "challengeRating": 12,
        "bodyRadiusWu": 27
      },
      "reaver": {
        "hp": 70,
        "speedWu": 107,
        "damage": 12,
        "damageType": "impact",
        "behavior": "rangedHybrid",
        "textureKey": "enemy_reaver",
        "placeholderArt": true,
        "displayName": "Reaver",
        "breachDetourCells": 70,
        "combat": {
          "wall": {
            "damage": 5,
            "triggerRangeWu": 40,
            "hitRangeWu": 32
          },
          "melee": {
            "critChancePct": 25,
            "critDamagePct": 50,
            "triggerRangeWu": 84,
            "rangeWu": 76,
            "meleeChaseStandoffWu": 2,
            "arcDeg": 72,
            "windupMs": 100,
            "activeMs": 100,
            "recoveryMs": 50,
            "cooldownMs": 200,
            "fxStartMs": 17,
            "fxDurationMs": 500,
            "fxRecycleOnDeath": false,
            "fxSurvivesStun": true,
            "vfxDisplayW": 52,
            "vfxDisplayH": 50,
            "vfxOffsetWu": 10,
            "attackMovement": {
              "windupMul": 0,
              "activeMul": 0,
              "recoveryMul": 0
            }
          },
          "stationaryRanged": {
            "critChancePct": 25,
            "critDamagePct": 50,
            "damage": 10,
            "preferredRangeWu": 180,
            "attackTriggerRangeWu": 220,
            "kiteBandSlackWu": 22,
            "windupMs": 200,
            "activeMs": 70,
            "recoveryMs": 300,
            "cooldownMs": 600,
            "projectileSpeedWu": 360,
            "projectileMaxTravelWu": 250,
            "attackMovement": {
              "windupMul": 0,
              "activeMul": 0,
              "recoveryMul": 0
            }
          },
          "hybrid": {
            "closeMeleeRadiusWu": 84,
            "preferredRangeWu": 180,
            "maxMeleeSwings": 3,
            "retreatRangeSlackWu": 18
          }
        },
        "weight": 80,
        "challengeRating": 30,
        "bodyRadiusWu": 14
      },
      "javelineer": {
        "hp": 26,
        "speedWu": 93,
        "damage": 11,
        "damageType": "impact",
        "behavior": "javelineer",
        "textureKey": "enemy_javelineer",
        "placeholderArt": true,
        "displayName": "Javelineer",
        "breachDetourCells": 50,
        "combat": {
          "wall": {
            "damage": 6,
            "triggerRangeWu": 46,
            "hitRangeWu": 38
          },
          "javelineer": {
            "critChancePct": 0,
            "critDamagePct": 0,
            "damage": 9,
            "minRangeWu": 80,
            "maxRangeWu": 289,
            "kiteBandSlackWu": 28,
            "strafeSpeedMul": 0.85,
            "orbitFlipMs": 880,
            "windupMs": 340,
            "activeMs": 120,
            "recoveryMs": 420,
            "cooldownMs": 1100,
            "projectileSpeedWu": 340,
            "projectileMaxTravelWu": 350,
            "attackMovement": {
              "windupMul": 0,
              "activeMul": 0,
              "recoveryMul": 0
            }
          }
        },
        "weight": 80,
        "challengeRating": 19,
        "bodyRadiusWu": 16
      }
    },
    "items": {
      "armour": {
        "halfReductionAt": 60,
        "maxReductionPct": 75
      },
      "itemLevelPriceStepPct": 8,
      "subtypes": {
        "sword": {
          "label": "Sword",
          "slot": "meleeWeapon",
          "family": "blade",
          "tags": [
            "fast",
            "crit"
          ],
          "damageType": "slashing",
          "implicit": {
            "stat": "critChancePct",
            "min": 1,
            "max": 3
          }
        },
        "axe": {
          "label": "Axe",
          "slot": "meleeWeapon",
          "family": "blade",
          "tags": [
            "heavy",
            "cleave"
          ],
          "damageType": "slashing",
          "implicit": {
            "stat": "damagePct",
            "min": 2,
            "max": 4
          }
        },
        "spear": {
          "label": "Spear",
          "slot": "meleeWeapon",
          "family": "polearm",
          "tags": [
            "reach"
          ],
          "damageType": "piercing",
          "implicit": {
            "stat": "meleeRangePct",
            "min": 4,
            "max": 8
          }
        },
        "hammer": {
          "label": "Hammer",
          "slot": "meleeWeapon",
          "family": "blunt",
          "tags": [
            "heavy",
            "stagger"
          ],
          "damageType": "bludgeoning",
          "implicit": {
            "stat": "knockbackPct",
            "min": 8,
            "max": 15
          }
        },
        "dagger": {
          "label": "Dagger",
          "slot": "meleeWeapon",
          "family": "blade",
          "tags": [
            "fast",
            "backstab"
          ],
          "damageType": "piercing",
          "implicit": {
            "stat": "critDamagePct",
            "min": 5,
            "max": 10
          }
        },
        "greatsword": {
          "label": "Greatsword",
          "slot": "meleeWeapon",
          "family": "blade",
          "tags": [
            "heavy",
            "cleave"
          ],
          "damageType": "slashing",
          "implicit": {
            "stat": "damagePct",
            "min": 3,
            "max": 5
          }
        },
        "bow": {
          "label": "Bow",
          "slot": "rangedWeapon",
          "family": "bow",
          "tags": [
            "hunter"
          ],
          "damageType": "piercing",
          "implicit": {
            "stat": "projectileSpeedPct",
            "min": 6,
            "max": 10
          }
        },
        "crossbow": {
          "label": "Crossbow",
          "slot": "rangedWeapon",
          "family": "bow",
          "tags": [
            "siege"
          ],
          "damageType": "piercing",
          "implicit": {
            "stat": "critDamagePct",
            "min": 10,
            "max": 18
          }
        },
        "javelin": {
          "label": "Javelin",
          "slot": "rangedWeapon",
          "family": "thrown",
          "tags": [
            "skirmish"
          ],
          "damageType": "piercing",
          "implicit": {
            "stat": "knockbackPct",
            "min": 10,
            "max": 18
          }
        },
        "sling": {
          "label": "Sling",
          "slot": "rangedWeapon",
          "family": "thrown",
          "tags": [
            "starter"
          ],
          "damageType": "bludgeoning",
          "implicit": {
            "stat": "attackSpeedPct",
            "min": 3,
            "max": 5
          }
        },
        "cloth": {
          "label": "Cloth",
          "slot": "armour",
          "family": "light",
          "tags": [
            "light"
          ],
          "implicit": {
            "stat": "moveSpeedPct",
            "min": 1,
            "max": 3
          }
        },
        "leather": {
          "label": "Leather",
          "slot": "armour",
          "family": "light",
          "tags": [
            "light"
          ],
          "implicit": {
            "stat": "moveSpeedPct",
            "min": 1,
            "max": 2
          }
        },
        "mail": {
          "label": "Mail",
          "slot": "armour",
          "family": "medium",
          "tags": [
            "medium"
          ],
          "implicit": {
            "stat": "maxHp",
            "min": 3,
            "max": 6
          }
        },
        "plate": {
          "label": "Plate",
          "slot": "armour",
          "family": "heavy",
          "tags": [
            "heavy"
          ],
          "implicit": {
            "stat": "flatDamageReduction",
            "min": 1,
            "max": 2
          }
        }
      },
      "families": {
        "frost": {
          "label": "Frostbound",
          "bonuses": [
            {
              "pieces": 2,
              "label": "+8% frost damage",
              "modifiers": [
                {
                  "stat": "elementDamagePct",
                  "element": "frost",
                  "value": 8
                }
              ]
            },
            {
              "pieces": 3,
              "label": "a hit is ignored every 6s",
              "mechanics": [
                {
                  "kind": "aegis",
                  "cooldownMs": 6000,
                  "charges": 1
                }
              ]
            }
          ]
        },
        "embers": {
          "label": "Emberwake",
          "bonuses": [
            {
              "pieces": 2,
              "label": "+8% fire damage",
              "modifiers": [
                {
                  "stat": "elementDamagePct",
                  "element": "fire",
                  "value": 8
                }
              ]
            },
            {
              "pieces": 3,
              "label": "attackers take 5 damage",
              "mechanics": [
                {
                  "kind": "thorns",
                  "flat": 5
                }
              ]
            }
          ]
        }
      },
      "generation": {
        "maxAffixesPerPosition": 3,
        "outdatedBaseStartLevels": 4,
        "outdatedBaseEndLevels": 8,
        "outdatedBaseStartWeight": 0.5,
        "traitChanceByRarity": {
          "magic": 2,
          "rare": 4,
          "epic": 10
        },
        "pools": {
          "mechanic": {
            "weightMulByRarity": {
              "magic": 0.5,
              "rare": 1,
              "epic": 1.3
            },
            "maxPerItemByRarity": {
              "magic": 1,
              "rare": 1,
              "epic": 1
            }
          }
        }
      },
      "uniqueChanceByRarity": {
        "magic": 20,
        "rare": 30,
        "epic": 45,
        "legendary": 100
      },
      "uniqueChanceBySource": {
        "loot": 0,
        "trader": 30,
        "blacksmith": -50
      },
      "statCaps": {
        "spellCooldownPct": 99,
        "critChancePct": 100,
        "windupPct": 40,
        "recoveryPct": 40
      },
      "rarities": {
        "common": {
          "label": "Common",
          "color": "#d4d4d8",
          "minAffixes": 0,
          "maxAffixes": 0,
          "priceMul": 1,
          "minItemLevel": 1,
          "weight": 60
        },
        "magic": {
          "label": "Magic",
          "color": "#93c5fd",
          "minAffixes": 1,
          "maxAffixes": 3,
          "priceMul": 1.5,
          "minItemLevel": 1,
          "weight": 28
        },
        "rare": {
          "label": "Rare",
          "color": "#facc15",
          "minAffixes": 2,
          "maxAffixes": 4,
          "priceMul": 2.2,
          "minItemLevel": 3,
          "weight": 9
        },
        "epic": {
          "label": "Epic",
          "color": "#c084fc",
          "minAffixes": 3,
          "maxAffixes": 5,
          "priceMul": 3.2,
          "minItemLevel": 6,
          "weight": 2.5
        },
        "legendary": {
          "label": "Legendary",
          "color": "#fb923c",
          "minAffixes": 0,
          "maxAffixes": 0,
          "priceMul": 1,
          "minItemLevel": 8,
          "weight": 0.5
        }
      },
      "traits": {
        "ancient": {
          "label": "Ancient",
          "weight": 6,
          "minRarity": "magic",
          "stackable": true,
          "learnable": false,
          "pricePoints": 18,
          "effects": {
            "affixValueMulPct": 25
          }
        },
        "bound": {
          "label": "Bound",
          "weight": 4,
          "minRarity": "magic",
          "stackable": true,
          "learnable": false,
          "pricePoints": 15,
          "effects": {
            "affixValueMulPct": 30
          }
        },
        "keen": {
          "label": "Keen",
          "weight": 6,
          "minRarity": "magic",
          "stackable": true,
          "learnable": true,
          "pricePoints": 12,
          "effects": {
            "modifiers": [
              {
                "stat": "critChancePct",
                "value": 4
              }
            ]
          }
        },
        "swift": {
          "label": "Swift",
          "weight": 5,
          "minRarity": "magic",
          "stackable": true,
          "learnable": true,
          "pricePoints": 10,
          "effects": {
            "modifiers": [
              {
                "stat": "moveSpeedPct",
                "value": 6
              }
            ]
          }
        },
        "wallforged": {
          "label": "Wallforged",
          "weight": 5,
          "minRarity": "magic",
          "stackable": true,
          "learnable": true,
          "pricePoints": 14,
          "effects": {
            "mechanics": [
              {
                "kind": "wallbond",
                "rangeWu": 200,
                "damagePct": 12
              }
            ]
          }
        },
        "nimble": {
          "label": "Nimble",
          "weight": 5,
          "minRarity": "magic",
          "exclusiveGroup": "defence",
          "stackable": true,
          "learnable": true,
          "pricePoints": 12,
          "effects": {
            "modifiers": [
              {
                "stat": "moveSpeedPct",
                "value": 8
              },
              {
                "stat": "flatDamageReduction",
                "value": -2
              }
            ]
          }
        },
        "hollow": {
          "label": "Hollow",
          "weight": 3,
          "minRarity": "rare",
          "exclusiveGroup": "defence",
          "stackable": true,
          "learnable": false,
          "pricePoints": 20,
          "effects": {
            "affixCountBonus": 2,
            "banStats": [
              "armour",
              "flatDamageReduction"
            ]
          }
        },
        "overgrown": {
          "label": "Overgrown",
          "weight": 4,
          "minRarity": "rare",
          "exclusiveGroup": "defence",
          "stackable": true,
          "learnable": true,
          "pricePoints": 14,
          "effects": {
            "mechanics": [
              {
                "kind": "aegis",
                "cooldownMs": 12000
              }
            ],
            "banStats": [
              "flatDamageReduction"
            ]
          }
        }
      },
      "bases": {
        "rusty_sword": {
          "name": "Rusty Sword",
          "type": "meleeWeapon",
          "subtype": "sword",
          "minItemLevel": 1,
          "price": 25,
          "melee": {
            "style": "sword",
            "damage": 17,
            "windupMs": 120,
            "activeMs": 120,
            "recoveryMs": 260,
            "rangeWu": 93,
            "arcDeg": 121,
            "knockbackWu": 250
          }
        },
        "iron_sword": {
          "name": "Iron Sword",
          "type": "meleeWeapon",
          "subtype": "sword",
          "minItemLevel": 3,
          "price": 70,
          "melee": {
            "style": "sword",
            "damage": 21,
            "windupMs": 115,
            "activeMs": 120,
            "recoveryMs": 250,
            "rangeWu": 96,
            "arcDeg": 121,
            "knockbackWu": 260
          }
        },
        "sling": {
          "name": "Sling",
          "type": "rangedWeapon",
          "subtype": "sling",
          "minItemLevel": 1,
          "price": 20,
          "ranged": {
            "style": "sling",
            "damage": 14,
            "windupMs": 100,
            "activeMs": 50,
            "recoveryMs": 370,
            "rangeWu": 340,
            "projectileSpeedWu": 420,
            "knockbackWu": 110,
            "projectile": "stoneThrow"
          }
        },
        "padded_vest": {
          "name": "Padded Vest",
          "type": "chest",
          "subtype": "cloth",
          "minItemLevel": 1,
          "price": 30,
          "modifiers": [
            {
              "stat": "armour",
              "value": 5
            },
            {
              "stat": "maxHp",
              "value": 5
            }
          ]
        },
        "iron_helm": {
          "name": "Iron Helm",
          "type": "helm",
          "subtype": "mail",
          "minItemLevel": 4,
          "price": 70,
          "modifiers": [
            {
              "stat": "armour",
              "value": 8
            },
            {
              "stat": "maxHp",
              "value": 5
            }
          ]
        },
        "steel_sword": {
          "name": "Steel Sword",
          "type": "meleeWeapon",
          "subtype": "sword",
          "minItemLevel": 7,
          "price": 140,
          "melee": {
            "style": "sword",
            "damage": 28,
            "windupMs": 110,
            "activeMs": 120,
            "recoveryMs": 240,
            "rangeWu": 98,
            "arcDeg": 125,
            "knockbackWu": 270
          }
        },
        "hand_axe": {
          "name": "Hand Axe",
          "type": "meleeWeapon",
          "subtype": "axe",
          "minItemLevel": 2,
          "price": 55,
          "melee": {
            "style": "axe",
            "damage": 25,
            "windupMs": 170,
            "activeMs": 120,
            "recoveryMs": 330,
            "rangeWu": 86,
            "arcDeg": 100,
            "knockbackWu": 300
          }
        },
        "war_axe": {
          "name": "War Axe",
          "type": "meleeWeapon",
          "subtype": "axe",
          "minItemLevel": 6,
          "price": 150,
          "melee": {
            "style": "axe",
            "damage": 37,
            "windupMs": 185,
            "activeMs": 120,
            "recoveryMs": 350,
            "rangeWu": 90,
            "arcDeg": 110,
            "knockbackWu": 330
          }
        },
        "spear": {
          "name": "Spear",
          "type": "meleeWeapon",
          "subtype": "spear",
          "minItemLevel": 2,
          "price": 60,
          "melee": {
            "style": "spear",
            "damage": 18,
            "windupMs": 140,
            "activeMs": 100,
            "recoveryMs": 280,
            "rangeWu": 132,
            "arcDeg": 50,
            "knockbackWu": 200
          }
        },
        "pike": {
          "name": "Pike",
          "type": "meleeWeapon",
          "subtype": "spear",
          "minItemLevel": 6,
          "price": 150,
          "melee": {
            "style": "spear",
            "damage": 27,
            "windupMs": 150,
            "activeMs": 100,
            "recoveryMs": 290,
            "rangeWu": 152,
            "arcDeg": 44,
            "knockbackWu": 220
          }
        },
        "war_hammer": {
          "name": "War Hammer",
          "type": "meleeWeapon",
          "subtype": "hammer",
          "minItemLevel": 4,
          "price": 110,
          "melee": {
            "style": "hammer",
            "damage": 42,
            "windupMs": 260,
            "activeMs": 140,
            "recoveryMs": 420,
            "rangeWu": 90,
            "arcDeg": 140,
            "knockbackWu": 420
          }
        },
        "maul": {
          "name": "Maul",
          "type": "meleeWeapon",
          "subtype": "hammer",
          "minItemLevel": 9,
          "price": 240,
          "melee": {
            "style": "hammer",
            "damage": 60,
            "windupMs": 270,
            "activeMs": 140,
            "recoveryMs": 430,
            "rangeWu": 94,
            "arcDeg": 150,
            "knockbackWu": 460
          }
        },
        "runed_blade": {
          "name": "Runed Blade",
          "type": "meleeWeapon",
          "subtype": "sword",
          "minItemLevel": 12,
          "price": 230,
          "melee": {
            "style": "sword",
            "damage": 36,
            "windupMs": 105,
            "activeMs": 120,
            "recoveryMs": 230,
            "rangeWu": 100,
            "arcDeg": 128,
            "knockbackWu": 280
          }
        },
        "great_axe": {
          "name": "Great Axe",
          "type": "meleeWeapon",
          "subtype": "axe",
          "minItemLevel": 13,
          "price": 260,
          "melee": {
            "style": "axe",
            "damage": 50,
            "windupMs": 190,
            "activeMs": 120,
            "recoveryMs": 360,
            "rangeWu": 92,
            "arcDeg": 115,
            "knockbackWu": 350
          }
        }
      },
      "affixes": {
        "sturdy": {
          "label": "Sturdy",
          "position": "prefix",
          "types": [
            "helm",
            "chest",
            "hands",
            "legs",
            "boots"
          ],
          "weight": 10,
          "effect": {
            "stat": "armour"
          },
          "tiers": [
            {
              "minItemLevel": 1,
              "min": 2,
              "max": 4
            },
            {
              "minItemLevel": 4,
              "min": 4,
              "max": 7
            },
            {
              "minItemLevel": 7,
              "min": 7,
              "max": 11
            },
            {
              "minItemLevel": 10,
              "min": 11,
              "max": 16
            },
            {
              "minItemLevel": 13,
              "min": 16,
              "max": 22
            },
            {
              "minItemLevel": 16,
              "min": 22,
              "max": 29
            },
            {
              "minItemLevel": 19,
              "min": 29,
              "max": 37
            }
          ]
        },
        "vital": {
          "label": "Vital",
          "position": "prefix",
          "types": [
            "helm",
            "chest",
            "hands",
            "legs",
            "boots",
            "ring",
            "trinket"
          ],
          "weight": 10,
          "effect": {
            "stat": "maxHp"
          },
          "tiers": [
            {
              "minItemLevel": 1,
              "min": 4,
              "max": 8
            },
            {
              "minItemLevel": 4,
              "min": 8,
              "max": 14
            },
            {
              "minItemLevel": 7,
              "min": 14,
              "max": 22
            },
            {
              "minItemLevel": 10,
              "min": 22,
              "max": 32
            },
            {
              "minItemLevel": 13,
              "min": 32,
              "max": 44
            },
            {
              "minItemLevel": 16,
              "min": 44,
              "max": 58
            },
            {
              "minItemLevel": 19,
              "min": 58,
              "max": 74
            }
          ]
        },
        "sharp": {
          "label": "Sharp",
          "position": "prefix",
          "types": [
            "meleeWeapon",
            "hands",
            "ring"
          ],
          "weight": 8,
          "effect": {
            "stat": "meleeDamage"
          },
          "tiers": [
            {
              "minItemLevel": 1,
              "min": 1,
              "max": 3
            },
            {
              "minItemLevel": 4,
              "min": 3,
              "max": 5
            },
            {
              "minItemLevel": 7,
              "min": 5,
              "max": 8
            },
            {
              "minItemLevel": 10,
              "min": 8,
              "max": 12
            },
            {
              "minItemLevel": 13,
              "min": 12,
              "max": 16
            },
            {
              "minItemLevel": 16,
              "min": 16,
              "max": 21
            },
            {
              "minItemLevel": 19,
              "min": 21,
              "max": 27
            }
          ]
        },
        "keen": {
          "label": "Keen",
          "position": "prefix",
          "types": [
            "rangedWeapon",
            "hands",
            "ring"
          ],
          "weight": 8,
          "effect": {
            "stat": "rangedDamage"
          },
          "tiers": [
            {
              "minItemLevel": 1,
              "min": 1,
              "max": 3
            },
            {
              "minItemLevel": 4,
              "min": 3,
              "max": 5
            },
            {
              "minItemLevel": 7,
              "min": 5,
              "max": 8
            },
            {
              "minItemLevel": 10,
              "min": 8,
              "max": 12
            },
            {
              "minItemLevel": 13,
              "min": 12,
              "max": 16
            },
            {
              "minItemLevel": 16,
              "min": 16,
              "max": 21
            },
            {
              "minItemLevel": 19,
              "min": 21,
              "max": 27
            }
          ]
        },
        "brutal": {
          "label": "Brutal",
          "position": "prefix",
          "types": [
            "meleeWeapon",
            "rangedWeapon",
            "ring",
            "trinket"
          ],
          "weight": 6,
          "effect": {
            "stat": "damagePct"
          },
          "tiers": [
            {
              "minItemLevel": 1,
              "min": 3,
              "max": 5
            },
            {
              "minItemLevel": 4,
              "min": 5,
              "max": 8
            },
            {
              "minItemLevel": 7,
              "min": 8,
              "max": 12
            },
            {
              "minItemLevel": 10,
              "min": 12,
              "max": 16
            },
            {
              "minItemLevel": 13,
              "min": 16,
              "max": 20
            },
            {
              "minItemLevel": 16,
              "min": 20,
              "max": 25
            },
            {
              "minItemLevel": 19,
              "min": 25,
              "max": 30
            }
          ]
        },
        "arcane": {
          "label": "Arcane",
          "position": "prefix",
          "types": [
            "helm",
            "chest",
            "ring",
            "trinket"
          ],
          "weight": 7,
          "effect": {
            "stat": "spellPowerPct"
          },
          "tiers": [
            {
              "minItemLevel": 1,
              "min": 3,
              "max": 6
            },
            {
              "minItemLevel": 4,
              "min": 6,
              "max": 10
            },
            {
              "minItemLevel": 7,
              "min": 10,
              "max": 15
            },
            {
              "minItemLevel": 10,
              "min": 15,
              "max": 20
            },
            {
              "minItemLevel": 13,
              "min": 20,
              "max": 26
            },
            {
              "minItemLevel": 16,
              "min": 26,
              "max": 33
            },
            {
              "minItemLevel": 19,
              "min": 33,
              "max": 40
            }
          ]
        },
        "fiery": {
          "label": "Fiery",
          "position": "prefix",
          "types": [
            "helm",
            "ring",
            "trinket",
            "meleeWeapon",
            "rangedWeapon"
          ],
          "weight": 5,
          "family": "embers",
          "maxItemLevel": 10,
          "tierBands": [
            {
              "from": 1,
              "name": "Fiery"
            },
            {
              "from": 2,
              "name": "Burning"
            },
            {
              "from": 3,
              "name": "Blazing"
            }
          ],
          "effect": {
            "stat": "elementDamagePct",
            "element": "fire"
          },
          "tiers": [
            {
              "minItemLevel": 1,
              "min": 5,
              "max": 10
            },
            {
              "minItemLevel": 4,
              "min": 10,
              "max": 16
            },
            {
              "minItemLevel": 7,
              "min": 16,
              "max": 24
            }
          ]
        },
        "fiery_gen2": {
          "label": "Flaming",
          "position": "prefix",
          "types": [
            "helm",
            "ring",
            "trinket",
            "meleeWeapon",
            "rangedWeapon"
          ],
          "weight": 5,
          "family": "embers",
          "maxItemLevel": 19,
          "tierBands": [
            {
              "from": 1,
              "name": "Flaming"
            },
            {
              "from": 2,
              "name": "Scorching"
            },
            {
              "from": 3,
              "name": "Infernal"
            }
          ],
          "effect": {
            "split": "convert",
            "from": "physical",
            "to": "fire"
          },
          "tiers": [
            {
              "minItemLevel": 10,
              "min": 10,
              "max": 14
            },
            {
              "minItemLevel": 13,
              "min": 13,
              "max": 17
            },
            {
              "minItemLevel": 16,
              "min": 16,
              "max": 20
            }
          ]
        },
        "fiery_gen3": {
          "label": "Molten",
          "position": "prefix",
          "types": [
            "helm",
            "ring",
            "trinket",
            "meleeWeapon",
            "rangedWeapon"
          ],
          "weight": 5,
          "family": "embers",
          "maxItemLevel": 28,
          "tierBands": [
            {
              "from": 1,
              "name": "Molten"
            },
            {
              "from": 2,
              "name": "Volcanic"
            },
            {
              "from": 3,
              "name": "Pyroclastic"
            }
          ],
          "effect": {
            "split": "convert",
            "from": "physical",
            "to": "fire"
          },
          "tiers": [
            {
              "minItemLevel": 19,
              "min": 20,
              "max": 28
            },
            {
              "minItemLevel": 22,
              "min": 24,
              "max": 32
            },
            {
              "minItemLevel": 25,
              "min": 28,
              "max": 36
            }
          ]
        },
        "icy": {
          "label": "Icy",
          "position": "prefix",
          "types": [
            "helm",
            "ring",
            "trinket",
            "meleeWeapon",
            "rangedWeapon"
          ],
          "weight": 5,
          "family": "frost",
          "maxItemLevel": 8,
          "tierBands": [
            {
              "from": 1,
              "name": "Icy"
            },
            {
              "from": 2,
              "name": "Chilling"
            },
            {
              "from": 3,
              "name": "Freezing"
            }
          ],
          "effect": {
            "stat": "elementDamagePct",
            "element": "frost"
          },
          "tiers": [
            {
              "minItemLevel": -1,
              "min": 5,
              "max": 10
            },
            {
              "minItemLevel": 2,
              "min": 10,
              "max": 16
            },
            {
              "minItemLevel": 5,
              "min": 16,
              "max": 24
            }
          ]
        }
      },
      "uniques": {
        "cinder_blade": {
          "name": "Cinder Blade",
          "rarity": "magic",
          "baseId": "rusty_sword",
          "itemLevel": 2,
          "maxItemLevel": 7,
          "price": 75,
          "modifiers": [
            {
              "stat": "meleeDamage",
              "value": 2
            },
            {
              "stat": "elementDamagePct",
              "element": "fire",
              "value": 6
            }
          ],
          "procs": [],
          "note": "The edge never quite cools."
        },
        "wayfarer_boots": {
          "name": "Wayfarer Boots",
          "rarity": "magic",
          "baseId": "worn_boots",
          "itemLevel": 1,
          "maxItemLevel": 6,
          "price": 90,
          "modifiers": [
            {
              "stat": "armour",
              "value": 1
            },
            {
              "stat": "moveSpeedPct",
              "value": 6
            }
          ],
          "procs": [],
          "note": "Worn soft by a hundred roads."
        },
        "ember_charm": {
          "name": "Ember Charm",
          "rarity": "magic",
          "baseId": "lucky_charm",
          "itemLevel": 2,
          "maxItemLevel": 7,
          "price": 90,
          "modifiers": [
            {
              "stat": "lifestealPct",
              "value": 2
            },
            {
              "stat": "maxHp",
              "value": 6
            }
          ],
          "procs": [],
          "note": "Warm to the touch, always."
        },
        "hunter_sling": {
          "name": "Hunter's Sling",
          "rarity": "magic",
          "baseId": "sling",
          "itemLevel": 2,
          "maxItemLevel": 7,
          "price": 85,
          "modifiers": [
            {
              "stat": "rangedDamage",
              "value": 2
            },
            {
              "stat": "attackSpeedPct",
              "value": 5
            }
          ],
          "procs": [],
          "note": "Stones fly faster than they should."
        },
        "stout_cap": {
          "name": "Stout Cap",
          "rarity": "magic",
          "baseId": "leather_cap",
          "itemLevel": 2,
          "maxItemLevel": 7,
          "price": 80,
          "modifiers": [
            {
              "stat": "armour",
              "value": 3
            },
            {
              "stat": "maxHp",
              "value": 5
            }
          ],
          "procs": [],
          "note": "Dented twice and still sitting straight."
        },
        "salvagers_coat": {
          "name": "Salvager's Coat",
          "rarity": "magic",
          "baseId": "padded_vest",
          "itemLevel": 2,
          "maxItemLevel": 7,
          "price": 105,
          "modifiers": [
            {
              "stat": "armour",
              "value": 4
            },
            {
              "stat": "moveSpeedPct",
              "value": 4
            }
          ],
          "procs": [],
          "note": "Every strap came off something that didn't need it any more."
        }
      }
    },
    "waves": {
      "1": {
        "rewardGold": 25,
        "groups": [
          {
            "atMs": 0,
            "enemyId": "grunt",
            "count": 4,
            "intervalMs": 2500
          }
        ]
      },
      "2": {
        "rewardGold": 32,
        "groups": [
          {
            "atMs": 0,
            "enemyId": "grunt",
            "count": 4,
            "intervalMs": 2200
          },
          {
            "atMs": 5000,
            "enemyId": "skirmisher",
            "count": 3,
            "intervalMs": 3200
          }
        ]
      },
      "3": {
        "rewardGold": 40,
        "groups": [
          {
            "atMs": 0,
            "enemyId": "grunt",
            "count": 5,
            "intervalMs": 2000
          },
          {
            "atMs": 3000,
            "enemyId": "skirmisher",
            "count": 6,
            "intervalMs": 3000
          },
          {
            "atMs": 6000,
            "enemyId": "ward",
            "count": 2,
            "intervalMs": 2000
          },
          {
            "atMs": 8000,
            "enemyId": "sentry_archer",
            "count": 2,
            "intervalMs": 0
          },
          {
            "atMs": 8900,
            "enemyId": "arrow_rain_archer",
            "count": 2,
            "intervalMs": 4090
          }
        ]
      },
      "4": {
        "rewardGold": 55,
        "groups": [
          {
            "atMs": 0,
            "enemyId": "grunt",
            "count": 6,
            "intervalMs": 2000
          },
          {
            "atMs": 0,
            "enemyId": "skirmisher",
            "count": 8,
            "intervalMs": 4000
          },
          {
            "atMs": 5000,
            "enemyId": "arrow_rain_archer",
            "count": 1,
            "intervalMs": 1400
          },
          {
            "atMs": 12000,
            "enemyId": "bruiser",
            "count": 1,
            "intervalMs": 0
          },
          {
            "atMs": 12000,
            "enemyId": "slow_siege",
            "count": 1,
            "intervalMs": 0
          },
          {
            "atMs": 15000,
            "enemyId": "sentry_archer",
            "count": 2,
            "intervalMs": 0
          }
        ]
      },
      "5": {
        "rewardGold": 70,
        "groups": [
          {
            "atMs": 0,
            "enemyId": "grunt_t2",
            "count": 4,
            "intervalMs": 4170
          },
          {
            "atMs": 0,
            "enemyId": "skirmisher_t2",
            "count": 8,
            "intervalMs": 6430
          },
          {
            "atMs": 0,
            "enemyId": "grunt_t2",
            "count": 4,
            "intervalMs": 4170
          },
          {
            "atMs": 7000,
            "enemyId": "javelineer",
            "count": 1,
            "intervalMs": 1300
          },
          {
            "atMs": 8000,
            "enemyId": "arrow_rain_archer_t2",
            "count": 3,
            "intervalMs": 4500
          },
          {
            "atMs": 10000,
            "enemyId": "charger_t2",
            "count": 2,
            "intervalMs": 12000
          },
          {
            "atMs": 12000,
            "enemyId": "reaver",
            "count": 1,
            "intervalMs": 0
          },
          {
            "atMs": 15000,
            "enemyId": "slow_siege",
            "count": 1,
            "intervalMs": 0
          },
          {
            "atMs": 29000,
            "enemyId": "fast_sapper_t2",
            "count": 2,
            "intervalMs": 0
          }
        ]
      },
      "6": {
        "rewardGold": 85,
        "groups": [
          {
            "atMs": 0,
            "enemyId": "grunt_t2",
            "count": 5,
            "intervalMs": 4380
          },
          {
            "atMs": 0,
            "enemyId": "grunt_t2",
            "count": 5,
            "intervalMs": 4380
          },
          {
            "atMs": 3000,
            "enemyId": "fast_sapper_t2",
            "count": 3,
            "intervalMs": 900
          },
          {
            "atMs": 3000,
            "enemyId": "slow_siege",
            "count": 1,
            "intervalMs": 0
          },
          {
            "atMs": 3800,
            "enemyId": "lobber_t2",
            "count": 2,
            "intervalMs": 0
          },
          {
            "atMs": 6000,
            "enemyId": "bruiser_t2",
            "count": 2,
            "intervalMs": 20000
          },
          {
            "atMs": 7000,
            "enemyId": "arrow_rain_archer_t2",
            "count": 2,
            "intervalMs": 8000
          },
          {
            "atMs": 15000,
            "enemyId": "charger",
            "count": 1,
            "intervalMs": 0
          }
        ]
      }
    },
    "talents": {
      "config": {
        "pointsPerNightWon": 1,
        "pointsPerNightLost": 0,
        "startingPoints": 1,
        "rowGates": [
          0,
          3,
          6,
          10,
          15
        ],
        "treeCap": 15,
        "capstoneAttunement": 2,
        "pactGates": [
          4,
          8,
          12
        ],
        "freeResetAfterLoss": true
      },
      "trees": [
        {
          "id": "blade",
          "name": "Blade",
          "icon": "crossed-swords",
          "attunement": [
            {
              "modifiers": [
                {
                  "stat": "armour",
                  "value": 4
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "maxHp",
                  "value": 10
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "damagePct",
                  "value": 6
                }
              ]
            }
          ],
          "nodes": [
            {
              "id": "sharpened_edge",
              "name": "Sharpened Edge",
              "icon": "sword-slice",
              "station": 1,
              "maxRank": 3,
              "description": "Melee hits deal more damage.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "meleeDamage",
                    "value": 3
                  }
                ]
              }
            },
            {
              "id": "footwork",
              "name": "Footwork",
              "icon": "footprint",
              "station": 1,
              "maxRank": 2,
              "description": "Move and swing faster.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "moveSpeedPct",
                    "value": 4
                  },
                  {
                    "stat": "attackSpeedPct",
                    "value": 3
                  }
                ]
              }
            },
            {
              "id": "thick_skin",
              "name": "Thick Skin",
              "icon": "armoured-shell",
              "station": 1,
              "maxRank": 1,
              "description": "Armour thickens across your body.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "armour",
                    "value": 4
                  }
                ]
              }
            },
            {
              "id": "heavy_swing",
              "name": "Heavy Swing",
              "icon": "warhammer",
              "station": 2,
              "maxRank": 2,
              "description": "Every swing can land as a heavy blow.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "heavyBlow",
                    "chancePct": 15,
                    "multiplier": 1.7
                  }
                ]
              }
            },
            {
              "id": "bloodletting",
              "name": "Bloodletting",
              "icon": "bleeding-wound",
              "station": 2,
              "maxRank": 2,
              "description": "Weapon hits heal you.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "lifestealPct",
                    "value": 2
                  }
                ]
              }
            },
            {
              "id": "blood_fury",
              "name": "Blood Fury",
              "icon": "bloody-sword",
              "station": 2,
              "maxRank": 3,
              "description": "Each kill leaves you swinging faster.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "momentumStacks",
                    "pctPerStack": 3,
                    "maxStacks": 5,
                    "ms": 6000
                  }
                ]
              }
            },
            {
              "id": "flurry",
              "name": "Flurry",
              "icon": "sword-spin",
              "station": 2,
              "maxRank": 2,
              "description": "Every hit winds you into a faster swing.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "flurryStacks",
                    "pctPerStack": 2,
                    "maxStacks": 5,
                    "ms": 4000
                  }
                ]
              }
            },
            {
              "id": "wide_arc",
              "name": "Wide Arc",
              "icon": "dervish-swords",
              "station": 3,
              "maxRank": 1,
              "description": "Sweeps wide, and every enemy it catches feeds the next blow.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "meleeArcPct",
                    "value": 30
                  }
                ],
                "abilities": [
                  {
                    "kind": "wideArcStacks",
                    "pctPerStack": 5,
                    "maxStacks": 4,
                    "ms": 4000
                  }
                ]
              }
            },
            {
              "id": "riposte",
              "name": "Riposte",
              "icon": "sword-clash",
              "station": 3,
              "maxRank": 1,
              "description": "A hit taken opens a moment to answer with a stun.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "armour",
                    "value": 8
                  }
                ],
                "abilities": [
                  {
                    "kind": "riposte",
                    "windowMs": 500,
                    "cooldownMs": 2000,
                    "stunMs": 500
                  }
                ]
              }
            },
            {
              "id": "weapon_mastery",
              "name": "Weapon Mastery",
              "icon": "crossed-swords",
              "station": 3,
              "maxRank": 5,
              "description": "Your swings reach further.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "meleeRangePct",
                    "value": 2
                  }
                ]
              }
            },
            {
              "id": "iron_hide",
              "name": "Iron Hide",
              "icon": "barbute",
              "station": 4,
              "maxRank": 2,
              "description": "Tougher skin: armour and max HP.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "armour",
                    "value": 6
                  },
                  {
                    "stat": "maxHp",
                    "value": 8
                  }
                ]
              }
            },
            {
              "id": "crushing_blow",
              "name": "Crushing Blow",
              "icon": "hammer-drop",
              "station": 4,
              "maxRank": 1,
              "description": "Heavy blows hurl enemies into each other.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "crushingBlow",
                    "knockbackPct": 100
                  }
                ]
              }
            },
            {
              "id": "sweeping_strikes",
              "name": "Sweeping Strikes",
              "icon": "spinning-blades",
              "station": 4,
              "maxRank": 3,
              "description": "Your swings carry on into a second enemy.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "sweepingStrikes",
                    "chancePct": 15
                  }
                ]
              }
            },
            {
              "id": "counterguard",
              "name": "Counterguard",
              "icon": "shield-reflect",
              "station": 4,
              "maxRank": 1,
              "description": "Answering a hit shields you for a breath.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "riposteWard",
                    "invulnMs": 500
                  }
                ]
              }
            },
            {
              "id": "bloodthirsty",
              "name": "Bloodthirsty",
              "icon": "blood",
              "station": 4,
              "maxRank": 1,
              "description": "Each kill swells your health for the fight.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "bloodthirst",
                    "hpPerKill": 3
                  }
                ]
              }
            },
            {
              "id": "executioner",
              "name": "Executioner",
              "icon": "battle-axe",
              "station": 5,
              "maxRank": 1,
              "description": "Brutal blows that can stun.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "damagePct",
                    "value": 15
                  }
                ],
                "procs": [
                  {
                    "kind": "stun",
                    "chancePct": 15,
                    "ms": 500
                  }
                ]
              }
            },
            {
              "id": "undying",
              "name": "Undying",
              "icon": "life-support",
              "station": 5,
              "maxRank": 1,
              "description": "The closer to death, the harder you drink.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "lifestealPct",
                    "value": 5
                  },
                  {
                    "stat": "armour",
                    "value": 10
                  }
                ],
                "abilities": [
                  {
                    "kind": "hangOn",
                    "maxMultiplier": 2
                  }
                ]
              }
            },
            {
              "id": "ironclad",
              "name": "Ironclad",
              "icon": "visored-helm",
              "station": 5,
              "maxRank": 3,
              "description": "Blows land softer on you.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "flatDamageReduction",
                    "value": 1
                  }
                ]
              }
            }
          ]
        },
        {
          "id": "destruction",
          "name": "Destruction",
          "icon": "fireball",
          "attunement": [
            {
              "modifiers": [
                {
                  "stat": "spellPowerPct",
                  "value": 5
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "cooldownPct",
                  "value": 3
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "blastDamagePct",
                  "value": 10
                }
              ]
            }
          ],
          "nodes": [
            {
              "id": "kindling",
              "name": "Kindling",
              "icon": "small-fire",
              "station": 1,
              "maxRank": 3,
              "description": "Everything that keeps burning burns hotter.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "dotDamagePct",
                    "value": 5
                  }
                ]
              }
            },
            {
              "id": "sure_grip",
              "name": "Sure Grip",
              "icon": "hand-grip",
              "station": 1,
              "maxRank": 2,
              "description": "The throw lands where you meant, and spreads.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "critChancePct",
                    "value": 3
                  },
                  {
                    "stat": "bombRangePct",
                    "value": 10
                  },
                  {
                    "stat": "bombRadiusPct",
                    "value": 10
                  }
                ]
              }
            },
            {
              "id": "volatile_mix",
              "name": "Volatile Mix",
              "icon": "explosive-materials",
              "station": 1,
              "maxRank": 2,
              "description": "The flask carries more than it should.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "blastDamagePct",
                    "value": 10
                  }
                ]
              }
            },
            {
              "id": "static_charge",
              "name": "Static Charge",
              "icon": "static",
              "station": 2,
              "maxRank": 1,
              "description": "Stand still and the air fills with thunder.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "stillness",
                    "rampMs": 2500,
                    "maxSpellDamagePct": 100,
                    "lightningKnockbackPct": 150
                  }
                ]
              }
            },
            {
              "id": "overcharge",
              "name": "Overcharge",
              "icon": "battery-pack",
              "station": 2,
              "maxRank": 3,
              "description": "More than the spell asked for.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "spellPowerPct",
                    "value": 5
                  }
                ]
              }
            },
            {
              "id": "brittle",
              "name": "Brittle",
              "icon": "skull-crack",
              "station": 2,
              "maxRank": 2,
              "description": "Cold cracks what it touches.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "elementDamagePct",
                    "value": 8,
                    "element": "frost"
                  }
                ]
              }
            },
            {
              "id": "short_fuse",
              "name": "Short Fuse",
              "icon": "unlit-bomb",
              "station": 2,
              "maxRank": 2,
              "description": "Less waiting, more powder.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "cooldownPct",
                    "value": 3
                  },
                  {
                    "stat": "bombDamagePct",
                    "value": 30
                  }
                ]
              }
            },
            {
              "id": "ignite",
              "name": "Ignite",
              "icon": "flame",
              "station": 3,
              "maxRank": 1,
              "description": "A critical spell does not stop burning.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "spellCritBurn",
                    "dps": 8
                  }
                ]
              }
            },
            {
              "id": "combustion",
              "name": "Combustion",
              "icon": "fireball",
              "station": 3,
              "maxRank": 1,
              "description": "Every near miss winds the next strike tighter.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "combustion",
                    "critChancePct": 5,
                    "critDamagePct": 10
                  }
                ]
              }
            },
            {
              "id": "fuse_cutter",
              "name": "Fuse Cutter",
              "icon": "scissors",
              "station": 3,
              "maxRank": 2,
              "description": "Cut it short and pack it tight.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "bombDamagePct",
                    "value": 40
                  },
                  {
                    "stat": "bombKnockbackPct",
                    "value": 40
                  }
                ]
              }
            },
            {
              "id": "powder_keg",
              "name": "Powder Keg",
              "icon": "dynamite",
              "station": 4,
              "maxRank": 1,
              "description": "A crit leaves something behind.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "powderKeg",
                    "damage": 30,
                    "fuseMs": 1500,
                    "radiusWu": 60
                  }
                ]
              }
            },
            {
              "id": "chain_reaction",
              "name": "Chain Reaction",
              "icon": "chain-lightning",
              "station": 4,
              "maxRank": 2,
              "description": "One cast asks for the next.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "spellEcho",
                    "chancePct": 8,
                    "powerPct": 100
                  }
                ]
              }
            },
            {
              "id": "shatterpoint",
              "name": "Shatterpoint",
              "icon": "shatter",
              "station": 4,
              "maxRank": 2,
              "description": "The cold finds the seam, and everything else finds it too.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "elementDamagePct",
                    "value": 8,
                    "element": "frost"
                  }
                ],
                "abilities": [
                  {
                    "kind": "damageVsControlPct",
                    "pct": 10
                  }
                ]
              }
            },
            {
              "id": "hair_trigger",
              "name": "Hair Trigger",
              "icon": "tripwire",
              "station": 4,
              "maxRank": 2,
              "description": "First, not second.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "critChancePct",
                    "value": 5
                  },
                  {
                    "stat": "critDamagePct",
                    "value": 10
                  },
                  {
                    "stat": "cooldownPct",
                    "value": 2
                  }
                ]
              }
            },
            {
              "id": "deep_shatter",
              "name": "Deep Shatter",
              "icon": "implosion",
              "station": 4,
              "maxRank": 1,
              "description": "Held still is already broken.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "critVsControlPct",
                    "pct": 50
                  }
                ]
              }
            },
            {
              "id": "detonate",
              "name": "Detonate",
              "icon": "mushroom-cloud",
              "station": 5,
              "maxRank": 1,
              "description": "Fifteen seconds of patience, one very large flask.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "empoweredBomb",
                    "cooldownMs": 15000,
                    "multiplier": 4
                  }
                ]
              }
            },
            {
              "id": "cascade",
              "name": "Cascade",
              "icon": "explosion-rays",
              "station": 5,
              "maxRank": 1,
              "description": "It does not stop at one, and neither do the ones after.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "elementDamagePct",
                    "value": 12,
                    "element": "lightning"
                  }
                ],
                "abilities": [
                  {
                    "kind": "spellEcho",
                    "chancePct": 15,
                    "powerPct": 150,
                    "chain": true
                  }
                ]
              }
            },
            {
              "id": "master_artificer",
              "name": "Master Artificer",
              "icon": "gear-hammer",
              "station": 5,
              "maxRank": 3,
              "description": "The work is never finished.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "spellPowerPct",
                    "value": 6
                  },
                  {
                    "stat": "cooldownPct",
                    "value": 4
                  },
                  {
                    "stat": "critChancePct",
                    "value": 3
                  },
                  {
                    "stat": "critDamagePct",
                    "value": 5
                  },
                  {
                    "stat": "bombDamagePct",
                    "value": 10
                  }
                ]
              }
            }
          ]
        },
        {
          "id": "bonechoir",
          "name": "Bone Choir",
          "icon": "triple-skulls",
          "attunement": [
            {
              "modifiers": [
                {
                  "stat": "spellPowerPct",
                  "value": 4
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "maxHp",
                  "value": 6
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "elementDamagePct",
                  "value": 5,
                  "element": "frost"
                }
              ]
            }
          ],
          "nodes": [
            {
              "id": "grave_touch",
              "name": "Grave Touch",
              "icon": "skeletal-hand",
              "station": 1,
              "maxRank": 2,
              "description": "Cold hands, colder graves.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "spellPowerPct",
                    "value": 4
                  },
                  {
                    "stat": "allyLifeStealPct",
                    "value": 5
                  }
                ]
              }
            },
            {
              "id": "ossuary",
              "name": "Ossuary",
              "icon": "crossed-bones",
              "station": 1,
              "maxRank": 2,
              "description": "Bones make a fine wall.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "armour",
                    "value": 5
                  },
                  {
                    "stat": "allyArmourPct",
                    "value": 20
                  }
                ]
              }
            },
            {
              "id": "choir_initiate",
              "name": "Choir Initiate",
              "icon": "skull-mask",
              "station": 1,
              "maxRank": 1,
              "description": "The first voice is the hardest.",
              "perRank": {
                "modifiers": [],
                "abilities": [
                  {
                    "kind": "summonMaxHp",
                    "hp": 6
                  }
                ]
              }
            },
            {
              "id": "grave_gift",
              "name": "Grave Gift",
              "icon": "gift-of-knowledge",
              "station": 1,
              "maxRank": 1,
              "description": "A hand pushes up through the soil.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "maxHp",
                    "value": 4
                  }
                ],
                "abilities": [
                  {
                    "kind": "risenZombie",
                    "count": 1
                  }
                ]
              }
            },
            {
              "id": "cold_hands",
              "name": "Cold Hands",
              "icon": "snowflake-2",
              "station": 2,
              "maxRank": 2,
              "description": "Frost bites harder in your grip.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "elementDamagePct",
                    "element": "frost",
                    "value": 10
                  }
                ],
                "abilities": [
                  {
                    "kind": "allyOnHitSlow",
                    "slowPct": 40,
                    "ms": 2000,
                    "windowMs": 5000
                  }
                ]
              }
            },
            {
              "id": "marrow_gift",
              "name": "Marrow Gift",
              "icon": "bone-knife",
              "station": 2,
              "maxRank": 2,
              "description": "What the dead leave, you take.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "spellVampPct",
                    "value": 3
                  }
                ]
              }
            },
            {
              "id": "bone_armour",
              "name": "Bone Armour",
              "icon": "skull-shield",
              "station": 2,
              "maxRank": 2,
              "description": "Ribs over ribs.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "flatDamageReduction",
                    "value": 2
                  },
                  {
                    "stat": "allyFlatReduction",
                    "value": 0.5
                  }
                ]
              }
            },
            {
              "id": "spirit_caller",
              "name": "Spirit Caller",
              "icon": "spark-spirit",
              "station": 2,
              "maxRank": 1,
              "description": "Something answers that is not a body.",
              "perRank": {
                "modifiers": [],
                "abilities": [
                  {
                    "kind": "risenWraith",
                    "count": 1
                  }
                ]
              }
            },
            {
              "id": "dirge",
              "name": "Dirge",
              "icon": "candle-flame",
              "station": 3,
              "maxRank": 1,
              "description": "The slow song shortens every incantation.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "cooldownPct",
                    "value": 5
                  },
                  {
                    "stat": "allyAttackSpeedPct",
                    "value": 10
                  },
                  {
                    "stat": "allyLifeStealPct",
                    "value": 5
                  }
                ]
              }
            },
            {
              "id": "requiem",
              "name": "Requiem",
              "icon": "candles",
              "station": 3,
              "maxRank": 1,
              "description": "Every blow the choir lands feeds you.",
              "perRank": {
                "modifiers": [],
                "abilities": [
                  {
                    "kind": "spellVampOnAllyHit",
                    "pct": 5,
                    "ms": 2000
                  }
                ]
              }
            },
            {
              "id": "chorus_master",
              "name": "Chorus Master",
              "icon": "crowned-skull",
              "station": 3,
              "maxRank": 2,
              "description": "Keep time and the choir keeps up.",
              "perRank": {
                "modifiers": [],
                "abilities": [
                  {
                    "kind": "chorusSpeed",
                    "pctPerAlly": 4
                  }
                ]
              }
            },
            {
              "id": "gravecall",
              "name": "Gravecall",
              "icon": "raise-skeleton",
              "station": 3,
              "maxRank": 1,
              "description": "The ground answers when you call.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "armour",
                    "value": 6
                  }
                ],
                "abilities": [
                  {
                    "kind": "risenZombie",
                    "count": 1
                  },
                  {
                    "kind": "zombieRevive",
                    "kills": 50,
                    "allyKillsCount": 2,
                    "reductionPerRank": 0
                  }
                ]
              }
            },
            {
              "id": "necrotic_bloom",
              "name": "Necrotic Bloom",
              "icon": "lotus-flower",
              "station": 4,
              "maxRank": 2,
              "description": "Cold flowers open where they fall.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "elementDamagePct",
                    "element": "frost",
                    "value": 8
                  }
                ],
                "abilities": [
                  {
                    "kind": "frostShadowRider",
                    "pct": 50
                  }
                ]
              }
            },
            {
              "id": "bone_wall",
              "name": "Bone Wall",
              "icon": "ribcage",
              "station": 4,
              "maxRank": 3,
              "description": "A rampart of the fallen.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "flatDamageReduction",
                    "value": 1
                  },
                  {
                    "stat": "allyArmour",
                    "value": 5
                  },
                  {
                    "stat": "allyMaxHpPct",
                    "value": 5
                  }
                ]
              }
            },
            {
              "id": "deathless_vow",
              "name": "Deathless Vow",
              "icon": "chained-heart",
              "station": 4,
              "maxRank": 1,
              "description": "You promise the choir more of yourself.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "maxHp",
                    "value": 10
                  }
                ],
                "abilities": [
                  {
                    "kind": "risenWraith",
                    "count": 1,
                    "lifeStealPct": 5
                  },
                  {
                    "kind": "allyDamageHeal",
                    "healPct": 30
                  }
                ]
              }
            },
            {
              "id": "rite_of_bones",
              "name": "Rite of Bones",
              "icon": "magic-swirl",
              "station": 4,
              "maxRank": 3,
              "description": "Old rites sharpen new hands.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "damagePct",
                    "value": 5
                  },
                  {
                    "stat": "allyDamagePct",
                    "value": 5
                  }
                ]
              }
            },
            {
              "id": "grave_pact",
              "name": "Grave Pact",
              "icon": "evil-hand",
              "station": 4,
              "maxRank": 1,
              "description": "The choir collects what it is owed.",
              "perRank": {
                "modifiers": [],
                "abilities": [
                  {
                    "kind": "gravePact",
                    "healPct": 20,
                    "ms": 4000,
                    "damageTakenMult": 0.5
                  }
                ]
              }
            },
            {
              "id": "the_choir",
              "name": "The Choir",
              "icon": "triple-skulls",
              "station": 5,
              "maxRank": 1,
              "description": "Every voice at once.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "damagePct",
                    "value": 10
                  },
                  {
                    "stat": "elementDamagePct",
                    "element": "frost",
                    "value": 20
                  },
                  {
                    "stat": "attackSpeedPct",
                    "value": 20
                  },
                  {
                    "stat": "allyAttackSpeedPct",
                    "value": 20
                  },
                  {
                    "stat": "allyFrostRiderPct",
                    "value": 20
                  }
                ]
              }
            },
            {
              "id": "deathless",
              "name": "Deathless",
              "icon": "crown-of-thorns",
              "station": 5,
              "maxRank": 1,
              "description": "The choir does not let you stop.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "deathlessShadowform",
                    "durationMs": 50000,
                    "spellDamagePct": 20,
                    "shadowDamagePct": 100,
                    "boltPowerPct": 100
                  }
                ]
              }
            },
            {
              "id": "kindred_bones",
              "name": "Kindred Bones",
              "icon": "joint",
              "station": 5,
              "maxRank": 3,
              "description": "Borrowed strength, freely given.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "spellVampPct",
                    "value": 2
                  }
                ],
                "abilities": [
                  {
                    "kind": "zombieRevive",
                    "kills": 50,
                    "allyKillsCount": 2,
                    "reductionPerRank": 5
                  }
                ]
              }
            }
          ]
        },
        {
          "id": "kairos",
          "name": "Kairos",
          "icon": "hourglass",
          "attunement": [
            {
              "modifiers": [
                {
                  "stat": "moveSpeedPct",
                  "value": 4
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "cooldownPct",
                  "value": 3
                }
              ]
            },
            {
              "procs": [
                {
                  "kind": "slow",
                  "chancePct": 12,
                  "slowPct": 20,
                  "ms": 1000
                }
              ]
            }
          ],
          "nodes": [
            {
              "id": "slowglass",
              "name": "Slowglass",
              "icon": "hourglass",
              "station": 1,
              "maxRank": 2,
              "description": "Everything near you takes its time.",
              "perRank": {
                "procs": [
                  {
                    "kind": "slow",
                    "chancePct": 30,
                    "slowPct": 20,
                    "ms": 800
                  }
                ]
              }
            },
            {
              "id": "long_second",
              "name": "Long Second",
              "icon": "stopwatch",
              "station": 1,
              "maxRank": 2,
              "description": "A second stretched is a second earned.",
              "perRank": {
                "procs": [
                  {
                    "kind": "stun",
                    "chancePct": 10,
                    "ms": 1200
                  }
                ]
              }
            },
            {
              "id": "sand",
              "name": "Sands of Time",
              "icon": "sands-of-time",
              "station": 1,
              "maxRank": 2,
              "description": "You move while the world dawdles.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "movingSpeed",
                    "rampMs": 4000,
                    "minPct": 1,
                    "maxPct": 10
                  }
                ]
              }
            },
            {
              "id": "sandglass",
              "name": "Sandglass",
              "icon": "empty-hourglass",
              "station": 1,
              "maxRank": 2,
              "description": "Every grain shortens the wait.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "cooldownPct",
                    "value": 4
                  }
                ]
              }
            },
            {
              "id": "time_well",
              "name": "Time Well",
              "icon": "pocket-watch",
              "station": 2,
              "maxRank": 3,
              "description": "Stand in it and the moment holds.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "stunDurationDouble",
                    "chancePct": 10,
                    "multiplier": 2
                  }
                ]
              }
            },
            {
              "id": "de_sync",
              "name": "De-sync",
              "icon": "time-synchronization",
              "station": 2,
              "maxRank": 3,
              "description": "Their rhythm is not yours.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "dodgeHit",
                    "chancePct": 5
                  }
                ]
              }
            },
            {
              "id": "borrowed_hour",
              "name": "Borrowed Hour",
              "icon": "alarm-clock",
              "station": 2,
              "maxRank": 2,
              "description": "An hour on loan, spent fast.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "attackSpeedPct",
                    "value": 5
                  }
                ]
              }
            },
            {
              "id": "still_hour",
              "name": "Still Hour",
              "icon": "backward-time",
              "station": 2,
              "maxRank": 1,
              "description": "One quiet hour in the middle of it.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "maxHpPct",
                    "value": 10
                  }
                ],
                "abilities": [
                  {
                    "kind": "channelGuard",
                    "damageTakenMult": 0.5
                  }
                ]
              }
            },
            {
              "id": "stutter",
              "name": "Stutter",
              "icon": "time-trap",
              "station": 3,
              "maxRank": 1,
              "description": "The clock stutters and every spell comes back.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "cooldownReset",
                    "cooldownMs": 12000
                  }
                ]
              }
            },
            {
              "id": "drift",
              "name": "Drift",
              "icon": "pendulum-swing",
              "station": 3,
              "maxRank": 1,
              "description": "You are already elsewhere.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "moveSpeedPct",
                    "value": 8
                  }
                ],
                "abilities": [
                  {
                    "kind": "enemyPhase"
                  }
                ]
              }
            },
            {
              "id": "echo_step",
              "name": "Echo Step",
              "icon": "boot-prints",
              "station": 3,
              "maxRank": 2,
              "description": "You leave your steps behind, and they hold.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "slowTrail",
                    "dropMs": 250,
                    "lifeMs": 1000,
                    "radiusWu": 26,
                    "slowPct": 30
                  }
                ]
              }
            },
            {
              "id": "winds_of_change",
              "name": "Winds of Change",
              "icon": "windy-stripes",
              "station": 3,
              "maxRank": 3,
              "description": "Everything that slows now slows a little more.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "slowStrength",
                    "pctPerRank": 3,
                    "aoeRadiusPct": 30
                  }
                ]
              }
            },
            {
              "id": "second_chance",
              "name": "Second Chance",
              "icon": "extra-time",
              "station": 4,
              "maxRank": 1,
              "description": "A moment kept in reserve.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "maxHp",
                    "value": 12
                  }
                ],
                "abilities": [
                  {
                    "kind": "refuseDeath",
                    "hpFloor": 1,
                    "wardMs": 800
                  }
                ]
              }
            },
            {
              "id": "still_field",
              "name": "Still Field",
              "icon": "temporary-shield",
              "station": 4,
              "maxRank": 2,
              "description": "The field takes the edge off every blow.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "flatDamageReduction",
                    "value": 1
                  }
                ],
                "abilities": [
                  {
                    "kind": "stillField",
                    "stillMs": 600,
                    "multiplier": 2
                  }
                ]
              }
            },
            {
              "id": "kairos_due",
              "name": "Kairos' Due",
              "icon": "time-bomb",
              "station": 4,
              "maxRank": 2,
              "description": "The right moment pays its debt.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "lineStun",
                    "chancePct": 10,
                    "stunMs": 500,
                    "widthWu": 35,
                    "lengthWu": 200
                  }
                ]
              }
            },
            {
              "id": "stolen_frame",
              "name": "Stolen Frame",
              "icon": "player-time",
              "station": 4,
              "maxRank": 1,
              "description": "One frame, taken back.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "reflectIgnoredHit",
                    "stunMs": 2000
                  }
                ]
              }
            },
            {
              "id": "rewind",
              "name": "Rewind",
              "icon": "anticlockwise-rotation",
              "station": 5,
              "maxRank": 1,
              "description": "The night gives the last three seconds back.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "maxHp",
                    "value": 15
                  },
                  {
                    "stat": "flatDamageReduction",
                    "value": 2
                  }
                ],
                "abilities": [
                  {
                    "kind": "rewind",
                    "windowMs": 3000,
                    "wardMs": 1000
                  }
                ]
              }
            },
            {
              "id": "stopped_clock",
              "name": "Stopped Clock",
              "icon": "clockwork",
              "station": 5,
              "maxRank": 1,
              "description": "The whole wave waits.",
              "perRank": {
                "procs": [
                  {
                    "kind": "stun",
                    "chancePct": 25,
                    "ms": 700
                  }
                ],
                "abilities": [
                  {
                    "kind": "timeStop",
                    "cooldownMs": 10000,
                    "radiusWu": 130,
                    "stunMs": 700
                  }
                ]
              }
            },
            {
              "id": "due_time",
              "name": "Due Time",
              "icon": "duration",
              "station": 5,
              "maxRank": 3,
              "description": "Everything you owe comes due at once.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "cooldownPct",
                    "value": 5
                  }
                ],
                "abilities": [
                  {
                    "kind": "castGuard",
                    "pctPerRank": 10
                  }
                ]
              }
            }
          ]
        },
        {
          "id": "wager",
          "name": "Wager",
          "icon": "dice-six-faces-six",
          "attunement": [
            {
              "modifiers": [
                {
                  "stat": "critChancePct",
                  "value": 3
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "critDamagePct",
                  "value": 8
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "damagePct",
                  "value": 4
                }
              ]
            }
          ],
          "nodes": [
            {
              "id": "loaded_dice",
              "name": "Loaded Dice",
              "icon": "dice-six-faces-six",
              "station": 1,
              "maxRank": 1,
              "description": "The dice remember who holds them.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "critChancePct",
                    "value": 4
                  }
                ],
                "abilities": [
                  {
                    "kind": "critReroll",
                    "chancePct": 40
                  }
                ]
              }
            },
            {
              "id": "copper_coin",
              "name": "Copper Coin",
              "icon": "coinflip",
              "station": 1,
              "maxRank": 1,
              "description": "Heads you win.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "damagePct",
                    "value": 3
                  }
                ],
                "abilities": [
                  {
                    "kind": "coinFlip",
                    "winChancePct": 50,
                    "payoutMs": 2500,
                    "penaltyMs": 2500
                  }
                ]
              }
            },
            {
              "id": "beginners_luck",
              "name": "Beginner's Luck",
              "icon": "clover",
              "station": 1,
              "maxRank": 2,
              "description": "The house loves a new face.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "critDamagePct",
                    "value": 6
                  }
                ]
              }
            },
            {
              "id": "sharp_edge",
              "name": "Sharp Edge",
              "icon": "bowie-knife",
              "station": 4,
              "maxRank": 3,
              "description": "Every ten percent of crit chance sharpens the blade.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "critWeaponDamage",
                    "damage": 1,
                    "perCritPct": 10
                  }
                ]
              }
            },
            {
              "id": "double_or_nothing",
              "name": "Double or Nothing",
              "icon": "dice-target",
              "station": 2,
              "maxRank": 2,
              "description": "Nothing is still a price.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "critDamagePct",
                    "value": 10
                  }
                ],
                "abilities": [
                  {
                    "kind": "coinDouble",
                    "multiplier": 2
                  }
                ]
              }
            },
            {
              "id": "house_odds",
              "name": "House Odds",
              "icon": "dice-six-faces-five",
              "station": 2,
              "maxRank": 2,
              "description": "The house always has an angle.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "critChancePct",
                    "value": 2
                  }
                ],
                "abilities": [
                  {
                    "kind": "critReroll",
                    "chancePct": 30
                  }
                ]
              }
            },
            {
              "id": "lucky_coin",
              "name": "Lucky Coin",
              "icon": "charm",
              "station": 2,
              "maxRank": 1,
              "description": "A second flip, never seen.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "critDamagePct",
                    "value": 5
                  }
                ],
                "abilities": [
                  {
                    "kind": "coinBias",
                    "chancePct": 10
                  }
                ]
              }
            },
            {
              "id": "snake_eyes",
              "name": "Snake Eyes",
              "icon": "inverted-dice-1",
              "station": 3,
              "maxRank": 1,
              "description": "Sometimes the roll turns on you.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "critDamagePct",
                    "value": 12
                  }
                ],
                "abilities": [
                  {
                    "kind": "snakeEyes"
                  }
                ]
              }
            },
            {
              "id": "jackpot",
              "name": "Jackpot",
              "icon": "firework-rocket",
              "station": 3,
              "maxRank": 1,
              "description": "Every win pays a coin.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "critChancePct",
                    "value": 6
                  }
                ],
                "abilities": [
                  {
                    "kind": "coinGold",
                    "gold": 1
                  }
                ]
              }
            },
            {
              "id": "lucky_seven",
              "name": "Lucky 7",
              "icon": "dice-fire",
              "station": 3,
              "maxRank": 3,
              "description": "Count the crits. The seventh pays.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "luckySeven",
                    "every": 7,
                    "pctByRank": [
                      50,
                      100,
                      777
                    ]
                  }
                ]
              }
            },
            {
              "id": "card_sharp",
              "name": "Card Sharp",
              "icon": "card-play",
              "station": 3,
              "maxRank": 2,
              "description": "Fast hands, faster feet.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "attackSpeedPct",
                    "value": 4
                  },
                  {
                    "stat": "moveSpeedPct",
                    "value": 4
                  }
                ]
              }
            },
            {
              "id": "roulette",
              "name": "Roulette",
              "icon": "bullseye",
              "station": 2,
              "maxRank": 2,
              "description": "Every hit spins the wheel.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "critChancePct",
                    "value": 5
                  }
                ]
              }
            },
            {
              "id": "all_in",
              "name": "All In",
              "icon": "all-for-one",
              "station": 4,
              "maxRank": 1,
              "description": "Everything on one throw, and the last throw pays most.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "critDamageAtLowHp",
                    "maxPct": 100
                  }
                ]
              }
            },
            {
              "id": "wildcard",
              "name": "Wildcard",
              "icon": "card-pickup",
              "station": 4,
              "maxRank": 2,
              "description": "Any card can be the one.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "damagePct",
                    "value": 3
                  }
                ]
              }
            },
            {
              "id": "oddsmaker",
              "name": "Oddsmaker",
              "icon": "life-in-the-balance",
              "station": 4,
              "maxRank": 2,
              "description": "You set the numbers.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "critDamagePct",
                    "value": 6
                  }
                ],
                "abilities": [
                  {
                    "kind": "doubleCrit",
                    "bonusPct": 30
                  }
                ]
              }
            },
            {
              "id": "loaded_deck",
              "name": "Loaded Deck",
              "icon": "card-draw",
              "station": 4,
              "maxRank": 5,
              "description": "Every card a winner.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "critChancePct",
                    "value": 3
                  },
                  {
                    "stat": "critDamagePct",
                    "value": 3
                  }
                ]
              }
            },
            {
              "id": "house_always_wins",
              "name": "The House Always Wins",
              "icon": "crowned-heart",
              "station": 5,
              "maxRank": 1,
              "description": "The coin comes up heads three times in four, and heads hastes you.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "coinBias",
                    "chancePct": 25
                  },
                  {
                    "kind": "coinHeadsHaste",
                    "attackSpeedPct": 10,
                    "moveSpeedPct": 10
                  }
                ]
              }
            },
            {
              "id": "fates_favour",
              "name": "Fate's Favour",
              "icon": "heart-necklace",
              "station": 5,
              "maxRank": 1,
              "description": "Fate rolls for you too.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "critChancePct",
                    "value": 4
                  },
                  {
                    "stat": "flatDamageReduction",
                    "value": 1
                  }
                ],
                "abilities": [
                  {
                    "kind": "fateRoll",
                    "wardMs": 1000
                  }
                ]
              }
            },
            {
              "id": "the_twenty_first",
              "name": "The Twenty-First",
              "icon": "spade-skull",
              "station": 5,
              "maxRank": 3,
              "description": "Count the hits. The last one counts.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "critDamagePct",
                    "value": 6
                  },
                  {
                    "stat": "damagePct",
                    "value": 3
                  }
                ],
                "abilities": [
                  {
                    "kind": "sureCrit",
                    "hits": 21
                  }
                ]
              }
            }
          ]
        },
        {
          "id": "survivor",
          "name": "Survivor",
          "icon": "spartan",
          "attunement": [
            {
              "modifiers": [
                {
                  "stat": "armour",
                  "value": 4
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "maxHp",
                  "value": 10
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "flatDamageReduction",
                  "value": 1
                }
              ]
            }
          ],
          "nodes": [
            {
              "id": "thick_hide",
              "name": "Adaptive Armor",
              "icon": "armadillo",
              "station": 1,
              "maxRank": 3,
              "description": "The plate learns the blow.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "armourStacks",
                    "armourPerRank": 3,
                    "maxStacks": 3,
                    "ms": 5000
                  }
                ]
              }
            },
            {
              "id": "second_wind",
              "name": "Second Wind",
              "icon": "heart-wings",
              "station": 1,
              "maxRank": 1,
              "description": "The first breath after the blow.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "windHeal",
                    "hpPct": 10,
                    "healPct": 20,
                    "ms": 4000
                  }
                ]
              }
            },
            {
              "id": "endure",
              "name": "Endure",
              "icon": "heart-plus",
              "station": 1,
              "maxRank": 2,
              "description": "More of you to lose.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "maxHp",
                    "value": 8
                  }
                ]
              }
            },
            {
              "id": "tough",
              "name": "Tough",
              "icon": "bracers",
              "station": 2,
              "maxRank": 1,
              "description": "Stubborn flesh.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "maxHpPct",
                    "value": 6
                  }
                ]
              }
            },
            {
              "id": "iron_stomach",
              "name": "Iron Stomach",
              "icon": "meat",
              "station": 2,
              "maxRank": 2,
              "description": "Everything mends you more.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "healingReceived",
                    "pct": 10
                  }
                ]
              }
            },
            {
              "id": "steady",
              "name": "Steady",
              "icon": "steeltoe-boots",
              "station": 2,
              "maxRank": 2,
              "description": "Wounded feet still move.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "moveSpeedPct",
                    "value": 5
                  }
                ]
              }
            },
            {
              "id": "grit",
              "name": "Grit",
              "icon": "sharped-teeth-skull",
              "station": 2,
              "maxRank": 3,
              "description": "Every hit takes a little less.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "gritStacks",
                    "perStack": 0.75,
                    "maxStacks": 4,
                    "holdMs": 6000
                  }
                ]
              }
            },
            {
              "id": "third_wind",
              "name": "Third Wind",
              "icon": "heart-necklace",
              "station": 2,
              "maxRank": 1,
              "description": "The second breath comes easier.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "windHeal",
                    "hpPct": 20,
                    "healPct": 25,
                    "ms": 5000
                  }
                ]
              }
            },
            {
              "id": "last_stand",
              "name": "Last Stand",
              "icon": "spartan",
              "station": 3,
              "maxRank": 1,
              "description": "Cornered is a position.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "damagePct",
                    "value": 6
                  }
                ],
                "abilities": [
                  {
                    "kind": "cornered",
                    "hpPct": 35,
                    "damagePct": 10,
                    "flatReduction": 1
                  }
                ]
              }
            },
            {
              "id": "unbowed",
              "name": "Unbowed",
              "icon": "templar-shield",
              "station": 3,
              "maxRank": 1,
              "description": "Cornered is a fortress.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "flatDamageReduction",
                    "value": 2
                  }
                ],
                "abilities": [
                  {
                    "kind": "lowHpReduction",
                    "maxBonus": 3,
                    "fromHpPct": 50
                  }
                ]
              }
            },
            {
              "id": "bulwark_stance",
              "name": "Bulwark Stance",
              "icon": "riot-shield",
              "station": 3,
              "maxRank": 2,
              "description": "Weight forward, guard up.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "slashingArmour",
                    "armour": 7
                  }
                ]
              }
            },
            {
              "id": "stubborn",
              "name": "Stubborn",
              "icon": "rock",
              "station": 3,
              "maxRank": 1,
              "description": "Still here.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "critIgnore",
                    "chancePct": 25
                  }
                ]
              }
            },
            {
              "id": "fourth_wind",
              "name": "Fourth Wind",
              "icon": "chained-heart",
              "station": 3,
              "maxRank": 1,
              "description": "You will not fall while there is more to give.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "windHeal",
                    "hpPct": 30,
                    "healPct": 30,
                    "ms": 6000
                  }
                ]
              }
            },
            {
              "id": "regrowth",
              "name": "Regenerate",
              "icon": "tree-growth",
              "station": 4,
              "maxRank": 2,
              "description": "Quiet minutes knit you back.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "outOfCombatRegen",
                    "hpPctPerSec": 1,
                    "delayMs": 3000
                  }
                ]
              }
            },
            {
              "id": "shieldwall",
              "name": "Shieldwall",
              "icon": "crenulated-shield",
              "station": 4,
              "maxRank": 1,
              "description": "A wall you carry.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "mailRangedGuard",
                    "reductionPct": 25
                  }
                ]
              }
            },
            {
              "id": "survivors_instinct",
              "name": "Survivor's Instinct",
              "icon": "all-seeing-eye",
              "station": 4,
              "maxRank": 2,
              "description": "You see the blow before it lands.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "moveSpeedPct",
                    "value": 4
                  }
                ]
              }
            },
            {
              "id": "iron_grit",
              "name": "Iron Grit",
              "icon": "mailed-fist",
              "station": 4,
              "maxRank": 2,
              "description": "Hard to hurt, harder to finish.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "lifestealPct",
                    "value": 1
                  },
                  {
                    "stat": "armour",
                    "value": 2
                  }
                ]
              }
            },
            {
              "id": "fifth_wind",
              "name": "Fifth Wind",
              "icon": "crowned-heart",
              "station": 4,
              "maxRank": 1,
              "description": "The body argues with the grave.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "windHeal",
                    "hpPct": 40,
                    "healPct": 35,
                    "ms": 7000
                  }
                ]
              }
            },
            {
              "id": "cheat_death",
              "name": "Thunderous Rebuke",
              "icon": "chain-lightning",
              "station": 5,
              "maxRank": 1,
              "description": "The storm answers for you.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "thunderousRebuke",
                    "hits": 5,
                    "weaponDamagePct": 200,
                    "maxHpPct": 15,
                    "knockbackWu": 70,
                    "radiusWu": 140
                  }
                ]
              }
            },
            {
              "id": "undying_will",
              "name": "Undying Will",
              "icon": "heart-stake",
              "station": 5,
              "maxRank": 1,
              "description": "You simply refuse.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "lowHpMeleeDamage",
                    "maxBonusPct": 30,
                    "fromHpPct": 50
                  }
                ]
              }
            },
            {
              "id": "hold_the_line",
              "name": "Hold the Line",
              "icon": "spears",
              "station": 5,
              "maxRank": 3,
              "description": "Nothing gets past you tonight.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "armour",
                    "value": 3
                  },
                  {
                    "stat": "maxHp",
                    "value": 4
                  }
                ],
                "abilities": [
                  {
                    "kind": "holdTheLine",
                    "stepMs": 500,
                    "decayMs": 250,
                    "maxSteps": 1
                  }
                ]
              }
            },
            {
              "id": "sixth_wind",
              "name": "Sixth Wind",
              "icon": "life-in-the-balance",
              "station": 5,
              "maxRank": 1,
              "description": "Still here. Still standing.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "windHeal",
                    "hpPct": 50,
                    "healPct": 40,
                    "ms": 8000
                  }
                ]
              }
            },
            {
              "id": "nine_lives",
              "name": "Nine Lives",
              "icon": "life-support",
              "station": 5,
              "maxRank": 1,
              "description": "Nine times the night tries.",
              "perRank": {
                "abilities": [
                  {
                    "kind": "nineLives",
                    "hits": 8
                  }
                ]
              }
            }
          ]
        },
        {
          "id": "defender",
          "name": "Defender",
          "icon": "high-shot",
          "attunement": [
            {
              "modifiers": [
                {
                  "stat": "rangedDamage",
                  "value": 2
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "attackSpeedPct",
                  "value": 4
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "damagePct",
                  "value": 5
                }
              ]
            }
          ],
          "nodes": [
            {
              "id": "steady_aim",
              "name": "Steady Aim",
              "icon": "crosshair",
              "station": 1,
              "maxRank": 3,
              "description": "Ranged shots deal more damage.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "rangedDamage",
                    "value": 2
                  }
                ]
              }
            },
            {
              "id": "keen_eye",
              "name": "Keen Eye",
              "icon": "beast-eye",
              "station": 1,
              "maxRank": 2,
              "description": "Longer ranged reach.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "rangedRangePct",
                    "value": 12
                  }
                ]
              }
            },
            {
              "id": "quick_nock",
              "name": "Quick Nock",
              "icon": "arrowhead",
              "station": 2,
              "maxRank": 2,
              "description": "Attack faster.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "attackSpeedPct",
                    "value": 5
                  }
                ]
              }
            },
            {
              "id": "long_draw",
              "name": "Long Draw",
              "icon": "high-shot",
              "station": 2,
              "maxRank": 2,
              "description": "Harder shots from further away.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "rangedDamage",
                    "value": 2
                  },
                  {
                    "stat": "rangedRangePct",
                    "value": 6
                  }
                ]
              }
            },
            {
              "id": "frost_tips",
              "name": "Frost Tips",
              "icon": "frozen-arrow",
              "station": 3,
              "maxRank": 1,
              "description": "Weapon hits can chill enemies.",
              "perRank": {
                "procs": [
                  {
                    "kind": "slow",
                    "chancePct": 30,
                    "slowPct": 30,
                    "ms": 1500
                  }
                ]
              }
            },
            {
              "id": "piercing_shot",
              "name": "Piercing Shot",
              "icon": "broadhead-arrow",
              "station": 3,
              "maxRank": 1,
              "description": "Heavy shots that can set enemies burning.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "rangedDamage",
                    "value": 5
                  }
                ],
                "procs": [
                  {
                    "kind": "dot",
                    "damageType": "fire",
                    "chancePct": 15,
                    "dps": 3,
                    "ms": 2000
                  }
                ]
              }
            },
            {
              "id": "deadeye",
              "name": "Deadeye",
              "icon": "eye-target",
              "station": 4,
              "maxRank": 2,
              "description": "All weapon damage is increased.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "damagePct",
                    "value": 5
                  }
                ]
              }
            },
            {
              "id": "suppressing_fire",
              "name": "Suppressing Fire",
              "icon": "smash-arrows",
              "station": 4,
              "maxRank": 2,
              "description": "Keep shooting.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "attackSpeedPct",
                    "value": 5
                  }
                ]
              }
            },
            {
              "id": "volley",
              "name": "Volley",
              "icon": "striking-arrows",
              "station": 5,
              "maxRank": 1,
              "description": "A relentless stream of shots.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "attackSpeedPct",
                    "value": 15
                  },
                  {
                    "stat": "rangedDamage",
                    "value": 6
                  }
                ]
              }
            },
            {
              "id": "hunters_mark",
              "name": "Hunter's Mark",
              "icon": "headshot",
              "station": 5,
              "maxRank": 1,
              "description": "Everything you see, you can reach and hurt.",
              "perRank": {
                "modifiers": [
                  {
                    "stat": "damagePct",
                    "value": 12
                  },
                  {
                    "stat": "rangedRangePct",
                    "value": 20
                  }
                ]
              }
            }
          ]
        }
      ],
      "pacts": [
        {
          "id": "skirmisher",
          "name": "Skirmisher",
          "icon": "wind",
          "trees": [
            "blade",
            "destruction"
          ],
          "ranks": [
            {
              "modifiers": [
                {
                  "stat": "attackSpeedPct",
                  "value": 4
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "spellPowerPct",
                  "value": 3
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "attackSpeedPct",
                  "value": 6
                },
                {
                  "stat": "spellPowerPct",
                  "value": 5
                }
              ]
            }
          ]
        },
        {
          "id": "boneguard",
          "name": "Bone Guard",
          "icon": "shield",
          "trees": [
            "blade",
            "bonechoir"
          ],
          "ranks": [
            {
              "modifiers": [
                {
                  "stat": "armour",
                  "value": 4
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "spellVampPct",
                  "value": 3
                },
                {
                  "stat": "maxHp",
                  "value": 8
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "armour",
                  "value": 6
                },
                {
                  "stat": "damagePct",
                  "value": 5
                }
              ]
            }
          ]
        },
        {
          "id": "second_cut",
          "name": "Second Cut",
          "icon": "refresh",
          "trees": [
            "blade",
            "kairos"
          ],
          "ranks": [
            {
              "modifiers": [
                {
                  "stat": "attackSpeedPct",
                  "value": 5
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "damagePct",
                  "value": 6
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "attackSpeedPct",
                  "value": 6
                },
                {
                  "stat": "cooldownPct",
                  "value": 3
                }
              ]
            }
          ]
        },
        {
          "id": "gamblers_edge",
          "name": "Gambler's Edge",
          "icon": "star",
          "trees": [
            "blade",
            "wager"
          ],
          "ranks": [
            {
              "modifiers": [
                {
                  "stat": "critChancePct",
                  "value": 4
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "critDamagePct",
                  "value": 10
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "critChancePct",
                  "value": 5
                },
                {
                  "stat": "meleeDamage",
                  "value": 3
                }
              ]
            }
          ]
        },
        {
          "id": "hard_to_kill",
          "name": "Hard to Kill",
          "icon": "shield",
          "trees": [
            "blade",
            "survivor"
          ],
          "ranks": [
            {
              "modifiers": [
                {
                  "stat": "maxHp",
                  "value": 10
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "armour",
                  "value": 5
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "maxHp",
                  "value": 12
                },
                {
                  "stat": "lifestealPct",
                  "value": 3
                }
              ]
            }
          ]
        },
        {
          "id": "shield_wall",
          "name": "Shield Wall",
          "icon": "hammer",
          "trees": [
            "blade",
            "defender"
          ],
          "ranks": [
            {
              "modifiers": [
                {
                  "stat": "armour",
                  "value": 3
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "flatDamageReduction",
                  "value": 1
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "armour",
                  "value": 5
                },
                {
                  "stat": "maxHp",
                  "value": 8
                }
              ]
            }
          ]
        },
        {
          "id": "grave_fire",
          "name": "Grave Fire",
          "icon": "flame",
          "trees": [
            "destruction",
            "bonechoir"
          ],
          "ranks": [
            {
              "modifiers": [
                {
                  "stat": "spellPowerPct",
                  "value": 3
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "elementDamagePct",
                  "value": 12,
                  "element": "fire"
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "spellPowerPct",
                  "value": 5
                },
                {
                  "stat": "elementDamagePct",
                  "value": 10,
                  "element": "fire"
                }
              ]
            }
          ]
        },
        {
          "id": "bullet_time",
          "name": "Bullet Time",
          "icon": "refresh",
          "trees": [
            "destruction",
            "kairos"
          ],
          "ranks": [
            {
              "modifiers": [
                {
                  "stat": "spellPowerPct",
                  "value": 4
                }
              ]
            },
            {
              "procs": [
                {
                  "kind": "slow",
                  "chancePct": 20,
                  "slowPct": 25,
                  "ms": 1200
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "spellPowerPct",
                  "value": 8
                },
                {
                  "stat": "cooldownPct",
                  "value": 4
                }
              ]
            }
          ]
        },
        {
          "id": "long_odds",
          "name": "Long Odds",
          "icon": "star",
          "trees": [
            "destruction",
            "wager"
          ],
          "ranks": [
            {
              "modifiers": [
                {
                  "stat": "critChancePct",
                  "value": 4
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "critDamagePct",
                  "value": 10
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "critChancePct",
                  "value": 5
                },
                {
                  "stat": "spellPowerPct",
                  "value": 4
                }
              ]
            }
          ]
        },
        {
          "id": "last_ember",
          "name": "Last Ember",
          "icon": "flame",
          "trees": [
            "destruction",
            "survivor"
          ],
          "ranks": [
            {
              "modifiers": [
                {
                  "stat": "maxHp",
                  "value": 8
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "spellPowerPct",
                  "value": 3
                },
                {
                  "stat": "armour",
                  "value": 3
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "maxHp",
                  "value": 10
                },
                {
                  "stat": "spellPowerPct",
                  "value": 6
                }
              ]
            }
          ]
        },
        {
          "id": "wall_watch",
          "name": "Wall Watch",
          "icon": "eye",
          "trees": [
            "destruction",
            "defender"
          ],
          "ranks": [
            {
              "modifiers": [
                {
                  "stat": "armour",
                  "value": 4
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "spellPowerPct",
                  "value": 4
                },
                {
                  "stat": "armour",
                  "value": 3
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "spellPowerPct",
                  "value": 5
                },
                {
                  "stat": "armour",
                  "value": 4
                }
              ]
            }
          ]
        },
        {
          "id": "grave_hour",
          "name": "Grave Hour",
          "icon": "refresh",
          "trees": [
            "bonechoir",
            "kairos"
          ],
          "ranks": [
            {
              "modifiers": [
                {
                  "stat": "cooldownPct",
                  "value": 4
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "elementDamagePct",
                  "value": 12,
                  "element": "frost"
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "cooldownPct",
                  "value": 5
                },
                {
                  "stat": "spellPowerPct",
                  "value": 6
                }
              ]
            }
          ]
        },
        {
          "id": "grave_gamble",
          "name": "Grave Gamble",
          "icon": "star",
          "trees": [
            "bonechoir",
            "wager"
          ],
          "ranks": [
            {
              "modifiers": [
                {
                  "stat": "critChancePct",
                  "value": 4
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "spellPowerPct",
                  "value": 6
                },
                {
                  "stat": "critDamagePct",
                  "value": 8
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "critChancePct",
                  "value": 5
                },
                {
                  "stat": "elementDamagePct",
                  "value": 10,
                  "element": "frost"
                }
              ]
            }
          ]
        },
        {
          "id": "undying_choir",
          "name": "Undying Choir",
          "icon": "sparkles",
          "trees": [
            "bonechoir",
            "survivor"
          ],
          "ranks": [
            {
              "modifiers": [
                {
                  "stat": "maxHp",
                  "value": 10
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "spellVampPct",
                  "value": 4
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "maxHp",
                  "value": 12
                },
                {
                  "stat": "armour",
                  "value": 5
                }
              ]
            }
          ]
        },
        {
          "id": "bone_rampart",
          "name": "Bone Rampart",
          "icon": "shield",
          "trees": [
            "bonechoir",
            "defender"
          ],
          "ranks": [
            {
              "modifiers": [
                {
                  "stat": "armour",
                  "value": 4
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "flatDamageReduction",
                  "value": 1
                },
                {
                  "stat": "spellPowerPct",
                  "value": 5
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "armour",
                  "value": 6
                },
                {
                  "stat": "maxHp",
                  "value": 8
                }
              ]
            }
          ]
        },
        {
          "id": "fates_clock",
          "name": "Fate's Clock",
          "icon": "refresh",
          "trees": [
            "kairos",
            "wager"
          ],
          "ranks": [
            {
              "modifiers": [
                {
                  "stat": "critChancePct",
                  "value": 4
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "cooldownPct",
                  "value": 4
                },
                {
                  "stat": "critDamagePct",
                  "value": 8
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "critChancePct",
                  "value": 6
                },
                {
                  "stat": "attackSpeedPct",
                  "value": 5
                }
              ]
            }
          ]
        },
        {
          "id": "borrowed_time",
          "name": "Borrowed Time",
          "icon": "refresh",
          "trees": [
            "kairos",
            "survivor"
          ],
          "ranks": [
            {
              "modifiers": [
                {
                  "stat": "maxHp",
                  "value": 10
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "flatDamageReduction",
                  "value": 1
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "maxHp",
                  "value": 12
                },
                {
                  "stat": "moveSpeedPct",
                  "value": 6
                }
              ]
            }
          ]
        },
        {
          "id": "still_wall",
          "name": "Still Wall",
          "icon": "target",
          "trees": [
            "kairos",
            "defender"
          ],
          "ranks": [
            {
              "modifiers": [
                {
                  "stat": "armour",
                  "value": 4
                }
              ]
            },
            {
              "procs": [
                {
                  "kind": "slow",
                  "chancePct": 20,
                  "slowPct": 30,
                  "ms": 1500
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "armour",
                  "value": 6
                },
                {
                  "stat": "flatDamageReduction",
                  "value": 1
                }
              ]
            }
          ]
        },
        {
          "id": "all_in",
          "name": "All In",
          "icon": "flame",
          "trees": [
            "wager",
            "survivor"
          ],
          "ranks": [
            {
              "modifiers": [
                {
                  "stat": "critChancePct",
                  "value": 4
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "critDamagePct",
                  "value": 10
                },
                {
                  "stat": "maxHp",
                  "value": 8
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "critChancePct",
                  "value": 5
                },
                {
                  "stat": "flatDamageReduction",
                  "value": 1
                }
              ]
            }
          ]
        },
        {
          "id": "house_edge",
          "name": "House Edge",
          "icon": "star",
          "trees": [
            "wager",
            "defender"
          ],
          "ranks": [
            {
              "modifiers": [
                {
                  "stat": "critChancePct",
                  "value": 3
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "critDamagePct",
                  "value": 8
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "critChancePct",
                  "value": 5
                },
                {
                  "stat": "armour",
                  "value": 5
                }
              ]
            }
          ]
        },
        {
          "id": "hold_the_line",
          "name": "Hold the Line",
          "icon": "shield",
          "trees": [
            "survivor",
            "defender"
          ],
          "ranks": [
            {
              "modifiers": [
                {
                  "stat": "armour",
                  "value": 4
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "maxHp",
                  "value": 10
                }
              ]
            },
            {
              "modifiers": [
                {
                  "stat": "armour",
                  "value": 6
                },
                {
                  "stat": "flatDamageReduction",
                  "value": 1
                }
              ]
            }
          ]
        }
      ]
    },
    "spells": {
      "spells": [
        {
          "id": "fire_bolt",
          "name": "Fire Bolt",
          "shortLabel": "Fire",
          "mechanicType": "projectile",
          "castableInDefense": true,
          "cooldownMs": 0,
          "channelMs": 0,
          "castMs": 650,
          "baseDamage": 40,
          "damageType": "fire",
          "onHit": {
            "dotDps": 6,
            "dotMs": 2500
          },
          "knockbackWu": 70,
          "projectileSpeedWu": 320
        },
        {
          "id": "ice_bolt",
          "name": "Ice Bolt",
          "shortLabel": "Ice",
          "mechanicType": "projectile",
          "castableInDefense": true,
          "cooldownMs": 0,
          "channelMs": 0,
          "castMs": 350,
          "baseDamage": 32,
          "damageType": "frost",
          "onHit": {
            "slowPct": 0.7,
            "slowMs": 5000
          },
          "knockbackWu": 20,
          "projectileSpeedWu": 450
        },
        {
          "id": "lightning_bolt",
          "name": "Lightning Bolt",
          "shortLabel": "Bolt",
          "mechanicType": "projectile",
          "castableInDefense": true,
          "cooldownMs": 3000,
          "channelMs": 0,
          "castMs": 250,
          "baseDamage": 25,
          "damageType": "lightning",
          "knockbackWu": 190,
          "projectileSpeedWu": 600
        },
        {
          "id": "fire_nova",
          "name": "Fire Nova",
          "shortLabel": "Nova",
          "mechanicType": "blast",
          "castableInDefense": true,
          "cooldownMs": 18000,
          "channelMs": 0,
          "baseDamage": 46,
          "damageType": "fire",
          "onHit": {
            "dotDps": 8,
            "dotMs": 2000
          },
          "blastRadiusWu": 140
        },
        {
          "id": "heal",
          "name": "Heal",
          "shortLabel": "Heal",
          "mechanicType": "heal",
          "castableInDefense": true,
          "cooldownMs": 12000,
          "channelMs": 1000,
          "healAmount": 50,
          "targetMode": "self"
        },
        {
          "id": "flash_heal",
          "name": "Flash Heal",
          "shortLabel": "Flash",
          "mechanicType": "heal",
          "castableInDefense": true,
          "cooldownMs": 4000,
          "channelMs": 0,
          "castMs": 200,
          "healAmount": 19,
          "targetMode": "self"
        },
        {
          "id": "water_bolt",
          "name": "Water Bolt",
          "shortLabel": "Water",
          "mechanicType": "projectile",
          "castableInDefense": true,
          "cooldownMs": 400,
          "channelMs": 0,
          "castMs": 0,
          "baseDamage": 6,
          "damageType": "water",
          "knockbackWu": 60,
          "projectileSpeedWu": 700
        },
        {
          "id": "arc_bomb",
          "name": "Arc Bomb",
          "shortLabel": "Bomb",
          "mechanicType": "projectile_aoe",
          "castableInDefense": true,
          "cooldownMs": 4500,
          "channelMs": 0,
          "castMs": 750,
          "baseDamage": 50,
          "damageType": "fire",
          "knockbackWu": 150,
          "projectileSpeedWu": 150,
          "blastRadiusWu": 90
        },
        {
          "id": "swing",
          "name": "Swing",
          "shortLabel": "Swing",
          "mechanicType": "tracking_swing",
          "castableInDefense": true,
          "cooldownMs": 300,
          "channelMs": 0,
          "baseDamage": 20,
          "damageType": "impact",
          "knockbackWu": 250,
          "targetMode": "enemy"
        },
        {
          "id": "rend",
          "name": "Rend",
          "shortLabel": "Rend",
          "mechanicType": "swing",
          "castableInDefense": true,
          "cooldownMs": 600,
          "channelMs": 0,
          "castMs": 200,
          "baseDamage": 14,
          "damageType": "impact",
          "onHit": {
            "dotDps": 18,
            "dotMs": 4000
          },
          "knockbackWu": 250
        },
        {
          "id": "cone_of_cold",
          "name": "Cone Of Cold",
          "shortLabel": "Cold",
          "mechanicType": "cone",
          "castableInDefense": true,
          "cooldownMs": 5000,
          "channelMs": 0,
          "baseDamage": 20,
          "damageType": "frost",
          "onHit": {
            "slowPct": 0.9,
            "slowMs": 6000
          },
          "knockbackWu": 15
        },
        {
          "id": "cone_of_fire",
          "name": "Cone Of Fire",
          "shortLabel": "Cone",
          "mechanicType": "channeled_cone",
          "castableInDefense": true,
          "cooldownMs": 6000,
          "channelMs": 750,
          "castMs": 0,
          "baseDamage": 72,
          "damageType": "fire",
          "onHit": {
            "dotDps": 5,
            "dotMs": 5000
          },
          "knockbackWu": 70
        },
        {
          "id": "fire_blast",
          "name": "Fire Blast",
          "shortLabel": "Blast",
          "mechanicType": "blast",
          "castableInDefense": true,
          "cooldownMs": 4000,
          "channelMs": 0,
          "baseDamage": 35,
          "damageType": "fire",
          "blastRadiusWu": 50,
          "targetMode": "ground"
        },
        {
          "id": "blizzard",
          "name": "Blizzard",
          "shortLabel": "Bliz",
          "mechanicType": "channeled",
          "castableInDefense": true,
          "cooldownMs": 1500,
          "channelMs": 3000,
          "castMs": 150,
          "baseDamage": 64,
          "damageType": "frost",
          "onHit": {
            "slowPct": 0.7,
            "slowMs": 2000
          },
          "blastRadiusWu": 100,
          "targetMode": "ground"
        },
        {
          "id": "meteor",
          "name": "Meteor",
          "shortLabel": "Met",
          "mechanicType": "blast",
          "castableInDefense": true,
          "cooldownMs": 20000,
          "channelMs": 0,
          "castMs": 900,
          "baseDamage": 90,
          "damageType": "fire",
          "onHit": {
            "dotDps": 15,
            "dotMs": 4000
          },
          "blastRadiusWu": 100,
          "targetMode": "ground"
        },
        {
          "id": "frost_nova",
          "name": "Frost Nova",
          "shortLabel": "Frost",
          "mechanicType": "blast",
          "castableInDefense": true,
          "cooldownMs": 7000,
          "channelMs": 0,
          "baseDamage": 0,
          "damageType": "frost",
          "onHit": {
            "rootMs": 5800
          },
          "blastRadiusWu": 110
        },
        {
          "id": "ice_wall",
          "name": "Ice Wall",
          "shortLabel": "Wall",
          "mechanicType": "ice_wall",
          "castableInDefense": true,
          "cooldownMs": 12000,
          "channelMs": 0,
          "damageType": "frost"
        },
        {
          "id": "flamestrike",
          "name": "Flamestrike",
          "shortLabel": "Strike",
          "mechanicType": "blast",
          "castableInDefense": true,
          "cooldownMs": 8500,
          "channelMs": 0,
          "castMs": 500,
          "baseDamage": 50,
          "damageType": "fire",
          "onHit": {
            "dotDps": 6,
            "dotMs": 3000
          },
          "blastRadiusWu": 78,
          "targetMode": "ground",
          "lingerMs": 3000
        },
        {
          "id": "shadowform",
          "name": "Shadowform",
          "shortLabel": "Shade",
          "mechanicType": "buff",
          "castableInDefense": true,
          "cooldownMs": 15000,
          "channelMs": 0,
          "damageType": "impact"
        },
        {
          "id": "deep_freeze",
          "name": "Deep Freeze",
          "shortLabel": "Freeze",
          "mechanicType": "instant_targeted",
          "castableInDefense": true,
          "cooldownMs": 9000,
          "channelMs": 0,
          "castMs": 200,
          "baseDamage": 80,
          "damageType": "frost",
          "onHit": {
            "dotDps": 7,
            "dotMs": 4000,
            "stunMs": 7000
          },
          "knockbackWu": 0,
          "targetMode": "enemy"
        },
        {
          "id": "chain_lightning",
          "name": "Chain Lightning",
          "shortLabel": "Chain",
          "mechanicType": "tracking_projectile",
          "castableInDefense": true,
          "cooldownMs": 4500,
          "channelMs": 0,
          "castMs": 450,
          "baseDamage": 18,
          "damageType": "lightning",
          "onHit": {
            "stunMs": 700
          },
          "knockbackWu": 110,
          "projectileSpeedWu": 420,
          "targetMode": "enemy"
        },
        {
          "id": "blink",
          "name": "Blink",
          "shortLabel": "Blink",
          "mechanicType": "blink",
          "castableInDefense": true,
          "cooldownMs": 10000,
          "channelMs": 0,
          "damageType": "impact"
        },
        {
          "id": "combustion",
          "name": "Combustion",
          "shortLabel": "Comb",
          "mechanicType": "instant_targeted",
          "castableInDefense": true,
          "cooldownMs": 8000,
          "channelMs": 0,
          "castMs": 450,
          "baseDamage": 22,
          "damageType": "fire",
          "onHit": {
            "dotDps": 2.5,
            "dotMs": 3500
          },
          "knockbackWu": 110,
          "blastRadiusWu": 64,
          "targetMode": "enemy"
        }
      ]
    },
    "consumables": {
      "items": {
        "minor_healing_potion": {
          "name": "Minor Healing Potion",
          "kind": "heal",
          "price": 20,
          "maxStack": 5,
          "cooldownMs": 1500,
          "healHp": 50
        },
        "healing_potion": {
          "name": "Healing Potion",
          "kind": "heal",
          "price": 40,
          "maxStack": 5,
          "cooldownMs": 1500,
          "healHp": 120
        },
        "fire_bomb": {
          "name": "Fire Bomb",
          "kind": "bomb",
          "price": 25,
          "maxStack": 5,
          "cooldownMs": 2000,
          "bomb": {
            "damage": 60,
            "radiusWu": 90,
            "rangeWu": 320,
            "damageType": "fire",
            "knockbackWu": 120,
            "throwMs": 280,
            "projectile": "spellArcBomb",
            "blast": "spellFireNova",
            "dotDps": 5,
            "dotMs": 3000
          }
        },
        "frost_bomb": {
          "name": "Frost Bomb",
          "kind": "bomb",
          "price": 25,
          "maxStack": 5,
          "cooldownMs": 2000,
          "bomb": {
            "damage": 42,
            "radiusWu": 100,
            "rangeWu": 320,
            "damageType": "frost",
            "knockbackWu": 60,
            "throwMs": 280,
            "projectile": "spellIceBolt",
            "blast": "spellBlizzard",
            "slowPct": 45,
            "slowMs": 2500
          }
        },
        "thunder_bomb": {
          "name": "Thunder Bomb",
          "kind": "bomb",
          "price": 35,
          "maxStack": 5,
          "cooldownMs": 2000,
          "bomb": {
            "damage": 52,
            "radiusWu": 80,
            "rangeWu": 320,
            "damageType": "lightning",
            "knockbackWu": 160,
            "throwMs": 280,
            "projectile": "spellLightningBolt",
            "blast": "spellShockwave",
            "stunMs": 800
          }
        }
      }
    },
    "shops": {
      "trader": {
        "title": "Trader",
        "itemCount": 6,
        "minItemLevelOffset": 0,
        "maxItemLevelOffset": 2,
        "priceMulPct": 125,
        "rarityWeights": {
          "common": 15,
          "magic": 52,
          "rare": 25,
          "epic": 7,
          "legendary": 1
        },
        "rerollCost": 0,
        "requestCount": 3,
        "typeWeights": {
          "weapons": 25,
          "armour": 60,
          "jewellery": 15
        },
        "typeSubtypeWeights": {
          "weapons": {
            "meleeWeapon": 70,
            "rangedWeapon": 30
          },
          "jewellery": {
            "ring": 70,
            "trinket": 30
          }
        },
        "guaranteedJewelleryFromLevel": 4,
        "requests": {
          "payoutPct": 150,
          "kindWeights": {
            "base": 50,
            "type": 35,
            "unique": 15
          },
          "minRarityWeights": {
            "magic": 45,
            "rare": 40,
            "epic": 15
          }
        },
        "levels": [
          {
            "itemCount": 7,
            "rerollCost": 20
          },
          {
            "itemCount": 8,
            "priceMulPct": 115,
            "rerollCost": 18,
            "rarityWeights": {
              "common": 10,
              "magic": 50,
              "rare": 30,
              "epic": 9,
              "legendary": 1
            }
          },
          {
            "itemCount": 9,
            "priceMulPct": 105,
            "maxItemLevelOffset": 3,
            "rerollCost": 15,
            "requestCount": 4,
            "rarityWeights": {
              "common": 5,
              "magic": 45,
              "rare": 35,
              "epic": 13,
              "legendary": 2
            }
          }
        ],
        "consumables": [
          {
            "id": "minor_healing_potion",
            "qty": 3,
            "chancePct": 100
          },
          {
            "id": "healing_potion",
            "qty": 2,
            "chancePct": 40
          },
          {
            "id": "fire_bomb",
            "qty": 2,
            "chancePct": 70
          },
          {
            "id": "frost_bomb",
            "qty": 2,
            "chancePct": 45
          },
          {
            "id": "thunder_bomb",
            "qty": 2,
            "chancePct": 35
          }
        ]
      },
      "blacksmith": {
        "title": "Blacksmith",
        "priceMulPct": 100,
        "stockCount": 0,
        "stockItemLevelOffset": 0,
        "stockRarityWeights": {
          "magic": 1
        },
        "unlockNightsEarly": 0,
        "levels": [
          {
            "priceMulPct": 90,
            "stockCount": 1,
            "stockRarityWeights": {
              "magic": 80,
              "rare": 20
            }
          },
          {
            "priceMulPct": 85,
            "stockCount": 2,
            "stockItemLevelOffset": 1,
            "unlockNightsEarly": 1,
            "stockRarityWeights": {
              "magic": 60,
              "rare": 40
            }
          },
          {
            "priceMulPct": 80,
            "stockCount": 3,
            "stockItemLevelOffset": 2,
            "unlockNightsEarly": 2,
            "stockRarityWeights": {
              "magic": 40,
              "rare": 45,
              "epic": 15
            }
          }
        ],
        "items": [
          {
            "baseId": "rusty_sword",
            "unlockNight": 1
          },
          {
            "baseId": "sling",
            "unlockNight": 1
          },
          {
            "baseId": "leather_cap",
            "unlockNight": 1
          },
          {
            "baseId": "padded_vest",
            "unlockNight": 1
          },
          {
            "baseId": "worn_boots",
            "unlockNight": 1
          },
          {
            "baseId": "iron_sword",
            "unlockNight": 3
          },
          {
            "baseId": "hand_axe",
            "unlockNight": 3
          },
          {
            "baseId": "short_bow",
            "unlockNight": 3
          },
          {
            "baseId": "iron_helm",
            "unlockNight": 3
          },
          {
            "baseId": "leather_gloves",
            "unlockNight": 1
          },
          {
            "baseId": "spear",
            "unlockNight": 3
          },
          {
            "baseId": "crossbow",
            "unlockNight": 5
          },
          {
            "baseId": "chainmail",
            "unlockNight": 5
          },
          {
            "baseId": "chain_leggings",
            "unlockNight": 5
          },
          {
            "baseId": "steel_sword",
            "unlockNight": 7
          },
          {
            "baseId": "war_hammer",
            "unlockNight": 5
          },
          {
            "baseId": "long_bow",
            "unlockNight": 7
          },
          {
            "baseId": "steel_helm",
            "unlockNight": 9
          },
          {
            "baseId": "plate_cuirass",
            "unlockNight": 9
          },
          {
            "baseId": "iron_gauntlets",
            "unlockNight": 5
          },
          {
            "baseId": "heavy_crossbow",
            "unlockNight": 9
          },
          {
            "baseId": "plated_gauntlets",
            "unlockNight": 11
          },
          {
            "baseId": "plated_greaves",
            "unlockNight": 11
          },
          {
            "baseId": "runed_blade",
            "unlockNight": 12
          },
          {
            "baseId": "war_bow",
            "unlockNight": 12
          },
          {
            "baseId": "warded_boots",
            "unlockNight": 13
          },
          {
            "baseId": "knight_helm",
            "unlockNight": 13
          },
          {
            "baseId": "great_axe",
            "unlockNight": 14
          },
          {
            "baseId": "mithril_cuirass",
            "unlockNight": 15
          },
          {
            "baseId": "arbalest",
            "unlockNight": 16
          }
        ],
        "consumables": [
          {
            "id": "minor_healing_potion",
            "unlockNight": 1
          },
          {
            "id": "fire_bomb",
            "unlockNight": 2
          },
          {
            "id": "healing_potion",
            "unlockNight": 5
          }
        ]
      }
    },
    "buildings": {
      "wall": {
        "maxLevel": 8,
        "costByLevel": [
          50,
          80,
          120,
          180,
          250,
          320,
          400,
          480
        ],
        "effect": "wallHpMax"
      },
      "trader": {
        "maxLevel": 3,
        "costByLevel": [
          60,
          120,
          200
        ],
        "effect": "shopLevel"
      },
      "blacksmith": {
        "maxLevel": 3,
        "costByLevel": [
          80,
          140,
          220
        ],
        "effect": "shopLevel"
      },
      "yard": {
        "maxLevel": 3,
        "costByLevel": [
          15,
          45,
          90
        ],
        "effect": "fortifyLevel"
      }
    },
    "structures": {
      "buildRowMin": 2,
      "buildRowMax": 17,
      "buildRowMinYard3": 1,
      "buildRowMaxYard3": 18,
      "heroClearingColMin": 3,
      "heroClearingColMax": 5,
      "heroClearingRowMin": 10,
      "heroClearingRowMax": 11,
      "refundPct": 70,
      "ruinRebuildPct": 50,
      "repairGoldPerHp": 0.075,
      "repairChargePct": 30,
      "structureWinWearPct": 10,
      "yardUnlockNight": 3,
      "maxStructuresByYardLevel": [
        8,
        14,
        20
      ],
      "tierByYardLevel": [
        1,
        2,
        3
      ],
      "maxSavedLayouts": 8,
      "layoutNameMaxLen": 24,
      "sandboxMaxStructures": 20,
      "turretBoltSpeedWu": 420,
      "breach": {
        "defaultDetourCells": 30,
        "detourScale": 1,
        "hysteresis": 0.75,
        "committedDiscount": 0.5,
        "maxDetourCells": 200,
        "structureDmgMul": 2,
        "stallBreachMs": 1500
      },
      "types": {
        "palisade": {
          "label": "Palisade",
          "w": 1,
          "h": 1,
          "solid": true,
          "yardLevel": 1,
          "maxPerLayout": 0,
          "levels": [
            {
              "hp": 120,
              "cost": 8
            },
            {
              "hp": 220,
              "cost": 13
            },
            {
              "hp": 360,
              "cost": 20
            }
          ]
        },
        "spike_trap": {
          "label": "Spike Trap",
          "w": 1,
          "h": 1,
          "solid": false,
          "yardLevel": 1,
          "maxPerLayout": 0,
          "levels": [
            {
              "hp": 0,
              "cost": 10,
              "damage": 20,
              "cooldownMs": 700,
              "charges": 12
            },
            {
              "hp": 0,
              "cost": 15,
              "damage": 32,
              "cooldownMs": 700,
              "charges": 16
            },
            {
              "hp": 0,
              "cost": 23,
              "damage": 48,
              "cooldownMs": 700,
              "charges": 20
            }
          ]
        },
        "tar_pit": {
          "label": "Tar Pit",
          "w": 1,
          "h": 1,
          "solid": false,
          "yardLevel": 2,
          "maxPerLayout": 0,
          "levels": [
            {
              "hp": 0,
              "cost": 13,
              "slowPct": 45,
              "slowMs": 1500,
              "cooldownMs": 500,
              "charges": 60
            },
            {
              "hp": 0,
              "cost": 18,
              "slowPct": 55,
              "slowMs": 1500,
              "cooldownMs": 500,
              "charges": 90
            },
            {
              "hp": 0,
              "cost": 25,
              "slowPct": 65,
              "slowMs": 1500,
              "cooldownMs": 500,
              "charges": 120
            }
          ]
        },
        "powder_keg": {
          "label": "Powder Keg",
          "w": 1,
          "h": 1,
          "solid": true,
          "yardLevel": 2,
          "maxPerLayout": 4,
          "heroDetonateMul": 1.5,
          "rebuyPct": 50,
          "levels": [
            {
              "hp": 40,
              "cost": 18,
              "damage": 90,
              "radiusWu": 80,
              "triggerWu": 40,
              "charges": 1
            },
            {
              "hp": 60,
              "cost": 23,
              "damage": 140,
              "radiusWu": 80,
              "triggerWu": 40,
              "charges": 1
            },
            {
              "hp": 80,
              "cost": 33,
              "damage": 200,
              "radiusWu": 80,
              "triggerWu": 40,
              "charges": 1
            }
          ]
        },
        "arrow_turret": {
          "label": "Arrow Turret",
          "w": 1,
          "h": 1,
          "solid": true,
          "yardLevel": 1,
          "maxPerLayout": 0,
          "levels": [
            {
              "hp": 90,
              "cost": 23,
              "damage": 8,
              "cooldownMs": 700,
              "rangeWu": 260
            },
            {
              "hp": 140,
              "cost": 30,
              "damage": 11,
              "cooldownMs": 700,
              "rangeWu": 260
            },
            {
              "hp": 200,
              "cost": 45,
              "damage": 15,
              "cooldownMs": 700,
              "rangeWu": 260
            }
          ]
        },
        "ballista": {
          "label": "Ballista",
          "w": 2,
          "h": 2,
          "solid": true,
          "yardLevel": 2,
          "maxPerLayout": 0,
          "levels": [
            {
              "hp": 160,
              "cost": 55,
              "damage": 45,
              "cooldownMs": 2200,
              "rangeWu": 420,
              "minRangeWu": 100,
              "pierce": 3
            },
            {
              "hp": 240,
              "cost": 60,
              "damage": 65,
              "cooldownMs": 2200,
              "rangeWu": 420,
              "minRangeWu": 100,
              "pierce": 3
            },
            {
              "hp": 340,
              "cost": 80,
              "damage": 90,
              "cooldownMs": 2200,
              "rangeWu": 420,
              "minRangeWu": 100,
              "pierce": 3
            }
          ]
        }
      }
    },
    "loot": {
      "inventoryCapacity": 40,
      "sellBackPct": 30,
      "lostNightGoldPct": 40,
      "tables": {
        "nightWon": {
          "minRolls": 2,
          "maxRolls": 3,
          "rollsByLevel": [
            {
              "fromLevel": 1,
              "minRolls": 2,
              "maxRolls": 3
            },
            {
              "fromLevel": 6,
              "minRolls": 2,
              "maxRolls": 4
            },
            {
              "fromLevel": 13,
              "minRolls": 3,
              "maxRolls": 4
            },
            {
              "fromLevel": 20,
              "minRolls": 3,
              "maxRolls": 5
            }
          ],
          "firstRollRarityMul": {
            "common": 0.5,
            "magic": 1.5,
            "rare": 2.5,
            "epic": 3,
            "legendary": 3
          },
          "minItemLevelOffset": -1,
          "maxItemLevelOffset": 0,
          "rarityByLevel": [
            {
              "fromLevel": 1,
              "weights": {
                "common": 80,
                "magic": 20
              }
            },
            {
              "fromLevel": 3,
              "weights": {
                "common": 65,
                "magic": 28,
                "rare": 7
              }
            },
            {
              "fromLevel": 6,
              "weights": {
                "common": 50,
                "magic": 35,
                "rare": 12,
                "epic": 3
              }
            },
            {
              "fromLevel": 9,
              "weights": {
                "common": 42,
                "magic": 38,
                "rare": 15,
                "epic": 4,
                "legendary": 1
              }
            },
            {
              "fromLevel": 14,
              "weights": {
                "common": 36,
                "magic": 39,
                "rare": 18,
                "epic": 5.5,
                "legendary": 1.5
              }
            }
          ]
        },
        "nightLost": {
          "minRolls": 0,
          "maxRolls": 0,
          "minItemLevelOffset": -1,
          "maxItemLevelOffset": 0,
          "rarityByLevel": [
            {
              "fromLevel": 1,
              "weights": {
                "common": 80,
                "magic": 20
              }
            },
            {
              "fromLevel": 4,
              "weights": {
                "common": 60,
                "magic": 32,
                "rare": 8
              }
            }
          ]
        }
      }
    },
    "gameplay": {
      "wall": {
        "baseHp": 100,
        "hpPerLevel": 50,
        "campaignWinWear": 2
      },
      "nightEnd": {
        "winHealHp": 10
      },
      "waves": {
        "eliteHpMul": 2
      },
      "spawn": {
        "marginXWu": 36,
        "southInsetWu": 96,
        "jitterYWu": 24
      },
      "combat": {
        "dotTickMs": 250,
        "minSlowSpeedMul": 0.1,
        "enemyKnockbackDecayMs": 260,
        "knockbackWeightBaseline": 100,
        "enemyProjectileKnockbackMul": 0.65,
        "enemyProjectileHitSlackPx": 6,
        "playerProjectileHitSlackPx": 6,
        "lobOvershootPx": 12,
        "lobMinTravelPx": 80
      },
      "feel": {
        "novaFlashDurationMs": 320,
        "novaFlashStartAlpha": 0.9,
        "novaFlashScaleEnd": 1.25,
        "impactTelegraphMs": 360,
        "chainLightningHoldMs": 280,
        "consumableToastHoldMs": 700,
        "consumableToastFadeMs": 500,
        "consumableToastRisePx": 24,
        "townStatusMs": 2200
      },
      "audio": {
        "playerMeleeSlashVolume": 0.52,
        "enemyMeleeSlashVolume": 0.48,
        "fireWhooshVolume": 0.55,
        "coinSpendVolume": 0.58,
        "coinGainVolume": 0.62,
        "uiPanelVolume": 0.5,
        "uiClickVolume": 0.35,
        "uiSellVolume": 0.6,
        "uiEquipVolume": 0.6,
        "uiUpgradeVolume": 0.6,
        "uiErrorVolume": 0.5
      }
    },
    "player": {
      "moveSpeedWu": 100,
      "maxHp": 100,
      "meleeWindupMs": 120,
      "meleeActiveMs": 120,
      "meleeFxStartMs": 120,
      "meleeFxDurationMs": 120,
      "meleeRecoveryMs": 260,
      "meleeStrikeRangeWu": 93,
      "meleeEngageTargetRadiusWu": 14,
      "meleeActivationSlackWu": 6,
      "meleeArcDeg": 121,
      "meleeDamage": 15,
      "critChancePct": 10,
      "critDamagePct": 50,
      "rangedWindupMs": 100,
      "rangedActiveMs": 50,
      "rangedRecoveryMs": 380,
      "rangedDamage": 12,
      "rangedMaxRangeWu": 340,
      "projectileSpeedWu": 420,
      "meleeKnockbackWu": 250,
      "rangedKnockbackWu": 110,
      "autoAttackRangedRange": 300,
      "targetTapRadiusWu": 56,
      "playerHitInvulnMs": 0,
      "nightSpawnInvulnMs": 1000,
      "endlessPanelDefaultConcurrent": 1,
      "bodyRadiusWu": 21
    },
    "enemy-ai": {
      "playerAggroRadiusWu": 320,
      "playerChaseMemoryMs": 2000,
      "wallVelocityBlendMs": 420,
      "northWallMeleeStandoffWu": 32,
      "pathing": {
        "waypointRadiusWu": 14,
        "replanMs": 450,
        "stallMs": 400,
        "stallProgressWu": 3
      },
      "retreat": {
        "probeDistPx": 44,
        "defaultGoalWu": 96,
        "sidestepSpeedMul": 0.85,
        "blendReachWu": 72,
        "blendMinWeight": 0.05
      },
      "javelineer": {
        "strafeProbeDistPx": 44,
        "rangeApproachBlend": 0.38,
        "rangeRetreatBlend": 0.48,
        "closeRetreatBlend": 0.68,
        "idealRangeNudge": 0.2,
        "idealBandFrac": 0.4,
        "closeRetreatSpeedMul": 1.1,
        "closeRetreatExtraWu": 48,
        "closeRetreatMinWu": 72,
        "approachSpeedMul": 1.08,
        "bandRetreatMinSpeedMul": 1.02,
        "bandRetreatMinWu": 56,
        "wallRetreatSpeedMul": 1.05,
        "wallRetreatExtraWu": 40,
        "wallRetreatMinWu": 64
      },
      "stationaryRanged": {
        "wallRetreatSpeedMul": 0.65,
        "wallRetreatMinWu": 56,
        "playerRetreatSpeedMul": 0.82,
        "playerRetreatMinWu": 64,
        "followSpeedMul": 0.9
      },
      "arrowRainArcher": {
        "followSpeedMul": 0.92,
        "wallRetreatSpeedMul": 0.65,
        "wallRetreatMinWu": 56,
        "playerRetreatSpeedMul": 0.85,
        "playerRetreatMinWu": 64
      },
      "rangedHybrid": {
        "retreatSpeedMul": 1.05,
        "retreatMinWu": 72,
        "meleeChaseSpeedMul": 1.08,
        "closeChaseSpeedMul": 1.05,
        "kiteRetreatSpeedMul": 0.88,
        "kiteRetreatMinWu": 64,
        "kiteFollowSpeedMul": 0.92
      },
      "lobber": {
        "retreatSpeedMul": 0.78,
        "retreatMinWu": 64,
        "followSpeedMul": 0.9
      },
      "ward": {
        "chaseSpeedMul": 0.82
      }
    },
    "entity-physics": {
      "enemyPathClearanceMarginWu": 9,
      "staticObstacleNavClearanceWu": 18,
      "knockbackVelocityCapMult": 1.35
    },
    "spell_input": {
      "castInterruptStickAngleDeg": 35,
      "stickMovingMagnitudeEps": 0.12,
      "groundAimFacingRangeFrac": 0.55,
      "groundAimEnemyRadiusFrac": 0.25,
      "instantTargetFallbackPx": 40,
      "enemyTapRadiusWu": 26,
      "groundTapAutoCastSpellIds": [
        "blizzard",
        "fire_blast",
        "flamestrike",
        "meteor"
      ]
    },
    "hit-flash": {
      "durationMs": 190,
      "families": {
        "arcane": {
          "tint": 10376959,
          "mode": "fill",
          "peakAlpha": 0.9,
          "colorFade": false,
          "alphaFade": true
        },
        "physical": {
          "tint": 16777215,
          "mode": "fill",
          "peakAlpha": 1,
          "colorFade": false,
          "alphaFade": true
        },
        "fire": {
          "tint": 16724738,
          "mode": "multiply",
          "peakAlpha": 1,
          "colorFade": true,
          "alphaFade": true
        },
        "frost": {
          "tint": 10075895,
          "mode": "multiply",
          "peakAlpha": 1,
          "colorFade": true,
          "alphaFade": true
        },
        "shadow": {
          "tint": 10976637,
          "mode": "multiply",
          "peakAlpha": 1,
          "colorFade": true,
          "alphaFade": true
        },
        "water": {
          "tint": 7254992,
          "mode": "multiply",
          "peakAlpha": 1,
          "colorFade": true,
          "alphaFade": true
        },
        "lightning": {
          "tint": 16761446,
          "mode": "fill",
          "peakAlpha": 1,
          "colorFade": false,
          "alphaFade": true
        }
      }
    },
    "damage-numbers": {
      "enabled": true,
      "maxActive": 32,
      "aggregateWindowMs": 120,
      "offsetY": -6,
      "anchorHeightFrac": 0.4,
      "critFill": "#ff7a00",
      "incomingFill": "#ff3b30",
      "styles": {
        "physical": {
          "fill": "#f4f4f5",
          "stroke": "#18181b",
          "strokeThickness": 4,
          "fontSize": 18,
          "critFontSize": 26,
          "motion": {
            "durationMs": 800,
            "fadeStartT": 0.45,
            "driftY": -36,
            "driftX": 0,
            "popScale": 1.35,
            "popMs": 120,
            "critPopScale": 1.7
          }
        },
        "fire": {
          "fill": "#ff8a2a",
          "stroke": "#4a1a00",
          "strokeThickness": 4,
          "fontSize": 18,
          "critFontSize": 26,
          "motion": {
            "durationMs": 740,
            "fadeStartT": 0.45,
            "driftY": -36,
            "driftX": 0,
            "popScale": 1.4,
            "popMs": 120,
            "critPopScale": 1.7,
            "flickerHz": 14
          }
        },
        "frost": {
          "fill": "#c8eeff",
          "stroke": "#16324a",
          "strokeThickness": 4,
          "fontSize": 18,
          "critFontSize": 26,
          "motion": {
            "durationMs": 920,
            "fadeStartT": 0.45,
            "driftY": -28,
            "driftX": 0,
            "popScale": 1.2,
            "popMs": 120,
            "critPopScale": 1.7
          }
        },
        "lightning": {
          "fill": "#ffe566",
          "stroke": "#3f2a00",
          "strokeThickness": 4,
          "fontSize": 18,
          "critFontSize": 26,
          "motion": {
            "durationMs": 680,
            "fadeStartT": 0.45,
            "driftY": -36,
            "driftX": 0,
            "popScale": 1.45,
            "popMs": 120,
            "critPopScale": 1.7,
            "jitterPx": 3
          }
        },
        "water": {
          "fill": "#7dd3fc",
          "stroke": "#0c4a6e",
          "strokeThickness": 4,
          "fontSize": 18,
          "critFontSize": 26,
          "motion": {
            "durationMs": 860,
            "fadeStartT": 0.45,
            "driftY": -36,
            "driftX": 0,
            "popScale": 1.35,
            "popMs": 120,
            "critPopScale": 1.7,
            "waveAmp": 8,
            "waveHz": 2.2
          }
        },
        "shadow": {
          "fill": "#c9a7ff",
          "stroke": "#241436",
          "strokeThickness": 4,
          "fontSize": 18,
          "critFontSize": 26,
          "motion": {
            "durationMs": 900,
            "fadeStartT": 0.45,
            "driftY": -26,
            "driftX": 0,
            "popScale": 1.2,
            "popMs": 120,
            "critPopScale": 1.7,
            "waveAmp": 4,
            "waveHz": 1.6
          }
        },
        "arcane": {
          "fill": "#bd8cff",
          "stroke": "#1c0039",
          "strokeThickness": 4,
          "fontSize": 18,
          "critFontSize": 26,
          "motion": {
            "durationMs": 840,
            "fadeStartT": 0.45,
            "driftY": -34,
            "driftX": 0,
            "popScale": 1.3,
            "popMs": 120,
            "critPopScale": 1.7,
            "waveAmp": 3,
            "waveHz": 3.2
          }
        },
        "heal": {
          "fill": "#4ade80",
          "stroke": "#052e16",
          "strokeThickness": 4,
          "fontSize": 18,
          "critFontSize": 26,
          "prefix": "+",
          "motion": {
            "durationMs": 900,
            "fadeStartT": 0.45,
            "driftY": -42,
            "driftX": 0,
            "popScale": 1.25,
            "popMs": 120,
            "critPopScale": 1.7
          }
        },
        "blocked": {
          "fill": "#dbe4ee",
          "stroke": "#0f172a",
          "strokeThickness": 4,
          "fontSize": 16,
          "critFontSize": 20,
          "motion": {
            "durationMs": 700,
            "fadeStartT": 0.45,
            "driftY": -22,
            "driftX": 0,
            "popScale": 1.2,
            "popMs": 110,
            "critPopScale": 1.3
          }
        }
      }
    },
    "defense-maps": {
      "defaultMapId": "night-field",
      "maps": [
        {
          "id": "night-field",
          "field": {
            "cols": 9,
            "rows": 22
          },
          "obstacles": [
            {
              "tileX": 1,
              "tileY": 3,
              "textureKey": "obstacle_wide_slab"
            },
            {
              "tileX": 7,
              "tileY": 4,
              "textureKey": "obstacle_tall_rock"
            },
            {
              "tileX": 1,
              "tileY": 15,
              "textureKey": "obstacle_rubble_low"
            },
            {
              "tileX": 7,
              "tileY": 16,
              "textureKey": "obstacle_boulder_sm"
            },
            {
              "tileX": 4,
              "tileY": 2,
              "textureKey": "obstacle_boulder_med"
            },
            {
              "tileX": 6,
              "tileY": 11,
              "textureKey": "obstacle_boulder_sm"
            },
            {
              "tileX": 3,
              "tileY": 10,
              "textureKey": "obstacle_boulder_med"
            },
            {
              "tileX": 4,
              "tileY": 8,
              "textureKey": "obstacle_rubble_low"
            }
          ]
        }
      ]
    },
    "town_buildings": {
      "town_special_gallows_square": {
        "label": "Gallows Square",
        "width": 96,
        "height": 56,
        "startsNight": true
      },
      "town_special_haunted_well": {
        "label": "Haunted Well",
        "width": 56,
        "height": 56,
        "opensEndlessMode": true
      },
      "town_special_moon_brazier": {
        "label": "Moon Brazier",
        "width": 64,
        "height": 64,
        "opensShop": "blacksmith"
      },
      "town_special_plague_clinic": {
        "label": "Plague Clinic",
        "width": 64,
        "height": 64,
        "opensWavePlanner": true
      },
      "town_market_stall": {
        "label": "Night Market",
        "width": 64,
        "height": 64,
        "opensShop": "trader"
      },
      "town_market_stall_daylit": {
        "label": "Daylit Market",
        "width": 48,
        "height": 56,
        "opensSaveMenu": true
      },
      "town_special_witchlight_beacon": {
        "label": "Witchlight Beacon",
        "width": 64,
        "height": 96,
        "upgradeId": "wall"
      },
      "town_special_witchlight_beacon_daylit": {
        "label": "Daylit Beacon",
        "width": 40,
        "height": 64,
        "opensSpellBar": true
      },
      "town_special_traitwright_hall": {
        "label": "Traitwright's Hall",
        "width": 64,
        "height": 64,
        "opensTraitwright": true
      },
      "town_special_gravewright_yard": {
        "label": "Gravewright's Yard",
        "width": 64,
        "height": 64,
        "opensFortify": true,
        "upgradeId": "yard"
      }
    },
    "town_layout": {
      "buildingDisplayScale": 1,
      "slots": [
        {
          "buildingId": "town_special_gallows_square",
          "x": 270,
          "y": 856.8
        },
        {
          "buildingId": "town_market_stall_daylit",
          "x": 97.2,
          "y": 943.2
        },
        {
          "buildingId": "town_market_stall",
          "x": 97.2,
          "y": 732
        },
        {
          "buildingId": "town_special_witchlight_beacon_daylit",
          "x": 462,
          "y": 511.2
        },
        {
          "buildingId": "town_special_witchlight_beacon",
          "x": 270,
          "y": 415.2
        },
        {
          "buildingId": "town_special_plague_clinic",
          "x": 462,
          "y": 703.2
        },
        {
          "buildingId": "town_special_haunted_well",
          "x": 97.2,
          "y": 501.6
        },
        {
          "buildingId": "town_special_moon_brazier",
          "x": 442.8,
          "y": 943.2
        },
        {
          "buildingId": "town_special_traitwright_hall",
          "x": 392,
          "y": 744
        },
        {
          "buildingId": "town_special_gravewright_yard",
          "x": 275,
          "y": 1000
        }
      ]
    }
  }
};
