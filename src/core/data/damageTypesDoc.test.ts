import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DAMAGE_CAUSES,
  DAMAGE_CLASS_BY_TYPE,
  DAMAGE_DELIVERIES,
  DAMAGE_ORIGINS,
  DAMAGE_TYPES,
  PRESENTATION_BY_TYPE,
  PRESENTATION_FAMILIES,
} from "../../combat/rules/damageTypes";
import { DAMAGE_NUMBER_KINDS } from "../../config/damageNumbers";

const DOC = readFileSync(path.join(process.cwd(), "docs/DAMAGE.md"), "utf8");

/** The page between two headings (the second must follow the first). */
function section(start: string, end: string): string {
  const from = DOC.indexOf(start);
  expect(from, `missing heading ${start}`).toBeGreaterThan(-1);
  const to = DOC.indexOf(end, from + start.length);
  expect(to, `missing heading ${end} after ${start}`).toBeGreaterThan(from);
  return DOC.slice(from, to);
}

/**
 * First cell of every table row whose first cell is a backticked token. Cell
 * padding is ignored so a formatter reflowing the tables cannot silently
 * empty these lists.
 */
function tokens(text: string): string[] {
  return [...text.matchAll(/^\|\s*`([A-Za-z]+)`\s*\|/gm)].map((m) => m[1]!);
}

/** First two cells of every table row that starts with two short tokens. */
function pairs(text: string): Array<[string, string]> {
  return [
    ...text.matchAll(/^\|\s*`([A-Za-z]+)`\s*\|\s*`?([A-Za-z]+)`?\s*\|/gm),
  ].map((m) => [m[1]!, m[2]!]);
}

describe("DAMAGE.md taxonomy parity", () => {
  it("the type → class table equals DAMAGE_CLASS_BY_TYPE", () => {
    const rows = pairs(section("### 2.1", "### 2.2"));
    expect(rows.map(([type]) => type)).toEqual([...DAMAGE_TYPES]);
    expect(Object.fromEntries(rows)).toEqual(DAMAGE_CLASS_BY_TYPE);
  });

  it("the cause table equals DAMAGE_CAUSES", () => {
    expect(tokens(section("### 2.3", "### 2.4"))).toEqual([...DAMAGE_CAUSES]);
  });

  it("the delivery tables cover exactly DAMAGE_DELIVERIES", () => {
    expect(new Set(tokens(section("### 2.4", "### 2.5")))).toEqual(
      new Set(DAMAGE_DELIVERIES),
    );
  });

  it("the origin table equals DAMAGE_ORIGINS", () => {
    expect(tokens(section("### 2.5", "### 2.6"))).toEqual([...DAMAGE_ORIGINS]);
  });

  it("the presentation table equals PRESENTATION_BY_TYPE", () => {
    const rows = pairs(section("### 3.5", "## 4."));
    expect(Object.fromEntries(rows)).toEqual(PRESENTATION_BY_TYPE);
    expect(new Set(rows.map(([, family]) => family))).toEqual(
      new Set(PRESENTATION_FAMILIES),
    );
  });

  it("has one damage-number kind per family plus heal and blocked", () => {
    expect([...DAMAGE_NUMBER_KINDS].sort()).toEqual(
      [...PRESENTATION_FAMILIES, "heal", "blocked"].sort(),
    );
  });
});
