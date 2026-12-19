/**
 * The `config` row of `talents.json`: the point awards, the row and pact
 * gates, the capstone attunement and the free reset after a loss.
 */
import type { TalentConfig } from "../../talents/talentTypes";
import {
  ConfigLoadError,
  requireArray,
  requireNonNegative,
  requireRecord,
} from "./configValidation";

function ascending(values: number[], path: string): number[] {
  for (let i = 1; i < values.length; i++) {
    if (values[i]! <= values[i - 1]!) {
      throw new ConfigLoadError(`Expected ascending values at ${path}`);
    }
  }
  return values;
}

/** A non-empty, strictly ascending array of numbers (the ladder or the pact gates). */
function ladder(row: Record<string, unknown>, key: string): number[] {
  const path = `config.${key}`;
  const values = ascending(
    requireArray(row[key], path).map((v, i) =>
      requireNonNegative(v, `${path}[${i}]`),
    ),
    path,
  );
  if (values.length === 0) {
    throw new ConfigLoadError(`Expected at least one rung at ${path}`);
  }
  return values;
}

export function normalizeConfig(raw: unknown): TalentConfig {
  const row = requireRecord(raw, "config");
  const rowGates = ladder(row, "rowGates");
  return {
    pointsPerNightWon: requireNonNegative(
      row.pointsPerNightWon,
      "config.pointsPerNightWon",
    ),
    pointsPerNightLost: requireNonNegative(
      row.pointsPerNightLost,
      "config.pointsPerNightLost",
    ),
    startingPoints: requireNonNegative(
      row.startingPoints,
      "config.startingPoints",
    ),
    rowGates,
    capstoneAttunement: requireNonNegative(
      row.capstoneAttunement,
      "config.capstoneAttunement",
    ),
    pactGates: ladder(row, "pactGates"),
    freeResetAfterLoss: row.freeResetAfterLoss === true,
  };
}
