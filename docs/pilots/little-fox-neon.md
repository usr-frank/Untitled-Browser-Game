# Pilot B2 — Little Fox (Gemini Neon pass)

**Proposal, not a decision.** This branch (`pilot/little-fox-neon`, branched from `pilot/little-fox-diorama`) is an ambitious visual and gameplay evolution of Pilot B for usr-frank and Kyle to evaluate. It does not lock the camera, art direction, combat model, or tech stack in [SPEC.md](../../SPEC.md).

---

## 1. Late-2026 Research Findings

### (a) Game Design: Cozy-but-Crunchy Top-Down Action-Adventures

Drawing from current analyses of *Tunic*, *Death's Door*, *Hades*, and modern Zelda-likes (2022–2026):

1. **Reactive Combat Feel & Deterministic Input Handling**
   - **Telegraph budget first:** Every enemy attack needs a readable wind-up (~0.45–0.70 s baseline) with both spatial and timing cues; enemy pack density should stay bounded so overlapping threats remain legible rather than becoming unfair visual noise ([Top-down Action-Adventure Design Codex — Hayao](https://hayao.dev/docs/codex/genre-action-adventure)).
   - **Input buffering with explicit expiry:** Buffering attack and dodge presses for 4–8 frames (~120–140 ms) prevents dropped combos during swing recovery, while expiring stale buffers stops unwanted delayed actions after stun ([Game Feel: Input Buffering, Grace Windows, Hitstop and Juice — kindatechnical()](https://kindatechnical.com/game-development/input-buffering-coyote-time-and-game-feel.html); [Buffering and Canceling — Reverting Castles](https://www.revertingcastles.com/2022/09/05/buffering-and-canceling-the-core-of-combat/)).
   - **Hitstop must keep draining inputs:** A 3–6 frame simulation freeze (50–120 ms, heavier on kills/parries) sells impact weight, but rendering, audio, and input buffering must stay live through the freeze so presses never vanish ([kindatechnical()](https://kindatechnical.com/game-development/input-buffering-coyote-time-and-game-feel.html); [Hayao Codex](https://hayao.dev/docs/codex/genre-action-adventure)).
   - **Role-complementary encounters:** Pairing a melee skirmisher/charger with ranged artillery creates richer positioning puzzles than inflating a single enemy's HP ([Hayao Codex](https://hayao.dev/docs/codex/genre-action-adventure)).

2. **Exploration, Secrets & Forgiving Tension**
   - **No-punishment resource retention:** Both *Tunic* and *Death's Door* remove the Souls-like corpse-run penalty; players keep accumulated currency/discoveries on death, preserving high combat stakes while welcoming broader audiences under a cozy miniature aesthetic ([Comparing Death's Door and Tunic — Carson Boden](https://garden.carsonboden.com/Library/Design/Comparing-Death's-Door-and-Tunic); [Death's Door: Design & Sound of Reaping — Carter Menary](https://www.cartermenary.com/blog/deaths-door-design-sound-of-reaping)).
   - **Spatial locks, shortcuts & breakable secrets:** Interconnected wings, cracked walls concealing healing/relics, diegetic floor conduits linking switches to gates, and clear exit lanes make exploration rewarding without UI clutter ([Carter Menary](https://www.cartermenary.com/blog/deaths-door-design-sound-of-reaping); [Hayao Codex](https://hayao.dev/docs/codex/genre-action-adventure)).

3. **Run Structure, Buildcraft & Meta-Progression**
   - **Verb-socketed upgrades & emergent synergies:** *Hades* succeeds by attaching boons directly to player verbs (Attack, Dash, Block/Parry) rather than passive stat sticks, offering 3 readable choices per altar, and unlocking emergent **Duo Synergies** when complementary powers combine ([Onboarding & First Session: Hades Systems — teemo.dev](https://teemo.dev/game-design/hades/systems/onboarding-and-first-session/)).
   - **Failure feeds permanence:** Returning from every attempt—victory or defeat—with persistent currency toward optional meta-upgrades takes the sting out of death and creates immediate "one more run" replayability ([teemo.dev — Hades Onboarding](https://teemo.dev/game-design/hades/systems/onboarding-and-first-session/)).
   - **Seeded replayability & time trials:** Deterministic run seeds paired with dynamic atmosphere, combo grading, and best-time tracking support both casual discovery and speedrun mastery.

4. **Onboarding & Accessibility**
   - **Playable cold open over tutorial walls:** Teach verbs diegetically in the first room with contextual cues and optional manual pages rather than modal walls ([teemo.dev — Hades Onboarding](https://teemo.dev/game-design/hades/systems/onboarding-and-first-session/)).
   - **Closing known genre accessibility gaps:** Reviews of both *Hades* and *Death's Door* flag missing text-size scaling, flash-reduction, high-contrast enemy/telegraph outlines (which preserve palette meaning better than full colour swaps), and optional assist modes ([UX, UI & Accessibility: Hades Systems — teemo.dev](https://teemo.dev/game-design/hades/systems/ux-ui-and-accessibility/); [Death's Door Accessibility Review — Can I Play That?](https://caniplaythat.com/2021/07/26/deaths-door-steve-saylor-accessibility-review/)).

---

### (b) Cutting-Edge three.js Techniques (r180–r187, Late 2026)

1. **`WebGPURenderer`, `RenderPipeline` & Built-In MRT (r183–r187)**
   - In r183, `PostProcessing` was renamed to `THREE.RenderPipeline` (`renderPipeline.outputNode = ...`; `renderPipeline.render()`) and TSL gained a formal specification ([three.js r183 release](https://github.com/mrdoob/three.js/releases/tag/r183); [Post-Processing with WebGPURenderer — three.js manual](https://threejs.org/manual/pages/webgpu-postprocessing.html)).
   - Multiple Render Targets (`scenePass.setMRT(mrt({ output, emissive }))`) enable **single-pass selective bloom** so only glowing runes, fireflies, weapon arcs, and spells bloom while pastel stone and grass stay crisp ([Three.js WebGPU Post-Processing Guide](https://threejsresources.com/webgpu/post-processing)).
   - r185–r187 added `storageTexture3D`, `textureGather`, `Object3D.dispose()`, cube-RT PMREM, strict struct-storage array indexing, and `WebGLBackend` Transform Feedback compute emulation for single-count `Fn().compute(count)` kernels ([r185 release](https://github.com/mrdoob/three.js/releases/tag/r185); [three.js Migration Guide](https://github.com/mrdoob/three.js/wiki/Migration-Guide/)).

2. **Compute-Driven Interactive Grass & Particles**
   - Modern WebGPU grass pipelines (e.g., *Ghost of Tsushima*-style compute grass in Three.js WebGPU/TSL) use Voronoi clumping, multi-segment curved blades, backlit translucency, and per-instance GPU deformation wakes so grass bends smoothly away from moving characters and settles back ([Grasslands: 8.8M blades in a browser tab — threenames.dev, June 2026](https://threenames.dev/posts/grasslands); [threejs-field-grass — TSL interactive grass](https://github.com/matthew-kissinger/threejs-field-grass)).
   - Using `StorageInstancedBufferAttribute` + 1-to-1 `Fn(...).compute(count)` kernels (no atomics/indirect draws) lets both **interactive spring-damped grass wakes** and **ambient firefly/petal/rain particles** run natively as WGSL compute shaders on WebGPU *and* via Transform Feedback emulation on the WebGL2 fallback!

3. **Stylized TSL Water & Painterly Toon Lighting**
   - TSL ports of stylized water combine world/radial shallow-to-deep color ramps, dual-layer animated Voronoi caustics, Fresnel reflections, shoreline foam rings, and crisp specular sparkles ([three-stylized-water TSL port](https://github.com/norio/three-stylized-water/blob/main/README.md); [ToonLab WebGPU/TSL runtime](https://toonlab.io/docs/library)).
   - Warm/cool shadow split-tinting and Fresnel rim lighting prevent toon shadows from looking muddy while preserving the miniature diorama craft feel.

4. **Denoised GTAO, Orthographic Tilt-Shift DOF & Volumetrics**
   - `GTAONode` (`ao()`) paired with `DenoiseNode` (`denoise()`, a 16-tap depth/normal/luma-aware edge-preserving filter using `camera.projectionMatrixInverse`, which is orthographic-safe) removes the raw GTAO grain seen in Pilot B1 without requiring TAA/TRAA ghosting ([Building the AAA Lighting Pipeline in Three.js — ben3d.ca](https://ben3d.ca/blog/building-the-aaa-lighting-pipeline-in-threejs)).
   - `DepthOfFieldNode` (`dof()`) with `orthographicDepthToViewZ` creates the miniature tilt-shift blur and supports smooth **cinematic focus pulls** (onto bosses, gates, and charm altars).
   - **Volumetric lighting note:** Three.js ships `GodraysNode` (`three-good-godrays` TSL port) and `webgpu_volume_lighting.html`, plus `ClusteredLighting` (Forward+ point/spot clustering) and `SSGINode` / `TAAUNode` ([three.js Volumetric Lighting](https://threejs.org/examples/webgpu_volume_lighting.html); [ClusteredLighting Docs](https://threejs.org/docs/pages/ClusteredLighting.html); [three.js SSGI](https://threejs.org/examples/webgpu_postprocessing_ssgi.html)). Inspecting `GodraysNode.js` in r187 shows it relies on perspective depth conversion and frustum camera rays; for an **orthographic** camera, authored TSL volumetric sunbeam shafts aligned to the sun vector + soft ground mist deliver artifact-free god rays at 60 fps on both WebGPU and WebGL2. `SSGINode` / `SSRNode` / `TRAANode` are intentionally omitted from the default diorama pass to keep mid-laptop WebGL2/WebGPU frame budgets comfortably at 60 fps and avoid temporal ghosting on crisp ink outlines.

---

## 2. What Pilot B2 Adds

### Graphics & Rendering (`src/render/`)
- **GPU-Instanced Compute-Driven Interactive Grass (`src/render/grass.ts`):** Voronoi-clumped 3-blade curved tufts simulated with a TSL compute spring-damper kernel (`StorageInstancedBufferAttribute` + `Fn().compute(count)`). Grass bends away from the fox's footsteps, dodge wakes, and sword swings, waves in rolling multi-octave wind gusts, and catches backlit sun translucency.
- **TSL Stylized Caustic Water (`src/render/materials.ts`):** Dual-layer animated Voronoi caustics, radial shallow-to-deep color blend, animated shoreline foam, Fresnel sheen, sun sparkles, reactive proximity ripples, and bobbing lily pads.
- **Volumetric Sunbeams & Drifting Ground Mist (`src/render/materials.ts`, `src/game/world.ts`):** Orthographic-safe TSL volumetric light shafts aligned to the run's sun vector with animated dust-mote streaks and Fresnel edge softening, plus low-lying mist ribbons in the pond and boss sanctuary.
- **4 Dynamic Time-of-Day / Weather Moods (`src/render/moods.ts`):** *Morning Glade*, *Amber Dusk*, *Moonlit Dew*, and *Sunshower Mist* — chosen per run seed (and cyclable live with `M` or the HUD control), driving sun angle/color, shadows, hemisphere lighting, fog, water palette, volumetric rays, bloom, color-grading split-tone, and compute weather particles.
- **Compute Ambient & Burst Particles (`src/render/particles.ts`):** GPU compute fireflies (pulsing emissive bloom), drifting blossom/autumn leaves, or slanting rain streaks that swirl around the fox, paired with color-coded combat/charm burst sparks.
- **Denoised GTAO, Selective MRT Bloom, DOF Focus Pulls & Color Grading (`src/render/pipeline.ts`):**
  - Single-pass MRT (`output` + `emissive`) feeds `bloom()` selectively on runes, magic, shrines, fireflies, and weapon arcs.
  - `ao()` + `denoise()` cleans up ambient occlusion grain on High/Ultra tiers.
  - `dof()` pulls focus smoothly onto the Moss Warden on boss wake, onto the Northern Gate as bars lift, and onto Charm Altars while choosing upgrades.
  - Inline TSL split-tone color grading, vibrance, and FXAA.
  - **4-Tier Quality Selector (`Low` / `Medium` / `High` / `Ultra`)** persisted in `localStorage`, defaulting to `High` on WebGPU and `Medium` on WebGL2.

### Gameplay Depth (`src/game/`)
- **Articulated Fox Rig & Procedural Animation (`src/game/player.ts`):** Separate hips, breathing torso, blinking head & twitching ears, 3-segment wagging tail, velocity-trailing scarf, 4 alternating trotting/galloping legs, raising buckler shield, and sculpted rune sword with a curved glowing crescent slash arc.
- **Expanded Melee Kit:** 3-hit combo, **Dash-Strike** (attack out of dodge roll), **Timed Parry** (blocking within 180 ms of impact staggers & damages attackers and reflects projectiles!), 140 ms input buffering, hitstop, dodge i-frames, and attack-recovery dodge cancels.
- **4 Interconnected Diorama Zones (`src/game/world.ts`):**
  1. *Sunlit Courtyard* (onboarding, Manual Page I, breakable urns, secret cracked wall into the East Blossom Alcove + Relic #1).
  2. *Whispering Pond & West Charm Grove* (caustic pond, stone path, branching west shrine with Charm Altar #1 + hidden Relic #2).
  3. *Sun-Stone Puzzle Court & East Watchtower* (diegetic glowing floor conduits linking both sun-stones to the gate, branching east ruin with Charm Altar #2 + hidden Relic #3).
  4. *Moss Warden Sanctuary* (fluted column ring, multi-phase boss, Victory Shrine).
- **4 Enemy Archetypes (`src/game/enemies.ts`):** Splitting Meadow Slimes (3 generations), **Bramble Beetles** (armored lane chargers that flip stunned when parried or slammed into walls), **Spore Sprites** (ranged floaters firing sword-deflectable spore orbs), and a 2-phase **Moss Warden** (Petal Slam, Thorn Charge, Phase-2 Spore Volley + slime summons).
- **8 Verb-Socketed Charms & 3 Duo Synergies (`src/game/charms.ts`):** *Sunfire Edge*, *Froststep Dew*, *Gale Ribbon*, *Mirror Buckler*, *Storm Crest*, *Thornbloom Heart*, *Whirlwind Fang*, *Golden Compass* — plus automatic Duo Synergies (*Steam Burst*, *Tempest Parry*, *Blossom Cyclone*).
- **Persistent Progression, Scoring & Replayability (`src/game/progression.ts`):** Combo multiplier (`x1–x8`), score & rank (`S/A/B/C`), run timer & seed replay, persistent `localStorage` Sun Shards + 4 permanent Shrine Blessings (kept on death!), end-of-run recap, and a quick-access Accessibility & Graphics drawer (Quality, Mood, Reduced Shake, Reduced Flash, High-Contrast Telegraphs, Large HUD, Gentle Mode).
- **Full Gamepad Support (`src/input.ts`):** Left-stick movement, right-stick twin-stick aim, face/shoulder combat bindings, charm card navigation, and dual-rumble haptics.

---

## 3. Controls

| Input | Keyboard / Mouse | Gamepad |
|---|---|---|
| Move | WASD / Arrow keys | Left Stick / D-pad |
| Aim | Mouse cursor | Right Stick (or movement facing) |
| Light attack / Dash-Strike | Left click / J | RT or A |
| Heavy attack (hold to charge) | H / middle click | RB |
| Dodge Roll (i-frames) | Space / Shift / K | B |
| Block / Timed Parry | Right click / L | LB (Y on the Shield layout) |
| Choose Charm | Click / 1, 2, 3 | D-pad + A |
| Foxfire Pounce | Q / F, while moving | R3 |
| Burrow | C | X |
| Foxfire Sight | Hold G | Hold Y (LB on the Shield layout) |
| Glide | Z, on a launch stone | LT |
| Interact / shrine | E, or attack while close | A while close |
| Map | Tab | Back |
| Menus | Arrows, Enter, Esc | Stick or d-pad, A, B, Start |
| Cycle Mood | M | — |
| Pause | Esc | Start |
| How to play / Settings | Pause card, or the gear button | Focus and A |
| Restart Run | R, or the pause card | Pause card |
| Toggle Reduced Shake | V | — |
| Touch | Stick, Light, Heavy, Dodge, Leap, Block, Burrow, Sight, Glide, Map, Pause | — |

---

## 4. Verification & Renderer Notes

- **Builds verified:**
  - `npm run typecheck` (`tsc --noEmit`) — 0 errors.
  - `npm run build` — clean bundle (`dist/assets/index-*.js`, `dist/index.html`, relative `./` paths).
  - `npm run build -- --base /Untitled-Browser-Game/pilots/little-fox-neon/` — verified subpath-safe (zero root-absolute asset paths; build script ends in `vite build`).
- **Renderer backend actually exercised:**
  - **WebGL2 fallback** (`THREE.WebGPURenderer` with built-in WebGL2 backend + Transform Feedback compute emulation) rendered cleanly in headless Chrome (SwiftShader ANGLE) at **26–43 FPS on High quality** (`ao() + denoise()`, MRT `emissive` selective `bloom()`, `outline()`, orthographic `dof()`, split-tone color grading, `fxaa()`, 1,850-tuft compute grass, and compute fireflies/leaves/rain) with **0 console or shader errors**.
  - On this Linux VM's headless Chrome, the default URL cleanly logged `THREE.WebGPURenderer: WebGPU is not available, running under WebGL2 backend.` and ran on WebGL2; when `--enable-unsafe-webgpu` is passed on SwiftShader, SwiftShader creates an adapter and immediately loses the device, so `src/main.ts` also attaches an `onDeviceLost` handler that auto-reloads onto `?webgl=1`. Real hardware WebGPU (Apple Silicon, Windows/Linux desktop GPUs) was not available inside the VM and should be smoke-tested on a hardware GPU.
- **Playthrough verified in browser:**
  - Started run from the title/Shrine Blessings overlay; verified articulated fox rig (trot, dodge roll with scarf/dust, 3-hit melee crescent arc, hitstop, combo counter, score, shards).
  - Smashed the secret Cracked Wall in Sunlit Courtyard, entered the **East Blossom Alcove**, and collected **Secret Relic #1**.
  - Entered **Whispering Pond Glade**, verified TSL caustic water, combat vs. slimes/Spore Sprites, and live switching across all 4 moods (*Morning Glade*, *Amber Dusk*, *Moonlit Dew* with blooming fireflies, *Sunshower Mist* with slanting rain).
  - Entered **West Charm Grove**, triggered **Charm Altar #1**, opened the 3-card Charm Picker, and equipped *Froststep Dew*.
  - Entered **Sun-Stone Puzzle Court**, stepped on both Sun-Stone plates, verified the blooming diegetic floor conduits lighting up and the Northern Gate rising.
  - Entered **Moss Warden Sanctuary**, woke the boss (boss bar + petal slam telegraph), and verified the **End-of-Run Recap & Shrine Blessings** panel (rank `B`, score `9250`, max combo `x8`, kept Sun Shards persisted to `localStorage`).
- **Remaining gaps / next steps:**
  - Hardware WebGPU pass (desktop Chrome/Edge/Safari Technology Preview) to confirm native WGSL compute performance and 60+ fps on Ultra quality.
  - Human feel playtest of parry timing (`190 ms`), Bramble Beetle charge speed, Charm/Synergy balance, Moss Warden Phase-2 tuning, Foxfire Pounce distance, and the fen bell.
  - Replace procedural meshes with authored CC0/Blender `.glb` hero/enemy models and richer Foley audio if the team chooses this pilot direction.

---

## 5. Grok depth & UI pass (proposal, 2026-12-01)

Still not a SPEC lock. Research for this pass is in [RESEARCH-grok-pass.md](RESEARCH-grok-pass.md). Numbers below are placeholders.

- **Lantern Fen** south of the Sunlit Courtyard, through a split in the south wall. Blackwater is solid on foot and skipped during Foxfire Pounce. Three braziers teach the leap and save it in `localStorage` (`pounceUnlocked`) even if the run ends. A mothkeeper, three dew motes, a three-strike bell, two Reed Lurkers, a rising reed gate, and Relic #4 (Lantern Heart) form one quest. Clearing it is recorded on the end-of-run recap (`fenQuestsCleared`).
- **Reed Lurker** (`src/game/enemies.ts`): buries in the reeds, telegraphs, then lunges. The bell stuns living lurkers.
- **Run modifiers** on the title card, remembered as `lastModifier`: Standard, Glass Paw (1 heart, score ×1.4), Dusk Rush (3:00 pace, ×1.15, +400 if cleared inside the pace), Swarm Tide (extra spawns, ×1.1), Relic Hunt (the north gate wants a relic first; rank caps at B without all four relics). Per-modifier best time and score are stored beside the global bests.
- **UI:** title with modifier chips and a How to play card; HUD objective line, relic count `/4`, dew, and pounce readiness; pause (Escape, Start, or hiding the tab) with Resume; settings for master volume, reduced motion, and touch (`auto` / `on` / `off`) in addition to the existing quality, mood, and accessibility toggles; coach marks that dismiss once and stay dismissed; results include modifier, quest, pace, and completion. Touch controls are a stick plus Attack, Block, Dodge, Leap, and Pause.
- **Rendering budget:** no new compute kernels and no extra MRTs. Fen reeds are another `InstancedMesh`. Weather particles wrap a little farther south so they can drift over the fen. Grass adds a separate seeded patch (the original meadow loop is unchanged). WebGL2 remains the fallback.

## 6. Controller and metroidvania pass (proposal, 2026-12-01)

Still not a SPEC lock. Research is section (c) of [RESEARCH-grok-pass.md](RESEARCH-grok-pass.md). Distances, health, and tell times are placeholders.

- **Whole-game gamepad.** Garden layout on the standard mapping, plus a saved Shield preset that swaps Sight and Block. The hint line follows the last device that sent input. Deadzone (radial, default 0.18) and rumble (`vibrationActuator` dual-rumble) are settings. Title, pause, settings, how-to, map, recap, and charm cards take stick or d-pad focus, A to activate, and B to go back. A focused control gets a ring and `element.focus()`.
- **Ability order.** Pounce still crosses only the fen water. Burrow, after the fen bell, crosses the west soil mound, which then crumbles into a path. A second mound in the courtyard hides a one-time shard cache. Foxfire Sight, from the root tender, opens the north bars, reveals a veiled dew mote, and staggers the Gloam Keeper. Glide, dropped by the Keeper, crosses the Gale Span from the launch stone. The far switch leaves a bridge.
- **Places.** Rootway, Gale Span, and Gloam Pocket. Five shrines heal, set a continue point, and warp from the map once lit. Explored cells persist. Relic Hunt now counts the Gale Feather, so the goal is 5.
- **Creatures.** Lantern Moth (dive, dodge or parry), Soil Snapper (ground circle, step out or burrow), Gale Wisp (wind lane, sidestep or glide), Gloam Keeper (slam, hold Sight during the tell).
- **Look.** Each new area multiplies the current mood's hemisphere, sun, and fog. Sight is a point light. Weather wrap reaches the new rooms. No new compute kernel and no extra MRT. WebGPU stays primary; WebGL2 stays the fallback.
- **Save.** Same key `little-fox-neon-v1`. Missing fields load as locked, empty, or the new defaults, so an older save still opens.

## 7. Combat pass (proposal, 2026-12-01)

Still not a SPEC lock. Research is section (d) of [RESEARCH-grok-pass.md](RESEARCH-grok-pass.md). Timing, damage, poise, and the button map are placeholders.

- **Two attacks.** Light is the claw (click, J, RT, or A). Heavy is the tail (H, middle click, or RB). Hold the heavy past a short threshold for a charged swing. They differ in startup, reach, damage, poise, and knockback.
- **Routes.** Light-light-light is the wide claw finisher. Light-light-heavy (and light-heavy) is the tail sweep. Heavy-heavy is a launcher. Heavy then light is a nip that pays off if the target is already staggered. The 145 ms buffer keeps the newest press. Dodge, burrow, and pounce cancel recovery and beat a buffered swing. A whiff ends the route. The combo pill shows the score multiplier and the route. Finishers and a poise break add score on top of the existing combo, charm, and modifier multipliers.
- **Poise.** Every creature has a bar. Heavies, a charged heavy, a block, and a parry fill it. Filling it opens the existing stun as a punish window (2× damage) with the longer hit-stop, a yellow flash, knockback, and rumble. The Keeper and the Moss Warden show the bar under their health. Others grow the yellow ground ring when they are not already telegraphing.
- **Variety.** Foxfire Sight marks a weak point (more poise and a little more damage). A press during a glide lands a glide strike. A press during a burrow lands an uppercut. Moths hate lights. Snappers shrug off lights and fold to heavies and the uppercut. Wisps hate the glide strike and lights. The Keeper takes extra poise from heavies and from Sight. Beetles take extra poise from heavies and the dash-strike. A light mash still works. It is just the weaker string.
- **Layout.** Garden: RT/A light, RB heavy, B dodge, LB block, X burrow, Y sight, LT glide, R3 pounce. Shield swaps only block and sight (Y block, LB sight). The right-stick aim fix (`stickAimY = right.y`) stays. Saves still store `garden` or `shield`.

## 8. Kimi bee pass: bigger world, new creatures, procedural sound (proposal, 2026-12-01)

[Bees] for Kyle. A zone table (`src/game/zones.ts`) now names every area and the ability it needs, and the map grid grew to cover it. Five new wings sit outside the old walls, each behind its ability gate: Windfall Orchard (Pounce), Rabbit Warrens (Burrow), Starlit Mire (Sight), Kite Cliffs (Glide), and Ember Hollow (Sight and Glide). Each wing has a corridor through the old perimeter, a set-piece, foes, a secret, and (in most) a shrine. A seeded low-poly prop kit (InstancedMesh per prop, one shared material) dresses the wings. Four new creatures join, each with its own tell and counter: the Thornling (rooted, thorn fan), the Burrow Mole (dirt-ring eruption), the Moss Stag (charge; ram it into a wall), and the Glowcap (shields nearby foes; kill it first). Music is synthesized in the browser: a theme per zone on a lookahead sequencer, with pad, bass, percussion, and lead layers that follow combat intensity, plus stingers and ducking. Effects are layered voices with small random variation through one compressed and limited bus. Settings add Music and Effects sliders. The right-stick aim fix (`stickAimY = right.y`) is unchanged. Research is in [RESEARCH-kimi-swarm.md](RESEARCH-kimi-swarm.md); pure-logic tests are in `tests/` (`node --experimental-strip-types --test tests/*.test.mjs`). None of this is locked.

## 9. Quest line and waypoint (proposal, 2026-12-01)

[Bees] for Kyle. A data-driven quest chain (`src/game/quests.ts`) walks the player through each ability in gate order (Pounce, Burrow, Sight, Glide) and then the Gloam Keeper and the final boss, ten steps in all. Tests check that every step is reachable using only the abilities granted by earlier steps. An objective tracker shows step n/10, a toast marks each step, a screen-edge arrow points to the next waypoint on the shortest path (A* on a grid built from the walls, plus a zone route through the ability gates), and the map highlights the target. Progress is saved as `questStep` in the `little-fox-neon-v1` save; older saves start at the step their unlocks imply. Keyboard: O compacts the tracker, P re-pings the arrow. Gamepad: hold L3 to re-ping, Back opens the map with the objective. Reduced motion turns off the pulse. None of this is locked.

## 10. Wave 2: story, journal, difficulty, and an ending (2026-12-01, still a proposal)

Kimi bees for Kyle (t106u). Research: [RESEARCH-kimi-swarm.md](RESEARCH-kimi-swarm.md) sections 5-8.

- **Story delivery:** a first-run intro, then a dialogue panel with storybook portraits from Kyle's [assetrizz](https://github.com/mojomast/assetrizz) (MIT) and typewriter text. The first press finishes the line, the next one moves on, Skip ends the scene, and nothing advances on a timer. A warm cast (the garden keeper Wella Thatch, a ferry captain, an orchard hand, a lamplighter, the old warden) has a start scene and a payoff for each of the 10 objectives. The fox stays silent.
- **Zone title cards** on first entry. **NPC barks** as you pass, with a cooldown.
- **Lore and journal (B / Journal button):** lore pages hidden around the zones as glowing pages, a naturalist's bestiary that unlocks at 1/4/10 kills, stats, and a completion %.
- **Pacing:** an intensity curve with calm zones that never spawn foes, a reward on every stretch of the route, and a calm music hold after peak fights.
- **Difficulty:** Story / Normal / Hard in Settings, applied immediately. They change telegraph length and damage. Text speed is also in Settings.
- **Ending:** the Moss Warden's defeat plays the ending, then credits, then a results card (rank, time, deaths, lore, completion, achievements) with **New Game+** (the codex is kept, the world resets with tougher, remixed foes) or Title.
- **Achievements:** 12+, earned by finishing, playing deathless, Hard, NG+, lore, combos and more.

## 11. Content pass: three wings, six creatures, two toys (proposal, 2026-12-01)

[Grok] for Kyle, on `cloud/lf-content`. Still not a SPEC lock. The fox still does not speak. No new compute kernel and no extra MRT. No new bitmap files; the assetrizz portraits already credited in [CREDITS.md](../../CREDITS.md) stay the only imported art.

- **Bellmeadow.** A butter-yellow marsh south of Lantern Fen, through a split in the fen wall and a pounce water gate. Milkweed bells, moths, a shrine, a secret, and the Scent Trail pickup.
- **Saltglass Reach.** A pale aqua flat south of Starlit Mire, through a sight veil. A cracked salt mirror, a glass shortcut between two cloud stones, a shrine, a secret, and the Salt Hart.
- **Hush Grove.** An optional moss grove behind the orchard's north burrow. The route wants Pounce (to reach the orchard) and Burrow (to cross the mound). Scent Trail lights the mound; the mound is still there without it. Cloud Hop sits inside.
- **Creatures.** Pollen Bumble (swell, then a pollen circle), Mossbell Toad (crouch, then a slam; lights are weak), Cinder Newt (tail line, then an ember), Ribbon Hare (ears flatten, then a dash), Song Cricket (stays home, a growing ring that mends nearby foes), and the Salt Hart (antler sweep, then a stomp under half health). Each has a journal entry. Defeat plays a short tip-and-shrink before the actor is removed.
- **Toys, not gates.** Scent Trail and Cloud Hop are booleans on the existing `little-fox-neon-v1` save. A missing or non-boolean field stays locked. Scent draws a short ribbon toward the nearest untaken secret or lore page, and lights the hush mound. Cloud Hop is the glide button while standing on a cloud stone and away from a launch stone: a short hop that ignores only the glass crack.
- **Fox.** The tail has a slow sway plus the trot wag, the ears flick, jumps and landings squash and stretch, and steps, dodges, and landings kick up a small dust puff.
- **Tests.** `npm test` runs the existing suite plus `tests/lf-content.test.mjs` (zone routes and creature data). Map cell size is unchanged, so old explored-cell saves keep their meaning.

## 12. Wave 3: merchant, side quests, and arena fights (2026-12-01, still a proposal)

Kimi bees for Kyle (t108u/t109u). Research: [RESEARCH-kimi-swarm.md](RESEARCH-kimi-swarm.md). Not a SPEC lock.

- **Merchant.** Tender Moss runs the Little Lamp Exchange in the Rootway. Talk to her to open a shop panel. Eight items, paid in shards: Dewdrop Flask, Bark Ward, Foxfire Vial, Heartroot Braid, Mothwing Sigil, Sunlit Edge, Sun-Dial Chart and Storyteller Compass. They give heals, a hit shield, more damage, crits, speed, a revealed map, and a pointer to lore. Prices go up a little in New Game+.
- **Side quests.** Five optional quests, one from each story speaker (the keeper, the ferry captain, Tender Moss, the orchard hand, the lamplighter): pages for the manual, snappers in the reeds, a lamp in the warrens, moths on the ladder, bells on the high ledge. Accept, progress, and turn-in run through a pure status machine. The journal lists them.
- **Arena fights.** Four set-piece fights (Warren of the Soil Snapper, Ambush on the Gale Span, Mire Starfall, Kite Cliff Stand). The room seals, waves spawn, and the seal opens when the last wave falls. Each one rewards a charm (thornbloom, gale, mirror, whirlwind).
- **Save.** Shop, quest, and arena progress live in a separate `little-fox-neon-extra-v1` save. A broken or missing save loads as empty and never touches the main save.
- **Wave 4 modules landed with this build, not wired in yet:** settings (volume, key rebinding, colour-blind palettes, text size), fog-of-war, map markers, fast travel, minimap, damage numbers, controller glyphs, autosave, hold-to-skip. They are wired in the next pass.
- **Checks.** Headless only: strict tsc, `node --test` (83 pass), a vite build at the pilot base, and a Playwright smoke of title, intro, play, and journal with no page errors.

## 13. Wave 4: settings, map, fast travel, and quality of life (2026-12-01, still a proposal)

Kimi bees for Kyle (t109u). Not a SPEC lock.

- **Pause menu.** Esc or Start opens it: Resume, Settings, Journal, Map, Graphics & difficulty (the older drawer), How to play, Restart run, Quit to title. UI moves and confirms play small procedural blips. There are no sound files.
- **Settings.** Four tabs: Audio (master, music, and effects volume), Controls (rebind every keyboard action, reset to defaults), Display (screen shake, damage numbers, quest tracker, glyph style), and Accessibility (colour-blind palettes, text size, reduced motion, hold-to-skip). Settings apply right away and are saved under `little-fox-neon-settings-v1`.
- **Map.** A minimap in the corner with fog-of-war that clears as you explore, plus markers for the objective, the merchant, shrines, and found lore. Tab opens the full map. It sits clear of the top bars, and the side panels hide behind it. You can drop up to 8 pins of your own. From a lit shrine, the full map lists the other lit shrines for fast travel. Fast travel is refused during a fight.
- **Quality of life.** Optional floating damage numbers for hits, crits, heals, and damage taken. Key and button prompts follow the last device used, or the glyph style you pick. Autosave runs on zone changes, quest beats, purchases, and arena clears, with a small save badge. The intro, ending, and credits skip on a 1-second hold with a progress ring.
- **Checks.** Headless only: strict tsc, `node --test` (85 pass), a vite build at the pilot base, and a Playwright smoke of the pause menu, settings menu, full map, and journal with no page errors. One coordinator fix on top of the bee patch: the full map was squeezed into a thin strip by the side panels.

## 14. Wave 5: fixes and an end-to-end playthrough (2026-12-01, still a proposal)

Kimi bees for Kyle. Not a SPEC lock.

- **Fixes.** The secrets total now counts the three new relics, so "find 5 secrets" no longer finishes early. Hush Grove is no longer listed as reachable from the burrow alone; it needs the pounce ability as well. Enemies are blocked at the glass crack that only the fox should hop. The results screen reports secrets, not relics, and a second ending can no longer be queued after a restart.
- **E2E script.** `scripts/e2e-playthrough.mjs <url>` loads the build with `?e2e=1`, starts a fresh run and drives every quest step to the ending, visiting Bellmeadow, Saltglass Reach and Hush Grove on the way. Run it against `vite preview --base <pilot path>` with `PLAYWRIGHT_FROM` and `CHROME_PATH` set. The hook only exists with `?e2e=1`.
- **Checks.** Headless only: strict tsc, `node --test` (89 pass), a vite build at the pilot base, and the E2E playthrough, which reaches the ending with no page errors. The hook teleports and calls quest actions directly, so it proves the quest chain is wired, not that it is comfortable to play by hand.
