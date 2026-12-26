import type { AlliesConfig } from "../../core/data/normalizeAllies";

/** Formatted roster for the day planner's contract line. */
export type ContractRoster = {
  line: string;
  hasExpiring: boolean;
};

function fallbackName(allyId: string): string {
  const spaced = allyId.replace(/[_-]+/g, " ").trim();
  if (spaced.length === 0) return "Unknown ally";
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/**
 * Active contracts (`save.allies`) with names from `allies.json`. Unknown ally
 * rows fall back to a readable id so the roster still shows the contract.
 */
export function contractRoster(
  contracts: ReadonlyArray<{ allyId: string; nightsLeft: number }> | undefined,
  alliesCfg: AlliesConfig,
): ContractRoster {
  const labels: string[] = [];
  let hasExpiring = false;
  for (const contract of contracts ?? []) {
    if (contract.nightsLeft <= 0) continue;
    const def = alliesCfg.allies.find((row) => row.id === contract.allyId);
    const nightsLeft = Math.max(1, Math.floor(contract.nightsLeft));
    const name = def?.displayName ?? fallbackName(contract.allyId);
    if (nightsLeft === 1) {
      hasExpiring = true;
      labels.push(`${name} (1 night left)`);
    } else {
      labels.push(`${name} (${nightsLeft} nights)`);
    }
  }
  return {
    line:
      labels.length === 0
        ? "No active contracts"
        : `Contracts: ${labels.join(", ")}`,
    hasExpiring,
  };
}
