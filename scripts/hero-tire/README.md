# Homepage tire

For new tire models, follow the [Industrial Realism production guide](INDUSTRIAL_REALISM.md).

The supplied table describes a 12.00R20 tire with 1125 mm outside diameter,
315 mm envelope width and 18 mm tread depth. Nominal rim diameter is 20 in
(508 mm), recommended rim width is 8.5 in (215.9 mm). The table gives
156 / 153, J, 20 PR, 900 / 900 kPa and 1814 / 1656 kg. Values are transcribed
as supplied, without inferring any additional rating or construction.

The photograph informs the five tread rows, shoulder chevrons, stepped
center cuts, silver dish, vents and ten lug caps. The client-requested BIZON
relief on both sides uses the original paths copied from the local brand
asset `assets/Logo/logo_black.svg` into `bizon.svg` beside this script.
The 48 repeats, local groove and sipe shapes, crown radius, bead and sidewall
profiles, letterforms, vent and fastener dimensions, wheel depth, rear view
and surface finishes are artistic approximations. The model describes the
exterior for display. It is unsuitable for manufacturing or fitment checks.

Both sidewalls share the mould geometry for DSR158, LONG HAUL, size and
service markings. The badge follows the white contours of the catalogue's
`public/images/application/long-haul-m.png`. Its black field is the sidewall.
Long Haul denotes the application category. Metal wear is baked into COLOR_0.
The browser adds fine tool marks on a 560 mm square XY projection centred
on the axle, with ten lug seats at radius 125 mm and a lip at 267 mm.

## DSR158 recessed sidewalls and catalog

The hero and the stills use the same physical recesses. `deboss.py` projects
the six original dies, including the SVG bison, into the wheel plane. It
triangulates the outer skin, sloped rims and floors in radial bands, checks
edge closure, and assigns continuous normals on the skin and floors. The
1.05 mm depth and the revised crown carrying the 315 mm envelope are visual
approximations. Both sides share one mesh rotated 180 degrees. Imprint is
the floor tint in COLOR_0. There are no separate letters or web texture
downloads for the marks. The existing viewer batches the two walls.

Run this from the repository root on Windows with Blender 5.3 (Python 3.13).
The dependency is installed in an isolated folder. The stills can use either
the original wheel-free studio or a fresh hero build as input. For a fresh
checkout, generate the hero first, then set `$studio` to
`"$catalog/hero/assets/hero-tire/truck-1200r20.blend"` for the two catalog commands.

```powershell
$catalog = 'assets/hero-tire/renders/dsr158-catalog'
$blender = 'D:/Blender/blender.exe'
python -m pip install --target "$catalog/py313" --python-version 3.13 --only-binary=:all: --no-deps shapely==2.1.2
$studio = 'assets/hero-tire/renders/dsr158-tire-only/dsr158-tire-only.blend'
& $blender -b $studio --python-exit-code 1 -P scripts/hero-tire/catalog.py -- Three-quarter Profile Tread logo rear raking
& $blender -b $studio --python-exit-code 1 -P scripts/hero-tire/catalog.py -- final
& $blender -b --factory-startup --python-exit-code 1 -P scripts/hero-tire/build.py -- --output-root "$catalog/hero"
node scripts/hero-tire/check.mjs "$catalog/hero/public/models/truck-1200r20.glb"
& $blender -b "$catalog/hero/assets/hero-tire/truck-1200r20.blend" -o '//poster-' -F PNG -f 1
```

Inspect the three Cycles PNGs in `final`, the proofs and the poster. Copy
only the reviewed GLB into `public/models` and encode `poster-0001.png` as
`public/images/hero/truck-1200r20.webp` (Sharp, quality 91). Re-run
`node scripts/hero-tire/check.mjs` there from the project root. The checker
casts rays through strokes and counters on both sides. The previous raised
mesh assertions no longer describe the model. `DSR158.blend` contains the
three catalog cameras and a packed rubber map. Camera transforms, horizontal
shift and lighting are in `asset-manifest.json`. Tread looks along +X with
+Z up, showing the entire upright tire.

## Rebuild all source files (overwrites the original paths)

From the public site root with Blender 5.3.1, Node and the locked npm packages
installed, run in PowerShell (adjust the Blender executable path if needed).

```powershell
& 'D:\Blender\blender.exe' -b --factory-startup --python-exit-code 1 -P scripts/hero-tire/build.py -o "$env:TEMP\bizon-truck-" -F PNG -f 1
node -e "require('sharp')(process.env.TEMP+'/bizon-truck-0001.png').webp({quality:91}).toFile('public/images/hero/truck-1200r20.webp')"
node -e "const s=require('sharp');Promise.all([s('assets/hero-tire/powder.png').resize(1152).webp({quality:85,alphaQuality:68}).toFile('public/models/truck-snow.webp'),s('assets/hero-tire/snow-pbr/snow_02_nor_gl_1k.png').resize(512).webp({lossless:true}).toFile('public/models/truck-snow-normal.webp'),s('assets/hero-tire/snow-pbr/snow_02_rough_1k.png').resize(512).webp({lossless:true}).toFile('public/models/truck-snow-rough.webp')])"
node scripts/hero-tire/check.mjs
```

The Python source (build.py, tread.py, rubber.py, winter.py) regenerates the local, ignored
`assets/hero-tire/truck-1200r20.blend`, including camera, area lights,
Cycles materials and a transparent 1200 px square render setup. The second
camera, Tread detail, is for close inspection. A generated lossless data map
is packed into the .blend. The Blender scene uses meters with millimeter display.
The generator exports `public/models/truck-1200r20.glb` in meters, Y up,
axle along Z, pivot at the origin. GLB includes shared meshes, normals, UVs
on textured surfaces, groove shading in vertex colors and metallic/roughness
materials. There are no cameras, lights, animations, Draco or KTX2 decoders.
The checker reads through Three.js and checks the envelope, center, radial
depth, shared pitches, branding, normal lengths and UV data. Radial rays sample
the blind centre cut, shoulder cut and a solid point on every pitch.

Ship the GLB with `public/models/truck-rubber.png` and `public/models/truck-snow.webp`.
Both renderers use a 512 × 512 linear rubber texture, with height in red and roughness in green. Its
periodic noise layers represent pores, rubber grain and mould flow. The
GLB alone contains base materials. The viewer batches linked copies with
InstancedMesh and captures reflections from procedural studio panels once.
The shadow map updates only when necessary. The homepage uses a black background
without a CMS image behind the wheel. Reduced motion or a failed
load leaves the Cycles poster visible. Only the interactive view loads Three.js.
The Blender exporter samples 48 directions per recessed vertex against three
adjacent pitches. The result is stored in the existing Depth vertex colours.
The WebGL vertex shader offsets the two packed rubber channels together for
each tread instance. Both UV offsets are tied to the wheel during rotation.
The macro key moves to the approached side during the camera transition.
Drag or use the arrow keys to orbit. In tread mode the same input rolls the
tire under the camera. Vertical touch scrolling remains native.

## Winter scene

`winter.py` projects the top triangles of one flat pitch onto a contact tile
and repeats the tile along the direction of travel. Loose snow softens the
edges of the imprint. The Cycles scene has a displaced bed, a packed surface
map and looping flakes in the Snowfall collection. Press Play in Blender.
The print is a fixed short trail. The wheel stays in place during the orbit.

The browser uses the same baked surface, including contact shadow, on a
1.728 × 1.44 m plane in `tireWinter.ts`. Flakes use one depth-tested points
draw with time-based drift and softer foreground particles. Hover stops
only the orbit. Snow fades out
during the transition to the tread close-up. The reduced-motion poster shows
the winter composition without motion.

The browser snow bed keeps its colour/alpha print map and adds 512 × 512
lossless Snow 02 normal-GL and roughness WebP maps. These are non-colour data
maps with repeat UVs. The lit material reacts to the existing studio sources;
the baked contact shade remains the only floor shadow. Colour, normal and
roughness maps share the renderer-capped anisotropy value (up to 2 in compact
mode and 4 otherwise). Poly Haven Snow 02 source maps and CC0 terms are documented in
`assets/hero-tire/snow-pbr/README.md`.

## Verification

Run the focused Vitest tests for HeroTire and MainHero. The Playwright suite
`e2e/hero-tire.spec.ts` needs a locally exported site from the public fixture
build and WebGL2-capable Chromium. It fences network requests to the local
site and fixture responses. Run the fixture build in a disposable copy because
the project's build command rotates existing export directories.

## Reusable product renders

Use `render_views.py` to generate the standard tread, three-quarter, and profile
views from an existing Blender scene without replacing the input `.blend`:

```powershell
& 'D:\Blender\blender.exe' -b 'assets/hero-tire/<model>.blend' --python-exit-code 1 `
  --python 'scripts/hero-tire/render_views.py' -- `
  --output-dir 'assets/hero-tire/renders/<model>'
```

The script uses a collection named `Tire` for bounds when present. Otherwise it
frames visible mesh objects after excluding snow and contact-print stage meshes.
It saves a separate render-kit `.blend` with named `Tread`, `Three-quarter`, and
`Profile` cameras plus 1200 × 1200 Cycles PNGs. The Tread camera looks down at
the crown with the rolling direction vertical in frame; Profile looks along
the wheel axle at the sidewall; Three-quarter shows both sidewall and crown.
Pass `--resolution`, `--samples`, or `--lens` to adjust the render while
keeping the camera convention and dimension-based framing.

For a separate DSR158 tire-only still-render scene, use `render_tire_only.py`.
It removes wheel and winter-stage meshes only from its derived copy, recreates
the light warm-grey model-card studio, tunes rubber surface response, and saves
the `Tread`, `Three-quarter`, and `Profile` cameras plus PNGs and a manifest.
The source blend and public GLB remain inputs; they are not overwritten.

```powershell
& 'D:\Blender\blender.exe' -b 'assets/hero-tire/truck-1200r20.blend' --python-exit-code 1 `
  --python 'scripts/hero-tire/render_tire_only.py' -- `
  --output-dir 'assets/hero-tire/renders/dsr158-tire-only' --resolution 1254 --samples 64
```

To adjust only the saved three-quarter view and match the tire-card angle, use
`update_tire_camera.py`. Preview first; without `--preview`, it replaces only
`final/three-quarter.png` and updates the saved camera metadata and `.blend`.

```powershell
& 'D:\Blender\blender.exe' -b 'assets/hero-tire/renders/dsr158-tire-only/dsr158-tire-only.blend' --python-exit-code 1 `
  --python 'scripts/hero-tire/update_tire_camera.py' -- `
  --output-dir 'assets/hero-tire/renders/dsr158-tire-only' --preview
```
