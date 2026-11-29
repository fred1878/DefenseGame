// What-if: hide everything in Town except the depth-500 modal root (prices the
// overdraw of the town + dim rect under an opaque panel).
(() => {
  const t = window.__DEFENSEGAME_GAME__.scene.getScene("Town");
  for (const o of t.children.list)
    if (!(o.type === "Container" && o.depth >= 500)) o.setVisible(false);
  for (const o of t.children.list)
    if (
      o.type === "Container" &&
      o.depth >= 500 &&
      o.list[0]?.type === "Rectangle"
    )
      o.list[0].setVisible(false);
})();
