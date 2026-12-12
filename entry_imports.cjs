// Usage: node entry_imports.cjs <entryPath> [more entries...]
// Prints the export names of each entry module that no other file imports.
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = process.cwd();
const files = [];
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      walk(full);
    } else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")) {
      files.push(full);
    }
  }
})(path.join(root, "src"));

const sources = new Map();
for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  sources.set(file, {
    text,
    source: ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true),
  });
}

/** Names imported from `target` by every other file. */
function importedFrom(target) {
  const used = new Set();
  const stem = target.replace(/\.ts$/, "");
  for (const [file, { source }] of sources) {
    if (file === target) continue;
    const from = source.statements.filter(
      (s) => ts.isImportDeclaration(s) && s.moduleSpecifier.text.startsWith("."),
    );
    for (const decl of from) {
      const spec = decl.moduleSpecifier.text;
      const resolved = path.resolve(path.dirname(file), spec).replace(/\.ts$/, "");
      const isEntry =
        resolved === stem ||
        path.join(resolved, "index") === stem;
      if (!isEntry) continue;
      const bindings = decl.importClause?.namedBindings;
      if (bindings && ts.isNamedImports(bindings)) {
        for (const el of bindings.elements) used.add((el.propertyName ?? el.name).text);
      }
    }
  }
  return used;
}

/** Every name the file re-exports, from local modules only. */
function reExports(target) {
  const { source } = sources.get(target);
  const names = [];
  for (const stmt of source.statements) {
    if (!ts.isExportDeclaration(stmt) || !stmt.moduleSpecifier) continue;
    const bindings = stmt.exportClause;
    if (!bindings || !ts.isNamedExports(bindings)) continue;
    for (const el of bindings.elements) names.push((el.propertyName ?? el.name).text);
  }
  return names;
}

for (const arg of process.argv.slice(2)) {
  const entry = path.resolve(root, arg);
  const used = importedFrom(entry);
  const dead = reExports(entry).filter((name) => !used.has(name));
  console.log(`${arg}: ${reExports(entry).length} re-exports, ${dead.length} unused`);
  for (const name of dead) console.log("   UNUSED", name);
}
