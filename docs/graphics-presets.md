# Graphics audit and preset guide

[Open the interactive comparison](https://olovmelander.github.io/spokets-godisbus/comparison/).
Use the arrows or scene list to change the view. Drag across the picture or tap **Before**,
**Split** and **After**. Tap **2×** to zoom. In the
[forest](https://olovmelander.github.io/spokets-godisbus/comparison/#forest) and
[bog](https://olovmelander.github.io/spokets-godisbus/comparison/#bog), choose either side’s preset.
The page opens with two images. **Save offline copy** downloads all 25 scenes in one HTML file.

## What to look for

The camera is close enough that a single grass blade can be taller than Elof. Read the
picture from the path outward. The edge he can stand on, his boots, the ghost and the next
sweet should remain visible as the light, camera and weather move. The richer layers use the
same authored landmarks, story poses, collision shapes and collectible locations.

| Place | What the review exposed | Change and visual check |
| --- | --- | --- |
| Prologue, storm evening and next morning | The floor, room and actors took similar light, even in front of windows. The public cast had hard corners and Elof had no eyes. | The morning sun projects the actual window openings and crossbars onto the room. Check the lit floor against chair legs, the blink and scarf on the public figure, and the rim on the installed cast. The storm keeps its own light. |
| Garden and the three views across the boulder | Smooth yellow spheres, widely separated upright blades and an even green slope made the scale hard to read. | Layered dandelion florets, folded grass, clover-like sorrel and warm light through birch leaves. Walk both ways around the rock and check that growth in front stays below the path. |
| Spruce forest, brook and storm forest | Straight trunks and rows of pointed cones on the ledges stood out at jumping distance. Flat moss made the light look painted on. | Flared roots, bark fissures, lichen, asymmetric boughs, fine hanging needles, ferns, moss and earth have different shapes and responses to light. The projected light field stays in world space when the camera moves. |
| Bog, Flärken and Älven | One reflection scale hid small surface changes. Bright sky could obscure nearby figures. | Wind ripples fade below pixel size. Near reflections obscure sky glitter, foam follows the depth of the banks and submerged colour changes with depth. Rain and rings follow the water clock. Check the mirror while jumping or crossing a raft. |
| Mountain, northern lights, reunion and epilogue | Hard stone faces and a single blur scale competed with small details and distant silhouettes. | Mipmapped stone relief, staggered tree silhouettes, softer highlights and a denser lens sample pattern on Ultra. The last window close-up keeps its own focus distance. |
| Village, shop, Olympia, Billsta, storm eye and the rain chapters | Dark surfaces merged with the actors. Coming from Low could leave wet ground and fine wood shading missing. | Cooler shadow colour, light returned onto the figures and the surface update during a paused preset change. Check wet street highlights both after a cold start and after switching from Low. |
| Godisracet | The race renderer had a separate quality scale. | It reads the same saved choice and URL override. On High and Ultra layered clouds have sun-facing edges, and the northern light has finer variations. |

## Second pass at the same camera marks

The ghost used to present the back of its head during the chase. It now turns partly
toward the camera in both directions. The original bow, acting and story cues still set
their own orientation. The public carving has a folded pocket, carved fists, striped socks,
canvas high-tops and visible grain. Elof has freckles, a smile that gives way to speech,
pinstripes, buttoned pockets and rolled cuffs. Light from the sky reaches the shaded
side of the public figures and the installed cast. The sweets pick up highlights along
the curved edges and the paper keeps its matte finish.

| Camera mark | What to check in motion |
| --- | --- |
| Garden at x = 76 and the spruce ledges at x = 30 | Slow shafts pass between the trunks. A patch of sunlight on the bark and ground moves with the same gaps overhead. The mist and beams change depth as the camera moves. The storm keeps its cool haze without those shafts. |
| Forest and brook | The white starflowers, grass seed heads and pendant spruce sprays have different silhouettes. Moss and beard lichen hug the boughs without covering the walkable edge. |
| Bog at x = 96 | The reeds meet the bank. Weathered treads, a pair of bolts per step, crosspieces and darkened posts sit behind the playable path. Look at the reflection as the ghost rises. |
| Mountain at x = 104 | Juniper and dry grass grow at the base of the stones. Seams, mineral bands and highlights follow the granite around its corners. Check the clouds behind the ridge as the camera moves. |

High and Ultra share the moving cloud and mist calculations with existing sky and
colour passes. Ultra adds a second layer of lit air. Both use the same noise tile as
the ground and the same clock as the moving canopy, so reduced motion holds the light
still. Lower settings skip these calculations. On Phone, a small portion of the new
plants is visible throughout the route. The placement is repeatable across presets.

## Choosing a preset

Use **Paus → Inställningar → Grafik**. Each profile saves its choice. A temporary
`?tier=medium` works alongside the old `?tier=mid` and the saved value `mid`. The
other URL values are `low`, `phone`, `high` and `ultra`. Selecting a preset in Paus
removes the temporary override. Auto retains its existing warmed CPU measurement and can
choose Low, Medium or High. Phone and Ultra are explicit choices. Without floating-point
render targets the adventure falls back to Low.

| Menu | Pixel ceiling | New ground cover | Adventure lighting and water |
| --- | ---: | ---: | --- |
| Låg · Low | 1.0 MP | Off | Direct colour output, baked shade, simple water and a soft shadow under each figure |
| Mobil · Phone | 1.2 MP | 22% | HDR colour, up to 1.8× density, a contact shadow, wind and water detail. Skips the mirror camera and full-screen lens effects |
| Mellan · Medium | 1.6 MP | 40% | Adds soft focus, local occlusion, haze, light shafts and a one-third-width mirror of nearby objects |
| Hög · High | 3.5 MP | 72% | Adds a 1024² sun shadow map, refracted water, fine ripples, wet highlights, moving cloud, mist, sun through the canopy and HDR bloom at several scales |
| Ultra | 8.29 MP | 100% | 2048² sun map with posed cast silhouettes, half-width near mirror, another layer of ripples and lit air, 16 occlusion samples and up to 1.44 MP for each focus buffer |

A pixel ceiling is an upper bound. The adventure caps Low through High at the screen density
or 2×, whichever is smaller, and applies the lower Phone limit above. Ultra starts at 1.35×
on ordinary screens and can go up to 3× when the pixel ceiling permits. On a 3840 × 2160
display Ultra reaches native resolution. Extra samples and articulated shadows can cost
substantial GPU time. Auto's CPU timing alone cannot predict that cost.

Godisracet uses its own forward renderer. Its corresponding shadow sizes are off, 512², 1024²,
2048² and 4096², limited by hardware. Phone limits the race to 1.25× density. The depth
effects in the table apply to the side-view adventures.

## What each preset cost in the test scenes

Each row uses the same forest and bog camera marks at 1000 × 600 CSS pixels, with public
figures, 1× device density and software WebGL in Chromium. The buffer dimensions are the
pixels the adventure actually rendered. The memory columns count requested WebGL storage
and the estimated canvas allocation in decimal MB. They exclude driver caches and padding.

| Preset | Render buffer | Forest draws | Forest MB | Bog draws | Bog MB |
| --- | ---: | ---: | ---: | ---: | ---: |
| Prior Ultra | 1350 × 810 | 126 | 103.3 | 124 | 99.5 |
| Low | 1000 × 600 | 66 | 33.4 | 61 | 23.6 |
| Phone | 1000 × 600 | 89 | 47.3 | 71 | 40.3 |
| Medium | 1000 × 600 | 96 | 50.1 | 99 | 43.9 |
| High | 1000 × 600 | 107 | 61.6 | 103 | 55.1 |
| Ultra | 1350 × 810 | 130 | 105.2 | 125 | 101.2 |

Prior Ultra is the first graphics pass at `18dab37`. The two Ultra rows use the same
resolution, frame count, action icons and edge smoothing. Across 25 Ultra views from
18 chapters in the second pass, the largest draw count was 150 and the highest
tracked allocation was 108.5 MB. The largest asset texture edge was 1969 pixels.
These maxima may come from different frames.

## Reproducing the review

The published comparison uses the public figures. The source captions and measurements live
in `docs/comparison/scenes.json`. The 58 lossless WebP files come from the matching public
captures described below. Keep the two passes at the same camera marks and use only frames
with no private requests. The offline download is generated from these same files.

Run `npm run build` then `npm run preview` to open `/spokets-godisbus/comparison/` locally.
Run `node tests/browser/comparison.mjs` to check the built page and its offline copy.

Build the asset packs first with `npm run assets`. From the project root on Linux or macOS run

```sh
VISUAL_TIER=ultra VISUAL_FRAMES=3 VISUAL_SIZES=1000x600 \
  node tests/browser/visual-overhaul.mjs
```

Set `VISUAL_CASES=forest,brook,garden,home` for a short run or leave it unset for all
25 views. The capture fixture holds a standing pose at the authored mark. It uses public
stand-ins, a copy of the packs, the in-game action icons and a source fingerprint.
The fixture requests the game's FXAA path even under software WebGL. Use
`VISUAL_EDGES=0` to let the game choose its default smoothing path. It records errors, missing
resources, private requests, draw calls, triangle counts and logical GPU allocations.
Changes to the source during capture invalidate the run.

For a real device, use `?bench&tier=phone&course=granskog` and repeat with the other
presets in the forest, the bog and the storm. Test a sustained run with the normal cast
and with reduced motion. Check battery and heat on a phone, as well as frame times.
Software WebGL checks image correctness and logical memory use. It cannot certify frame
rate, thermal behaviour or driver memory on a player's device.
