/** @file Share RFL's gas giant bolt geometry, radiance and birth profile across views. */

export const GAS_BOLT_PROFILE = Object.freeze({
  durationSeconds: 0.12, // Lifetime at the top of the storm.
  extraSeconds: 0.95, // Additional lifetime at full depth.
  spanRatio: 0.004, // Initial bolt length in body radii.
  extraSpanRatio: 0.065, // Additional length at full depth.
}); // Broadcast the same birth-depth response to the CPU and the shader.

/** Sample a bolt at its birth depth, from the storm ceiling (0) to the interior (1). */
export function gasBoltProfile(depth) {
  return {
    depth, // The shader uses this birth depth throughout the bolt's lifetime.
    chance: 0.12 + 0.82 * depth, // Probability per slot and epoch.
    duration: GAS_BOLT_PROFILE.durationSeconds + GAS_BOLT_PROFILE.extraSeconds * depth, // Seconds.
    span: GAS_BOLT_PROFILE.spanRatio + GAS_BOLT_PROFILE.extraSpanRatio * depth, // Body radii.
    thickness: 1 + 2.8 * depth, // Width relative to a bolt at the storm top.
  };
}

/** Derive a repeatable discharge for each body, time slot and burst. */
export function gasBoltSeed(epoch, slot, bodyId) {
  return epoch * 13.7 + slot * 43.1 + bodyId * 17;
}

export function stormHash(x /* Seeded coordinate along the storm sequence. */) {
  const n = Math.sin(x * 127.1 + 311.7) * 43758.5453;
  return n - Math.floor(n);
}

export const gasBoltGLSL = `
float gasHash(float x){return fract(sin(x*127.1+311.7)*43758.5453);}
// Ray/segment distance gives bolts real depth and lets nearer clouds occlude them.
vec3 gasBolt(vec3 ray,vec3 a,vec3 b,float width,float limit,float feather){
 vec3 v=b-a;float vv=dot(v,v),rv=dot(ray,v),ra=dot(ray,a),va=dot(v,a);
 float s=clamp((rv*ra-va)/max(.00000001,vv-rv*rv),0.,1.);
 float t=max(0.,dot(ray,a+v*s));float d=length(ray*t-a-v*s);
 if(t<=0.||t>limit)return vec3(0.);
 float core=1.-smoothstep(width*.22,width,d),halo=exp(-d/max(width*4.,.000001))*.24;
 // Contact arcs meet the glass. Feather the endpoints where a thick halo
 // intersects the surface or crosses the camera during a rebound.
 float opacity=feather>0.?smoothstep(0.,feather,min(t,limit-t)):1.;
 return vec3(core+halo* .35,core+halo*.65,core+halo)*opacity;
}
vec3 gasBolt(vec3 ray,vec3 a,vec3 b,float width,float limit){
 return gasBolt(ray,a,b,width,limit,0.);
}

vec3 gasDischarge(
  vec3 localEye, vec3 localRay, float limit, // Observer, unit ray and first occluder in body radii.
  vec3 start, float depth, float seed, float age, // Birth position, normalized depth, seed and seconds.
  float feather // Soft distance cut-off at the eye and receiver.
) {
  float duration = ${GAS_BOLT_PROFILE.durationSeconds} + ${GAS_BOLT_PROFILE.extraSeconds} * depth; // Seconds.
  float span = ${GAS_BOLT_PROFILE.spanRatio} + ${GAS_BOLT_PROFILE.extraSpanRatio} * depth; // Body radii.
  if (age < 0. || age > duration) {
    return vec3(0.);
  }
  vec3 up = normalize(start); // Main stroke descends along the radial axis.
  vec3 east = normalize(cross(up, abs(up.y) < .9 ? vec3(0,1,0) : vec3(1,0,0))); // Local tangent.
  vec3 north = cross(up, east); // Perpendicular branch direction.
  float az = gasHash(seed + 1.) * 6.2831853; // Seeded azimuth in radians.
  vec3 lateral = east * cos(az) + north * sin(az); // Branch axis.
  vec3 bolt = vec3(0.); // Sum of the main stroke and its branches.
  vec3 last = start; // Previous point on the filament.
  const int segments = 7; // Steps along the main stroke.
  for (int j = 1; j <= segments; j++) {
    float f = float(j) / float(segments); // Fraction of the birth-depth span.
    vec3 point = start - up * span * f +
        east * (gasHash(seed + float(j) * 2.) - .5) * span * .24 +
        north * (gasHash(seed + float(j) * 3.) - .5) * span * .24; // Seeded lateral jitter.
    bolt += gasBolt(localRay, last - localEye, point - localEye, .00010 + depth * .00065, limit, feather);
    if (j == 3 || j == 5) {
      vec3 end = point - localEye + lateral * span * .28 - up * span * .16; // Branch tip.
      bolt += gasBolt(localRay, point - localEye, end, .00008 + depth * .0003, limit, feather) * .65;
    }
    last = point;
  }
  return bolt * (.72 + .28 * sin(age * 25.));
}
`;
