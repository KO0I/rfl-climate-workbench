import {prepareCloudFlow} from './polar-flow.js';
const TAU = 2 * Math.PI; // One full turn in radians.
const clamp = (
  x /* Value before limiting. */,
  a = 0 /* Lower bound. */,
  b = 1 /* Upper bound. */,
) => Math.max(a, Math.min(b, x)); // Keep samples inside the supported interval.
const smooth = x /* Progress before easing at the endpoints. */ => {
  x = clamp(x);
  return x * x * (3 - 2 * x);
}; // Ease the transition to zero slope at both endpoints.
const normalize = (p /* Vector whose direction should be preserved. */) => {
  const l = Math.hypot(...p) || 1; // Normalize the direction without changing its orientation.
  return p.map((v /* Component before normalization. */) => v / l);
}; // Remove length from a direction vector.
const object = p /* Components read together by `object`. */ => ({x: p[0], y: p[1], z: p[2]}); // Apply the same object operation to `mid` in polar clouds.
function base64(bytes /* Raw payload before decoding or transfer in `base64`. */) {
  let s = ''; // Argument passed to `btoa` by `base64`.
  for (let i = 0; /* Visit each entry in `bytes` in order. */ i < bytes.length; i += 8192) {
    s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(s);
}
function noise(p /* Source entries transformed by `noise`. */, seed /* Keeps procedural samples repeatable across runs. */) {
  const q = p.map(Math.floor); // Additive contribution to `sum`.
  const f = p.map((v /* Component paired with `q`. */, k /* Match the corresponding entry in `q`. */) => smooth(v - q[k])); // Scale factor in `sum`.
  const hash = (
    x /* Position along X for `hash`. */,
    y /* Position along Y for `hash`. */,
    z /* Position along Z for `hash`. */
  ) => {
    let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1442695041) ^ seed; // Combine bits with XOR for `hash`.
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }; // Map the input to a reproducible lookup value.
  let sum = 0; // Carry the accumulated contributions out of `noise`.
  for (let z = 0; /* Track the iteration that contributes to `sum`. */ z < 2; z++) {
    for (let y = 0; /* Row being sampled for `sum`. */ y < 2; y++) {
      for (let x = 0; /* Column being sampled for `sum`. */ x < 2; x++) {
        sum +=
          hash(q[0] + x, q[1] + y, q[2] + z) *
          (x ? f[0] : 1 - f[0]) *
          (y ? f[1] : 1 - f[1]) *
          (z ? f[2] : 1 - f[2]);
      }
    }
  }
  return sum;
}
export function validateFlowState(s /* Supply `regime`, `m` to `validateFlowState`. */) {
  if (
    !s ||
    !['stable', 'polygon', 'chaotic'].includes(s.regime) ||
    !Number.isInteger(s.m) ||
    s.m < 0 ||
    s.m > 10
  ) {
    throw Error('Invalid polar regime');
  }
  for (const k /* Select the matching entry in `s`. */ of ['Ro', 'E', 'time', 'phaseN', 'phaseS']) {
    if (!Number.isFinite(s[k])) {
      throw Error('Invalid flow ' + k);
    }
  }
  if (!(s.Ro > 0 && s.Ro <= 1 && s.E > 0 && s.E <= 0.001)) {
    throw Error('Flow parameters outside export range');
  }
  if (!Array.isArray(s.storms) || s.storms.length > 2) {
    throw Error('Invalid oval storms');
  }
  for (const storm /* Current entry from `s.storms` in `validateFlowState`. */ of s.storms) {
    for (const k /* Select the matching entry in `storm`. */ of ['lat', 'lon', 'sigma', 'gamma', 'age', 'life']) {
      if (!Number.isFinite(storm[k])) {
        throw Error('Invalid storm ' + k);
      }
    }
    if (
      storm.sigma <= 0 ||
      storm.life <= 0 ||
      storm.age < 0 ||
      storm.age > storm.life ||
      Math.abs(storm.lat) > 90
    ) {
      throw Error('Invalid storm bounds');
    }
  }
}
// Extract local contrast from an unlabelled cylindrical photo. Broad lighting
// gradients and the planet's palette stay out of the cloud density signal.
export function cloudPhotoDetail(rgba, {north, south} = {}) {
  const width = 2048, height = 1024;
  if (rgba.length !== width * height * 4) throw Error('Expected a 2048 × 1024 map');
  const luma = new Float32Array(width * height);
  const mean = new Float32Array(luma.length);
  const detail = new Uint8Array(luma.length);
  for (let i = 0; i < luma.length; i++) {
    const j = i * 4;
    luma[i] = (rgba[j] * 0.3 + rgba[j + 1] * 0.59 + rgba[j + 2] * 0.11) * rgba[j + 3] / 255;
  }
  // Polar maps are square, equidistant and reach 45 degrees at each edge.
  // Resample them around the local axis, blending into the cylindrical map
  // between 56 and 64 degrees. Longitude is illustrative for these composites.
  for (const [map, sign] of [[north, 1], [south, -1]]) {
    if (!map) continue;
    if (map.length !== height * height * 4) throw Error('Expected a 1024 × 1024 polar map');
    for (let x = 0; x < width; x++) {
      const lon = ((x + 0.5) / width - 0.5) * TAU;
      const dx = Math.sin(lon), dy = sign * Math.cos(lon);
      for (let row = 0; row < 194; row++) {
        const r = (row + 0.5) * 2;
        const col = Math.floor(height / 2 + r * dx);
        const y = Math.floor(height / 2 + r * dy);
        const j = (y * height + col) * 4;
        const value = (map[j] * .3 + map[j + 1] * .59 + map[j + 2] * .11) * map[j + 3] / 255;
        const i = (sign > 0 ? row : height - 1 - row) * width + x;
        const weight = smooth((194 - row) / 46);
        luma[i] += (value - luma[i]) * weight;
      }
    }
  }
  // A roughly four-degree window. Ignore black gaps and their sharp edges.
  const r = 12;
  const missing = new Uint8Array(luma.length);
  const wrap = x => (x + width) % width;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    let count = 0;
    for (let x = -r; x < width + r; x++) {
      const add = luma[row + wrap(x)];
      const drop = luma[row + wrap(x - 2 * r)];
      if (add > 48) { sum += add; count++; }
      if (x < r) continue;
      missing[row + x - r] = 2 * r + 1 - count;
      mean[row + x - r] = count ? sum / count : 0;
      if (drop > 48) { sum -= drop; count--; }
    }
  }
  for (let x = 0; x < width; x++) {
    let sum = 0;
    let count = 0;
    let gaps = 0;
    for (let y = 0; y < height + r; y++) {
      if (y < height) gaps += missing[y * width + x];
      const add = mean[y * width + x];
      if (add > 0) { sum += add; count++; }
      if (y < r) continue;
      const row = y - r;
      const i = row * width + x;
      const drop = mean[(row - r) * width + x];
      // Exclude polar legends and converge to a common value at both poles.
      const cap = row < height / 2 ? north : south;
      const edge = Math.min(row, height - 1 - row);
      const weight = (cap ? smooth(edge / 20) : smooth((edge - 108) / 52))
        * smooth((luma[i] - 55) / 45)
        * smooth(1 - gaps / (0.4 * (2 * r + 1) ** 2));
      if (row >= r) gaps -= missing[(row - r) * width + x];
      detail[i] = clamp(Math.round(128 + weight * (luma[i] - sum / Math.max(1, count)) * 3.8), 0, 255);
      if (drop > 0) { sum -= drop; count--; }
    }
  }
  return {width, height, encoding: 'base64-r8', data: base64(detail)};
}

export function encodePolarClouds(
  state /* State used to derive `flow`. */,
  {width = 128, seed = 1610, coverage = 0.58, magicWind, magicWinds, magicDowndrafts, detail} = {} /* Caller settings used together in `encodePolarClouds`. */
) {
  validateFlowState(state);
  if (
    ![128, 256].includes(width) ||
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 4294967295 ||
    !Number.isFinite(coverage) ||
    coverage < 0.1 ||
    coverage > 0.95
  ) {
    throw Error('Invalid cloud export settings');
  }
  const height = width / 2; // Scale `width` when computing `count`.
  const winds = state.magic ? (magicWinds ?? [magicWind])
    : state.iceGiant || state.waterGiant ? Array(4).fill(undefined) : [undefined];
  if (![1, 4].includes(winds.length)) throw Error('Provide one wind or four deck winds');
  const downdrafts = state.magic && magicDowndrafts; // One inward velocity sampler per wind plane.
  if (downdrafts && downdrafts.length !== winds.length) throw Error('Expected one downdraft map per wind');
  const flows = winds.map((wind, deck) => prepareCloudFlow(state, wind, deck));
  const count = width * height; // Scale factor in `clouds`.
  const clouds = new Uint8Array(count * 4); // Store clouds contiguously for `encodePolarClouds`.
  const velocities = new Float32Array(count * 3 * flows.length); // Packed storage used to build `wind`.
  const wind = new Uint8Array(count * 4 * flows.length); // Store wind contiguously for `encodePolarClouds`.
  const layers = [1, 0.955, 0.91, 0.865].map((
    radius /* Populate the `radius_ratio` field for `encodePolarClouds`. */,
    i /* Source position for `layers`. */
  ) => ({
    name: state.iceGiant
      ? ['Methane cirrus', 'Concentrated haze and methane snow', 'Hydrogen sulfide clouds', 'Deep storm deck'][i]
      : state.waterGiant ? ['Anvil tops', 'Towering cumulonimbus', 'Torrential rain', 'Sea squalls'][i]
      : ['Upper haze', 'Upper clouds', 'Middle clouds', 'Deep clouds'][i],
    radius_ratio: radius,
    thickness_ratio: 0.025,
    wind_multiplier: flows.length === 4 ? 1 : 1 + i * 0.13,
    coverage_channel: i,
  })); // Supply indexed components to `encodePolarClouds`.
  let maxWind = 0; // Quantity normalized for `scale`.
  for (let y = 0; /* Row being sampled for `lat`. */ y < height; y++) {
    for (let x = 0; /* Column being sampled for `lon`. */ x < width; x++) {
      const lat = (0.5 - y / (height - 1)) * Math.PI; // Angle in radians for `encodePolarClouds`.
      const lon = ((x + 0.5) / width - 0.5) * TAU; // Angle in radians for `encodePolarClouds`.
      const n =
        y === 0
          ? [0, 1, 0]
          : y === height - 1
            ? [0, -1, 0]
            : [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)]; // Bind to `p` when calling `object`.
      const index = y * width + x; // Select the entry in `velocities` for `encodePolarClouds`.
      for (let deck = 0; deck < flows.length; deck++) {
        const v = flows[deck](object(n));
        if (downdrafts) {
          const mask = downdrafts[deck](object(n)); // Optical clearing strength, independent of horizontal shear.
          wind[(deck * count + index) * 4 + 3] = Math.round(255 * mask);
        }
        velocities.set(v, (deck * count + index) * 3);
        maxWind = Math.max(maxWind, Math.abs(v[0]), Math.abs(v[1]), Math.abs(v[2]));
      }
      const poles = state.magic?.poles ?? 'both';
      const tank = poles === 'both' || poles === (lat > 0 ? 'north' : 'south');
      const lock = tank && state.regime === 'polygon' ? smooth((Math.abs(lat) * 180 / Math.PI - 50) / 15) : 0;
      for (let layer = 0; /* Index into `layers` during this pass. */ layer < 4; layer++) {
        const flow = flows[layer] ?? flows[0];
        // Backtrace a seeded spherical noise field through the SAME wind as the
        // displayed globe. Shared low-frequency noise keeps the decks coherent.
        let p = n; // Sample before applying the bounds in `mid`.
        const dt = 0.25 * (1 + (layers[layer].wind_multiplier - 1) * (1 - lock)); // Scale `a` in `encodePolarClouds`.
        for (let step = 0; /* Count the 12 iterations in `encodePolarClouds`. */ step < 12; step++) {
          const a = flow(object(p)); // Supply indexed components to `encodePolarClouds`.
          const mid = normalize(p.map((
            q /* Transform one component of `p` for `encodePolarClouds`. */,
            k /* Match the corresponding entry in `a`. */
          ) => q - a[k] * dt * 0.5)); // Pass the result of `normalize` to `object`.
          const b = flow(object(mid)); // Supply indexed components to `encodePolarClouds`.
          p = normalize(p.map((
            q /* Transform one component of `p` for `encodePolarClouds`. */,
            k /* Match the corresponding entry in `b`. */
          ) => q - b[k] * dt));
        }
        const broad = noise(
          p.map(v /* Component before scaling for `p`. */ => v * 9),
          seed,
        ); // Starting value for `bands`.
        const small = detail ? 0 : noise(
          p.map(v /* Component before scaling for `p`. */ => v * 28 + layer * 0.41),
          seed + 31,
        ); // Scale factor in `density`.
        const filaments = detail ? 0 : noise(
          p.map(v /* Component before scaling for `p`. */ => v * 65 + layer * 0.17),
          seed + 73,
        ); // Scale factor in `density`.
        const bands = 0.5 + 0.5 * Math.sin(Math.asin(clamp(p[1], -1, 1)) * 34 + 4 * (broad - 0.5)); // Scale factor in `density`.
        // With resolved photo detail, keep the low-resolution mask broad.
        // Use the same half-peak speed boundary as the concentric shell view.
        const velocity = (Math.min(layer, flows.length - 1) * count + index) * 3;
        const speed = Math.hypot(velocities[velocity], velocities[velocity + 1], velocities[velocity + 2]);
        const jet = smooth((speed - 0.045) / 0.09);
        const density = detail
          ? 0.38 + broad * 0.14 + bands * 0.055 + jet * 0.06 + layer * 0.012
          : broad * 0.52 + small * 0.22 + filaments * 0.1 + bands * 0.16; // Starting value for `clouds`.
        clouds[index * 4 + layer] = Math.round(
          255 * smooth((density - (1 - coverage) * 0.72) / 0.35),
        );
      }
    }
  }
  const scale = Math.max(1e-6, maxWind / 127); // Divisor for `wind`.
  for (let i = 0; /* Select the current entry in `wind`. */ i < count * flows.length; i++) {
    for (let k = 0; /* Select the current entry in `wind`. */ k < 3; k++) {
      wind[i * 4 + k] = clamp(Math.round(velocities[i * 3 + k] / scale) + 128, 1, 255);
    }
    if (!downdrafts) wind[i * 4 + 3] = 255;
  }
  return {
    format: 'rfl-polar-clouds',
    version: 1,
    model: 'kinematic appearance; cloud density and layer depths are artistic',
    coordinates: {
      frame: 'body-local',
      north: '+Y',
      longitude_zero: '+X',
      positive_longitude: 'toward +Z',
      grid: 'equirectangular',
      row_order: 'north-to-south',
      longitude_samples: 'cell centers: ((x+0.5)/width-0.5)*2*pi',
      latitude_samples: 'pole-inclusive: (0.5-y/(height-1))*pi',
    },
    width,
    height,
    seed,
    coverage,
    ...(detail ? {detail} : {}),
    flow_state: JSON.parse(JSON.stringify(state)),
    layers,
    density: {
      encoding: 'base64-rgba8',
      channels: 'one coverage layer per RGBA channel; value/255',
      data: base64(clouds),
    },
    wind: {
      encoding: 'base64-rgba8',
      channels: downdrafts ? 'RGB = body-local tangent XYZ; A = downdraft' : 'RGB = body-local tangent XYZ; A unused',
      ...(downdrafts ? {downdraft: 'inward-rms-v1'} : {}),
      bias: 128,
      scale,
      units: 'unit-sphere displacement per animation second',
      data: base64(wind.subarray(0, count * 4)),
      ...(flows.length === 4 ? {inner: [1, 2, 3].map(layer => ({
        encoding: 'base64-rgba8',
        data: base64(wind.subarray(layer * count * 4, (layer + 1) * count * 4)),
      }))} : {}),
    },
    animation: {
      suggested_time_scale: (state.iceGiant || state.waterGiant) && !state.magic ? .08 : .05,
      renewal_seconds: 16,
      mode: 'frozen snapshot wind; two-phase advection',
      notes: state.magic
        ? 'Baked MagIC horizontal wind with optional tank caps. Playback uses the encoded wind map.'
        : 'Live oval storms are captured at their current age. No future random storms are generated. Flow recipe retains current phases for analytic reuse.',
    },
  };
}
export function decodePolarClouds(pack /* Supply `format`, `version` to `decodePolarClouds`. */) {
  if (pack?.format !== 'rfl-polar-clouds' || pack.version !== 1) {
    throw Error('Unsupported polar cloud pack');
  }
  if (![128, 256].includes(pack.width) || pack.height !== pack.width / 2) {
    throw Error('Invalid cloud dimensions');
  }
  if (
    pack.coordinates?.frame !== 'body-local' ||
    pack.coordinates?.north !== '+Y' ||
    pack.coordinates?.grid !== 'equirectangular'
  ) {
    throw Error('Unsupported cloud coordinates');
  }
  validateFlowState(pack.flow_state);
  if (!Array.isArray(pack.layers) || pack.layers.length !== 4) {
    throw Error('Four cloud layers required');
  }
  for (const [i, l] /* Pair each entry with its source key during `decodePolarClouds`. */ of pack.layers.entries()) {
    if (
      l.coverage_channel !== i ||
      ![l.radius_ratio, l.thickness_ratio, l.wind_multiplier].every(Number.isFinite) ||
      l.radius_ratio <= 0 ||
      l.thickness_ratio <= 0 ||
      l.wind_multiplier <= 0
    ) {
      throw Error('Invalid layer');
    }
  }
  if (pack.wind?.bias !== 128 || !Number.isFinite(pack.wind.scale) || pack.wind.scale <= 0) {
    throw Error('Invalid wind scale');
  }
  function bytes(field /* Supply `encoding`, `data` to `bytes`. */) {
    if (
      field?.encoding !== 'base64-rgba8' ||
      typeof field.data !== 'string' ||
      field.data.length !== Math.ceil((pack.width * pack.height * 4) / 3) * 4
    ) {
      throw Error('Invalid texture encoding');
    }
    const data = Uint8Array.from(atob(field.data), c /* Read one entry from `Uint8Array` in source order. */ => c.charCodeAt(0)); // Guard against invalid input in `bytes`.
    if (data.length !== pack.width * pack.height * 4) {
      throw Error('Invalid texture size');
    }
    return data;
  }
  const decoded = {pack, density: bytes(pack.density), wind: bytes(pack.wind)};
  if (pack.wind.inner !== undefined) {
    if (!Array.isArray(pack.wind.inner) || pack.wind.inner.length !== 3) throw Error('Expected three inner winds');
    const stride = decoded.wind.length;
    const stacked = new Uint8Array(stride * 4);
    stacked.set(decoded.wind);
    for (let i = 0; i < 3; i++) stacked.set(bytes(pack.wind.inner[i]), (i + 1) * stride);
    decoded.wind = stacked;
  }
  if (pack.detail !== undefined) {
    const d = pack.detail;
    const size = 2048 * 1024;
    if (d?.encoding !== 'base64-r8' || d.width !== 2048 || d.height !== 1024 ||
        typeof d.data !== 'string' || d.data.length !== Math.ceil(size / 3) * 4) {
      throw Error('Invalid cloud detail map');
    }
    const raw = atob(d.data);
    if (raw.length !== size) throw Error('Invalid cloud detail length');
    decoded.detail = new Uint8Array(size);
    for (let i = 0; i < size; i++) decoded.detail[i] = raw.charCodeAt(i);
  }
  return decoded;
}
function sample(texture, width, height, n, channels = 4) {
  n = normalize(n);
  const x = (Math.atan2(n[2], n[0]) / TAU + 0.5) * width - 0.5; // Supply the value used to compute `ix` in polar clouds.
  const v = 0.5 - Math.asin(clamp(n[1], -1, 1)) / Math.PI;
  const y = channels === 1 ? v * height - 0.5 : v * (height - 1);
  const ix = Math.floor(x); // Select the enclosing interval for polar clouds.
  const iy = Math.floor(y); // Sample before applying the bounds for polar clouds.
  const fx = x - ix; // Scale factor in `weight`.
  const fy = y - iy; // Scale factor in `weight`.
  const result = [0, 0, 0, 0]; // Supply indexed components to polar clouds.
  for (let dy = 0; /* Sample before applying the bounds in `weight`. */ dy < 2; dy++) {
    for (let dx = 0; /* Track the iteration that contributes to `weight`. */ dx < 2; dx++) {
      const xx = (((ix + dx) % width) + width) % width; // Select the entry in `texture` for polar clouds.
      const yy = clamp(iy + dy, 0, height - 1); // Select the entry in `texture` for polar clouds.
      const weight = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy); // Scale the contribution to the combined result.
      for (let c = 0; /* Index into `result` during this pass. */ c < channels; c++) {
        result[c] += texture[(yy * width + xx) * channels + c] * weight;
      }
    }
  }
  return result;
}
/** Read one tangent wind from a decoded atlas at a body-local unit direction. */
export function samplePolarWind({pack, wind}, n, layer) {
  const start = pack.wind.inner ? layer * pack.width * pack.height * 4 : 0;
  const gain = pack.wind.scale * pack.layers[layer].wind_multiplier;
  const v = sample(wind.subarray(start), pack.width, pack.height, n).slice(0, 3).map(c => (c - 128) * gain);
  const radial = n.reduce((sum, x, i) => sum + x * v[i], 0);
  return v.map((component, i) => component - n[i] * radial);
}

export function samplePolarCoverage(
  decoded /* Supply the components unpacked as `p, density, wind`. */,
  normal /* Contribute to the magnitude measured by `samplePolarCoverage`. */,
  layer = 0 /* Select the entry in `p.layers` for `samplePolarCoverage`. */,
  animationSeconds = 0 /* Guard against invalid input in `samplePolarCoverage`. */
) {
  if (
    !Number.isInteger(layer) ||
    layer < 0 ||
    layer > 3 ||
    !Number.isFinite(animationSeconds) ||
    normal.length !== 3 ||
    !normal.every(Number.isFinite) ||
    Math.hypot(...normal) === 0
  ) {
    throw Error('Invalid cloud sample');
  }
  const {pack: p, density} = decoded;
  const n = normalize(normal); // Keep the direction of `normal` at unit length.
  const v = samplePolarWind(decoded, n, layer);
  const t = ((animationSeconds % 16) + 16) % 16; // Additive term for `a`.
  const a = ((t + 8) % 16) - 8; // Angle in radians for `samplePolarCoverage`.
  const b = t - 8; // Supply the operand for `read` in `samplePolarCoverage`.
  const w = 0.5 + 0.5 * Math.cos((a * Math.PI) / 8); // Multiplicative factor for `samplePolarCoverage`.
  const read = dt => {
    const q = normalize(n.map((x, k) => x - v[k] * dt));
    const cover = sample(density, p.width, p.height, q)[layer] / 255;
    if (!decoded.detail) return cover;
    const contrast = sample(decoded.detail, p.detail.width, p.detail.height, q, 1)[0];
    return clamp(cover * (1 + 0.72 * (contrast - 128) / 128));
  };
  return read(a) * w + read(b) * (1 - w);
}
// WebGL2: upload decoded.density and decoded.wind as RGBA8, LINEAR filtering,
// REPEAT in S, CLAMP_TO_EDGE in T, UNPACK_FLIP_Y_WEBGL=false, no sRGB conversion.
export const polarCloudGLSL = `
uniform highp sampler2D uPolarDensity,uPolarWind;
uniform vec2 uPolarSize;
uniform float uPolarWindScale,uPolarStacked;
uniform float uPolarDowndrafts; // Only tagged MagIC packs carry inward flow in wind alpha.
uniform vec4 uPolarLayerFlow,uPolarRadii,uPolarThickness;
vec2 polarUV(vec3 n){n=normalize(n);float lon=dot(n.xz,n.xz)<1.e-16?0.:atan(n.z,n.x);return vec2(lon/6.28318530718+.5,(.5-atan(n.y,length(n.xz))/3.14159265359)*(uPolarSize.y-1.)/uPolarSize.y+.5/uPolarSize.y);}
// Explicit interpolation keeps signed wind precision before backtracing.
// RGBA8 hardware filtering may round a half-byte into a large angular error.
vec4 polarFlowAt(vec3 n,int layer){
 vec2 p=polarUV(n)*uPolarSize-.5,f=fract(p);ivec2 q=ivec2(floor(p)),size=ivec2(uPolarSize);
 int x0=(q.x%size.x+size.x)%size.x,x1=(x0+1)%size.x,y0=clamp(q.y,0,size.y-1),y1=clamp(q.y+1,0,size.y-1);
 if(uPolarStacked>.5){y0+=layer*size.y;y1+=layer*size.y;}
 vec4 a=mix(texelFetch(uPolarWind,ivec2(x0,y0),0),texelFetch(uPolarWind,ivec2(x1,y0),0),f.x);
 vec4 b=mix(texelFetch(uPolarWind,ivec2(x0,y1),0),texelFetch(uPolarWind,ivec2(x1,y1),0),f.x);
 vec4 flow=mix(a,b,f.y);
 // Stretch the clearing downwind along the belt, without filtering the velocity.
 if(uPolarDowndrafts>.5&&layer<2&&abs(n.y-.106)<.09){
  vec2 uv=vec2(p.x+.5,mix(float(y0),float(y1),f.y)+.5)/vec2(textureSize(uPolarWind,0));
  float trail=textureLod(uPolarWind,uv-vec2(.008,0.),0.).a;
  flow.a=max(flow.a,.56*trail*(1.-smoothstep(.016,.075,abs(n.y-.106))));
 }
 flow.a*=uPolarDowndrafts;
 return flow;
}
vec3 polarWindAt(vec3 n,int layer){return polarFlowAt(n,layer).rgb;}
// The PJ57 clearings stretch along the northern belt edge near 6 N.
// Weaker subsidence can show through here, but still needs inward flow.
float polarOpening(float down,vec2 field,float north){
 float belt=1.-smoothstep(.006,.046,abs(north-.106+.032*field.y));
 float inward=mix(smoothstep(.29,.92,down),smoothstep(.025,.21,down),belt);
 // Advected contrast and coverage veil the coarse wind grid with fine wisps.
 float veil=smoothstep(-.42,.17,field.y+.16*(field.x-.5));
 return inward*(1.-veil);
}
vec3 polarBlue(vec3 cloud,float opening,float column,float day){
 // Relative brightness and channel ratios of blue-gray PJ57 windows.
 // Preserve the local lighting and relief, including the night side.
 float light=mix(dot(cloud,vec3(.28,.58,.14)),.65*day,.55);
 vec3 sky=light*mix(1.,.82,opening)*vec3(.925,1.027,1.039);
 return mix(cloud,sky,smoothstep(.03,.86,opening)*column);
}
float polarChannel(vec4 c,int layer){return layer==0?c.r:layer==1?c.g:layer==2?c.b:c.a;}
uniform highp sampler2D uGasPhoto;
uniform float uGasHasPhoto;
// The photo supplies contrast only inside the modeled cloud footprint.
// Keep the photo on its own pixel grid instead of stretching the wind texels.
vec2 polarSample(vec3 n,int layer){
 vec2 uv=polarUV(n);
 float cover=polarChannel(texture(uPolarDensity,uv),layer);
 float relief=0.;
 if(uGasHasPhoto>.5){
  uv.y=.5-atan(n.y,length(n.xz))/3.14159265359;
  relief=(texture(uGasPhoto,uv).r*255.-128.)/128.;
  cover=clamp(cover*(1.+.72*relief),0.,1.);
 }
 return vec2(cover,relief);
}
// Each sample renews while its weight is zero. The decks and their local
// billows use the same offsets and crossfade, including at a clock wrap.
vec3 polarWindPhases(float animationSeconds){
 float t=mod(animationSeconds,16.),a=mod(t+8.,16.)-8.;
 return vec3(a,t-8.,.5+.5*cos(a*3.14159265359/8.));
}
vec2 polarAdvected(vec3 n,int layer,vec3 wind,float animationSeconds){
 vec3 phases=polarWindPhases(animationSeconds);
 vec2 first=polarSample(normalize(n-wind*phases.x),layer);
 vec2 second=polarSample(normalize(n-wind*phases.y),layer);
 return mix(second,first,phases.z);
}
float polarCoverage(vec3 bodyNormal,int layer,float animationSeconds){
 vec3 n=normalize(bodyNormal),v=(polarWindAt(n,layer)*255.-128.)*uPolarWindScale*polarChannel(uPolarLayerFlow,layer);
 v-=n*dot(n,v);
 return polarAdvected(n,layer,v,animationSeconds).x;
}
float polarVolume(vec3 bodyPositionOverRadius,float animationSeconds){
 float radius=length(bodyPositionOverRadius);if(radius<.0001)return 0.;
 float density=0.;
 for(int layer=0;layer<4;layer++){
  float h=abs(radius-polarChannel(uPolarRadii,layer))/(.5*polarChannel(uPolarThickness,layer));
  if(h<1.)density+=polarCoverage(bodyPositionOverRadius,layer,animationSeconds)*(1.-smoothstep(.55,1.,h));
 }
 return density;
}
`; // Shader source for polar cloud at program creation.

export function samplePolarVolume(
  decoded /* Provide `pack` for `density`. */,
  bodyPositionOverRadius /* Supply `normal` to `samplePolarCoverage`. */,
  animationSeconds = 0 /* Adjust the running value of `density`. */
) {
  const radius = Math.hypot(...bodyPositionOverRadius); // Combined magnitude for `samplePolarVolume`.
  if (radius === 0) {
    return 0;
  }
  let density = 0; // Amount of material represented by the sample in `samplePolarVolume`.
  for (let i = 0; /* Index into `decoded.pack.layers` for `density`. */ i < 4; i++) {
    const l = decoded.pack.layers[i]; // Supply `radius_ratio`, `thickness_ratio` to `samplePolarVolume`.
    const h = Math.abs(radius - l.radius_ratio) / (l.thickness_ratio * 0.5); // Starting value for `density`.
    if (h < 1) {
      density +=
        samplePolarCoverage(decoded, bodyPositionOverRadius, i, animationSeconds) *
        (1 - smooth((h - 0.55) / 0.45));
    }
  }
  return density;
}
// Caller chooses texture units and program, and calls bind while that program
// is current. Creation restores GL bindings and pixel-upload state.
export function uploadPolarCloudTextures(
  gl /* WebGL context that owns the GPU resources. */,
  decoded /* Supply `density`, `wind` to `uploadPolarCloudTextures`. */,
) {
  const oldTexture = gl.getParameter(gl.TEXTURE_BINDING_2D); // Restore the previous texture binding 2 d after the pass.
  const oldFlip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL); // Restore the previous unpack flip y webgl after the pass.
  const oldAlignment = gl.getParameter(gl.UNPACK_ALIGNMENT); // Restore the previous unpack alignment after the pass.
  const textures = []; // Collect successive `texture` entries for `uploadPolarCloudTextures`.
  if (gl.getError() !== gl.NO_ERROR) {
    throw Error('GPU has a pending error; retry the cloud import');
  }
  try {
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const images = [decoded.density, decoded.wind];
    if (decoded.detail) images.push(decoded.detail);
    for (const data /* Pair with `gl.TEXTURE_2D` in `gl.texImage2D`. */ of images) {
      const detail = data === decoded.detail;
      const texture = gl.createTexture(); // Own the GPU image until the render resources are released.
      if (!texture) {
        throw Error('Cloud texture allocation failed');
      }
      textures.push(texture);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        detail ? gl.R8 : gl.RGBA8,
        detail ? decoded.pack.detail.width : decoded.pack.width,
        detail ? decoded.pack.detail.height : decoded.pack.height * (data === decoded.wind && decoded.pack.wind.inner ? 4 : 1),
        0,
        detail ? gl.RED : gl.RGBA,
        gl.UNSIGNED_BYTE,
        data,
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, detail ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      if (detail) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (gl.getError() !== gl.NO_ERROR) {
        throw Error('GPU cloud texture upload failed');
      }
    }
  } catch (error /* Keep the failure available to the `uploadPolarCloudTextures` handler. */) {
    for (const t /* Current entry from `textures` in `uploadPolarCloudTextures`. */ of textures) {
      gl.deleteTexture(t);
    }
    throw error;
  } finally {
    gl.bindTexture(gl.TEXTURE_2D, oldTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, oldFlip);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, oldAlignment);
  }
  const locations = new Map(); // Look up `cache` by `program`.
  return {
    textures,
    bind(
      program /* Linked program whose inputs are being resolved in `cache`. */,
      densityUnit /* Density unit passed to `gl.uniform1i` for `bind`. */,
      windUnit /* Wind unit passed to `gl.uniform1i` for `bind`. */
    ) {
      const units = decoded.detail ? [densityUnit, windUnit, 10] : [densityUnit, windUnit];
      const max = gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS); // Query the active max texture image units.
      if (
        !units.every(v /* Entry required to pass the check on `bind`. */ => Number.isInteger(v) && v >= 0 && v < max) ||
        new Set(units).size !== units.length
      ) {
        throw Error('Choose distinct available texture units');
      }
      let cache = locations.get(program); // Value stored in `locations`.
      if (!cache) {
        cache = new Map();
        locations.set(program, cache);
      }
      const loc = name /* Lookup key for `cache`. */ => {
        if (!cache.has(name)) {
          cache.set(name, gl.getUniformLocation(program, name));
        }
        return cache.get(name);
      }; // Apply the same loc operation to `uPolarDensity` in `bind`.
      const active = gl.getParameter(gl.ACTIVE_TEXTURE); // Query the active active texture.
      for (const [i, unit] /* Related values from one iteration of `bind`. */ of units.entries()) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, textures[i]);
      }
      gl.activeTexture(active);
      gl.uniform1i(loc('uGasPhoto'), decoded.detail ? 10 : densityUnit);
      gl.uniform1f(loc('uGasHasPhoto'), decoded.detail ? 1 : 0);
      gl.uniform1i(loc('uPolarDensity'), densityUnit);
      gl.uniform1i(loc('uPolarWind'), windUnit);
      gl.uniform2f(loc('uPolarSize'), decoded.pack.width, decoded.pack.height);
      gl.uniform1f(loc('uPolarDowndrafts'), +(decoded.pack.wind.downdraft === 'inward-rms-v1'));
      gl.uniform1f(loc('uPolarStacked'), decoded.pack.wind.inner ? 1 : 0);
      gl.uniform1f(loc('uPolarWindScale'), decoded.pack.wind.scale);
      for (const [name, key] /* Related values from one iteration of `bind`. */ of [
        ['uPolarLayerFlow', 'wind_multiplier'],
        ['uPolarRadii', 'radius_ratio'],
        ['uPolarThickness', 'thickness_ratio'],
      ]) {
        gl.uniform4fv(
          loc(name),
          decoded.pack.layers.map(l /* Read one entry from `decoded.pack.layers` in source order. */ => l[key]),
        );
      }
    },
    dispose() {
      for (const t /* Current entry from `textures` in `dispose`. */ of textures) {
        gl.deleteTexture(t);
      }
    },
  };
}
