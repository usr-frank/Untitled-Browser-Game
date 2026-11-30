# Pilot D — Glass Tide (proposal)

A proposal for usr-frank, not a locked direction. Nothing in SPEC.md was decided by this slice. The only spec edit is the changelog row that points here.

## Pitch

One quiet water court. The floor is a mirror. Two lamps shoot beams, three mirrors bend them, two crystals drink the light and sink a gate. Things in the water are not all in the room: wraiths have a body only in the reflection. Past the gate, the Tide Warden waits in a deeper pool.

The fantasy on offer: you read the room twice, once in the air and once in the floor. Combat is a short melee with a roll. The session is one room, a few minutes, then a small boss.

Working title for the slice only: **Glass Tide**.

## Controls

| Input | Action |
|---|---|
| WASD or arrows | Move. W is north, up the screen. |
| Mouse | Aim the swing and the roll. |
| Click or J | Melee. Three-hit combo. Presses are buffered. |
| Space or K | Dodge roll with a short invulnerable window. |
| Q / E | Turn the nearest mirror, when you are standing at it. |
| R | Restart the room. |
| 1 | Screen-space reflections on/off. Off keeps the flat mirror. |
| 2 | TRAA on/off. Off uses FXAA. |
| 3 | Full screen shake / a light shake. |
| 4 | Colour grade on/off. |
| `?webgl` | Force the WebGL2 backend. |

The HUD chips do the same toggles. Backend name sits on the right (WebGPU or WebGL2).

## What the slice is

One room, played north from a stone porch into the basin.

1. **Start.** Title card, six hearts, the objective line. Walk onto the water.
2. **Puzzle.** East lamp, west lamp, three mirrors, two crystals. Turning a mirror by 45° retargets the beam. A crystal stays lit once a beam has touched it. Both crystals sink the gate.
3. **Wraiths.** Two sea wraiths pace the basin. Their bodies are drawn only into the reflection. A ripple and a telegraph ring are always visible, and they cast a shadow. They wind up, then lunge.
4. **Gate and mini-boss.** The Tide Warden is leashed to the north pool. It wind-ups into a lunge or a slam. A boss bar appears once you are in that water.
5. **Death and restart.** Empty hearts, a card, R back at the porch with the puzzle reset.

Solved mirror yaws, if you want to check the beams: west 135°, north −45°, east 45°. Each starts a right angle off that. Q turns −45°, E turns +45°.

## three.js r187, and where

Renderer is `WebGPURenderer` from `three/webgpu`, with `await renderer.init()` before the first draw. `forceWebGL` is set only for `?webgl`. After init, the HUD reads `backend.isWebGPUBackend`. Materials are TSL node materials. The loop is `setAnimationLoop`. Vite `build.target` is `esnext` so the top-level await ships. Post is `RenderPipeline`, not the removed `PostProcessing` class. Antialiasing on the renderer is off, because TRAA wants to be the antialiasing.

| Feature | Where | Fallback |
|---|---|---|
| Screen-space reflections | `src/post.ts`. The scene pass writes colour, packed view normal, metal/rough, and velocity. `ssr()` from `three/addons/tsl/display/SSRNode.js` adds onto the colour. Key `1` rebuilds the graph without that add. | The basin and the porch stone keep a planar `reflector()` (`src/water.ts`). SSR off turns the stone's mirror back on as emissive, so the floor is still a mirror when the effect is disabled. |
| TSL water | `src/water.ts` `createWaterMaterial`. A height field builds a normal, `viewportSharedTexture` refracts along that normal, and the planar reflector is fresnel-mixed in. The mesh is rotated so the reflector's local +Z is world up. | None. The water is the room. `?webgl` still runs the same TSL graph on the WebGL2 backend. |
| TRAA | `src/post.ts`. `traa(beauty, depth, velocity, camera)`. Key `2` swaps in `fxaa()` and clears any view offset TRAA left on the camera. | FXAA. |
| Colour grade | `src/grade.ts` builds a 16³ LUT (teal in the shadows, a little gold in the highlights). `src/post.ts` samples it with `texture3D` and `lut3D()`. Key `4` is a uniform mix, so the graph is not rebuilt. | Grade intensity 0 leaves the tone-mapped image. The pipeline's own output transform stays on (ACES, then the canvas colour space). |

A 2D `texture()` node cannot sample that LUT. `lut3D` passes a vec3 coordinate, and a 2D texture node then tries to build `vec3(uv, 1)`, which is illegal and was dropping the WebGPU device. `texture3D` ignores the 2D uv matrix.

## Feel

Fixed 1/60 simulation. If a frame stalls, up to 0.4s of sim is caught up so a slow GPU does not turn the game into slow motion. Attack and dodge presses are remembered for 450ms, including through the flinch, so a hit does not eat the next swing. Hits apply a short hitstop, knockback, and trauma shake. Wraiths and the Warden telegraph before they commit. The roll is invulnerable for part of its length.

## How this answers the open questions

Proposals only. The boxes in SPEC.md stay unticked.

| Open question | What this slice tries |
|---|---|
| Working title | Glass Tide, for the pilot. The game title stays TBD. |
| Single-player or co-op? | Single-player. One local avatar, no netcode. Co-op would need a second aim and a second reflection camera; not attempted. |
| Art style | Procedural low-poly: capsules, prisms, a shader floor. No texture pack. Easy to throw away if the art direction goes somewhere else. |
| Session length and game length | One room, about three to five minutes if you solve the beams and fight the Warden. Says nothing about the full game. |
| Prototype date | Not a date. The slice is the offer. |
| Camera | Fixed angled follow, look-ahead, FOV 32. Not claimed as the camera. |
| Combat input | Mouse aim, click or J, Space to roll. Placeholder until someone picks a scheme. |
| What a "key" is | The beams are the key. Lighting a crystal is the lock. No inventory. |

## Known limits

- The playtest on this agent used the WebGL2 backend (`?webgl`). In this environment Chrome can create a WebGPU device and then loses it on present (`A valid external Instance reference no longer exists`), because the GPU process has no DRI/GBM swapchain. A desktop with a normal GPU should get WebGPU from the same code. Please compare the two.
- SSR and TRAA are the experimental r187 nodes. They are toggled because they are allowed to be wrong. SSR here is the single-ray plus blur kind, and it only reflects metals. The water's mirror is the planar reflector plus refraction, not the SSR pass.
- Wraith bodies are on their own layer. The main camera does not draw that layer. The reflector camera does. If a backend skips the reflector update, the wraiths vanish entirely; the ripple and the telegraph ring stay.
- No authored assets. No assetrizz files (the private library was not read). Audio is a few synthesized tones.
- One room, one enemy type plus a larger version of the same idea. No save, no pause menu, no gamepad.
- Shadows are a single directional map. The grade is a small authored LUT, not a photographed one.

## Run

```sh
npm install
npm run dev
```

Then open the local URL. Add `?webgl` if the WebGPU canvas stays black.
