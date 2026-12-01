# Pilot E — Pixel Knight 2.5D (proposal)

**This is a proposal, not a decision.** It does not lock the art style, the camera, the stack, or the meta loop in SPEC.md. Numbers in `src/tune.ts` and `src/relics.ts` are placeholders.

## What makes these games replayable (2025–26 notes)

Short notes from the games Kyle named, for this proposal only.

- **Hades.** The run is a string of short rooms, and the interesting decision is the boon on the way out, not the map. The mirror is a few permanent numbers. Heat is opt-in risk. Duo boons are the thing you chase on the next run.
- **Dead Cells.** You pick a route, and cells only stick if you spend them before you die. The daily seed is a reason to come back on the same day as someone else.
- **Enter the Gungeon.** Clearing a room pays you. Chests can be mimics. A new gun changes what the next room feels like, so the build is the variety.
- **Vampire Survivors.** A level-up is never far away, the build snowballs, and meta unlocks the next toy. The hook is that the next choice is seconds away.
- **Death's Door and Tunic** are not roguelites. What is worth stealing is a telegraph you can read, and a room that asks one question. Not a 40-hour map.

The pattern this pilot copies: a run of about ten minutes, a shareable daily seed, one obvious meta currency, a build that changes the next room, and risk as a chest or an elite rather than a spreadsheet.

## three.js r187, for a 2.5D pixel look

`three` and `@types/three` stay on **0.187.0**. Imports are `three/webgpu` and `three/tsl` only.

- `WebGPURenderer` with `await renderer.init()`, and the automatic WebGL2 fallback. `?gl=1` sets `forceWebGL`. On WebGL2, TSL compute runs through transform feedback; on WebGPU it is a real compute pass.
- `RenderPipeline` (the r187 name). `pixelationPass`, then CRT nodes (`barrelUV`, `barrelMask`, `scanlines`, `vignette`) plus a hand-sampled horizontal bleed. `retroPass` is still avoided: it replaces materials and would drop the sprite graph.
- `bloom()` from `BloomNode.js`, added on the pixel texture after the barrel sample. Key **B** sets the amount to zero. Default is on, threshold high, so loot and magic bloom and the knight does not.
- Sprite lighting is in the billboard color node: a fake normal from the quad, yaw-rotated with the same yaw as `positionNode`, four point-light uniforms, a fill, and a rim from `cameraPosition`. An outline is four extra atlas taps. A dissolve uniform eats the alpha-test so the shadow shrinks on death. Hit flash is the same uniform as round 1.
- Particles: `instancedArray` storage buffers read as attributes, simulated on the CPU and re-uploaded each frame (a GPU compute kernel plus CPU burst writes used to overwrite each other; see the 2026-12-01 changelog row).
- Biome tint is a vec3 multiplied in every grade, so crypt / garden / forge shift the palette without rebuilding the pipeline. Two torch `PointLight`s per room cast shadows (256²). The sun shadow stays.

## The run

One room on screen. You enter at the south. Clearing it offers three relics and a fourth choice, "leave it" for a few embers. Six rooms, last one a boss. The sequence is picked from a few templates by a mulberry32 stream. Same seed, same rooms. **D** on the title starts the UTC daily seed. `?seed=<number>` starts that seed. A random run hashes the clock.

Room types: combat, puzzle (crate, east only, onto a plate), treasure (a chest; sometimes a slime is the chest), shop (embers, walk south to leave), elite (living armor), boss (armored beetle, and wisps under half health).

Foes, each with its own telegraph:

| Foe | Tell |
|---|---|
| Beetle | Red lane, then a charge. Contact only during the charge. |
| Goblin | Backs off and fires a shot after a short aim. |
| Slime | Hops onto a marked circle. The center is the danger. |
| Living armor | Slow ring that is safe up close, then a charge. |
| Willow wisp | Boss summon. Glows, and shoots. |
| Boss beetle | Charge, charge, slam. The slam ring is safe against the body. Under half health it calls two wisps. |

Relics write `feelBonus` in `src/tune.ts`. Named pairs: Cinder (edge + candle), Spite (glass + thorn), Dervish (shadow + dervish), Hoard (greed + magnet). Embers drop from kills and chests. About 40% of unspent embers bank on the summary, plus a win bonus. The purse is `localStorage` key `pixel-knight-meta-v1` (embers and four unlocks: purse, heart, roll, keen edge). Score is hits and kills times a combo multiplier, plus a room clear. **R** from the summary or from play starts another run.

## Controls

| Input | Action |
|---|---|
| WASD, arrows, left stick, d-pad | Move. |
| Mouse | Aim, if it moved recently. |
| Click, J, F, or gamepad A | Light swing. |
| Right click, K, or X | Spin. |
| Space, Shift, or B | Dodge. |
| 1–4, or d-pad | Relic choice. 4 leaves it. |
| E, Enter, or Y | Buy at a stall, or take the first relic card. |
| P | Picture: Pixel + CRT, Pixel, Clean. |
| B | Bloom on or off. |
| G | Softer shake. |
| R, or Start | New run. |
| D on the title | Daily seed. |

Gamepad buttons follow the standard mapping. This environment had no pad attached, so that path was not played.

## Where the new pieces live

| Piece | File |
|---|---|
| Seed, daily label, shuffle | `src/rng.ts` |
| Room plans and the greybox room | `src/rooms.ts` |
| Relics and the four named pairs | `src/relics.ts` |
| localStorage purse | `src/meta.ts` |
| Foes and telegraphs | `src/enemy.ts` |
| Compute particles | `src/particles.ts` |
| Sprite light, outline, dissolve | `src/billboard.ts` |
| Bloom, CRT, biome tint | `src/post.ts` |
| Run director, score, summary | `src/game.ts` |

## How this still answers the open questions

SPEC stays unlocked.

- **Sprites or models?** Still the sprite answer. They now take torch light, a rim, an outline, and a dissolve, and they still cast a shadow.
- **Art style?** Sprites in a 3D room, with a pixel grade and a per-biome tint. Clean (P twice) shows the scene without the grade.
- **Camera.** Same fixed angled perspective. Values in `src/tune.ts`.
- **World building.** Rooms are assembled in code from a seed, not from an editor.
- **Input.** Keyboard, mouse, and a standard gamepad.
- **Meta.** One browser purse. Not an account, not a server.

## Known limits

- Walk cycles are still a one-pixel leg shift. The library has one drawing per facing.
- The fake sprite normal is a lighting trick, not a painted normal map. Four lamps, then it clamps so a torch cannot blow the knight out.
- Bloom is mild. A lower threshold turned the knight into a blob on the WebGL2 fallback, so magic and loot carry the glow and the knight stays under the cutoff.
- The CRT barrel is still small. A strong barrel made the room unreadable.
- Particles were CPU-simulated from 2026-12-01; the earlier compute path is gone.
- This browser had no WebGPU adapter. The played path is the **WebGL2 fallback**. `?gl=1` also boots.
- Crates are one-axis puzzle pushes, not a physics solver.
- Audio is still synthesized. The pack has no audio.
- The bot that played an unassisted run died in room 3. Combat, a relic pick, a treasure chest (greed multiplied the embers), and the summary all happened. Shop and puzzle were cleared in an earlier pass of the same build. Elite and boss are in the generator; that unassisted run did not reach them.

## Play it

```sh
npm install
npm run dev
```

`npm run build` typechecks and writes `dist/`. The Pages job appends `--base` for `/pilots/pixel-knight/`. Asset URLs use `import.meta.env.BASE_URL` or a relative `./px/` path. The script tag is `./src/main.ts`.

In a dev build, `window.__pk.snap()` returns the run and `window.__pk.mend()` refills health. Both are stripped from the production bundle.
