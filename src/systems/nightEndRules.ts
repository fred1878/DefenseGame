import type { QuestsConfig } from "../core/data/normalizeQuests";
import { applyEndlessRunExit } from "../core/save/GameState";
import type { SaveGame } from "../core/save/saveTypes";
import {
  type CampaignNightEndResolution,
  type ResolveCampaignNightEndInput,
  resolveCampaignNightEnd,
} from "../gear/nightLootSummary";
import type { CampaignNightLossReason } from "./nightEndMessaging";
import { applyWonNightQuestHooks } from "./questRules";

export type NightEndOutcome =
  | { won: true }
  | { won: false; lossReason: CampaignNightLossReason };

export type NightEndEvaluation = false | NightEndOutcome;

export type EndlessEndEvaluation = false | { reason: "player" };

/**
 * Endless training ends only on player death — no wall objective.
 */
export function evaluateEndlessEnd(input: {
  nightEnded: boolean;
  playerHp: number;
  infiniteHp?: boolean;
}): EndlessEndEvaluation {
  if (input.nightEnded) return false;
  if (input.infiniteHp) return false;
  if (input.playerHp <= 0) return { reason: "player" };
  return false;
}

/** Pure guard for DefenseScene night-end checks (wall / player / clear). */
export function evaluateNightEnd(input: {
  nightEnded: boolean;
  wallHp: number;
  playerHp: number;
  spawnPlanComplete: boolean;
  livingEnemies: number;
  ignoreWallLoss?: boolean;
}): NightEndEvaluation {
  if (input.nightEnded) return false;
  if (!input.ignoreWallLoss && input.wallHp <= 0) {
    return { won: false, lossReason: "wall" };
  }
  // A clear wave settles the night: a hit that lands on the same frame as the
  // last kill must not turn the win into a loss.
  if (input.spawnPlanComplete && input.livingEnemies === 0)
    return { won: true };
  if (input.playerHp <= 0) return { won: false, lossReason: "player" };
  return false;
}

/** Player HP left at the end of a run (whole HP, never negative). */
export function survivedPlayerHp(playerHp: number): number {
  return Math.max(0, Math.floor(playerHp));
}

/**
 * Endless / wave-planner exit: the wall resets full and player HP carries
 * over, with no gold or night advance. Pure: returns the save to persist.
 */
export function resolveRunExitSave(save: SaveGame, playerHp: number): SaveGame {
  return applyEndlessRunExit(save, survivedPlayerHp(playerHp));
}

/**
 * Campaign night end: gold, drops and wall damage (`resolveCampaignNightEnd`)
 * plus the HP carried into town (at least 1, at most max HP). Pure: the caller
 * persists `resolution.save` and shows `resolution.summary`.
 */
export function resolveCampaignNightEndSave(
  input: ResolveCampaignNightEndInput & {
    playerHp: number;
    quests?: QuestsConfig | undefined;
  },
): CampaignNightEndResolution {
  const { playerHp, quests, ...rest } = input;
  const resolved = resolveCampaignNightEnd(rest);
  const hp = survivedPlayerHp(playerHp);
  const next = resolved.save;
  const quested =
    input.won && quests ? applyWonNightQuestHooks(next, quests) : next;
  return {
    ...resolved,
    save: {
      ...quested,
      player: {
        ...quested.player,
        hp: Math.min(quested.player.hpMax, Math.max(1, hp)),
      },
    },
  };
}
