# Contributing

## Checks and what they cost

GitHub Actions minutes are billed, so the checks run only what a change can affect:

- A draft pull request runs Lint only, and its End-to-end check fails on purpose, so a draft can never merge on skipped checks. Marking it ready runs everything.
- A change to documentation only (`*.md`, `docs/`) runs Lint only, on pull requests and on `main`, and deploys nothing.
- A change to `data/` only runs Lint and the Data step. Anything that changes `static/`, the code or the config runs the browser jobs too.
- Speed runs on `main`, and on pull requests that touch `src/`, `static/`, `speed/`, `tools/speed/`, the package files, `vite.config.ts`, `playwright.config.ts` or `checks.yml`.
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
- `separateBoxes` in `e2e/play.ts`, which `matchesPicture` calls, gives the two boxes over the map, the location button and the how to play note, a layer of their own (`will-change: opacity`). Without it Chromium smooths their rounded corners in one of two ways, depending on what was redrawn before the picture. A test that shows either box and calls `toHaveScreenshot` itself must call it first. A style sheet through Playwright's `stylePath` would do nothing here: the page's content security policy blocks it.
- A failed End-to-end part uploads the expected, actual and difference pictures as the `snapshot-differences-<part>` artifact of the run.

## Speed check

`npm run test:speed` fails when:

- Lighthouse, at phone settings, scores accessibility, best practices or SEO below 100, or performance below 67, or its layout shift is above 0.01, or total blocking time is above 10 s as on a runner with CPU index 2000 (NOA-134). That last figure is the blocking time multiplied by the runner's CPU index and divided by 2000: over 21 runs of 2026-12-30 before the map was drawn in one round the adjusted time went from 9.2 to 14.2 s, and over the 74 runs since from 5.7 to 9.6 s. The performance floor is 3 points under the 70 most of those runs measured, because that score moves with the runner. Without a GPU, blocking time scores 0 there, so 70 is about the most it can reach. Floors only go up;
- everything that moves while a fresh page loads adds up to a layout shift above 0.01, in Hebrew or English, with the how to play note shown or dismissed (NOA-126). The street file is held back until the first paint, so a fast runner cannot hide a shift;
- with the processor slowed 4x, five guesses in a row take a median over 50 ms from Enter to the new score, or a mean over 340 ms of script time;
- five guesses that each complete a neighbourhood, so that its area changes colour, take a median over 50 ms to the new score, or a mean over 360 ms of script time (NOA-111). Such a guess flies in no closer than zoom 14.9 (`wakingZoom`): from 15 the map loads one more level of tiles (NOA-139);
- the usual five guesses with the phone keyboard open, so that the typing layout shows, take a median over 50 ms to the new score, or a mean over 330 ms of script time (NOA-124);
- two guesses with 2,000 streets already named take a mean over 680 ms of script time (NOA-92);
- the first wrong guess on a fresh page, which builds the second lookup for doubled ו and י, takes over 140 ms of script time (NOA-90);
- a language switch takes over 30 ms of script time;
- the first load on slow 4G with the processor slowed 4x, as the mean of two fresh pages, takes over 770 ms until the first text (NOA-222), over 3,400 ms until a guess is accepted, or over 8,290 ms until the map is drawn with its streets (NOA-197). The network and the marks are those of the budget measurement below.

The layout shift, paint, guess and slow 4G limits follow one rule (NOA-146): the highest reading on GitHub's runner since the last change that moved the figure, plus 10%, rounded up to 10 ms, or to 0.01 for layout shift. A result that is not below the old limit changes nothing. The slow 4G limits come from 16 runs of 2026-12-31, on runners with a CPU index from 1,019 to 3,048: 652 to 708 ms, 2,889 to 3,087 ms and 7,616 to 8,797 ms. Six of those runs took the median of three pages, not the mean of two. The first text limit went down with NOA-222: the highest of the 61 runs since `main` began to report the figure was 694 ms, which gives 770. The 708 ms came before those, on the slowest runner seen (CPU index 1,019), and is under the new limit too. The map limit went down after the test stopped downloading the map worker twice (NOA-203): the highest of five runs since then was 7,529 ms, which gives 8,290. The map has been faster since #222, 6,333 to 7,066 ms over eight runs, but none of those ran on a runner with a CPU index below 1,851. An estimate from them gives about 8,160 ms at index 1,019, the slowest runner seen, so the limit goes down again only after a run below index 1,200. The other limits come from 89 runs of 2026-12-30. If one fails with no speed change, run it again once and record both numbers on NOA-146.

Lighthouse's largest contentful paint is reported against 730 ms and never fails (NOA-222). Lighthouse works it out from a fast load instead of measuring a slow one, and it jumps when scripts happen to run just before the first frame: 1,262 ms in one of those 61 runs, while the first text on slow 4G took 662 ms. The first text on slow 4G is the paint figure that fails the check. The 730 comes from 18 runs of 2026-12-30, 605 to 658 ms. Until then the first script was a file of its own, and about a third of the runs painted at 1.26 to 1.43 s, so a high reading can still mean that something holds the page back. Before a merge, look into a reading of 900 ms or more, or two runs in a row at 730 ms or more, and write the cause on the pull request.

The largest text on slow 4G, from the same two pages as the first text, is reported and has no limit yet (NOA-222).

The same guess figures for five names that each name a street and a beach are reported beside limits of their own, and never fail (NOA-85). So are those for five that each name a street and one of the shore places added later (NOA-109). So are those for the usual five guesses with the location dot shown, from a faked position (NOA-110).

The first guess that leaves out the article ה on a fresh page (`ירקון`), which builds that lookup too, is reported and has no limit yet (NOA-101).

Total blocking time, time to interactive and longest task are reported but never fail, because GitHub's runner draws the map without a GPU. Results go to the job summary and the `speed-report` artifact, which also holds the trace of the Lighthouse run (`lighthouse-0.trace.json`), so a high paint reading can be explained afterwards. For each page of the slow 4G load it holds `timeline-<page>.json` (NOA-203): every file with when it was asked for and arrived, every long task, and every frame of the map up to its `load` event, with the sources it still waited for. The preview server sends no CORS headers (`preview.cors` in `vite.config.ts`): with its `Vary: Origin` the browser could not reuse the preloaded map worker and downloaded it twice, about 1.3 s on slow 4G (NOA-203). GitHub's numbers decide, not your machine's. Script time is counted in `tools/speed/script-time.ts`. Each case of five guesses also records the runner's CPU index, measured after the guesses with the slowdown still on; it never changes the result.

## Size limits and coverage floor

- After the speed tests, the Speed job runs `node tools/speed/check-sizes.ts` on the built site. It prints the brotli size of each group of files and fails when one is over its limit in `speed/size-limits.json`. Each limit is the highest reading on GitHub, with boards off or on, plus 0.5%, rounded up to 10 bytes, and was last worked out on 2026-12-31. The same code can read up to about 40 bytes apart from one commit to the next, because the build holds the commit's number. A pull request that needs more raises the number in that file and says why; one that saves bytes lowers it. To check locally, run `npm run build:boards && npm run build` first.
- It checks a second build too, with boards on (`build-boards/`). There no group of the first load may be longer than in the ordinary build. That check counts bytes before compression, because the hashed file names differ and compress a few bytes better or worse. Board code has its own limit, `Boards`, outside the first load.
- It compresses with brotli quality 4, which gives a first load within 1% of what Cloudflare sends. Fonts count uncompressed, as they are served.
- The build leaves the MapLibre Tile decoder out of the map library and its worker (`withoutTileDecoder` in `vite.config.ts`), because every source of the map is GeoJSON. That saves about 34,600 bytes. If a library upgrade moves the decoder, the build stops with a message: change the pattern to match the new file. `npm run dev` uses the whole library.
- The build also gives the browser `src/history-state.ts` in place of `devalue` (`withoutDevalue` in `vite.config.ts`), the library SvelteKit reads server data with. The game has no server data, so SvelteKit only uses it for the empty state it keeps in the browser's history. That saves about 3,600 bytes. The build warns that `uneval` and `stringifyAsync` are missing; the browser never calls them. The build stops if a browser script still holds one of two names that only `devalue` has (`tools/devalue-left.ts`): SvelteKit then imports it another way, so change the plugin to match. Before using `$app/navigation`, `$app/forms`, a server `load`, a snapshot or a remote function, take the plugin out: `src/history-state.spec.ts` fails as a reminder.
- `npm test -- --coverage`, which the Unit tests job runs, fails when coverage of `src/` falls below the thresholds in `vite.config.ts`. Raise them when coverage rises.

## Fonts

The three Latin files in `src/lib/fonts/` are the `@fontsource` files cut to the characters of an English keyboard, the no-break space, `·`, curly quotes, dashes and `…` (NOA-160). Kerning, ligatures, equal-width digits and hinting are kept. An accented letter such as `é` is drawn in the fallback font. `tools/fonts/subset.spec.ts` fails when the code or a file in `static/` holds a character the files lack: add it to `characters` in `tools/fonts/subset.ts` and run `node tools/fonts/subset.ts`, which needs `uv`. Run it also after an upgrade of a `@fontsource` package. The cut IBM Plex files are named Rehov Sans, because the font's licence does not allow a changed version to be called "Plex". The script also copies each package's licence beside the files; `NOTICE.txt` says what was changed. The Hebrew files come from the packages unchanged.

## Speed budget measurement

`speed/budget.spec.ts` measures what a player feels and sets no limits. A full run takes about 8 minutes, so it is run by hand. It is skipped unless `BUDGET_SITE` holds the address to measure, so the Speed check does not run it:

`BUDGET_SITE=https://geo-games.pages.dev npx playwright test --project speed speed/budget.spec.ts`

It prints one JSON line per figure (runs, mean, spread as the sample standard deviation, lowest, highest, every value) and the same table in the job summary. Every page runs with the processor slowed 4x, as in the Speed check. "Slow 4G" adds Lighthouse's phone network to the browser: 562.5 ms of latency per request, 1,475 kbit/s down, 675 kbit/s up. The map's worker thread is not slowed.

Load figures count from the start of the navigation:

- **First byte, first text painted**: from the browser's navigation and paint timing.
- **A guess is accepted**: the street file is parsed and the name lookup is built, seen as the hard-mode checkbox losing `disabled`. The text box can be typed in earlier; a guess sent earlier waits for this moment.
- **Map visible with its streets**: the frame after MapLibre's `load` event, which fires in the first frame drawn with every street tile loaded.
- **Named streets in ink** (saved game only): the frame after the first map frame drawn once the `named` source has reloaded with the saved streets.
- **Map idle for the first time**: MapLibre's first `idle`, the moment the Speed check calls "map idle".
- **Coast, parks and landmarks drawn**: the first `idle` after the coast is on the map and `landmarks.json` has arrived.
- **Script time**: main-thread script time from a Chrome trace, as in the Speed check, on the runs without slow 4G.
- **Long tasks, longest task, time blocked**: `longtask` entries until all is drawn; time blocked is the part of each task over 50 ms.
- **Requests, from the cache, revalidated, bytes transferred**: from resource timing. A request with no bytes transferred came from the cache; one that transferred less than its body was revalidated. The first run also prints every file.
- **Cold** is a new browser context. **Repeat** is a second page in the same context, so with the cache the first visit left.
- **Load with 2,000 streets named** starts with a saved game of 2,000 streets in `localStorage`.

Figures after an action count from the key press or the click:

- **Enter to the new score**: the frame after the score text changes.
- **Enter to the first ink of the stroke**: the frame after the first map frame in which the pen has drawn more than 1% of the street. The camera flies there first when the street is out of view.
- **Enter to the street fully in ink**: the frame after the first map frame with the whole stroke drawn. **Beyond the designed animation** subtracts the 650 ms stroke and, when the camera flew, the 900 ms flight, so it is the delay the player did not ask for.
- **Enter to the map idle again**, **script time**: as in the Speed check.
- **Frames over 50 ms, longest frame**: gaps between `requestAnimationFrame` calls until the goal.
- **Hard mode, time inside the guess call**: the guess is sent from the page in the same task that switches the mode on, so the first guess builds the touching relation inside the call. Later guesses reuse it.
- **Share picture**: click to the frame after the picture in the share dialog has loaded.
- **Drag, zoom step**: a mouse drag of 170 px in 12 steps, or one wheel step, from the first event until the map is idle. Script time per frame is the script time divided by the frames.

GitHub's runner draws the map without a GPU, so its frame times and elapsed times are slower than a phone's and are for comparing one run with another on the same runner. Script time and sizes carry over.

## Phones

`.github/workflows/phones.yml` plays the built game in Chrome on an Android 16 emulator and in Safari on the iOS 27.2 Simulator, each with its own on-screen keyboard. Both run on `main` and by hand (`gh workflow run phones.yml --ref "$(git branch --show-current)"`). Android also runs on a pull request that is not a draft and changes more than `data/`, `docs/` or Markdown, as End-to-end does. Neither is a required check.

- It plays twice in one session, first in English and then in Hebrew on a freshly loaded page. Each time it taps the text box, waits for the keyboard, makes one wrong guess, names Dizengoff, and measures where the street, the text box, the message, the score and the map are. The figures are in the job summary; the pictures are in the `android` and `iphone` artifacts, four for each language.
- Then, in Hebrew, it checks the live location (NOA-151). With the phone placed on Dizengoff Street it taps the round button and answers the permission questions the phone shows. It checks the dot, the button, the line under the text box and that nothing jumps. With the phone placed in Jerusalem it checks the "outside the map" line, that there is no dot and that the map stays. The questions it answered are listed under `asked` in the job summary, each with its own picture (`location-question-1` and so on).
- The position comes from `adb emu geo fix` on Android and `xcrun simctl location` on the iPhone. The Android check first takes the location permission away from Chrome, so both Chrome's and Android's questions should appear. Refusing the permission is not tested on the phones.
- Last, it taps the share button three times, the second and third time on a freshly opened page with another street, because the text of the picture depends on a race with its fonts (NOA-154). Each picture file must be a PNG of 1080 by 1350 px with its title, its distance line and the word under the count drawn (dark pixels counted in each place), and the dialog must be on the screen. The files are in the artifact as `share-1-picture.png` to `share-3-picture.png`, after the phone's name. The check reads them by wrapping `URL.createObjectURL` in the open page. The phone's own share sheet is not opened.
- On the iPhone it then turns the phone on its side, with the camera on the side of the share window, and checks that nothing in that window lies in the space Safari keeps for the camera (NOA-229). The figures are under `landscape` in the job summary, the picture is `iphone-landscape-share.png`. The Simulator's picture does not show the camera itself.
- A run fails when the keyboard does not open or closes at a guess, the street is not named, the street is not fully in the map above the keyboard, the text box is not in full view, or the page or the text box jumps at a guess. It also fails when the message of the wrong guess is not the expected one, or that message or the score is not in full view. The text box moving down onto the keyboard when it opens is the design (NOA-124) and is not a fault.
- Hebrew is chosen by saving the game's own language setting and loading the page again. Both phones' systems stay in English.
- Android is a real Chrome and a real Gboard. In the English pass the wrong word, the street typed over it and Enter are tapped on Gboard's own keys (NOA-219). For each word a line in the log that starts with `Gboard:` gives the taps, what the text box held before and after them, and the word Gboard had in progress (`composed`). The places of the keys come from one screen dump before the first tap, kept in the artifact as `android-keys.xml`; when a key is not in it, the run fails and prints what the dump holds. Everything else is not tapped: English letters and Enter are sent by `adb`, and Hebrew letters are put in the text box by a Chrome command, because `adb` cannot send them. That command goes past Gboard, and typed over a selected word it once lost its first letters, so in Hebrew the selected wrong word is first removed with the delete key. Only the English pass types over it. Gboard shows its English keys in the Hebrew pass too.
- On the iPhone each English key and the Go key are tapped. Hebrew letters are sent to the text box by Appium: setting a Hebrew keyboard on the running Simulator had no effect, so its English keys show in the Hebrew pass too (NOA-148).
- On the iPhone the text box is found as the only text field inside the web page, not by its label or `name`. On Android it is found by its `id`, `guess`.
- The iPhone needs GitHub's macOS 27 image (`xcode-27`). On the macOS 15 and 26 images the virtual graphics card stops when Safari draws the map, and the page never settles.
- A second step plays the friends boards in Hebrew (`phones/boards.ts`) on the build with boards, with the real Function and a database in memory (`phones/boards-site.ts`). It starts and leaves a board, swipes through the privacy text, joins a board of 49 with the keyboard, scrolls the board of 50, leaves the browser so that the score is sent, and deletes the player's data. Its pictures are `boards-01` to `boards-16`, after the phone's name. The change from the loading strip to the full board is measured in the job summary (`loading` and `board`) and fails nothing. When this step fails, it prints the last touch, pointer, mouse, click and focus events the page received, each with its time and the id or tag of its element, and keeps them in the artifact as `boards-taps.txt`, after the phone's name (NOA-227). A line `the test taps` marks each tap of a button or the text box; a tap is never repeated.
- The boards work only on `https://rehov.app`, so the runner answers that address itself: Playwright does it on Android, and on the iPhone a proxy with its own certificate (`phones/boards-server.ts`), set as the Mac's web proxy. Neither passes a request on to the live site, and Chrome's own proxy is a closed port, so the page cannot reach it after a failed run either. Playwright keeps a page "visible" even when Chrome is in the background, so the Android script switches that off before it leaves Chrome, through Playwright's own internals: check `phones/android.ts` when Playwright is updated. The log lists each request the boards' server got. A screen reader is not tested; the summary gives the focused element (`focus`).
- When the page does not open in Hebrew, the error says which language is `saved`, which is `shown`, and whether the page was really `openedAgain` (NOA-221).
- Neither is a real phone. Speed, touch feel and the real graphics card are not tested.
- `phones/package.json` holds Appium for the iPhone alone, so no other job installs it.

## Agents and the browser

`playwright.config.ts` refuses to start in an agent's shell (`CLAUDECODE` set) unless it runs on a GitHub runner (`GITHUB_ACTIONS` set) or the shared lock `/tmp/geo-games-browser.lock` is held. Agents run browser tests on GitHub. A person at a terminal is not affected.

## Lint

- `npm ci` points git's `core.hooksPath` at `.githooks/`; the pre-commit hook runs the checks on staged files.
- The comment check is `tools/no-comments.ts` for TypeScript, JavaScript, Svelte and CSS, and `data/no_comments.py` for Python.
- Our own oxlint rules live in `tools/oxlint/local/`, each with a test. `tools/oxlint/anti-slop/` is copied byte-identical from [dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop); do not edit it.

## Data edits

- Landmarks: edit `data/landmarks.csv` (id, Hebrew and English label, the source of its position: a municipal record as `layer:id`, such as `597:116`; several building records joined by `+`, for the centre of the largest open space between them; or `shore_cuts:south-north`, for the middle of that line in `data/shore_cuts.csv`, `true` for a place of grief that is never part of the game, the gate: Hebrew street names, separated by `|`, whose naming shows the label, and the code of the neighbourhood that has the same name on the map, if any). While that neighbourhood is awake the landmark shows its mark without its text, and `NAME_MOVED_METRES` in `clean.py` says how far east and north of the mark the neighbourhood's name stands, clear of the streets beside it. The same table lowers one other name, the Holon business area, so that the end of a street is behind its letters. `MARK_MOVED_METRES` moves one mark, Luna Park, off the street line beside it. Point records are used as they are; a polygon is marked at the centre of its widest part. The records are read from `data/raw/`; a new one outside the place names (597) and neighbourhoods (511) also needs a line in `LANDMARKS` in `download_places.py`. Then run `uv run python clean.py`, and `places.py` after it.
- Tree dots: a named boulevard has green dots on both sides from zoom 13. Edit `data/boulevards.csv` (street code, stored Hebrew name) to add or remove one, then run `uv run python places.py`. It writes `static/trees.json`: for each side of each boulevard, the places where a cross street leaves no room for a dot, measured on the municipal street lines. `src/lib/trees.ts` spreads the dots between them.
- English names: edit `data/english_overrides.csv` (street code, Hebrew name, English name). Each line adds a name; one starting with `-` drops that municipal English name. Then run `uv run python clean.py`, and `places.py` after it.
- Other Hebrew spellings: edit `data/hebrew_alternatives.csv` (street code, stored Hebrew name, other name, where it was checked). A guess must match the whole other name. Then run `uv run python clean.py`, and `places.py` after it.
- Street names with letters on top of each other: MapLibre misplaces a letter when a name is anchored almost on a point of the street (NOA-144). `data/label_nudges.csv` moves such a point 1 to 4 m along its street (code, Hebrew name, from, to). The anchor depends on the label's font, size and offset and on the street's points, so work the lines out again when one of those changes. `clean.py` stops when a line no longer matches a point. `test_labels.py` works out every street name at zoom 11 to 16 and names each one that gets two letters 1 px or more too close, with the point to move. `data/crowded_labels.csv` lists the 150 that already do, because the street bends there or shares the point; that list only gets shorter.
- Street names that vanish: when two points of a line round to the same place under a name, MapLibre leaves out the whole name (NOA-158). `clean.py` drops a point that repeats the one before it. A point that rounds onto the edge of a map tile does the same, and a line in `data/label_nudges.csv` moves it about 10 cm. A nudge moves the point in every street that shares it, so streets that meet still meet. `test_labels.py` names each street whose name would vanish at zoom 11 to 16.
- The article ה: a guess may leave it out of a name (`ירקון` for הירקון). A new Hebrew word that starts with ה fails `src/lib/articles.spec.ts` until someone judges it: if the ה belongs to the word itself, as in הרצל, add the word to `notArticles` in `src/lib/articles.ts`; then update the count in the test.
- `static/streets.json`, `static/places.json` and `static/areas.json` are packed. `data/packing.py` writes and reads the numbers and lines for all three; `lineReader` in `src/lib/streets.ts` reads them in the game.
  - A list of whole numbers is one text of plain characters, so that Brotli finds more to save. A line is its number of points and, for each point, how much its step differs from the step before, in hundred-thousandths of a degree.
  - Each such text ends with the sum of its numbers. The game refuses a file whose numbers do not add up or whose lengths do not match: for the streets the page then says that the game did not load, and without the places or areas it goes on without them.
  - A drawn curve has a sixth decimal. Its number of points is negative, and `rest` has one number for each of its points: ten times the sixth decimal of the longitude plus that of the latitude, each counted from the nearest fifth decimal. Packing moves no point.
  - In `streets.json` a comma separates streets and a semicolon separates the names of one street; in `he` the first is the name shown. The street type is left out, because the game does not use it.
  - `pack` and `unpack` in `data/clean.py` do the street file, `pack_places` and `unpack_places` in `data/places.py` the places. The two sample street files for tests have the same form; to edit one, unpack it, change it and pack it again.
- The shore: 21 beaches and 6 other places in one line, built only from municipal layers (579 beaches, 968 beach activities, 573 nature sites, 597 place names, 420 sea sports, saved in `data/raw/` by `download_places.py`).
  - `data/shore.csv` has one line for each place: code, `beach` or `shore`, Hebrew name, English name, other accepted Hebrew spellings (separated by `|`), and the layer and record the Hebrew name comes from. Codes are kept in saved games and run links, so never change or reuse one.
  - `data/shore_cuts.csv` has one line for each joint, from south to north: the codes on both sides, the cut in Israeli grid metres, and the municipal shape whose edge it follows. An empty `edge_of` means the cut is our own estimate.
  - Then run `uv run python places.py`.
- Neighbourhoods: `uv run python download_neighbourhoods.py` fetches the municipal polygons. Names shown in the game are in `data/neighbourhood_names.csv` (code, municipal name, Hebrew name, English name, short Hebrew and English names for the map label, why the English is unsure). Give a short name only where the full one is too long for the map; the list, the sign and the share text keep the full name. Then run `uv run python clean.py`, which writes `static/neighbourhoods.json`: the neighbourhoods, and `streets`, one text with the codes each street belongs to, in the order of `streets.json` (`30,31;5` is two streets, the first in two neighbourhoods). A street that runs along a boundary counts for both sides; `BOUNDARY_METRES = 0` in `clean.py` turns that off. A street whose name is only a number has no codes: it counts for the city, not for a neighbourhood (NOA-86).
- Neighbourhood areas: `uv run python places.py` also writes `static/areas.json` from the same polygons: the shapes that get their colour back when a neighbourhood is complete, simplified to 8 m, cut at the coast, with each shared edge stored once. It also says which neighbourhood each park piece and shore place belongs to (the one that holds most of it). The game reads it in `src/lib/stamps.ts`, after the map is first idle.
- Commit the rebuilt files in `static/` with the change. The game imports them with `?url`, so the build serves each one under a hashed name in `/_app/immutable/assets/`, and a page only loads the data it was built with. `src/hooks.server.ts` puts the street file's name in the preload in `src/app.html`, and the beaches and shore places in `data-beaches` on its body, in the order of their codes, which run from 1 without a gap: a beach can no longer be removed from the middle without changing this format first. It also takes the line breaks between the page's tags out. The page has no SvelteKit `load`, which keeps the code for one out of the scripts. The copies under the plain names stay on the site for pages from before 2026-12-30 and for `speed/saved-game.ts`; the game does not load them. `static/language.js` is there only for such old pages, which ask for it by that name: remove it after 31 January 2027, with its line in `tools/speed/sizes.ts` and its test in `src/language.spec.ts`.

## Deploy and the page

- The Deploy job needs the repository secrets `CLOUDFLARE_API_TOKEN` (permission Account > Cloudflare Pages > Edit) and `CLOUDFLARE_ACCOUNT_ID`. Without them it passes with a "Not deployed" notice.
- On `main` the Deploy job runs `tools/live/watch.ts` beside the deploy and for 60 seconds after it. Every half second it asks both live addresses for the page, its start scripts and its stylesheet, and logs each fault with its time. What it saw during the deploy is printed even when the deploy fails. The job fails if the last five polls of an address all had a fault, which includes still serving the version before.
- For up to a minute after a deploy Cloudflare answers from the old and the new deployment in turn, so a new page could name a script that the next answer says is missing. On `main` the Deploy job therefore deploys twice when the build has new hashed files:
  1. The job "Live version" reads `_app/version.json` from both addresses. It holds the commit the site was built from (`version` in `vite.config.ts`). `tools/live/live.ts` looks that commit up in the history of `main`, and the job builds it again. Nothing read from the live site is ever deployed.
  2. `tools/live/first.ts` puts the new hashed files beside that build, and step 1 deploys it: the version before, complete, with the new files.
  3. `tools/live/ready.ts` waits until both addresses have answered with the new files and with `_app/next.json`, which names the new version and exists only in step 1, for 30 seconds in a row. After 150 seconds without that the job fails and the version before stays live. It asks from GitHub's runner only, so it does not prove that every Cloudflare location is ready.
  4. Step 2 deploys the new version with the hashed files of the version before.

  When the live version is not one commit of `main`, cannot be built again, or its page names other files than the new build of it, the job warns and deploys in one step, so a broken site can still be repaired.

- Deploys of `main` run one at a time (`concurrency` in `checks.yml`). A run started again after a newer version went live stops with "A newer version is live". To go back to an older version, merge a revert. Never start a `main` run from before d06f98b (30 December 2026) again: a rerun uses the workflow of its own commit, so it would deploy that old version without this guard, and GitHub allows reruns for 30 days.
- A deploy keeps the hashed files of the version before and no older ones, because those are not in the new build of that version. For older ones Cloudflare Pages answers 404, unless a cache still holds them. The script in `src/app.html` handles that: when the game cannot start, it checks after 1, 3 and 8 seconds that the served page, its scripts and its street file are there and reloads. If they are not, it shows a notice with a button and checks twice more behind it, after 23 and 53 seconds. If the same version fails again it reloads once more: after 6 seconds if every hashed file this page asked for now answers, or else after 21 or 51 seconds, with the notice shown from 6. The last check asks only for a complete page. No version reloads more than twice. With storage blocked the page cannot count its reloads, so it checks nothing and shows the notice at once. A running game reloads only when a later script or data file fails and a new version is out, and not while the run link question is on the screen; it stops checking after 8 seconds. For a data file the game starts the recovery itself (`fetchData` in `src/lib/places.ts`) because Chrome sends no `unhandledrejection` event for an error the browser makes, such as `response.json()` on a 404 page. It does so once for each file in the life of a page (`recoverOnce`), so a file that stays missing starts no more rounds. Before a reload the page sends itself a `recover` event, and `src/lib/moving.svelte.ts` answers it by putting a run link that is not settled yet back in the address. `data-failed` on `.map` marks a map library that did not load. `src/lib/map-library.ts` loads it: keep the destructured `await import('maplibre-gl')` and no `.catch`, or the bundle grows by 12 KB.
- The game's own scripts that load at the start are built as one file (`codeSplitting` in `vite.config.ts`), because one file compresses better than several. Svelte and SvelteKit stay in their own files, one each, so a returning player keeps them after a deploy. SvelteKit's `payload` file stays apart from both: the start script fills it before SvelteKit runs, so SvelteKit's file must never be part of what the start script imports at once. A test in `e2e/built-page.spec.ts` checks that.
- The styles are written into the page (`inlineStyleThreshold`), and the policy allows them by hash. So is the first script: the build joins the one in `src/app.html` with `src/language.js` and minifies both. That covers the page and everything it imports at the start. A component that loads later, such as `Dialogs.svelte`, keeps its styles in `src/routes/page.css`: a stylesheet of its own would be a separate download. A component's own styles are scoped by a class named after its file (`cssHash` in `vite.config.ts`), so two styled components must not share a file name, and no plain class may use one: `src/scopes.spec.ts` checks both. `src/lib/map-library.css` holds the few MapLibre rules the map uses: compare it with `maplibre-gl.css` when MapLibre is upgraded, or when the map gets a MapLibre control, marker or popup.
- A new external host the page loads from must be added to `csp` in `vite.config.ts`. The frame policy is in `static/_headers`.
- The live site's addresses are `rehov.app` and `geo-games.pages.dev`. The game shares the address it is served from, so each address and each preview shares itself.
- Cloudflare Web Analytics counts views on `rehov.app`: Cloudflare itself adds the counter's script to the page there, from a versioned path under `beacon.min.js/`, so leave its token in `beaconTokens` (`src/lib/visits.ts`) empty or each visit counts twice. `geo-games.pages.dev` counts once `beaconTokens` holds that address's own token. It sets no cookies and stores nothing in the browser.
- `static/404.html` is what an unknown address gets. Without it Cloudflare Pages answers every unknown address with the game and status 200.

## Parts loaded on first use

The dialogs for sharing, the sets list and run links (`src/lib/Dialogs.svelte`), the share picture (`src/lib/share.ts`) and the location (`src/lib/here.svelte.ts`) load when first used, through `firstUse` in `src/lib/first-use.svelte.ts`. A failed load shows one line under the box and is not remembered, so the next use tries again. Import them only with `import()`; words that only they use go in `src/lib/later-strings.ts`, or in the module itself. Those modules take the words from `Dialogs.svelte`, which passes them on, so the words are built into its file: one more small file would cost about 90 bytes and a request. It passes on `src/lib/run-move.ts` too, which is only ever used with the dialogs. `src/lib/awake.ts` passes on what the woken neighbourhoods and the tree dots need, for the same reason. The dialogs' styles stay in `src/routes/page.css`, so a new dialog needs no second style file.

## Run links

`src/lib/run-link.ts` packs a run into the address after `#` (`#run=1…`, NOA-102) and reads it back. The `1` is the packing version. A link is accepted only if packing the run it holds gives the same link again, so any change to what `linkOf` writes breaks every older link: raise the version with it. `src/lib/run-move.ts` uses it and holds the questions and their words. Both load with the dialogs, never at the top of the page; `src/lib/moving.svelte.ts` is the small part every visitor loads. It takes the link out of the address before anything else runs, so keep it ahead of the visit counter.

## Failed guesses

Built but switched off (NOA-90): `countingMisses` in `src/lib/visits.ts` is `false`, so nothing is sent and the note does not mention it. Turn it on only after the owner's steps on NOA-90 and the owner's yes.

- `src/lib/miss-text.ts` decides which texts may leave the device. The browser and the server both use it.
- `server/functions/api/misses.ts` is a Cloudflare Pages Function that adds daily counts to a D1 database. It imports nothing from npm, because it is bundled beside the deploy token. Today's Deploy job does not publish it; a `functions/` folder at the repository root would be published, so keep it in `server/`.
- `server/create-tables.sql` creates the tables. `server/top-misses.sql` lists the last week's texts seen at least 5 times; the owner runs it in the D1 console.
- Never add a Wrangler configuration file: it could connect a pull request's preview to the live database. The Deploy job and a unit test refuse one.
- The note promises 8 days, but old rows are deleted only when a new miss is counted. When counting is switched off or stops, the owner empties the table: Cloudflare > D1 > `geo-games-misses` > Console, run `DELETE FROM misses;`.
- Anyone can forge these counts. A person checks every spelling before it goes into the data files, and no script may read this table and write to them.

## Boards

Private leaderboards by link (NOA-185), being built and switched off. `BOARDS` in `vite.config.ts` is true only when the build runs with `BOARDS=on`, as `npm run build:boards` does. That build goes to `build-boards/`, which nothing deploys. With boards off, `build/` holds no board code; a test in `e2e/built-page.spec.ts` checks it.

- Keep board code in files whose names start with `src/lib/boards`: the build puts them in one file of their own, because nothing else imports them, which the size check finds by the text `/api/boards`. The build with boards on drops the lists of files Vite would preload (`modulePreload` in `vite.config.ts`), since the page already asks for all of them, which makes room for the line that starts sending scores. Put `if (BOARDS)` in script code, not in a Svelte template, which leaves bytes behind.
- The button that opens boards is in both builds, hidden when boards are off, so that both first loads are the same length. The rest loads at the first tap, when a board link (`#board=1` and 22 characters) is opened, or, for a player who is in a board, when the browser is idle after the streets have loaded. Give board screens no stylesheet of their own, which would go into the page: use the game's classes, a `style` attribute when nothing in it changes, or `style:` on the element.
- `src/lib/boards-score.ts` sends the score of a player who is in a board: when the game opens, every 2 minutes and when the page is hidden, and only if it differs from the last one the Function confirmed. That one is `boards-sent` in the browser's storage, empty until the first is confirmed and missing for a player in no board. It reads the saved runs, so nothing of it runs in a guess.
- The contact address in the privacy text is `contact` in `src/lib/boards-strings.ts`. It is a placeholder that reaches nobody: put the real one there before boards are switched on.
- `server/functions/api/boards.ts` is the Function, kept in `server/` for the same reason as the one above. Its tests use SQLite in memory (`server/local-database.ts`), and so does `e2e/boards.spec.ts`, which plays the build with boards on as `https://rehov.app`. Its tables are in `server/create-board-tables.sql`.
- One address takes every request: a POST with JSON of at most 1 KB, `{ action, secret, board, nickname, score }`, each action with only the fields it needs. A score is four whole numbers: streets, metres, then the same two for hard mode.

  | `action` | Needs                         | Answer with `boards: true`                                |
  | -------- | ----------------------------- | --------------------------------------------------------- |
  | `look`   | `board`                       | `members`, a number                                       |
  | `start`  | `secret`, `nickname`, `score` | `board`, the new one                                      |
  | `join`   | the same and `board`          | `board`                                                   |
  | `list`   | `secret`                      | `list` of `board`, `members` and up to two other `names`  |
  | `open`   | `secret`, `board`             | `members`, each with `nickname`, `own`, `day` and `score` |
  | `score`  | `secret`, `score`             | `saved`, false when it came too soon after the last       |
  | `leave`  | `secret`, `board`             | `left`, how many boards the player is still in            |
  | `erase`  | `secret`                      | `left`, 0: no board, nickname or score is kept            |

  A refusal is `boards: false` with status 403. `refused` says why when the player can act on it: `gone`, `nickname`, `taken`, `full`, `boards`, `member`, `day`, `network` or `again`.

- To run the Function in Cloudflare's own local server, with its data outside the repository and no Cloudflare account:

  ```
  npm ci --ignore-scripts --prefix tools/deploy
  npm run build:boards
  cd server
  ../tools/deploy/node_modules/.bin/wrangler pages dev ../build-boards --d1 BOARDS=local --persist-to "${TMPDIR:-/tmp}/geo-games-d1"
  ```

  The Function answers only `rehov.app`, so a request to this local address gets its refusal, `{"boards":false}`.
