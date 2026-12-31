import type { SaveGame } from "../core/save/saveTypes";

export type ContractAllyJoinNightOpts = {
  contracts: SaveGame["allies"];
  /** Campaign nights take story companions; endless and wave planner do not. */
  campaign: boolean;
};

/** True when at least one contract still has nights left. */
export function hasActiveAllyContract(contracts: SaveGame["allies"]): boolean {
  return (contracts ?? []).some((row) => row.nightsLeft > 0);
}

/**
 * Story companions recruited on adventures join the next campaign night while
 * their contract is active. Endless and wave-planner runs stay companion-free.
 */
export function contractAlliesJoinNight(
  opts: ContractAllyJoinNightOpts,
): boolean {
  return opts.campaign && hasActiveAllyContract(opts.contracts);
}
