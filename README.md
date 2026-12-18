# Geo Games

A mobile-first website for people who know Tel Aviv: a gray map of streets with no names, and a text box. Type a street's name and the street lights up.

This is an early version. The map shows five hand-made sample streets, and a guess must be the exact Hebrew name, for example `דיזנגוף`.

## Requirements

- Node 24 (the version in `.nvmrc`) and the npm that comes with it.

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
- `npm run lint` runs oxlint, the prettier format check and stylelint.
- `npm test` runs the unit tests with vitest.
- `npm run test:e2e` builds the site and runs the Playwright end-to-end test against it, in Chromium at phone size.

## How changes are checked

- **Checks workflow**: `.github/workflows/checks.yml` runs on every pull request and every push to `main`. Its jobs run in parallel: Lint (`npm run lint` and `npm run check`), Unit tests (`npm test`) and End-to-end (`npm run test:e2e`). A Data step job runs ruff and pytest on the Python in `data/`, only when files in `data/` change. Each job fails after 5 minutes, and a newer commit on a pull request cancels the older run.
- **Pre-commit hook**: `.githooks/pre-commit` runs prettier, oxlint and stylelint on the staged files only, and blocks the commit if they fail. `npm ci` installs it by pointing git's `core.hooksPath` at `.githooks`.
- **Custom lint rules**: our own oxlint rules live in `tools/oxlint/local/`, each with a test next to it. The first one, `no-dollar-lib`, rejects imports from `$lib` in favour of `#lib/…`.

## How it is built

A static SvelteKit site in TypeScript, with no backend.

- **Street file**: `static/streets.json`. Per street it holds a code, the Hebrew name, English names, the type, the kilometres and the lines; it also holds the city total kilometres and the street count. Its types are in `src/lib/streets.ts`. It is the only contract between the street data and the game.
- **Game engine**: `src/lib/engine.ts`. Pure logic with no map and no browser APIs. It takes the street file and the player's guesses and returns the named streets.
- **Game screen**: `src/routes/+page.svelte` and `src/lib/StreetMap.svelte`. The text box, the count of named streets, and a MapLibre map that draws only the lines from the street file.
