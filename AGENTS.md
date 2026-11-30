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

This branch (`pilot/glass-tide`) is **proposal pilot D**, not a locked direction. The playable slice and the write-up are in [docs/pilots/glass-tide.md](docs/pilots/glass-tide.md). three is pinned to 0.187.0, `npm run build` passes, and `package-lock.json` is in the repo. SPEC.md Phase 0 is still the team's prototype gate. This pilot does not replace that.

On `main`, GitHub Pages is live at https://usr-frank.github.io/Untitled-Browser-Game/ . The same workflow builds every remote `pilot/*` branch into `/pilots/<slug>/` and writes a `/pilots/` index. This branch is published at `/pilots/glass-tide/` when that job runs. A pilot that fails `npm run build` is skipped. The `github-pages` environment still deploys from `main` only.

## Next up

usr-frank reviews the pilot (and the other pilots on their own branches) and says what to keep. Don't promote Glass Tide into the spec unless a person asks. If someone continues this branch: play it on a machine with a real GPU so the WebGPU path can be compared with the WebGL2 fallback (`?webgl`). The Pages build passes `--base /Untitled-Browser-Game/pilots/glass-tide/` to `vite build`, so keep asset URLs relative.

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
