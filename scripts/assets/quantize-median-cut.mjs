function rgbKey(r, g, b) {
  return `${r},${g},${b}`;
}

function collectOpaqueRgb(data, width, height) {
  const opaque = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 128) continue;
      opaque.push([data[i], data[i + 1], data[i + 2]]);
    }
  }
  return opaque;
}

function boxExtents(box) {
  let minR = 255;
  let maxR = 0;
  let minG = 255;
  let maxG = 0;
  let minB = 255;
  let maxB = 0;
  for (const [r, g, b] of box) {
    minR = Math.min(minR, r);
    maxR = Math.max(maxR, r);
    minG = Math.min(minG, g);
    maxG = Math.max(maxG, g);
    minB = Math.min(minB, b);
    maxB = Math.max(maxB, b);
  }
  return { minR, maxR, minG, maxG, minB, maxB };
}

function widestAxis({ minR, maxR, minG, maxG, minB, maxB }) {
  const spanR = maxR - minR;
  const spanG = maxG - minG;
  const spanB = maxB - minB;
  return spanR >= spanG && spanR >= spanB ? 0 : spanG >= spanB ? 1 : 2;
}

function averageRgb(box) {
  const avg = box.reduce(
    (acc, c) => [acc[0] + c[0], acc[1] + c[1], acc[2] + c[2]],
    [0, 0, 0],
  );
  return [
    Math.round(avg[0] / box.length),
    Math.round(avg[1] / box.length),
    Math.round(avg[2] / box.length),
  ];
}

function splitBox(box) {
  if (box.length < 2) return { paletteEntry: box[0], children: [] };
  const axis = widestAxis(boxExtents(box));
  box.sort((a, b) => a[axis] - b[axis]);
  const mid = Math.floor(box.length / 2);
  return {
    paletteEntry: averageRgb(box),
    children: [box.slice(0, mid), box.slice(mid)],
  };
}

/** Median-cut palette up to `target` colors from opaque pixels. */
export function medianCutPalette(imageData, target, seedPalette = []) {
  const { data, width, height } = imageData;
  const opaque = collectOpaqueRgb(data, width, height);
  if (opaque.length === 0) return seedPalette.map((c) => [...c]);

  const used = new Set(seedPalette.map((c) => rgbKey(...c)));
  const remaining = opaque.filter((c) => !used.has(rgbKey(...c)));
  const boxes = [remaining.length ? remaining : opaque];
  const palette = seedPalette.map((c) => [...c]);

  while (palette.length < target && boxes.length > 0) {
    boxes.sort((a, b) => b.length - a.length);
    const box = boxes.shift();
    if (!box?.length) break;
    const split = splitBox(box);
    if (split.paletteEntry) palette.push([...split.paletteEntry]);
    for (const child of split.children) {
      if (child.length) boxes.push(child);
    }
    if (palette.length >= target) break;
  }

  return palette.slice(0, target);
}
