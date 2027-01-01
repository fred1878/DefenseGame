import { describe, expect, it } from "vitest";
import {
  fallbackRunReason,
  immediateSkipDecision,
  matchingHistoryHits,
  matchingPullHits,
  treesMatch,
  verifyFailedHard,
  verifyPassed,
} from "./ci-pages-test-gate-lib.mjs";

const HEAD = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const OTHER = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const TREE = "cccccccccccccccccccccccccccccccccccccccc";
const OTHER_TREE = "dddddddddddddddddddddddddddddddddddddddd";

describe("Pages test gate decisions", () => {
  it("treats only a completed successful verify as a pass", () => {
    expect(verifyPassed({ status: "completed", conclusion: "success" })).toBe(
      true,
    );
    expect(verifyPassed({ status: "in_progress", conclusion: null })).toBe(
      false,
    );
    expect(verifyPassed({ status: "completed", conclusion: "failure" })).toBe(
      false,
    );
    expect(verifyPassed({ status: "missing", conclusion: null })).toBe(false);
  });

  it("treats a completed non-success, non-skipped verify as a hard fail", () => {
    expect(
      verifyFailedHard({ status: "completed", conclusion: "failure" }),
    ).toBe(true);
    expect(
      verifyFailedHard({ status: "completed", conclusion: "skipped" }),
    ).toBe(false);
    expect(verifyFailedHard({ status: "queued", conclusion: null })).toBe(
      false,
    );
  });

  it("matches trees only when both SHAs are present and equal", () => {
    expect(treesMatch(TREE, TREE)).toBe(true);
    expect(treesMatch(TREE, OTHER_TREE)).toBe(false);
    expect(treesMatch("", TREE)).toBe(false);
  });

  it("skips immediately when this commit already has a green verify", () => {
    const decision = immediateSkipDecision({
      headSha: HEAD,
      headTree: TREE,
      headCheck: { status: "completed", conclusion: "success" },
      historyHits: [],
      pullHits: [],
    });
    expect(decision?.skip).toBe(true);
    expect(decision?.reason).toMatch(/aaaaaaa/);
  });

  it("skips immediately when history has a green verify on the same tree", () => {
    const decision = immediateSkipDecision({
      headSha: HEAD,
      headTree: TREE,
      headCheck: { status: "missing", conclusion: null },
      historyHits: [
        {
          sha: OTHER,
          tree: TREE,
          source: "history",
          check: { status: "completed", conclusion: "success" },
        },
      ],
      pullHits: [],
    });
    expect(decision?.skip).toBe(true);
    expect(decision?.reason).toMatch(/same tree/);
  });

  it("skips a squash merge when the associated PR head has the same tree and green verify", () => {
    const decision = immediateSkipDecision({
      headSha: HEAD,
      headTree: TREE,
      headCheck: { status: "missing", conclusion: null },
      historyHits: [],
      pullHits: [
        {
          sha: OTHER,
          tree: TREE,
          source: "pull",
          check: { status: "completed", conclusion: "success" },
        },
      ],
    });
    expect(decision?.skip).toBe(true);
    expect(decision?.reason).toMatch(/associated PR head/);
  });

  it("does not skip when the matching tree never passed verify", () => {
    expect(
      immediateSkipDecision({
        headSha: HEAD,
        headTree: TREE,
        headCheck: { status: "missing", conclusion: null },
        historyHits: [
          {
            sha: OTHER,
            tree: TREE,
            source: "history",
            check: { status: "completed", conclusion: "failure" },
          },
        ],
        pullHits: [
          {
            sha: OTHER,
            tree: TREE,
            source: "pull",
            check: { status: "in_progress", conclusion: null },
          },
        ],
      }),
    ).toBeNull();
  });

  it("does not skip when a green verify belongs to a different tree", () => {
    expect(
      immediateSkipDecision({
        headSha: HEAD,
        headTree: TREE,
        headCheck: { status: "queued", conclusion: null },
        historyHits: [
          {
            sha: OTHER,
            tree: OTHER_TREE,
            source: "history",
            check: { status: "completed", conclusion: "success" },
          },
        ],
        pullHits: [],
      }),
    ).toBeNull();
  });

  it("collects only history SHAs whose tree matches", () => {
    const hits = matchingHistoryHits(
      [HEAD, OTHER, "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"],
      HEAD,
      TREE,
      (sha) => (sha === OTHER ? TREE : OTHER_TREE),
    );
    expect(hits).toEqual([{ sha: OTHER, tree: TREE, source: "history" }]);
  });

  it("collects associated PR heads whose API tree matches", () => {
    const hits = matchingPullHits(
      [
        { headSha: OTHER, tree: TREE },
        { headSha: HEAD, tree: OTHER_TREE },
        { headSha: null, tree: TREE },
      ],
      TREE,
    );
    expect(hits).toEqual([{ sha: OTHER, tree: TREE, source: "pull" }]);
  });

  it("explains a fallback run without claiming a skip", () => {
    expect(
      fallbackRunReason({
        waitedMs: 0,
        headSha: HEAD,
        headCheck: { status: "completed", conclusion: "failure" },
      }),
    ).toMatch(/verify failure/);
    expect(
      fallbackRunReason({
        waitedMs: 90_000,
        headSha: HEAD,
        headCheck: { status: "in_progress", conclusion: null },
      }),
    ).toMatch(/still pending/);
  });
});
