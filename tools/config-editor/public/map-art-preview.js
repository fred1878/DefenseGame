/* Map-art preview rules for Config Studio.
 *
 * This is the browser-side twin of `src/world/mapArtPlan.ts`. The editor ships
 * as plain scripts with no bundler, so it cannot import the TypeScript module;
 * `tools/config-editor/mapArtPreview.test.ts` compares this plan with the
 * game's over scatter/strip/place fixtures (including bends), so the two
 * cannot drift. The key/file catalog is checked against `GROUND_TILE_ASSETS`
 * and `WALL_GATE_SETS` in the same test.
 */
(function (root) {
  const groundTiles = [
    { key: "ground_0", file: "tile_00.png" },
    { key: "ground_night_grass", file: "night_grass_64.png" },
    { key: "ground_night_grass_b", file: "night_grass_b_64.png" },
    { key: "ground_night_grass_c", file: "night_grass_c_64.png" },
    { key: "ground_night_grass_d", file: "night_grass_d_64.png" },
    { key: "ground_night_road", file: "night_road_64.png" },
    { key: "ground_night_road_b", file: "night_road_b_64.png" },
    { key: "ground_night_road_c", file: "night_road_c_64.png" },
    { key: "ground_night_road_d", file: "night_road_d_64.png" },
    { key: "ground_night_road_edge", file: "night_road_edge_64.png" },
    { key: "ground_night_road_edge_b", file: "night_road_edge_b_64.png" },
    { key: "ground_night_road_edge_c", file: "night_road_edge_c_64.png" },
    { key: "ground_night_road_edge_d", file: "night_road_edge_d_64.png" },
    { key: "ground_night_road_edge_e", file: "night_road_edge_e_64.png" },
    {
      key: "ground_night_road_tracks",
      file: "night_road_tracks_1408.png",
    },
    {
      key: "ground_night_road_tracks_b",
      file: "night_road_tracks_b_1408.png",
    },
    {
      key: "ground_night_road_tracks_c",
      file: "night_road_tracks_c_1408.png",
    },
    {
      key: "ground_night_road_gutter",
      file: "night_road_gutter_1408.png",
    },
    {
      key: "ground_night_corner_tracks",
      file: "night_corner_tracks_320.png",
    },
    {
      key: "ground_night_road_corner",
      file: "night_road_corner_128.png",
    },
    {
      key: "ground_night_road_corner_b",
      file: "night_road_corner_b_128.png",
    },
    {
      key: "ground_night_corner_tracks_b",
      file: "night_corner_tracks_b_320.png",
    },
    { key: "ground_town_street", file: "town_street_64.png" },
    { key: "ground_town_street_b", file: "town_street_b_64.png" },
    { key: "ground_town_street_c", file: "town_street_c_64.png" },
    { key: "ground_town_street_d", file: "town_street_d_64.png" },
    { key: "ground_town_street_edge", file: "town_street_edge_64.png" },
    { key: "ground_town_street_edge_b", file: "town_street_edge_b_64.png" },
    { key: "ground_town_street_edge_c", file: "town_street_edge_c_64.png" },
    { key: "ground_town_street_edge_d", file: "town_street_edge_d_64.png" },
    { key: "ground_town_plaza", file: "town_plaza_64.png" },
    { key: "ground_town_plaza_b", file: "town_plaza_b_64.png" },
    { key: "ground_town_plaza_c", file: "town_plaza_c_64.png" },
    { key: "ground_town_plaza_d", file: "town_plaza_d_64.png" },
    { key: "ground_town_street_awning", file: "town_street_awning_128.png" },
    { key: "ground_town_lane", file: "town_lane_64.png" },
    { key: "ground_town_lane_b", file: "town_lane_b_64.png" },
    { key: "ground_town_lane_c", file: "town_lane_c_64.png" },
    { key: "ground_town_lane_d", file: "town_lane_d_64.png" },
    { key: "ground_town_lane_edge", file: "town_lane_edge_64.png" },
    { key: "ground_town_lane_edge_b", file: "town_lane_edge_b_64.png" },
    { key: "ground_town_lane_edge_c", file: "town_lane_edge_c_64.png" },
    { key: "ground_town_lane_edge_d", file: "town_lane_edge_d_64.png" },
    { key: "ground_town_lane_yard", file: "town_lane_yard_64.png" },
    { key: "ground_town_lane_yard_b", file: "town_lane_yard_b_64.png" },
    { key: "ground_town_lane_yard_c", file: "town_lane_yard_c_64.png" },
    { key: "ground_town_lane_yard_d", file: "town_lane_yard_d_64.png" },
    { key: "ground_town_lane_awning", file: "town_lane_awning_128.png" },
  ];

  const gateSets = ["wall_gate_night"];

  /** Stable per-tile hash for a scatter layer (field coordinates). */
  function floorTileHash(tx, ty) {
    let hash = (tx * 374761393 + ty * 668265263) >>> 0;
    hash = (hash ^ (hash >>> 13)) * 1274126177;
    return (hash ^ (hash >>> 16)) >>> 0;
  }

  /** Stable per-tile hash for a strip (position inside that strip). */
  function stripTileHash(tx, ty) {
    let hash = (tx * 2246822519 + ty * 3266489917) >>> 0;
    hash = (hash ^ (hash >>> 15)) * 2654435761;
    return (hash ^ (hash >>> 13)) >>> 0;
  }

  const keyOf = (x, y) => x.toFixed(2) + "," + y.toFixed(2);
  const inside = (x, y, cols, rows) =>
    x >= 0 && y >= 0 && x < cols && y < rows;

  function planScatter(layer, index, keys, cols, rows) {
    const out = [];
    if (keys.length === 0) return out;
    const startX = layer.area.x;
    const startY = layer.area.y;
    const endX = startX + layer.area.w;
    const endY = startY + layer.area.h;
    for (let ty = startY; ty < endY; ty++) {
      for (let tx = startX; tx < endX; tx++) {
        if (!inside(tx, ty, cols, rows)) continue;
        const hash = floorTileHash(tx, ty);
        out.push({
          x: tx,
          y: ty,
          textureKey: keys[hash % keys.length],
          angle: keys.length > 1 ? ((hash >>> 8) & 3) * 90 : 0,
          flipX: false,
          flipY: false,
          layer: index,
          role: "scatter",
        });
      }
    }
    return out;
  }

  function stripCells(layer) {
    const cells = [];
    for (let along = 0; along < layer.lengthTiles; along++) {
      for (let across = 0; across < layer.widthTiles; across++) {
        const x = layer.axis === "v" ? layer.x + across : layer.x + along;
        const y = layer.axis === "v" ? layer.y + along : layer.y + across;
        cells.push({ x, y, across, along });
      }
    }
    return cells;
  }

  function stripCoverage(layers) {
    const covered = new Set();
    for (const layer of layers) {
      if (layer.kind !== "strip") continue;
      for (const cell of stripCells(layer)) covered.add(keyOf(cell.x, cell.y));
    }
    return covered;
  }

  function planStrip(
    layer,
    index,
    keys,
    edgeKeys,
    tracksKey,
    covered,
    cols,
    rows,
  ) {
    const out = [];
    if (keys.length === 0) return out;
    const useEdges = layer.widthTiles >= 3 && edgeKeys.length > 0;
    for (let along = 0; along < layer.lengthTiles; along++) {
      for (let across = 0; across < layer.widthTiles; across++) {
        const x = layer.axis === "v" ? layer.x + across : layer.x + along;
        const y = layer.axis === "v" ? layer.y + along : layer.y + across;
        const cell = { x: x, y: y, across: across, along: along };
        if (!inside(cell.x, cell.y, cols, rows)) continue;
        const onLow = across === 0;
        const onHigh = across === layer.widthTiles - 1;
        const onEdge = useEdges && (onLow || onHigh);
        const hash = stripTileHash(cell.across, cell.along);
        let angle = 0;
        let flipX = false;
        let textureKey = null;
        let role = "strip";
        if (onEdge) {
          const outsideX =
            layer.axis === "v" ? cell.x + (onLow ? -1 : 1) : cell.x;
          const outsideY =
            layer.axis === "v" ? cell.y : cell.y + (onLow ? -1 : 1);
          if (!covered.has(keyOf(outsideX, outsideY))) {
            angle = layer.axis === "v" ? 0 : onLow ? 90 : 270;
            flipX = layer.axis === "v" && !onLow;
            textureKey = edgeKeys[hash % edgeKeys.length];
            role = "edge";
          }
        }
        if (!textureKey) {
          flipX = (hash & 16) !== 0;
          textureKey = keys[hash % keys.length];
        }
        out.push({
          kind: "tile",
          tile: {
            x: cell.x,
            y: cell.y,
            textureKey,
            angle,
            flipX,
            flipY: (hash & 32) !== 0,
            layer: index,
            role,
          },
        });
      }
    }

    if (tracksKey && layer.widthTiles >= 3) {
      const vertical = layer.axis === "v";
      const span = layer.tracksSpanTiles;
      const gap = layer.tracksGapTiles || 0;
      const runs = [];
      if (span === undefined) {
        runs.push({ start: 0, length: layer.lengthTiles });
      } else {
        for (let start = 0; start + span <= layer.lengthTiles; start += span + gap) {
          runs.push({ start: start, length: span });
        }
      }
      for (const run of runs) {
        out.push({
          kind: "overlay",
          overlay: {
            textureKey: tracksKey,
            cx:
              layer.x +
              (vertical ? layer.widthTiles / 2 : run.start + run.length / 2),
            cy:
              layer.y +
              (vertical ? run.start + run.length / 2 : layer.widthTiles / 2),
            widthTiles: layer.widthTiles - 2,
            heightTiles: run.length,
            angle: vertical ? 0 : 90,
            flipX: false,
            flipY: false,
            layer: index,
          },
        });
      }
    }
    return out;
  }

  function planPlace(layer, index, exists, cols, rows) {
    const out = [];
    for (const tile of layer.tiles) {
      if (!exists(tile.textureKey)) continue;
      if (!inside(tile.x, tile.y, cols, rows)) continue;
      out.push({
        kind: "tile",
        tile: {
          x: tile.x,
          y: tile.y,
          textureKey: tile.textureKey,
          angle: tile.angle ?? 0,
          flipX: tile.flipX ?? false,
          flipY: tile.flipY ?? false,
          layer: index,
          role: "place",
        },
      });
    }
    return out;
  }

  function plan(input) {
    const exists = input.textureExists || (() => true);
    const ground = [];
    const features = [];
    const covered = stripCoverage(input.layers);

    input.layers.forEach((layer, index) => {
      if (layer.kind === "scatter") {
        ground.push.apply(
          ground,
          planScatter(
            layer,
            index,
            layer.textureKeys.filter(exists),
            input.cols,
            input.rows,
          ),
        );
        return;
      }
      if (layer.kind === "strip") {
        const tracks = layer.tracksTextureKey || null;
        features.push.apply(
          features,
          planStrip(
            layer,
            index,
            layer.textureKeys.filter(exists),
            (layer.edgeTextureKeys || []).filter(exists),
            tracks && exists(tracks) ? tracks : null,
            covered,
            input.cols,
            input.rows,
          ),
        );
        return;
      }
      features.push.apply(
        features,
        planPlace(layer, index, exists, input.cols, input.rows),
      );
    });

    if (input.layers.length === 0) return { ground, features };
    (input.overlays || []).forEach((overlay, i) => {
      if (!exists(overlay.textureKey)) return;
      features.push({
        kind: "overlay",
        overlay: {
          textureKey: overlay.textureKey,
          cx: overlay.cx,
          cy: overlay.cy,
          widthTiles: overlay.widthTiles,
          heightTiles: overlay.heightTiles,
          angle: overlay.angle || 0,
          flipX: overlay.flipX || false,
          flipY: overlay.flipY || false,
          layer: input.layers.length + i,
        },
      });
    });

    return { ground, features };
  }

  function groundFile(key) {
    const hit = groundTiles.find((tile) => tile.key === key);
    return hit ? hit.file : null;
  }

  root.MAP_ART_PREVIEW = {
    groundTiles,
    gateSets,
    plan,
    floorTileHash,
    stripTileHash,
    groundFile,
  };
})(typeof window !== "undefined" ? window : globalThis);
