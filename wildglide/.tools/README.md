# Wildglide development

The game runs directly from `wildglide/` over HTTP. Its ES modules, sounds,
fonts, textures and Three.js r180 are stored locally. The Slop Labs build
copies the game as-is and omits this hidden folder.

## Camera and climbing controls

Press V or tap the camera button beside Pause to switch between the two
views. First person is the default. Settings saves the chosen perspective
for future visits. In third person, look around while standing still to
orbit the squirrel. The camera rolls with the surface when gripping a limb.

Run into a trunk and use W/S to climb up and down. A/D circles the trunk.
Near a limb, E follows the fork without letting go. Approach a branch
from below to grip the underside, or from the side to grip the flank.
To step straight onto the branch from a trunk, press C when Walk is shown.
While gripping, W/S follows the branch and A/D moves around its full
circumference. Press E at a smaller fork to transfer onto it. Move back
toward the base to rejoin the parent branch. C stands up on top, or
climbs back to the top from below. At a hollow with acorns to store, E
hides them and the Fork action on a nearby trunk moves to C.
Space lets go. Hold it to glide.

On a landscape touch screen, use the left stick for movement, drag to
look and use the contextual Grip, Walk, Top and Fork buttons.

## Checks

From `wildglide/` on Node 22.12 or later, run

```sh
node --test .tools/*.test.mjs .tools/predator-check.mjs
```

The tests cover movement, grip and branch transfers, predator behavior,
collision geometry, animated animal models and complete routes through
all three forests. The grip tests compare the skinned paws and forearms
against the bark geometry during turns, steps and fork transfers. The
foliage tests check close contact, recovery, visibility in dense crowns,
and matching leaf positions across detail levels and texture tiles. Route
tests reproduce normal keyboard and analog stick inputs. These tests run
without a WebGL context.

For manual rendering checks, start a development server in `wildglide/`.

```sh
python3 -m http.server 3140 --bind 127.0.0.1
```

Use the main page for gameplay. Open
`http://127.0.0.1:3140/.tools/view.html?map=1&q=high&third&stats` to render
a single view and log draw calls and triangle counts. Map numbers 0, 1
and 2 select Oak Hollow, Pine Lake and Maple Run. Omit `third` to use
the first-person camera and paws. The optional `bare`
flag hides acorns for landscape shots. In the console,
`show(x, y, z, yaw, pitch)` sets the camera in meters and radians.

With the optional `playwright` package and Chromium installed, run
`node .tools/browser.cjs` while the server is running. An optional first
argument specifies the game URL. Set `CHROMIUM_PATH` to use an existing
Chromium binary. The script starts fresh desktop and landscape touch
sessions, switches perspectives while hanging under the starting branch,
returns to walking, collects
two acorns, glides to the first tree, stashes them,
transfers from the trunk to the bark of a branch, collects the next pair
and stands back up. It also checks pause,
resume, returning to the main menu and remembering the view on reload.

## Art sources

The optional atlas generators overwrite their outputs in `art/`. The
finished WebP files are already included in the repository.

- `python3 .tools/predator-atlas.py` creates the fox and hawk materials
  using Pillow, NumPy and SciPy.
- `node .tools/botany.cjs <directory>` uses `@napi-rs/canvas` and `sharp`.
  The input directory holds the diffuse and alpha JPEGs for
  `island_tree_01_leaves`, `nettle_plant`, `fir_tree_01_twig` and `fern_02`
  with suffixes `_diff_1k.jpg` and `_alpha_1k.jpg`.
- `node .tools/botany.cjs --canopy` rebuilds just the two distant canopy
  textures from the existing `art/plants.webp`. Run this after changing
  shoot geometry or its projection in `js/canopy.js` so the leaf and twig
  positions match on both sides of the distance transition.

See `../credits.txt` and `../art/landmark-credits.txt` for asset sources
and licenses.
