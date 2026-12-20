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
 *     test file), directly or through a `reset*`/`clear*` helper it calls, or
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

function importBindings(statement) {
  if (!ts.isImportDeclaration(statement)) return [];
  const clause = statement.importClause;
  if (!clause || clause.isTypeOnly) return [];
  if (!ts.isStringLiteral(statement.moduleSpecifier)) return [];
  const bindings = [];
  if (clause.name) {
    bindings.push({ local: clause.name.text, imported: "default" });
  }
  const named = clause.namedBindings;
  if (named && ts.isNamespaceImport(named)) {
    bindings.push({ local: named.name.text, imported: "*" });
  }
  if (named && ts.isNamedImports(named)) {
    for (const element of named.elements) {
      if (element.isTypeOnly) continue;
      bindings.push({
        local: element.name.text,
        imported: (element.propertyName ?? element.name).text,
      });
    }
  }
  return bindings;
}

const RESET_NAME = /^(reset|clear)/;
const moduleCache = new Map();

function sourceFile(file) {
  const source = readFileSync(file, "utf8");
  return ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
}

function calledIdentifiers(body) {
  const names = new Set();
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      names.add(node.expression.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(body);
  return names;
}

function recordImport(file, statement, info) {
  if (!ts.isStringLiteral(statement.moduleSpecifier)) return;
  const target = resolveImportFile(file, statement.moduleSpecifier.text);
  if (!target) return;
  for (const binding of importBindings(statement)) {
    info.imports.set(binding.local, { target, name: binding.imported });
  }
}

function recordReexport(file, statement, info) {
  if (
    !statement.moduleSpecifier ||
    !ts.isStringLiteral(statement.moduleSpecifier)
  ) {
    return;
  }
  const target = resolveImportFile(file, statement.moduleSpecifier.text);
  if (!target) return;
  if (!statement.exportClause) {
    info.stars.push(target);
  } else if (ts.isNamedExports(statement.exportClause)) {
    for (const element of statement.exportClause.elements) {
      info.reexports.push({
        exported: element.name.text,
        local: (element.propertyName ?? element.name).text,
        target,
      });
    }
  }
}

function moduleInfo(file) {
  if (moduleCache.has(file)) return moduleCache.get(file);
  const sf = sourceFile(file);
  const info = {
    imports: new Map(),
    reexports: [],
    stars: [],
    functions: new Map(),
  };
  for (const statement of sf.statements) {
    if (ts.isImportDeclaration(statement)) {
      recordImport(file, statement, info);
    } else if (ts.isExportDeclaration(statement)) {
      recordReexport(file, statement, info);
    } else if (
      ts.isFunctionDeclaration(statement) &&
      statement.name &&
      statement.body
    ) {
      info.functions.set(
        statement.name.text,
        calledIdentifiers(statement.body),
      );
    }
  }
  moduleCache.set(file, info);
  return info;
}

function resolveExport(file, name, seen = new Set()) {
  const key = `${file}#${name}`;
  if (seen.has(key)) return null;
  seen.add(key);
  const info = moduleInfo(file);
  if (info.functions.has(name)) return { file, name };
  for (const reexport of info.reexports) {
    if (reexport.exported !== name) continue;
    const found = resolveExport(reexport.target, reexport.local, seen);
    if (found) return found;
  }
  for (const star of info.stars) {
    const found = resolveExport(star, name, seen);
    if (found) return found;
  }
  return null;
}

/** Mark modules a called reset/clear helper clears, following helpers it calls. */
function collectResetModules(file, name, managed, seen = new Set()) {
  const resolved = resolveExport(file, name);
  if (!resolved) return;
  const key = `${resolved.file}#${resolved.name}`;
  if (seen.has(key)) return;
  seen.add(key);
  managed.add(resolved.file);
  const info = moduleInfo(resolved.file);
  for (const called of info.functions.get(resolved.name) ?? []) {
    const binding = info.imports.get(called);
    if (!binding || !RESET_NAME.test(binding.name)) continue;
    collectResetModules(binding.target, binding.name, managed, seen);
  }
}

/** Modules reset through a runtime import used in bootPublicConfig.ts. */
function bootManagedModules() {
  const sf = sourceFile(BOOT);
  const used = usedIdentifiers(sf);
  const managed = new Set();
  for (const statement of sf.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    if (!ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const target = resolveImportFile(BOOT, statement.moduleSpecifier.text);
    if (!target) continue;
    const bindings = importBindings(statement).filter((binding) =>
      used.has(binding.local),
    );
    if (bindings.length === 0) continue;
    managed.add(target);
    for (const binding of bindings) {
      if (RESET_NAME.test(binding.imported)) {
        collectResetModules(target, binding.imported, managed);
      }
    }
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
