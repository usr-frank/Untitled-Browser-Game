# Untitled Browser Game

A top-down, 2.5D action-adventure that runs in the browser. Built with three.js, TypeScript and Vite.

This branch (`pilot/little-fox-diorama`) is a **proposal** for the content lead, not the game's direction. Read [docs/pilots/little-fox-diorama.md](docs/pilots/little-fox-diorama.md).

Design lives in the living spec: **[SPEC.md](SPEC.md)**. Edit it right here in the repo; it's the source of truth for what we're building.

AI agents (and humans catching up): current status and next steps are in [AGENTS.md](AGENTS.md).

## Getting started

Requires Node.js 20 or newer.

```sh
npm install
npm run dev       # dev server with hot reload
npm run build     # typecheck + production build into dist/
npm run preview   # serve the production build locally
```

Controls for this proposal are in the pilot note: move, a three-hit swing, a dodge, and a block.

## Layout

```
index.html          page shell and HUD
src/main.ts         renderer boot
src/input.ts        keyboard and mouse
src/game/           fox, slimes, garden, feel
src/render/         TSL materials and the post pipeline
public/             static files copied as-is (put glTF/GLB, audio here)
assets-src/         source files (.blend etc.) that are not shipped
```

## Deploy

Pushing to `main` builds and deploys to GitHub Pages through `.github/workflows/deploy.yml`.
One-time setup: in the GitHub repo, go to Settings → Pages → Source and pick **GitHub Actions** (done).

`main` is the site root: https://usr-frank.github.io/Untitled-Browser-Game/

This proposal is published at https://usr-frank.github.io/Untitled-Browser-Game/pilots/little-fox-diorama/ . The Pages workflow passes `vite build --base=/Untitled-Browser-Game/pilots/little-fox-diorama/`. Keep asset URLs relative. The dev script is `./src/main.ts`.
