/** @file Animate the tank experiment and the spherical MagIC and RFL previews. */
import {prepareCloudFlow, prepareMagicWind, prepareMagicDowndraft, magicDeckLevels, magicSpeedContour, flowSpeedContour} from './polar-flow.js';
import {cloudPhotoDetail,encodePolarClouds,decodePolarClouds,samplePolarWind} from './polar-clouds.js';
import {RAPID_JOVE} from './rapid-jove.js';
import {ICE_SCAR_LIMIT} from './metallized-ice.js';
import {createCloudGlobe} from './polar-cloud-globe.js';
import {JUPITER_PRESSURES_BAR} from './magic-profile.js';
import {ICE_DEPTHS, WATER_DEPTHS, JUPITER_DEPTHS, descentLevels, displayRadius, iceDisplayRadius, pressureLabel} from './polar-depth.js';
// Polar storms explorer: the laboratory Ro/E regime relation for polygonal
// shear-layer vortices, rendered two ways — the workbench's Saturn-style
// cloud-band painter, and a dye-streak emulation of the tank experiments.
// Both views are prescribed kinematics (appearance models), not fluid
// solutions; see storm-regime.js for the provenance of the relation itself.

import {classifyPolarStorm,regimeFromWorld} from './storm-regime.js';
import {createCoordinates,paintClouds} from './saturn-model.js';

const TAU=2*Math.PI; // One full turn in radians.
const MIDBAND = {samples:144, interval:1/15, lifetime:45, tail:.38}; // 9.6 s of persistent zonal streaks.
const POLAR = {samples:88, interval:1/30, lifetime:11, tail:.2}; // Keep the tight jet turns legible.
const MIDBAND_LIMIT = Math.sin(50*Math.PI/180); // Match the tank cap blend in prepareCloudFlow.

/** Keep each trail's sampling cadence until it renews, even if the wind crosses the cap. */
export function streamerProfile(y /* Latitude sine on the unit sphere. */){
 return Math.abs(y)<MIDBAND_LIMIT?MIDBAND:POLAR;
}
const SECONDS_PER_LAYER=4;
const STORM_NAMES={2:'ellipse',3:'triangle',4:'square',5:'pentagon',6:'hexagon',7:'heptagon',8:'octagon',9:'nonagon',10:'decagon'}; // Bundle the settings used by `name`.

// Visible levels run from the outside inward. Ease into each shell and
// reverse at the two ends without displaying either endpoint twice.
export function shellFocus(seconds, count){
 if(!count)return {index:-1,position:0,brightness:[]};
 const last=count-1;
 const phase=last?(seconds/SECONDS_PER_LAYER)%(2*last):0;
 const depth=last-Math.abs(last-phase);
 const start=Math.floor(depth),t=depth-start;
 const position=start+t*t*(3-2*t);
 const brightness=Array.from({length:count},(_,i)=>.05+.95/(1+3.2*(i-position)**2));
 return {index:Math.round(position),position,brightness};
}

/** Read the same signed winds and speed scale that flight uses, including both polar caps. */
export function rapidJoveShells(decoded) {
 const {pack} = decoded;
 const {deckLevels, speedScale} = pack.flow_state.magic;
 const descriptions = [
  'Fast horizontal flow carries the upper haze past sunset.',
  'Radial motion peaks near this level in the 33-layer run.',
  'Mineral hail falls through a second thick cloud bank.',
  'The day–night temperature wave has faded. Polar winds persist.',
 ];
 return pack.layers.map((layer, deck) => {
  const wind = ({x, y, z}) => samplePolarWind(decoded, [x, y, z], deck);
  return {
   deck, stage:deck, level:deckLevels[deck]+1, radius:layer.radius_ratio, parts:[], wind,
   description:layer.radius_ratio.toFixed(3)+' R · '+descriptions[deck],
   contour:flowSpeedContour(wind, pack.width, pack.height, 30 * speedScale),
   color:alpha=>'hsla('+(46-13*deck)+',100%,80%,'+alpha+')',
  };
 });
}

export function initPolarStormsTab(){
 const $=id /* Identify the page control to bind for `initPolarStormsTab`. */=>document.getElementById(id); // Resolve a control by its markup ID.
 const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'); // Carry the result of `globalThis.matchMedia` into `paused`.
 const clamp=(v /* Value before limiting. */,lo /* Lower bound. */,hi /* Upper bound. */)=>Math.min(hi,Math.max(lo,v)); // Keep samples inside the supported interval.

 // Theme colors for canvas work (strokes/fills need explicit rgb channels),
 // parsed once here so every view follows --theme-violet and friends.
 const themeRGB=(
   name /* Name passed to `getComputedStyle.getPropertyValue` for `themeRGB`. */,
   fb /* Keep fb in the result passed back by `themeRGB`. */
 )=>{
  const v=(globalThis.getComputedStyle?getComputedStyle(document.documentElement).getPropertyValue(name):'').trim(); // Pass the result of `trim` to `exec`.
  const m=/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v); // Decide whether `themeRGB` can return early.
  if(!m)return fb;
  const h=m[1].length===3?m[1].replace(/./g,c /* Text matched by the replacement pattern. */=>c+c):m[1]; // Source of the selected range in `themeRGB`.
  return [parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)];
 }; // Prepare `panelRGB` for `initPolarStormsTab`.
 const [VR,VG,VB]=themeRGB('--theme-violet',[168,96,255]); // Read the matching outputs from one call to `themeRGB`.
 const keyColor='rgb('+themeRGB('--theme-text',[232,229,241]).join(',')+')'; // Pressure key on the globe.
 const violet=a /* Additive term for `violet`. */=>'rgba('+VR+','+VG+','+VB+','+a+')'; // Prepare `pctx.strokeStyle` for `initPolarStormsTab`.
 const panelRGB=themeRGB('--theme-panel',[9,8,15]) /* Source entries transformed by `initPolarStormsTab`. */,bgRGB=themeRGB('--theme-background',[15,14,21]); // Provide `join` for `initPolarStormsTab`.

 // Regime state in log10 coordinates. The default is the Saturn north-jet
 // point (Ro ≈ 0.024, E ≈ 1.9e-5), which the relation maps to the hexagon.
 const LX0=-2.6 /* Minimum permitted result in `logRo`. */,LX1=0 /* Supply `lRo` to `chaosY`. */,LY0=-6 /* Adjust the running value of `logE`. */,LY1=-3; // Adjust the running value of `logE`.
 let logRo=-1.61 /* Sample before applying the bounds in `$.textContent`. */,logE=-4.72 /* Sample before applying the bounds in `$.textContent`. */,Ro=Math.pow(10,-1.61) /* Carry the result of `Math.pow` into `info`. */,E=Math.pow(10,-4.72) /* Carry the result of `Math.pow` into `info`. */,info=classifyPolarStorm(Ro,E); // Supply `regime`, `m` to `sides`.
 let view='dye' /* Determine whether to evaluate `stepDye`. */,active=false /* Determine whether to evaluate `raf`. */,paused=!!reduced?.matches /* Choose `Paused` when set and `Animating` otherwise. */,time=0 /* Scale factor in `wave`. */,raf=null /* Raf passed to `cancelAnimationFrame` for `initPolarStormsTab`. */,lastTime=0 /* Use as the offset from `now` in `dt`. */,lastPaint=0 /* Determine whether to evaluate `paintBands`. */,dirty=true /* Track the dirty state during `initPolarStormsTab`. */,drag=false; // Determine whether to evaluate `place`.

 // --- Regime map (log-log; every boundary is a straight line here) ---
 const MW=560 /* Decide whether `initPolarStormsTab` can return early. */,MH=420 /* Decide whether `initPolarStormsTab` can return early. */,ML=66 /* Decide whether `initPolarStormsTab` can return early. */,MR=16 /* Decide whether `initPolarStormsTab` can return early. */,MT=14 /* Decide whether `initPolarStormsTab` can return early. */,MB=46; // Decide whether `initPolarStormsTab` can return early.
 const X=l /* Measure the difference from `LX0` in `initPolarStormsTab`. */=>ML+(l-LX0)/(LX1-LX0)*(MW-ML-MR); // Calculate x consistently for `initPolarStormsTab`.
 const Y=l /* Use as the offset from `LY1` in `initPolarStormsTab`. */=>MT+(LY1-l)/(LY1-LY0)*(MH-MT-MB); // Calculate y consistently for `initPolarStormsTab`.
 const invX=x /* Position along X for `invX`. */=>LX0+(x-ML)/(MW-ML-MR)*(LX1-LX0); // Prepare `logRo` for `initPolarStormsTab`.
 const invY=y /* Position along Y for `invY`. */=>LY1-(y-MT)/(MH-MT-MB)*(LY1-LY0); // Prepare `logE` for `initPolarStormsTab`.
 const onsetX=lE /* Multiplicative factor for `onsetX`. */=>Math.log10(27)+.72*lE; // Adapt `Math.log10` for `initPolarStormsTab`.
 const bandX=(
   c /* Supply the operand for `Math.log10` in `bandX`. */,
   lE /* Multiplicative factor for `bandX`. */
 )=>Math.log10(c)+.72*lE; // Adapt `Math.log10` for `initPolarStormsTab`.
 const chaosY=lRo /* Starting value for `chaosY`. */=>-5+1.4*(lRo-Math.log10(.18)); // Calculate chaos y consistently for `initPolarStormsTab`.
 const sup=n /* Supply the operand for `String.replace` in `sup`. */=>String(n).replace(/-/g,'⁻').replace(/\d/g,d /* Text matched by the replacement pattern. */=>'⁰¹²³⁴⁵⁶⁷⁸⁹'[+d]); // Prepare the result returned by `pow10`.
 const pow10=l /* Bind to `n` when calling `sup`. */=>l===0?'1':'10'+sup(l); // Check which entries satisfy the pow10 condition in `initPolarStormsTab`.
 const svg=$('storms-map'); // Receive user input for `initPolarStormsTab`.

 function buildMap(){
  let s='<defs><clipPath id="storms-clip"><rect x="'+ML+'" y="'+MT+'" width="'+(MW-ML-MR)+'" height="'+(MH-MT-MB)+'"/></clipPath></defs>'; // Intermediate value for `svg.innerHTML` in `buildMap`.
  for(let l=-2.5; /* Count iterations against `LX1`. */l<=LX1;l+=.5)s+='<line class="storms-grid" x1="'+X(l)+'" y1="'+MT+'" x2="'+X(l)+'" y2="'+(MH-MB)+'"/>';
  for(let l=LY0; /* Count iterations against `LY1`. */l<=LY1;l++)s+='<line class="storms-grid" x1="'+ML+'" y1="'+Y(l)+'" x2="'+(MW-MR)+'" y2="'+Y(l)+'"/>';
  for(let l=-2; /* Argument passed to `pow10` by `buildMap`. */l<=0;l++)s+='<text class="storms-tick" x="'+X(l)+'" y="'+(MH-MB+18)+'" text-anchor="middle">'+pow10(l)+'</text>';
  for(let l=LY0; /* Count iterations against `LY1`. */l<=LY1;l++)s+='<text class="storms-tick" x="'+(ML-8)+'" y="'+(Y(l)+4)+'" text-anchor="end">'+pow10(l)+'</text>';
  s+='<text class="storms-axis-label" x="'+((ML+MW-MR)/2)+'" y="'+(MH-8)+'" text-anchor="middle">Rossby number · Ro = U/(fL)</text>';
  s+='<text class="storms-axis-label" transform="rotate(-90 16 '+((MT+MH-MB)/2)+')" x="16" y="'+((MT+MH-MB)/2)+'" text-anchor="middle">Ekman number · E = ν/(fL²)</text>';
  s+='<g clip-path="url(#storms-clip)">';
  s+='<line class="storms-onset" x1="'+X(onsetX(LY0))+'" y1="'+Y(LY0)+'" x2="'+X(onsetX(LY1))+'" y2="'+Y(LY1)+'"/>';
  for(const c /* First input to `bandX` in `buildMap`. */ of [65,130,260])s+='<line class="storms-band-line" x1="'+X(bandX(c,LY0))+'" y1="'+Y(LY0)+'" x2="'+X(bandX(c,LY1))+'" y2="'+Y(LY1)+'"/>';
  s+='<line class="storms-chaos" x1="'+X(Math.log10(.18))+'" y1="'+Y(-5)+'" x2="'+X(LX1)+'" y2="'+Y(chaosY(LX1))+'"/>';
  s+='<rect class="storms-covered" x="'+X(-2)+'" y="'+Y(-3)+'" width="'+(X(0)-X(-2))+'" height="'+(Y(-5)-Y(-3))+'"/>';
  const zone=(
    lRo /* Supply the operand for `X` in `zone`. */,
    lE /* Supply the operand for `Y` in `zone`. */,
    text /* Additive term for `zone`. */
  )=>'<text class="storms-zone" x="'+X(lRo)+'" y="'+Y(lE)+'" text-anchor="middle">'+text+'</text>'; // Share the zone operation across `buildMap` calls.
  s+=zone(-2.32,-4.75,'stable')+zone(-1.40,-4.2,'m = 6–8')+zone(-0.81,-3.85,'m = 4–5')+zone(-0.72,-4.2,'m = 3')+zone(-0.26,-4.0,'m = 2')+zone(-0.22,-5.4,'chaotic');
  s+='<text class="storms-covered-label" x="'+X(-1)+'" y="'+Y(-3.3)+'" text-anchor="middle">tank experiments</text>';
  s+='</g><rect class="storms-frame" x="'+ML+'" y="'+MT+'" width="'+(MW-ML-MR)+'" height="'+(MH-MT-MB)+'"/>';
  s+='<g id="storms-marker" tabindex="0"><circle class="storms-marker-halo" r="16"/><circle class="storms-marker-dot" r="9"/></g>';
  svg.innerHTML=s;
 }
 buildMap();
 const marker=svg.querySelector('#storms-marker'); // Provide `setAttribute` for `initPolarStormsTab`.

 // --- Polar views ---
 const pole=$('storms-pole') /* Provide the drawing surface for `initPolarStormsTab`. */,pctx=pole.getContext('2d'); // Supply `fillStyle`, `lineWidth` to `pImage`.
 const pImage=pctx.createImageData(288,288) /* Allocate RGBA pixels for the canvas. */,pCoords=createCoordinates(288,288,'north',26); // Pass the result of `createCoordinates` to `paintClouds`.
 function paintBands(){
  const sides=info.regime==='stable'?0:info.regime==='chaotic'?3:info.m; // Populate the `sidesNorth` field for `paintBands`.
  const wave=info.regime==='chaotic'?1+.55*Math.sin(time*.7)+.25*Math.sin(time*1.9):1; // Wave passed to `paintClouds` for `paintBands`.
  paintClouds(pImage,pCoords,time,{wave,detail:1,sidesNorth:sides,sidesSouth:10});
  pctx.putImageData(pImage,0,0);
 }

 // Dye-streak emulation: a counter-rotating shear layer (zero velocity at the
 // jet radius R0) carries a prescribed m-fold wave; tracers are advected
 // kinematically, like dye in the tank. Not a fluid solution.
 const CX=144 /* Contribute to the magnitude measured by `initPolarStormsTab`. */,CY=144 /* Contribute to the magnitude measured by `initPolarStormsTab`. */,R0=100 /* Combine with `r` before calling `Math.tanh`. */,SIG=33 /* Multiplicative factor for `r`. */,DEL=25 /* Multiplicative factor for `A0`. */,NP=650; // Intermediate value for `parts` in `initPolarStormsTab`.
 let trailLength=48 /* Number of entries to discard in `$.textContent`. */,dyeColor='theme'; // Select the branch that determines `hue`.
 let phase=0 /* Progress within the current cycle in `initPolarStormsTab`. */,frame=0; // Position before wrapping in `record`.
 const gauss=()=>Math.sqrt(-2*Math.log(Math.random()||1e-9))*Math.cos(TAU*Math.random()); // Prepare `gDeg` for `initPolarStormsTab`.
 const parts=Array.from({length:NP},()=>({x:0,y:0,speed:0,trail:[]})); // Supply entries to iterate over in `initPolarStormsTab`.
 function seed(p /* Supply `x`, `y` to `seed`. */){
  const phi=Math.random()*TAU /* Angle in radians for `seed`. */,r=Math.random()<.7?R0+SIG*gauss():138*Math.sqrt(Math.random()); // Multiplicative factor for `p.x`.
  p.x=CX+r*Math.cos(phi);p.y=CY+r*Math.sin(phi);p.speed=0;p.trail.length=0;
 }
 for(const p /* Current entry from `parts` in `initPolarStormsTab`. */ of parts)seed(p);
 function stepDye(dt /* Elapsed seconds for this update. */){
  const m=info.regime==='polygon'?info.m:3; // Multiplicative factor for `a`.
  const Os=.45+.55*Math.min(1,Ro) /* Multiplicative factor for `Op`. */,Op=.12*Os; // Scale factor in `phase`.
  phase+=Op*dt;frame++;
  const A0=.55*Os*R0*SIG*SIG/(4*DEL); // Multiplicative factor for `A`.
  let A=0; // Scale `g` in `vr`.
  if(info.regime==='chaotic')A=A0*(.7+.45*Math.sin(1.7*time)+.25*Math.sin(3.1*time+1));
  else if(info.regime==='polygon'){const excess=Ro/(27*Math.pow(E,.72)); /* Starting value for `A`. */A=A0*Math.min(1.5,Math.max(.35,.4+.3*(excess-1)));}
  const record=frame%2===0; // Decide which samples enter `p.trail`.
  for(const p /* Current entry from `parts` in `stepDye`. */ of parts){
   const dx=p.x-CX /* Horizontal component used to recover the angle in `phi`. */,dy=p.y-CY /* Vertical component used to recover the angle in `phi`. */,r=Math.max(.001,Math.hypot(dx,dy)) /* Apply the lower limit for `stepDye`. */,phi=Math.atan2(dy,dx); // Angle in radians for `stepDye`.
   const x2=(r-R0)/SIG /* Multiplicative factor for `g`. */,g=Math.exp(-x2*x2) /* Apply the exponential response for `stepDye`. */,a=m*(phi-phase); // Angle in radians for `stepDye`.
   const vr=-A*g*m*Math.sin(a)/Math.max(r,10); // Multiplicative factor for `vx`.
   const vt=r*Os*(-Math.tanh((r-R0)/DEL))+A*g*2*(r-R0)/(SIG*SIG)*Math.cos(a); // Multiplicative factor for `vx`.
   const vx=vr*Math.cos(phi)-vt*Math.sin(phi) /* Adjust the running value of `p.speed`. */,vy=vr*Math.sin(phi)+vt*Math.cos(phi); // Adjust the running value of `p.speed`.
   p.x+=vx*dt;p.y+=vy*dt;p.speed=Math.hypot(vx,vy);
   const rr=Math.hypot(p.x-CX,p.y-CY); // Combined magnitude for `stepDye`.
   if(rr>139||rr<5)seed(p);
   else if(record){p.trail.push(p.x,p.y);if(p.trail.length>trailLength*2)p.trail.splice(0,2);}
  }
 }
 const mix=(a /* Value at zero weight. */,b /* Value at full weight. */,t /* Weight of the second sample. */)=>a+(b-a)*t; // Blend endpoints with a shared weight.
 function heatColor(t /* Sample before applying the bounds for `heatColor`. */){
  t=clamp(t,0,1);
  const stops=[[48,18,59],[128,44,140],[226,75,83],[255,190,74],[255,245,170]] /* Target value at full weight for `heatColor`. */,p=t*(stops.length-1) /* Supply the value used to compute `i` in `heatColor`. */,i=Math.min(stops.length-2,Math.floor(p)) /* Select the entry in `stops` for `heatColor`. */,f=p-i; // Blend fraction toward the target for `heatColor`.
  return stops[i].map((
    v /* Starting value at zero weight for `heatColor`. */,
    k /* Match the corresponding entry in `stops`. */
  )=>Math.round(mix(v,stops[i+1][k],f)));
 }
 function streakColor(p /* Supply `x`, `y` to `streakColor`. */){
  if(dyeColor==='theme')return [VR,VG,VB];
  const dx=p.x-CX /* Horizontal component used to recover the angle in `hue`. */,dy=p.y-CY /* Vertical component used to recover the angle in `hue`. */,r=Math.hypot(dx,dy); // Combined magnitude for `hue`.
  if(dyeColor==='heatmap')return heatColor(p.speed/70);
  const hue=dyeColor==='radius'?clamp((r-35)/105,0,1)*280:(Math.atan2(dy,dx)/TAU+1)%1*360; // Value before normalization for `h`.
  const h=hue/60 /* Select the branch that determines `rgb`. */,c=.9 /* Intermediate value for `rgb` in `streakColor`. */,x=c*(1-Math.abs(h%2-1)); /* Intermediate value for `rgb` in `streakColor`. */let rgb=h<1?[c,x,0]:h<2?[x,c,0]:h<3?[0,c,x]:h<4?[0,x,c]:h<5?[x,0,c]:[c,0,x]; // Colour channels before applying opacity.
  return rgb.map(v /* Transform one component of `rgb` for `streakColor`. */=>Math.round((v+.08)*236));
 }
 function drawDye(){
  pctx.fillStyle='rgb(9,16,29)';pctx.fillRect(0,0,288,288);
  pctx.lineWidth=1;
  pctx.beginPath();pctx.arc(CX,CY,140,0,TAU);pctx.strokeStyle=violet(.14);pctx.stroke();
  pctx.beginPath();pctx.arc(CX,CY,R0,0,TAU);pctx.strokeStyle=violet(.08);pctx.stroke();
  if(info.regime==='polygon'){
   pctx.beginPath();
   for(let k=0; /* Count iterations against `info.m`. */k<=info.m;k++){const a=phase+k*TAU/info.m /* Angle in radians for `drawDye`. */,px=CX+R0*Math.cos(a) /* First input to `pctx.lineTo` in `drawDye`. */,py=CY+R0*Math.sin(a); /* Second input to `pctx.lineTo` in `drawDye`. */k?pctx.lineTo(px,py):pctx.moveTo(px,py);}
   pctx.setLineDash([3,5]);pctx.strokeStyle=violet(.2);pctx.stroke();pctx.setLineDash([]);
  }
  pctx.lineWidth=1.3;pctx.lineCap='round';pctx.lineJoin='round';
  for(const p /* Current entry from `parts` for `color`. */ of parts){
   const t=p.trail /* Use `p.trail` as the starting value for `drawDye`. */,n=t.length/2; // Quantity normalized for `mid`.
   if(n<2)continue;
   const color=streakColor(p) /* Carry the result of `streakColor` into `rgb`. */,rgb=color.join(','); // Additive contribution to `pctx.strokeStyle`.
   const mid=Math.max(1,Math.floor(n/2)); // Mid passed to `pctx.moveTo` for `drawDye`.
   pctx.strokeStyle='rgba('+rgb+',.10)';
   pctx.beginPath();pctx.moveTo(t[0],t[1]);for(let i=1; /* Index into `t` during this pass. */i<mid;i++)pctx.lineTo(t[2*i],t[2*i+1]);pctx.stroke();
   pctx.strokeStyle='rgba('+rgb+',.52)';
   pctx.beginPath();pctx.moveTo(t[2*mid-2],t[2*mid-1]);for(let i=mid; /* Index into `t` during this pass. */i<n;i++)pctx.lineTo(t[2*i],t[2*i+1]);pctx.stroke();
  }
 }

 // --- Spherical streamline globe ---
 // Streak particles advected over a prescribed spherical wind field. Both
 // polar vortices reuse the dye view's counter-rotating shear kinematics and
 // take the regime wavenumber; the zonal bands, the Kelvin-Helmholtz waves
 // at the band edges and the passing oval storms are illustrative. An
 // appearance model, not a fluid solution.
 const globe=$('storms-globe') /* Receive user input for `initPolarStormsTab`. */,gctx=globe.getContext('2d'); // Supply `fillStyle`, `lineWidth` to `grad`.
 const lightning=$('storms-lightning'); // Local display preference, independent of the baked wind.
 lightning.setAttribute('aria-pressed',String(!reduced?.matches));
 lightning.onclick=()=>{
  lightning.setAttribute('aria-pressed',String(lightning.getAttribute('aria-pressed')!=='true'));
  dirty=true;
  schedule();
 };
 const GCX=256,GCY=256,GR=204; // Centre and outer radius in logical canvas pixels.
 // Polar ring geometry matches the dye plate's proportions (SIG/DEL ~ .33/.25 of R0).
 const GY0=13 /* Additive contribution to `gDeg`. */,GSIG=4.3; // Scale factor in `gDeg`.
 const D2R=Math.PI/180; // Convert degree inputs to radians.
 let yaw=-.55,pitch=.33,globeDrag=false,gLast=null; // Rotation in radians and pointer capture.
 let phaseN=0,phaseS=0,nextStorm=5; // Polar azimuths and time to the next oval.
 const gstorms=[]; // Collect gstorms in insertion order for `storms`.
 function seedG(p /* Supply `x`, `y` to `seedG`. */){
  if(Math.random()<.35){ // concentrate tracers near the polar jet rings, like the dye plate
   const pole=Math.random()<.5?1:-1 /* Multiplicative factor for `la`. */,gDeg=Math.max(2.5,GY0+GSIG*gauss()); // Apply the lower limit for `seedG`.
   const la=(pole*(90-gDeg))*D2R /* Angle in radians for `seedG`. */,lo=Math.random()*TAU /* Angle in radians for `seedG`. */,cl=Math.cos(la); // Cosine contribution for `seedG`.
   p.x=cl*Math.cos(lo);p.y=Math.sin(la);p.z=cl*Math.sin(lo);
  }else{
   const z=2*Math.random()-1 /* Multiplicative factor for `r`. */,a=Math.random()*TAU /* Angle in radians for `seedG`. */,r=Math.sqrt(1-z*z); // Recover the magnitude from the squared term for `seedG`.
   p.x=r*Math.cos(a);p.y=z;p.z=r*Math.sin(a);
  }
  p.profile=streamerProfile(p.y);
  p.elapsed=0;
  p.renewAfter=-Math.log(1-Math.random())*p.profile.lifetime;
  p.trail.length=0;
 }
 function bandSpeed(latDeg /* Angle in radians for `bandSpeed`. */){return (6+8*Math.min(1,Ro))*Math.sin(7.3*latDeg*D2R)*Math.pow(Math.max(.02,Math.cos(latDeg*D2R)),.55);}
 function spawnStorm(){
  gstorms.push({lat:(15+Math.random()*25)*(Math.random()<.5?1:-1),lon:Math.random()*360,sigma:6+Math.random()*4,gamma:(Math.random()<.5?-1:1)*(14+Math.random()*10),age:0,life:14+Math.random()*16});
 }

 const source=$('storms-source'), poles=$('storms-poles');
 let magicWinds, magicDowndrafts, capture, levels=[];
 let spheres=[],highlighted=null,profile=null;
 const rapid=()=>profile===RAPID_JOVE.layers;
 const lineKey=$('storms-line-key'),defaultKey=lineKey.textContent;
 const impacts=[];
 const hitIce=$('storms-impact');
 hitIce.onclick=()=>{
  if(!readout?.solid)return;
  seek(spheres.length-1);
  const localNormal=[-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)];
  impacts.push({ice:true,localNormal,radius:readout.radius*.125,time});
  if(impacts.length>ICE_SCAR_LIMIT)impacts.shift();
 };
 const depth=$('storms-layer'),auto=$('storms-auto'),spin=$('storms-spin'),lines=$('storms-lines');
 const enabled=button=>button.getAttribute('aria-pressed')==='true';
 let elapsed=0,readout=null;
 for(const button of [auto,spin,lines])button.onclick=()=>{
  button.setAttribute('aria-pressed',String(!enabled(button)));
  dirty=true;schedule();
 };
 function seek(index){
  if(index<0||index>=spheres.length)return;
  auto.setAttribute('aria-pressed','false');
  elapsed=index*SECONDS_PER_LAYER;
  dirty=true;schedule();
 }
 depth.oninput=()=>seek(Number(depth.value)-1);
 $('storms-up').onclick=()=>seek(Number(depth.value)-2);
 $('storms-down').onclick=()=>seek(Number(depth.value));
 // Stack the possible captions in one invisible grid cell. The browser sizes
 // each row to its tallest wrapped text, including after font or width changes.
 function reserveLayerSpace(field,values){
  const reserve=field.nextElementSibling;
  if(!reserve)return;
  reserve.replaceChildren(...values.map(value=>{
   const span=document.createElement('span');
   span.textContent=value;
   return span;
  }));
 }
 function layerCaption(shell,index){
  const info=profile?profile[index]:JUPITER_DEPTHS[shell.stage];
  return {name:info.name,description:rapid()?shell.description:profile?info.description:
   pressureLabel(shell.pressureBar)+' · '+info.temperature};
 }
 function updateDepth(index){
  const shell=spheres[index];
  hitIce.hidden=!showClouds||(profile!==ICE_DEPTHS&&profile!==WATER_DEPTHS);
  hitIce.disabled=!shell?.solid;
  lines.disabled=!!(shell?.solid||shell?.liquid);
  if(readout===shell)return;
  readout=shell;
  const info=shell&&layerCaption(shell,index);
  $('storms-layer-count').textContent=shell?'Layer '+(index+1)+' / '+spheres.length:'No layers selected';
  $('storms-layer-name').textContent=info?.name??'Select a MagIC level';
  $('storms-layer-physical').textContent=info?.description??'';
  depth.max=Math.max(1,spheres.length);
  depth.value=index+1;
  depth.setAttribute('aria-valuetext',info?.name??'None');
  depth.disabled=auto.disabled=spheres.length<2;
  $('storms-up').disabled=index<=0;
  $('storms-down').disabled=index<0||index>=spheres.length-1;
 }
 function showLevels(reset=false){
  const magic=source.value==='magic';
  $('storms-shells').hidden=!magic||!!profile;
  spheres=rapid()?rapidJoveShells(decodedClouds):profile?giantShells(magic)
   :magic?levels.filter(level=>level.input.checked):tankDecks;
  const captions=spheres.map(layerCaption);
  reserveLayerSpace($('storms-layer-name'),captions.map(c=>c.name));
  reserveLayerSpace($('storms-layer-physical'),captions.map(c=>c.description));
  elapsed=0;readout=null;
  dirty=true;schedule();
  if(!showClouds)seedShells(reset);
 }
 function seedShells(reset){
  const count=Math.max(120,Math.floor(1800/Math.max(1,spheres.length)));
  for(const sphere of spheres){
   if(sphere.solid||sphere.liquid)continue;
   sphere.parts.length=Math.min(count,sphere.parts.length);
   while(sphere.parts.length<count)sphere.parts.push({trail:[]});
  }
  // Prime real streamlines even when the user has paused the animation.
  const state=flowState();
  for(const sphere of spheres){
   if(sphere.solid||sphere.liquid)continue;
   const flow=prepareCloudFlow(state,sphere.wind,sphere.deck);
   for(const p of sphere.parts){
    if(!reset&&p.trail.length)continue;
    seedG(p);
    for(let i=0;i<p.profile.samples;i++)advance(p,flow,p.profile.interval);
   }
  }
  dirty=true;
  schedule();
 }
 function selectLevels(preset){
  for(const level of levels)level.input.checked=preset==='all'||level[preset];
  showLevels();
 }
 $('storms-all').onclick=()=>selectLevels('all');
 $('storms-decks').onclick=()=>selectLevels('exported');
 $('storms-descent').onclick=()=>selectLevels('descent');
 function updateSource(){
  poles.disabled=source.value!=='magic';
  $('storms-source-note').textContent=poles.disabled
   ? 'Open Advanced Weather below the globe to run MagIC and send its winds here.'
   : `MagIC step ${capture.step} · radius ${capture.radius.toFixed(3)} R · scaled horizontal wind. Blue-gray clearings mark strong downdrafts. RFL loops the motion over 16 animation seconds.`;
  showLevels(true);
  clearCloudPack();
  dirty=true;
  schedule();
 }
 function useMagic(frame,shells,level){
  const deckLevels=magicDeckLevels(frame.radii,level);
  const layout=descentLevels(shells,deckLevels.map(index=>index-level));
  const labels=document.createDocumentFragment();
  const next=shells.map((shell,i)=>{
   const index=level+i;
   const hue=278-220*shell.pressurePosition/(JUPITER_DEPTHS.length-1);
   const color=alpha=>'hsla('+hue+',85%,70%,'+alpha+')';
   const input=document.createElement('input'),label=document.createElement('label');
   const exported=deckLevels.includes(index);
   input.type='checkbox';
   input.checked=layout[i].descent;
   input.onchange=()=>showLevels();
   label.style.setProperty('--shell',color(1));
   label.append(input,'L'+(index+1)+' · '+shell.radius.toFixed(3)+' R · '+pressureLabel(shell.pressureBar));
   labels.append(label);
   return {...layout[i],level:index+1,wind:prepareMagicWind(frame,shell),contour:magicSpeedContour(frame,shell),color,input,label,exported,parts:[]};
  });
  $('storms-levels').replaceChildren(labels);
  levels=next;
  magicDowndrafts=deckLevels.map(index=>prepareMagicDowndraft(frame,shells[index-level]));
  magicWinds=deckLevels.map(index=>levels[index-level].wind);
  capture={step:frame.step,radius:shells[0].radius,level,deckLevels,
   referencePressureBar:deckLevels.map(index=>shells[index-level].pressureBar),
   radii:deckLevels.map(index=>shells[index-level].radius),revision:frame.revision,parameters:frame.parameters};
  source.options[1].disabled=false;
  source.value='magic';
  updateSource();
 }
 source.onchange=poles.onchange=updateSource;
 function flowState(){
  if(rapid())return RAPID_JOVE.flow_state;
  return {...(profile===ICE_DEPTHS?{iceGiant:true}:profile===WATER_DEPTHS?{waterGiant:true}:{}),...(source.value==='magic'?{magic:{...capture,poles:poles.value}}:{}),Ro,E,regime:info.regime,m:info.m,time,phaseN,phaseS,storms:gstorms.map(({lat,lon,sigma,gamma,age,life} /* Read the related fields from one entry of `gstorms`. */)=>({lat,lon,sigma,gamma,age,life}))};}
 function stepGlobe(dt /* Elapsed seconds for this update. */){
  const GOp=.12*(.45+.55*Math.min(1,Ro)); // Scale factor in `phaseN`.
  phaseN+=GOp*dt;phaseS-=GOp*dt;
  if(!globeDrag&&enabled(spin))yaw+=.025*dt;
  if(enabled(auto))elapsed+=dt;
  nextStorm-=dt;
  if(nextStorm<=0&&gstorms.length<2){spawnStorm();nextStorm=9+Math.random()*14;}
  for(let i=gstorms.length-1; /* Index into `gstorms` during this pass. */i>=0;i--){const s=gstorms[i]; /* Supply `age`, `life` to `s.lon`. */s.age+=dt;if(s.age>=s.life){gstorms.splice(i,1);continue;}s.lon=(s.lon+bandSpeed(s.lat)*.8*dt+360)%360;}
  if(showClouds)return;
  const state=flowState();
  for(const sphere of spheres){
   if(sphere.solid||sphere.liquid)continue;
   const flow=prepareCloudFlow(state,sphere.wind,sphere.deck);
   for(const p of sphere.parts){
    p.renewAfter-=dt;
    if(p.renewAfter<=0)seedG(p);
    p.elapsed+=dt;
    while(p.elapsed>=p.profile.interval){
     advance(p,flow,p.profile.interval);
     p.elapsed-=p.profile.interval;
    }
   }
  }
 }
 function advance(p,flow,dt){
  const [vx,vy,vz]=flow(p);
  const x=p.x+vx*dt,y=p.y+vy*dt,z=p.z+vz*dt,length=Math.hypot(x,y,z)||1;
  p.x=x/length;p.y=y/length;p.z=z/length;
  p.trail.push(p.x,p.y,p.z);
  if(p.trail.length>p.profile.samples*3)p.trail.splice(0,3);
 }
 function drawGlobe(){
  gctx.setTransform(globe.width/512,0,0,globe.height/512,0,0);
  const clouds=showClouds&&decodedClouds;
  const shells=spheres;
  const focus=shellFocus(elapsed,shells.length);
  updateDepth(focus.index);
  if(showClouds&&!clouds)return;
  gctx.clearRect(0,0,512,512);
  const current=shells[focus.index]?.label;
  if(current!==highlighted){
   highlighted?.removeAttribute('aria-current');
   current?.setAttribute('aria-current','true');
   highlighted=current;
  }
  if(clouds){
   try{
    // Include the margin around the globe so the scattering rim fits.
    cloudGlobe??=createCloudGlobe(globe.width,2*GR/512);
    const image=cloudGlobe.draw(decodedClouds,shells,focus.position,{
     yaw,pitch,time,phaseN,phaseS,impacts,lightning:lightning.getAttribute('aria-pressed')==='true',
    });
    gctx.drawImage(image,0,0,512,512);
    if(enabled(lines)&&shells.length){
     const outer=Math.floor(focus.position),fade=focus.position-outer;
     drawLines(shells[outer],1-fade,true);
     if(fade)drawLines(shells[outer+1],fade,true);
    }
   }catch(error){
    cloudGlobe?.clear();
    cloudGlobe=null;
    setAppearance(false);
    appearance.textContent=error.message;
    return drawGlobe();
   }
  }else drawContours(focus);
  if(shells.length)drawDepthKey(focus,shells,clouds);
 }
 function drawContours(focus){
  const grad=gctx.createRadialGradient(GCX-GR*.38,GCY-GR*.42,GR*.15,GCX,GCY,GR*1.02); // Carry the result of `gctx.createRadialGradient` into `gctx.fillStyle`.
  grad.addColorStop(0,'rgb('+panelRGB.map((
    c /* Starting value at zero weight for `drawGlobe`. */,
    i /* Source position for `panelRGB`. */
  )=>Math.round(mix(c,[VR,VG,VB][i],.14))).join(',')+')');
  grad.addColorStop(1,'rgb('+bgRGB.join(',')+')');
  gctx.beginPath();gctx.arc(GCX,GCY,GR,0,TAU);gctx.fillStyle=grad;gctx.fill();
  // Composite from the inside out, independently of the direction of travel.
  for(let i=spheres.length-1;i>=0;i--){
   gctx.save();
   gctx.globalAlpha=focus.brightness[i];
   drawShell(spheres[i],focus.brightness[i]);
   gctx.restore();
  }
 }
 function drawDepthKey({index,brightness},shells,clouds){
  const layer=shells[index];
  gctx.save();
  const depth=profile?profile[index]:JUPITER_DEPTHS[layer.stage]; // Keep atmospheric labels separate from solver radii.
  if(clouds&&!profile){
   gctx.font='600 16px system-ui, sans-serif';
   gctx.fillStyle=keyColor;
   gctx.fillText(depth.name,20,30);
   gctx.font='14px system-ui, sans-serif';
   gctx.textAlign='right';
   gctx.fillText(depth.temperature,492,30);
   gctx.textAlign='left';
   gctx.fillText(depth.depth+' below 1 bar',20,470);
  }
  gctx.font='600 14px system-ui, sans-serif';
  gctx.fillStyle=layer.color(1);
  gctx.fillText(profile?depth.name+(layer.level?' · L'+layer.level:''):layer.label?.textContent??pressureLabel(layer.pressureBar),20,491);
  const spacing=Math.min(22,235/Math.max(1,shells.length-1));
  shells.forEach((sphere,i)=>{
   gctx.fillStyle=sphere.color(.3+.7*brightness[i]);
   gctx.beginPath();
   gctx.arc(484-(shells.length-1-i)*spacing,485,2.5+3.5*brightness[i],0,TAU);
   gctx.fill();
  });
  gctx.restore();
 }
 function drawShell(sphere,focus){
  const radius=GR*sphere.radius;
  if(focus>.1){
   const glow=gctx.createRadialGradient(GCX,GCY,radius*.76,GCX,GCY,radius);
   glow.addColorStop(0,sphere.color(0));
   glow.addColorStop(1,sphere.color(.15*focus));
   gctx.fillStyle=glow;
   gctx.beginPath();
   gctx.arc(GCX,GCY,radius,0,TAU);
   gctx.fill();
  }
  gctx.beginPath();
  gctx.arc(GCX,GCY,radius,0,TAU);
  gctx.lineWidth=1+1.35*focus;
  gctx.strokeStyle=sphere.color(.58+.42*focus);
  gctx.stroke();
  if(sphere.solid||sphere.liquid)return;
  const cy1=Math.cos(yaw) /* Cosine contribution for `drawGlobe`. */,sy1=Math.sin(yaw) /* Sine contribution for `drawGlobe`. */,cp1=Math.cos(pitch) /* Cosine contribution for `drawGlobe`. */,sp1=Math.sin(pitch); // Sine contribution for `drawGlobe`.
  if(enabled(lines))drawLines(sphere,focus,false);
  drawTrails(sphere,radius,cy1,sy1,cp1,sp1,focus);
 }
 function drawLines(sphere,focus,overlay){
   if(sphere.solid||sphere.liquid)return;
   const radius=GR*sphere.radius;
   const cy1=Math.cos(yaw),sy1=Math.sin(yaw),cp1=Math.cos(pitch),sp1=Math.sin(pitch);
   // Match the displayed bake. Live tank streamlines refresh the isoline once per second.
   const stamp=overlay?bakedClouds.flow_state:Math.floor(time);
   if(!sphere.wind&&sphere.stamp!==stamp){
    const state=overlay?bakedClouds.flow_state:flowState();
    sphere.contour=flowSpeedContour(prepareCloudFlow(state,null,sphere.deck));
    sphere.stamp=stamp;
   }
   const line=sphere.contour;
   const project=(x,y,z)=>{
    const depth=z*cy1-x*sy1;
    if(y*sp1+depth*cp1<=0)return null;
    return [GCX+radius*(x*cy1+z*sy1),GCY-radius*(y*cp1-depth*sp1)];
   };
   const tankAt=sign=>!rapid()&&(source.value!=='magic'||poles.value==='both'||poles.value===(sign>0?'north':'south'));
   gctx.beginPath();
   for(let i=0;i<line.length;i+=6){
    if(sphere.wind&&Math.abs(line[i+1])>.906308&&tankAt(line[i+1]))continue;
    const a=project(line[i],line[i+1],line[i+2]);
    const b=project(line[i+3],line[i+4],line[i+5]);
    if(a&&b){gctx.moveTo(...a);gctx.lineTo(...b);}
   }
   for(const sign of [-1,1]){
    if(!tankAt(sign)||info.regime!=='polygon')continue;
    const phase=sign>0?phaseN:phaseS;
    let inside=false;
    for(let i=0;i<=128;i++){
     const lon=i*TAU/128;
     const angle=(13+2*Math.cos(info.m*(sign*lon-phase)))*D2R;
     const q=project(Math.sin(angle)*Math.cos(lon),sign*Math.cos(angle),Math.sin(angle)*Math.sin(lon));
     if(q){if(inside)gctx.lineTo(...q);else gctx.moveTo(...q);}
     inside=!!q;
    }
   }
   gctx.lineWidth=overlay?1.1:1+.55*focus;
   gctx.strokeStyle=overlay?sphere.color(.78*focus):sphere.color(.7+.26*focus);
   gctx.stroke();
 }
 function drawTrails(sphere,radius,cy1,sy1,cp1,sp1,focus){
  gctx.lineWidth=1.5+.45*focus;gctx.lineCap='round';gctx.lineJoin='round';
  for(const p of sphere.parts){
   const t=p.trail /* Supply indexed components to `drawGlobe`. */,n=t.length/3; // Quantity normalized for `mid`.
   if(n<2)continue;
   const mid=Math.max(1,Math.floor(n/2)); // Apply the lower limit for `drawGlobe`.
   for(let pass=0; /* Track the iteration that contributes to `base`. */pass<2;pass++){
    const i0=pass?mid-1:0,i1=pass?n:mid,base=pass?.8:p.profile.tail; // Keep the older half visible.
    let started=false /* Determine whether to evaluate `gctx.lineTo`. */,zAcc=0 /* Quantity normalized for `gctx.strokeStyle`. */,zCnt=0; // Divisor for `gctx.strokeStyle`.
    gctx.beginPath();
    for(let i=i0; /* Index into `t` during this pass. */i<i1;i++){
     const x=t[3*i] /* Scale `cy1` in `x1`. */,y=t[3*i+1] /* Scale `cp1` in `y1`. */,z=t[3*i+2]; // Scale `sy1` in `x1`.
     const x1=x*cy1+z*sy1 /* Combine with `GR` before calling `gctx.lineTo`. */,z1=z*cy1-x*sy1; // Ending coordinate along Z in `drawGlobe`.
     const y1=y*cp1-z1*sp1 /* Combine with `GR` before calling `gctx.lineTo`. */,z2=y*sp1+z1*cp1; // Adjust the running value of `zAcc`.
     if(z2<=.02){started=false;continue;}
     if(started)gctx.lineTo(GCX+radius*x1,GCY-radius*y1);else gctx.moveTo(GCX+radius*x1,GCY-radius*y1);
     started=true;zAcc+=z2;zCnt++;
    }
    if(zCnt>1){gctx.strokeStyle=sphere.color(base*(.35+.65*(zAcc/zCnt)));gctx.stroke();}
   }
  }
 }

 function status(){
  $('storms-state').textContent=paused?'Paused':'Animating';
  $('storms-pause').textContent=paused?'Resume animation':'Pause animation';
 }
 function sync(){
  clearCloudPack();
  for(const shell of spheres)shell.stamp=null;
  logRo=clamp(logRo,LX0,LX1);logE=clamp(logE,LY0,LY1);
  Ro=Math.pow(10,logRo);E=Math.pow(10,logE);info=classifyPolarStorm(Ro,E);
  $('storms-ro').value=logRo.toFixed(2);$('storms-ro-value').textContent=logRo.toFixed(2);
  $('storms-e').value=logE.toFixed(2);$('storms-e-value').textContent=logE.toFixed(2);
  marker.setAttribute('transform','translate('+X(logRo).toFixed(1)+' '+Y(logE).toFixed(1)+')');
  const roText=Ro<.01?Ro.toExponential(2):Ro.toFixed(3) /* Ro text used to derive `$.textContent`. */,eText=E.toExponential(1); // Carry the result of `E.toExponential` into `$.textContent`.
  marker.setAttribute('aria-label','Regime point: Rossby number '+roText+', Ekman number '+eText+'. Arrow keys adjust; drag also works.');
  $('storms-ro-readout').textContent=roText;
  $('storms-e-readout').textContent=eText;
  $('storms-m-readout').textContent=info.regime==='polygon'?'m = '+info.m:'—';
  const name=info.regime==='polygon'?STORM_NAMES[info.m]:null; // Additive contribution to `desc`.
  const desc=info.regime==='polygon'?name+' · m = '+info.m:info.regime==='stable'?'stable · axisymmetric jet':'chaotic · irregular meander'; // Additive contribution to the control’s textContent.
  $('storms-caption').textContent='North polar view · '+desc+(info.extrapolated?' · extrapolated':'');
  pole.setAttribute('aria-label','North polar storm appearance: '+desc+(info.extrapolated?', extrapolated beyond the tank experiments.':'.'));
  $('storms-readout').textContent='Ro '+Ro.toPrecision(2)+' · E '+eText+' → '+(info.regime==='polygon'?'polygonal vortex: '+name+' (m = '+info.m+')':info.regime==='stable'?'stable vortex: no polygon (below onset Ro = 27·E^0.72)':'chaotic vortex: irregular meander')+(info.extrapolated?' · extrapolated':'');
  const warning=$('storms-warning'); // Display the current text for `sync`.
  warning.hidden=!(info.extrapolated||info.regime==='chaotic');
  warning.textContent=info.extrapolated?'E < 10⁻⁵ lies beyond the tank experiments; the wavenumber there assumes the m ∝ E^(−1/4) layer-thinning trend persists.':info.regime==='chaotic'?'Chaotic regime: drawn as an irregular m = 3 meander — an appearance stand-in, not a predicted structure.':'';
  dirty=true;schedule();
 }

 // --- Animation ---
 function tick(now /* Now used to derive `lastTime`. */){
  raf=null;if(!active||document.hidden)return;
  const dt=Math.min(.08,(now-(lastTime||now))/1000); /* Adjust the running value of `time`. */lastTime=now;
  let drew=false; // Track the drew state during `tick`.
  if(!paused){
   time+=dt;
   if(!rapid()){
    if(view==='dye'){stepDye(dt);drawDye();drew=true;}
    else if(now-lastPaint>110){paintBands();lastPaint=now;drew=true;}
   }
   stepGlobe(dt);drawGlobe();drew=true;
  }
  if(dirty&&!drew){
   if(!rapid()){if(view==='dye')drawDye();else{paintBands();lastPaint=now;}}
   drawGlobe();
  }
  dirty=false;
  if(!paused)schedule();
 }
 function schedule(){if(!raf&&active&&!document.hidden)raf=requestAnimationFrame(tick);}
 function stop(){if(raf)cancelAnimationFrame(raf);raf=null;lastTime=0;}

 // --- Controls ---
 $('storms-ro').oninput=()=>{logRo=Number($('storms-ro').value);sync();};
 $('storms-e').oninput=()=>{logE=Number($('storms-e').value);sync();};
 function place(e /* Read `clientX`, `clientY` from the input event. */){
  const r=svg.getBoundingClientRect(); // Locate the element in CSS pixels relative to the viewport.
  const px=(e.clientX-r.left)*MW/r.width /* Comparison operand used to choose `logRo`. */,py=(e.clientY-r.top)*MH/r.height; // Comparison operand used to choose `logE`.
  if(px<ML-24||px>MW-MR+24||py<MT-24||py>MH-MB+24)return;
  logRo=clamp(invX(px),LX0,LX1);logE=clamp(invY(py),LY0,LY1);sync();
 }
 svg.addEventListener('pointerdown',e /* Suppress the default browser action. */=>{drag=true;svg.setPointerCapture(e.pointerId);place(e);e.preventDefault();});
 svg.addEventListener('pointermove',e /* Payload delivered by the `pointermove` event. */=>{if(drag)place(e);});
 for(const t /* Event type to subscribe to for `initPolarStormsTab`. */ of ['pointerup','pointercancel','lostpointercapture'])svg.addEventListener(t,()=>{drag=false;});
 marker.addEventListener('keydown',e /* Identify the key that changed state. */=>{
  const step=e.shiftKey?.1:.02; // Adjust the running value of `logRo`.
  if(e.key==='ArrowLeft')logRo-=step;else if(e.key==='ArrowRight')logRo+=step;
  else if(e.key==='ArrowUp')logE+=step;else if(e.key==='ArrowDown')logE-=step;
  else return;
  e.preventDefault();sync();
 });
 function setView(v /* Comparison operand used to choose `view`. */){
  view=v;
  $('storms-view-bands').setAttribute('aria-pressed',String(v==='bands'));
  $('storms-view-dye').setAttribute('aria-pressed',String(v==='dye'));
  $('storms-dye-controls').hidden=v!=='dye';
  $('storms-note').textContent=v==='dye'?'Dye-streak emulation of the tank experiments: a counter-rotating shear layer (the flow inside the jet radius moves against the flow outside) carries a prescribed m-fold wave. Tracers are advected kinematically — this is not a fluid simulation.':'Cloud-band appearance from the workbench’s Saturn painter, with the polar jet wavenumber set by the regime relation. Colors are illustrative.';
  dirty=true;schedule();
 }
 $('storms-view-bands').onclick=()=>setView('bands');
 $('storms-view-dye').onclick=()=>setView('dye');
 $('storms-dye-color').onchange=()=>{dyeColor=$('storms-dye-color').value;dirty=true;schedule();};
 $('storms-trail-length').oninput=()=>{
  trailLength=Number($('storms-trail-length').value);$('storms-trail-value').textContent=trailLength;
  for(const p /* Number of entries to discard for the control’s oninput. */ of parts)if(p.trail.length>trailLength*2)p.trail.splice(0,p.trail.length-trailLength*2);
  dirty=true;schedule();
 };
 $('storms-pause').onclick=()=>{paused=!paused;status();lastTime=0;schedule();};
 $('storms-globe-north').onclick=()=>{pitch=1.15;if(paused)drawGlobe();};
 $('storms-globe-equator').onclick=()=>{pitch=.12;if(paused)drawGlobe();};
 $('storms-globe-south').onclick=()=>{pitch=-1.15;if(paused)drawGlobe();};
 globe.addEventListener('pointerdown',e /* Locate the pointer in viewport coordinates. */=>{globeDrag=true;gLast=[e.clientX,e.clientY];globe.setPointerCapture(e.pointerId);e.preventDefault();});
 globe.addEventListener('pointermove',e /* Locate the pointer in viewport coordinates. */=>{
  if(!globeDrag||!gLast)return;
  yaw+=(e.clientX-gLast[0])*.006;pitch=clamp(pitch+(e.clientY-gLast[1])*.006,-1.35,1.35);gLast=[e.clientX,e.clientY];
  if(paused)drawGlobe();
 });
 for(const t /* Event type to subscribe to for `initPolarStormsTab`. */ of ['pointerup','pointercancel','lostpointercapture'])globe.addEventListener(t,()=>{globeDrag=false;gLast=null;});
 globe.addEventListener('keydown',e /* Identify the key that changed state. */=>{
  if(e.key==='ArrowLeft')yaw-=.12;else if(e.key==='ArrowRight')yaw+=.12;
  else if(e.key==='ArrowUp')pitch=clamp(pitch+.08,-1.35,1.35);else if(e.key==='ArrowDown')pitch=clamp(pitch-.08,-1.35,1.35);
  else return;
  e.preventDefault();if(paused)drawGlobe();
 });
 const num=id /* Stable reference for lookup across updates. */=>Number($(id).value); // Adapt `Number` for `initPolarStormsTab`.
 function applyWorld(){
  const r=regimeFromWorld({rotationHours:num('storms-rotation'),planetRadius:num('storms-radius')*1000,jetSpeed:num('storms-jet'),jetRadiusDeg:num('storms-jet-radius'),eddyViscosity:Math.pow(10,num('storms-eddy'))}); // Supply `Ro`, `E` to `logRo`.
  if(!(r.Ro>0&&r.E>0))return;
  logRo=Math.log10(r.Ro);logE=Math.log10(r.E);sync();
 }
 $('storms-apply').onclick=applyWorld;
 $('storms-saturn').onclick=()=>{
  $('storms-rotation').value='10.7';$('storms-radius').value='60330';$('storms-jet').value='100';$('storms-jet-radius').value='12';$('storms-eddy').value='6';
  applyWorld();
 };
 // A baked snapshot is independent of the continuing streamline animation.
 let bakedClouds=null /* Read `layers` when building `url`. */,decodedClouds=null; // Provide `density` for `initPolarStormsTab`.
 const photos=[$('storms-photo'),$('storms-photo-north'),$('storms-photo-south')];
 const removePhoto=$('storms-photo-clear');
 const appearance=$('storms-appearance'),contourHint=appearance.textContent;
 const originalGlobeLabel=globe.getAttribute('aria-label');
 const tankDecks=JUPITER_DEPTHS.map((_,stage)=>({
  stage,deck:Math.min(stage,3),pressureBar:JUPITER_PRESSURES_BAR[stage],radius:displayRadius(stage),color:violet,parts:[],
 }));
 function giantShells(magic){
  const water=profile===WATER_DEPTHS;
  return profile.map((layer,index)=>{
   const deck=layer.deck;
   // Snow and haze share a wind channel. Only the atmospheric stops use MagIC.
   const sample=magic&&deck!=null?levels[capture.deckLevels[deck]-capture.level]:null;
   const hue=layer.liquid==='ammonia'?159:layer.liquid?202:175+deck*22;
   return {...layer,water,stage:water?index:deck??4,parts:[],
    radius:water?displayRadius(4*index/(profile.length-1)):iceDisplayRadius(layer),
    color:layer.solid?alpha=>'rgba(255,123,65,'+alpha+')':
     alpha=>'hsla('+hue+',100%,'+(layer.snow?94:80)+'%,'+alpha+')',
    wind:sample?.wind,contour:sample?.contour,level:sample?.level};
  });
 }
 let revision=0,showClouds=true,cloudGlobe=null,rebuild;
 function setAppearance(clouds){
  if(!clouds&&showClouds)seedShells(true);
  showClouds=clouds;
  $('storms-contours').setAttribute('aria-pressed',String(!clouds));
  $('storms-rfl').setAttribute('aria-pressed',String(clouds));
  lightning.hidden=!clouds;
  globe.setAttribute('aria-label',clouds?'RFL cloud decks. Drag or use arrow keys to rotate.':originalGlobeLabel);
  appearance.textContent=rapid()
   ? 'Orbit 40 · MagIC levels 5, 11, 13 and 17. The cloud animation follows the saved horizontal winds.'
   :clouds
   ? profile?'Use Impact ice on the final layer to fracture the glass and trigger lightning.':'Lightning peaks at 55 bar. Green flashes end at MagIC L8. The two metallic layers have no lightning.'
   : contourHint;
  dirty=true;schedule();
 }
 $('storms-contours').onclick=()=>{clearTimeout(rebuild);setAppearance(false);};
 $('storms-rfl').onclick=async()=>{
  setAppearance(true);
  if(!decodedClouds&&!$('storms-cloud-build').disabled)await buildCloudPack();
 };
 function clearCloudPack(){
  if(rapid())return; // A preset switch restores the previous custom controls and field.
  invalidatePack();
  if(active&&showClouds)rebuild=setTimeout(buildCloudPack,180);
 }
 function invalidatePack(){
  clearTimeout(rebuild);
  revision++;
  // A different preset can supersede a pending photo decode or cloud bake.
  $('storms-cloud-build').disabled=false;
  cloudGlobe?.clear();
  bakedClouds=decodedClouds=null;
  if(showClouds&&appearance.textContent!=='Building RFL clouds…')appearance.textContent='Building RFL clouds…';
  dirty=true;schedule();
  removePhoto.disabled=!photos.some(input=>input.files.length);
  $('storms-cloud-download').disabled=true;
  $('storms-cloud-preview').hidden=true;
  $('storms-cloud-status').textContent='Build a cloud pack from the current storm settings.';
 }
 for(const input of photos)input.onchange=clearCloudPack;
 removePhoto.onclick=()=>{for(const input of photos)input.value='';clearCloudPack();};
 async function photoPixels(file,polar){
  if(!file)return undefined;
  const bitmap=await createImageBitmap(file);
  try{
   if(!polar&&bitmap.width!==2*bitmap.height)throw Error('Use a 2:1 cylindrical map.');
   const top=polar?bitmap.height-bitmap.width:0;
   if(top<0||top>bitmap.width*.08)throw Error('Use a square 45° polar map.');
   const canvas=document.createElement('canvas');
   canvas.width=polar?1024:2048;
   canvas.height=1024;
   const ctx=canvas.getContext('2d');
   ctx.drawImage(bitmap,0,top,bitmap.width,bitmap.height-top,0,0,canvas.width,canvas.height);
   return ctx.getImageData(0,0,canvas.width,canvas.height).data;
  }finally{bitmap.close();}
 }
 async function readDetail(files){
  const [global,north,south]=await Promise.all(files.map((file,index)=>photoPixels(file,index>0)));
  const detail=cloudPhotoDetail(global??new Uint8Array(2048*1024*4),{north,south});
  return {...detail,source:files.map(file=>file?.name??null)};
 }
 function previewCloudPack(){
  if(!decodedClouds)return;
  const canvas=$('storms-cloud-preview'),ctx=canvas.getContext('2d');
  const {width,height}=bakedClouds.detail??bakedClouds;
  canvas.width=width;canvas.height=height;canvas.hidden=false;
  const im=ctx.createImageData(width,height),layer=Number($('storms-cloud-layer').value)||0;
  const {density,detail}=decodedClouds;
  const cols=bakedClouds.width,rows=bakedClouds.height;
  const state=bakedClouds.flow_state,caps=state.magic?.poles??'both';
  for(let y=0;y<height;y++){
   const v=y*(rows-1)/(height-1),row=Math.floor(v),fy=v-row;
   const sign=y<height/2?1:-1;
   const colat=180*Math.min(y,height-1-y)/(height-1);
   const polygon=state.regime==='polygon'&&colat<24&&(caps==='both'||caps===(sign>0?'north':'south'));
   const phase=sign>0?state.phaseN:state.phaseS;
   for(let x=0;x<width;x++){
    const i=y*width+x;
    const u=(x+.5)*cols/width-.5,col=Math.floor(u),fx=u-col;
    const left=(col+cols)%cols,right=(col+1)%cols;
    const sample=r=>density[(r*cols+left)*4+layer]*(1-fx)+density[(r*cols+right)*4+layer]*fx;
    const base=(sample(row)*(1-fy)+sample(Math.min(row+1,rows-1))*fy)/255;
    const contrast=detail?(detail[i]-128)/128:0;
    let c=clamp(base*(1+contrast*.72),0,1);
    if(polygon){
     const az=sign*((x+.5)/width-.5)*TAU-phase;
     const offset=(colat-13-2*Math.cos(state.m*az))/2.2;
     c+=(1-c)*.65*Math.exp(-offset*offset);
    }
    im.data[i*4]=18+c*215;
    im.data[i*4+1]=15+c*204;
    im.data[i*4+2]=26+c*181;
    im.data[i*4+3]=255;
   }
  }
  ctx.putImageData(im,0,0);
  canvas.setAttribute('aria-label',bakedClouds.layers[layer].name+' coverage map, north at top. Bright areas have more clouds.');
 }
 $('storms-cloud-build').onclick=buildCloudPack;
 function displayPack(pack){
  decodedClouds=decodePolarClouds(pack);
  bakedClouds=pack;
  for(const option of $('storms-cloud-layer').options??[]){
   option.textContent=pack.layers[Number(option.value)].name;
  }
  previewCloudPack();
  $('storms-cloud-download').disabled=false;
 }
 async function buildCloudPack(){
  if(rapid())return;
  const button=$('storms-cloud-build');
  invalidatePack();
  button.disabled=true;
  $('storms-cloud-status').textContent='Baking spherical cloud coverage and wind…';
  const build=revision, files=photos.map(input=>input.files[0]);
  const snapshot=flowState(); // Carry the result of `flowState` into `pack`.
  const options={magicWinds,magicDowndrafts,width:Number($('storms-cloud-resolution').value)||128,seed:Number($('storms-cloud-seed').value),coverage:Number($('storms-cloud-coverage').value)}; // Bundle the settings used by `pack`.
  try{
   await new Promise(resolve /* Resume once the timer fires. */=>setTimeout(resolve,0));
   if(files.some(Boolean))options.detail=await readDetail(files);
   if(build!==revision)return;
   const pack=encodePolarClouds(snapshot,options);
   displayPack(pack);
   if(showClouds)setAppearance(true);
   const kb=Math.ceil(new Blob([JSON.stringify(pack)]).size/1024); // Intermediate value for the control’s textContent in `$.onclick`.
   $('storms-cloud-status').textContent=`${snapshot.magic ? 'MagIC step '+snapshot.magic.step+' · tank caps: '+snapshot.magic.poles : 'Captured at '+snapshot.time.toFixed(1)+' s'} · four ${pack.width} × ${pack.height} cloud decks${pack.detail?' · 2048 × 1024 photo detail':''} · ${kb} KB. Ready to download.`;
  }catch(error){
   if(build!==revision)return;
   invalidatePack();
   if(showClouds){setAppearance(false);appearance.textContent=error.message;}
   $('storms-cloud-status').textContent='Cloud export failed: '+error.message;
  }
  finally{if(build===revision)button.disabled=false;}
 }
 $('storms-cloud-download').onclick=()=>{
  if(!bakedClouds)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(bakedClouds)],{type:'application/json'})) /* Carry the result of `URL.createObjectURL` into `a.href`. */,a=document.createElement('a'); // Set the download URL and suggested filename.
  a.href=url;a.download='rfl-polar-clouds-v1.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 $('storms-cloud-layer').onchange=previewCloudPack;
 for(const id /* Visit each entry in the `initPolarStormsTab` pass. */ of ['storms-cloud-resolution','storms-cloud-seed','storms-cloud-coverage'])$(id).oninput=clearCloudPack;
 document.addEventListener('visibilitychange',()=>{stop();schedule();});
 window.addEventListener('pagehide',stop);

 sync();setView('dye');status();
 return {
  useMagic,
  setActive(on,mode='storms'){
   active=on;
   stop();clearTimeout(rebuild);
   if(!on)return;
   const next=mode==='rapid-jove'?RAPID_JOVE.layers:mode==='ice'?ICE_DEPTHS:mode==='water'?WATER_DEPTHS:null;
   if((!spheres.length&&source.value==='tank')||profile!==next){
    profile=next;
    impacts.length=0;
    invalidatePack();
    if(rapid()){
     displayPack(RAPID_JOVE);
     $('storms-cloud-status').textContent='Flight preset · MagIC step 10,240 · four 128 × 64 wind maps';
    }
    lineKey.textContent=rapid()?'Lines trace a horizontal speed of 30 in MagIC units at every depth.':defaultKey;
    $('storms-profile').textContent=rapid()?'RAPID JOVE':mode==='water'?'WATER GIANT':mode==='ice'?'ICE GIANT':'JUPITER PRESSURE PROFILE';
    showLevels(true);
   }
   setAppearance(showClouds);
   if(showClouds&&!decodedClouds&&!$('storms-cloud-build').disabled)buildCloudPack();
   dirty=true;
   schedule();
  },
  get active(){return active;},
 };
}
