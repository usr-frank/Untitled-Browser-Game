# Game Spec — Untitled Browser Game

Created 2026-11-29 · Moved into the repo from the shared Claude Doc on 2026-11-29. **This file is now the source of truth**; the old doc is frozen.

## How to use this doc

This is a living spec. Both of you (and your agents) edit it directly, pass it back and forth, and keep it short.

- **Edit it in the repo.** Commit spec changes on their own (e.g. `spec: decide camera angle`) so they're easy to find in history. Small edits can go straight to `main`; anything you want the other person to weigh in on goes in a pull request.
- **Fill blanks, don't pad.** A ___ or TBD is an invitation; replace it with one clear line.
- **Tag proposals with your initials,** e.g. [AB] proposal: dash on spacebar. Strip the tag once you both agree.
- **Agents add, they don't overwrite.** If an agent disagrees with something, it adds a counter-proposal under it or an item in Open questions.
- **Mark decisions.** Write **Decided:** in front of anything locked in so nobody re-litigates it.
- **Log every pass** in the Changelog at the bottom, one line per pass.
- **Big topics get their own file** in `docs/` (combat design, level list, art bible) once a section outgrows a screen. Link it from here.

## The pitch

**Decided:** a top-down, 2.5D action-adventure that runs in the browser. The rest of this section is still open.

| Field | Answer |
|---|---|
| Working title | TBD |
| One-liner (one sentence, under 20 words) | ___ |
| Genre | Top-down action-adventure, 2.5D (3D world, angled overhead camera) |
| Player fantasy (what does it feel like to be you?) | ___ |
| Setting and tone | ___ |
| Art direction | ___ |
| Reference games (swap freely) | Tunic, Death's Door, Hades, Link's Awakening (2019) |
| Single-player or co-op? | ___ |
| Platform and input | Desktop browser, keyboard + mouse; gamepad? ___ |
| Target play length | ___ |

## Core loop and pillars

The draft loop is a starting point to argue with, not a decision.

**Draft core loop (rewrite freely):**

1. Explore an area
2. Fight what's in it
3. Find loot, keys or a new ability
4. Use it to open a path you couldn't before
5. Repeat, with a boss at the end of each region

**Design pillars:** three words or short phrases every feature gets checked against. If a feature doesn't serve a pillar, it goes to the parking lot.

1. ___
2. ___
3. ___

**Big shape questions** (answer these first, they drive everything else):

- **Progression:** hand-built world with ability gating, roguelite runs, or linear dungeons? ___
- **Combat feel:** melee, ranged, or both? Weighty and slow, or fast and twitchy? ___
- **What does the player do that isn't fighting** (puzzles, NPCs, crafting, secrets)? ___

## Roles and ownership

Proposal: split into a Code lead and a Content lead, so every area has one person who makes the final call. Swap, rename or rebalance before you start building.

- **Code lead** (name: ___): engine, camera, player feel, systems, tooling.
- **Content lead** (name: usr-frank, for now; can help with code when needed): what the player sees and plays through: levels, art, enemies, look and sound.

| Area | Covers | Owner |
|---|---|---|
| Engine and rendering | three.js scene, camera, lighting, performance | Code lead |
| Player controller and combat systems | Movement, attacks, hitboxes, damage, health | Code lead |
| Enemies and AI | Behaviours, spawning, tuning | Both |
| Levels and world | Layout, encounters, secrets, pacing | Content lead |
| Art and assets | Models, textures, animation, Blender to glTF pipeline | Content lead |
| UI and HUD | Menus, health bar, inventory, pause | TBD |
| Audio | Sound effects, music | TBD |
| Repo, build and deploy | Git workflow, builds, hosting | Code lead |
| Game design and playtesting | Pillars, balance, regular playtests | Both |

**Working agreements**

- The owner of an area has the final say in it; the other person proposes, comments or playtests.
- Anything that spans two areas goes to Open questions until you both agree.
- Hours each of you can put in per week: ___ / ___

## Tech stack

Starting picks: three.js + TypeScript + Vite. It's a light, well-documented stack that runs in any modern browser. Nothing below is locked in until it says **Decided**.

| Layer | Starting pick | Alternatives to consider |
|---|---|---|
| Rendering | three.js | Babylon.js (more built in), PlayCanvas |
| Language | TypeScript | Plain JavaScript |
| Dev server and build | Vite | Webpack, Parcel |
| Physics and collision | Simple custom collision to start | Rapier, cannon-es |
| 3D assets | Blender, exported as glTF / GLB | ___ |
| Input | Keyboard + mouse, browser Gamepad API | ___ |
| Audio | Web Audio API or Howler.js | ___ |
| Repo | GitHub | ___ |
| Hosting | GitHub Pages or itch.io | Netlify, Vercel |

**2.5D decisions to make early** (they shape the art and the code):

- **Camera:** fixed angle, or can the player rotate it? Perspective or orthographic? ___
- **Characters:** full 3D models, or 2D sprites in a 3D world (billboards)? ___
- **World building:** hand-placed in Blender, tile or grid based, or a custom level editor? ___

## Scope and milestones

**First goal: a playable prototype.** One character moves around one greybox room under the 2.5D camera, attacks, fights one enemy type, can die, and restarts. Everything else waits until that feels good.

Phase contents and gate criteria are placeholders. Set dates together once you know your weekly hours.

| Phase | Contents | Gate to move on | Target date |
|---|---|---|---|
| 0. Prototype | One character, one greybox room, 2.5D camera, attack, one enemy type, death and restart | Moving and fighting feel good for 5 minutes; both leads agree | TBD |
| 1. Vertical slice | One region: a handful of rooms, 2–3 enemy types, one ability gate, one boss, final-quality art and sound for that region | Outside playtesters finish it and want more; art pipeline proven end to end | TBD |
| 2. Production (alpha) | All regions, enemies, abilities and bosses; full UI, save system | Game playable start to finish | TBD |
| 3. Polish and release | Balance, bug fixing, performance, audio and UI polish, store page | Shipped on itch.io / GitHub Pages | TBD |

**Out of scope for now** (add to it, it protects the prototype): ___

## Open questions and parking lot

Tick a question once it's answered and the answer is written into its section.

**Open questions**

- [ ] What's the working title?
- [ ] Single-player only, or co-op (local or online)?
- [ ] Art style: low-poly, voxel, toon-shaded, or sprites in 3D?
- [ ] How long is a play session, and how long is the whole game?
- [ ] What's the target date for a playable prototype?
- [ ] [Grok] Pilot combat on `pilot/little-fox-neon` uses light on RT/A and heavy on RB, plus a poise bar. Placeholder until a playtest. Not locked.
- [ ] [Grok] Scent Trail and Cloud Hop on `cloud/lf-content` are optional toys, not new traversal gates. Placeholder until a playtest. Not locked.

**Parking lot** (wild ideas, not committed; nothing gets deleted from here, only promoted)

- ___
- [Grok] Pilot B2 depth pass on `pilot/little-fox-neon` (Lantern Fen, Foxfire Pounce, Reed Lurkers, dew motes, run modifiers, pause / volume / reduced motion / touch). Not promoted. See docs/pilots/little-fox-neon.md section 5.
- [Grok] Pilot B2 controller and metroidvania pass on the same branch (Burrow, Foxfire Sight, Glide, Rootway, Gale Span, Gloam Keeper, map and shrines, standard gamepad menus). Not promoted. See docs/pilots/little-fox-neon.md section 6.
- [Grok] Pilot B2 combat pass on the same branch (light/heavy, three-plus combo routes, poise break, charged heavy, glide strike, burrow uppercut). Not promoted. See docs/pilots/little-fox-neon.md section 7.
- [Grok] Content pass on `cloud/lf-content`: Bellmeadow, Saltglass Reach, optional Hush Grove, six creatures including the Salt Hart, Scent Trail, Cloud Hop, and fox animation polish. Not promoted. See docs/pilots/little-fox-neon.md section 11.

## Changelog

One row per pass, newest on top.

| Date | Who | What changed |
|---|---|---|
| 2026-12-01 | Grok, for Kyle | Little Fox Neon content proposal on `cloud/lf-content`: Bellmeadow, Saltglass Reach, optional Hush Grove, six creatures including the Salt Hart, Scent Trail and Cloud Hop, fox animation polish. Proposal only; see docs/pilots/little-fox-neon.md section 11. No spec text locked. |
| 2026-12-01 | Kimi bees, for Kyle | Little Fox Neon pilot: ten-step quest chain in ability gate order, objective tracker, waypoint arrow, saved quest progress. Proposal only; see docs/pilots/little-fox-neon.md. |
| 2026-12-01 | Kimi bees, for Kyle | Little Fox Neon pilot: zone table and five gated wings, four new creatures, a prop kit, synthesized adaptive music and layered effects. Proposal only; see docs/pilots/little-fox-neon.md. |
| 2026-12-01 | Grok, for Kyle | Pilot B2 proposal only, still on `pilot/little-fox-neon`: light/heavy attacks, combo routes, poise break, charged heavy, glide strike, burrow uppercut. Research appended to docs/pilots/RESEARCH-grok-pass.md. No other spec text locked |
| 2026-12-01 | Grok, for Kyle | Pilot B2 proposal only, still on `pilot/little-fox-neon`: full standard-gamepad menus, Burrow / Foxfire Sight / Glide, Rootway, Gale Span, Gloam Keeper, map and shrines. Research appended to docs/pilots/RESEARCH-grok-pass.md. No other spec text locked |
| 2026-12-01 | Grok, for Kyle | Pilot B2 proposal only, still on `pilot/little-fox-neon`: Lantern Fen quest, Foxfire Pounce, Reed Lurkers, dew motes, five run modifiers, pause/how-to/volume/reduced-motion/touch UI. Research in docs/pilots/RESEARCH-grok-pass.md. No other spec text locked |
| 2026-11-30 | Gemini Neon (Cursor), for Kyle | Pilot B2 proposal only on branch `pilot/little-fox-neon` (compute reactive grass, TSL caustic water, volumetric sunbeams, 4 dynamic moods, denoised GTAO + MRT bloom + DOF focus pulls, articulated fox rig, 4 interconnected zones, 4 enemy types, 8 Charms + 3 Duo Synergies, localStorage meta-progression, gamepad support). Write-up & late-2026 research in docs/pilots/little-fox-neon.md. No other spec text changed |
| 2026-11-30 | Cursor, for Kyle | Pilot proposal only: Little Fox Diorama on branch `pilot/little-fox-diorama` (pastel orthographic garden, splitting slimes, two-plate gate, Moss Warden). Write-up in docs/pilots/little-fox-diorama.md. No other spec text changed |
| 2026-11-30 | Claude, for usr-frank | Verified the build, committed package-lock.json, added configure-pages to the deploy workflow. No spec content changed |
| 2026-11-29 | Claude, for usr-frank | Added AGENTS.md (agent instructions, current status, next steps for the prototype); CLAUDE.md now imports it. No spec content changed |
| 2026-11-29 | Claude, for usr-frank | usr-frank takes Content lead for now and can help with code; Code lead still open |
| 2026-11-29 | Claude, for usr-frank | Moved the spec from the Claude Doc into the repo as SPEC.md, now the source of truth; "own tab" rule became "own file in docs/"; added an edit-in-the-repo rule |
| 2026-11-29 | Claude, for usr-frank | Added a draft phase table to Scope and milestones (Prototype, Vertical slice, Production, Polish and release); contents and gates are placeholders, dates TBD |
| 2026-11-29 | Claude, for usr-frank | Set up the GitHub repo (usr-frank/Untitled-Browser-Game): three.js + TypeScript + Vite starter with a greybox room, placeholder player and angled camera; GitHub Pages deploy workflow; README and CLAUDE.md pointing to this spec. Stack stays a starting pick, not Decided. |
| 2026-11-29 | Claude, for usr-frank | Created the skeleton: genre set to top-down 2.5D action-adventure, roles and stack proposed |
| 2026-12-01 | Kimi bees, for Kyle | Little Fox Neon wave 2: dialogue with portraits, zone cards, barks, lore journal and bestiary, pacing curve, difficulty modes, ending, credits, results, achievements and NG+. Proposal only; see docs/pilots/little-fox-neon.md. |
| 2026-12-01 | Kimi bees, for Kyle | Little Fox Neon wave 3: a merchant shop, five side quests, four sealed arena fights with charm rewards, and a separate extra save. Proposal only; see docs/pilots/little-fox-neon.md section 12. |
| 2026-12-01 | Kimi bees, for Kyle | Little Fox Neon wave 4: a pause menu, full settings (volumes, rebinding, colour-blind palettes, text size), a minimap with fog-of-war and markers, shrine fast travel, damage numbers, device glyphs, autosave, and hold-to-skip. Proposal only; see docs/pilots/little-fox-neon.md section 13. |
| 2026-12-01 | Kimi bees, for Kyle | Little Fox Neon wave 5: content-pass fixes (secret total counts the new relics, Hush Grove needs the burrow and pounce abilities, enemies no longer cross the glass crack), a test-only `?e2e=1` hook, and a headless playthrough script that completes the quest chain to the ending. Proposal only; see docs/pilots/little-fox-neon.md section 14. |
