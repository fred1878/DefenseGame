// What-if: drop the roster list's WebGL mask filter (prices the FBO passes).
(() => {
  const g = window.__DEFENSEGAME_GAME__;
  let n = 0;
  const walk = (l) => {
    for (const o of l) {
      if (o.filters?.internal?.list?.length) {
        o.filters.internal.clear();
        n++;
      }
      if (Array.isArray(o.list)) walk(o.list);
    }
  };
  for (const s of g.scene.getScenes(true)) walk(s.children.list);
  console.log("cleared filters on", n);
})();
