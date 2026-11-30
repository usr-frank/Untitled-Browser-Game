# Pilot B — Little Fox Diorama

**Proposal, not a decision.** This branch is one direction for usr-frank to look at. It does not lock the camera, the art style, the combat, or the stack. Those stay open in [SPEC.md](../../SPEC.md) until both leads say otherwise.

## Pitch

A bright, Tunic-like pastel garden, seen as a miniature on a table. You are a little fox with a short sword. A run is a short chain of diorama rooms: a clearing, then a shuffled sun-court, a skippable nook, and a petal shrine, then an elite room, then the Moss Warden. Death banks part of what you earned and starts another path immediately. Today's seed is the same garden for everyone.

Working fantasy, still a placeholder: you are small, the garden is a model, and the fights are readable from above.

## What this pass borrowed

Short notes from a look at cozy-but-crunchy action games and at three.js r187. These are offers for this pilot, not spec locks.

**Runs.** Hades keeps a run as a readable chain: you can see the next reward before you commit, tells come out early, and death returns you somewhere that keeps a currency and a little progress. "Roguelike and Roguelite Design: Runs, Variety, and Death as a Teacher" (GameDesign.gg) puts that on a permanence axis: death can reset the run and still bank a currency, and the variety that matters is the seed times the build, not a longer content list. Vivien Moll's "Making better progression systems" (2025) uses Cult of the Lamb the same way: a short trip out, something banked into a place you come back to, and the break between runs as part of the loop. A new run here should feel different because of the seed, the charms, and one or two synergies.

**Secrets and the manual.** Tunic and Death's Door stay readable in one screen, and a page you can miss is part of the pleasure. Hollow Knight puts the good secrets off the critical path. You can finish without them. Here the nook holds a page and a blossom. The north door is already open. The page is kept in this browser. It is not a key.

**Juice.** The crunch is the telegraph, the hitstop, the split, and the charm that changes the next room. The cozy part is the miniature, the pastel, and the fact that a failed run still kept something.

Applied here, as placeholders in `src/game/tune.ts` and `src/game/charms.ts`:

- Six rooms. Combat, then puzzle / secret / shop in an order the seed shuffles, then an elite, then the warden.
- The daily seed is the date (`YYYYMMDD`). Any other path is a random seed. The end card can replay that same seed.
- One charm offer after a combat, puzzle, or elite clear, picked from three you do not already carry. The shrine sells one for petals earned this run.
- Two named pairs: Ember + Spark is Wildfire (a pop also burns). Momentum + Petal is Petal tempo (kills are worth more score).
- Petals bank in full on a win and half (rounded up) on a death, in `localStorage` under `little-fox-meta-v1`. Twelve petals keep a heart. Eight wake you with Ember. Found page ids and a best score live there too.
- Score counts hits, the combo, a clear, a hidden page, and the warden. R starts a new seed immediately.

**three.js r187, for the tilt-shift look.** The renderer is `WebGPURenderer` from `three/webgpu`, with TSL from `three/tsl`. `?webgl` forces the WebGL2 fallback. Post goes through `RenderPipeline`.

- Tilt-shift DOF still rebuilds view Z with `orthographicDepthToViewZ`, because `PassNode.getViewZNode()` assumes a perspective depth buffer. On the warden's wake-up the focus distance and the bokeh widen, then ease back. That is the focus pull.
- GTAO stays half resolution (`resolutionScale` 0.5) with temporal filtering off. r187's `denoise()` builds its own noise and takes the camera, and that path wants the inverse projection, which fights this orthographic camera. The grain fix is a separable `gaussianBlur` (horizontal, then vertical) on the AO, mixed out entirely on the lite quality.
- `bloom(color, strength, radius, threshold)` from `BloomNode.js` adds the bright parts of the scene back on. Sun-stones, the shrine, and hit flashes are the things meant to glow. Lite skips bloom, AO, and DOF and keeps the scene plus the ink outline.
- Rain and fireflies are `Points` with a TSL `positionNode`, so both backends draw them. A day, gold hour, night, or rain is chosen from the seed: a TSL sky dome, exponential fog, and the fill lights.
- Grass wind and the pond read a fox-position uniform, so tufts bend and the water ripples when you stand close.
- Impact motes on WebGPU are a storage buffer stepped with `compute()`. WebGL2 keeps the CPU spark pool. Compute starts on only when the backend is WebGPU and quality is pretty. Quality is the Q key, or the button on the title card, and it is remembered as `little-fox-quality`.

The three.js TSL docs and the r187 addon nodes (`BloomNode.js`, `GTAONode.js`, `GaussianBlurNode.js`, `DepthOfFieldNode.js`) are the references for the post stack.

## Controls

| Input | Action |
|---|---|
| WASD, arrows, left stick, d-pad | Move. W is north, up the screen |
| Mouse | Aim the sword |
| Left click, J, or the south gamepad button | Three-hit melee. A press in the last third of a swing queues the next hit |
| Space, Shift, K, or the east button | Dodge roll, about 0.3s, with i-frames at the start |
| Right click, the west button, or a shoulder | Block. Frontal hits are turned |
| E or F, or the north button | Buy the shrine stone you are standing on |
| R, or the view button | A new seed, immediately |
| Q | Pretty or lite quality |
| V | Soften screen shake |
| Enter, or the start button | Leave the title card on today's seed |

Attacks and dodges buffer for about 140ms. Hitstop freezes the simulation, not the drawing. The fox has a procedural walk and a faster run, driven by how hard it is moving.

## The run

| Room | What it asks |
|---|---|
| The Clearing | A splitting slime and a wisp. The wisp draws a ring, then pulses. Clear it and pick a charm |
| Sun Court | Two sun-stones that stay down, and one small slime. Both stones and a quiet court open the north bars |
| The Nook | The door is already open. A page and a blossom sit off the path. A wisp may be standing near the page |
| Petal Shrine | Three stones. Press E to buy one with petals from this run. The door is open |
| Amber Court | A beetle that paints a lane and then charges, plus a wisp |
| The Warden | The Moss Warden. A slam circle, a charge lane, and two small slimes at half health. Downing it ends the run |

Enemies telegraph before they commit. A hit flashes and shrinks them out. Slimes still split until the smallest ones.

Charms, placeholders:

| Charm | Effect |
|---|---|
| Ember | The hit burns for one extra tick |
| Glass Heart | One more heart, and you move a little slower |
| Spark | A normal foe pops whoever is standing close |
| Momentum | From a combo of 6, swings hit harder |
| Petal | Kills drop extra petals |

## three.js r187 — what is used, and where

Pinned to `three@0.187.0` and `@types/three@0.187.0`. Imports are `three/webgpu` and `three/tsl`, plus the addon post nodes. Vite `build.target` is `esnext`. `base` is `./`, so a Pages build can pass `--base /Untitled-Browser-Game/pilots/little-fox-diorama/` and the script stays `./src/main.ts`. No root-absolute asset URLs.

| Feature | Where |
|---|---|
| `WebGPURenderer`, `await renderer.init()`, `?webgl` forces WebGL2 | `src/main.ts`. The corner badge says the backend and pretty or lite |
| `RenderPipeline` | `src/render/pipeline.ts`. Pretty and lite are two output nodes. Lite does not reference AO, bloom, or DOF |
| Orthographic camera, damped follow | `src/game/cameraRig.ts` |
| Outline | `outline()` on the fox, foes, bars, plates, pages, and shrine stones |
| Tilt-shift DOF and the warden focus pull | `dof()` plus `orthographicDepthToViewZ`. The pull is a temporary focus and bokeh offset in `src/game/game.ts` |
| Half-res GTAO, then gaussian blur | `ao()` and `gaussianBlur()` in `src/render/pipeline.ts` |
| Bloom | `bloom()` on the scene color, added back before DOF. Off on lite |
| Sky, fog, rain, fireflies | `src/render/weather.ts` |
| Grass bend and pond ripple | `foxXZ` in `src/render/materials.ts` |
| WebGPU impact compute | `src/render/impacts.ts`. Absent on WebGL2 |
| Seeded rooms | `src/game/run.ts`, `src/game/diorama.ts` |
| Charms, petals, meta | `src/game/charms.ts`, `src/game/meta.ts` |

Shadows are one directional light, map size 2048, bounds following the camera. The shadow type is left at the renderer default. Pixel ratio is capped at 1.75.

## How this answers the open questions

These are offers, not answers. The questions in SPEC.md stay open. One new question is filed there for the run shape.

| Open question | What this pilot tries |
|---|---|
| Working title | "Little Fox Diorama" as a direction name |
| Single-player or co-op | Single-player |
| Art style | Illustrated pastel, orthographic, ink outlines, miniature depth of field |
| How long is a session | One run is a handful of rooms. It says nothing about the whole game |
| Camera | Fixed angle, orthographic, no player-controlled rotate |
| Characters | Procedural meshes. The fox has a walk and a run. No authored skeleton |
| World building | Seeded rooms built in code, one diorama at a time |
| Combat feel | Melee, a roll, a block, tells you can read |
| Besides fighting | Sun-stones, a hidden page, a shrine, charms |
| Stack | three.js r187 WebGPU and TSL, with a WebGL2 fallback. Still a starting pick |

## What was played

On the WebGL2 fallback (`?webgl`), SwiftShader, about 20 fps at 960×600. Today's seed `20261130` is a night garden. One run walked all six rooms: the clearing (slime telegraph, wisp ring, slime split), a Spark offer, the shrine (bought Glass Heart, hearts went to six, petals spent), the sun court (both stones, then Momentum), the nook (pond, the west side, the door already open), Amber Court (the beetle and a wisp), and the Moss Warden, who woke with the slam ring up. The fox died there at one heart. Score 815, two petals kept, seed shown on the card. Same seed put a full fox back in the clearing. Charms carried into the warden were Spark, Glass Heart, Momentum, and Ember, so that run had the Wildfire pair. No page-error or shader error in the console.

Pretty quality on the same WebGL2 path drew the night clearing with the tilt-shift falloff and the fireflies, and a separate rainy seed drew streaks in the fog. Lite was the path for the long run, so the warden focus pull (pretty-only bokeh) was not the look on that fight. WebGPU compute impacts were not exercised: this machine's software WebGPU path has lost the device before, and these passes used `?webgl`. No gamepad was plugged in. The button map is in `src/input.ts`.

A played wisp read as a blown-out white ball. It is a lilac body now, so the ring stays the tell. Rain fog was thick enough to wash the room out; the density is back in line with the clear-day fog.

## Known limits

- Art is procedural. Kyle's assetrizz (MIT) was not copied into this pass, so the repo stays small. See [CREDITS.md](../../CREDITS.md).
- The fox's legs are a procedural swing, not a skinned clip.
- GTAO is blurred rather than denoised, for the orthographic camera. It can still read soft.
- Bloom is a threshold on the whole scene, not a separate emissive mask. Bright stones glow. So can a very bright hit flash.
- Compute impacts run only on a working WebGPU device with pretty quality. This environment's software WebGPU path has lost the device before, so playtests here use `?webgl`.
- Block is a cone in front of the fox.
- Audio is oscillators, not recorded Foley.
- Meta is `localStorage` in this browser only. There is no account.
- Feel numbers are placeholders.

## Layout

```
src/main.ts                 renderer boot, quality, backend badge
src/input.ts                keyboard, mouse, standard gamepad
src/render/materials.ts     toon, wind, grass bend, water ripple
src/render/pipeline.ts      GTAO blur, bloom, DOF, outline, FXAA, lite path
src/render/weather.ts       sky, fog, rain, fireflies
src/render/impacts.ts       WebGPU compute motes
src/game/game.ts            the run loop, score, offers, summary
src/game/run.ts             seed, daily seed, room order
src/game/diorama.ts         one room
src/game/player.ts          combo, dodge, block, walk cycle
src/game/enemies.ts         slimes, beetle, wisp, Moss Warden
src/game/charms.ts          offers and the two synergies
src/game/meta.ts            localStorage petals, pages, unlocks
src/game/tune.ts            placeholder feel numbers
```

`src/game/world.ts` is the first single-garden layout. The run does not load it.
