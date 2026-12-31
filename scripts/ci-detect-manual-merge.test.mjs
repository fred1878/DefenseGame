import { describe, expect, it } from "vitest";
import { isManualMerge } from "./ci-detect-manual-merge.mjs";

const parents = ["p1", "p2"];

describe("main merge-tree e2e decision", () => {
  it("does not treat a pull request or a squash push as a manual merge", () => {
    expect(
      isManualMerge({
        eventName: "pull_request",
        ref: "refs/pull/1/merge",
        parents,
        autoTree: "t",
        actualTree: "t",
        mergeTreeStatus: 0,
        mergeTreeLog: "",
      }),
    ).toBe(false);
    expect(
      isManualMerge({
        eventName: "push",
        ref: "refs/heads/main",
        parents: ["only-one"],
        autoTree: "t",
        actualTree: "t",
        mergeTreeStatus: 0,
        mergeTreeLog: "",
      }),
    ).toBe(false);
  });

  it("treats a clean automatic merge tree as not manual", () => {
    expect(
      isManualMerge({
        eventName: "push",
        ref: "refs/heads/main",
        parents,
        autoTree: "abc",
        actualTree: "abc",
        mergeTreeStatus: 0,
        mergeTreeLog: "merged",
      }),
    ).toBe(false);
  });

  it("treats conflict markers or a tree that differs from merge-tree as manual", () => {
    expect(
      isManualMerge({
        eventName: "push",
        ref: "refs/heads/main",
        parents,
        autoTree: "abc",
        actualTree: "abc",
        mergeTreeStatus: 0,
        mergeTreeLog: "CONFLICT (content): Merge conflict in file.ts",
      }),
    ).toBe(true);
    expect(
      isManualMerge({
        eventName: "push",
        ref: "refs/heads/main",
        parents,
        autoTree: "auto",
        actualTree: "landed",
        mergeTreeStatus: 0,
        mergeTreeLog: "",
      }),
    ).toBe(true);
    expect(
      isManualMerge({
        eventName: "push",
        ref: "refs/heads/main",
        parents,
        autoTree: "",
        actualTree: "landed",
        mergeTreeStatus: 1,
        mergeTreeLog: "",
      }),
    ).toBe(true);
  });
});
