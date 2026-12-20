/**
 * Tiny Vitest reporter for `scripts/check-test-isolation.mjs`.
 *
 * Writes each test file's path to `ISOLATION_ORDER_FILE` when the module
 * starts, in real execution order. The JSON report lists the same files but
 * its `startTime` is too coarse to tell which file ran before a failure.
 */
import { appendFileSync, writeFileSync } from "node:fs";

export default class IsolationOrderReporter {
  constructor() {
    this.file = process.env.ISOLATION_ORDER_FILE;
  }

  onTestRunStart() {
    if (this.file) writeFileSync(this.file, "");
  }

  onTestModuleStart(testModule) {
    if (this.file) appendFileSync(this.file, `${testModule.moduleId}\n`);
  }
}
