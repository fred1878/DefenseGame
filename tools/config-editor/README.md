# Config Studio

Browser editor for the runtime JSON in `public/data`. It runs anywhere — including a phone —
because it does not need the game's dev server or a checked-out tree: it reads the configs from
GitHub and saves by committing to a branch and opening a PR.

- Local: `python -m http.server 8790 --bind 127.0.0.1` in `public/`, then open <http://127.0.0.1:8790/>.
- Preview: <https://defensegame-config-studio-da5p6g-preview.freebuff.site>
  (Sites project `d2994a99-20c6-42f0-a84e-ab37dcf82be8`, manifest `freebuff.json`).

## Modes

- **Snapshot** (default, no token): renders the bundled `public/sample-data.js` (a 3 Dec 2026
  cut of the real files) and is read-only. Edits stay in the tab and Save asks you to connect.
- **GitHub**: opens every file from `public/data` at the base branch, edits the loaded document by
  JSON path, and Save commits the changed files to a fresh `config-studio/<stamp>` branch, opens a
  PR, and shows its checks with a Merge button.

Save validates the changed documents first (`public/validate.js`, mirroring
`src/core/data/normalize*.ts`): non-finite numbers (a number field typed as `1e999` becomes
`Infinity`, which JSON writes as `null`), empty strings, `null`, and the enemy checks boot
enforces — damage above 0, challenge rating 0 or more, a known behaviour and damage type, and
`combat.melee.meleeChaseStandoffWu` for melee chasers, plus the structures/buildings rules boot
enforces (three or more tiers per type, one Yard cap/tier row per level, `maxLevel` matching
`costByLevel`). Anything invalid outlines the field and blocks the commit; the header pill counts the
problems.

## Reopening a pull request

Saving remembers the PR — repository, branch, number and the last check state — in the same
browser. If the tab is discarded before the checks finish, reopening the app restores the stored
token and shows a **PR #n** bar above the page; tapping it reopens the PR panel, which polls the
checks again and enables Merge once they pass. When `main` has moved on, the sheet says the branch
is behind and offers **Update branch**, which merges `main` into the PR branch so the checks run
again. The record is dropped after a merge, when the PR was
closed unmerged, or when the app is pointed at another repository.

## Token

Create a fine-grained token for `fred1878/DefenseGame` with:

- **Contents: read and write** (read the configs, write the branch)
- **Pull requests: read and write** (open the PR, merge it)
- **Checks: read** (show the PR's check runs)

Paste it into the app's *Connect GitHub* sheet. It is stored in that browser's `localStorage` and
sent only to `api.github.com`; it is never committed or logged. To revoke access, delete the token
on GitHub (or use *Use the offline snapshot*, which clears the stored session).

When GitHub answers 401 (an expired or revoked token), the app no longer drops to the read-only
snapshot silently: a red banner stays under the header — *GitHub refused the saved token …paste a
new token to keep editing* — the sidebar and status bar read **token refused**, and the connect
sheet opens with the same reason and a token field. It is raised both when the stored token fails
at load and when a save, check refresh, branch update or merge is refused mid-session.

`main` is protected, so the app cannot write to it directly: every save is a branch plus a PR, and
the repository's `verify`/`e2e` checks still gate the merge. The merge button is disabled until the
head commit's checks are green.

## Rehearsing a save without touching the repository

`stub/server.js` is a Bun-only, dependency-free, in-memory stand-in for the handful of
`api.github.com` endpoints the app uses. Nothing leaves the process: it seeds the blobs at
`HEAD` from git, and commits, branches, PRs and merges exist only in memory.

```sh
"$FREEBUFF_BUN" run tools/config-editor/stub/server.js      # http://127.0.0.1:8788
python -m http.server 8792 --bind 127.0.0.1                 # in tools/config-editor/public
# open http://127.0.0.1:8792/?api=http://127.0.0.1:8788, token: stub-token
```

`?api=` is honoured only for `127.0.0.1`/`localhost`, so a link can never redirect the token
to another host. The stub enforces the token (401), rejects a duplicate ref (422), refuses to
merge before the checks finish (405), when the head sha moved (409) or when `main` moved on (405;
`POST /__stub/advance` moves it on purpose, and the editor's *Update branch* merges it back in), and
starts the check
runs a couple of seconds after the PR opens — which is what the editor's 4 s polling and
*Re-check* button are for. `GET /__stub/state` (with the token) reports branches, PRs, the
request log and a line diff of every config that differs from the seed, so a run can be
checked without opening GitHub.

## Layout

`public/` is the whole app (no build step, no dependencies):

- `index.html` — shell, connect and PR sheets.
- `app.js` — the twenty page renderers, path-tagged editing, save/revert, PR panel.
- `github.js` — contents/blob/tree/commit/ref/pull API calls.
- `styles.css` — the layout, including the container-driven mobile mode.
- `sample-data.js` — offline snapshot.

`stub/` (outside `public/`, so it is never deployed) holds the local API stub.
