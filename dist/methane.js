/** @file Methane ice plumes shared by flight and the climate globe. */
// Whole turns over the 16-unit animation loop keep imported winds continuous at renewal.
export const methaneDrift = 5 * 2 * Math.PI / 16; // Angular speed of the high cirrus per storm unit.
export const methaneHazeDrift = 4 * 2 * Math.PI / 16; // Concentrated haze lags the high plumes.
export const methaneMiddle = .89; // Hydrogen sulfide deck centre in body radii.
export const sulfideHalfWidth = .035; // The thickest cloud bank sits immediately below the snow.
export const methaneSnowBase = methaneMiddle + sulfideHalfWidth - .009; // Snow fades into the cloud tops.
export const methaneSnowTop = .962; // Crystals start falling below the concentrated haze.
export const methaneHazeRadius = .978;
export const methaneBase = .990;
export const methaneTop = 1.034;
export const methaneGLSL = `
// Rotate the whole layer, retaining coherent filaments even after many jet crossings.
vec3 methaneZonal(vec3 n, float phase) {
  vec2 axis = vec2(cos(phase),sin(phase)); // Body-fixed longitude of the jet.
  return vec3(dot(n.xz,axis), n.y, dot(n.xz,vec2(-axis.y,axis.x)));
}

// A finite plume fans out behind its bright head. The axis is periodic in longitude.
float methanePlume(
  vec2 heading, // Equatorial projection of the sample.
  float y, // Sine of latitude after shear.
  vec2 axis, // Unit direction along the plume's central meridian.
  float latitude, // Sine of latitude at the head.
  float width // Characteristic half-width in the same coordinates.
) {
  float along = dot(heading, vec2(-axis.y, axis.x)); // Signed distance downwind.
  float trail = 1. - dot(heading, axis); // Smooth taper at both ends of the plume.
  float across = (y - latitude + .023 * along * along) / (width * (1. + .68 * along)); // Fan.
  float head = exp(-20. * across * across - 6. * trail); // Bright, narrow leading filament.
  return .57 * head + .43 * exp(-across * across - 4.8 * trail);
}

// Curl the edges and filter unresolved fibres. The caller sets the aspect
// ratio, from long cirrus streaks to compact clumps of sea foam.
float cirrusTufts(
  vec3 p, // Body-local position in noise cells.
  float footprint // Pixel width along the finest axis in cells.
) {
  float tuft = cloudNoise(p * vec3(10., 1.85, 10.)) - .5; // Shorter, torn strands across the wind.
  p.y += .65 * (cloudNoise(p * vec3(1.2,.16,1.2)) - .5);
  p.y += .18 * (cloudNoise(p * vec3(5.,.85,5.)) - .5) + .11 * tuft; // Curl the sunlit edges.
  // Fade unresolved fibres to their mean before they alias into dark dots.
  vec3 scales = vec3(2.8, 6.7, 15.); // Successive frequencies within the plume.
  vec3 detail = 1. - smoothstep(vec3(.44), vec3(2.4), footprint * scales); // Pixel filter.
  vec3 fine = vec3(cloudNoise(p * scales.x), cloudNoise(p * scales.y), cloudNoise(p * scales.z)); // Wisps.
  float threads = .5 + .46 * (cloudNoise(p) - .5) + .21 * tuft
                + dot(vec3(.29, .15, .06) * detail, fine - .5); // Shaded cross-section of the plume.
  return threads;
}

// Wind combs a few large banks into parallel strands at progressively finer scales.
float methaneCirrus(
  vec3 q, // Sheared direction from methaneCloudPoint.
  float footprint // Latitude range covered by this pixel or volume sample, in body radii.
) {
  if (abs(q.y) > .82) {
    return 0.;
  }
  vec2 heading = normalize(q.xz); // The polar cutoff keeps this well defined.
  float bend = cloudNoise(q * 4.7) - .5; // Broad meander of the whole complex.
  float y = q.y + .019 * bend + .004 * (cloudNoise(q * 17.) - .5); // Small shear waves.
  float plume = methanePlume(heading, y, vec2(.28,.96), -.31, .050)
    + .66 * methanePlume(heading, y, vec2(.8,.6), .43, .034)
    + .78 * methanePlume(heading, y, vec2(-.96,.28), -.63, .029)
    + .84 * methanePlume(heading, y, vec2(-.6,-.8), .19, .042)
    + .52 * methanePlume(heading, y, vec2(.6,-.8), -.09, .023); // Scattered storm heads.
  if (plume < .002) {
    return 0.;
  }
  vec3 p = vec3(q.x * 7., y * 116., q.z * 7.); // Long thin structures along each jet.
  float threads = cirrusTufts(p,116.*footprint); // Filter along the shortest axis.
  return plume * (.06 + 1.16 * smoothstep(.34, .78, threads));
}

// The densest heads rise highest. A thin veil fans out below the crest.
float methaneFibre(vec3 q, float h, float footprint) {
  vec3 volume = q*mix(${methaneBase},${methaneTop},h);
  // Suppress unresolved tufts on long, grazing paths through the plume.
  float resolved = 1.-smoothstep(.0015,.008,footprint);
  float curl = (cloudNoise(volume*114.+vec3(0.,h*2.,0.))-.5)*(.38+.62*resolved);
  float fray = (cloudNoise(volume*268.+curl*1.7)-.5)*resolved;
  q.y += (.004*curl+.0012*fray)*(.4+h);
  float strand = methaneCirrus(q, footprint);
  if (strand < .001) return 0.;
  float head = smoothstep(.028,.48,strand);
  float top = .42+.40*head+.23*(cloudNoise(q*vec3(21.,46.,21.))-.5)+.13*curl+.08*fray;
  float sheet = 1.-smoothstep(.026,.20,abs(top-h));
  float column = smoothstep(.0,.30,h)*(1.-smoothstep(top-.22,top+.04,h));
  float fringe = cloudNoise(q*vec3(38.,160.,38.)+vec3(0.,h*3.,h));
  return strand*(sheet+column*(.32+.57*head))*(.50+fringe)*max(.09,1.+1.25*curl+.85*fray);
}

// Reference colors under a high sun, in the renderer's RGB convention.
// The blue/green windows stay open longer than the red methane bands.
const vec3 ICE_CRYSTAL = vec3(228.,243.,255.)/255.;
const vec3 ICE_BLUE = vec3(96.,155.,221.)/255.;
const vec3 ICE_TEAL = vec3(35.,106.,145.)/255.;
const vec3 ICE_STORM = vec3(16.,44.,73.)/255.;
const vec3 ICE_ABYSS = vec3(6.,13.,25.)/255.;
const vec3 ICE_FLASH = vec3(.22,.53,1.);

vec3 methaneTransmission(float column) {
  return exp(-vec3(1.32,.60,.42)*column);
}

// Approximate the molecular phase function and the stronger blue refill
// of a shadow by the hydrogen/helium atmosphere. mu points toward the star.
vec3 methaneDiffuse(float mu) {
  return vec3(.23,.46,1.) * (.75 + .75*mu*mu);
}

// Normalized forward lobe for micron-sized crystals. The peak is in the
// line of sight to the star. Thick cloud attenuates it along the light path.
float methaneForward(float mu) {
  const float g = .72;
  float d = max(.01,1.+g*g-2.*g*mu);
  return (1.-g*g)/(d*sqrt(d));
}

vec3 methaneCrystalLight(float h, float day, float mu, float transmission) {
  float lit = smoothstep(-.10,.18,day);
  float incidence = sqrt(max(0.,day));
  vec3 blue = methaneDiffuse(mu);
  vec3 fill = (.12 + .28*blue) * (1. - .60*transmission);
  vec3 direct = ICE_CRYSTAL * transmission * (.35 + .64*incidence);
  float glow = methaneForward(mu)*.12*transmission;
  vec3 light = vec3(.015,.024,.046) + lit*(fill + direct + ICE_CRYSTAL*glow);
  return light * mix(vec3(.48,.68,.90),vec3(1.),smoothstep(.02,.72,h));
}

// A sheet flash illuminates the surrounding cloud mass. Body coordinates
// keep the illuminated area fixed while the filaments pass through it.
vec3 methaneFlash(vec3 n, vec4 flash, float mass) {
  if (flash.w<=0.) return vec3(0.);
  vec3 d = n - flash.xyz;
  float halo = exp(-dot(d,d)*115.);
  return ICE_FLASH * flash.w * halo * (.24 + .86*mass);
}

// A parcel and its smaller filaments share one pair of wind traces.
struct MethaneFlow {
  vec3 a;
  vec3 b;
  vec3 seedA;
  vec3 seedB;
  float weight;
  float gain;
};

float methaneBillow(vec3 p, vec3 seed) {
  p.y += .055 * (cloudNoise(p * 9. + seed) - .5) + .012 * (cloudNoise(p * 56.) - .5);
  float billow = cloudNoise(p * vec3(13., 39., 13.) + seed);
  return billow + .34 * (cloudNoise(p * vec3(83.,214.,83.) + seed) - .5);
}

// Like the accretion disk's orbit and patchOrbit, the torn edges outrun
// their parent clouds. Trace both along the local jet, including reversals.
vec2 methaneTrace(vec3 p, vec3 drift, vec3 seed) {
  vec3 edge = p - 2.5 * drift;
  // Wind the polar filaments around the vortex before tearing their edges.
  float twist = edge.y * abs(edge.y) * 4.;
  vec2 axis = vec2(cos(twist), sin(twist));
  edge.xz = mat2(axis.x, axis.y, -axis.y, axis.x) * edge.xz;
  edge.y += .018 * (cloudNoise(edge * 17. + seed) - .5) + .004 * (cloudNoise(edge * 69.) - .5);
  vec3 streak = edge * vec3(36., 212., 36.) + seed;
  float fibre = .54 * cloudNoise(streak) + .28 * cloudNoise(streak * 2.3)
              + .18 * cloudNoise(streak * 4.7);
  return vec2(methaneBillow(p-drift,seed), fibre);
}

// Short overlapping traces let the jets shear without stretching into rings.
// At the .08 clock preset the sulfide deck peaks at .072 radians per
// second and the deep deck at .036. Their thin filaments shear faster.
MethaneFlow methaneFlow(vec3 wind, float clock, bool deep) {
  vec3 flow = wind * inversesqrt(dot(wind, wind) + .01);
  float speed = dot(flow, flow);
  float rate = deep ? 16. : 32.;
  float time = mod(clock, 16.) * rate;
  vec3 phase = polarWindPhases(time);

  // Each sample's origin stays fixed until its weight reaches zero. Seven
  // turns through noise space skip early repeats on the 16-unit pack loop.
  vec2 angle = mod(time - phase.xy, 16. * rate) * (7. * 6.2831853 / (16. * rate));
  vec2 x = 2.5 * speed * cos(angle);
  vec2 y = 2.5 * speed * sin(angle);
  float z = deep ? 5. : 0.;
  // Preserve contrast during the crossfade without pulsing in still air.
  float gain = inversesqrt(1. - 2. * speed * phase.z * (1. - phase.z));
  return MethaneFlow(flow*(.028*phase.x), flow*(.028*phase.y),
                     vec3(x.x,y.x,z),vec3(x.y,y.y,z),phase.z,gain);
}

vec2 methaneStorm(vec3 p, MethaneFlow flow) {
  vec2 a = methaneTrace(p,flow.a,flow.seedA);
  vec2 b = methaneTrace(p,flow.b,flow.seedB);
  return .5 + (mix(b,a,flow.weight) - .5) * flow.gain;
}
`;

// Shared by the perspective flight camera and orthographic climate globe.
// The haze and the suspended crystals intersect a sightline at different depths.
export const methaneColumnGLSL = `
const float ICE_MIDDLE = ${methaneMiddle};
const float ICE_SNOW_BASE = ${methaneSnowBase};
const float ICE_SNOW_TOP = ${methaneSnowTop};
const float ICE_HAZE = ${methaneHazeRadius};
const float ICE_BASE = ${methaneBase};
const float ICE_TOP = ${methaneTop};

// A longer slant path filters direct sunlight and fills shaded cloud
// walls with multiply scattered blue light. Keep a faint night-side floor.
vec3 methaneSky(vec3 q, vec2 field, float elevation, float grazing, float mu, float shadow) {
  float latitude = q.y + .005*(cloudNoise(q*6.)-.5);
  // Long veils of fine haze sweep past the broader latitude bands.
  float shear = cloudNoise(q*vec3(5.,18.,5.))-.5; // Shallow waves in the high jet.
  q.y += .027*shear;
  float gauze = cloudNoise(q*vec3(9.,94.,9.))-.5; // Wind-stretched sheets.
  float bands = .033*sin(latitude*16.) + .019*sin(latitude*39.) + .12*shear
              + .112*gauze + .045*(cloudNoise(q*vec3(25.,260.,25.)+gauze)-.5);
  float hood = smoothstep(.42,.97,abs(q.y));
  vec3 haze = mix(ICE_BLUE,ICE_CRYSTAL,.32*hood);
  haze *= 1.+bands+.15*(field.x-.35)+.12*field.y;
  float day = max(0.,elevation);
  float path = .19*(1.-day) + .36*grazing;
  vec3 diffuse = methaneDiffuse(mu);
  vec3 indirect = (.10+.43*diffuse)*smoothstep(-.16,.36,elevation);
  vec3 direct = (.9-.32*diffuse)*pow(day,.68)*(1.-shadow);
  vec3 sky = haze * (indirect + direct*methaneTransmission(path));
  return sky + ICE_ABYSS*.50 + grazing*diffuse*.18*smoothstep(-.14,.35,elevation);
}

// Advect a lattice of rain or ice trails through body space. The particle
// centres stay inside their cells so a .32-cell step reaches each visible
// trail without searching 26 neighbours. Nearby crystals show parallax.
float precipitationTrails(
  vec3 origin, // Advected eye in lattice cells.
  vec3 ray, // Body-local view direction.
  vec3 fall, // Direction of the local fall, including horizontal wind.
  bool globe, // Enlarge unresolved groups of particles at workbench scale.
  bool rain, // Fast raindrops draw longer, narrower streaks than snow.
  float reach, // Clip at the first opaque wave in lattice cells.
  float diameter, // Relative particle size in this layer.
  bool dense // Extend deep flurries to resolve fine specks behind the larger flakes.
) {
  vec3 across = fall - ray*dot(fall,ray); // Project the tail onto the image plane.
  float inverse = 1./max(.001,dot(across,across)); // Stable when looking down a trail.
  float highlight = 0.; // Brightest particle along the sightline.
  float extent = dense ? 13.4 : rain ? 10.8 : 6.6; // Far edge of the particle field.
  for (int i=0; i<(dense ? 41 : rain ? 33 : 20); i++) {
    float distance = .64+.32*float(i); // View depth in cells.
    if (distance > reach+.5) break;
    vec3 p = origin+ray*distance; // Sample in a moving parcel.
    vec3 cell = floor(p); // Seed is independent of screen position and camera roll.
    vec3 hash = fract(cell*vec3(.1031,.1030,.0973)); // Independent axes for each particle.
    hash += dot(hash,hash.yxz+33.33);
    vec3 seed = fract((hash.xxy+hash.yzz)*hash.zyx); // Stable position and size.
    vec3 delta = cell+.265+.47*seed-p; // Keep both ends clear of cell boundaries.
    float along = dot(delta,ray); // Evaluate at closest approach, independent of step spacing.
    float t = distance+along; // Continuous distance to the crystal.
    delta -= ray*along;
    float tail = rain ? .085+.118*seed.z : globe ? .034+.046*seed.z : .002+.016*seed.z*seed.z; // Short windblown tails.
    delta -= across*clamp(dot(delta,across)*inverse,-tail,tail);
    float size = globe ? .030+.016*seed.y : rain ? .003+.005*seed.y : .005+.013*seed.y*seed.y; // Most crystals are small.
    float blur = globe ? .042 : .002+.0015*t; // Feather distant subpixel trails.
    size *= diameter;
    float flake = 1.-smoothstep(size*.22,size+blur,length(delta));
    float fade = smoothstep(.64,dense ? 3.2 : 1.55,t)*(1.-smoothstep(dense ? 7.2 : 3.2,extent,t)); // Limit the near field.
    fade *= smoothstep(0.,.48,reach-t);
    highlight = max(highlight,flake*fade*(.53+.47*seed.z));
  }
  return highlight;
}

// Open atmospheric views use the entire precipitation column at its native scale.
float precipitationTrails(vec3 origin, vec3 ray, vec3 fall, bool globe, bool rain) {
  return precipitationTrails(origin,ray,fall,globe,rain,12.,1.,false);
}

// Two overlapping wind traces renew out of sight. Snow settles radially
// beneath elongated showers, then disappears into the sulfide bank.
vec3 methaneSnow(
  vec3 color, // Light from the atmosphere behind the snow.
  vec3 eye, // Body-local camera in planetary radii.
  vec3 ray, // Unit view direction.
  vec3 wind, // Tangential wind of the haze channel.
  float clock, // Same looping clock as the surrounding clouds.
  float light, // Local daylight after occlusion.
  bool globe // Resolve curtains of snow at planet scale.
) {
  float r = length(eye); // Depth of the observer within the snow belt.
  float weight = smoothstep(ICE_SNOW_BASE,ICE_SNOW_BASE+.011,r)
               * (1.-smoothstep(ICE_SNOW_TOP-.011,ICE_SNOW_TOP,r));
  if (weight<=0. || light<=0.) return color;
  vec3 up = eye/r; // Local outward normal.
  vec3 east = vec3(-up.z,0.,up.x); // Snow retains part of the haze jet.
  vec3 fall = normalize(1.20*east + .68*wind*inversesqrt(.01+dot(wind,wind)) - up);
  vec3 phase = polarWindPhases(clock*32.); // Each trace fades before its origin changes.
  vec3 p = eye*(globe ? 39. : 176.); // Flight resolves single crystals in a short local column.
  vec3 drift = fall*(globe ? .52 : 1.36); // Displacement in lattice cells per trace unit.
  float a = precipitationTrails(p-drift*phase.x,ray,fall,globe,false);
  float b = precipitationTrails(p-drift*phase.y+13.5,ray,fall,globe,false);
  float grains = mix(b,a,phase.z); // No speed reversal as the clock loops.
  vec3 q = methaneZonal(normalize(eye+.032*ray),clock*(3.*6.2831853/16.)); // Snow lags the haze.
  q.y += .033*(cloudNoise(q*13.)-.5);
  float sheet = cloudNoise(q*vec3(13.,55.,13.)); // Broad, broken showers.
  float plume = cloudNoise(q*vec3(38.,180.,38.)+sheet); // Wind stretches the falling curtains.
  float shower = smoothstep(.24,.79,.65*sheet+.35*plume);
  float contrast = globe ? .35+1.06*shower : .58+.91*shower; // Keep isolated grains visible in haze.
  float scatter = (globe ? .28 : .13)*shower + contrast*grains;
  return mix(color,ICE_CRYSTAL,weight*light*min(1.,scatter));
}

// Trace short view segments up to the advected cloud tops. Each point
// sees a different opening toward the star, producing moving light shafts.
float methaneShafts(vec3 n, vec3 ray, vec3 sun, float path, MethaneFlow flow) {
  float incidence = dot(n,sun);
  if (incidence<=0. || path<=0.) return 0.;
  const float top = .036;
  float reach = min(path,top/max(.35,-dot(ray,n)));
  float sum = 0.;
  for (int i=0;i<5;i++) {
    vec3 p = n-ray*(reach*(float(i)+.5)/5.);
    vec3 q = normalize(p+sun*(top+1.-dot(n,p))/max(.23,incidence));
    float mass = mix(methaneBillow(q-flow.b,flow.seedB),
                     methaneBillow(q-flow.a,flow.seedA),flow.weight);
    sum += 1.-smoothstep(.27,.59,mass);
  }
  return .2*sum*smoothstep(0.,.24,incidence)*smoothstep(0.,.035,reach);
}

// The two weather layers share a light model with the local volume.
// Scattering off sunlit ridges outlasts direct light in the troughs.
vec3 methaneStormColor(vec3 n, vec3 ray, vec3 sun, float path, float exposure,
                       vec2 field, MethaneFlow flow, bool deep, vec4 flash) {
  vec2 storm = methaneStorm(n,flow);
  float ridge = smoothstep(.51,.82,storm.y+.21*(storm.x-.5));
  float mass = deep ? smoothstep(.20,.80,storm.x) : smoothstep(.10,.67,storm.x);
  float day = max(0.,dot(n,sun));
  float mu = dot(ray,sun);
  float shafts = methaneShafts(n,ray,sun,path,flow);
  vec3 tint = deep ? ICE_STORM : ICE_TEAL;
  vec3 base = tint * (.44+.85*mass+.30*(field.x-.35)+.23*field.y);
  vec3 crest = deep ? vec3(.12,.29,.48) : vec3(.33,.58,.67);
  if (!deep) base += vec3(.055,.083,.096)*mass; // Overlapping banks hide more dark gaps.
  base += crest*ridge;
  vec3 fill = tint*(.20+.3*methaneDiffuse(mu))*(.28+.72*mass);
  vec3 transmission = methaneTransmission((deep ? .64 : .38)*(1.-day));
  vec3 direct = transmission * base * (.46+.76*shafts) * sqrt(day);
  vec3 beams = tint * shafts * (.45+.16*methaneForward(mu));
  vec3 light = .07*base + exposure*(fill+direct+beams);
  return light + methaneFlash(n,flash,.65*mass+.35*ridge);
}

vec2 cloudChord(vec3 eye, vec3 ray, float radius) {
  float along = -dot(eye,ray);
  vec3 foot = eye+along*ray;
  float square = radius*radius-dot(foot,foot);
  return square<=0. ? vec2(-1.) : along+vec2(-1.,1.)*sqrt(square);
}

float methaneVeil(float altitude) {
  return exp(-altitude/.032)*(1.-smoothstep(.036,ICE_TOP-ICE_HAZE,altitude));
}

// Trace the haze's shadow through the lower veil, middle and high heads.
float methaneShadow(vec3 receiver, vec3 sun, float footprint, float optical) {
  float mu = dot(receiver,sun);
  if (mu<=0. || optical<=0.) return 0.;
  float shadow = 0.;
  for (int i=0; i<3; i++) {
    float h = .25+.29*float(i);
    float rise = cloudChord(receiver,sun,mix(ICE_BASE,ICE_TOP,h)).y;
    vec3 q = methaneCloudPoint(normalize(receiver+sun*rise));
    shadow += methaneFibre(q,h,footprint+.001);
  }
  return smoothstep(0.,.18,mu)*(1.-exp(-shadow*optical/(3.*max(.25,mu))));
}

// Integrate the near bank to its base, or the whole chord along a grazing ray.
// A short self-shadow darkens the underside of each high filament.
vec4 methaneBank(vec3 eye, vec3 ray, vec3 sun, float footprint, float optical, float local) {
  vec2 outer = cloudChord(eye,ray,ICE_TOP);
  if (outer.y<=0. || optical<=0.) return vec4(0.);
  vec2 inner = cloudChord(eye,ray,ICE_BASE);
  float a = max(0.,outer.x), b = outer.y;
  if (inner.x>0.) b=inner.x;
  else if (inner.y>0.) a=inner.y;
  else {
    // Ease past the tangent instead of switching abruptly to a double chord.
    float tangent = clamp(-dot(eye,ray),a,b);
    float altitude = length(eye+ray*tangent);
    b = mix(tangent,b,smoothstep(ICE_BASE,ICE_TOP,altitude));
  }
  float lengthInBank = b-a;
  // Shorten the step continuously at the limb to resolve the narrow streaks.
  float steps = mix(8.,48.,smoothstep(.048,.47,lengthInBank));
  // Stagger samples across neighbouring pixels to break up repeated limb bands.
  vec3 hash = fract(floor(gl_FragCoord.xyx)*vec3(.1031,.1030,.0973));
  hash += dot(hash, hash.yzx+33.33);
  float jitter = (fract((hash.x+hash.y)*hash.z)-.5)*.28*smoothstep(.05,.26,lengthInBank);
  float ds = lengthInBank/steps;
  vec4 bank = vec4(0.);
  for (int i=0; i<48; i++) {
    if (float(i)>=steps || bank.a>.985) break;
    float portion = min(1.,steps-float(i));
    float t = a+(float(i)+(.5+jitter)*portion)*ds;
    float blend = 1.-local*(1.-smoothstep(.042,.07,t));
    if (blend<=0.) continue;
    vec3 point = eye+t*ray;
    float r = length(point);
    float h = (r-ICE_BASE)/(ICE_TOP-ICE_BASE);
    vec3 n = point/r;
    float width = max(footprint,ds*max(.30,.50*abs(ray.y-n.y*dot(n,ray))));
    float density = methaneFibre(methaneCloudPoint(n),h,width);
    if (density<.001) continue;
    vec3 above = point+sun*.006;
    float higher = (length(above)-ICE_BASE)/(ICE_TOP-ICE_BASE);
    float shade = methaneFibre(methaneCloudPoint(normalize(above)),higher,width+.0006);
    float alpha = 1.-exp(-optical*density*ds*portion*blend/(ICE_TOP-ICE_BASE));
    float transmission = exp(-shade*optical*.76);
    vec3 light = methaneCrystalLight(h,dot(n,sun),dot(ray,sun),transmission);
    bank += (1.-bank.a)*alpha*vec4(light,1.);
  }
  return bank;
}
`;
