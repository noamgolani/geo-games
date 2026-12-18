# Geo Games

A mobile-first website for people who know Tel Aviv: a gray map of streets with no names, and a text box. Type a street's name and the street lights up.

Play it at https://geo-games.pages.dev

This is an early version. The map shows every street of Tel Aviv-Yafo, and a guess is the Hebrew name, for example `דיזנגוף`. Spaces, hyphens, maqaf, apostrophes, quotes, geresh, gershayim, other punctuation and niqqud are ignored, and so are the type words `רחוב`, `שדרות`, `דרך`, `סמטת`, `כיכר` and the short forms `רח'`, `שד'`, `סמ'`, so `שדרות רוטשילד` and `רוטשילד` both name the street. The words of a name can come in any order, so `מנחם בגין` names the street stored as `בגין מנחם`. Words in brackets and titles such as `הרב`, `ד"ר`, `פרופ'` and `נתיבי` can be left out, so `קוק` names `הרב קוק` and `איילון` names `נתיבי איילון`. Part of a name is enough when it holds the name's first word, or its second word when the first is a generic word such as `בן`, `קהילת` or `כפר` (so `גוריון` names `בן גוריון`), and the guess is not the whole name of another street. A part lights at most three different names, a one-word part needs at least three letters and must not be a later word of two or more other names, as given names such as `דוד` are, and bridges and access roads are named only by their whole name. So `בגין` and `נמיר` name their streets, while `דוד`, `בן` and `בית` alone name nothing. Every letter must be right. A numbered street is named by its digits, for example `355`. A name shared by several streets names all of them. A wrong guess shakes and clears the text box; a right one flies the map to the street and flashes it. The interface is in Hebrew or English, from the browser's language, with a button to switch.

## Requirements

- Node 24 (the version in `.nvmrc`) and the npm that comes with it.
- [uv](https://docs.astral.sh/uv/), for the data step. It installs the Python version and packages the data step needs on first use.

## Commands

```sh
npm ci
npx playwright install chromium
npm run dev
npm run build
npm run preview
npm run check
npm run lint
npm test
npm run test:e2e
```

- `npm ci` installs the dependencies.
- `npx playwright install chromium` downloads the browser for the end-to-end test. It is needed once.
- `npm run dev` starts the dev server.
- `npm run build` builds the static site into `build/`, and `npm run preview` serves that build.
- `npm run check` runs the Svelte and TypeScript type check.
- `npm run lint` runs oxlint, the prettier format check, stylelint and the comment check.
- `npm test` runs the unit tests with vitest.
- `npm run test:e2e` builds the site and runs the Playwright end-to-end tests against it, in Chromium at phone size, including the snapshot tests below.

## Snapshot tests

`e2e/snapshots.spec.ts` takes a screenshot of the game screen in each state (first visit, after a correct guess, after a wrong guess, after the how-to-play note is dismissed, each confirmation, an ended run, a first visit in an English browser, and each confirmation and the ended run in English) and compares it pixel for pixel with the approved pictures in `e2e/snapshots.spec.ts-snapshots/`. They load the small sample street file `src/lib/sample-streets.json` instead of the whole city.

The same file also pictures the map alone on the real city, as the built site serves it: the whole city with no street named, with five named and after the reveal; Kikar HaMedina close up with no street named, with it named and after the reveal; and the coast along Herbert Samuel with no street named and with it named. A close view is reached by naming its street with reduced motion, so the map jumps straight to that street, then starting over. A change to the street file or the map's look changes these pictures.

- The approved pictures come from the GitHub runner, and only Linux compares them. On a Mac, `npm run test:e2e` still walks through every state but skips the picture comparison, because a Mac draws fonts and map lines differently, and so does the official Playwright Docker image.
- A failed End-to-end job uploads the expected, actual and difference pictures as the `snapshot-differences` artifact of the run.
- A pull request that changes how anything looks carries its pictures: it updates the pictures of every state whose look changed and adds snapshot tests for any new state or view. That includes the game screen, the map style, map data that changes what is drawn, fonts, tokens, copy that changes layout and zoom limits. The new pictures are committed to the pull request, so the reviewer sees old and new side by side in "Files changed"; a visual pull request with no picture change is not ready. Pictures come only from the runner, never from a developer's computer. Push the branch and open the pull request, then run:

  ```sh
  gh workflow run update-snapshots.yml --ref "$(git branch --show-current)"
  ```

  The Update snapshots workflow takes new pictures on the runner, commits them to the branch, and approves the Checks run that GitHub holds for a commit made by a workflow, or starts one when GitHub holds none, so the pull request shows its checks as usual. Run `git pull` afterwards. The workflow refuses `main` and any branch without an open pull request. Its first job installs and runs the code with read-only access; only its second job, which runs no repository code, can push.

## Data step

Run from the repository root:

```sh
cd data
uv run python clean.py
uv run python places.py
uv run pytest
uv run ruff check
uv run python no_comments.py
```

- `uv run python clean.py` rebuilds `static/streets.json` from the saved download in `data/raw/`. It prints any real (non-numbered) street that still has no English name in Latin letters, and any override whose street code does not exist.
- `uv run python places.py` rebuilds `static/places.json` and `static/landmarks.json` from the saved downloads in `data/raw/`, the hand-checked landmarks in `data/landmarks.csv` and the street file. Run it after `clean.py`, since each landmark's nearby streets come from the street file. It refuses a landmark outside the city boundary or in the sea, and a gate that names no street.
- To change a landmark, edit its line in `data/landmarks.csv`: id, Hebrew and English label, latitude and longitude, the source it was checked against (an `https` address, kept only in this file and never shipped to the page), `true` for a place of grief that is never part of the game, and the gate, the Hebrew names of the streets (separated by `|`) whose naming shows the label. Then rerun `uv run python places.py` and commit both regenerated files with it.
- To correct an English name, edit its line in `data/english_overrides.csv` (street code, Hebrew name for the reader, English name), then rerun `uv run python clean.py` and commit the regenerated street file with it. Each line adds one English name after the municipal one; repeat the street code on another line to add another. An English name that starts with `-`, such as `-SHORASHIM`, drops that municipal English name instead, for one that makes a guess light the wrong street.
- `uv run pytest` runs the data step's tests. They include a check that no landmark label shows a street name before its gate opens, and a check that the committed place files match a fresh build byte for byte.
- `uv run ruff check` lints the data step, and `uv run python no_comments.py` rejects comments in it.

## How changes are checked

- **Checks workflow**: `.github/workflows/checks.yml` runs on every pull request and every push to `main`. Its jobs run in parallel: Lint (`npm run lint` and `npm run check`), Unit tests (`npm test`) and End-to-end (`npm run test:e2e`, snapshot tests included). A Data step job runs ruff, the comment check and pytest on the Python in `data/`, only when files in `data/` change. Each job fails after 5 minutes, and a newer commit on a pull request cancels the older run.
- **Pre-commit hook**: `.githooks/pre-commit` runs prettier, oxlint, stylelint and the comment checks on the staged files only, and blocks the commit if they fail. `npm ci` installs it by pointing git's `core.hooksPath` at `.githooks`.
- **Custom lint rules**: our own oxlint rules live in `tools/oxlint/local/`, each with a test next to it. The first one, `no-dollar-lib`, rejects imports from `$lib` in favour of `#lib/…`.
- **Anti-slop lint rules**: twelve third-party oxlint rules that reject low-evidence TypeScript, such as `unknown` parameters, chained type assertions and module mocking. Their source is copied byte-identical from [dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop) into `tools/oxlint/anti-slop/` and is not edited; lint, prettier, the comment check and the type check skip that folder. The rules are switched on in `oxlint.config.ts`.
- **No comments**: lint rejects every comment in hand-written code, lint-silencing ones such as `eslint-disable`, `@ts-ignore` and `noqa` included, and says what to do instead. `tools/no-comments.ts` checks TypeScript, JavaScript, Svelte (script, markup and style) and CSS with the TypeScript and Svelte parsers, in `npm run lint` and the pre-commit hook. `data/no_comments.py` checks Python with Python's tokenizer, in the Data step job and the pre-commit hook. A shebang is allowed on the first line of a Python file, and ruff rejects it unless the file is executable. Paths the check skips are listed in `excludedPaths` at the top of `tools/no-comments.ts`: only the vendored `tools/oxlint/anti-slop/`. Git-ignored files such as `build/` are never checked.

## How changes are deployed

- **Deploy job**: the Deploy job in `.github/workflows/checks.yml` publishes the site to the Cloudflare Pages project `geo-games`, and runs only after Lint, Unit tests and End-to-end have all passed. It uploads the `build/` folder that End-to-end built and tested, with wrangler, and creates the Pages project on its first run. Wrangler is pinned with its whole dependency tree in `tools/deploy/package-lock.json`, apart from the rest of the project; the Deploy job installs only that, and the Cloudflare secrets reach only its deploy step.
- **Pull request**: each pull request gets its own preview address. The job posts it in one comment on the pull request and updates that comment on each push.
- **`main`**: a push to `main` updates the live site, https://geo-games.pages.dev.
- **Secrets**: the job needs two repository secrets, `CLOUDFLARE_API_TOKEN` (a Cloudflare API token with the permission Account > Cloudflare Pages > Edit) and `CLOUDFLARE_ACCOUNT_ID`. While they are not set, the Deploy job stops after checking them and still passes, and the run shows a "Not deployed" notice naming the missing secret.
- The address of each deploy is in the Deploy job's summary.
- **Security policy**: the content security policy is the `csp` setting in `vite.config.ts`, which SvelteKit writes into the page as a `<meta>` tag; the frame policy is in `static/_headers`. Any new external host the page loads from must be added to `csp`, or the browser blocks it.

## How it is built

A static SvelteKit site in TypeScript, with no backend.

- **Data step**: `data/`, a Python project run by hand, in two separate steps. `data/download.py` downloads the municipal street-axis layer and saves it as `data/raw/street_axes.json`; only this step uses the network. `data/clean.py` reads that saved download and writes the street file: it groups segments into streets by street code, drops segments with no usable name and exact duplicate segments, cleans the names, adds the English names from `data/english_overrides.csv` (hand-reviewed, keyed by street code) after any municipal English name and drops the municipal ones it marks with `-`, measures lengths in metres in the Israeli grid (EPSG:2039), counts the stretches where two lines of the same street run side by side within 20 m once instead of twice, joins each street's segments that meet end to end into one line, and writes simplified lines in WGS84. What scores is set as data in `SCORING` at the top of `data/clean.py`: street codes that are one road (the Ayalon's two directions become one street, `נתיבי איילון`, whose length is the average of the two), street types that do not score (bridges `גשר` and access roads `כביש ש`), and street codes excepted from the type rule in either direction (none today). `data/download_places.py` downloads the water layer (נחלים, layer 504) and the city boundary (layer 890) into `data/raw/water.json` and `data/raw/city_boundary.json`, and `data/places.py` builds the place files from them. The raw downloads and the files built from them are all committed snapshots, so the game never contacts the municipal server and the street file can be rebuilt offline. The data step's tests run the cleaning step on a small hand-made sample, without the network.
- **Street file**: `static/streets.json`. Per street it holds a code, the Hebrew name, English names, the type, the kilometres and the lines, and `unscored: true` on a street that is drawn and can be named but does not count toward the score; the field is absent on every other street. It also holds the city total kilometres and the street count, both of scored streets only. Its types are in `src/lib/streets.ts`. It is the only contract between the street data and the game.
- **Place files**: `static/places.json` holds the sea and the Yarkon as GeoJSON, two features with only a `kind` of `sea` or `water`: clipped to the streets plus 2 km, simplified to 8 m, and without islands under 3,000 m² (the breakwaters). `static/landmarks.json` holds the thirteen landmarks: per place an id, the Hebrew and English label, the position, `respectful`, `labelGate` (the street codes whose naming shows the label; empty means always shown) and `near` (every street code, scored or not, with a line within 300 m). Their types are in `src/lib/places.ts`. The game does not load them yet.
- **Game engine**: `src/lib/engine.ts`. Pure logic with no map and no browser APIs. It builds two lookups once per street file, one for whole names with their words in any order and one for the parts of names, then each guess is cleaned the same way and looked up in them, so a guess costs the same however many streets there are; it returns the streets a guess names and those it adds. It also returns the score: kilometres named, percent of the city and streets named out of the total, all from the kilometres in the street file. Streets marked `unscored` (bridges and access roads) light up when named but add nothing to the score, and naming every other street is exactly 100%. A reveal ends the run: the named streets and the score stay as they are, and later guesses still report the streets they match but name nothing new. Starting over is a new, empty progress. It also turns progress into the text that is saved, a JSON object that lists the named streets by street code and whether the run has ended, and back. Loading treats the saved text as untrusted: it starts a new game when the text is missing, too long or not in that format, and it drops codes that are not in the street file, such as a street a data refresh removed. A run counts as ended only when the saved `ended` is exactly `true`, so progress saved before runs could end loads as not ended.
- **Game screen**: `src/routes/+page.svelte` and `src/lib/StreetMap.svelte`. The title and the language button, the text box, a status line that names the street found or says no street has that name, the score (kilometres, percent of the city and streets named, rounded down so it never shows 100% early, and announced to screen readers), a short how-to-play note above the map until the player dismisses it, a MapLibre map that draws only the lines from the street file, two buttons, and the data credit below the map."Show all streets" (`הצגת כל הרחובות`) and "Start over" (`התחלה מחדש`) each ask in a native `<dialog>` first, with Cancel focused; cancelling, or pressing Escape, changes nothing. Showing all streets ends the run: the map draws every scored street the player missed as a thinner dashed red line under the named streets, a line under the score says the game is over and explains the dashes, a later guess says the game is over, and the button is hidden until the player starts over. Bridges and access roads stay gray. Starting over clears the named streets, the score and the end. Progress is saved in the browser's `localStorage`, under the key `geo-games:progress`, after each guess that names a new street, after a reveal and after starting over, and restored when the page opens, so a reload or a later visit keeps the named streets and an ended run. When the browser blocks storage the game still runs, without saving.
- **Interface language**: Hebrew, right to left, or English, left to right. Every interface string is in `src/lib/strings.ts`, once in the Hebrew table and once in the English one; the English table is typed from the Hebrew one, so a string missing in either language fails the type check. Visible text is written as `<Text of={(s) => s.key} />` (`src/lib/Text.svelte`), and text in an attribute as `t().key` (`src/lib/language.svelte.ts`). `static/language.js` runs at the top of `<body>`, before anything is drawn: it sets `lang` on `<html>` and `dir` on `<body>` from the choice remembered in `localStorage` under `language` (only `he` or `en` count), or else from the first browser language that is Hebrew or English, or else English. It also hides the how-to-play note when `localStorage` holds `note` = `dismissed`. The prerendered page carries both languages and CSS shows the one in `<html lang>`, so the first paint is already in the right language; once the app starts it drops the other language. `dir` sits on `<body>`, not `<html>`, because MapLibre mirrors brackets in street names itself and its canvas takes its direction from `<html>`, so on `<html>` a name such as `ארגוב אלכסנדר (סשא)` drew its brackets reversed. The language button flips the language at once, without reloading the map or losing progress, and remembers the choice.
- **Design tokens**: `src/lib/tokens.css`, the one place for the look's values ("Ink plan", NOA-27): colours, the three street states and their line widths by zoom, water, type, spacing, radius and motion, as CSS custom properties on `:root`, plus the `@font-face` rules. Components use `var(--…)` only; stylelint rejects a hex, named or `rgb()` colour in a `.svelte` file. The map cannot use CSS variables, so `src/lib/tokens.ts` reads the same properties from the map's container with `getComputedStyle` when the map is created and turns them into MapLibre values. A width by zoom is written as zoom and width pairs, `11 1.3, 13 2.1, 15 3.6, 17 6`, and drawn with an exponential 1.5 curve between them. A token the map asks for that is missing from the file stops the map with an error instead of drawing it wrong, and a unit test reads the file to check the map's tokens are there.
- **Map look**: `src/lib/ink.ts` builds the map's layers from the tokens, bottom to top: paper; pencil for every street (bridges and access roads, `unscored`, at 0.6 of the pencil width); red pencil dashes for scored streets, hidden until the reveal; a paper casing and ink for named streets; and a wet-ink pen pair for a street just named. The layers read no feature-state: the `streets` source holds the whole city, the `named` source only the named streets, and the `pen` source only the streets being drawn. A newly named street is hidden from the ink layers while the pen draws it on with a `line-gradient` (650 ms) at 1.7 times the ink width, then settles to the ink width (400 ms); at the end the pen source is emptied and the ink layer draws it, so its width is exactly that of the other named streets. The pen follows NOA-10's `focus`: when the guessed streets are not comfortably in view the map flies to them first (900 ms) and the pen starts when it lands; a street named again gets the settle alone, a wet-ink pulse with no draw-on. With `prefers-reduced-motion: reduce` there is no pen and no flight: the map jumps and the street is inked at once. Streets restored from saved progress are inked without the pen. The reveal shows the `revealed` layer and limits `pencil` to unscored streets.
- **Fonts**: Frank Ruhl Libre 500 (titles, figures, map labels) and IBM Plex Sans Hebrew 400 and 600 (interface), self-hosted from the `@fontsource` packages, Hebrew and basic Latin files only, with `font-display: swap`, so text first paints in the system font and no font blocks first paint. The browser fetches a file only when a character in its range is on screen. In Hebrew text IBM Plex Sans Hebrew swaps the digit 0 for a small zero (its `locl` feature) that reads like the letter ס, so one rule in `tokens.css` switches `locl` off and turns on tabular figures for every element, with `!important` because each `font` shorthand would otherwise reset it.
- **Icons**: `static/favicon.svg` and the 180 px `static/apple-touch-icon.png` for iOS: a surveyor's point on the land side of a hatched coast.

## Data source

- Street data: Tel Aviv-Yafo Municipality GIS, street-axis layer (צירי רחוב). The game screen credits it below the map; the wording is in `src/lib/strings.ts`.
- Sea and Yarkon: Tel Aviv-Yafo Municipality GIS, water layer (נחלים). The city boundary layer (גבול העיר) is used only to check the landmarks.
- Landmark positions: thirteen places, each checked by hand against its OpenStreetMap element (linked in `data/landmarks.csv`) and Wikipedia. Thirteen hand-picked places taken once are an insubstantial extract under the OpenStreetMap Foundation's [guideline](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Substantial_-_Guideline) (under 100 features), so the ODbL's attribution terms do not apply. Taking more places from OpenStreetMap later counts together with these.

## Visitor counting

Cloudflare Web Analytics counts page views on the live site, https://geo-games.pages.dev, and nowhere else: preview addresses and local runs never load its script. It sets no cookies and stores nothing in the browser. The page loads the script only when `beaconToken` in `src/lib/visits.ts` holds the site token from the Web Analytics dashboard; while it is empty, nothing is counted.
