/** @file Place RFL gas giant discharges on the rotating pressure shells. */
import {gasBoltGLSL, gasBoltProfile, gasBoltSeed, stormHash} from './gas-lightning.js';
import {JUPITER_DEPTHS} from './polar-depth.js';

const WATER_INTERVAL = [.68, .38, .33, .52]; // The rain shafts are most active.
const INTERVAL = [0, 0, 1.85, .5, 1.15, 1.35, 0, 0]; // Seconds between bursts, shortest at 55 bar.
const GREEN = [.09, 1, .43];
const COLORS = [[.83, .92, 1], [1, .8, .08], GREEN];
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5)); // Spread consecutive flashes around the limb.

/** Tank mode has no solver grid. Use the default L8 landmark there. */
function allowsGreen(shell) {
  return shell.level == null ? shell.stage <= 3 : shell.level <= 8;
}

/** Reconstruct a discharge from playback time, including when paused or scrubbing. */
export function lightningEvent(
  shell, // The pressure shell being drawn.
  seconds, // Workbench clock.
  cloudSeed, // Seed saved in the cloud pack.
  focus = shell, // The labelled shell can differ while two shells overlap.
) {
  if (shell.solid || focus.solid || shell.liquid || focus.liquid) return null;
  const {stage} = shell;
  const intervals = shell.water ? WATER_INTERVAL : INTERVAL;
  const interval = intervals[stage];
  if (!interval || !intervals[focus.stage]) return null;
  const epoch = Math.floor((seconds + .14) / interval);
  const seed = gasBoltSeed(epoch, stage, stormHash(cloudSeed));
  const age = seconds + .14 - epoch * interval - stormHash(seed) * .18 * interval;
  const {depth, duration, span} = gasBoltProfile(shell.water ? .55 : stage / (JUPITER_DEPTHS.length - 1));
  const lifetime = Math.min(duration, .7 * interval); // Leave a gap between charcoal bursts.
  if (age < 0 || age >= lifetime) return null;

  const tint = shell.water ? [.54, .74, 1] : COLORS[(epoch + stage + cloudSeed) % (allowsGreen(shell) ? 3 : 2)];
  // Hide an outgoing green strike instead of switching its color mid-flash.
  if (tint === GREEN && !allowsGreen(focus)) return null;
  const y = stormHash(seed + 1) * 1.8 - .9;
  const longitude = stormHash(cloudSeed + stage) * 2 * Math.PI + GOLDEN_ANGLE * epoch;
  const r = Math.sqrt(1 - y * y);
  const origin = [r * Math.cos(longitude), y, r * Math.sin(longitude)];
  const heading = stormHash(seed + 3) * 2 * Math.PI;
  const scale = span / (.36 + .16 * stormHash(seed + 4)); // Body radii per unit on the globe.
  const strength = Math.min(1, age / .025) * (1 - (age / lifetime) ** 2) ** 2;
  return {origin, tint, strength, heading, scale, seed, age, depth, span};
}

export const lightningGLSL = `
${gasBoltGLSL}
uniform vec4 strike; // Body-fixed axis and flash envelope.
uniform vec3 strikeTint; // Color scattered by the clouds.
uniform vec4 strikeView; // Tangent rotation, projection scale and native bolt span.
uniform vec3 strikeEvent; // Seed, age in seconds and normalized birth depth.
vec3 illuminate(vec3 base, vec3 n, vec3 tint){
  if(strike.w<=0.) return base;
  float facing=dot(n,strike.xyz);
  if(abs(facing)<.84) return base;
  vec3 east=normalize(cross(vec3(0.,1.,0.),strike.xyz));
  vec3 north=cross(strike.xyz,east);
  vec2 p=vec2(dot(n,east),dot(n,north))*sign(facing);
  // Look across the radial RFL bolt from the side, centred on the shell's tangent plane.
  p=mat2(strikeView.x,strikeView.y,-strikeView.y,strikeView.x)*p;
  vec3 start=vec3(0.,1.,0.);
  vec3 eye=start+vec3(p*strikeView.z-vec2(0.,.5*strikeView.w),.12);
  vec3 bolt=gasDischarge(eye,vec3(0.,0.,-1.),.24,start,strikeEvent.z,strikeEvent.x,strikeEvent.y,0.);
  float flash=strike.w*smoothstep(.84,.92,abs(facing));
  float bloom=exp(-25.*dot(p,p))*.46+max(0.,bolt.b-bolt.r)*4.;
  return base+flash*(bolt*1.35+tint*bloom);
}`;
