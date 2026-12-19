/** @file Solid, internally lit water ice for flight and the climate globe. */

export const ICE_SCAR_LIMIT = 4;
export const ICE_DISCHARGE_SECONDS = 3;

// Normals follow the planet's rotation. Fractures remain after the fresh heat fades.
export function bindIceScars(set, impacts, surfaceRadius, time, lightning = true) {
  const charge = [0, 0, 0, 0];
  const heat = [0, 0, 0, 0];
  let slot = 0;
  for (let i = (impacts?.length ?? 0) - 1; i >= 0 && slot < ICE_SCAR_LIMIT; i--) {
    const hit = impacts[i];
    if (!hit.ice || time < hit.time) continue;
    set('uIceScar[' + slot + ']', [...hit.localNormal, hit.radius / surfaceRadius]);
    const age = time - hit.time;
    if (lightning) charge[slot] = Math.max(0, 1 - age / ICE_DISCHARGE_SECONDS);
    heat[slot++] = Math.exp(-age / 3);
  }
  for (; slot < ICE_SCAR_LIMIT; slot++) set('uIceScar[' + slot + ']', [0, 0, 0, 0]);
  set('uIceHeat', heat);
  set('uIceCharge', charge);
}

export const metallizedIceGLSL = `
uniform vec4 uIceScar[${ICE_SCAR_LIMIT}];
uniform vec4 uIceHeat, uIceCharge;

// Coordinates are in ice-surface radii for both the orbit camera and the globe.
// The discharge starts on a crack and forks above the surface. Each channel
// holds its shape for one stroke, then a new path forms as the charge drains.
vec3 iceLightning(vec3 eye, vec3 ray, float limit) {
  vec3 glow = vec3(0.);
  for (int i=0; i<${ICE_SCAR_LIMIT}; i++) {
    float charge = uIceCharge[i];
    if (charge<=0.) continue;
    vec4 scar = uIceScar[i];
    vec3 up = scar.xyz;
    float span = clamp(scar.w*2.,.009,.24);
    float closest = clamp(dot(up-eye,ray),0.,limit);
    if (length(eye+closest*ray-up)>span*1.55) continue;
    vec3 east = normalize(cross(up,abs(up.y)<.93?vec3(0,1,0):vec3(1,0,0)));
    vec3 north = cross(up,east);
    float age = (1.-charge)*${ICE_DISCHARGE_SECONDS.toFixed(1)};
    float origin = dot(up,vec3(31.,53.,19.));
    for (int k=0; k<16; k++) {
      float lane = float(k);
      float clock = age*(2.9+1.6*gasHash(lane)) + fract(lane*.618);
      float seed = origin+lane*23.+floor(clock)*37.;
      float pulse = 1.-smoothstep(.18,.91,fract(clock));
      if (pulse<.02 || charge<.65*gasHash(seed+4.)) continue;
      float az = lane*2.39996 + gasHash(seed)*1.45;
      vec3 lateral = east*cos(az)+north*sin(az);
      vec3 across = cross(up,lateral);
      float reach = span*(.42+.64*gasHash(seed+1.));
      float start = scar.w*(.06+.53*gasHash(seed+2.));
      // Short streamers at the point of contact stay visible to a low camera.
      if (k>=12) {
        start *= .022;
        reach *= .17;
      }
      float height = .15+.43*gasHash(seed+3.);
      vec3 last = normalize(up+start*lateral)-eye;
      float width = reach*.0046;
      vec3 channel = vec3(0.);
      for (int j=1; j<=8; j++) {
        float f = float(j)*.125;
        float id = seed+float(j)*5.;
        float zig = gasHash(id)-.5;
        float rise = height*sin(3.14159*f)+.095*(gasHash(id+1.)-.5);
        vec3 tangent = lateral*(start+reach*f)+across*(zig*reach*.17);
        vec3 point = normalize(up+tangent)*(1.+reach*max(0.,rise))-eye;
        vec3 kink = (last+point)*.5+reach*.054*((gasHash(id+2.)-.5)*across+(gasHash(id+3.)-.5)*up);
        channel += gasBolt(ray,last,kink,width,limit,width*3.)+gasBolt(ray,kink,point,width*.88,limit,width*3.);
        if (j==3 || j==6) {
          vec3 split = point+reach*(across*sign(zig)*.10+.035*lateral-.035*up);
          vec3 tip = split+reach*(across*zig*.17+.085*lateral-.065*up);
          channel += .64*gasBolt(ray,point,split,width*.64,limit,width*2.);
          channel += .48*gasBolt(ray,split,tip,width*.47,limit,width*2.);
        }
        last = point;
      }
      glow += channel*pulse*charge;
    }
  }
  return glow*vec3(.68,.87,1.25);
}


// Split the glass along branching rays and a broken compression ring.
vec3 iceFracture(vec3 n, vec4 scar, float heat, float footprint) {
  if (scar.w <= 0.) return vec3(0.);
  vec3 d = (n - scar.xyz) / scar.w;
  float r = length(d);
  if (r > 1.28) return vec3(0.);
  vec3 axis = abs(scar.y) < .95 ? vec3(0.,1.,0.) : vec3(1.,0.,0.);
  vec3 t = normalize(cross(axis, scar.xyz));
  vec2 p = vec2(dot(t,d),dot(cross(scar.xyz,t),d));
  // Each sector gets its own fracture angle, length and fork point.
  float angle = dot(p,p) > 1.e-10 ? atan(p.y,p.x) : 0.;
  float sector = fract(angle/6.2831853)*11.;
  float seed = fract(sin(floor(sector)*23.61+dot(scar.xyz,vec3(6.3,17.,29.)))*811.);
  float chip = cloudNoise(d*19.)-.5;
  float rough = .012*chip+.035*(cloudNoise(d*7.)-.5);
  float across = r*(fract(sector)-.2-.6*seed)*.5712+clamp(rough,-.08*r,.08*r);
  float fork = r-.22-.27*fract(seed*8.);
  float branch = abs(across+fork*(seed>.5?.34:-.34)+rough);
  float seam = min(abs(across),max(branch,-fork)*1.8);
  float ring = abs(r-.31+.04*chip+.095*(cloudNoise(d*5.)-.5));
  float aa = footprint / scar.w;
  // Crushed glass and hairline splits replace the broad spokes at close range.
  float grit = cloudNoise(d*97.+11.)-.5;
  float core = 1.-smoothstep(.04,.28,r+.05*chip);
  float width = mix(.012,.0025,core);
  float crack = 1.-smoothstep(.0008,width+aa,min(seam,ring*1.5));
  float shards = 1.-smoothstep(.003,.04+aa*20.,abs(chip+.14*grit));
  crack = max(crack,core*shards*(.65+grit));
  float extent = .62+.62*fract(seed*4.);
  float mask = 1.-smoothstep(.45*extent,extent,r+.05*chip);
  float glass = core*(.18+.38*chip+.27*grit);
  float hot = (.24+.76*heat)*(mask*crack+glass+.38*exp(-85.*r*r));
  return vec3(1.,.235,.045)*hot/(1.+aa*16.);
}

// Both the solid glass and diffuse light in the overlying ocean see the same hot regions.
float iceEmber(vec3 under /* Position just beneath the glass in ice radii. */) {
  float heat = .56*cloudNoise(under*5.)+.30*cloudNoise(under*19.)+.14*cloudNoise(under*62.);
  return smoothstep(.23,.81,heat);
}

// All inputs are in body coordinates. Unlike a liquid wave, the facets stay fixed.
vec3 metallizedIce(vec3 n, vec3 ray, vec3 sun, bool reduceFlashing, float footprint) {
  // A neighbouring pixel may hit the sky. Project the camera footprint
  // onto this facet instead of differentiating normals across the limb.
  float pixel = footprint / max(.01, abs(dot(n,ray)));
  vec3 p = n*7. + .19*vec3(cloudNoise(n*18.),cloudNoise(n*22.),cloudNoise(n*17.));
  vec3 cell = floor(p), f = fract(p), face = vec3(0.);
  float first = 9., second = 9.;
  for (int z=-1; z<=1; z++) for (int y=-1; y<=1; y++) for (int x=-1; x<=1; x++) {
    vec3 stepCell = vec3(x,y,z);
    vec3 hash = fract((cell+stepCell)*vec3(.1031,.1030,.0973));
    hash += dot(hash, hash.yxz+33.33);
    vec3 offset = fract((hash.xxy+hash.yxx)*hash.zyx)-.5;
    vec3 delta = stepCell+.5+.76*offset-f;
    float dist = dot(delta,delta);
    if (dist < first) {
      second = first;
      first = dist;
      face = offset;
    } else second = min(second,dist);
  }
  // A cold specular skin covers the warm inclusions below it.
  float edge = second-first;
  vec3 grain = vec3(cloudNoise(n*36.),cloudNoise(n*53.),cloudNoise(n*47.))-.5;
  // Fine cleavage and inclusions resolve at low altitude. Fade each octave
  // before its features become smaller than a pixel.
  float cleft = 0.;
  float inclusions = 0.;
  float scale = 180.;
  for (int i=0; i<3; i++) {
    float visibility = 1.-smoothstep(.12,.8,pixel*scale);
    if (visibility<=0.) break;
    vec3 detail = vec3(cloudNoise(n*scale),cloudNoise(n*scale+9.),cloudNoise(n*scale-7.))-.5;
    grain += detail*visibility*.54;
    cleft += visibility*(1.-smoothstep(.002,.023+pixel*scale*.15,abs(detail.x)))*max(0.,detail.y);
    inclusions += visibility*detail.z;
    scale *= 8.;
  }
  vec3 normal = normalize(n+.105*face+.062*grain);
  vec3 reflected = reflect(ray,normal);
  float fresnel = pow(1.-clamp(dot(-ray,n),0.,1.),4.);
  float horizon = dot(reflected,normalize(vec3(.23,1.,-.12)));
  float sheen = exp(-18.*abs(horizon-.32))+.23*smoothstep(.1,.92,horizon);
  float glint = max(0.,dot(reflected,sun));
  vec3 glass = vec3(.037,.022,.044)+vec3(.070,.12,.21)*(.69*sheen+1.20*fresnel);
  // Only a weak reflection reaches the ice through the deep cloud column.
  glass += vec3(.43,.60,.86)*(.058*pow(glint,14.)+.19*pow(glint,220.));
  vec3 under = n + .026*refract(ray,n,.64);
  float ember = iceEmber(under); // Diffuse glow under this facet.
  // Fine inclusions interrupt the molten-looking light inside a vein
  // while the specular surface continues across it.
  float vein = 1.-smoothstep(.001,.019+pixel*4.,edge);
  vein *= .52+.48*smoothstep(-.28,.44,inclusions+.37*grain.x);
  float fissure = vein*(.27+.73*ember)/(1.+pixel*54.);
  vec3 glow = vec3(.24,.044,.009)*ember*ember + vec3(.62,.17,.029)*fissure;
  glow += vec3(.62,.127,.021)*(cleft+.064)*(.40+ember)*max(.1,1.+inclusions);
  vec3 color = glass + glow*(1.-.84*fresnel);
  for (int i=0; i<${ICE_SCAR_LIMIT}; i++) {
    color += iceFracture(n,uIceScar[i],reduceFlashing ? 0. : uIceHeat[i],pixel);
  }
  return color;
}
`;
