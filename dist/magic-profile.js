/** @file Configure and decode MagIC shells and assign the illustrative Jupiter pressure scale. */
import {magicDeckLevels} from './polar-flow.js';

export const MAGIC_CLOUD_TOP = 2; // The default workbench depth is the third radial sample.
export const JUPITER_PRESSURES_BAR = Object.freeze([
  .75, 1.5, 5, 55, 175, 1000, 10000, 550000,
]); // Arithmetic midpoints in bar, including 100 kbar to 1 Mbar for the final stop.

/** Anchor the four optical decks and four deeper samples once per solver grid.
 * Interpolate log pressure in physical radius, independently of the selected view.
 * The dimensionless convection solver does not predict absolute pressures.
 */
export function jupiterPressureProfile(radii /* MagIC radial coordinates, decreasing inward. */) {
  const top = MAGIC_CLOUD_TOP; // Anchor the ammonia midpoint just beneath the boundary.
  const last = radii.length - 1; // Deepest radial sample.
  const stops = magicDeckLevels(radii, top); // Align with the four default cloud velocities.
  const start = radii[stops.at(-1)]; // Lower boundary of the optical decks.
  const remaining = JUPITER_PRESSURES_BAR.length - stops.length; // Number of thermal landmarks.
  for (let i = 1; i <= remaining; i++) {
    const target = start + (radii[last] - start) * i / remaining; // Spread across the interior.
    const limit = last - (remaining - i); // Reserve one distinct shell for each deeper stop.
    let next = stops.at(-1) + 1; // Nearest available deeper sample.
    while (next < limit && Math.abs(radii[next + 1] - target) < Math.abs(radii[next] - target)) next++;
    stops.push(next);
  }
  return Array.from(radii, (radius, level) => {
    if (level < top) {
      const f = (radii[0] - radius) / (radii[0] - radii[top]); // Upper edge to ammonia midpoint.
      return {pressureBar:.6 * (JUPITER_PRESSURES_BAR[0] / .6) ** f, position:(f - 1) / 2};
    }
    const i = stops.findLastIndex(stop => stop <= level); // Bounding pressure landmark.
    const lower = JUPITER_PRESSURES_BAR[i]; // Smaller pressure in bar.
    if (stops[i] === level) return {pressureBar:lower, position:i};
    const outer = radii[stops[i]]; // Interpolate on the non-uniform radial grid.
    const f = (outer - radius) / (outer - radii[stops[i + 1]]);
    return {pressureBar:lower * (JUPITER_PRESSURES_BAR[i + 1] / lower) ** f, position:i + f};
  });
}
