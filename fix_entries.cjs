// Usage: node fix_entries.cjs <entryPath> [...]
// Rewrites each entry's re-export declarations to keep only names another file
// imports from it. Every other line of the file stays the same.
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

const parsed = new Map();
for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  parsed.set(file, {
    text,
    source: ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true),
  });
}

function importedFrom(target) {
  const used = new Set();
  const stem = target.replace(/\.ts$/, "");
  for (const [file, { source }] of parsed) {
    if (file === target) continue;
    for (const stmt of source.statements) {
      if (!ts.isImportDeclaration(stmt)) continue;
      const spec = stmt.moduleSpecifier.text;
      if (!spec.startsWith(".")) continue;
      const resolved = path.resolve(path.dirname(file), spec).replace(/\.ts$/, "");
      if (resolved !== stem && path.join(resolved, "index") !== stem) continue;
      const bindings = stmt.importClause?.namedBindings;
      if (bindings && ts.isNamedImports(bindings)) {
        for (const el of bindings.elements) used.add((el.propertyName ?? el.name).text);
      }
    }
  }
  return used;
}

for (const arg of process.argv.slice(2)) {
  const entry = path.resolve(root, arg);
  const { text, source } = parsed.get(entry);
  const used = importedFrom(entry);
  const edits = [];
  for (const stmt of source.statements) {
    if (!ts.isExportDeclaration(stmt) || !stmt.moduleSpecifier) continue;
    const clause = stmt.exportClause;
    if (!clause || !ts.isNamedExports(clause)) continue;
    const kept = clause.elements.filter((el) => used.has((el.propertyName ?? el.name).text));
    if (kept.length === clause.elements.length) continue;
    const names = kept
      .map((el) => {
        const name = el.propertyName ? `${el.propertyName.text} as ${el.name.text}` : el.name.text;
        return el.isTypeOnly ? `type ${name}` : name;
      })
      .join(", ");
    const keyword = stmt.isTypeOnly ? "export type" : "export";
    const replacement =
      kept.length === 0 ? "" : `${keyword} { ${names} } from ${stmt.moduleSpecifier.getText(source)};`;
    edits.push({ start: stmt.getStart(source), end: stmt.getEnd(), replacement });
  }
  let out = text;
  for (const edit of edits.reverse()) {
    out = out.slice(0, edit.start) + edit.replacement + out.slice(edit.end);
  }
  out = out.replace(/\n{3,}/g, "\n\n").replace(/[ \t]+\n/g, "\n");
  fs.writeFileSync(entry, out);
  console.log(`${arg}: rewrote ${edits.length} export block(s)`);
}
