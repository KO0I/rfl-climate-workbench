// Shared, body-local spherical wind field for the globe and RFL export.
// Velocities are unit-sphere displacement per animation second, not m/s.
const D2R=Math.PI/180 /* Convert degree inputs to radians. */,GY0=13 /* Scale factor in `GA0`. */,GDEL=3.3 /* Scale factor in `GA0`. */,GSIG=4.3 /* Scale factor in `GA0`. */,GMAX=40 /* Determine which entries to skip in polar flow. */,GSPEED=1.6; // Scale `v` in polar flow.
const KHW=4 /* Scale factor in `uKh`. */,KHK=12 /* Scale factor in `vKh`. */,KHB=180/7.3 /* Scale `b` in `d`. */,KHA=.009; // Scale factor in `khAmp`.
const clamp=(
  v /* Sample before applying the bounds. */,
  lo /* Minimum permitted result. */,
  hi /* Maximum permitted result. */
)=>Math.min(hi,Math.max(lo,v)); // Keep samples inside the supported interval.
export function preparePolarFlow(state /* Provide `storms` for `info`. */){
 const {Ro,E,time,phaseN,phaseS}=state /* Take the related values from `state` for `preparePolarFlow`. */,info=state; // Supply `regime`, `m` to `preparePolarFlow`.
 const gstorms=state.storms.map(s /* Read `lat`, `lon` for `gstorms`. */=>{const la=s.lat*D2R /* Angle in radians for `preparePolarFlow`. */,lo=s.lon*D2R; /* Angle in radians for `preparePolarFlow`. */return {...s,cx:Math.cos(la)*Math.cos(lo),cy:Math.sin(la),cz:Math.cos(la)*Math.sin(lo)};}); // Supply entries to iterate over in `preparePolarFlow`.
 const bandSpeed=latDeg /* Angle in radians for `bandSpeed`. */=>(6+8*Math.min(1,Ro))*Math.sin(7.3*latDeg*D2R)*Math.pow(Math.max(.02,Math.cos(latDeg*D2R)),.55); // Calculate band speed consistently for `preparePolarFlow`.
  const m=info.regime==='polygon'?info.m:3; // Multiplicative factor for `a`.
  const GOs=.45+.55*Math.min(1,Ro); // same spin rate as the dye plate
  const GA0=.55*GOs*GY0*GSIG*GSIG/(4*GDEL); // Multiplicative factor for `gA`.
  let gA=0; // Scale `g` in `vr`.
  if(info.regime==='chaotic')gA=GA0*(.7+.45*Math.sin(1.7*time)+.25*Math.sin(3.1*time+1));
  else if(info.regime==='polygon'){const excess=Ro/(27*Math.pow(E,.72)); /* Starting value for `gA`. */gA=GA0*Math.min(1.5,Math.max(.35,.4+.3*(excess-1)));}
  const khAmp=KHA*(.5+.5*Math.min(1,Ro)); // Scale `khEnv` when computing `amp`.
  const khEnv=[] /* Collect successive `Math.pow` entries for `amp`. */,khPh=[]; // Collect kh ph in insertion order for `preparePolarFlow`.
  for(let b=-2; /* Append to `khEnv` in emission order. */b<=2;b++){khEnv.push(Math.pow(Math.max(0,Math.sin(.21*time+b*2.13)),1.6));khPh.push((b%2?1:-1)*.06*time+b*1.7);}
 return function sample(p /* Supply `y`, `z` to `lat`. */){
   const lat=Math.asin(clamp(p.y,-1,1)) /* Quantity normalized for `latDeg`. */,latDeg=lat/D2R /* Additive contribution to `gDeg`. */,lon=Math.atan2(p.z,p.x); // Locate the sample east or west of the reference meridian.
   const sLat=Math.sin(lat) /* Scale factor in `eNx`. */,cLat=Math.cos(lat); // Adjust the running value of `eNy`.
   const eEx=-Math.sin(lon) /* Sine contribution for `preparePolarFlow`. */,eEz=Math.cos(lon); // Cosine contribution for `preparePolarFlow`.
   const eNx=-sLat*Math.cos(lon) /* Scale `vKh` in `vx`. */,eNy=cLat /* Scale `vKh` in `vy`. */,eNz=-sLat*Math.sin(lon); // Scale `vKh` in `vz`.
   const ub=bandSpeed(latDeg); // Scale `eEx` in `vx`.
   let vx=ub*eEx /* Supply the operand for `map` in `preparePolarFlow`. */,vy=0 /* Supply the operand for `map` in `preparePolarFlow`. */,vz=ub*eEz; // Supply the operand for `map` in `preparePolarFlow`.
   let uKh=0 /* Scale `eEx` in `vx`. */,vKh=0; // Scale `eNx` in `vx`.
   for(let b=-2; /* Index into `khEnv` for `amp`. */b<=2;b++){
    const d=latDeg-b*KHB; // Scale factor in `uKh`.
    if(d<-3*KHW||d>3*KHW||khEnv[b+2]<.01)continue;
    const eb=Math.exp(-(d/KHW)*(d/KHW)) /* Scale factor in `uKh`. */,aw=KHK*(lon-khPh[b+2]) /* Adjust the running value of `uKh`. */,amp=khAmp*khEnv[b+2]; // Scale factor in `uKh`.
    uKh+=amp*(2*d/(KHW*KHW*D2R))*eb*Math.cos(aw)/D2R;
    vKh+=-amp*KHK*eb*Math.sin(aw)/Math.max(cLat,.35)/D2R;
   }
   vx+=uKh*eEx+vKh*eNx;vy+=vKh*eNy;vz+=uKh*eEz+vKh*eNz;
   for(let pole=0; /* Track the iteration that contributes to `gDeg`. */pole<2;pole++){
    const gDeg=pole?90+latDeg:90-latDeg; // Determine which entries to skip in `preparePolarFlow`.
    if(gDeg>=GMAX)continue;
    const r=Math.max(gDeg,1.3) /* Apply the lower limit for `preparePolarFlow`. */,x2=(r-GY0)/GSIG /* Multiplicative factor for `g`. */,g=Math.exp(-x2*x2); // Apply the exponential response for `preparePolarFlow`.
    const a=m*((pole?-1:1)*lon-(pole?phaseS:phaseN)); // Angle in radians for `preparePolarFlow`.
    const vr=-gA*g*m*Math.sin(a)/r; // Scale `os` in `vx`.
    const vt=r*GOs*(-Math.tanh((r-GY0)/GDEL))+gA*g*2*(r-GY0)/(GSIG*GSIG)*Math.cos(a); // Scale `as` in `vx`.
    const os=pole?1:-1 /* Scale `vr` in `vx`. */,as=pole?-1:1; // south: outward is northward, spin mirrored
    vx+=vr*os*eNx+vt*as*eEx;vy+=vr*os*eNy;vz+=vr*os*eNz+vt*as*eEz;
   }
   for(const s /* Sample before applying the bounds in `fade`. */ of gstorms){
    const dot=clamp(p.x*s.cx+p.y*s.cy+p.z*s.cz,-1,1); // Supply the value used to compute `d` in `preparePolarFlow`.
    const d=Math.acos(dot)/D2R; // Determine which entries to skip in `preparePolarFlow`.
    if(d>=4*s.sigma)continue;
    let tx=s.cy*p.z-s.cz*p.y /* Contribute to the magnitude measured by `preparePolarFlow`. */,ty=s.cz*p.x-s.cx*p.z /* Contribute to the magnitude measured by `preparePolarFlow`. */,tz=s.cx*p.y-s.cy*p.x; // Contribute to the magnitude measured by `preparePolarFlow`.
    const tl=Math.hypot(tx,ty,tz)||1; /* Supply the value used to compute `tx` in `preparePolarFlow`. */tx/=tl;ty/=tl;tz/=tl;
    const fade=Math.sin(Math.PI*s.age/s.life); // Sine contribution for `preparePolarFlow`.
    const w=s.gamma*(d/s.sigma)*Math.exp(-d*d/(2*s.sigma*s.sigma))*fade; // Scale `tx` in `vx`.
    vx+=w*tx;vy+=w*ty;vz+=w*tz;
   }
   const fade=Math.min(1,Math.hypot(p.x,p.z)/Math.sin(1.3*D2R)); // Apply the upper limit for `preparePolarFlow`.
   return [vx,vy,vz].map(v /* Component scaled by `GSPEED`. */=>v*GSPEED*D2R*fade);
 };
}

// MagIC stores longitude-major components on nonuniform colatitude rings.
// Reuse identical seam wrapping, pole taper and latitude interpolation for all components.
function magicRingSampler(width, theta, x, y, z, r, scale) {
  const rows = theta.length; // Samples per meridian.
  const angle = Math.atan2(r, y);
  let low = 0;
  let high = rows - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (theta[mid] < angle) low = mid;
    else high = mid;
  }
  const t = clamp((angle - theta[low]) / (theta[high] - theta[low]), 0, 1);
  const col = (Math.atan2(z, x) / (2 * Math.PI) + 1) * width;
  const left = Math.floor(col);
  const f = col - left;
  const a = (left % width) * rows + low;
  const b = ((left + 1) % width) * rows + low;
  // Fade to a common zero at the unsampled poles.
  const gain = scale * Math.min(1, angle / theta[0], (Math.PI - angle) / (Math.PI - theta[rows - 1]));
  return field => gain * (
    (1 - f) * ((1 - t) * field[a] + t * field[a + 1]) +
    f * ((1 - t) * field[b] + t * field[b + 1])
  );
}

/** Freeze inward radial flow as a clearing strength relative to this shell's RMS speed. */
export function prepareMagicDowndraft({width, theta}, {radial}) {
  const speed = radial.slice(); // Keep the selection fixed as the solver advances.
  const rms = Math.sqrt(speed.reduce((sum, v) => sum + v * v, 0) / speed.length);
  if (!Number.isFinite(rms)) throw Error('Invalid MagIC radial velocity');
  if (rms < 1e-12) return () => 0; // An impermeable boundary has no radial flow.
  return ({x, y, z}) => {
    const r = Math.hypot(x, z); // Horizontal distance from the rotation axis.
    if (r < 1e-10) return 0;
    const inward = magicRingSampler(width, theta, x, y, z, r, -1 / rms)(speed);
    // Only strong subsidence clears a column. Saturate near twice the RMS.
    const t = clamp((inward - .65) / 1.45, 0, 1);
    return t * t * (3 - 2 * t);
  };
}

// Normalize once for visual playback and retain only the selected shell.
export function prepareMagicWind({width, theta}, {east, south}) {
  let peak = 0;
  for (let i = 0; i < east.length; i++) {
    peak = Math.max(peak, Math.hypot(east[i], south[i]));
  }
  if (!Number.isFinite(peak) || peak <= 1e-12) {
    throw Error('No horizontal wind here. Select a later frame or another depth.');
  }
  const scale = 0.18 / peak; // Roughly ten degrees per animation second.
  const u = east.slice();
  const v = south.slice();
  return ({x, y, z}) => {
    const r = Math.hypot(x, z);
    if (r < 1e-10) return [0, 0, 0];
    const read = magicRingSampler(width, theta, x, y, z, r, scale);
    const e = read(u);
    const s = read(v);
    return [(s * y * x - e * z) / r, -s * r, (s * y * z + e * x) / r];
  };
}

export function prepareCloudFlow(state, magicWind, deck = 0) {
  const tank = preparePolarFlow(state);
  if (!state.magic) {
    if (!state.iceGiant && !state.waterGiant) return tank;
    // Fast upper jets slow beneath the haze. Keep the polar vortex locked across decks.
    const speed = [1.45, 1.12, .72, .46][deck];
    return point => {
      const cap = clamp((Math.abs(point.y) - .65) / .25, 0, 1);
      const gain = speed + (1 - speed) * cap * cap * (3 - 2 * cap);
      return tank(point).map(component => component * gain);
    };
  }
  if (!magicWind) throw Error('Select a MagIC shell before baking.');
  const {poles} = state.magic;
  if (poles === 'none') return magicWind;
  return point => {
    const side = point.y > 0 ? 'north' : 'south';
    if (poles !== 'both' && poles !== side) return magicWind(point);
    // Blend from 50 to 65 degrees, leaving the full tank jet near 77 degrees.
    const t = clamp((Math.asin(Math.min(1, Math.abs(point.y))) / D2R - 50) / 15, 0, 1);
    if (!t) return magicWind(point);
    if (t === 1) return tank(point);
    const weight = t * t * (3 - 2 * t);
    const polar = tank(point);
    return magicWind(point).map((value, i) => value + weight * (polar[i] - value));
  };
}

// Pick separate solver levels near the four optical radii. At the very
// bottom of the shell, reuse the innermost available wind for missing decks.
export function magicDeckLevels(radii, outer) {
  const levels = [outer];
  for (const ratio of [0.955, 0.91, 0.865]) {
    const target = radii[outer] * ratio;
    let best = Math.min(levels.at(-1) + 1, radii.length - 1);
    const last = Math.max(best, radii.length - 4 + levels.length);
    while (best < last && Math.abs(radii[best + 1] - target) < Math.abs(radii[best] - target)) best++;
    levels.push(best);
  }
  return levels;
}

// Extract the half-peak horizontal speed contour once, in body coordinates.
// Triangles avoid ambiguous saddle cells. Close the last longitude onto +X.
export function magicSpeedContour({width, theta}, {east, south}) {
  const speed = Float32Array.from(east, (u, i) => Math.hypot(u, south[i]));
  return speedContour(width, theta, speed);
}

// Sample the tangent field on the same longitude-major grid as MagIC.
export function flowSpeedContour(flow, width = 96, rows = 65, threshold) {
  const theta = Float64Array.from({length:rows}, (_, i) => Math.PI * i / (rows - 1));
  const speed = new Float32Array(width * rows);
  for (let x = 0; x < width; x++) {
    const lon = x * 2 * Math.PI / width;
    for (let y = 0; y < rows; y++) {
      const r = Math.sin(theta[y]);
      speed[x * rows + y] = Math.hypot(...flow({
        x:r * Math.cos(lon), y:Math.cos(theta[y]), z:r * Math.sin(lon),
      }));
    }
  }
  return speedContour(width, theta, speed, threshold);
}

function speedContour(width, theta, speed, fixedThreshold) {
  const rows = theta.length;
  let peak = 0;
  for (const value of speed) peak = Math.max(peak, value);
  const threshold = fixedThreshold ?? peak / 2; // Keep a common contour when comparing multiple depths.
  const segments = [];
  function edge(i, j) {
    const t = (threshold - speed[i]) / (speed[j] - speed[i]);
    const angle = theta[i % rows] * (1 - t) + theta[j % rows] * t;
    const a = Math.floor(i / rows), b = Math.floor(j / rows);
    const longitude = (a + t * ((b - a + width + 1) % width - 1)) * 2 * Math.PI / width;
    segments.push(Math.sin(angle) * Math.cos(longitude), Math.cos(angle), Math.sin(angle) * Math.sin(longitude));
  }
  function triangle(a, b, c) {
    const x = speed[a] >= threshold, y = speed[b] >= threshold, z = speed[c] >= threshold;
    if (x !== y) edge(a, b);
    if (y !== z) edge(b, c);
    if (z !== x) edge(c, a);
  }
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < rows - 1; y++) {
      const a = x * rows + y, b = ((x + 1) % width) * rows + y;
      triangle(a, b, b + 1);
      triangle(a, a + 1, b + 1);
    }
  }
  return Float32Array.from(segments);
}
