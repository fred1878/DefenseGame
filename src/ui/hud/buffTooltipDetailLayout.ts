import type Phaser from "phaser";

export type BuffTooltipDetailSegment = { text: string; value?: boolean };

type Token = { text: string; value: boolean };
type LineRun = { text: string; value: boolean };

/** Split segments into word and whitespace tokens, keeping highlight flags. */
function tokenize(segments: readonly BuffTooltipDetailSegment[]): Token[] {
  const out: Token[] = [];
  for (const seg of segments) {
    if (!seg.text) continue;
    const parts = seg.text.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      out.push({ text: part, value: Boolean(seg.value) });
    }
  }
  return out;
}

function measureWidth(t: Phaser.GameObjects.Text, str: string): number {
  // Only split runs are measured, and a run always carries text.
  /* v8 ignore next -- callers pass a non-empty run */
  if (!str) return 0;
  const prev = t.text;
  t.setText(str);
  const w = t.width;
  if (prev !== str) t.setText(prev);
  return w;
}

function mergeRun(line: LineRun[], run: LineRun): void {
  const last = line[line.length - 1];
  if (last && last.value === run.value) last.text += run.text;
  else line.push({ ...run });
}

function wrapTokens(
  measure: Phaser.GameObjects.Text,
  tokens: readonly Token[],
  maxWidth: number,
): LineRun[][] {
  const lines: LineRun[][] = [[]];
  let lineW = 0;
  for (const token of tokens) {
    const w = measureWidth(measure, token.text);
    if (lineW > 0 && lineW + w > maxWidth) {
      lines.push([]);
      lineW = 0;
    }
    const line = lines[lines.length - 1]!;
    mergeRun(line, token);
    lineW += w;
  }
  return lines;
}

function paintLines(
  runs: readonly Phaser.GameObjects.Text[],
  lines: readonly LineRun[][],
  x: number,
  y: number,
  baseColor: string,
  valueColor: string,
  lineGap: number,
  fallbackRowH: number,
): number {
  let runIdx = 0;
  let cy = y;
  let totalH = 0;
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li]!;
    let px = x;
    let rowH = 0;
    for (const part of line) {
      if (runIdx >= runs.length) break;
      const t = runs[runIdx++]!;
      t.setText(part.text)
        .setColor(part.value ? valueColor : baseColor)
        .setPosition(px, cy)
        .setVisible(true);
      rowH = Math.max(rowH, t.height);
      px += t.width;
    }
    if (rowH <= 0) rowH = fallbackRowH;
    totalH += rowH;
    cy += rowH;
    if (li < lines.length - 1) {
      totalH += lineGap;
      cy += lineGap;
    }
  }
  return totalH;
}

/**
 * Lay out coloured segments with word wrap; returns total drawn height in px.
 * Reuses `runs` (hidden extras are fine); uses `measure` for width when runs are empty.
 */
export function layoutBuffTooltipDetail(
  runs: readonly Phaser.GameObjects.Text[],
  segments: readonly BuffTooltipDetailSegment[],
  x: number,
  y: number,
  maxWidth: number,
  baseColor: string,
  valueColor: string,
  lineGap: number,
): number {
  if (segments.length === 0 || runs.length === 0) return 0;
  const measure = runs[0]!;
  for (const r of runs) r.setVisible(false);
  const tokens = tokenize(segments);
  if (tokens.length === 0) return 0;
  const lines = wrapTokens(measure, tokens, maxWidth);
  return paintLines(
    runs,
    lines,
    x,
    y,
    baseColor,
    valueColor,
    lineGap,
    measure.height,
  );
}
