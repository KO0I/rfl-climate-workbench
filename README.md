# Planetary Climate Workbench

A static browser workbench for procedural terrain, rocky-world climate, upper
atmospheres, MagIC gas-shell experiments, and animated Saturn/Jupiter cutaways.
Includes the site theme, detailed Jupiter cloud tops, and glass/glowing interiors.

## Polar storms

Choose **Water giant · thunderstorms** to descend through anvil tops, towering cumulonimbus, torrential rain and sea squalls. **Lightning** controls the flashes in **RFL clouds**. The last three stops show a fictional methane sea over liquid ammonia and the same impactable glass as the ice giant. Only the four air layers contribute winds to the exported pack.

Open **Polar storms** for the ice giant. Use **Contour lines** to trace the half-peak wind speed on each shell and the spinning polygon at the pole. **Streamlines** shows the same winds across concentric shells. Use **Deeper** and **Shallower** to inspect five atmospheric layers, or follow **Auto descent** to the sixth stop, **Metallized water ice**. In **RFL clouds**, choose **Impact ice** to strike the center of the globe. Blue-white lightning forks above the glass for three seconds. Use **Lightning** to hide the discharge. The fractures cool and rotate with the ice. The solid boundary has no winds and is excluded from the four-channel cloud export. The **Class I** preset retains the Jupiter pressure guide, and the Saturn and Jupiter cutaways remain in the model selector.

In **RFL clouds**, high methane cirrus casts blue shadows that race over the concentrated haze. Methane snow falls below that haze into the thickest bank of clouds, formed from hydrogen sulfide. Winds slow with depth while the polar jet stays aligned. Snow shares the haze wind map. The storm deck fades to indigo, with blue flashes lighting the clouds from within. During descent the last daylight disappears before the red-orange veins in the ice come into view. The palette at depth is an artistic interpretation.

For computed winds, expand **Advanced Weather: magIC** below the globe. Run the solver, choose a developed frame and depth, and select **Send wind to Polar Storms**. This captures the selected winds and folds the solver away. Use **Tank pattern over MagIC** to choose which caps retain the laboratory jet.

## Run locally

From this directory:

```sh
python3 -m http.server 8000 --directory dist
```

Open <http://localhost:8000/>. On Windows, `py -m http.server 8000 --directory dist`
also works. Opening `index.html` directly with `file://` will not load its modules
and simulation assets correctly.

The browser runs the single-threaded numerical engines inside Web Workers.
The current engines do not require SharedArrayBuffer, COOP, or COEP headers.
The worker loader's `credentials: 'same-origin'` also works on public static
hosting; it does not require a ChatGPT session there.

## Terrestrial biome layer (experimental)

Choose **Terrestrial biomes · 18 regions** in the global "Wrap / map layer"
selector to view terrestrial vegetation classes from the supplied legend.
Available for cool, temperate and warm rocky worlds on the map and globe.

The initial map uses latitude, elevation and seeded geographic variation.
During ExoPlaSim runs it also uses accumulated air temperatures and cloud cover.
**Cloud cover is not rainfall.** Moisture is still an illustrative proxy, so
all biome distributions remain provisional. Quantitative ecology requires
long-term precipitation, evapotranspiration, soil moisture, seasons and
an equilibrated climate. Biomes are display metadata, not an ExoPlaSim input,
and do not change terrain elevation, albedo or the 5 x 4 palette sprite.

ExoPlaSim JSON downloads include a `biome_layer` with 18 IDs and colors,
latitude-major classification cells and water code 255. The older
Terrain Solver `solver.biomes` region IDs are distinct from these
ecological categories. Neither grid resolves individual trees or grasslands;
surface streaming should use these codes as coarse biome guidance.

Regression checks: `node scripts/test-biomes.mjs`.

## Contents

| Path | Purpose |
| --- | --- |
| `dist/` | Complete, ready-to-host app |
| `model/` | Fortran/C sources, boundary data, and provenance |
| `scripts/` | Build tools and existing verification scripts |
| `integration/chipchirp/pages.yml` | Deployment workflow to copy into the website repository |
| `LICENSES.md` | Component-specific licensing references |

Edit HTML, CSS, and application JavaScript directly in `dist/`. No frontend build
is needed for these changes. If changing Fortran/C model code, rebuild the affected
engine using the instructions in `DEVELOPMENT.md` and `model/magic/BROWSER.md`,
then commit the updated generated files in `dist/` alongside their source.

Existing tests use Node.js 24 or later; some compare against native C and need a C
compiler. They are optional for publishing an unchanged release. See
`DEVELOPMENT.md` for commands and computational limits.

## Release provenance

Exported September 17, 2026 from the deployed Chipchirp-theme release, source
revision `9fa00d648ca090182add4cec66af6f7b27d9179a`.
The export adds GitHub documentation and a website workflow, fixes the verification
page's back link for subdirectory hosting, and refreshes its bundled source ZIP.
The simulation and rendering code is unchanged. No existing Git history or
Sites-specific hosting configuration is included.

## Licenses

This distribution includes components under different licenses. Retain their
source and license files. See [LICENSES.md](LICENSES.md); a single blanket MIT
license would not describe the included numerical engines.
