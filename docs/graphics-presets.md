# Graphics audit and preset guide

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
| Hög · High | 3.5 MP | 72% | Adds a 1024² sun shadow map, refracted water, fine ripples, wet highlights, carved surfaces and HDR bloom at several scales |
| Ultra | 8.29 MP | 100% | 2048² sun map with posed cast silhouettes, half-width near mirror, another layer of ripples, 16 occlusion samples and up to 1.44 MP for each focus buffer |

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
| Original High | 1000 × 600 | 97 | 54.9 | 101 | 49.8 |
| Low | 1000 × 600 | 66 | 31.6 | 61 | 22.0 |
| Phone | 1000 × 600 | 85 | 45.4 | 70 | 38.7 |
| Medium | 1000 × 600 | 92 | 48.2 | 98 | 42.3 |
| High | 1000 × 600 | 103 | 59.7 | 102 | 53.5 |
| Ultra | 1350 × 810 | 126 | 103.3 | 124 | 99.5 |

High can be compared with the original High at the same resolution. Ultra increases both
scene detail and resolution. Across 25 Ultra views from 18 chapters, the largest draw
count was 148 and the highest tracked allocation was 106.6 MB. The largest asset texture
edge was 1481 pixels. Each is a maximum across views, so these may come from different frames.

## Reproducing the review

Build the asset packs first with `npm run assets`. From the project root on Linux or macOS run

```sh
VISUAL_TIER=ultra VISUAL_FRAMES=3 VISUAL_SIZES=1000x600 \
  node tests/browser/visual-overhaul.mjs
```

Set `VISUAL_CASES=forest,brook,garden,home` for a short run or leave it unset for all
25 views. The capture fixture holds a standing pose at the authored mark. It uses public
stand-ins, a copy of the packs and a source fingerprint. It records errors, missing
resources, private requests, draw calls, triangle counts and logical GPU allocations.
Changes to the source during capture invalidate the run.

For a real device, use `?bench&tier=phone&course=granskog` and repeat with the other
presets in the forest, the bog and the storm. Test a sustained run with the normal cast
and with reduced motion. Check battery and heat on a phone, as well as frame times.
Software WebGL checks image correctness and logical memory use. It cannot certify frame
rate, thermal behaviour or driver memory on a player's device.
