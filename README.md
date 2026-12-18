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
npm test
npm run test:e2e
```

- `npm ci` installs the dependencies.
- `npx playwright install chromium` downloads the browser for the end-to-end test. It is needed once.
- `npm run dev` starts the dev server.
- `npm run build` builds the static site into `build/`, and `npm run preview` serves that build.
- `npm run check` runs the Svelte and TypeScript type check.
- `npm test` runs the unit tests with vitest.
- `npm run test:e2e` builds the site and runs the Playwright end-to-end test against it, in Chromium at phone size.

## How it is built

A static SvelteKit site in TypeScript, with no backend.

- **Street file**: `static/streets.json`. Per street it holds a code, the Hebrew name, English names, the type, the kilometres and the lines; it also holds the city total kilometres and the street count. Its types are in `src/lib/streets.ts`. It is the only contract between the street data and the game.
- **Game engine**: `src/lib/engine.ts`. Pure logic with no map and no browser APIs. It takes the street file and the player's guesses and returns the named streets.
- **Game screen**: `src/routes/+page.svelte` and `src/lib/StreetMap.svelte`. The text box, the count of named streets, and a MapLibre map that draws only the lines from the street file.
