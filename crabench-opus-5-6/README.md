# crabench-opus 5.6

A life-size shore crab (*Carcinus maenas*) on a wet beach, made with Three.js.

Click the sand to send it somewhere, click the crab to annoy it, drag to look around, scroll to zoom, or steer it with the arrow keys. The buttons drop it a mussel, provoke it, bury it, or send a wave up the beach. The Shell slider runs from freshly moulted green to long-unmoulted red, which is how the real animal ages. The Sun slider moves the sun.

It is a static page with no build step. Serve the folder over HTTP and open `index.html`. Add `?quality=low`, `mid` or `high` to skip the automatic choice.

## Where things are

| File | What it does |
| --- | --- |
| `src/app.js` | Puts everything together: loading, input, camera, main loop, adaptive quality |
| `src/brain.js` | What the crab decides to do, written as interruptible scripts |
| `src/gait.js` | Walking: steering, stepping, feet that stay planted in the world |
| `src/rig.js`, `src/claws.js` | The skeleton, leg and claw inverse kinematics, claw poses |
| `src/shell.js` | Shell pigment, granules, wet film, clinging sand, eyes |
| `src/beach.js`, `src/water.js` | Sand built from individual grains, footprints, tide, sea |
| `src/sky.js`, `src/post.js` | Sky scattering and image-based light, depth of field, bloom, grading |
| `src/props.js`, `src/sound.js` | Pebbles, shells, the mussel, flying sand, synthesised sound |
| `sculpt/` | Source of the crab model |

## The model

`assets/crab.glb` is not a download. `sculpt/crab.cpp` describes the animal as signed distance fields, meshes it, and bakes occlusion and paint masks into the vertices. `sculpt/build.sh` rebuilds the file.

## Credits

Three.js (MIT, notice at the end of `vendor/three.min.js`) and the Cabin typeface (SIL Open Font License, `assets/fonts/OFL.txt`). Species notes come from [MarLIN](https://www.marlin.ac.uk/species/detail/1497).
