# Contributing

## Checks and what they cost

GitHub Actions minutes are billed, so the checks run only what a change can affect:

- A draft pull request runs Lint only, and its End-to-end check fails on purpose, so a draft can never merge on skipped checks. Marking it ready runs everything.
- A change to documentation only (`*.md`, `docs/`) runs Lint only, on pull requests and on `main`, and deploys nothing.
- A change to `data/` only runs Lint and the Data step. Anything that changes `static/`, the code or the config runs the browser jobs too.
- Speed runs on `main`, and on pull requests that touch `src/`, `static/`, `speed/`, the package files, `vite.config.ts`, `playwright.config.ts` or `checks.yml`.
- A pull request merges only when it contains current `main` and Lint, Unit tests and End-to-end are green on that head. Its run therefore tested exactly the tree that lands on `main`, so after a merge `main` runs only Build, Deploy and Speed (since 2026-12-18; this replaces Deploy waiting for Lint, Unit tests and End-to-end on `main`). If the build fails, nothing deploys. `gh workflow run checks.yml --ref main` runs everything on `main` when needed.
- To bring a pull request up to date: `git fetch && git merge origin/main && git push`, one push and one run. For a pull request that changes pictures, `gh workflow run update-snapshots.yml --ref "$(git branch --show-current)"` does the merge and the retake in one go; it works on any pull request, but takes pictures that a non-visual one does not need.
- A newer push to a pull request cancels its older run. On `main` a running check finishes, and if several merges queue up behind it, only the newest one runs.

A pull request that changes pictures costs one retake and one full run when done in this order:

1. Pass `npm run lint`, `npm run check` and `npm test` locally, then push and open the pull request as a draft: `gh pr create --draft`. Only Lint runs.
2. Retake the pictures: `gh workflow run update-snapshots.yml --ref "$(git branch --show-current)"`. On a draft it starts no full run. The command runs your branch's own copy of the workflow, so if `main` has changed `.github/workflows/update-snapshots.yml` since you branched, merge `main` and push first.
3. When it has finished, `git pull`, then `gh pr ready`. That starts the one full run on the final commit.
4. To change it again, `gh pr ready --undo` first, then push and retake as above.
5. A pull request that changes no pictures is marked ready before its push. A push followed seconds later by `gh pr ready` gives one draft-only run and no full run.

## Snapshot pictures

- `e2e/snapshots.spec.ts` compares a screenshot of each game state, and of the map on the real city, with the approved pictures in `e2e/snapshots.spec.ts-snapshots/`. Only Linux compares them; on a Mac the test walks every state but skips the comparison.
- A pull request that changes how anything looks updates the pictures of every state whose look changed and adds snapshot tests for new states. Pictures come only from GitHub's runner, never from a developer's computer.
- To retake them: push the branch, open the pull request, run `gh workflow run update-snapshots.yml --ref "$(git branch --show-current)"`, then `git pull` when it finishes.
- The retake runs every spec file in `e2e/` that takes pictures: directly with `toHaveScreenshot`, through a helper file in `e2e/` that calls it, or that already has a `-snapshots` folder. It stops with an error naming any spec that takes pictures another way.
- The workflow first merges `main` into the branch, taking `main`'s pictures where both changed one. If another file conflicts it pushes nothing and lists the files under "merge main by hand": merge `main` yourself, push, and run it again. It refuses `main` and any branch without an open pull request.
- A failed End-to-end part uploads the expected, actual and difference pictures as the `snapshot-differences-<part>` artifact of the run.

## Speed check

`npm run test:speed` fails when:

- Lighthouse, at phone settings, scores accessibility or best practices below 95, or largest contentful paint is above 2.5 s;
- with the processor slowed 4x, five guesses in a row take a median over 100 ms from Enter to the new score, or a mean over 360 ms of script time;
- the first wrong guess on a fresh page, which builds the second lookup for doubled ו and י, takes over 360 ms of script time (NOA-90);
- the first reveal on a fresh page takes over 350 ms of script time, or a language switch over 100 ms.

The same guess figures for five names that each name a street and a beach are reported with the same limits, and never fail (NOA-85). So are those for five guesses that each complete a neighbourhood (NOA-86).

The median script time of five reveals in a row, with a start-over between them, is reported beside these and has no limit (NOA-71).

The performance score, total blocking time and longest task are reported but never fail, because GitHub's runner draws the map without a GPU. Results go to the job summary and the `speed-report` artifact. GitHub's numbers decide, not your machine's. Script time is counted in `tools/speed/script-time.ts`.

## Agents and the browser

`playwright.config.ts` refuses to start in an agent's shell (`CLAUDECODE` set) unless it runs on a GitHub runner (`GITHUB_ACTIONS` set) or the shared lock `/tmp/geo-games-browser.lock` is held. Agents run browser tests on GitHub. A person at a terminal is not affected.

## Lint

- `npm ci` points git's `core.hooksPath` at `.githooks/`; the pre-commit hook runs the checks on staged files.
- The comment check is `tools/no-comments.ts` for TypeScript, JavaScript, Svelte and CSS, and `data/no_comments.py` for Python.
- Our own oxlint rules live in `tools/oxlint/local/`, each with a test. `tools/oxlint/anti-slop/` is copied byte-identical from [dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop); do not edit it.

## Data edits

- Landmarks: edit `data/landmarks.csv` (id, Hebrew and English label, latitude, longitude, the `https` source it was checked against, `true` for a place of grief that is never part of the game, and the gate: Hebrew street names, separated by `|`, whose naming shows the label). Then run `uv run python places.py`.
- English names: edit `data/english_overrides.csv` (street code, Hebrew name, English name). Each line adds a name; one starting with `-` drops that municipal English name. Then run `uv run python clean.py`, and `places.py` after it.
- Other Hebrew spellings: edit `data/hebrew_alternatives.csv` (street code, stored Hebrew name, other name, where it was checked). A guess must match the whole other name. Then run `uv run python clean.py`, and `places.py` after it.
- `static/streets.json` is packed: one list per field, and codes and points stored as whole-number steps from the one before (points in millionths of a degree). `pack` in `data/clean.py` writes it; `unpack` in `src/lib/streets.ts` and in `data/clean.py` reads it. The two sample street files for tests have the same form; to edit one, unpack it, change it and pack it again.
- Beaches: names, codes and extents come from the municipal beach layer (`data/raw/beaches.json`, saved by `download_places.py`). English names are in `data/beach_english.csv` (beach code, Hebrew name, English name), one line for each beach. Then run `uv run python places.py`.
- Neighbourhoods: `uv run python download_neighbourhoods.py` fetches the municipal polygons. Names shown in the game are in `data/neighbourhood_names.csv` (code, municipal name, Hebrew name, English name, why the English is unsure). Then run `uv run python clean.py`, which writes `static/neighbourhoods.json`: the neighbourhoods, and for each street, in the order of `streets.json`, the codes it belongs to. A street that runs along a boundary counts for both sides; `BOUNDARY_METRES = 0` in `clean.py` turns that off.
- Commit the rebuilt files in `static/` with the change.

## Deploy and the page

- The Deploy job needs the repository secrets `CLOUDFLARE_API_TOKEN` (permission Account > Cloudflare Pages > Edit) and `CLOUDFLARE_ACCOUNT_ID`. Without them it passes with a "Not deployed" notice.
- A new external host the page loads from must be added to `csp` in `vite.config.ts`. The frame policy is in `static/_headers`.
- The live site's addresses are `geo-games.pages.dev` and, once the domain is added, `rehov.app`. The game shares the address it is served from, so each address and each preview shares itself.
- Cloudflare Web Analytics counts views on those two addresses only, each once `beaconTokens` in `src/lib/visits.ts` holds its own site token (one token does not work on two domains). It sets no cookies and stores nothing in the browser.
