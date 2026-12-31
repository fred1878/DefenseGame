import { afterEach, describe, expect, it } from "vitest";
import {
  clearSaveReadFailure,
  noteSaveReadFailure,
  onSaveReadFailure,
  pendingSaveReadFailure,
  resetSaveRecoveryForTests,
} from "./saveRecovery";

afterEach(resetSaveRecoveryForTests);

describe("saveRecovery", () => {
  it("keeps the latest unreadable save and tells listeners", () => {
    const seen: unknown[] = [];
    const unsubscribe = onSaveReadFailure((notice) => seen.push(notice));
    expect(pendingSaveReadFailure()).toBeNull();

    const notice = {
      source: "autosave" as const,
      reason: "corrupt" as const,
      raw: "{bad",
    };
    noteSaveReadFailure(notice);
    expect(pendingSaveReadFailure()).toEqual(notice);

    const slotNotice = {
      source: "slot" as const,
      slotIndex: 2,
      reason: "invalidShape" as const,
      raw: "{}",
    };
    noteSaveReadFailure(slotNotice);
    expect(pendingSaveReadFailure()).toEqual(slotNotice);
    expect(seen).toEqual([notice, slotNotice]);

    clearSaveReadFailure();
    expect(pendingSaveReadFailure()).toBeNull();
    expect(seen).toEqual([notice, slotNotice, null]);

    // Clearing again is a no-op.
    clearSaveReadFailure();
    expect(seen).toHaveLength(3);

    unsubscribe();
    noteSaveReadFailure(notice);
    expect(seen).toHaveLength(3);
  });
});
