#!/usr/bin/env node
/**
 * Name the e2e failures on the check run and in the job summary.
 *
 * Why: a red shard job used to say only "Process completed with exit code 1",
 * and its log was too big to read from the top, so the failing spec had to be
 * found by hand or by a blind re-run (PR #730, 10 Dec 2026).
 *
 * Reads the JSON reporter file (`PLAYWRIGHT_JSON_REPORT` in playwright.config.ts)
 * and prints one GitHub annotation per failed test, plus a markdown table in
 * `$GITHUB_STEP_SUMMARY`. Always exits 0: the Playwright step already failed,
 * and this step must not hide that or replace it.
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const reportPath = process.argv[2] ?? "playwright-report/report.json";

/** Collect every spec whose last attempt did not pass. */
function walk(suite, file, out) {
  const specFile = suite.file ?? file;
  for (const spec of suite.specs ?? []) {
    const results = (spec.tests ?? []).flatMap((test) => test.results ?? []);
    const failed = results.filter(
      (result) => result.status !== "passed" && result.status !== "skipped",
    );
    if (failed.length === 0) continue;
    const last = failed[failed.length - 1];
    const message = (last?.error?.message ?? last?.error?.value ?? "failed")
      .split("\n")[0]
      .slice(0, 300);
    out.push({
      file: specFile ?? "(unknown file)",
      title: spec.title,
      status: last?.status ?? "failed",
      attempts: results.length,
      message,
    });
  }
  for (const child of suite.suites ?? []) walk(child, specFile, out);
}

if (!existsSync(reportPath)) {
  console.log(`No Playwright JSON report at ${reportPath}; nothing to name.`);
  process.exit(0);
}

const report = JSON.parse(readFileSync(reportPath, "utf8"));
const failures = [];
for (const suite of report.suites ?? []) walk(suite, undefined, failures);

if (failures.length === 0) {
  console.log("Playwright JSON report lists no failed tests.");
  process.exit(0);
}

for (const failure of failures) {
  const line = `${failure.title} (${failure.status} after ${failure.attempts} attempt(s)): ${failure.message}`;
  console.log(`::error title=e2e ${failure.file}::${line}`);
}

const rows = failures.map(
  (failure) =>
    `| \`${failure.file}\` | ${failure.title} | ${failure.status} | ${failure.message.replace(/\|/g, "\\|")} |`,
);
const summary = [
  `### e2e failures (${failures.length})`,
  "",
  "| Spec file | Test | Status | First error line |",
  "| --- | --- | --- | --- |",
  ...rows,
  "",
].join("\n");
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
}
console.log(summary);
