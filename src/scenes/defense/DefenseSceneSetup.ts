/**
 * A night's startup in `DefenseScene`, as an ordered list of steps. The scene's
 * `create()` calls `runNightSetup`, so a change to when something happens edits
 * this file only. The steps are functions, not scene methods, to keep the scene
 * a thin coordinator (`.cursor/rules/defense-scene.mdc`).
 */

import { showChainLightningFx } from "../../combat/fx/ChainLightningFx";
import {
  showGearAuraPulseFx,
  showGearDetonationFx,
} from "../../combat/fx/GearReactionFx";
import {
  applyDamage,
  playerProcHit,
  playerTalentHit,
  setPlayerHitGuardSink,
  structureHit,
} from "../../combat/rules/DamageSystem";
import { applyHealAmount } from "../../combat/rules/SpellEffects";
import { contractAlliesJoinNight } from "../../systems/contractAlliesJoinNight";
import { setPlayerDamagedEnemySink } from "../../combat/rules/allyAggro";
import { applyEnemyKnockbackFrom } from "../../combat/rules/enemyKnockback";
import {
  noteLifeStealHeal,
  setLifeStealHealSink,
  setLifeStealSink,
} from "../../combat/rules/lifeSteal";
import { setSpellVampSink } from "../../combat/rules/spellVamp";
import { talentLifestealScale } from "../../combat/rules/talentHooks";
import { northWallAttackY } from "../../config";
import { defenseWallFieldSign } from "../../config/defense";
import { playerTuning } from "../../config/player";
import type { DataStore } from "../../core/data/DataStore";
import { getDataStore, getSave, setSave } from "../../core/registryKeys";
import {
  cycleAllySquadOrderOnSave,
  normalizeAllySquadOrder,
  writeAllySquadOrder,
} from "../../core/save/allySquadOrder";
import { saveProgress } from "../../core/save/autoSave";
import { applyPixelRenderDebugSettings } from "../../core/render/pixelRenderDebug";
import { DEBUG_MENU_CLOSE } from "../../debug/debugMenuLifecycle";
import { isE2EEnabled } from "../../e2e/e2eMode";
import { e2eWallHpOverride } from "../../e2e/wallHpOverride";
import {
  gearSpellVampPct,
  setGearEffectHost,
  setGearEnemyLookup,
  setGearPlayerLookup,
  takeLifestealHeal,
} from "../../gear/gearRuntime";
import { applySpellDirectHitProcs } from "../../gear/gearProcs";
import { INPUT_MODALITY_CHANGED } from "../../input/inputModality";
import { configureSceneInput } from "../../input/inputTuning";
import { getStructuresConfig } from "../../structures/structuresConfig";
import {
  applyNightBuffMods,
  effectiveWallHpMax,
} from "../../systems/applyNightBuffMods";
import {
  setTalentPlayer,
  setTalentSceneHooks,
  talentCombatAbilities,
} from "../../talents/talentCombat";
import { coinHeadsSpellVampPct } from "../../talents/talentCoin";
import {
  lowHpSpellVampPct,
  noteAllyDeath,
  noteAllyHit,
  requiemSpellVampPct,
  resetAllyTalentState,
  summonMaxHpBonus,
  summonedMaxHpPct,
} from "../../talents/talentBoneChoir";
import { applySaveLoadout } from "../../talents/talentRuntime";
import { GroundTargetReticle } from "../../ui/hud/GroundTargetReticle";
import { TargetIndicator } from "../../ui/hud/TargetIndicator";
import { reportFatal } from "../../ui/panels/FatalErrorPanel";
import { createSaveFailureNotice } from "../../ui/panels/SaveFailureNotice";
import type { DefenseScene } from "../DefenseScene";
import {
  ensureNightExtras,
  ensureNightReady,
  isNightReady,
} from "../loading/GameAssetLoader";
import { DefenseAllies } from "./DefenseAllies";
import { DefenseContractAllies } from "./DefenseContractAllies";
import { DefenseConsumables } from "./DefenseConsumables";
import { DefenseDebugOverlays } from "./DefenseDebugOverlays";
import { createEnemyBreachInfoLookup } from "./DefenseEnemyBreach";
import { poolDefenseEnemy } from "./DefenseEnemySpawner";
import { defenseEnemyTarget, solidBlocks } from "./DefenseEnemyTargets";
import type { DefenseFrameHost } from "./DefenseFrameTick";
import {
  createDefenseHudController,
  type DefenseHudBuild,
} from "./DefenseHudController";
import {
  defenseRunModeStrategy,
  type DefenseRunModeStrategy,
} from "./DefenseRunModes";
import { resetDefenseRun } from "./DefenseRunReset";
import { resolveArmourNight } from "../../gear/itemStats";
import {
  ensureDefenseSaveSpellBar,
  resolveDefenseRunSetup,
  type DefenseRunSetup,
} from "./DefenseRunSetup";
import { publishDefenseE2eState } from "./DefenseSceneHosts";
import { startDefenseSpawnPlanWhenReady } from "./DefenseSpawnPlan";
import { DefenseSpellDirector } from "./DefenseSpellDirector";
import { createRunStructures } from "./DefenseStructures";
import { installStructureHpInspector } from "./DefenseStructureHpInspector";
import { DefenseWallDefenses } from "./DefenseWallDefenses";
import { DefenseTargeting } from "./DefenseTargeting";
import { CurrentTargetRing } from "./CurrentTargetRing";
import { fireTurretShot } from "./DefenseTurretShots";
import {
  bindPlayerObstacleCorrection,
  bootstrapDefenseWorld,
  type DefenseWorldBootstrapResult,
} from "./DefenseWorldBootstrap";
import { TalentHudFx } from "./TalentHudFx";
import { wireFrostArmorDefense } from "./frostArmorDefense";
import { applyTalentMeleeSwing } from "./talentWeaponHits";

/** What `prepareNight` hands the steps that need the data store and run setup. */
interface NightPreparation {
  store: DataStore;
  setup: DefenseRunSetup;
  runMode: DefenseRunModeStrategy;
}

/**
 * What the steps read of the scene's own fields, as the values stand now. The
 * scene keeps those fields private and answers here instead.
 */
interface NightSceneAccess {
  /** The consumable belt on screen, so a restart can retire it. */
  consumables: () => DefenseConsumables | null;
  /** The spell director, which the services step builds after the HUD. */
  spellDirector: () => DefenseSpellDirector;
}

/** The HUD build and the talent FX it owns. */
interface NightHud {
  hud: DefenseHudBuild;
  talentFx: TalentHudFx;
}

/** What the scene assigns from the HUD step: the build, its FX and the belt. */
interface NightHudHandles {
  build: DefenseHudBuild;
  talentFx: TalentHudFx;
  consumables: DefenseConsumables;
}

/** The services the late steps build, for the scene to assign. */
interface NightServices {
  targetIndicator: TargetIndicator;
  spellDirector: DefenseSpellDirector;
  frameHost: DefenseFrameHost;
  debugOverlays: DefenseDebugOverlays;
}

/** A finished step's handles. The scene assigns its own fields from these. */
export type NightHandles =
  | { step: "run"; runMode: DefenseRunModeStrategy }
  | { step: "world"; world: DefenseWorldBootstrapResult }
  | { step: "hud"; hud: NightHudHandles }
  | { step: "services"; services: NightServices };

/**
 * Run the night's startup steps in order. Each step is the function of that
 * name below, so a change to when something happens edits this list only. A
 * step hands back what it built and the scene assigns its own fields.
 */
export function runNightSetup(
  scene: DefenseScene,
  access: NightSceneAccess,
  adopt: (handles: NightHandles) => void,
): void {
  const { store, setup, runMode } = prepareNight(scene);
  adopt({ step: "run", runMode });
  const world = buildNightWorld(scene, setup);
  adopt({ step: "world", world });
  placeNightStructures(scene, store, setup, world);
  const night = buildNightHud(scene, world, setup, access);
  raiseNightAllies(scene, store, setup);
  adopt({ step: "hud", hud: createHudHandles(scene, world, night, access) });
  const services = createCombatServices(scene, world, night.hud);
  adopt({ step: "services", services });
  armSpawnPlan(scene, store, setup);
  installShutdownHooks(scene);
}

/** Save, run mode, wall HP and reward: the state the night is built from. */
function prepareNight(scene: DefenseScene): NightPreparation {
  configureSceneInput(scene);
  // A night can start before the Town prefetch settles its deferred art: Town's
  // loader stops with Town, so the scene re-queues the effect sheets and SFX
  // that are still missing (the night gate does not wait for them).
  ensureNightExtras(scene);
  scene.fallenStructureUids.clear();
  applyPixelRenderDebugSettings(scene.game);
  scene.run.save = { ...getSave(scene.registry) };
  ensureDefenseSaveSpellBar(scene.run.save);
  const store = getDataStore(scene.registry);
  scene.run.nightMods = applyNightBuffMods(scene.run.save, store.nightBuffs);
  const setup = resolveDefenseRunSetup(
    scene.registry,
    store,
    scene.run.save.night,
  );
  applySaveLoadout(
    scene.run.save,
    undefined,
    undefined,
    resolveArmourNight(scene.run.save.night, {
      endless: setup.endless,
      wavePlanner: setup.wavePlanner,
    }),
  );
  resetDefenseRun(scene.run, {
    combat: scene.combat,
    groundAim: scene.groundAimCtl,
  });
  // Every night starts at full max wall HP, scaled by active night buffs.
  scene.run.wallHp = effectiveWallHpMax(
    scene.run.save.townWallHpMax,
    scene.run.nightMods,
  );
  scene.run.save.townWallHp = scene.run.wallHp;
  scene.run.wallHpStart = scene.run.wallHp;
  // E2E wall HP pin: a capture of a settled crowd needs a wall that holds.
  const e2eWallHp = e2eWallHpOverride(scene.registry);
  if (e2eWallHp !== null) {
    scene.run.wallHp = Math.max(scene.run.wallHp, e2eWallHp);
    scene.run.wallHpStart = scene.run.wallHp;
  }
  scene.run.endlessSelections = setup.endlessSelections;
  scene.run.endlessInfiniteHp = setup.endlessInfiniteHp;
  scene.run.wavePlannerMode = setup.wavePlanner;
  scene.run.reverseSiegeMode = setup.reverseSiege;
  scene.run.reverseSiegeActivityId = setup.reverseSiegeActivityId;
  // Daytime outings start at full HP, matching adventure bootstrap.
  if (setup.reverseSiege) {
    scene.run.save.player.hp = scene.run.save.player.hpMax;
  }
  const runMode = defenseRunModeStrategy(
    setup.reverseSiege
      ? "reverseSiege"
      : setup.wavePlanner
        ? "wavePlanner"
        : (setup.endlessSelections?.length ?? 0) > 0
          ? "endless"
          : "campaign",
  );
  scene.run.rewardGold = setup.rewardGold;
  scene.run.jackpotGold = 0;
  return { store, setup, runMode };
}

/** Player, wall band, enemy group and the scene hooks their combat reads. */
function buildNightWorld(
  scene: DefenseScene,
  setup: DefenseRunSetup,
): DefenseWorldBootstrapResult {
  const world = bootstrapDefenseWorld({
    scene,
    night: scene.run.save.night,
    playerHpMax: scene.run.save.player.hpMax,
    endless: setup.endless,
    noWall: setup.reverseSiege,
    onPlayerHit: (amount, hit) => scene.run.telemetry.recordTaken(hit, amount),
    onPlayerHealed: (amount) => scene.run.telemetry.recordHealed(amount),
  });
  setPlayerHitGuardSink({
    dodged: () => scene.run.telemetry.recordDodge(),
    mitigated: (incoming, landed) =>
      scene.run.telemetry.recordMitigated(incoming, landed),
  });
  scene.run.player = world.player;
  scene.run.wallBand = world.wallBand;
  setTalentPlayer(world.player.damageable);
  installTalentHooks(scene);
  // Drift: enemies are scenery to walk through, not bodies to bump into.
  if (talentCombatAbilities().enemyPhase) {
    world.playerEnemyCollider.active = false;
  }
  scene.run.playerInvulnMs = world.playerInvulnMs;
  scene.run.obstacleBlockers = [...world.obstacleBlockers];
  scene.run.obstacleGroup = world.obstacleGroup;
  // Enemy shells are retired on death and pooled as `filterDeadEnemies`
  // removes them, so a listed enemy is never handed to a new spawn.
  scene.run.onEnemyRemoved = (enemy) => {
    // Ignite can leave a permanent burn behind; do not keep it for a shell.
    scene.run.enemySpellStatus.clear(enemy.id);
    scene.waveProgress.slain += 1;
    poolDefenseEnemy(scene.enemySpawnerHost(), enemy);
  };
  bindPlayerObstacleCorrection(
    scene,
    () => scene.run.player,
    () => scene.run.obstacleBlockers,
  );
  return world;
}

/** The talent hooks: what the trees read from and run on this night. */
function installTalentHooks(scene: DefenseScene): void {
  setTalentSceneHooks({
    controlStatus: (id) => ({
      rooted: scene.run.enemySpellStatus.isRooted(id),
      stunned: scene.run.enemySpellStatus.isStunned(id),
      slowed: scene.run.enemySpellStatus.isSlowed(id),
    }),
    spawnKeg: (targetId) => scene.spawnPowderKeg(targetId),
    applyBurn: (targetId, dps, ms) => scene.applyIgnite(targetId, dps, ms),
    applyBleed: (targetId, totalDamage, ms) =>
      scene.applyBleed(targetId, totalDamage, ms),
    isBurning: (enemyId) => scene.run.enemySpellStatus.isBurning(enemyId),
    inMeleeRange: (enemyId, extraWu) =>
      scene.talentEnemyInMeleeRange(enemyId, extraWu),
    enemiesInRange: (rangeWu) => scene.talentEnemiesInRange(rangeWu),
    healAllies: (healPct) => scene.run.allies?.healAll(healPct),
    applySpellBurn: (targetId, totalDamage, ms) =>
      scene.applySpellBurn(targetId, totalDamage, ms),
    applySpellDirectHitProcs: (enemyId) =>
      applySpellDirectHitProcs({
        enemyId,
        status: scene.run.enemySpellStatus,
      }),
    applyBrittle: (enemyId, pct, ms) =>
      scene.run.enemySpellStatus.applyBrittle(enemyId, pct, ms),
    brittleDamageTakenMult: (enemyId, type) =>
      scene.run.enemySpellStatus.brittleDamageTakenMult(enemyId, type),
    detonateBurn: (targetId, damage, radiusWu) =>
      scene.detonateBurn(targetId, damage, radiusWu),
    castFreeSpell: (spellId, radiusMult) =>
      scene.castTalentFreeSpell(spellId, radiusMult),
    castFreeSpellBurst: (spellId, casts, intervalMs) => {
      for (let i = 0; i < casts; i++) {
        scene.time.delayedCall(i * intervalMs, () =>
          scene.castTalentFreeSpell(spellId),
        );
      }
    },
    reflectHit: (attackerId, amount, stunMs) =>
      scene.reflectTalentHit(attackerId, amount, stunMs),
    stunLine: (targetId, stunMs, widthWu, lengthWu) =>
      scene.stunTalentLine(targetId, stunMs, widthWu, lengthWu),
    coinFlip: (heads, jackpotGold) => {
      // Jackpot: a won flip banks gold, paid only if the night is won.
      if (jackpotGold > 0) scene.run.jackpotGold += jackpotGold;
      scene.showCoinFlip(heads, jackpotGold);
    },
    rebuke: (weaponDamagePct, maxHpPct, knockbackWu, radiusWu) => {
      // Thunderous Rebuke: a lightning shockwave centred on the player.
      const body = scene.run.player;
      const px = body.sprite.x;
      const py = body.sprite.y;
      const radius = scene.wu(radiusWu);
      const amount =
        (playerTuning().meleeDamage * weaponDamagePct) / 100 +
        (body.damageable.maxHp * maxHpPct) / 100;
      const grid = scene.getNavGrid();
      for (const target of scene.enemyTargets()) {
        const reach = target.radius + radius;
        if (Math.hypot(target.x - px, target.y - py) > reach) continue;
        // The shockwave is centred on the player: a wall blocks it.
        if (solidBlocks(grid, px, py, target.x, target.y)) continue;
        applyDamage(
          target.damageable,
          playerTalentHit(amount, "lightning", "instant", {
            sourceId: "thunderous_rebuke",
          }),
        );
        applyEnemyKnockbackFrom(target.enemy, px, py, knockbackWu);
      }
      scene.combat.flashNova(px, py, radius);
    },
  });
}

/** The night's build: the saved structures, their telemetry and the nav grid. */
function placeNightStructures(
  scene: DefenseScene,
  store: DataStore,
  setup: DefenseRunSetup,
  world: DefenseWorldBootstrapResult,
): void {
  const runStructures = createRunStructures({
    scene,
    save: scene.run.save,
    setup,
    obstacleGroup: world.obstacleGroup,
    obstacleBlockers: scene.run.obstacleBlockers,
    registerWorld: world.registerWorldDraw,
    enemyBreachInfo: createEnemyBreachInfoLookup(store),
    onSolidDestroyed: (fallen) => {
      scene.run.telemetry.recordStructureLost(fallen.typeId, scene.time.now);
      scene.onStructureFell(fallen.uid);
    },
    onDamaged: (amount, typeId) => {
      scene.run.telemetry.recordStructureTaken(typeId, amount);
      scene.run.telemetry.recordLanded("structures", amount);
    },
  });
  scene.run.structures = runStructures;
  scene.run.wallDefenses =
    setup.endless || setup.reverseSiege
      ? null
      : new DefenseWallDefenses({
          scene,
          registry: scene.registry,
          enemies: () => scene.run.enemies,
          enemySpellStatus: scene.run.enemySpellStatus,
          wallLevel: scene.run.save.buildings.wall,
          wallDefenseChoices: scene.run.save.wallDefenseChoices,
          wallHp: () => scene.run.wallHp,
          wallHpStart: scene.run.wallHpStart,
          wu: (n) => scene.wu(n),
          registerWorldDraw: world.registerWorldDraw,
        });
  if (runStructures) {
    // The report names a structure's kind from the uid its hits carry.
    const structureCfg = getStructuresConfig();
    scene.run.telemetry.registerStructures(
      runStructures.runtimes.map((r) => ({
        uid: r.uid,
        id: r.typeId,
        label: structureCfg.types[r.typeId].label,
      })),
    );
  }
  scene.rebuildNavGrid();
}

/** HUD, minimap and controls, plus the gear lookups and effect host. */
function buildNightHud(
  scene: DefenseScene,
  world: DefenseWorldBootstrapResult,
  setup: DefenseRunSetup,
  access: NightSceneAccess,
): NightHud {
  const talentFx = new TalentHudFx(scene, world.registerUiDraw, (go) =>
    world.registerWorldDraw(go),
  );

  const hud = createDefenseHudController({
    scene,
    save: scene.run.save,
    player: scene.run.player,
    endless: setup.endless,
    wavePlanner: setup.wavePlanner,
    reverseSiege: setup.reverseSiege,
    registerUiDraw: world.registerUiDraw,
    onManualAttack: () => {
      if (scene.run.playerCanAct) scene.combat.manualAttack();
    },
    onSpellCastRequest: (id) => scene.onSpellCastRequest(id),
    onSpellAutoCastToggle: (slot) =>
      access.spellDirector().onSpellAutoCastToggle(slot),
    onGroundCastArm: (id, pointer) => scene.onGroundCastArm(id, pointer),
    onGroundCastCancel: () => scene.cancelPendingGroundCast(),
    onOpenDebugMenu: () => scene.openDebugMenu(),
    onLeaveEndless: () => scene.leaveTrainingRun(),
    onUsePotion: () => access.consumables()?.use("heal"),
    onUseBomb: () => access.consumables()?.use("bomb"),
    onUseActive: (abilityId) => scene.useActiveAbility(abilityId),
    onRevive: () => {
      if (scene.run.nightEnded) return;
      scene.run.allies?.raiseZombie();
    },
    getAutoAttackEnabled: () => scene.run.autoAttackEnabled,
    setAutoAttackEnabled: (on) => {
      scene.run.autoAttackEnabled = on;
    },
    getSquadOrder: () => normalizeAllySquadOrder(scene.run.save.allySquadOrder),
    onCycleSquadOrder: () => {
      const next = cycleAllySquadOrderOnSave(scene.run.save);
      const live = getSave(scene.registry);
      writeAllySquadOrder(live, next);
      setSave(scene.registry, live);
      saveProgress(live);
      scene.run.contractAllies?.setSquadOrder(next);
    },
  });
  scene.run.safe = hud.safe;
  scene.run.spellCaster = hud.spellCaster;
  scene.run.castBar = hud.castBar;
  scene.run.spellBar = hud.spellBar;
  setGearEnemyLookup(
    (id) => scene.run.enemies.find((e) => e.id === id)?.damageable,
  );
  setGearPlayerLookup(() => scene.run.player?.damageable);
  // Reaction mechanics (thermal shock, stormchain, soulflare, arc aura) read
  // positions, enemy states and a damage sink through scene host.
  installGearEffects(scene, world);
  return { hud, talentFx };
}

/** The gear effect host the reaction mechanics read this night through. */
function installGearEffects(
  scene: DefenseScene,
  world: DefenseWorldBootstrapResult,
): void {
  setGearEffectHost({
    playerPosition: () =>
      scene.run.player
        ? { x: scene.run.player.sprite.x, y: scene.run.player.sprite.y }
        : null,
    enemiesNear: (x, y, radiusWu, limit, excludeId) => {
      const radius = scene.wu(radiusWu);
      return scene.run.enemies
        .filter((e) => e.damageable.alive && e.id !== excludeId)
        .map((e) => ({
          id: e.id,
          distance: Math.hypot(e.sprite.x - x, e.sprite.y - y),
        }))
        .filter((e) => e.distance <= radius)
        .sort((a, b) => a.distance - b.distance)
        .slice(0, limit)
        .map((e) => e.id);
    },
    damageEnemy: (id, amount, damageType) => {
      const enemy = scene.run.enemies.find((e) => e.id === id);
      if (!enemy?.damageable.alive) return;
      applyDamage(
        enemy.damageable,
        playerProcHit(amount, damageType, "instant", { sourceId: "gear" }),
      );
    },
    isChilled: (id) => scene.run.enemySpellStatus.isChilled(id),
    isBurning: (id) => scene.run.enemySpellStatus.isBurning(id),
    applyStun: (id, ms) => scene.run.enemySpellStatus.applyStun(id, ms),
    showArc: (from, ids) => {
      const hops = ids
        .map((id) => scene.run.enemies.find((e) => e.id === id))
        .filter((e) => e !== undefined)
        .map((e) => ({ x: e.sprite.x, y: e.sprite.y }));
      showChainLightningFx(scene, from, hops, (go) =>
        world.registerWorldDraw(go),
      );
    },
    showAuraPulse: (x, y, radiusWu, damageType) =>
      showGearAuraPulseFx(scene, x, y, scene.wu(radiusWu), damageType, (go) =>
        world.registerWorldDraw(go),
      ),
    showDetonation: (x, y, radiusWu, damageType) =>
      showGearDetonationFx(scene, x, y, scene.wu(radiusWu), damageType, (go) =>
        world.registerWorldDraw(go),
      ),
  });
}

/** Bone Choir: the night's allies and the combat sinks the trees read. */
function raiseNightAllies(
  scene: DefenseScene,
  store: DataStore,
  setup: DefenseRunSetup,
): void {
  // Bone Choir: raise the night's roster from the gear and talent state the
  // run already applied, and wire the two combat sinks the tree's identity
  // hangs on (spell vamp heals, and the wraith's held target).
  scene.run.allies?.clear();
  scene.run.contractAllies?.clear();
  scene.allyNameplates.clear();
  resetAllyTalentState();
  // Undying: every living ally carries a share of the player's max HP. The
  // bonus goes when the ally does, including a roster cleared by the night.
  const dropSummonedMaxHp = (allies: number): void => {
    const perAllyPct = summonedMaxHpPct();
    if (perAllyPct <= 0 || allies <= 0) return;
    const body = scene.run.player.damageable;
    const lost = ((playerTuning().maxHp * perAllyPct) / 100) * allies;
    body.maxHp = Math.max(1, body.maxHp - lost);
    body.hp = Math.min(body.hp, body.maxHp);
  };
  scene.run.allies = new DefenseAllies({
    scene,
    wu: (n) => scene.wu(n),
    timeNow: () => scene.time.now,
    player: () => ({
      x: scene.run.player.sprite.x,
      y: scene.run.player.sprite.y,
      damageable: scene.run.player.damageable,
    }),
    enemies: () => scene.run.enemies,
    navGrid: () => scene.getNavGrid(),
    obstacles: () => scene.run.obstacleBlockers,
    applySlow: (id, pct, ms) =>
      scene.run.enemySpellStatus.applySlow(id, pct, ms),
    healPlayer: (n) => applyHealAmount(scene.run.player.damageable, n),
    onBodyRescue: () => scene.run.telemetry.recordBodyRescue(),
    onWraithRetarget: () => scene.run.telemetry.recordWraithRetarget(),
    onSummon: () => {
      scene.run.telemetry.recordAllyRaised();
      const perAllyPct = summonedMaxHpPct();
      const bonus =
        summonMaxHpBonus() + (playerTuning().maxHp * perAllyPct) / 100;
      if (bonus <= 0) return;
      const body = scene.run.player.damageable;
      body.maxHp += bonus;
      body.hp = Math.min(body.maxHp, body.hp + bonus);
    },
    onAllyDeath: () => {
      scene.run.telemetry.recordAllyLost();
      dropSummonedMaxHp(1);
      noteAllyDeath(scene.run.player.damageable.maxHp);
    },
    onAlliesCleared: dropSummonedMaxHp,
    applyCurse: (id, pct, ms) =>
      scene.run.enemySpellStatus.applyCurse(id, pct, ms),
    onAllyHit: (allyId) => noteAllyHit(allyId),
    bounds: () => scene.physics.world.bounds,
  });
  scene.run.allies.spawnNight();
  scene.run.contractAllies = new DefenseContractAllies({
    scene,
    wu: (n) => scene.wu(n),
    player: () => ({
      x: scene.run.player.sprite.x,
      y: scene.run.player.sprite.y,
      damageable: scene.run.player.damageable,
    }),
    enemies: () => scene.run.enemies,
    navGrid: () => scene.getNavGrid(),
    obstacles: () => scene.run.obstacleBlockers,
    bounds: () => scene.physics.world.bounds,
    applySlow: (id, pct, ms) =>
      scene.run.enemySpellStatus.applySlow(id, pct, ms, { raw: true }),
    onAllyDeathAt: (x, y) => scene.run.allies?.raiseBoneWall(x, y),
    threatFieldSign: () => defenseWallFieldSign(),
    squadOrder: () => normalizeAllySquadOrder(scene.run.save.allySquadOrder),
  });
  const contracts = scene.run.save.allies;
  if (
    contracts &&
    contractAlliesJoinNight({
      contracts,
      campaign: !setup.endless && !setup.wavePlanner,
    })
  ) {
    scene.run.contractAllies.spawnNight(contracts, store.allies, store.enemies);
  }
  setPlayerDamagedEnemySink((enemyId) =>
    scene.run.allies?.notePlayerDamaged(enemyId),
  );
  setSpellVampSink({
    ratePct: () => {
      const body = scene.run.player.damageable;
      return (
        gearSpellVampPct() +
        requiemSpellVampPct() +
        coinHeadsSpellVampPct() +
        lowHpSpellVampPct(body.hp, body.maxHp)
      );
    },
    heal: (n) => applyHealAmount(scene.run.player.damageable, n),
  });
  // Physical proc damage pays lifesteal through DamageSystem, not gearProcs.
  setLifeStealSink({
    healHit: (damage) => {
      const body = scene.run.player.damageable;
      const heal = takeLifestealHeal(
        damage,
        talentLifestealScale(body.hp, body.maxHp),
      );
      if (heal > 0) {
        const beforeHp = body.hp;
        applyHealAmount(body, heal);
        noteLifeStealHeal(body.hp - beforeHp);
      }
    },
  });
  setLifeStealHealSink((healed) => scene.run.telemetry.recordLifesteal(healed));
}

/** The belt, built on the HUD buttons; the scene assigns the handles it returns. */
function createHudHandles(
  scene: DefenseScene,
  world: DefenseWorldBootstrapResult,
  night: NightHud,
  access: NightSceneAccess,
): NightHudHandles {
  scene.run.leaveEndlessBtn = night.hud.leaveEndlessBtn;
  scene.run.stick = night.hud.stick;
  access.consumables()?.destroy();
  const consumables = new DefenseConsumables({
    scene,
    save: scene.run.save,
    player: scene.run.player,
    potionBtn: night.hud.potionBtn,
    bombBtn: night.hud.bombBtn,
    enemyTargets: () => scene.enemyTargets(),
    sightGrid: () => scene.getNavGrid(),
    focusEnemyId: () => scene.run.targeting?.focusEnemyId ?? null,
    enemySpellStatus: () => scene.run.enemySpellStatus,
    wu: (n) => scene.wu(n),
    flashNova: (x, y, r, def) => scene.combat.flashNova(x, y, r, def),
    registerWorldDraw: (go) => world.registerWorldDraw(go),
    registerUiDraw: world.registerUiDraw,
    canAct: () => scene.run.playerCanAct && scene.scene.isActive(),
  });
  return { build: night.hud, talentFx: night.talentFx, consumables };
}

/** Targeting, the spell director, the frame host and the input wiring. */
function createCombatServices(
  scene: DefenseScene,
  world: DefenseWorldBootstrapResult,
  hud: DefenseHudBuild,
): NightServices {
  const targetIndicator = new TargetIndicator(scene);
  world.registerWorldDraw(targetIndicator.worldRoot());
  scene.run.targeting = new DefenseTargeting({
    scene,
    registry: scene.registry,
    scale: scene.scale,
    input: scene.input,
    player: scene.run.player,
    navGrid: () => scene.getNavGrid(),
    getEnemies: () => scene.run.enemies,
    targetIndicator,
    uiBlockers: hud.uiBlockers,
    safe: scene.run.safe,
    wu: (n) => scene.wu(n),
  });
  const currentTargetRing = new CurrentTargetRing(
    scene,
    scene.run.targeting,
    () => scene.run.playerCanAct && scene.run.player.damageable.alive,
  );
  world.registerWorldDraw(currentTargetRing.worldGraphics());
  scene.run.groundReticle = new GroundTargetReticle(scene);
  world.registerWorldDraw(scene.run.groundReticle.worldGraphics());
  const spellDirector = new DefenseSpellDirector(scene.run);
  wireFrostArmorDefense(scene.run, scene.run);
  const frameHost: DefenseFrameHost = {
    scene,
    run: scene.run,
    combat: scene.combat,
    spellDirector,
    navGrid: () => scene.getNavGrid(),
    wu: (n) => scene.wu(n),
    onWeaponHit: (enemyId, damage, source) =>
      scene.onWeaponHit(enemyId, damage, source),
    onMeleeSwingLanded: () =>
      applyTalentMeleeSwing({
        reduceSpellCooldowns: (ms) => scene.run.spellCaster.reduceCooldowns(ms),
      }),
    enemyTarget: (e) => defenseEnemyTarget(e, (n) => scene.wu(n)),
    enemyTargets: () => scene.enemyTargets(),
    registerWorldDraw: (go) => world.registerWorldDraw(go),
  };
  scene.run.structures?.attachCombat({
    targets: () => scene.run.enemyTargetCache,
    hurt: (id, amount, damageType, delivery, sourceId) => {
      const target = scene.run.enemyTargetCache.find((t) => t.id === id);
      if (target?.damageable.alive) {
        applyDamage(
          target.damageable,
          structureHit(amount, damageType, delivery, { sourceId }),
        );
      }
    },
    // Structure slows ignore the hero's slow-strength talents.
    slow: (id, fraction, ms) =>
      scene.run.enemySpellStatus.applySlow(id, fraction, ms, { raw: true }),
    wu: (n) => scene.wu(n),
    playerProjectiles: () => scene.run.projectiles,
    heroSwingHits: (x, y, r) => scene.run.player.meleeSwingHitsCircle(x, y, r),
    wallY: () => northWallAttackY(scene.registry),
    fireTurretShot: (uid, shot, rangePx) =>
      fireTurretShot(
        {
          scene,
          projectiles: () => scene.run.projectiles,
          wu: (n) => scene.wu(n),
          registerWorldDraw: (go) => world.registerWorldDraw(go),
          nextId: scene.run.nextPlayerProjectileId,
        },
        uid,
        shot,
        rangePx,
      ),
  });
  const debugOverlays = new DefenseDebugOverlays({
    scene,
    run: scene.run,
    navGrid: () => scene.getNavGrid(),
    wu: (n) => scene.wu(n),
    registerWorldDraw: world.registerWorldDraw,
    registerUiDraw: world.registerUiDraw,
  });
  for (const go of scene.run.castBar.worldRoots()) {
    world.registerWorldDraw(go);
  }
  installStructureHpInspector(scene, world.registerWorldDraw);
  scene.input.on("pointerup", scene.onPointerUpBound);
  scene.input.on("pointerdown", scene.onPointerDownBound);
  scene.input.on("pointermove", scene.onPointerMoveBound);

  scene.events.on(INPUT_MODALITY_CHANGED, scene.onInputModalityChanged);
  scene.game.events.on(DEBUG_MENU_CLOSE, scene.onDebugMenuClose);
  return { targetIndicator, spellDirector, frameHost, debugOverlays };
}

/** Arm the wave once the field art is ready, and report a load failure. */
function armSpawnPlan(
  scene: DefenseScene,
  store: DataStore,
  setup: DefenseRunSetup,
): void {
  const { wave, endless, wavePlanner } = setup;
  // A night started before Town's gate settled (a debug or API start) has no
  // field art yet: wait for it instead of spawning enemies with no texture.
  // A ready night arms here and now.
  startDefenseSpawnPlanWhenReady(
    {
      scene,
      store,
      wave,
      endless,
      wavePlanner,
      reverseSiege: setup.reverseSiege,
      progress: scene.waveProgress,
      setSpawnPlanComplete: (done) => {
        scene.run.spawnPlanComplete = done;
      },
      spawnEnemyAt: (x, y, def, defId, hpOverride, wave) =>
        scene.spawnEnemyAt(x, y, def, defId, hpOverride, wave),
      ensureEndlessSpawnCap: () => scene.ensureEndlessSpawnCap(),
    },
    {
      isReady: () => isNightReady(scene.game, store),
      ensureReady: () => ensureNightReady(scene, store),
      onFailure: (error) => {
        if (!scene.scene?.isActive()) return;
        reportFatal(scene, {
          title: "Could not load defense",
          message: "Check your connection and try again.",
          error,
          onRetry: () => scene.scene.restart(),
          onClose: () => scene.scene.start("Town"),
        });
      },
    },
  );
}

/** Save-failure notice, E2E state and the shutdown hook. */
function installShutdownHooks(scene: DefenseScene): void {
  const saveNotice = createSaveFailureNotice(scene);
  scene.events.once("shutdown", () => saveNotice.destroy());

  if (isE2EEnabled()) publishDefenseE2eState(scene.e2e, false);

  scene.events.off("shutdown", scene.onDefenseShutdown);
  scene.events.once("shutdown", scene.onDefenseShutdown);
}
