/* A local stand-in for api.github.com, for rehearsing Config Studio's save path.
 *
 * Bun only, no dependencies, no credentials and no disk writes: the repository lives
 * in memory, seeded from the blobs at HEAD, and dies with the process. Run it, then open
 * the editor with `?api=http://127.0.0.1:8788` and connect with token `stub-token`.
 *
 *   "$FREEBUFF_BUN" run tools/config-editor/stub/server.js
 *
 * It implements only the calls public/github.js makes, with GitHub's status codes and
 * merge rules: a ref that already exists is a 422, a merge before the checks finish is a
 * 405, a stale head sha is a 409. `PATCH /pulls/:n {"state":"closed"}` closes a pull
 * request unmerged, so the editor's "the PR was closed" path can be rehearsed.
 * `/__stub/state` reports branches, PRs, the request log and a line diff of every config
 * whose blob differs from the seed.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const PORT = Number(process.env.STUB_PORT || 8788);
const TOKEN = process.env.STUB_TOKEN || "stub-token";
const OWNER = "fred1878";
const REPO = "DefenseGame";
const BASE = "main";
const DATA_DIR = "public/data";
const CHECK_DELAY = Number(process.env.STUB_CHECK_MS || 2500);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const ROOT = resolve(import.meta.dir, "../../..");

const FILES = [
  "buildings.json",
  "consumables.json",
  "damage-numbers.json",
  "defense-maps.json",
  "enemies.json",
  "enemy-ai.json",
  "entity-physics.json",
  "gameplay.json",
  "hit-flash.json",
  "items.json",
  "loot.json",
  "player.json",
  "shops.json",
  "spell_input.json",
  "spells.json",
  "structures.json",
  "talents.json",
  "town_buildings.json",
  "town_layout.json",
  "waves.json",
];

/* ------------------------------------------------------------------ the repo */

const blobs = new Map(); // sha -> text
const trees = new Map(); // sha -> [{ path, mode, type, sha }]
const commits = new Map(); // sha -> { tree, parents, message }
const refs = new Map(); // branch -> sha
const pulls = [];
const checks = new Map(); // commit sha -> [{ name, due }]
const log = [];

const sha1 = (data) => createHash("sha1").update(data).digest("hex");
const objectSha = (type, content) =>
  sha1(Buffer.concat([Buffer.from(`${type} ${Buffer.byteLength(content)}\0`), Buffer.from(content)]));

/** The blob at HEAD, i.e. what the Contents API would hand the browser. */
function seedTexts() {
  const out = {};
  for (const name of FILES) {
    const shown = Bun.spawnSync(["git", "show", `HEAD:${DATA_DIR}/${name}`], { cwd: ROOT });
    out[name] = shown.success
      ? shown.stdout.toString()
      : readFileSync(join(ROOT, DATA_DIR, name), "utf8").replace(/\r\n/g, "\n");
  }
  return out;
}

const seed = seedTexts();
const seedEntries = Object.entries(seed).map(([name, text]) => {
  const sha = objectSha("blob", text);
  blobs.set(sha, text);
  return { path: `${DATA_DIR}/${name}`, mode: "100644", type: "blob", sha };
});
const seedTree = objectSha("tree", JSON.stringify(seedEntries));
trees.set(seedTree, seedEntries);
const seedCommit = objectSha("commit", `seed\n${seedTree}`);
commits.set(seedCommit, { tree: seedTree, parents: [], message: "seed" });
refs.set(BASE, seedCommit);

function mkCommit(tree, parents, message) {
  const sha = objectSha("commit", `${message}\n${tree}\n${parents.join(",")}`);
  commits.set(sha, { tree, parents, message });
  return sha;
}

/* ------------------------------------------------------------------ responses */

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new HttpError(status, message);
};

const json = (status, body) => ({ status, body });
const commitJson = (sha) => ({
  sha,
  tree: { sha: commits.get(sha).tree },
  parents: commits.get(sha).parents.map((p) => ({ sha: p })),
  message: commits.get(sha).message,
});

function refJson(name) {
  const sha = refs.get(name);
  if (!sha) fail(404, "Not Found");
  return { ref: `refs/heads/${name}`, object: { sha, type: "commit" } };
}

function repoJson() {
  return { id: 1, name: REPO, full_name: `${OWNER}/${REPO}`, default_branch: BASE, owner: { login: OWNER } };
}

function contentsJson(file, ref) {
  const sha = refs.get(ref || BASE);
  if (!sha) fail(404, "No commit found for the ref");
  const entry = trees.get(commits.get(sha).tree).find((e) => e.path === `${DATA_DIR}/${file}`);
  if (!entry) fail(404, "Not Found");
  const text = blobs.get(entry.sha);
  return {
    type: "file",
    name: file,
    path: `${DATA_DIR}/${file}`,
    sha: entry.sha,
    size: Buffer.byteLength(text),
    encoding: "base64",
    // GitHub wraps base64 at 60 characters; the client must cope with the newlines.
    content: Buffer.from(text).toString("base64").replace(/(.{60})/g, "$1\n"),
  };
}

function pullJson(pr) {
  const closed = pr.merged || pr.closed;
  return {
    number: pr.number,
    state: closed ? "closed" : "open",
    title: pr.title,
    body: pr.body,
    html_url: `${ORIGIN}/pull/${pr.number}`,
    merged: pr.merged,
    mergeable: closed ? null : Date.now() - pr.createdAt < 1500 ? null : isAncestor(refs.get(pr.base), pr.headSha),
    mergeable_state: closed ? "unknown" : isAncestor(refs.get(pr.base), pr.headSha) ? "clean" : "behind",
    head: { ref: pr.head, sha: pr.headSha, label: `${OWNER}:${pr.head}` },
    base: { ref: pr.base },
    user: { login: OWNER },
  };
}

/* ------------------------------------------------------------------ the calls */

const CHECKS = ["changes", "static", "verify", "e2e (1)", "e2e (2)", "e2e (3)"];

function scheduleChecks(sha) {
  checks.set(
    sha,
    CHECKS.map((name, i) => ({ name, due: Date.now() + CHECK_DELAY + i * 400 })),
  );
}

function checkRunsJson(sha) {
  const runs = (checks.get(sha) || []).map((c, i) => {
    const done = Date.now() >= c.due;
    return {
      id: i + 1,
      name: c.name,
      status: done ? "completed" : "in_progress",
      conclusion: done ? "success" : null,
      started_at: new Date(c.due - CHECK_DELAY).toISOString(),
      completed_at: done ? new Date(c.due).toISOString() : null,
    };
  });
  return { total_count: runs.length, check_runs: runs };
}

function createBlob(body) {
  if (body?.encoding !== "utf-8" || typeof body.content !== "string") {
    fail(422, "Invalid blob encoding");
  }
  const sha = objectSha("blob", body.content);
  blobs.set(sha, body.content);
  return json(201, { sha });
}

function createTree(body) {
  const base = body?.base_tree ? trees.get(body.base_tree) : [];
  if (!base) fail(422, "Tree SHA does not exist");
  const entries = [...base];
  for (const e of body.tree || []) {
    if (!blobs.has(e.sha)) fail(422, `Invalid tree entry sha ${e.sha}`);
    const at = entries.findIndex((x) => x.path === e.path);
    if (at === -1) entries.push({ path: e.path, mode: e.mode, type: e.type, sha: e.sha });
    else entries[at] = { path: e.path, mode: e.mode, type: e.type, sha: e.sha };
  }
  const sha = objectSha("tree", JSON.stringify(entries));
  trees.set(sha, entries);
  return json(201, { sha, tree: entries });
}

function createCommit(body) {
  if (!trees.has(body?.tree)) fail(422, "Tree SHA does not exist");
  for (const parent of body.parents || []) if (!commits.has(parent)) fail(422, `Parent ${parent} does not exist`);
  if (!body.message) fail(422, "Commit message is required");
  return json(201, commitJson(mkCommit(body.tree, body.parents || [], body.message)));
}

function createRef(body) {
  const ref = String(body?.ref || "");
  if (!ref.startsWith("refs/heads/")) fail(422, "Reference must be refs/heads/<branch>");
  if (!commits.has(body.sha)) fail(422, `Object does not exist [${body.sha}]`);
  const name = ref.slice("refs/heads/".length);
  if (refs.has(name)) fail(422, "Reference already exists");
  refs.set(name, body.sha);
  return json(201, { ref, object: { sha: body.sha, type: "commit" } });
}

/** A push to an existing branch: fast-forward only, and open PRs follow it. */
function updateRef(body, refPath) {
  const name = String(refPath || "").replace(/^heads\//, "");
  const current = refs.get(name);
  if (!current) fail(404, "Not Found");
  if (!commits.has(body?.sha)) fail(422, `Object does not exist [${body.sha}]`);
  if (!body?.force && !isAncestor(current, body.sha)) fail(422, "Update is not a fast forward");
  refs.set(name, body.sha);
  for (const pr of pulls) {
    if (!pr.merged && !pr.closed && pr.head === name) {
      pr.headSha = body.sha;
      scheduleChecks(body.sha);
    }
  }
  return json(200, refJson(name));
}

function listPulls(query) {
  const state = query.get("state") || "open";
  const head = query.get("head");
  return pulls
    .filter((p) => (state === "all" ? true : state === "closed" ? p.merged || p.closed : !p.merged && !p.closed))
    .filter((p) => (head ? `${OWNER}:${p.head}` === head : true))
    .map(pullJson);
}

function createPull(body) {
  const head = String(body?.head || "");
  const base = String(body?.base || "");
  if (!refs.has(head)) fail(422, `Validation Failed: head sha can't be blank, head is invalid ("${head}")`);
  if (!refs.has(base)) fail(422, `Validation Failed: base is invalid ("${base}")`);
  if (pulls.some((p) => p.head === head && p.base === base && !p.merged && !p.closed)) {
    fail(422, `Validation Failed: A pull request already exists for ${OWNER}:${head}.`);
  }
  const pr = {
    number: pulls.length + 1,
    head,
    base,
    headSha: refs.get(head),
    title: body.title || "",
    body: body.body || "",
    merged: false,
    createdAt: Date.now(),
  };
  pulls.push(pr);
  scheduleChecks(pr.headSha);
  return json(201, pullJson(pr));
}

function getPull(number) {
  const pr = pulls.find((p) => p.number === number);
  if (!pr) fail(404, "Not Found");
  return pullJson(pr);
}

function updatePull(number, body) {
  const pr = pulls.find((p) => p.number === number);
  if (!pr) fail(404, "Not Found");
  if (pr.merged) fail(422, "Cannot reopen a merged pull request");
  if (body?.state === "closed") pr.closed = true;
  else if (body?.state === "open") pr.closed = false;
  else fail(422, "Invalid state");
  return json(200, pullJson(pr));
}

function mergePull(number, body) {
  const pr = pulls.find((p) => p.number === number);
  if (!pr) fail(404, "Not Found");
  if (pr.merged || pr.closed) fail(405, "Pull Request is not mergeable");
  if (body?.sha && body.sha !== pr.headSha) {
    fail(409, "Head branch was modified. Review and try the merge again.");
  }
  const runs = checkRunsJson(pr.headSha).check_runs;
  const pending = runs.find((r) => r.status !== "completed" || r.conclusion !== "success");
  if (pending) fail(405, `Required status check "${pending.name}" is expected.`);
  if (!isAncestor(refs.get(pr.base), pr.headSha)) {
    fail(405, "Base branch was modified. Review and try the merge again.");
  }
  const mergeSha = mkCommit(commits.get(pr.headSha).tree, [refs.get(pr.base), pr.headSha], `Merge pull request #${pr.number}`);
  refs.set(pr.base, mergeSha);
  pr.merged = true;
  return json(200, { sha: mergeSha, merged: true, message: "Pull Request successfully merged" });
}

/* ------------------------------------------------------------------ prs */

/** True when `ancestor` is reachable from `sha` (a merge commit counts). */
function isAncestor(ancestor, sha) {
  const seen = new Set();
  const stack = [sha];
  while (stack.length) {
    const cur = stack.pop();
    if (cur === ancestor) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const parent of commits.get(cur)?.parents || []) stack.push(parent);
  }
  return false;
}

/** Merge the base branch into the pull request's head, as GitHub's button does. */
function updateBranch(number, body) {
  const pr = pulls.find((p) => p.number === number);
  if (!pr) fail(404, "Not Found");
  if (pr.merged || pr.closed) fail(405, "Pull Request is not mergeable");
  if (body?.expected_head_sha && body.expected_head_sha !== pr.headSha) {
    fail(409, "Head branch was modified. Review and try the merge again.");
  }
  if (isAncestor(refs.get(pr.base), pr.headSha)) fail(422, "This branch is not behind the upstream.");
  pr.headSha = mkCommit(commits.get(pr.headSha).tree, [refs.get(pr.base), pr.headSha], "Merge base into " + pr.head);
  scheduleChecks(pr.headSha);
  return json(202, { message: "Updating pull request branch." });
}

/** Test hook: move `main` on so an open pull request is behind. */
function advanceBase() {
  const cur = refs.get(BASE);
  const sha = mkCommit(commits.get(cur).tree, [cur], "Advance main");
  refs.set(BASE, sha);
  return json(200, { sha });
}

function changedFiles(branch = BASE) {
  const head = refs.get(branch);
  if (!head) return [];
  const entries = trees.get(commits.get(head).tree) || [];
  const out = [];
  for (const entry of entries) {
    const name = entry.path.slice(DATA_DIR.length + 1);
    const now = blobs.get(entry.sha) ?? "";
    const before = seed[name];
    if (before === undefined || now === before) continue;
    const a = before.split("\n");
    const b = now.split("\n");
    const changed = [];
    for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
      if (a[i] !== b[i]) changed.push({ line: i + 1, before: a[i] ?? null, after: b[i] ?? null });
    }
    out.push({ path: entry.path, changedLines: changed.length, changed: changed.slice(0, 8) });
  }
  return out;
}

function stateJson() {
  return {
    branches: Object.fromEntries(refs),
    pulls: pulls.map((p) => ({
      number: p.number,
      head: p.head,
      base: p.base,
      sha: p.headSha,
      merged: p.merged,
      closed: Boolean(p.closed),
      title: p.title,
      changedFiles: changedFiles(p.head),
    })),
    changedFiles: changedFiles(BASE),
    checks: Object.fromEntries([...checks].map(([sha, runs]) => [sha, checkRunsJson(sha).check_runs.map((r) => `${r.name}:${r.status}`)])),
    requests: log.slice(-40),
  };
}

/* ------------------------------------------------------------------ the server */

function handle(method, url, body) {
  const seg = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);

  if (seg[0] === "__stub") {
    if (seg[1] === "state") return json(200, stateJson());
    if (seg[1] === "advance" && method === "POST") return advanceBase();
    fail(404, "Not Found");
  }

  if (seg[0] !== "repos") fail(404, "Not Found");
  if (seg[1] !== OWNER || String(seg[2]).toLowerCase() !== REPO.toLowerCase()) fail(404, "Not Found");
  const rest = seg.slice(3);

  if (rest.length === 0 && method === "GET") return json(200, repoJson());

  if (rest[0] === "contents" && rest[1] === "public" && rest[2] === "data") {
    if (method !== "GET") fail(405, "Method Not Allowed");
    return json(200, contentsJson(rest.slice(3).join("/"), url.searchParams.get("ref")));
  }

  if (rest[0] === "git") {
    const [, kind, ...more] = rest;
    if (kind === "ref" && method === "GET") return json(200, refJson(more.join("/").replace(/^heads\//, "")));
    if (kind === "refs" && method === "POST") return createRef(body);
    if (kind === "refs" && method === "PATCH") return updateRef(body, more.join("/"));
    if (kind === "blobs" && method === "POST") return createBlob(body);
    if (kind === "trees" && method === "POST") return createTree(body);
    if (kind === "trees" && method === "GET") {
      // GitHub resolves a commit sha to its tree here; the editor asks for both.
      const sha = trees.has(more[0]) ? more[0] : commits.get(more[0])?.tree;
      const entries = trees.get(sha);
      if (!entries) fail(404, "Not Found");
      return json(200, { sha, tree: entries });
    }
    if (kind === "commits" && method === "GET") {
      if (!commits.has(more[0])) fail(404, "Not Found");
      return json(200, commitJson(more[0]));
    }
    if (kind === "commits" && method === "POST") return createCommit(body);
    fail(404, "Not Found");
  }

  if (rest[0] === "commits" && rest[2] === "check-runs" && method === "GET") {
    if (!commits.has(rest[1])) fail(404, "Not Found");
    return json(200, checkRunsJson(rest[1]));
  }

  if (rest[0] === "pulls") {
    if (rest.length === 1 && method === "GET") return json(200, listPulls(url.searchParams));
    if (rest.length === 1 && method === "POST") return createPull(body);
    if (rest.length === 2 && method === "GET") return json(200, getPull(Number(rest[1])));
    if (rest.length === 2 && method === "PATCH") return updatePull(Number(rest[1]), body);
    if (rest.length === 3 && rest[2] === "update-branch" && method === "PUT") return updateBranch(Number(rest[1]), body);
    if (rest.length === 3 && rest[2] === "merge" && method === "PUT") return mergePull(Number(rest[1]), body);
  }

  fail(404, "Not Found");
}

const cors = (req) => ({
  "Access-Control-Allow-Origin": req.headers.get("origin") || "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-github-api-version, accept",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, OPTIONS",
  "Access-Control-Expose-Headers": "Content-Type",
  "Access-Control-Max-Age": "600",
  Vary: "Origin",
});

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") {
      log.push({ method: "OPTIONS", path: url.pathname + url.search, status: 204 });
      return new Response(null, { status: 204, headers: cors(req) });
    }

    const authorized = req.headers.get("authorization") === `Bearer ${TOKEN}`;
    let status = 500;
    let payload;
    try {
      if (!authorized) throw new HttpError(401, "Bad credentials");
      const body = ["POST", "PUT", "PATCH"].includes(req.method) ? await req.json().catch(() => null) : null;
      const result = handle(req.method, url, body);
      status = result.status;
      payload = result.body;
    } catch (error) {
      status = error.status || 500;
      payload = { message: error.message || "Server Error" };
    }

    log.push({ method: req.method, path: url.pathname + url.search, status });
    const path = url.pathname + url.search;
    if (!path.startsWith("/__stub")) console.log(`${status} ${req.method} ${path}`);

    return new Response(JSON.stringify(payload), {
      status,
      headers: { ...cors(req), "Content-Type": "application/json; charset=utf-8" },
    });
  },
});

console.log(`stub api.github.com on ${server.url} — ${OWNER}/${REPO}@${BASE} token "${TOKEN}"`);
console.log(`seeded ${seedEntries.length} files from HEAD; checks settle ${CHECK_DELAY}ms after a PR opens`);
