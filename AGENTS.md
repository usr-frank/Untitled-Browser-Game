# AGENTS.md

Instructions for any AI agent (Claude, Codex, Copilot, Cursor, etc.) working in this repo. Read this first, then [SPEC.md](SPEC.md).

## The project

A top-down, 2.5D action-adventure that runs in the browser. Two-person team, working on GitHub at `usr-frank/Untitled-Browser-Game`.

- **Content lead:** usr-frank (levels, art, enemies, look and sound; helps with code sometimes)
- **Code lead:** not yet named (the second collaborator is expected to take it; see SPEC.md)

Stack: three.js + TypeScript (strict) + Vite, deployed to GitHub Pages. These are starting picks, not **Decided** in the spec.

## Source of truth

- **[SPEC.md](SPEC.md) is the design doc.** Only lines marked **Decided:** are locked. Everything else (camera, art style, physics, co-op) is still open, so keep code easy to swap out.
- The old Claude Doc version of the spec is frozen. Don't edit it.
- Spec rules: add rather than overwrite, tag proposals with initials (agents use `[Claude]`, `[Codex]` etc.), put disagreements in Open questions, and **log every pass in the spec's Changelog** (newest on top, "Who" = `<agent>, for <person>`).
- Don't make design decisions on the team's behalf. If the work needs one, pick the simplest placeholder, say so in code comments, and add an Open question to SPEC.md.

## Current status (2026-11-30)

This branch is **Pilot B, a proposal** for usr-frank. It is not a locked direction. The write-up is [docs/pilots/little-fox-diorama.md](docs/pilots/little-fox-diorama.md). Other pilots belong on their own branches.

Main's Pages workflow publishes this branch at `/pilots/little-fox-diorama/` when the branch is on the remote. The site root stays `main`.

On this branch:
- three.js is pinned to 0.187.0 (`package-lock.json` included). `WebGPURenderer` with the built-in WebGL2 fallback. Pretty quality is GTAO (half-res, then a blur), bloom, outline, tilt-shift DOF, and FXAA. Lite quality is the scene and the outline. `?webgl` forces WebGL2. Q toggles quality.
- A seeded run of small dioramas: combat, a shuffled sun-court / nook / shrine, an elite, and the Moss Warden. Charms, petals, a daily seed, and browser-local unlocks. The fox has a procedural walk and run. Keyboard, mouse, and a standard gamepad.
- Feel numbers are placeholders in `src/game/tune.ts`. The write-up, including the research notes, is the pilot doc.
- `npm run build -- --base /<repo>/pilots/little-fox-diorama/` is how Pages should publish this branch. Vite's own `base` stays `./`, and the source does not hard-code root-absolute asset URLs.

Main's greybox is live at https://usr-frank.github.io/Untitled-Browser-Game/ (first green deploy 2026-11-30). This branch does not deploy by itself and does not merge to `main`.

## Next up

A person should play a run and say whether this direction is worth keeping. Don't treat the pilot as a spec decision. The open question in SPEC.md is the run shape. The gate to anything larger is still a human playtest of feel.

## Commands

```sh
npm install
npm run dev        # dev server
npm run build      # tsc --noEmit + vite build into dist/
npm run typecheck
```

Requires Node 20+.

## Repo conventions

- Shipped assets (glTF/GLB, audio) go in `public/`; source files (.blend etc.) in `assets-src/`.
- Commit messages: short imperative summary; prefix spec-only changes with `spec:`.
- Small, working commits to `main` are fine. Anything that changes the design, the stack or another person's area goes in a pull request so the owner can review.
- Make sure `npm run build` passes before pushing. Never commit `node_modules/`, `dist/` or `.claude/settings.local.json`.
- Update the "Current status" and "Next up" sections of this file when you finish a chunk of work, so the next agent can pick up where you left off.
