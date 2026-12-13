# Config Studio

Browser editor for the runtime JSON in `public/data`. It runs anywhere — including a phone —
because it does not need the game's dev server or a checked-out tree: it reads the configs from
GitHub and saves by committing to a branch and opening a PR.

- Local: `npm run config-studio` (regenerates the offline snapshot, then serves `public/` on
  <http://127.0.0.1:8790/>).
- Preview: <https://defensegame-config-studio-da5p6g-preview.freebuff.site>
  (Sites project `d2994a99-20c6-42f0-a84e-ab37dcf82be8`, manifest `freebuff.json`).

Boot/editor vocabulary drift is guarded by tests — see [PARITY.md](./PARITY.md).

## Modes

- **Snapshot** (default, no token): renders `public/sample-data.js` (generated from the real files at
  build time, see below) and is read-only. Edits stay in the tab and Save asks you to connect.
- **GitHub**: opens every file from `public/data` at the base branch, edits the loaded document by
  JSON path, and Save commits the changed files to a fresh `config-studio/<stamp>` branch, opens a
  PR, and shows its checks with a Merge button.

Save validates every loaded document first (`public/validate.js`, mirroring
`src/core/data/normalize*.ts`): non-finite numbers (a number field typed as `1e999` becomes
`Infinity`, which JSON writes as `null`), empty strings, `null`, the enemy checks boot enforces —
damage above 0, challenge rating 0 or more, a known behaviour and damage type,
`combat.melee.meleeChaseStandoffWu` for melee chasers, and optional `onHitPlayer` debuff rows
on melee, bolt and spell kits (a known `kind`, `ms`, and the percent field that kind needs) — and the structures rules boot enforces
(at least one level per type, three or more Yard cap/tier rows, whole-number costs and caps,
`tierByYardLevel` inside the longest ladder, breach percentages in `(0, 1]` and
`defaultDetourCells <= maxDetourCells`), the buildings rules boot enforces (a `costByLevel` with
at least one level, a whole-number `maxLevel` that matches its length, and whole-number costs of 0
or more), the items rules boot enforces (an affix with at least one tier, and every effect param
inside the range boot accepts — percent params in 0–100, a per-param floor, whole numbers for the
count and millisecond params, and `min <= max` on a rolled band), and the talent rules boot enforces
(`rowGates` and `pactGates` non-empty and strictly ascending, three attunement tiers per tree, node ids unique across every tree, a prerequisite from the same tree at the same or an earlier station and never a loop, a pick-one group on one station, one pact rank per gate, and the required keys on a tree, node and pact, plus the effect rows boot parses: a known ability `kind` with every field that kind reads, a `pctByRank` list holding one value per rank the node sells, a `stat` from `FLAT_STAT_IDS` (or one of the four that also need their `element`/`class`/`spell`/`school`) and a `dot`/`slow`/`stun` proc kind), and the loot rules boot enforces (a table's `minRolls` and `maxRolls` are present numbers with the
max never below the min, `rollsByLevel` and `rollWeights` never sit on the same table, a `rollWeights`
list holds exactly one 0-or-more weight per count from `minRolls` to `maxRolls`, a non-empty `rollsByLevel`
holds bands that each carry numeric `fromLevel`/`minRolls`/`maxRolls` with their own max not under their
min and no band's `fromLevel` below the band before it, and a `firstRollRarityMul` names a known rarity
and is never negative), and the trader spread rules boot enforces (`typeWeights` across
weapons/armour/jewellery, optional `typeSubtypeWeights`, and `guaranteedJewelleryFromLevel`).
It also checks references *between* files: a wave group's
`enemyId`, a unique's `baseId`, a shop's consumables, a town slot's `buildingId`, a town building's
`opensShop` (a `shops.json` id) and `upgradeId` (a `buildings.json` id), the default map and a
pact's trees must all exist, and a shop's `levels` needs one row per `buildings.<id>.costByLevel`
rung (a missing array counts as zero rows). Anything invalid outlines the field (or the table cell),
blocks the commit and is counted in the header pill, so a stale reference cannot reach a PR.

A hand-edited PR never goes through the editor, so CI runs the same file: `npm run check:data`
(`scripts/check-config-data.mjs`) loads every `public/data/*.json` through `public/validate.js` and
fails `verify` with the file, path and message the editor would have shown — an unparseable file
included. Fixing the JSON, not the check, is what the gate asks for; running the command locally
reproduces a red PR in a second.

## Adding, duplicating and deleting rows

The add, duplicate and delete controls edit the live document, not a mockup:

- **+ New enemy** (Enemies, desktop toolbar or mobile header) clones the first enemy's shape under
  a fresh `enemy` id, selects it, and marks `enemies.json` dirty. **⧉ / 🗑** on the detail header
  duplicate (`<id>_copy`) or delete a row; deleting an enemy a wave still spawns is allowed, and the
  cross-file check then names every group that needs a new enemy.
- **+ Add group** (Waves) appends a spawn group after the night's last one, selects it, and **Duplicate
  / Remove** on the group card work on that array. The Elite switch writes `hpMul` 1 ↔ 2.
- **+ Spell** (Spells) clones the first spell definition with a new id and name; tap a spell card
  to load its fields into the editor card under the grid.
- **+ Add base** (Items) clones the first base as `new_base`, switches to the Bases tab, clears the
  slot filter and selects the new row.
- **+ Map** (Defense maps) adds `map` with the first map's tile grid and no obstacles, so a new map
  starts blank; the default map is unchanged.
- **+ Node** (Talents) clones the selected tree's first node as `new_node`, drops the clone's
  `requires`/`group` links so it stands alone,   and selects it in the inspector. The inspector is
  the node's editor: name, icon, station, max rank, description, the optional pick-one `group`
  and `attunement` tier, every `requires` entry, and the per-rank modifier, ability and proc rows —
  each one an input that writes the node's JSON path, so it saves with the rest of the file.
  **+ Add prerequisite** appends a link (the nearest earlier station by default) and each row's
  **Remove** drops it; a parent outside the tree is flagged in place, because boot rejects it.
  **+ Modifier / + Ability / + Proc** add a per-rank row by cloning the first row of that kind the
  document carries, each with its own **Remove**. An ability row is kind-aware: the kind picker
  rewrites the row to the fields boot reads for that ability (keeping any value the new kind shares
  and dropping the rest), and a number list such as `pctByRank` shows one box per rank with
  **+ Value** / **− Value** to lengthen or shorten it — a fresh row starts long enough for the node. **+ Pick-one group** and **+ Attunement tier**
  create those optional keys and **Remove** drops them again; a node missing its description can
  add one (boot requires it). The tree's three attunement tiers are edited in their own card under
  the tree settings, with modifier and proc rows added and removed the same way — the count stays at
  three because `ATTUNEMENT_TIERS` fixes it. **Station gates** (`config.rowGates`) are inputs in
  the tree-settings card, labelled I–V.
- A map obstacle row's **Remove** deletes that obstacle.
- **+ Key** on a free-form settings page (Gameplay, Enemy AI, Entity physics, Spell input) adds a
  scalar to that card after a name/type/value check, so a new tuning key can be authored here and
  saved with the rest of the document.
- **Shop levels** (Shops): each L2+ card shows every field that level can override — item count,
  price multiplier, item-level offsets, reroll and request counts, and the rarity spread — and adds
  missing keys from L1 with **+ set** / **+ 0**. **+ Level / − Level** add or remove the override row
  and the building cost rung that buys it together; **+ Level** on trader/blacksmith under Buildings
  does the same from the other side. If a hand-authored shop has no `levels` array — or fewer rows
  than the costs it already pays for — **+ Level** fills the gap first (an empty row inherits L1) and
  the toast says how many rows it added, so the two counts end up equal instead of a paid level with
  nothing behind it.
- **Families** (Items) edit each threshold's piece count, description and its modifier/mechanic
  rows in place; **Town buildings** edit label, footprint and unlock flags; **Pacts** edit name,
  icon, the two paired trees (tap a tree to pair or swap) and each rank's modifiers/procs.
- **Affixes** (Items) pick a row to edit its tiers (item level, `min` and `max` per rung) and
  every effect param in place: a ramp's per-stack, cap and decay, a rider's bonus and condition
  args, a proc's chance and window, a mechanic's threshold, range or stacks. A param is authored
  either as one fixed number or as a `{ min, max }` band with an input per end (**band** /
  **fixed** switches between them), so a value may roll `2.5–3.5` while a count or millisecond
  window keeps whole ends; save validation refuses the fractional ends boot would.

On a phone every control is at least ~32–36px tall (buttons, mini-buttons, table cells, steppers,
switches), and a summary that used to be read-only either edits in place (a shop level's scalar
overrides, a talent's whole node) or links to the page that owns it (a shop's consumable shelf →
**Consumables**). **+ Level** on a building, or on a structure type's ladder, focuses the new rung
so its cost is typed straight away and lands in the same commit as the added level.

Ids are generated to avoid collisions (node ids are checked across every tree), every one of these
changes marks the page dirty, and the whole document is what gets committed — so an added or removed
row survives both a reload (see the draft below) and a save. `Import JSON` on Items is still just a
notice: it would be a bulk paste of a whole file, not another row add.

## Unsaved edits survive a reload

Each edit writes a debounced draft to `localStorage` (`config-studio.draft`): the dirty documents,
the changed paths and the time. A discarded phone tab therefore comes back with an **Unsaved edits —
… Restore / Discard** bar under the header after the configs load. Restore re-applies the stored
documents; Discard drops them. The draft is cleared on a successful commit, on Revert, and when the
app is pointed at the offline snapshot. It is only offered when it came from the same mode and
repository as the documents currently loaded.

## Review, stale files and one PR per session

Save validates, then asks GitHub for the blob shas of the files it is about to write. If one of them
changed on the base branch since this tab read it, a sheet names the file and offers **Reload and keep
my edits**: the documents are reloaded, the scalar values typed here are re-applied by path, and
anything structural (an added row) is reported as skipped instead of silently overwriting the other
change.

Otherwise a review sheet lists every value that differs from the loaded file (`file · path · before →
after`), grouped by file, and only **Commit N changes** writes them. An added object is listed key
by key rather than as `{…}`, so a new shop level's item count, price and rarity spread are readable
before the commit. The commit message names the files, and the PR body carries the first dozen value
changes.

The first save of a session opens `config-studio/<stamp>` and its PR; later saves in the same session
(or a restored tab with a remembered open PR) append a commit to that branch, so two edits cost one
pull request and one run of `verify`/`e2e`. The branch is forgotten after a merge.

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

The same banner covers every other reason a load can fail: offline (a fetch that never reaches
`api.github.com`), GitHub's rate limit, a 5xx, or a bad repository/branch. In those cases it says
why, the status bar reads **github unreachable — not saving**, and the banner offers **Retry**
instead of a token field — so an unreachable API cannot look like a valid read-only snapshot either.

`main` is protected, so the app cannot write to it directly: every save is a branch plus a PR, and
the repository's `verify`/`e2e` checks still gate the merge. The merge button is disabled until the
head commit's checks are green.

## Rehearsing a save without touching the repository

`stub/server.js` is a Bun-only, dependency-free, in-memory stand-in for the handful of
`api.github.com` endpoints the app uses. Nothing leaves the process: it seeds the blobs at
`HEAD` from git, and commits, branches, PRs and merges exist only in memory. It implements the
read path (`contents`, `git/ref`, `git/trees` at a commit or tree sha), the write path (`blobs`,
`trees`, `commits`, `refs` create and PATCH — a push to an existing branch fast-forwards it and
moves its open PR), and the PR path (`pulls` list/get/create/patch, `update-branch`, `merge`).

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

- `index.html` — shell, connect, review, stale and PR sheets.
- `app.js` — the twenty page renderers, path-tagged editing, add/duplicate/delete, drafts,
  save/revert, review and PR panel.
- `github.js` — contents/blob/tree/commit/ref/pull API calls, parallel loads, base-branch shas.
- `validate.js` — per-file boot parity plus cross-file references.
- `styles.css` — the layout, including the container-driven mobile mode.
- `assets/tilesets/ground/` — byte-identical copies of the game's ground tiles,
  so the Defense maps layer preview renders real art whether the editor is served
  from `public/`, the Sites deployment, or a phone. `mapArtPreview.test.ts` fails
  when a copy drifts from `public/assets/tilesets/ground/`.
- `sample-data.js` — offline snapshot, generated (see below).

`stub/` (outside `public/`, so it is never deployed) holds the local API stub, and
`scripts/make-snapshot.mjs` regenerates the fallback.

## The offline snapshot

`public/sample-data.js` is **generated and gitignored**: it is `public/data` wrapped as
`window.CONFIG_MOCK`, built by `scripts/make-snapshot.mjs` (the build lives in
`scripts/snapshot.mjs`). Because it is never committed, a config change, whether made in Config
Studio, by hand or by an agent, cannot leave it stale, and no pull request has to carry a
400 KB generated file. (It used to be committed, and every Config Studio PR failed `verify` at
"Config Studio snapshot in sync" because the editor only commits the JSON it edited.)

It is written for you by:

- `npm run config-studio`, the local preview (regenerates, then serves `public/`);
- the `config-editor` vitest project (`tools/config-editor/vitestGlobalSetup.ts`), so
  `npm test` and CI need no extra step.

Run it by hand with `npm run config-studio:snapshot`. **Run it before deploying the hosted
editor**: the deploy uploads `public/` as it finds it, and a checkout without the file still
works but opens on the "Connect GitHub" prompt instead of a read-only snapshot.
`node tools/config-editor/scripts/make-snapshot.mjs --check` says whether the file on disk is
current (exit 1 when missing or stale) without writing it.
