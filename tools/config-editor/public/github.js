/* GitHub data layer for Config Studio.
 *
 * Talks to api.github.com straight from the browser with a fine-grained token
 * the user pastes in (Contents: read/write, Pull requests: read/write on one
 * repository). The token lives in this browser's localStorage and is only ever
 * sent to api.github.com.
 *
 * Nothing here writes to a checked-out tree: saving commits the edited configs
 * to a fresh `config-studio/<stamp>` branch and opens a PR against the base
 * branch, so the repository's own CI gates the change.
 */
window.GH = (() => {
  // api.github.com, or the local stub when the page is opened with
  // `?api=http://127.0.0.1:8788` (see stub/server.js). Only a loopback origin is
  // honoured, so a crafted link can never send the token to another host.
  const API = (() => {
    try {
      const override = new URLSearchParams(location.search).get("api");
      if (override && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(override)) {
        return override.replace(/\/$/, "");
      }
    } catch {
      /* no location (file://) — use the real API */
    }
    return "https://api.github.com";
  })();
  const STORE_KEY = "config-studio.connection";
  const PULL_KEY = "config-studio.pull";
  const DATA_DIR = "public/data";
  const CHECK_RUNS = "application/vnd.github+json";

  let conn = null;
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) conn = JSON.parse(raw);
  } catch {
    conn = null;
  }

  const isConnected = () => Boolean(conn?.token && conn?.owner && conn?.repo);

  function current() {
    return conn ? { owner: conn.owner, repo: conn.repo, base: conn.base } : null;
  }

  function remember(next) {
    conn = next;
    try {
      if (next) localStorage.setItem(STORE_KEY, JSON.stringify(next));
      else localStorage.removeItem(STORE_KEY);
    } catch {
      /* private mode: keep the in-memory session only */
    }
  }

  /** Remember the pull request this browser opened, so a discarded tab can still merge it. */
  function rememberPull(record) {
    try {
      localStorage.setItem(PULL_KEY, JSON.stringify(record));
    } catch {
      /* private mode: the banner only lives in this tab */
    }
  }

  function savedPull() {
    try {
      const raw = localStorage.getItem(PULL_KEY);
      const pull = raw ? JSON.parse(raw) : null;
      return pull?.owner && pull?.repo && pull?.number ? pull : null;
    } catch {
      return null;
    }
  }

  function forgetPull() {
    try {
      localStorage.removeItem(PULL_KEY);
    } catch {
      /* nothing stored */
    }
  }

  class GitHubError extends Error {
    constructor(message, status, body) {
      super(message);
      this.status = status;
      this.body = body;
    }
  }

  async function request(path, { method = "GET", body, headers = {}, raw = false } = {}) {
    if (!isConnected()) throw new GitHubError("Not connected to GitHub", 0);
    let res;
    try {
      res = await fetch(path.startsWith("http") ? path : API + path, {
        method,
        headers: {
          Authorization: `Bearer ${conn.token}`,
          Accept: CHECK_RUNS,
          "X-GitHub-Api-Version": "2022-11-28",
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...headers,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      // A dead connection must read as unreachable, not as a rejected token.
      throw new GitHubError("Could not reach api.github.com — check the connection", 0);
    }
    if (raw) return res;
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      const detail = data?.message || res.statusText || `HTTP ${res.status}`;
      const limited = (res.status === 403 || res.status === 429) && /rate limit/i.test(detail);
      const hint = limited
        ? " — the GitHub API rate limit is exhausted; wait a minute and retry"
        : res.status === 401
          ? " — the token was rejected; check it has not expired"
          : res.status === 403
            ? path.includes("/check-runs")
              ? " — the token needs Checks: read to see the pull request's checks"
              : " — the token needs Contents and Pull requests write access on this repository"
            : res.status === 404
              ? " — repository, branch or file not found (or the token cannot see it)"
              : "";
      throw new GitHubError(`${detail}${hint}`, res.status, data);
    }
    return data;
  }

  const repoPath = (suffix) => `/repos/${conn.owner}/${conn.repo}${suffix}`;
  const decode = (base64) => new TextDecoder().decode(Uint8Array.from(atob(base64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
  const branchRef = (branch) => `heads/${branch.split("/").map(encodeURIComponent).join("/")}`;

  /** Verify the token/repo pair and keep the session. Returns the default branch. */
  async function connect({ token, owner, repo, base }) {
    const previous = conn;
    conn = { token, owner, repo, base: base || "" };
    try {
      const info = await request(repoPath(""));
      const branch = base || info.default_branch || "main";
      const head = await request(repoPath(`/git/ref/${branchRef(branch)}`));
      remember({ token, owner: info.owner.login, repo: info.name, base: branch });
      return { repo: `${info.owner.login}/${info.name}`, base: branch, head: head.object.sha };
    } catch (error) {
      conn = previous;
      throw error;
    }
  }

  function disconnect() {
    remember(null);
  }

  /**
   * Load the named config files at the base branch: { [file]: { doc, sha } }.
   * A handful at a time: twenty serial round trips make Connect feel broken on a phone.
   */
  async function loadFiles(files, limit = 6) {
    const out = {};
    let next = 0;
    const loadOne = async () => {
      while (next < files.length) {
        const file = files[next++];
        const data = await request(repoPath(`/contents/${DATA_DIR}/${encodeURIComponent(file)}?ref=${encodeURIComponent(conn.base)}`));
        if (Array.isArray(data) || data.type !== "file") throw new GitHubError(`${file} is not a file`, 0, data);
        out[file] = { doc: JSON.parse(decode(data.content)), sha: data.sha };
      }
    };
    await Promise.all(Array.from({ length: Math.min(limit, files.length) }, loadOne));
    return out;
  }

  const stamp = () => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  };

  /** One blob per document, ready for a tree. */
  async function blobsFor(docs) {
    const blobs = [];
    for (const [file, doc] of Object.entries(docs)) {
      const blob = await request(repoPath("/git/blobs"), {
        method: "POST",
        body: { content: JSON.stringify(doc, null, 2) + "\n", encoding: "utf-8" },
      });
      blobs.push({ path: `${DATA_DIR}/${file}`, mode: "100644", type: "blob", sha: blob.sha });
    }
    return blobs;
  }

  const changedList = (docs) => Object.keys(docs).map((f) => `\`${DATA_DIR}/${f}\``).join(", ");
  const pullBody = (docs, note) =>
    `Edited with Config Studio.\n\nFiles: ${changedList(docs)}\n${note ? `\n${note}\n` : ""}\nOpened from the hosted editor; the repository's checks gate the merge.`;

  /** Create a branch from the base head containing one commit with the given files. */
  async function commitFiles(docs, message, note) {
    const baseHead = await request(repoPath(`/git/ref/${branchRef(conn.base)}`));
    const baseCommit = await request(repoPath(`/git/commits/${baseHead.object.sha}`));
    const tree = await request(repoPath("/git/trees"), {
      method: "POST",
      body: { base_tree: baseCommit.tree.sha, tree: await blobsFor(docs) },
    });
    const commit = await request(repoPath("/git/commits"), {
      method: "POST",
      body: { message, tree: tree.sha, parents: [baseHead.object.sha] },
    });

    const branch = `config-studio/${stamp()}`;
    await request(repoPath("/git/refs"), {
      method: "POST",
      body: { ref: `refs/heads/${branch}`, sha: commit.sha },
    });

    const pull = await openPull({ branch, title: message, body: pullBody(docs, note) });
    return { branch, commit: commit.sha, pull };
  }

  /**
   * Add one commit to a branch this browser already opened a PR from, so a
   * session's edits stay one PR (and one run of the repository's checks).
   */
  async function commitToBranch(branch, docs, message, note) {
    const ref = await request(repoPath(`/git/ref/${branchRef(branch)}`));
    const head = await request(repoPath(`/git/commits/${ref.object.sha}`));
    const tree = await request(repoPath("/git/trees"), {
      method: "POST",
      body: { base_tree: head.tree.sha, tree: await blobsFor(docs) },
    });
    const commit = await request(repoPath("/git/commits"), {
      method: "POST",
      body: { message, tree: tree.sha, parents: [ref.object.sha] },
    });
    await request(repoPath(`/git/refs/${branchRef(branch)}`), {
      method: "PATCH",
      body: { sha: commit.sha, force: false },
    });
    const open = await request(repoPath(`/pulls?state=open&head=${encodeURIComponent(`${conn.owner}:${branch}`)}`));
    const pull = open?.length ? open[0] : await openPull({ branch, title: message, body: pullBody(docs, note) });
    return { branch, commit: commit.sha, pull, reused: Boolean(open?.length) };
  }

  async function openPull({ branch, title, body }) {
    try {
      return await request(repoPath("/pulls"), {
        method: "POST",
        body: { title, head: branch, base: conn.base, body },
      });
    } catch (error) {
      if (error.status !== 422) throw error;
      const open = await request(repoPath(`/pulls?state=open&head=${encodeURIComponent(`${conn.owner}:${branch}`)}`));
      if (open?.length) return open[0];
      throw error;
    }
  }

  /** Check state for a PR's head commit: { state, checks: [{name, status, conclusion}] }. */
  async function pullStatus(number) {
    const pull = await request(repoPath(`/pulls/${number}`));
    const runs = await request(repoPath(`/commits/${pull.head.sha}/check-runs?per_page=100`));
    const checks = (runs.check_runs || []).map((r) => ({ name: r.name, status: r.status, conclusion: r.conclusion }));
    const failed = checks.some((c) => c.status === "completed" && !["success", "neutral", "skipped"].includes(c.conclusion));
    const pending = checks.some((c) => c.status !== "completed");
    const state = failed ? "failure" : pending ? "pending" : checks.length ? "success" : "none";
    return {
      number: pull.number,
      url: pull.html_url,
      title: pull.title,
      branch: pull.head.ref,
      open: pull.state === "open",
      state,
      merged: pull.merged,
      mergeable: pull.mergeable,
      /** `clean`, `behind` (base moved on), `dirty` (conflicts), `blocked`, `unstable`. */
      mergeableState: pull.mergeable_state || null,
      sha: pull.head.sha,
      checks,
    };
  }

  async function mergePull(number, sha) {
    return request(repoPath(`/pulls/${number}/merge`), { method: "PUT", body: { merge_method: "merge", sha } });
  }

  /**
   * Merge the base branch into the PR's head so its checks run again on the new
   * commit. GitHub answers 202 before the merge commit exists, so re-check after.
   */
  async function updateBranch(number, sha) {
    return request(repoPath(`/pulls/${number}/update-branch`), {
      method: "PUT",
      body: sha ? { expected_head_sha: sha } : {},
    });
  }

  /** Files changed on the base branch since these blobs were read. */
  async function baseHeadSha() {
    const head = await request(repoPath(`/git/ref/${branchRef(conn.base)}`));
    return head.object.sha;
  }

  /**
   * Blob shas of every `public/data` file at the base branch's head, one tree
   * request. Compared with the shas captured when the docs were loaded, this
   * catches a file someone else changed since this tab read it.
   */
  async function dataShas() {
    const head = await request(repoPath(`/git/ref/${branchRef(conn.base)}`));
    const tree = await request(repoPath(`/git/trees/${head.object.sha}?recursive=1`));
    const out = {};
    for (const node of tree.tree || []) {
      if (node.type === "blob" && node.path.startsWith(`${DATA_DIR}/`)) {
        out[node.path.slice(DATA_DIR.length + 1)] = node.sha;
      }
    }
    return out;
  }

  return {
    isConnected, current, connect, disconnect, loadFiles, commitFiles, commitToBranch, pullStatus, mergePull, updateBranch,
    baseHeadSha, dataShas, rememberPull, savedPull, forgetPull, GitHubError,
  };
})();
