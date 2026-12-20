/** @file Composite the visible sunlit and self-luminous shells for the Polar Storms globe. */
import {polarCloudGLSL, uploadPolarCloudTextures} from './polar-clouds.js';
import {prepareCloudFlow} from './polar-flow.js';
import {metallizedIceGLSL, bindIceScars, ICE_SCAR_LIMIT} from './metallized-ice.js';
import {waterDrift, waterTowerGLSL, waterColumnGLSL} from './water-giant.js';
import {methaneDrift, methaneHazeDrift, methaneGLSL, methaneColumnGLSL} from './methane.js';
import {makeCloudNoise} from './cloud-noise.js';

// Ordered coverage shared with flight cirrus (RFL rendering/tone.mjs).
const orderedCoverageGLSL = `
float rflCoverage4x4(vec2 screen){
 const int bayer[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);
 ivec2 p=ivec2(screen);return (float(bayer[(p.x&3)+((p.y&3)<<2)])+.5)/16.;
}
`;
import {lightningEvent, lightningGLSL} from './polar-lightning.js';

// An opaque deck hides everything beneath it. During a transition only the
// receding deck and its immediate successor can contribute to the picture.
export function visibleCloudLayers(position, count) {
  if (!count) return [];
  const index = Math.floor(position);
  const fade = position - index;
  const layers = [];
  if (fade && index + 1 < count) layers.push({index:index + 1, opacity:1});
  layers.push({index, opacity:1 - fade});
  return layers;
}

const vertex = `#version 300 es
out vec2 screen;
void main(){
  screen=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
  gl_Position=vec4(screen,0.,1.);
}`;

const fragment = `#version 300 es
precision highp float;
in vec2 screen;
out vec4 pixel;
uniform int deck; // One of the four optical pack channels.
uniform int stage; // Jupiter pressure landmark, from ammonia ice (0) to droplet haze (7).
uniform highp sampler2D interiorWind; // Signed body-local velocity on the selected deep shell.
uniform bool iceGiant,waterGiant,solidIce,rapidJove;
uniform bool liquidRefraction; // Suppress the moving optical distortion for reduced motion.
uniform bool snowLayer; // Precipitation below the concentrated haze, still on wind channel 1.
uniform bool hasInteriorWind; // Tank mode falls back to the baked flow.
uniform float radius,opacity,seconds,windTime,waves;
uniform vec4 rotation;
uniform vec2 phases,caps;
uniform highp sampler3D grain;
${polarCloudGLSL}
${lightningGLSL}
${orderedCoverageGLSL}

float cloudNoise(vec3 p){
  return texture(grain,(p+.5)/32.).r;
}

// Use the game's noise volume to break up low-resolution deck edges when
// there is no photographic relief. Sample in body space to avoid a UV seam.
vec2 proceduralClouds(vec3 q){
  float curl=cloudNoise(q*15.)-.5;
  q.y+=.038*curl+.012*(cloudNoise(q*45.)-.5);
  float cells=.68*cloudNoise(q*54.)+.32*cloudNoise(q*171.);
  float filaments=cloudNoise(q*vec3(38.,83.,38.));
  vec2 field=polarSample(normalize(q),deck);
  field.x=clamp(field.x+.34*(cells-.5)+.24*(filaments-.5),0.,1.);
  field.y=.8*(cells-.5)+.56*(filaments-.5);
  return field;
}

float polarRim(vec3 n){
  float colat=degrees(acos(clamp(abs(n.y),0.,1.)));
  if(colat>24. || colat<.01 || (n.y>0.?caps.x:caps.y)<.5) return 0.;
  float az=sign(n.y)*atan(n.z,n.x)-(n.y>0.?phases.x:phases.y);
  float lobes=waves>0.?2.*cos(waves*az):0.;
  if(waves<0.) lobes=sin(3.*az+seconds)+sin(7.*az-.7*seconds);
  float d=(colat-13.-lobes)/2.2;
  return exp(-d*d);
}

// Diffuse sunlight gives way to red illumination and then disappears. Water
// clouds retain sharp edges but the low-coverage windows reveal darkness.
vec3 reflectedLight(vec3 n,vec3 view,vec2 field,float day){
  float band=smoothstep(.15,.85,mix(.12,.92,field.x));
  float rim=polarRim(n);
  if(stage==0){
    vec3 zone=vec3(1.,.935,.81),belt=vec3(.56,.29,.13);
    vec3 color=mix(belt,zone,band)*(1.+field.y*.32);
    color=mix(color,zone*1.24,rim*.8);
    color*=.1+.17*smoothstep(-.14,.18,day)+.88*max(0.,day);
    return color+vec3(.27,.39,.55)*pow(1.-view.z,3.)*smoothstep(-.25,.4,day);
  }
  if(stage==1){
    vec3 amber=mix(vec3(.22,.092,.05),vec3(.95,.575,.25),band*.78+rim*.22);
    return amber*(1.+.14*field.y)*(.4+.57*max(0.,day));
  }
  float window=smoothstep(.12,.43,field.x); // Cloud-poor hot spots admit little reflected light.
  vec3 ice=mix(vec3(.24,.018,.015),vec3(.94,.245,.145),band);
  return mix(ice,vec3(.98,.32,.2),rim*.7)*window*(1.+.38*field.y)*(.2+.7*max(0.,day));
}

// Dense charcoal clouds are lit through thin places by the cherry-red shell below.
vec3 stormDeck(vec3 q, vec3 view, float polarJet){
  vec3 p=q*vec3(6.,10.,6.);
  float billow=cloudNoise(p+vec3(0.,seconds*.12,0.));
  p+=1.9*(billow-.5);
  float cover=.46*billow+.29*cloudNoise(p*2.5)+.17*cloudNoise(p*6.)+.08*cloudNoise(p*14.);
  float rim=pow(1.-view.z,2.);
  vec3 ash=mix(vec3(.074,.071,.085),vec3(.35,.36,.38),smoothstep(.32,.76,cover));
  // Reveal the same moving rim as the overlying ice when a tank cap is enabled.
  float gaps=1.-smoothstep(.24,.49,cover-.145*polarJet);
  float light=gaps*(.73-.26*view.y)+.18*rim;
  return ash*(.55+.45*view.z)+vec3(.78,.054,.012)*light;
}

// Sample a moving 3D lattice of plumes on the wind-advected sphere. Summing
// Gaussian heads gives both the height and its gradient without UV seams.
vec3 liquidMetal(vec3 n,vec3 q,vec3 view){
  float scale=stage==5?10.:stage==6?8.:7.;
  vec3 p=q*scale;
  float curl=cloudNoise(p*.64);
  p+=.44*(curl-.5);
  vec3 tile=floor(p),f=fract(p);
  vec3 slope=vec3(0.);
  float height=0.,peaks=0.;
  for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec3 cell=vec3(x,y,z);
    vec3 h=fract((tile+cell+float(stage))*vec3(.1031,.11369,.13787));
    h+=dot(h,h.yxz+19.19);
    vec3 phase=fract((h.xxy+h.yxx)*h.zyx);
    vec3 center=cell+.5+.38*sin(6.2831853*phase+seconds*(.68+.71*phase.yzx));
    vec3 d=center-f;
    float w=exp(-7.*dot(d,d));
    slope+=w*d;
    height+=w;
    peaks+=w*w;
  }
  slope/=max(.00001,height);
  float boundary=1.-peaks/max(.000001,height*height);
  float head=smoothstep(.01,.9,height);
  // Outward ripples travel from each hot centre and die where neighbouring plumes meet.
  float wave=sin(23.*length(slope)-seconds*4.1+curl*5.);
  slope*=1.+.22*wave*(1.-boundary);
  float fine=cloudNoise(p*5.3);
  slope+=.075*vec3(fine-.5,cloudNoise(p*4.1)-.5,cloudNoise(p*6.4)-.5);
  // Transform the tangent slope with the globe. The cells rotate with the
  // material while the reflected sky moves across their curved surfaces.
  vec3 normal=normalize(n-1.45*(slope-n*dot(n,slope)));
  float z=normal.z*rotation.x-normal.x*rotation.y;
  vec3 normalView=vec3(normal.x*rotation.x+normal.z*rotation.y,
                       normal.y*rotation.z-z*rotation.w,
                       normal.y*rotation.w+z*rotation.z);
  vec3 reflection=reflect(vec3(0.,0.,-1.),normalView);
  float horizon=dot(reflection,normalize(vec3(-.28,.93,.22)));
  float fresnel=pow(1.-abs(normalView.z),3.);
  float sheen=exp(-36.*pow(abs(horizon-.48),2.))+.55*exp(-90.*pow(abs(horizon+.26),2.));
  float specular=pow(max(0.,dot(reflection,normalize(vec3(-.62,.53,.58)))),30.);
  float heat=clamp(.66*head+.28*curl+.18*fine,0.,1.);
  vec3 hot=stage==5?vec3(1.,.23,.025):stage==6?vec3(1.,.65,.12):vec3(1.,.9,.72);
  vec3 metal=stage==6?vec3(1.,.77,.38):vec3(.76,.88,1.);
  vec3 sky=mix(vec3(.06,.095,.16),metal*.68,smoothstep(-.2,.75,horizon));
  vec3 reflected=sky+metal*(.76*sheen+.35*fresnel)+vec3(1.,.95,.84)*specular*1.6;
  float emission=.14+.52*heat+.68*smoothstep(.35,.72,boundary);
  if(stage==5) return hot*(.45+.77*emission)+reflected*vec3(.31,.21,.075);
  return reflected*(.65+.17*heat)+hot*emission*(stage==6?.73:.53);
}

${methaneGLSL}
${waterTowerGLSL}
${metallizedIceGLSL}

// All samples in the column follow the same wind as the visible filaments.
vec3 upperWind;
vec3 methaneCloudPoint(vec3 n){
  return methaneZonal(normalize(n-.18*upperWind),windTime*${methaneDrift});
}
${methaneColumnGLSL}
${waterColumnGLSL}

vec3 bodyDirection(vec3 view){
  float z=view.z*rotation.z-view.y*rotation.w;
  return vec3(view.x*rotation.x-z*rotation.y,view.y*rotation.z+view.z*rotation.w,
              view.x*rotation.y+z*rotation.x);
}

vec3 waterLight(vec3 n,vec2 field,vec3 wind,out float coverage){
  vec3 light=bodyDirection(normalize(vec3(-.62,.48,.64)));
  vec3 ray=bodyDirection(vec3(0.,0.,-1.));
  float phase=windTime*${waterDrift};
  vec3 q=methaneZonal(normalize(n-.18*wind),phase);
  float front=waterCloudCover(q,field.x);
  float daylight=smoothstep(-.16,.25,dot(n,light));
  float strength=strike.w*exp(-length(n-strike.xyz)*10.);
  float rim=polarRim(n);
  float depression=.42*smoothstep(.969,.999,abs(n.y));
  coverage=1.;
  if(deck<2){
    // Peel the anvil layer back to the exposed rain towers on the second stop.
    float top=deck==0?WATER_TOP:mix(WATER_BASE,WATER_TOP,.60);
    vec3 eye=n*top-2.*ray;
    vec2 base=cloudChord(eye,ray,WATER_BASE);
    vec4 flash=vec4(methaneZonal(strike.xyz,phase),strike.w);
    vec4 bank=waterAnvils(methaneZonal(eye,phase),methaneZonal(ray,phase),methaneZonal(light,phase),
                          front,vec2(depression,.12*rim),0.,1.25,top,flash);
    float fog=smoothstep(.0,.24,base.y-base.x);
    coverage=mix(fog,1.,bank.a);
    vec3 sky=mix(vec3(.16,.26,.39),vec3(.71,.79,.87),front);
    sky*=.035+daylight*(.19+.71*sqrt(max(0.,dot(n,light))));
    return (bank.rgb+(1.-bank.a)*sky*fog)/max(.001,coverage);
  }
  float curtain=.76*cloudNoise(q*vec3(14.,32.,14.)+field.x)+.24*cloudNoise(q*vec3(87.,118.,87.));
  float wet=smoothstep(.09,.59,front);
  vec3 overcast=mix(vec3(.07,.13,.22),vec3(.48,.59,.68),curtain);
  overcast*=(.08+.92*daylight)*(.57+.46*front+.31*rim);
  if(deck==3){
    vec3 sea=waterSea(n,ray,light,windTime,false,strength,.0035);
    overcast=mix(sea,overcast,.84*wet*smoothstep(.31,.75,curtain));
  }
  return waterRain(overcast,n,ray,wind,windTime,wet*(deck==3?.58:1.),daylight,strength,true);
}


vec3 iceLight(vec3 n,vec3 view,vec2 field,vec3 wind,out float coverage){
  upperWind=wind;
  vec3 sun=normalize(vec3(-.62,.48,.64));
  vec3 light=bodyDirection(sun);
  vec3 ray=bodyDirection(vec3(0.,0.,-1.));
  coverage=1.;
  vec4 bank=vec4(0.);
  float shade=0.;
  if(deck==0){
    vec3 eye=n*ICE_TOP-2.*ray;
    vec2 haze=cloudChord(eye,ray,ICE_HAZE);
    float tangent=-dot(eye,ray);
    float footprint=length(fwidth(view.xy))*.5;
    float optical=4.68+2.08*field.x;
    bank=methaneBank(eye,ray,light,footprint,optical,0.);
    float veil=methaneVeil(max(0.,length(eye+ray*tangent)-ICE_HAZE));
    coverage=bank.a+(1.-bank.a)*veil;
    n=normalize(eye+ray*(haze.x>0.?haze.x:tangent));
    if(haze.x>0.) shade=methaneShadow(n*ICE_HAZE,light,footprint,optical)*smoothstep(0.,.16,haze.y-haze.x);
  }
  float elevation=dot(n,light);
  float grazing=pow(max(0.,1.-abs(dot(n,ray))),3.);
  float rim=polarRim(n);
  if(deck<2){
    vec3 q=methaneZonal(normalize(n-.18*wind),windTime*${methaneHazeDrift});
    vec3 haze=methaneSky(q,field,elevation,grazing,dot(ray,light),shade);
    haze*=1.-(.20+.10*float(deck))*rim;
    if (snowLayer) {
      float daylight=smoothstep(-.14,.38,elevation); // Keep the night hemisphere dark.
      vec3 eye=n*mix(ICE_SNOW_BASE,ICE_SNOW_TOP,.5); // Halfway through the snowfall.
      vec3 clouds=methaneStormColor(n,ray,light,.07,daylight,field,
                                   methaneFlow(wind,windTime,false),false,vec4(0.));
      return methaneSnow(mix(clouds,haze,.48),eye,ray,wind,windTime,daylight,true);
    }
    return (haze*(coverage-bank.a)+bank.rgb)/max(.001,coverage);
  }
  MethaneFlow flow=methaneFlow(wind,windTime,deck==3);
  float daylight=smoothstep(-.14,.38,elevation);
  vec3 color=methaneStormColor(n,ray,light,.07,daylight,field,flow,deck==3,strike);
  color*=1.-.46*rim;
  // The dark gap on the way to the glass has no fifth wind channel.
  return deck==3 ? mix(ICE_ABYSS,color,smoothstep(.0,.93,opacity)) : color;
}

vec3 interiorLight(vec3 n,vec3 view){
  if(stage==4){
    float haze=cloudNoise(n*3.+seconds*.1);
    return vec3(.38,.013,.035)*(.68+.33*view.z+.14*(haze-.5));
  }
  vec3 wind=hasInteriorWind?texture(interiorWind,polarUV(n)).xyz:
    (polarWindAt(n,deck)*255.-128.)*uPolarWindScale;
  // Bound displacement through the loop so small eddies never stretch indefinitely.
  vec3 q=normalize(n-wind*(1.5*sin(windTime*.78539816)));
  if(stage==3) return stormDeck(q,view,polarRim(n));
  return liquidMetal(n,q,view);
}

void main(){
  vec2 p=screen/radius;
  float footprint=length(dFdx(p));
  float r2=dot(p,p);
  vec3 sun=normalize(vec3(-.52,.42,.8));
  if(r2>1.){
    if(solidIce){
      if(r2>1.32) discard;
      pixel=vec4(ICE_ABYSS,opacity*(1.-smoothstep(1.,1.32,r2)));
      return;
    }
    // Approximate the Class I orbital column in the orthographic preview.
    // Fade with the outer deck so the halo never follows a deeper shell.
    if(stage==0&&!iceGiant&&!waterGiant){
      float h=(sqrt(r2)-1.)/.205;
      if(h>=1.) discard;
      float day=dot(normalize(p),sun.xy);
      float light=.01+smoothstep(-.16,.18,day)*(.24+.68*max(0.,day));
      float fog=1.-exp(-3.*pow(1.-h,2.5));
      pixel=vec4(vec3(.85,.89,.93)*light,opacity*fog);
      return;
    }
    if(waterGiant||stage<4||r2>2.56) discard;
    float strength=stage==4?.12:stage==5?.44:stage==6?.48:.55;
    vec3 tint=stage<6?vec3(1.,.15,.03):stage==6?vec3(1.,.59,.16):vec3(1.,.91,.69);
    pixel=vec4(tint,opacity*strength*exp(-8.*(sqrt(r2)-1.)));
    return;
  }
  vec3 view=vec3(p,sqrt(1.-r2));
  // Undo the contour globe's pitch and yaw before sampling the body map.
  vec3 n=bodyDirection(view);
  if(solidIce){
    vec3 ray=bodyDirection(vec3(0.,0.,-1.));
    vec3 light=bodyDirection(normalize(vec3(-.62,.48,.64)));
    vec3 arcs=iceLightning(n-2.*ray,ray,2.);
    vec4 bend=liquidRefraction?liquidShimmer(n,ray,.06,windTime,true):vec4(0.);
    vec3 glass=metallizedIce(normalize(n+bend.xyz),ray,light,false,footprint);
    pixel=vec4(glass*(1.+.56*bend.w)+arcs,opacity);
    return;
  }
  vec3 color;
  float coverage=1.;
  if(waterGiant&&stage>=4){
    vec3 ray=bodyDirection(vec3(0.,0.,-1.));
    vec3 light=bodyDirection(normalize(vec3(-.62,.48,.64)));
    vec4 bend=liquidRefraction&&stage==5?liquidShimmer(n,ray,.06,windTime,false):vec4(0.);
    color=waterSea(normalize(n+bend.xyz),ray,light,windTime,stage==5,0.,footprint);
    if(stage==5){
      float daylight=smoothstep(-.16,.66,dot(n,light));
      float altitude=.009; // Show the local fog and drift just above the moving waves.
      float wave=seaHeight(n,windTime,true);
      vec3 eye=n*(AMMONIA_SEA+wave+altitude);
      // Project the same clumps into the layer cutaway, lengthening the
      // path at the limb as in the distant cirrus pass.
      float threshold=-log(1.-rflCoverage4x4(gl_FragCoord.xy));
      float ds=FOAM_HEIGHT/(4.*max(.32,view.z));
      float optical=0.;
      for(int i=0;i<4;i++){
        float h=1.-(float(i)+.5)*.25;
        float density=ammoniaFroth(n,wave,h*FOAM_HEIGHT,windTime,footprint);
        if(foamCrossing(optical,density,ds,threshold)){
          color=foamLight(h,daylight);
          break;
        }
      }
      float fog=ammoniaFog(n,altitude,windTime);
      color=mix(color,vec3(.38,.64,.609)*(.11+.89*daylight),fog*(.19+.39*(1.-view.z)));
      color=ammoniaWeather(color,eye,ray,windTime,daylight,altitude,altitude,true);
    }
  }else if(!rapidJove&&!iceGiant&&!waterGiant&&stage>=3){
    color=interiorLight(n,view);
  }else{
    // Bend the low-resolution meridians with sub-cell zonal shear in the sunlit belts.
    vec3 samplePoint=n;
    if(stage<2&&uPolarDowndrafts>.5){
      float shear=cloudNoise(n*vec3(6.,32.,6.)+sin(windTime*.392699)*.35)-.5;
      samplePoint=normalize(n+vec3(-n.z,0.,n.x)*shear*(8./uPolarSize.x));
    }
    vec4 flow=polarFlowAt(samplePoint,deck);
    vec3 wind=(flow.rgb*255.-128.)*uPolarWindScale*polarChannel(uPolarLayerFlow,deck);
    wind-=n*dot(n,wind);
    vec3 loop=polarWindPhases(windTime);
    vec2 field=uGasHasPhoto>.5?polarAdvected(n,deck,wind,windTime):
      mix(proceduralClouds(normalize(n-wind*loop.y)),proceduralClouds(normalize(n-wind*loop.x)),loop.z);
    if(rapidJove){
      // The spherical solver coordinates keep projected contours aligned at any viewing angle.
      vec3 streak=normalize(n-.83*wind);
      float shear=cloudNoise(streak*vec3(7.,36.,7.));
      float ribbon=cloudNoise(streak*vec3(16.,96.,16.)+2.6*shear);
      float flow=mix(field.x,smoothstep(.012,.076,length(wind)),.38);
      float heat=.42*flow+.8*(.44*shear+.36*ribbon+.20*(.5+field.y))+.024*float(deck);
      vec3 red=mix(vec3(.046,.005,.018),vec3(.77,.042,.009),smoothstep(.43,.72,heat));
      color=mix(red,vec3(1.48,.49,.047),smoothstep(.70,.99,heat))*(.71+.29*view.z);
    }else if(iceGiant) color=iceLight(n,view,field,wind,coverage);
    else if(waterGiant) color=waterLight(n,field,wind,coverage);
    else {
      float day=dot(view,sun);
      color=reflectedLight(n,view,field,day);
      if(stage<2&&flow.a>0.){
        float opening=polarOpening(flow.a,field,n.y);
        color=polarBlue(color,opening,stage==0?1.:.5,max(0.,day));
      }
    }
  }
  if((!iceGiant&&!waterGiant)||dot(n,strike.xyz)>0.) color=illuminate(color,n,iceGiant?ICE_FLASH:strikeTint);
  pixel=vec4(color,opacity*coverage);
}`;

/** Bake a preview-only velocity texture at the pack's resolution for a deeper solver level. */
function bakeInteriorWind(gl /* Preview context. */, pack /* Wind grid and cap settings. */, shell /* Solver level. */) {
  const {width, height} = pack; // Match the optical pack's spherical UV convention.
  const flow = prepareCloudFlow(pack.flow_state, shell.wind); // Preserve the chosen polar caps.
  const data = new Float32Array(width * height * 4); // Signed XYZ velocity with padding for RGBA16F.
  for (let row = 0; row < height; row++) {
    const latitude = (.5 - row / (height - 1)) * Math.PI; // North to south, including poles.
    const r = Math.cos(latitude); // Radius of this latitude circle.
    for (let col = 0; col < width; col++) {
      const lon = ((col + .5) / width - .5) * 2 * Math.PI; // Wrap on the antimeridian.
      const n = {x:r*Math.cos(lon), y:Math.sin(latitude), z:r*Math.sin(lon)};
      data.set(flow(n), (row * width + col) * 4);
    }
  }
  const texture = gl.createTexture(); // Released with the preview pack.
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.FLOAT, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

export function createCloudGlobe(size, radiusScale = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const gl = canvas.getContext('webgl2', {antialias:false, depth:false});
  if (!gl) throw Error('RFL clouds require WebGL 2.');
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_3D, gl.createTexture());
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, 32, 32, 32, 0, gl.RED, gl.UNSIGNED_BYTE, makeCloudNoise());
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.uniform1i(gl.getUniformLocation(program, 'grain'), 2);
  gl.activeTexture(gl.TEXTURE0);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const uniforms = {};
  for (const name of ['deck','stage','hasInteriorWind','radius','opacity','seconds','windTime','iceGiant','waterGiant','rapidJove','liquidRefraction','snowLayer','solidIce','uIceHeat','uIceCharge',
    ...Array.from({length:ICE_SCAR_LIMIT},(_,i)=>'uIceScar['+i+']'),'waves','rotation','phases','caps',
    'strike','strikeTint','strikeView','strikeEvent']) {
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  gl.uniform1i(gl.getUniformLocation(program, 'interiorWind'), 3);
  const interior = new Map(); // Cache only the deep wind textures visited in this run.
  let textures;
  return {
    clear() {
      textures?.dispose();
      textures = null;
      for (const texture of interior.values()) gl.deleteTexture(texture);
      interior.clear();
    },
    draw(decoded, shells, position, {yaw, pitch, time, phaseN, phaseS, lightning=true, impacts}) {
      if (gl.isContextLost()) throw Error('WebGL context lost. Select RFL clouds to retry.');
      if (!textures) {
        textures = uploadPolarCloudTextures(gl, decoded);
        textures.bind(program, 0, 1);
      }
      const state = decoded.pack.flow_state;
      const rapid = state.magic?.spin === 6 && state.magic.buoyancy === 4;
      gl.uniform1i(uniforms.rapidJove, +rapid);
      gl.uniform1i(uniforms.iceGiant, +!!state.iceGiant);
      gl.uniform1i(uniforms.waterGiant, +!!state.waterGiant);
      gl.uniform1i(uniforms.liquidRefraction, +(!!state.waterGiant && !reducedMotion?.matches));
      const poles = state.magic?.poles ?? 'both';
      gl.uniform2f(uniforms.caps, +(poles==='both'||poles==='north'), +(poles==='both'||poles==='south'));
      gl.uniform1f(uniforms.waves, state.regime==='polygon' ? state.m : state.regime==='chaotic' ? -1 : 0);
      gl.uniform2f(uniforms.phases, phaseN, phaseS);
      gl.uniform4f(uniforms.rotation, Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch));
      gl.uniform1f(uniforms.seconds, time);
      gl.uniform1f(uniforms.windTime, (time - state.time) * decoded.pack.animation.suggested_time_scale);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.activeTexture(gl.TEXTURE3);
      const focus = shells[Math.round(position)];
      for (const {index, opacity} of visibleCloudLayers(position, shells.length)) {
        const shell = shells[index];
        const deepWind = !rapid && !state.iceGiant && !state.waterGiant && (shell.stage === 3 || shell.stage >= 5) && !!shell.wind;
        if (deepWind) {
          if (!interior.has(shell)) interior.set(shell, bakeInteriorWind(gl, decoded.pack, shell));
          gl.bindTexture(gl.TEXTURE_2D, interior.get(shell));
        }
        gl.uniform1i(uniforms.hasInteriorWind, +deepWind);
        const event = lightning && (!state.iceGiant || shell.deck === 3) && lightningEvent(shell, time, decoded.pack.seed, focus);
        if (event) {
          gl.uniform4f(uniforms.strike, ...event.origin, event.strength);
          gl.uniform3fv(uniforms.strikeTint, event.tint);
          gl.uniform4f(uniforms.strikeView, Math.cos(event.heading), Math.sin(event.heading), event.scale, event.span);
          gl.uniform3f(uniforms.strikeEvent, event.seed, event.age, event.depth);
        } else {
          gl.uniform4f(uniforms.strike, 0, 0, 0, 0);
        }
        gl.uniform1i(uniforms.solidIce, +!!shell.solid);
        gl.uniform1i(uniforms.snowLayer, +!!shell.snow);
        if (shell.solid) {
          bindIceScars((name,value)=>gl.uniform4fv(uniforms[name],value),impacts,shell.radius,time,lightning);
        }
        gl.uniform1i(uniforms.stage, shell.stage);
        gl.uniform1i(uniforms.deck, shell.deck ?? 0);
        gl.uniform1f(uniforms.radius, shell.radius * radiusScale);
        gl.uniform1f(uniforms.opacity, opacity);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      return canvas;
    },
  };
}
