// One-off export of the talent-tree mockup boards to PNG, for viewers without the
// artifact panel (mobile). Geometry mirrors the design artifact; edit both together.
import fs from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const C = {
  bg: '#0C0A09',
  surface: '#1A1613',
  raised: '#241E19',
  slot: '#12100D',
  selected: '#2E2416',
  iron: '#3D342C',
  steel: '#6B625A',
  gold: '#D4A64A',
  goldBright: '#FBBF24',
  arcane: '#A78BFA',
  text: '#F4EDE1',
  muted: '#B5AA9A',
  tertiary: '#968B7E',
  positive: '#4ADE80',
};
const FONT = 'DejaVu Sans, Helvetica, Arial, sans-serif';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const est = (s, size, weight = 400) => s.length * size * (weight >= 700 ? 0.58 : 0.535);

function rect(x, y, w, h, o = {}) {
  const parts = [
    `x="${x}"`, `y="${y}"`, `width="${w}"`, `height="${h}"`,
    `rx="${o.r ?? 0}"`, `fill="${o.fill ?? 'none'}"`,
  ];
  if (o.stroke) parts.push(`stroke="${o.stroke}"`, `stroke-width="${o.sw ?? 1}"`);
  return `<rect ${parts.join(' ')}/>`;
}
const circ = (cx, cy, r, o = {}) => {
  const parts = [`cx="${cx}"`, `cy="${cy}"`, `r="${r}"`, `fill="${o.fill ?? 'none'}"`];
  if (o.stroke) parts.push(`stroke="${o.stroke}"`, `stroke-width="${o.sw ?? 1}"`);
  return `<circle ${parts.join(' ')}/>`;
};
function text(x, y, s, o = {}) {
  const anchor = o.anchor === 'center' ? 'middle' : o.anchor === 'end' ? 'end' : 'start';
  const ls = o.ls ? ` letter-spacing="${o.ls}"` : '';
  return `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${o.size ?? 12}" font-weight="${o.weight ?? 400}" fill="${o.color ?? C.text}" text-anchor="${anchor}"${ls}>${esc(s)}</text>`;
}
function wrap(s, size, maxW, weight = 400) {
  const words = s.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (est(next, size, weight) > maxW && cur) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

// Minimal glyph vocabulary: each icon is a few strokes centred on (cx, cy).
function glyph(name, cx, cy, color, s = 22, w = 2) {
  const h = s / 2;
  const stroke = `stroke="${color}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
  const p = (d) => `<path d="${d}" ${stroke}/>`;
  switch (name) {
    case 'slash':
      return p(`M${cx - h * 0.8} ${cy + h * 0.8}L${cx + h * 0.8} ${cy - h * 0.8}`) + p(`M${cx - h * 0.15} ${cy + h * 0.3}L${cx + h * 0.3} ${cy - h * 0.15}`);
    case 'step':
      return p(`M${cx + h * 0.7} ${cy - h * 0.7}L${cx - h * 0.1} ${cy}L${cx + h * 0.7} ${cy + h * 0.7}`);
    case 'drop':
      return p(`M${cx} ${cy - h * 0.8}C${cx + h * 0.9} ${cy + h * 0.1} ${cx + h * 0.5} ${cy + h * 0.8} ${cx} ${cy + h * 0.8}C${cx - h * 0.5} ${cy + h * 0.8} ${cx - h * 0.9} ${cy + h * 0.1} ${cx} ${cy - h * 0.8}Z`);
    case 'arc':
      return p(`M${cx - h * 0.8} ${cy + h * 0.5}A${h} ${h} 0 0 1 ${cx + h * 0.8} ${cy + h * 0.5}`) + p(`M${cx - h * 0.8} ${cy - h * 0.4}L${cx + h * 0.8} ${cy - h * 0.4}`);
    case 'shield':
      return p(`M${cx} ${cy - h * 0.85}L${cx + h * 0.75} ${cy - h * 0.5}V${cy + h * 0.15}C${cx + h * 0.75} ${cy + h * 0.6} ${cx + h * 0.3} ${cy + h * 0.85} ${cx} ${cy + h * 0.9}C${cx - h * 0.3} ${cy + h * 0.85} ${cx - h * 0.75} ${cy + h * 0.6} ${cx - h * 0.75} ${cy + h * 0.15}V${cy - h * 0.5}Z`);
    case 'star':
      return p(`M${cx} ${cy - h * 0.9}L${cx + h * 0.25} ${cy - h * 0.2}L${cx + h * 0.9} ${cy}L${cx + h * 0.25} ${cy + h * 0.2}L${cx} ${cy + h * 0.9}L${cx - h * 0.25} ${cy + h * 0.2}L${cx - h * 0.9} ${cy}L${cx - h * 0.25} ${cy - h * 0.2}Z`);
    case 'flame':
      return p(`M${cx} ${cy + h * 0.85}C${cx - h * 0.8} ${cy + h * 0.3} ${cx - h * 0.35} ${cy - h * 0.3} ${cx} ${cy - h * 0.9}C${cx + h * 0.35} ${cy - h * 0.3} ${cx + h * 0.8} ${cy + h * 0.3} ${cx} ${cy + h * 0.85}Z`);
    case 'moon':
      return p(`M${cx + h * 0.45} ${cy - h * 0.8}A${h * 0.85} ${h * 0.85} 0 1 0 ${cx + h * 0.45} ${cy + h * 0.8}`);
    case 'bolt':
      return p(`M${cx + h * 0.35} ${cy - h * 0.9}L${cx - h * 0.45} ${cy + h * 0.1}H${cx + h * 0.05}L${cx - h * 0.35} ${cy + h * 0.9}L${cx + h * 0.5} ${cy - h * 0.15}H${cx}Z`);
    case 'link':
      return p(`M${cx - h * 0.75} ${cy}A${h * 0.5} ${h * 0.5} 0 1 1 ${cx - h * 0.25} ${cy}`) + p(`M${cx + h * 0.25} ${cy}A${h * 0.5} ${h * 0.5} 0 1 1 ${cx + h * 0.75} ${cy}`);
    case 'check':
      return p(`M${cx - h * 0.8} ${cy}L${cx - h * 0.15} ${cy + h * 0.65}L${cx + h * 0.85} ${cy - h * 0.6}`);
    case 'lock':
      return p(`M${cx} ${cy - h * 0.85}A${h * 0.5} ${h * 0.5} 0 0 1 ${cx} ${cy + h * 0.15}`) + rect(cx - h * 0.65, cy + h * 0.05, h * 1.3, h * 0.9, { r: 2, stroke: color, sw: w });
    case 'bar':
      return p(`M${cx - h * 0.8} ${cy - h * 0.35}H${cx + h * 0.8}`) + p(`M${cx - h * 0.8} ${cy + h * 0.35}H${cx + h * 0.3}`);
    default:
      return circ(cx, cy, h * 0.55, { stroke: color, sw: w });
  }
}

const NODE = {
  full: { fill: C.selected, stroke: C.gold, sw: 2, ink: C.goldBright, rank: C.goldBright, label: C.muted },
  part: { fill: C.raised, stroke: C.gold, sw: 2, ink: C.text, rank: C.text, label: C.muted },
  avail: { fill: C.raised, stroke: C.goldBright, sw: 2, ink: C.goldBright, rank: C.muted, label: C.goldBright },
  dim: { fill: C.slot, stroke: C.iron, sw: 2, ink: C.tertiary, rank: C.tertiary, label: C.tertiary },
  sel: { fill: C.selected, stroke: C.arcane, sw: 3, ink: C.goldBright, rank: C.goldBright, label: C.goldBright },
};

const PLATE = {
  attuned: { fill: C.raised, stroke: C.gold, sw: 1, sub: C.gold },
  plain: { fill: C.slot, stroke: C.iron, sw: 1, sub: C.tertiary },
  pair: { fill: C.raised, stroke: C.arcane, sw: 2, sub: C.muted },
};

const COLS = [44, 195, 346];
const ROWS = [68, 186, 304, 422, 540];

function board(b) {
  const out = [];
  const push = (...s) => out.push(...s);

  // header
  push(
    text(16, 20 + 12, 'TALENTS', { size: 9, weight: 600, color: C.goldBright, ls: 3 }),
    text(16, 20 + 44, b.title, { size: 20, weight: 700, color: C.text }),
  );
  const pillW = Math.max(72, est('2 left', 13, 700) + 44);
  push(rect(524 - pillW, 32, pillW, 32, { r: 16, fill: C.selected, stroke: C.gold, sw: 1 }));
  push(glyph('star', 524 - pillW + 18, 48, C.goldBright, 13, 1.6));
  push(text(524 - 12, 48 + 4, '2 left', { size: 13, weight: 700, color: C.goldBright, anchor: 'end' }));

  // points bar
  push(rect(16, 116, 508, 36, { r: 10, fill: C.slot, stroke: C.iron, sw: 1 }));
  push(text(28, 138, b.points, { size: 13, color: C.muted }));
  push(text(512, 138, b.pointsR[0], { size: 10, weight: 600, color: b.pointsR[1], anchor: 'end' }));

  // tree frame
  push(rect(16, 164, 508, 664, { r: 12, fill: C.surface, stroke: C.iron, sw: 1 }));

  // craft plates
  b.plates.forEach((p, i) => {
    const st = PLATE[p.state];
    const x = 16 + COLS[i];
    push(rect(x, 164 + 14, 147, 48, { r: 10, fill: st.fill, stroke: st.stroke, sw: st.sw }));
    push(text(x + 73.5, 164 + 14 + 19, p.name, { size: 13, weight: 700, color: C.text, anchor: 'center' }));
    push(text(x + 73.5, 164 + 14 + 35, p.sub, { size: 9, weight: 600, color: st.sub, anchor: 'center', ls: 0.5 }));
  });

  // station numerals
  b.numerals.forEach((col, i) => {
    push(text(16 + 10 + 13, 164 + ROWS[i] + 18, ['I', 'II', 'III', 'IV', 'V'][i], {
      size: 10, weight: 600, color: col, anchor: 'center',
    }));
  });

  // nodes
  b.rows.forEach((row, r) => {
    for (let c = 0; c < 3; c++) {
      const pair = row[c];
      const colX = 16 + COLS[c];
      pair.forEach((n, k) => {
        const st = NODE[n.st];
        const nodeX = colX + (147 - (62 * 2 + 18)) / 2 + k * 80;
        const cx = nodeX + 31;
        const cy = 164 + ROWS[r] + 28;
        push(rect(nodeX, 164 + ROWS[r], 62, 78, { r: 0 }));
        push(circ(cx, cy, 28, { fill: st.fill, stroke: st.stroke, sw: st.sw }));
        push(glyph(n.icon, cx, cy - 7, st.ink, 22, 2));
        push(text(cx, cy + 18, n.rank, { size: 9, weight: 600, color: st.rank, anchor: 'center' }));
        push(text(cx, 164 + ROWS[r] + 67, n.label, { size: 9, color: st.label, anchor: 'center' }));
      });
    }
  });

  push(text(16 + 44 + 224.5, 164 + 628 + 7, b.caption, { size: 9, weight: 600, color: C.tertiary, anchor: 'center' }));

  // pacts
  push(rect(16, 840, 508, 92, { r: 12, fill: C.surface, stroke: C.iron, sw: 1 }));
  push(text(28, 840 + 6 + 10, 'PACTS — 3 PTS IN EACH OF TWO CRAFTS', { size: 9, weight: 600, color: C.tertiary }));
  b.pacts.forEach((p, i) => {
    const x = 82 + i * 140;
    const st = p.state === 'taken'
      ? { fill: C.selected, stroke: C.goldBright, sw: 2, name: C.goldBright, pair: C.gold, ink: C.goldBright, icon: 'check' }
      : p.state === 'sel'
        ? { fill: C.raised, stroke: C.arcane, sw: 3, name: C.goldBright, pair: C.gold, ink: C.goldBright, icon: 'link' }
        : { fill: C.slot, stroke: C.iron, sw: 2, name: C.tertiary, pair: C.tertiary, ink: C.tertiary, icon: 'link' };
    push(circ(x + 48, 877, 19, { fill: st.fill, stroke: st.stroke, sw: st.sw }));
    push(glyph(st.icon, x + 48, 877, st.ink, 18, 2));
    push(text(x + 48, 905, p.name, { size: 9, weight: 600, color: st.name, anchor: 'center' }));
    push(text(x + 48, 916, p.pair, { size: 8, weight: 600, color: st.pair, anchor: 'center' }));
  });

  // detail pane
  push(rect(16, 936, 508, 168, { r: 12, fill: C.raised, stroke: b.detail.stroke, sw: b.detail.sw }));
  let y = 936 + 12 + 9;
  push(text(32, y, b.detail.tag, { size: 9, weight: 600, color: C.gold }));
  push(text(492, y, b.detail.meta, { size: 9, weight: 600, color: C.muted, anchor: 'end' }));
  y += 24;
  push(text(32, y, b.detail.name, { size: 20, weight: 700, color: C.text }));
  y += 8;
  for (const line of b.detail.lines) {
    y += 9;
    push(text(32, y, line.text, { size: line.size, color: line.color, weight: line.weight ?? 400 }));
    y += line.extra ?? 0;
  }
  if (b.detail.chips) {
    y += 8;
    let cx = 32;
    for (const chip of b.detail.chips) {
      const w = est(chip, 9, 600) + 16;
      push(rect(cx, y - 12, w, 22, { r: 6, fill: C.slot, stroke: C.positive, sw: 1 }));
      push(text(cx + w / 2, y + 3, chip, { size: 9, weight: 600, color: C.positive, anchor: 'center' }));
      cx += w + 8;
    }
  }

  // buttons
  push(rect(16, 1116, 300, 56, { r: 10, fill: C.gold }));
  push(text(166, 1149, 'Learn · 1 vigil', { size: 16, weight: 700, color: C.bg, anchor: 'center' }));
  push(rect(328, 1116, 196, 56, { r: 10, fill: C.raised, stroke: C.steel, sw: 1 }));
  push(text(426, 1149, 'Reset · 50g', { size: 16, weight: 600, color: C.text, anchor: 'center' }));

  push(text(270, 1180 + 9, b.hint, { size: 9, weight: 600, color: C.tertiary, anchor: 'center' }));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="540" height="1200" viewBox="0 0 540 1200">
${rect(0, 0, 540, 1200, { fill: C.bg })}
${out.join('\n')}
</svg>`;
}

const bladeB1 = [
  { label: 'Sharpened', rank: '3/3', st: 'full', icon: 'slash' },
  { label: 'Footwork', rank: '0/2', st: 'avail', icon: 'step' },
];
const B1 = {
  title: 'Night 18 — Station V open',
  points: '16 spent · 18 earned · 50g',
  pointsR: ['ALL STATIONS OPEN', C.gold],
  plates: [
    { name: 'Blade', sub: '10 PTS · ATTUNED II', state: 'attuned' },
    { name: 'Marksman', sub: '2 PTS', state: 'plain' },
    { name: 'Sorcery', sub: '4 PTS · ATTUNED I', state: 'attuned' },
  ],
  numerals: [C.gold, C.gold, C.gold, C.gold, C.gold],
  rows: [
    [
      [{ label: 'Sharpened', rank: '3/3', st: 'full', icon: 'slash' }, { label: 'Footwork', rank: '0/2', st: 'avail', icon: 'step' }],
      [{ label: 'Steady Aim', rank: '2/3', st: 'part', icon: 'arc' }, { label: 'Keen Eye', rank: '0/2', st: 'avail', icon: 'star' }],
      [{ label: 'Arcane', rank: '3/3', st: 'full', icon: 'star' }, { label: 'Kindling', rank: '1/2', st: 'part', icon: 'flame' }],
    ],
    [
      [{ label: 'Heavy Swing', rank: '2/2', st: 'full', icon: 'bar' }, { label: 'Bloodletting', rank: '2/2', st: 'full', icon: 'drop' }],
      [{ label: 'Quick Nock', rank: '0/2', st: 'avail', icon: 'step' }, { label: 'Long Draw', rank: '0/2', st: 'avail', icon: 'arc' }],
      [{ label: 'Focus', rank: '0/2', st: 'avail', icon: 'star' }, { label: 'Frostbite', rank: '0/2', st: 'avail', icon: 'drop' }],
    ],
    [
      [{ label: 'Wide Arc', rank: '1/1', st: 'full', icon: 'arc' }, { label: 'choice taken', rank: '0/1', st: 'dim', icon: 'shield' }],
      [{ label: 'Frost Tips', rank: '0/1', st: 'avail', icon: 'drop' }, { label: 'Piercing', rank: '0/1', st: 'avail', icon: 'bolt' }],
      [{ label: 'Deep Winter', rank: '0/1', st: 'avail', icon: 'moon' }, { label: 'Overcharge', rank: '0/1', st: 'avail', icon: 'bolt' }],
    ],
    [
      [{ label: 'Iron Hide', rank: '2/2', st: 'full', icon: 'shield' }, { label: 'Whetstone', rank: '0/2', st: 'avail', icon: 'slash' }],
      [{ label: 'Deadeye', rank: '0/2', st: 'avail', icon: 'check' }, { label: 'Suppressing', rank: '0/2', st: 'avail', icon: 'bar' }],
      [{ label: 'Battle Trance', rank: '0/2', st: 'avail', icon: 'bolt' }, { label: 'Cinder', rank: '0/2', st: 'avail', icon: 'flame' }],
    ],
    [
      [{ label: 'Executioner', rank: '0/1', st: 'avail', icon: 'star' }, { label: 'Undying', rank: '0/1', st: 'sel', icon: 'shield' }],
      [{ label: 'Volley', rank: '0/1', st: 'dim', icon: 'bar' }, { label: "Hunter's", rank: '0/1', st: 'dim', icon: 'step' }],
      [{ label: 'Meteor', rank: '0/1', st: 'dim', icon: 'flame' }, { label: 'Rimebind', rank: '0/1', st: 'dim', icon: 'lock' }],
    ],
  ],
  caption: 'CAPSTONES NEED 8 PTS IN THEIR CRAFT · ATTUNEMENT II',
  pacts: [
    { name: 'Skirmisher', pair: 'BLADE + MARKS', state: 'dim' },
    { name: 'Spellblade', pair: 'BLADE + SORCERY', state: 'taken' },
    { name: 'Witchshot', pair: 'MARKS + SORCERY', state: 'dim' },
  ],
  detail: {
    stroke: C.gold, sw: 1,
    tag: 'STATION V · CAPSTONE', meta: 'RANK 0 / 1',
    name: 'Undying',
    lines: [
      { text: 'Blade · pick one of two capstones', size: 13, color: C.muted, extra: 6 },
      { text: '+6% lifesteal, +12 armour, +15 max HP', size: 13, color: C.text, extra: 10 },
      { text: 'ATTUNEMENT II IN BLADE — MET (10 PTS)', size: 9, color: C.positive, weight: 600 },
    ],
  },
  hint: 'A lost night refunds every vigil',
};

const B2 = {
  ...B1,
  title: 'Night 13 — two vigils free',
  points: '13 spent · 15 earned · 50g',
  pointsR: ['STATION V AT 15', C.tertiary],
  plates: [
    { name: 'Blade', sub: '10 PTS · ATTUNED II', state: 'attuned' },
    { name: 'Marksman', sub: '0 PTS', state: 'plain' },
    { name: 'Sorcery', sub: '3 PTS · NOT ATTUNED', state: 'pair' },
  ],
  numerals: [C.gold, C.gold, C.gold, C.gold, C.iron],
  rows: [
    [
      [{ label: 'Sharpened', rank: '3/3', st: 'full', icon: 'slash' }, { label: 'Footwork', rank: '0/2', st: 'avail', icon: 'step' }],
      [{ label: 'Steady Aim', rank: '0/3', st: 'avail', icon: 'arc' }, { label: 'Keen Eye', rank: '0/2', st: 'avail', icon: 'star' }],
      [{ label: 'Arcane', rank: '3/3', st: 'full', icon: 'star' }, { label: 'Kindling', rank: '0/2', st: 'avail', icon: 'flame' }],
    ],
    B1.rows[1],
    B1.rows[2].map((pair, i) => i === 0
      ? [{ label: 'Wide Arc', rank: '1/1', st: 'full', icon: 'arc' }, { label: 'choice taken', rank: '0/1', st: 'dim', icon: 'shield' }]
      : pair),
    [
      [
        { label: 'Iron Hide', rank: '2/2', st: 'full', icon: 'shield' },
        { label: 'Whetstone', rank: '0/2', st: 'avail', icon: 'slash' },
      ],
      B1.rows[3][1],
      B1.rows[3][2],
    ],
    [
      [{ label: 'Executioner', rank: '0/1', st: 'dim', icon: 'star' }, { label: 'Undying', rank: '0/1', st: 'dim', icon: 'shield' }],
      B1.rows[4][1],
      B1.rows[4][2],
    ],
  ],
  caption: 'STATION V NEEDS 15 VIGILS SPENT · 13 OF 15',
  pacts: [
    { name: 'Skirmisher', pair: 'BLADE + MARKS', state: 'dim' },
    { name: 'Spellblade', pair: 'BLADE + SORCERY', state: 'sel' },
    { name: 'Witchshot', pair: 'MARKS + SORCERY', state: 'dim' },
  ],
  detail: {
    stroke: C.arcane, sw: 2,
    tag: 'PACT · BLADE + SORCERY', meta: 'COST 1 VIGIL',
    name: 'Spellblade',
    lines: wrap('+8% spell power, +4% lifesteal. Weapon hits: 20% chance to burn for 4 dps over 2s.', 12, 460).map((t) => ({
      text: t, size: 12, color: C.text,
    })),
    chips: ['BLADE 10 / 3', 'SORCERY 3 / 3'],
  },
  hint: 'Pacts need 3 in each craft, not Attunement',
};

for (const [id, b] of [['b1', B1], ['b2', B2]]) {
  const svg = board(b);
  fs.writeFileSync(new URL(`./talent-mockup-${id}.svg`, import.meta.url), svg);
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1080 }, font: { loadSystemFonts: true } })
    .render()
    .asPng();
  fs.writeFileSync(new URL(`./talent-mockup-${id}.png`, import.meta.url), png);
  console.log(`${id}: ${(png.length / 1024).toFixed(0)} KiB`);
}
