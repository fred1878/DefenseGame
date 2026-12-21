import { loadFailureDetails } from "./loadFailure";

/** Everything a bug report needs to reproduce and find a failure. */
export type ErrorReportInput = {
  title: string;
  message?: string | undefined;
  error?: unknown;
  scene: string;
  buildId: string;
  runSeed: number | null;
  failedOptionalAssets: readonly string[];
};

/** Plain-text report a player can paste into a bug report. */
export function formatErrorReport(input: ErrorReportInput): string {
  const lines = ["DefenseGame error report", `Title: ${input.title}`];
  if (input.message) lines.push(`Message: ${input.message}`);
  if (input.error === undefined) {
    lines.push(`Scene: ${input.scene}`);
  } else {
    const details = loadFailureDetails(input.error, input.scene);
    lines.push(
      `Scene: ${details.scene}`,
      `Reason: ${details.reason}`,
      `Error: ${details.message}`,
      `Asset key: ${details.assetKey ?? "none"}`,
      `Optional asset: ${details.optional ? "yes" : "no"}`,
    );
  }
  const failed =
    input.failedOptionalAssets.length > 0
      ? input.failedOptionalAssets.join(", ")
      : "none";
  lines.push(
    `Build: ${input.buildId}`,
    `Seed: ${input.runSeed === null ? "unknown" : String(input.runSeed)}`,
    `Failed optional assets: ${failed}`,
  );
  return lines.join("\n");
}
