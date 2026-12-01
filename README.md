# Untitled Browser Game

A top-down, 2.5D action-adventure that runs in the browser. Built with three.js, TypeScript and Vite.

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

Controls (placeholder on `main`): WASD or arrow keys to move.

`main` currently holds **Pilot E, a proposal**: [Pixel Knight 2.5D](docs/pilots/pixel-knight.md). It does not decide the game. Controls for the slice are in that doc.

## Layout

```
index.html          page shell and the HUD
src/                game modules (loop, player, enemies, world, sprites, post)
public/px/          sprite sheets used by this pilot
assets-src/         source files (.blend etc.) that are not shipped
```

## Deploy

Pushing to `main` builds and deploys to GitHub Pages through `.github/workflows/deploy.yml`.
One-time setup: in the GitHub repo, go to Settings → Pages → Source and pick **GitHub Actions** (done).

`main` is the site root: https://usr-frank.github.io/Untitled-Browser-Game/

Remote branches named `pilot/<slug>` are built in that same workflow and published at `/pilots/<slug>/`. The index is https://usr-frank.github.io/Untitled-Browser-Game/pilots/ . A branch that fails `npm run build` is skipped. The workflow passes `vite build --base=/<repo>/pilots/<slug>/` (from the Pages base path). A pilot stays subpath-safe when its Vite `base` can be overridden that way — `base: './'` in config is fine — and when the game does not hard-code root-absolute asset URLs. This pilot's script tag is `./src/main.ts`, and sprite URLs go through `import.meta.env.BASE_URL`. The job also runs on `workflow_dispatch` and every 6 hours, so a new pilot branch shows up without a commit on `main`.
