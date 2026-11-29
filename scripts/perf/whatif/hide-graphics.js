// What-if: hide every visible Graphics in the open panel scene(s) (prices the
// rounded-rect re-tessellation and the Graphics<->quad batch breaks).
(() => {
  const g = window.__DEFENSEGAME_GAME__;
  const walk = (l) => {
    for (const o of l) {
      if (o.type === "Graphics") o.setVisible(false);
      if (Array.isArray(o.list)) walk(o.list);
    }
  };
  for (const s of g.scene.getScenes(true))
    if (s.scene.key !== "Town" || window.__PERF_HIDE_TOWN_GFX__)
      walk(s.children.list);
})();
