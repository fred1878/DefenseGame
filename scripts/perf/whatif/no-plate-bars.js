// What-if: hide enemy nameplate HP-bar Graphics (prices the 2 batch breaks per enemy).
(() => {
  const d = window.__DEFENSEGAME_GAME__.scene.getScene("Defense");
  const tick = () => {
    const walk = (l) => {
      for (const o of l) {
        if (
          o.type === "Container" &&
          o.list?.length === 3 &&
          o.list[1].type === "Graphics" &&
          o.list[0].type === "Text"
        )
          o.list[1].setVisible(false);
        if (o.type === "Layer" || o.type === "Container") walk(o.list);
      }
    };
    walk(d.children.list);
  };
  d.events.on("postupdate", tick);
})();
