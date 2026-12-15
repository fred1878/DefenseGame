#!/usr/bin/env node
/**
 * Shared-worker module-state audit.
 *
 * The `shared` Vitest project runs with `isolate: false`, so module-level
 * mutable state survives between test files. This check scans `src/**` for
 * top-level mutable declarations (`let`/`var`, empty `new Map/Set/WeakMap/
 * WeakSet`, empty `{}` and `[]`) and requires each module that has one to be:
 *
 *   - imported and used in `src/test/bootPublicConfig.ts` (reset before every
 *     test file), or
 *   - listed with a reason in `scripts/data/shared-state-allowlist.json`.
 *
 * A new caching or flag module without either fails here, before a shuffle
 * seed happens to catch it. Stale exemption rows also fail.
 *
 *   npm run check:shared-state
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BOOT = path.join(ROOT, "src/test/bootPublicConfig.ts");
const ALLOWLIST = path.join(ROOT, "scripts/data/shared-state-allowlist.json");
const EXCLUDED_PREFIXES = ["src/sim/", "src/test/"];
const EXCLUDED_FILES = new Set(["src/bootstrap.ts", "src/gameMain.ts"]);

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (full.endsWith(".ts") && !full.includes(".d.ts")) out.push(full);
  }
  return out;
}

function relative(file) {
  return path.relative(ROOT, file).split(path.sep).join("/");
}

function unwrap(node) {
  let current = node;
  while (
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isParenthesizedExpression(current) ||
    ts.isNonNullExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

function isEmptyContainer(init) {
  if (ts.isNewExpression(init)) {
    const callee = init.expression.getText();
    if (!/(Map|Set|WeakMap|WeakSet)$/.test(callee)) return false;
    const args = init.arguments;
    return (
      !args ||
      args.length === 0 ||
      args.every((arg) => {
        const value = unwrap(arg);
        return (
          ts.isArrayLiteralExpression(value) && value.elements.length === 0
        );
      })
    );
  }
  return (
    (ts.isObjectLiteralExpression(init) && init.properties.length === 0) ||
    (ts.isArrayLiteralExpression(init) && init.elements.length === 0)
  );
}

/** Labels for module-level mutable declarations in one source file. */
function mutableDeclarations(file) {
  const source = readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const hits = [];
  for (const statement of sf.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    const isConst =
      (statement.declarationList.flags & ts.NodeFlags.Const) !== 0;
    for (const declaration of statement.declarationList.declarations) {
      if (!isConst) {
        hits.push(`let ${declaration.name.getText(sf)}`);
      } else if (
        declaration.initializer &&
        isEmptyContainer(unwrap(declaration.initializer))
      ) {
        hits.push(`const ${declaration.name.getText(sf)} = empty container`);
      }
    }
  }
  return hits;
}

function resolveImportFile(fromFile, specifier) {
  if (!specifier.startsWith(".")) return null;
  const base = path.resolve(path.dirname(fromFile), specifier);
  for (const candidate of [`${base}.ts`, path.join(base, "index.ts")]) {
    if (existsSync(candidate)) return relative(candidate);
  }
  return null;
}

function usedIdentifiers(sourceFile) {
  const names = new Set();
  function visit(node) {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isIdentifier(node)) names.add(node.text);
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return names;
}

function importLocals(statement) {
  if (!ts.isImportDeclaration(statement)) return [];
  const clause = statement.importClause;
  if (!clause || clause.isTypeOnly) return [];
  if (!ts.isStringLiteral(statement.moduleSpecifier)) return [];
  const locals = [];
  if (clause.name) locals.push(clause.name.text);
  const bindings = clause.namedBindings;
  if (bindings && ts.isNamespaceImport(bindings)) {
    locals.push(bindings.name.text);
  }
  if (bindings && ts.isNamedImports(bindings)) {
    for (const element of bindings.elements) {
      if (!element.isTypeOnly) locals.push(element.name.text);
    }
  }
  return locals;
}

/** Modules reset through a runtime import used in bootPublicConfig.ts. */
function bootManagedModules() {
  const source = readFileSync(BOOT, "utf8");
  const sf = ts.createSourceFile(BOOT, source, ts.ScriptTarget.Latest, true);
  const used = usedIdentifiers(sf);
  const managed = new Set();
  for (const statement of sf.statements) {
    const locals = importLocals(statement);
    if (!locals.some((name) => used.has(name))) continue;
    if (!ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const target = resolveImportFile(BOOT, statement.moduleSpecifier.text);
    if (target) managed.add(target);
  }
  return managed;
}

function loadAllowlist() {
  if (!existsSync(ALLOWLIST)) return {};
  const body = JSON.parse(readFileSync(ALLOWLIST, "utf8"));
  return body.exemptions && typeof body.exemptions === "object"
    ? body.exemptions
    : {};
}

const flagged = new Map();
for (const file of walk(path.join(ROOT, "src"))) {
  const rel = relative(file);
  if (rel.endsWith(".test.ts")) continue;
  if (EXCLUDED_PREFIXES.some((prefix) => rel.startsWith(prefix))) continue;
  if (EXCLUDED_FILES.has(rel)) continue;
  const hits = mutableDeclarations(file);
  if (hits.length > 0) flagged.set(rel, hits);
}

const managed = bootManagedModules();
const exemptions = loadAllowlist();
const problems = [];

for (const [file, hits] of flagged) {
  if (managed.has(file)) continue;
  if (Object.hasOwn(exemptions, file)) {
    if (!String(exemptions[file]).trim()) {
      problems.push(`${file}: exemption has no reason`);
    }
    continue;
  }
  problems.push(
    `${file}: module-level state (${hits.join("; ")}) has no reset import in src/test/bootPublicConfig.ts and no exemption in scripts/data/shared-state-allowlist.json`,
  );
}

for (const file of Object.keys(exemptions)) {
  if (managed.has(file)) {
    problems.push(
      `${file}: stale exemption (now imported in bootPublicConfig.ts)`,
    );
  } else if (!flagged.has(file)) {
    problems.push(
      `${file}: stale exemption (no module-level mutable state found)`,
    );
  }
}

if (problems.length > 0) {
  console.error("shared-state audit failed:");
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

const managedFlagged = [...flagged.keys()].filter((file) =>
  managed.has(file),
).length;
console.log(
  `shared-state audit: ${flagged.size} modules with module-level state; ${managedFlagged} reset via bootPublicConfig imports; ${Object.keys(exemptions).length} exempt`,
);
