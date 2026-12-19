/** @file Water giant storm fields, precipitation and liquid surfaces for flight and Polar Storms. */

// Distances are in nominal body radii. The ocean interfaces transmit light and allow passage.
export const waterTop = 1.038; // Tallest anvil, just inside the volume renderer's range.
export const waterBase = .920; // Base of the bright convective towers.
export const rainBase = .876; // Lower edge of the ragged cloud skirts.
export const methaneSea = .770; // Surface exposed to wind and rain.
export const ammoniaSea = .704; // Boundary between the two liquids.
export const waterDrift = 2 * Math.PI / 16; // One circuit over the wind pack loop.

export const waterTowerGLSL = `
const float WATER_TOP = ${waterTop};
const float WATER_BASE = ${waterBase};
const float RAIN_BASE = ${rainBase};
const float METHANE_SEA = ${methaneSea};
const float AMMONIA_SEA = ${ammoniaSea};
const vec3 NIMBUS_FLASH = vec3(.54,.74,1.); // Cold blue light scattered by the rain.

// Calt's four open-water bands (ocean-shaders.js, waveSample), projected
// onto the sphere in body coordinates. No longitude seam or polar singularity.
// Full wavelengths are 0.094 and 0.136 body radii. The second sea rolls slower.
const vec4 SWELL_SIZE = vec4(1.,.57,.29,.13);
const vec4 SWELL_WEIGHT = vec4(.55,.25,.13,.07);
const vec4 SWELL_ANGLE = vec4(0.,.57,-.78,1.9);
const vec3 SWELL_EAST = vec3(.5547002,0.,.8320503);

// Return the radial scale. The sharpened crest reaches at most 1.1 times this value.
float seaAmplitude(bool ammonia) {
  return ammonia ? .037 : .0058;
}

// Slow all four ammonia bands together, after quantizing their frequencies.
// The full ammonia pattern repeats after two 16-unit wind loops.
float seaPhaseTime(float clock, bool ammonia) {
  return mod(ammonia ? .5*clock : clock,16.)*(6.2831853/16.);
}

// Compute phase from position along each wave train. Rounding the number of
// cycles preserves Calt's square-root period scaling across the pack loop.
vec4 seaPhases(vec3 n, float clock, bool ammonia, out vec4 kx, out vec4 ky) {
  float radius = ammonia ? AMMONIA_SEA : METHANE_SEA;
  float wavelength = ammonia ? .136 : .094;
  vec4 k = (6.2831853*radius/wavelength)/SWELL_SIZE;
  vec4 angle = SWELL_ANGLE + (ammonia ? 1.24 : .58);
  kx = k*cos(angle);
  ky = k*sin(angle);
  vec4 cycles = floor((ammonia ? 10. : 14.)/sqrt(SWELL_SIZE)+.5);
  float phase = seaPhaseTime(clock,ammonia);
  // Offset the trains so the four crests do not converge at the poles of the projection.
  return kx*dot(n,SWELL_EAST)+ky*n.y + vec4(2.24,.54,-1.36,2.37) + cycles*phase;
}

// Broader troughs and steeper crests, with the same second harmonic as Calt.
float seaHeight(vec3 n, float clock, bool ammonia) {
  vec4 kx,ky;
  vec4 s = sin(seaPhases(n,clock,ammonia,kx,ky));
  return seaAmplitude(ammonia)*dot(SWELL_WEIGHT,s+.2*(s*s-.5));
}

// Air, precipitation and the submerged view meet at the same moving boundary.
float methaneClearance(vec3 eye, float clock) {
  float altitude = length(eye)-METHANE_SEA;
  if(abs(altitude)<1.1*seaAmplitude(false)+.002){
    altitude -= seaHeight(normalize(eye),clock,false);
  }
  return altitude;
}

// Broad cloud streets and gaps beneath the smaller sunlit convective domes.
float waterCloudCover(
  vec3 q, // Sheared direction from waterCloudPoint.
  float field // Advected Workbench coverage.
) {
  vec3 p = q * vec3(5., 21., 5.); // Stretch cloud streets along the flow.
  p.y += 1.2 * (cloudNoise(q * 5.) - .5); // Meanders spanning several cells.
  float front = .64 * cloudNoise(p) + .36 * cloudNoise(p * 2.5); // Break up the belt edges.
  return smoothstep(.19, .73, .72 * front + .37 * field + .055 * sin(p.y * 1.6));
}

// Vertical updrafts feed cauliflower heads that flatten and fan downwind.
// Radial distance stays in the small-scale noise, so passing through the
// tower resolves separate billows all the way up to the anvil.
float waterTower(
  vec3 p, // Jet-relative sample in body radii.
  float h, // Height between the rain base and highest overshooting top.
  float front, // Moisture available along this convective front.
  vec2 spot // Local depression and rising rim in the same moving jet.
) {
  if (h<=0. || h>=1.) return 0.;
  vec3 n = normalize(p); // Foot of the updraft.
  float shelf = smoothstep(.60,.85,h); // Wind lifts the upper plume off its stem.
  n += vec3(n.z,0.,-n.x)*(.018*h+.054*shelf);
  vec3 cell = n*16. + .76*(cloudNoise(n*12.)-.5); // Widely separated convective cells.
  float column = .65*cloudNoise(cell)+.35*cloudNoise(cell*2.12); // Persistent stem.
  float curl = cloudNoise(p*42.+column*2.)-.5; // Meandering cross section.
  float roll = cloudNoise(p*81.+curl*1.8); // Individual lobes.
  float fine = cloudNoise(p*238.+roll*2.3); // Turbulent fringe.
  float lift = .72*column+.28*front+.11*curl+.08*(roll-.5);
  lift += spot.y-.58*spot.x;
  float top = .29+.60*smoothstep(.43,.74,lift)+.11*(roll-.5)+.055*(fine-.5);
  float head = smoothstep(.52,.74,lift)*shelf; // Flatten only the high heads.
  top = mix(top,.895+.048*(fine-.5),head*.7);
  float mass = lift+.12*curl+.13*(roll-.5)+.068*(fine-.5);
  mass += .087*shelf+.09*(1.-smoothstep(.04,.23,h));
  float wall = smoothstep(.46,.64,mass); // Soft edges and opaque cores.
  return wall*smoothstep(0.,.095,h)*(1.-smoothstep(top-.105,top+.035,h));
}

// Shade the same density in both the local march and the planetary view.
vec3 waterTowerLight(float h, float day, float mu, float through) {
  float lit = smoothstep(-.13,.21,day); // Penumbra on the night side.
  vec3 fill = mix(vec3(.115,.158,.222),vec3(.48,.58,.695),smoothstep(.04,.94,h));
  vec3 direct = vec3(1.,.972,.921)*sqrt(max(0.,day)); // Warm sun-facing edges.
  float silver = .27*pow(max(0.,mu),8.); // Thin forward-scattering rim.
  return vec3(.009,.014,.024)+lit*(fill*(1.-.32*through)+direct*through*(.83+silver));
}
`;

// Column lighting runs in the rotating frame. The jet is applied once to the
// view and light rays, including their offsets, before entering the march.
export const waterColumnGLSL = `
vec4 waterAnvils(
  vec3 eye, vec3 ray, vec3 sun, // Jet-relative eye in radii and unit directions.
  float front, vec2 spot, // Coverage and depression sampled on the same front.
  float local, // Blend out the portion drawn by the local volume pass.
  float density, float top, // Extinction and visible cutaway radius.
  vec4 flash // Jet-relative discharge position and brightness.
) {
  vec2 outer = cloudChord(eye,ray,top);
  if (outer.y<=0. || density<=0.) return vec4(0.);
  vec2 inner = cloudChord(eye,ray,WATER_BASE);
  float a = max(0.,outer.x); // Near side of the cloud.
  float b = outer.y;
  if (inner.x>0.) b=inner.x;
  else if (inner.y>0.) a=inner.y;
  b = min(b,a+.54); // Atmospheric extinction hides the far limb.
  float span = WATER_TOP-WATER_BASE;
  float count = mix(17.,36.,smoothstep(.10,.44,b-a));
  float stepSize = (b-a)/count;
  float jitter = fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.00584))))-.5;
  vec4 bank = vec4(0.); // Premultiplied scattered light and optical coverage.
  for(int i=0;i<36;i++){
    if(float(i)>=count || bank.a>.989) break;
    float ds = stepSize*min(1.,count-float(i));
    float t = a+float(i)*stepSize+ds*(.5+.25*jitter);
    float weight = 1.-local*(1.-smoothstep(.042,.070,t)); // Local march fades over this interval.
    if(weight<=0.) continue;
    vec3 p = eye+t*ray;
    float h = (length(p)-WATER_BASE)/span;
    float mass = waterTower(p,h,front,spot);
    if(mass<.003) continue;
    vec3 nearSun = p+sun*.009; // Cloud surface details.
    vec3 farSun = p+sun*.035; // Neighbouring towers cast longer shadows.
    float shadow = waterTower(nearSun,(length(nearSun)-WATER_BASE)/span,front,spot);
    shadow += 1.45*waterTower(farSun,(length(farSun)-WATER_BASE)/span,front,spot);
    vec3 color = waterTowerLight(h,dot(normalize(p),sun),dot(ray,sun),exp(-1.55*shadow));
    color += NIMBUS_FLASH*flash.w*exp(-length(p-flash.xyz)*30.);
    float alpha = 1.-exp(-mass*ds*weight*density*22./span);
    bank += (1.-bank.a)*alpha*vec4(color,1.);
  }
  return bank;
}

// A distant wall of rain gives way to fast individual drops near the observer.
vec3 waterRain(
  vec3 color, vec3 eye, vec3 ray, // Incoming light and observer in the rotating frame.
  vec3 wind, float clock, // Local tangent velocity and looping animation time.
  float wet, float daylight, float flash, bool globe // Precipitation, illumination and display scale.
) {
  if(wet<=.001) return color;
  vec3 up = normalize(eye);
  vec3 flow = wind*inversesqrt(.012+dot(wind,wind));
  vec3 fall = normalize(.62*flow+.32*vec3(-up.z,0.,up.x)-up);
  vec3 phase = polarWindPhases(clock*64.);
  vec3 p = eye*(globe ? 12. : 226.);
  vec3 drift = fall*(globe ? .92 : 2.86);
  float a = precipitationTrails(p-drift*phase.x,ray,fall,globe,true);
  float b = precipitationTrails(p-drift*phase.y+7.4,ray,fall,globe,true);
  // Renew the two fields under zero weight so drops never jump upstream.
  float drops = mix(b,a,phase.z);
  vec3 curtain = methaneZonal(normalize(eye+.057*ray),clock*${waterDrift});
  float sheet = cloudNoise(curtain*vec3(93.,24.,93.)+.67*cloudNoise(curtain*102.));
  vec3 mist = vec3(.16,.235,.32)*(.09+daylight)+NIMBUS_FLASH*flash*.46;
  if (globe) wet *= smoothstep(.22,.69,sheet);
  color = mix(color,mist,wet*(.10+.29*sheet));
  return color+wet*drops*(vec3(.54,.71,.82)*(.05+.73*daylight)+NIMBUS_FLASH*flash*.85);
}

// Moving density gradients bend the view of the next surface and concentrate
// the transmitted light. The displacement is tangent to that surface and
// tends to zero at contact. Neither the hit depth nor the impact normal moves.
vec4 liquidShimmer(
  vec3 n, vec3 ray, // Receiver normal and view direction in the rotating frame.
  float path, float clock, // Sightline in radii and the 16-unit wind clock.
  bool deep // Hotter, finer eddies above the glass.
) {
  float phase = mod(clock,16.)*(6.2831853/16.);
  float speed = phase*(deep ? 23. : 15.);
  vec3 drift = vec3(cos(speed),sin(speed),sin(phase*9.));
  vec3 p = n*(deep ? 466. : 315.) + drift*2.;
  float fold = cloudNoise(.46*p+drift);
  vec3 curl = vec3(cloudNoise(p+2.*fold),cloudNoise(p*1.41-1.6*fold),
                   cloudNoise(.73*p+3.*fold))-.5;
  vec3 bend = curl-n*dot(n,curl);
  float slant = 1.-abs(dot(n,ray));
  float weight = smoothstep(.0015,.012,path);
  float reach = weight*(1.+slant)*min(.0036,.095*path);
  float focus = smoothstep(.39,.81,fold+.46*curl.y)*(.54+.8*curl.z);
  return vec4(bend*reach,weight*focus);
}


// A lifted layer measured from the actual wave, in body radii. At this
// height even the tallest clump stays below the lowest methane trough.
const float FOAM_HEIGHT = .009;

// The broad patches ride the swell. Finer tufts turn over and rise through
// them, using the same filtered noise as the ice giant's distant cirrus.
float ammoniaFroth(
  vec3 n, // Radial direction in the rotating frame.
  float wave, // Displacement from the mean sea in body radii.
  float gap, // Signed height above the moving water.
  float clock, // Storm clock, two wind loops per complete wave field.
  float footprint // Angular size of the pixel.
) {
  float h = gap/FOAM_HEIGHT; // Height within the spray.
  if (h < 0. || h >= 1.) return 0.;
  float crest = wave/seaAmplitude(true); // Crests feed the thickest rafts.
  float t = seaPhaseTime(clock,true); // Phase shared with the long swell.
  vec3 drift = vec3(cos(10.*t),sin(10.*t),sin(7.*t)); // Slow lateral roll.
  vec3 p = n*63.+drift*.78; // Shape of the large white patches.
  float patchiness = cloudNoise(p+.52*h*n);
  float feed = smoothstep(.39,.73,patchiness+.34*crest);
  if (feed <= 0.) return 0.;
  // Translate along the normal to lift flecks through each clump. The
  // staggered samples fade out before either advected coordinate wraps.
  vec3 phase = polarWindPhases(clock*4.);
  vec3 tuft = p*2.6+1.2*patchiness+n*h*1.7;
  vec3 lift = .31*n+.12*vec3(-n.z,0.,n.x);
  float a = cirrusTufts(tuft-lift*phase.x,164.*footprint);
  float b = cirrusTufts(tuft-lift*phase.y+9.,164.*footprint);
  float curl = mix(b,a,phase.z); // Ragged edges with open water between them.
  float top = .08+.6*feed+.9*(curl-.5);
  float mass = smoothstep(.31,.69,curl+.06*crest)*(1.-smoothstep(top-.18,top+.09,h));
  return feed*mass;
}

// Integrate density until a pixel reaches its ordered coverage threshold,
// as in the volumetric cirrus pass. The crossed height shades the billow.
bool foamCrossing(
  inout float optical, // Accumulated optical depth along the view.
  float density, float distance, // Local froth density and step in radii.
  float threshold // Optical depth selected by the 4x4 coverage pattern.
) {
  optical += density*distance*(5.8/FOAM_HEIGHT);
  return optical > threshold;
}

vec3 foamLight(float h, float light) {
  vec3 tint = mix(vec3(.29,.59,.53),vec3(.93,1.,.96),smoothstep(.03,.66,h));
  return tint*(.13+.87*light);
}

// Suspended droplets collect above the moving surface. The same density
// controls how much light scatters and how many snow crystals are visible.
float ammoniaFog(
  vec3 n, // Body-local radial direction.
  float clearance, // Signed distance above the local ammonia wave in radii.
  float clock // Storm clock, shared with the ocean.
) {
  float bank = smoothstep(-.002,.001,clearance)*(1.-smoothstep(.006,.041,clearance));
  if (bank <= 0.) return 0.;
  vec3 q = methaneZonal(n,clock*${waterDrift}); // Zonal mist moving over the swell.
  float mass = cloudNoise(q*vec3(17.,52.,17.)); // Wide drifting banks.
  float wisp = cloudNoise(q*vec3(53.,156.,53.)+mass*1.8); // Feathery boundaries.
  return bank*(.28+.72*smoothstep(.23,.76,.64*mass+.36*wisp));
}

// Two advected particle fields crossfade before either resets. World-space
// cells keep the fine stipple attached to the current as the camera rolls.
float ammoniaParticles(
  vec3 eye, vec3 ray, // Body-local observer in radii and view direction.
  vec3 velocity, // Motion in lattice cells per animation unit.
  float clock, // Shared storm time.
  float path, // Visible distance to a wave or the glass in radii.
  bool globe, // Resolve particle clusters on the globe.
  bool foam // Small rising specks or larger windblown snowflakes.
) {
  float cells = globe ? 19. : foam ? 820. : 474.; // Near-camera particle density.
  float limit = globe ? 7. : path*cells; // Stop trails at a foreground crest.
  if (limit <= .64) return 0.;
  vec3 p = eye*cells + (foam ? 8.25 : 0.); // Independent seeds for the two populations.
  vec3 phase = polarWindPhases(clock*(foam ? 16. : 39.)); // Slower bubble rise.
  vec3 axis = normalize(velocity); // Orient the short tails along the local current.
  vec3 drift = velocity*(globe ? .24 : 1.); // Slow unresolved clusters at planetary scale.
  float diameter = globe ? .83 : foam ? .81 : 1.62; // Relative to the fine ice-giant crystals.
  float a = precipitationTrails(p-drift*phase.x,ray,axis,globe,false,limit,diameter,!globe);
  float b = precipitationTrails(p-drift*phase.y+13.5,ray,axis,globe,false,limit,diameter,!globe);
  return mix(b,a,phase.z)*(globe ? .42 : 1.);
}

// Mix drifting snow above the interface and rising foam on both sides.
vec3 ammoniaWeather(
  vec3 color, // Ocean with distance haze already applied.
  vec3 eye, vec3 ray, // Body-local camera in radii and viewing direction.
  float clock, float light, // Animation time and incident daylight.
  float altitude, float path, // Local wave clearance and distance to the visible surface.
  bool globe // Preview aggregated showers in Polar Storms.
) {
  vec3 up = normalize(eye); // Vertical for settling crystals and buoyant foam.
  vec3 east = vec3(-up.z,0.,up.x); // Retain the zonal drift, including calmer poles.
  float fog = ammoniaFog(up,altitude,clock); // Dense showers in the thickest fog.
  if (altitude > 0. && fog > .01) {
    vec3 gust = east*(1.12+.36*sin(clock*${waterDrift}*7.))-.68*up;
    float snow = ammoniaParticles(eye,ray,gust,clock,path,globe,false);
    vec3 flakes = vec3(.83,.96,1.)*(.18+.82*light); // Cold, diffuse light.
    color = mix(color,flakes,min(.94,snow*1.65*smoothstep(.02,.64,fog)));
  }
  float froth = smoothstep(-.044,-.012,altitude)*(1.-smoothstep(.008,.036,altitude));
  if (froth > .01) {
    vec3 lift = 1.22*up+.28*east; // Rising bubbles lean with the current.
    float bubbles = ammoniaParticles(eye,ray,lift,clock,path,globe,true);
    float plume = cloudNoise((eye+ray*.008)*206.-up*sin(clock*${waterDrift}*5.)); // Break the foam into rising clusters.
    vec3 spray = mix(vec3(.74,.39,.16),vec3(.64,.99,.86),light*smoothstep(-.029,.0,altitude));
    spray *= .36+.88*plume;
    color = mix(color,spray,min(.92,1.82*froth*bubbles));
  }
  return color;
}

// Dark, polished faces reflect the pale fog. Light from the hot glass travels
// a shorter path up through troughs and scatters in the liquid before exiting.
vec3 ammoniaLight(
  vec3 n, vec3 normal, // Body radial and displaced wave normal.
  vec3 ray, vec3 sun, // Body-local view and illumination directions.
  float height, // Wave height in units of the ammonia amplitude.
  float crest, // Unsharpened wave field for the foaming rim.
  vec3 chop, float detail // Advected fine texture and its pixel visibility.
) {
  vec3 reflected = reflect(ray,normal); // Direction of the reflected fog bank.
  float facing = clamp(-dot(ray,normal),0.,1.); // Fresnel incidence.
  float fresnel = .09+.86*pow(1.-facing,4.);
  float day = smoothstep(-.19,.55,dot(n,sun));
  float diffuse = max(0.,dot(normal,sun));
  float ridge = smoothstep(.02,.68,height+.37*diffuse); // Light passing through the wave lip.
  vec3 body = mix(vec3(.002,.025,.016),vec3(.055,.61,.55),ridge*ridge);
  float horizon = dot(reflected,n); // Broad specular reflection of the fog line.
  float sheen = exp(-8.*abs(horizon-.12))+.46*smoothstep(.08,.83,horizon);
  float glint = pow(max(0.,dot(reflected,sun)),24.); // Broad reflection of the sun through haze.
  vec3 metal = vec3(.28,.61,.52)*sheen+vec3(.68,.85,.78)*glint;
  vec3 surface = body*(.47+.63*diffuse)*(1.-.6*fresnel)+metal*(.085+.915*fresnel);
  vec3 through = refract(ray,normal,.77); // Sample a broad patch of the glass through the swell.
  float ember = iceEmber(n+.026*through);
  float transmission = exp(-2.9*(height+.91)); // Extinction grows toward the crest.
  vec3 scatter = vec3(.97,.327,.066)*transmission*(.07+1.39*ember*ember)*(1.-fresnel);
  float breaker = smoothstep(.17,.71,crest)*smoothstep(.24,.75,cloudNoise(.51*chop+height));
  float grain = cloudNoise(chop*12.); // Fine foam pockets over the crest.
  float specks = smoothstep(.57,.79,.68*grain+.32*cloudNoise(chop*3.7));
  float foam = .34*breaker*mix(.15,specks,detail*detail); // Filter the unresolved foam on the globe.
  return mix(surface,vec3(.79,.99,.92),foam)*(.16+.84*day)+scatter;
}

vec3 waterSea(
  vec3 n, vec3 ray, vec3 sun, // Radial direction, view and star in body space.
  float clock, bool ammonia, float flash, float footprint // Surface type and lighting.
) {
  vec4 kx,ky;
  vec4 phase = seaPhases(n,clock,ammonia,kx,ky);
  vec4 s = sin(phase);
  // Filter slopes narrower than a pixel on the workbench globe and far horizon.
  vec4 weight = SWELL_WEIGHT*smoothstep(1.,3.,3.14159265/(max(.00001,footprint)*sqrt(kx*kx+ky*ky)));
  float crest = dot(weight,s);
  float height = dot(weight,s+.2*(s*s-.5));
  vec4 slope = weight*cos(phase)*(1.+.40*s);
  vec3 gradient = SWELL_EAST*dot(kx,slope)+vec3(0.,dot(ky,slope),0.);
  float radius = ammonia ? AMMONIA_SEA : METHANE_SEA;
  float scale = seaAmplitude(ammonia)/(radius+height*seaAmplitude(ammonia));
  vec3 normal = normalize(n-(gradient-n*dot(n,gradient))*scale);
  // Keep capillary ripples in the highlights so the large rollers set the silhouette.
  float t = seaPhaseTime(clock,ammonia);
  vec3 chop = n*580.+vec3(cos(29.*t),sin(29.*t),sin(18.*t));
  vec2 cap = vec2(dot(n,SWELL_EAST)+.31*n.y,n.y-.27*dot(n,SWELL_EAST))*2550.;
  cap += 1.7*vec2(sin(cap.y*.37+cap.x*.12+31.*t),cos(cap.x*.31-cap.y*.21-31.*t));
  vec2 ripple = vec2(cos(cap.x+height*6.-97.*t),sin(cap.y+height*5.-73.*t));
  float detail = 1.-smoothstep(.00024,.001,footprint/max(.12,abs(dot(ray,normal))));
  vec3 grain = vec3(cloudNoise(chop),cloudNoise(chop*1.53),cloudNoise(chop*2.13))-.5;
  vec3 textureSlope = SWELL_EAST*ripple.x+vec3(0.,ripple.y,0.);
  normal = normalize(normal+detail*(.067*textureSlope+.22*grain)*(ammonia ? .64 : 1.));
  if (ammonia) return ammoniaLight(n,normal,ray,sun,height,crest,chop,detail);
  vec3 reflected = reflect(ray,normal);
  float grazing = pow(1.-clamp(-dot(ray,normal),0.,1.),4.);
  float glint = max(0.,dot(reflected,sun));
  float light = smoothstep(-.19,.55,dot(n,sun));
  vec3 base = vec3(.018,.095,.165);
  vec3 sky = vec3(.24,.38,.53);
  float spindrift = cloudNoise(chop*.54+height*2.);
  float foam = smoothstep(.34,.78,crest)*smoothstep(.22,.67,spindrift+.28*grain.x);
  float cloud = cloudNoise(reflected*4.+sin(t));
  float diffuse = .38+.62*max(0.,dot(normal,sun));
  vec3 sea = base*(1.+.68*height)*diffuse+sky*(.10+.94*grazing)*(.57+.81*cloud);
  sea += vec3(.045,.22,.23)*smoothstep(.08,.75,crest)*diffuse*(1.-grazing);
  sea += vec3(.72,.88,.93)*foam*.76;
  sea += vec3(.89,.94,1.)*(.26*pow(glint,12.)+1.12*pow(glint,124.));
  return sea*(.12+.88*light)+NIMBUS_FLASH*flash*(.19+.55*grazing+.51*foam);
}
`;
