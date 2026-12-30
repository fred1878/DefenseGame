import type Phaser from "phaser";
import { DEFENSE_UI_DEPTH } from "../../config/renderDepth";
import { PALETTE, PALETTE_CSS } from "../../ui/theme/uiPalette";
import { saveProgress } from "../../core/save/autoSave";
import { clearDefenseRunMode } from "../../core/defenseRunMode";
import type { SaveGame } from "../../core/save/saveTypes";
import { isE2EEnabled } from "../../e2e/e2eMode";
import { publishE2E } from "../../e2e/e2eGlobal";
import type { Player } from "../../entities/Player";
import { createTouchButton } from "../../ui/touch/touchButton";
import type { TouchButtonHandle } from "../../ui/touch/touchButton";
import { nightReturnButtonPosition } from "../../ui/layout/screenLayout";
import { scaleUiX } from "../../config/uiScale";
import type { SafeInsets } from "../../ui/layout/screenLayout";
import { playCoinDeltaSfx } from "../../audio/coinEconomySfx";
import {
  evaluateEndlessEnd,
  evaluateNightEnd,
  resolveCampaignNightEndSave,
  resolveRunExitSave,
  survivedPlayerHp,
} from "../../systems/nightEndRules";
import { resolveReverseSiegeEndSave } from "../../systems/reverseSiegeEndRules";
import { EMPTY_QUESTS } from "../../systems/questRules";
import { getGearCatalog } from "../../gear/gearCatalog";
import { nightRepairDiscountPct } from "../../systems/applyNightBuffMods";
import { trapChargeRepairDiscountPct } from "../../systems/materialCaps";
import { destroyFragileOnDeath } from "../../gear/deathEffects";
import { ownedUniqueIds } from "../../gear/inventory";
import {
  codexDiscoverNotice,
  newlyDiscoveredUniqueIds,
} from "../../gear/uniqueCodex";
import { rollNightDrops } from "../../gear/loot";
import { createRng, randomSeed } from "../../core/rng";
import { NightLootSummaryPanel } from "../../ui/panels/NightLootSummaryPanel";
import type { NightTelemetrySnapshot } from "../../combat/nightTelemetry";
import type { CampaignNightLossReason } from "../../systems/nightEndMessaging";
import type { DefenseNightEndHold } from "./DefenseNightEndHold";
import {
  simulatedNightEndHeadline,
  simulatedNightEndHudLines,
  trainingEndHeadline,
  trainingEndHudLines,
} from "../../systems/nightEndMessaging";
import { peekDataStore, setSave } from "../../core/registryKeys";
import {
  repairAllFullCost,
  repairAllStructures,
} from "../../structures/structureEconomy";
import { getStructuresConfig } from "../../structures/structuresConfig";
import {
  settleStructuresAtNightEnd,
  type StructureEndState,
  structureSummaryText,
} from "../../structures/structureNightEnd";
import type { PlacedStructure } from "../../structures/structureTypes";
import { tuning } from "../../tuning/gameTuning";
import type { DataStore } from "../../core/data/DataStore";
import type { GearCatalog } from "../../gear/gearTypes";
import {
  equipNightDrop,
  keptDropUids,
  nightLossTips,
  shatteredGearTips,
  type NightTip,
} from "../../ui/gearPanel/nightDropView";

/** Run after the current pointer/input handler — scene timers do not run while paused. */
export function scheduleAfterPointerHandler(
  scene: Phaser.Scene,
  fn: () => void,
): void {
  if (scene.sys?.isActive()) {
    scene.time.delayedCall(0, fn);
    return;
  }
  scene.sys.game.events.once("poststep", fn);
}

export function transitionDefenseToTown(scene: Phaser.Scene): void {
  clearDefenseRunMode(scene.registry);
  // Defer scene stop/start so we are not inside a pointer/shutdown handler (see #169).
  const go = () => {
    const debugMenu = scene.scene.get("DebugMenu");
    if (debugMenu?.scene.isActive()) {
      scene.scene.stop("DebugMenu");
    }
    const key = scene.scene.key;
    if (key !== "Defense") return;
    if (!scene.scene.isActive(key) && !scene.scene.isPaused(key)) return;
    scene.scene.start("Town");
  };
  scheduleAfterPointerHandler(scene, go);
}

type DefenseNightEndUi = {
  scene: Phaser.Scene;
  hudText: Phaser.GameObjects.Text;
  safe: SafeInsets;
  registerUiDraw: (go: Phaser.GameObjects.GameObject) => void;
  setReturnToTownBtn: (btn: TouchButtonHandle | null) => void;
  setNightSummaryPanel: (panel: NightLootSummaryPanel | null) => void;
  onReturnToTown: () => void;
};

export type DefenseNightEndShared = DefenseNightEndUi & {
  registry: Phaser.Data.DataManager;
  save: SaveGame;
  player: Player;
  markNightEnded: () => void;
  setEndlessSelectionsNull: () => void;
  hideLeaveEndlessBtn: () => void;
};

/** Endless / wave-planner exit: the wall resets full, player HP carries over. */
function persistRunExit(ctx: DefenseNightEndShared): SaveGame {
  ctx.markNightEnded();
  ctx.hideLeaveEndlessBtn();

  const next = resolveRunExitSave(ctx.save, ctx.player.damageable.hp);
  ctx.save.player.hp = next.player.hp;
  saveProgress(next);
  setSave(ctx.registry, next);
  clearDefenseRunMode(ctx.registry);
  return next;
}

/** Under e2e (without manual return) go straight back to town; true when handled. */
function e2eAutoReturnToTown(ctx: DefenseNightEndShared): boolean {
  if (!isE2EEnabled() || ctx.registry.get("e2eManualReturn")) return false;
  transitionDefenseToTown(ctx.scene);
  publishE2E({ scene: "Town", ready: true, player: null });
  return true;
}

/** HUD banner + floating "Return to town" button for non-campaign run ends. */
function showRunExitBanner(
  ctx: DefenseNightEndShared,
  next: SaveGame,
  headline: string,
  [scopeLine, economyLine]: readonly [string, string],
  color: string,
  statusLine = `Wall ${next.townWallHp} HP · HP ${next.player.hp}/${next.player.hpMax}`,
): void {
  ctx.hudText.setText(
    [headline, `${scopeLine} · ${economyLine}`, statusLine].join("\n"),
  );
  ctx.hudText.setColor(color);

  const btn = nightReturnButtonPosition(ctx.scene, ctx.safe);
  const returnBtn = createTouchButton(
    ctx.scene,
    btn.x,
    btn.y,
    "Return to town",
    ctx.onReturnToTown,
    {
      width: btn.width,
      height: btn.height,
      depth: DEFENSE_UI_DEPTH.nightEnd,
      fontSize: `${scaleUiX(14)}px`,
      fillColor: PALETTE.green700,
      strokeColor: PALETTE.green400,
    },
  );
  returnBtn.container.setData("testid", "defense-return-to-town");
  ctx.registerUiDraw(returnBtn.container);
  ctx.setReturnToTownBtn(returnBtn);
}

/** Simulated / custom wave — wall rules, no gold or night advance. */
export type DefenseReverseSiegeEndInput = {
  won: boolean;
  quit?: boolean;
  lossReason?: CampaignNightLossReason;
  activityId: string;
  progress: { slain: number; spawned: number };
};

export function runDefenseReverseSiegeEnd(
  ctx: DefenseNightEndShared,
  input: DefenseReverseSiegeEndInput,
): void {
  ctx.markNightEnded();
  clearDefenseRunMode(ctx.registry);
  const paidWin = input.won && input.quit !== true;
  const resolved = resolveReverseSiegeEndSave({
    save: ctx.save,
    activityId: input.activityId,
    won: paidWin,
    playerHp: ctx.player.damageable.hp,
    ...(input.quit === true ? { quit: true } : {}),
    ...(input.lossReason !== undefined ? { lossReason: input.lossReason } : {}),
    quests: peekDataStore(ctx.registry)?.quests ?? EMPTY_QUESTS,
  });
  const goldBefore = ctx.save.gold;
  if (resolved.save.gold !== goldBefore || resolved.soldGold > 0) {
    playCoinDeltaSfx(ctx.scene, goldBefore, resolved.save.gold);
  }
  ctx.save = resolved.save;
  ctx.save.player.hp = survivedPlayerHp(ctx.player.damageable.hp);
  saveProgress(ctx.save);
  setSave(ctx.registry, ctx.save);
  ctx.hideLeaveEndlessBtn();
  if (e2eAutoReturnToTown(ctx)) return;
  const slain = input.progress.slain;
  const scopeLine =
    slain === 1 ? "1 raider stopped" : `${slain} raiders stopped`;
  const economyLine = paidWin
    ? resolved.unlockedLine || "Activity rewards granted."
    : "No payout — try again another day.";
  const color = input.quit
    ? PALETTE_CSS.zinc50
    : paidWin
      ? PALETTE_CSS.amber200
      : PALETTE_CSS.red300;
  showRunExitBanner(
    ctx,
    ctx.save,
    resolved.headline,
    [scopeLine, economyLine],
    color,
    `HP ${ctx.save.player.hp}/${ctx.save.player.hpMax}`,
  );
}

export function runDefenseSimulatedNightEnd(
  ctx: DefenseNightEndShared,
  input: { won: boolean; quit?: boolean },
): void {
  const next = persistRunExit(ctx);
  if (e2eAutoReturnToTown(ctx)) return;
  showRunExitBanner(
    ctx,
    next,
    simulatedNightEndHeadline(input.won, input.quit === true),
    simulatedNightEndHudLines(),
    input.won ? PALETTE_CSS.zinc400 : PALETTE_CSS.red300,
  );
}

export function runDefenseEndlessNightEnd(
  ctx: DefenseNightEndShared,
  reason: "quit" | "player" | "wall",
): void {
  const next = persistRunExit(ctx);
  ctx.setEndlessSelectionsNull();
  if (e2eAutoReturnToTown(ctx)) return;
  showRunExitBanner(
    ctx,
    next,
    trainingEndHeadline(reason),
    trainingEndHudLines(reason),
    reason === "quit" ? PALETTE_CSS.zinc400 : PALETTE_CSS.red300,
  );
}

export type DefenseCampaignNightEndInput = {
  won: boolean;
  lossReason?: CampaignNightLossReason;
  wallHp: number;
  wallHpStart: number;
  /** Wall HP max for the night after night buffs (the night-end card shows it). */
  wallHpMax: number;
  rewardGold: number;
  /** Jackpot gold banked by won coin flips; paid only on a won night. */
  jackpotGold: number;
  save: SaveGame;
  /** Enemies spawned and slain this run, for the night report. */
  progress: { slain: number; spawned: number };
  /** Damage dealt / taken and kills this run, for the report's Damage tab. */
  telemetry?: NightTelemetrySnapshot;
  /** Final state of the base-layout structures; omitted for runs that must not persist them. */
  structureEnds?: StructureEndState[];
};

/** Wear and ruins for the base layout (null: nothing to persist). */
function settleCampaignStructures(
  input: DefenseCampaignNightEndInput,
  discountPct: number,
  trapChargeDiscountPct: number,
): { settled: PlacedStructure[]; note: string | null } | null {
  if (!input.structureEnds) return null;
  const cfg = getStructuresConfig();
  const { structures, summary } = settleStructuresAtNightEnd(
    cfg,
    input.save.defense.structures,
    input.structureEnds,
    input.won,
    discountPct,
    trapChargeDiscountPct,
  );
  return { settled: structures, note: structureSummaryText(cfg, summary) };
}

export function runDefenseCampaignNightEnd(
  ctx: DefenseNightEndShared,
  input: DefenseCampaignNightEndInput,
): void {
  ctx.markNightEnded();
  clearDefenseRunMode(ctx.registry);

  const catalog = getGearCatalog();
  const playerHp = ctx.player.damageable.hp;
  const repairDiscountPct = nightRepairDiscountPct(input.save);
  const trapChargeDiscountPct = trapChargeRepairDiscountPct(input.save);
  const structures = settleCampaignStructures(
    input,
    repairDiscountPct,
    trapChargeDiscountPct,
  );
  const resolved = resolveCampaignNightEndSave({
    playerHp,
    quests: peekDataStore(ctx.registry)?.quests,
    won: input.won,
    ...(input.lossReason !== undefined ? { lossReason: input.lossReason } : {}),
    wallHp: input.wallHp,
    wallHpStart: input.wallHpStart,
    wallHpMax: input.wallHpMax,
    rewardGold: input.rewardGold,
    jackpotGold: input.jackpotGold,
    save: input.save,
    drops: rollNightDrops(
      catalog,
      input.won,
      input.save.night,
      // Fixed seed under e2e so the night-end screenshot is stable.
      createRng(isE2EEnabled() ? 1000 + input.save.night : randomSeed()),
      { claimedUniques: ownedUniqueIds(input.save.gear) },
    ),
    catalog,
    ...(structures ? { structures } : {}),
  });
  // A hero who fell loses the worn piece its Fragile trait marks. The night is
  // lost, so the piece is gone from the save and the card names it.
  const fallen =
    !input.won && input.lossReason === "player"
      ? destroyFragileOnDeath(catalog, resolved.save)
      : { save: resolved.save, destroyed: [] };
  const goldBefore = input.save.gold;
  const next = fallen.save;
  const codexNotice = codexDiscoverNotice(
    catalog,
    newlyDiscoveredUniqueIds(input.save, next),
  );
  if (resolved.result.goldEarned > 0 || resolved.soldGold > 0) {
    playCoinDeltaSfx(ctx.scene, goldBefore, next.gold);
  }
  ctx.save.player.hp = survivedPlayerHp(playerHp);
  saveProgress(next);
  setSave(ctx.registry, next);

  if (e2eAutoReturnToTown(ctx)) return;

  // The summary panel replaces the old HUD banner + floating return button.
  ctx.hudText.setVisible(false);
  let current = next;
  // Repair all on the card: the same bill Fortify charges, paid from here.
  // The card reads the gold actually spent, so its plate cannot go stale.
  const cfg = getStructuresConfig();
  const repair = structures
    ? {
        cost: repairAllFullCost(
          cfg,
          current.defense.structures,
          repairDiscountPct,
          trapChargeDiscountPct,
        ),
        run: () => {
          const before = current.gold;
          const result = repairAllStructures(
            cfg,
            current,
            undefined,
            repairDiscountPct,
          );
          if (!result.ok) return 0;
          current = result.save;
          saveProgress(current);
          setSave(ctx.registry, current);
          return before - current.gold;
        },
      }
    : undefined;
  const panel = new NightLootSummaryPanel(
    ctx.scene,
    resolved.summary,
    ctx.onReturnToTown,
    {
      drops: {
        catalog,
        uids: keptDropUids(input.save.gear, next.gear),
        getSave: () => current,
        equip: (uid, slot) => {
          // A swap: the worn item goes back to the bag, so a full bag is fine.
          current = equipNightDrop(catalog, current, uid, slot);
          saveProgress(current);
          setSave(ctx.registry, current);
          return current;
        },
      },
      tips: input.won
        ? []
        : [
            ...lossTips(ctx.registry, next, catalog),
            ...shatteredGearTips(catalog, fallen.destroyed),
          ],
      ...(codexNotice ? { codexNotice } : {}),
      report: {
        slain: input.progress.slain,
        spawned: input.progress.spawned,
        playerHp: ctx.player.damageable.hp,
        playerHpMax: ctx.player.damageable.maxHp,
        ...(input.telemetry ? { telemetry: input.telemetry } : {}),
      },
      ...(repair ? { repair } : {}),
    },
  );
  ctx.setNightSummaryPanel(panel);
  ctx.registerUiDraw(panel.root);
  ctx.registerUiDraw(panel.returnBtn.container);
  if (panel.repairBtn) ctx.registerUiDraw(panel.repairBtn.container);
  ctx.setReturnToTownBtn(panel.returnBtn);
  if (isE2EEnabled()) {
    publishE2E({
      flags: { nightEnded: true, hasReturnButton: true },
    });
  }
}

export type DefenseRunEndCheck = {
  endless: boolean;
  ignoreWallLoss: boolean;
  nightEnded: boolean;
  wallHp: number;
  playerHp: number;
  infiniteHp: boolean;
  spawnPlanComplete: boolean;
  livingEnemies: number;
  /** Holds the end screen a beat so the deciding moment is visible. */
  nightEndHold: DefenseNightEndHold;
  /** Frame delta in ms, ticks `nightEndHold`. */
  deltaMs: number;
  onEndlessEnd: (reason: "player") => void;
  onNightEnd: (won: boolean, lossReason?: CampaignNightLossReason) => void;
};

/** Per-frame end check: endless runs end on player death, campaign nights on win/loss. */
export function checkDefenseRunEnd(input: DefenseRunEndCheck): void {
  if (input.endless) {
    const endlessEnd = evaluateEndlessEnd({
      nightEnded: input.nightEnded,
      playerHp: input.playerHp,
      infiniteHp: input.infiniteHp,
    });
    if (endlessEnd) input.onEndlessEnd(endlessEnd.reason);
    return;
  }
  // A loss is final: once the player dies before the wave clears, enemies that
  // die during the beat must not turn it into a win. A held win is re-checked
  // instead, so a straggler appearing during the beat drops it.
  const held = input.nightEndHold.outcome;
  const nightEnd =
    held && !held.won
      ? held
      : evaluateNightEnd({
          nightEnded: input.nightEnded,
          wallHp: input.wallHp,
          playerHp: input.playerHp,
          spawnPlanComplete: input.spawnPlanComplete,
          livingEnemies: input.livingEnemies,
          ignoreWallLoss: input.ignoreWallLoss,
        });
  if (!nightEnd) {
    input.nightEndHold.reset();
    return;
  }
  // Hold the end screen a beat so the deciding moment plays out first.
  if (!input.nightEndHold.advance(nightEnd, input.deltaMs)) return;
  input.nightEndHold.reset();
  if (nightEnd.won) input.onNightEnd(true);
  else input.onNightEnd(false, nightEnd.lossReason);
}

/** Town menu name without the "(Night)" / "(Daylit)" variant suffix. */
function townLabel(
  store: DataStore,
  pick: (def: DataStore["townBuildings"][string]) => boolean,
  fallback: string,
): string {
  const def = Object.values(store.townBuildings).find(pick);
  return def ? def.label.replace(/\s*\((Night|Daylit)\)$/, "") : fallback;
}

function lossTips(
  registry: Phaser.Data.DataManager,
  save: SaveGame,
  catalog: GearCatalog,
): NightTip[] {
  const store = peekDataStore(registry);
  if (!store) return [];
  return nightLossTips({
    save,
    catalog,
    buildings: store.buildings,
    wallHpPerLevel: tuning("gameplay").wall.hpPerLevel,
    wallBuildingName: townLabel(store, (d) => d.upgradeId === "wall", "Wall"),
    blacksmithName: townLabel(
      store,
      (d) => d.opensShop === "blacksmith",
      "Blacksmith",
    ),
    traderName: townLabel(store, (d) => d.opensShop === "trader", "Trader"),
  });
}
