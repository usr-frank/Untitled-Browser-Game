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

`main` currently contains **Pilot E, Pixel Knight 2.5D**, merged as a proposal (PR #3). The old Phase 0 greybox is no longer on `main`. Read [docs/pilots/pixel-knight.md](docs/pilots/pixel-knight.md). Whether Pilot E becomes the real baseline is an **open question** in SPEC.md; nothing in SPEC.md is locked by it except the changelog rows that point at it. Don't treat pixel sprites, the roguelite run or the CRT look as decided.

`main` is live at https://usr-frank.github.io/Untitled-Browser-Game/ . The Pages workflow also builds every remote `pilot/*` branch into `/pilots/<slug>/` on a push to `main`, `workflow_dispatch`, or every 6 hours. A pilot that fails `npm run build` is skipped. Stay subpath-safe: Vite `base` is overridden with `--base`, and asset URLs go through `import.meta.env.BASE_URL` or relative paths. Known risk: the build job runs code from every pilot branch while the workflow-level token has Pages and OIDC write rights. A fix (read-only build job, `npm ci --ignore-scripts` for pilots, deploy-only rights) is written but needs a push with `workflow` scope; see the open review notes.

What `main` has:
- three.js pinned to 0.187.0 (`three/webgpu` + TSL, WebGPU with a WebGL2 fallback). `npm run build` passes.
- Seeded six-room run: combat, puzzle, treasure, shop, elite, boss; relics with a few named pairs; embers and a `localStorage` purse; score and a run summary. Sprites take torch light, an outline, and a dissolve. Bloom has a toggle. Sparks are simulated on the CPU (one source of truth) and uploaded each frame.
- Rooms and enemies free their geometry and materials when removed (`src/dispose.ts`). Textures are shared and never disposed. Time-based visuals use the real frame delta, gameplay uses the fixed step.

## Next up

A human playtest is the gate, especially elite and boss feel, relic numbers, and whether the CRT grade should stay this mild. Do not decide the team's stack or art style on the team's behalf. The pilots on other `pilot/*` branches (A–D) are alternatives; the owner picks. Known open issues from the 2026-12-01 review: build rooms lazily and share geometry/materials, guard `localStorage` writes, shop buys more than one item per press, the Magnet Ring relic has no effect, point-light shadows are costly.

Modules live under `src/` (`game.ts`, `rooms.ts`, `player.ts`, `enemy.ts`, `relics.ts`, `billboard.ts`, `post.ts`, `particles.ts`, and the rest). Keep new work in modules.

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
