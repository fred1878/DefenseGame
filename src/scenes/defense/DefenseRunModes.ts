import { getDayActivitiesConfig } from "../../content/dayActivitiesConfig";
import { reverseSiegePlaceName } from "../../content/reverseSiegePlaces";
import type { DataStore } from "../../core/data/DataStore";
import { effectiveWallHpMax } from "../../systems/applyNightBuffMods";
import type { CampaignNightLossReason } from "../../systems/nightEndMessaging";
import { endlessHudHeader } from "./DefenseEndlessSpawn";
import {
  type DefenseNightEndShared,
  runDefenseCampaignNightEnd,
  runDefenseEndlessNightEnd,
  runDefenseReverseSiegeEnd,
  runDefenseSimulatedNightEnd,
} from "./DefenseNightEnd";
import type { DefenseRunState } from "./DefenseRunState";

export type DefenseRunModeKind =
  | "campaign"
  | "endless"
  | "wavePlanner"
  | "reverseSiege";

export type DefenseRunModeContext = {
  run: DefenseRunState;
  store: DataStore;
  /** Enemies spawned and slain this run (the report's counters). */
  progress: { slain: number; spawned: number };
  nightEnd: () => DefenseNightEndShared;
};

/**
 * Per-mode behaviour of a defense run (campaign night, endless training,
 * wave planner). DefenseScene picks one at `create()` and delegates instead of
 * branching on `isEndlessMode()` / `isWavePlannerMode()`.
 */
export type DefenseRunModeStrategy = {
  readonly kind: DefenseRunModeKind;
  hudHeader(ctx: DefenseRunModeContext): string;
  /** Top-HUD subtitle under the header. */
  readonly hudSubtitle: string | ((ctx: DefenseRunModeContext) => string);
  /** Run won/lost by the normal rules (or an E2E force-win). */
  endNight(
    ctx: DefenseRunModeContext,
    won: boolean,
    lossReason?: CampaignNightLossReason,
  ): void;
  /** HUD "leave" button. */
  leave(ctx: DefenseRunModeContext): void;
};

function campaignEndNight(
  ctx: DefenseRunModeContext,
  won: boolean,
  lossReason?: CampaignNightLossReason,
): void {
  const { run } = ctx;
  run.telemetry.end(run.scene?.time?.now ?? 0);
  runDefenseCampaignNightEnd(ctx.nightEnd(), {
    won,
    ...(!won && lossReason !== undefined ? { lossReason } : {}),
    wallHp: run.wallHp,
    wallHpStart: run.wallHpStart,
    wallHpMax: effectiveWallHpMax(run.save.townWallHpMax, run.nightMods),
    rewardGold: run.rewardGold,
    jackpotGold: run.jackpotGold,
    save: run.save,
    progress: ctx.progress,
    telemetry: run.telemetry.snapshot(),
    ...(run.structures?.persists
      ? { structureEnds: run.structures.endStates() }
      : {}),
  });
}

function leaveEndless(ctx: DefenseRunModeContext): void {
  runDefenseEndlessNightEnd(ctx.nightEnd(), "quit");
}

const CAMPAIGN: DefenseRunModeStrategy = {
  kind: "campaign",
  hudSubtitle: "Campaign",
  hudHeader: (ctx) => `Night ${ctx.run.save.night}`,
  endNight: campaignEndNight,
  leave: leaveEndless,
};

const ENDLESS: DefenseRunModeStrategy = {
  kind: "endless",
  hudSubtitle: "Endless run",
  hudHeader: (ctx) => endlessHudHeader(ctx.store, ctx.run.endlessSelections),
  // Endless runs end through `endEndlessRun`; a direct endNight (E2E
  // force-win) keeps the historical campaign path.
  endNight: campaignEndNight,
  leave: leaveEndless,
};

const WAVE_PLANNER: DefenseRunModeStrategy = {
  kind: "wavePlanner",
  hudSubtitle: "Custom waves",
  hudHeader: () => "Wave planner",
  endNight: (ctx, won) => runDefenseSimulatedNightEnd(ctx.nightEnd(), { won }),
  leave: (ctx) =>
    runDefenseSimulatedNightEnd(ctx.nightEnd(), { won: false, quit: true }),
};

function reverseSiegeActivityId(ctx: DefenseRunModeContext): string {
  const id = ctx.run.reverseSiegeActivityId;
  if (!id) {
    throw new Error("Reverse siege ended without an activity id");
  }
  return id;
}

function reverseSiegeHudHeader(ctx: DefenseRunModeContext): string {
  const id = ctx.run.reverseSiegeActivityId;
  if (!id) return "Reverse siege";
  const label = getDayActivitiesConfig().activities.find(
    (row) => row.id === id,
  )?.label;
  if (!label) return "Reverse siege";
  return label.replace(/\s*\([^)]*\)\s*$/, "");
}

const REVERSE_SIEGE: DefenseRunModeStrategy = {
  kind: "reverseSiege",
  hudSubtitle: (ctx) => reverseSiegePlaceName(ctx.run.reverseSiegeActivityId),
  hudHeader: reverseSiegeHudHeader,
  endNight: (ctx, won, lossReason) =>
    runDefenseReverseSiegeEnd(ctx.nightEnd(), {
      won,
      ...(lossReason !== undefined ? { lossReason } : {}),
      activityId: reverseSiegeActivityId(ctx),
      progress: ctx.progress,
    }),
  leave: (ctx) =>
    runDefenseReverseSiegeEnd(ctx.nightEnd(), {
      won: false,
      quit: true,
      activityId: reverseSiegeActivityId(ctx),
      progress: ctx.progress,
    }),
};

const STRATEGIES: Record<DefenseRunModeKind, DefenseRunModeStrategy> = {
  campaign: CAMPAIGN,
  endless: ENDLESS,
  wavePlanner: WAVE_PLANNER,
  reverseSiege: REVERSE_SIEGE,
};

export function defenseRunModeStrategy(
  kind: DefenseRunModeKind,
): DefenseRunModeStrategy {
  return STRATEGIES[kind];
}
