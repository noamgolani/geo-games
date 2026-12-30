# Geo Games

A mobile-first map game for people who know Tel Aviv: type a street's name in Hebrew or English and the street lights up on a map of the city. Play it at https://geo-games.pages.dev.

## Requirements

- Node 24, as in `.nvmrc`, with the npm that comes with it.
- [uv](https://docs.astral.sh/uv/) for the data step. It installs Python 3.13 and the step's packages on first use.

## Commands

| Command                                                                         | What it does                                                          |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `npm ci`                                                                        | Install the dependencies and the pre-commit hook                      |
| `npx playwright install chromium`                                               | Download the test browser, once                                       |
| `npm run dev`                                                                   | Start the dev server                                                  |
| `npm run build`                                                                 | Build the static site into `build/`                                   |
| `npm run lint`                                                                  | oxlint, prettier, stylelint and the comment check                     |
| `npm run check`                                                                 | Svelte and TypeScript type check                                      |
| `npm test`                                                                      | Unit tests                                                            |
| `npm run test:e2e`                                                              | End-to-end and snapshot tests, in Chromium at phone size              |
| `npm run test:speed`                                                            | Lighthouse and speed checks                                           |
| `gh workflow run update-snapshots.yml --ref "$(git branch --show-current)"`     | Retake the snapshot pictures on GitHub for this branch's pull request |
| `cd data && uv run python clean.py && uv run python places.py`                  | Rebuild the street, place and landmark files in `static/`             |
| `cd data && uv run pytest && uv run ruff check && uv run python no_comments.py` | Test and lint the data step                                           |

## How it is built

A static SvelteKit site in TypeScript, with no backend.

- **Data step**, `data/`: Python, run by hand. `download.py` and `download_places.py` save the municipal layers to `data/raw/`; `clean.py` and `places.py` build `static/streets.json`, `static/places.json` and `static/landmarks.json` from them. The street file is the only contract between the data and the game.
- **Engine**, `src/lib/engine.ts`, with `src/lib/english.ts` for guesses in Latin letters: pure logic with no map and no browser APIs. It matches a guess to streets, keeps the score and saves progress.
- **Screen**, `src/routes/+page.svelte` and `src/lib/StreetMap.svelte`: the text box, score and buttons, and the MapLibre map. Interface strings are in `src/lib/strings.ts`, the look's values in `src/lib/tokens.css`.

## Data source

- All map data except the landmark positions comes from the Tel Aviv-Yafo Municipality GIS service (`gisn.tel-aviv.gov.il`, IView2). The raw files in `data/raw/` and the files built from them in `static/` are the municipality's data, not this project's. The terms of the city's [open data portal](https://opendatasource.tel-aviv.gov.il/en/Pages/faq.aspx) allow sharing and adapting its data with credit; they do not mention this GIS service, so whether they cover these files is not confirmed. The game screen credits the municipality below the map; the wording is in `src/lib/strings.ts`.
- Layers, by number: street axes (507, צירי רחוב), water (504, נחלים), city boundary (890, גבול העיר), neighbourhoods (511), parks (551), beaches (579), beach activities (968), nature sites (573), place names (597) and beach and sea sports (420).
- Landmark positions: fourteen places, each checked by hand against its OpenStreetMap element (linked in `data/landmarks.csv`) and Wikipedia. Fourteen hand-picked places taken once are an insubstantial extract under the OpenStreetMap Foundation's [guideline](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Substantial_-_Guideline) (under 100 features), so the ODbL's attribution terms do not apply. Taking more places from OpenStreetMap later counts together with these.

## Contributing

- Checks: `.github/workflows/checks.yml` runs Lint, Unit tests, End-to-end, Speed and, when `data/` changes, the Data step on pull requests; after a merge, `main` runs Build, Deploy and Speed. Drafts and documentation-only changes run Lint only; see [docs/contributing.md](docs/contributing.md).
- Deploys: once Lint, Unit tests and End-to-end pass, the same workflow publishes to Cloudflare Pages, a preview address for each pull request and the live site from `main`.
- No comments: lint rejects every code comment, lint-silencing ones included.
- Snapshots, speed limits, the agent guard and data edits: [docs/contributing.md](docs/contributing.md).
