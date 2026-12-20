import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {decodePolarClouds} from '../dist/polar-clouds.js';
import {RAPID_JOVE} from '../dist/rapid-jove.js';
import {initPolarStormsTab, rapidJoveShells} from '../dist/polar-storms.js';
import {classifyPolarStorm,regimeFromWorld} from '../dist/storm-regime.js';
const html=readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
const app=readFileSync(new URL('../dist/app.js',import.meta.url),'utf8');

test('restored tab has all controls and its original hexagon default',()=>{
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(new Set(ids).size,ids.length,'No duplicate DOM IDs');
 assert.match(html,/id="tab-storms"[^>]+aria-controls="panel-storms"/);
 const code=readFileSync(new URL('../dist/polar-storms.js',import.meta.url),'utf8');
 for(const m of code.matchAll(/\$\('(storms-[^']+)'\)/g))assert.ok(ids.includes(m[1]),m[1]);
 assert.equal(classifyPolarStorm(10**-1.61,10**-4.72).m,6);
 const saturn=regimeFromWorld({rotationHours:10.7,planetRadius:60330000,jetSpeed:100,jetRadiusDeg:12,eddyViscosity:1e6});
 assert.equal(classifyPolarStorm(saturn.Ro,saturn.E).m,6);
});

function harness(t){
 const nodes=new Map(),frames=new Map();let next=0,draws=0;
 const ctx=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),createRadialGradient:()=>({addColorStop(){}})}, {get:(obj,key)=>obj[key]??((...args)=>{for(const a of args)if(typeof a==='number')assert.ok(Number.isFinite(a),key+' finite');draws++;})});
 function node(id,value='') {return {id,value,width:1024,height:1024,files:[],hidden:false,attrs:{},style:{},textContent:'',listeners:{},setAttribute(k,v){this.attrs[k]=v;},getAttribute(k){return this.attrs[k];},addEventListener(k,fn){this.listeners[k]=fn;},getContext:()=>ctx,querySelector:()=>nodes.get('storms-marker'),getBoundingClientRect:()=>({left:0,top:0,width:560,height:420}),setPointerCapture(){}};}
 for(const m of html.matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g))nodes.set(m[1],node(m[1],/\bvalue="([^"]+)"/.exec(m[0])?.[1]||''));
 nodes.set('storms-marker',node('storms-marker'));
 const $=id=>{assert.ok(nodes.has(id),id+' exists');return nodes.get(id);};
 const saved={};for(const k of ['document','window','requestAnimationFrame','cancelAnimationFrame','matchMedia'])saved[k]=globalThis[k];
 Object.assign(globalThis,{document:{getElementById:$,addEventListener(){},hidden:false},window:{addEventListener(){}},requestAnimationFrame:fn=>{frames.set(++next,fn);return next;},cancelAnimationFrame:id=>frames.delete(id),matchMedia:()=>({matches:false})});
 t.after(()=>{for(const [k,v] of Object.entries(saved))if(v===undefined)delete globalThis[k];else globalThis[k]=v;});
 $('storms-source').value='tank';
 const api=initPolarStormsTab();
 $('storms-contours').onclick();
 return {$,api,frames,get draws(){return draws;},step(now){const pending=[...frames.values()];frames.clear();for(const f of pending)f(now);}};
}

test('controls, both renderers and animation lifecycle work after restoration',t=>{
 const h=harness(t),{$}=h;h.api.setActive(true);
 for(let i=0;i<8;i++)h.step(100+i*40);
 assert.ok(h.draws>100);assert.match($('storms-caption').textContent,/hexagon/);
 $('storms-view-bands').onclick();h.step(500);assert.equal($('storms-view-bands').attrs['aria-pressed'],'true');
 $('storms-e').value=-3;$('storms-e').oninput();$('storms-ro').value=-2.6;$('storms-ro').oninput();
 assert.match($('storms-caption').textContent,/stable/);h.step(650);
 $('storms-e').value=-6;$('storms-e').oninput();$('storms-ro').value=0;$('storms-ro').oninput();
 assert.match($('storms-caption').textContent,/chaotic/);assert.equal($('storms-warning').hidden,false);h.step(800);
 $('storms-saturn').onclick();assert.match($('storms-caption').textContent,/hexagon/);
 $('storms-view-dye').onclick();$('storms-dye-color').value='heatmap';$('storms-dye-color').onchange();h.step(950);
 $('storms-pause').onclick();h.step(1000);assert.equal(h.frames.size,0);
 $('storms-globe-south').onclick();$('storms-globe-north').onclick();
 $('storms-pause').onclick();assert.ok(h.frames.size);h.api.setActive(false);assert.equal(h.frames.size,0);
});

test('Polar storms replaces Gas giants in the main navigation',()=>{
 const nodes=new Map();const $=id=>{if(!nodes.has(id))nodes.set(id,{hidden:false,textContent:'',style:{},setAttribute(){}});return nodes.get(id);};
 const tabs=[...html.matchAll(/<button id="tab-([^"]+)"[^>]*aria-controls="([^"]+)"/g)].map(m=>({id:'tab-'+m[1],setAttribute(){},getAttribute:()=>m[2]}));
 let storms=false;
 const context={$ ,activeTab:'climate',updateSurfaceFlow(){},syncAdvancedWeather(){},gasTab:{setActive(){}},saturnTab:{setActive(){}},stormsTab:{setActive:v=>storms=v},airlessTab:{setActive(){}},updateResolutionNote(){},render(){},surfaceProfiles:{},selection:{planet:'temperate'},orbitalFrame:{contentWindow:{}},document:{querySelector:()=>$('workspace'),querySelectorAll:()=>tabs}};
 context.document.body={classList:{toggle(){}}};$('gas-mode').value='ice';
 const source=app.slice(app.indexOf('function syncGasMode(){'),app.indexOf('function syncAdvancedWeather(){'))+app.slice(app.indexOf('function showTab(name){'),app.indexOf('\nconst tabs=[',app.indexOf('function showTab(name){')));
 runInNewContext(source+'\nshowTab("storms");',context);
 assert.equal(storms,true);assert.equal($('panel-storms').hidden,false);assert.equal($('storms-settings').hidden,false);assert.equal($('rocky-settings').hidden,true);assert.match($('model-resolution').textContent,/Ice giant/);
 runInNewContext('showTab("climate");',context);assert.equal(storms,false);assert.equal($('gas-settings').hidden,true);assert.equal($('rocky-settings').hidden,false);
 assert.ok(!tabs.some(t=>t.id==='tab-gas'));
 assert.ok(html.includes('<details id="storms-advanced"><summary>Advanced Weather: magIC</summary>'));
 for(const id of ['tab-climate','tab-planet','tab-atmosphere'])assert.ok(tabs.some(t=>t.id===id));
});

test('cloud pack button bakes a visible four-deck snapshot and settings invalidate it',async t=>{
 const h=harness(t),{$}=h;
 await $('storms-cloud-build').onclick();
 assert.equal($('storms-cloud-download').disabled,false);assert.equal($('storms-cloud-preview').hidden,false);
 assert.match($('storms-cloud-status').textContent,/four 128 × 64 cloud decks/);
 $('storms-cloud-layer').value='3';$('storms-cloud-layer').onchange();assert.match($('storms-cloud-preview').attrs['aria-label'],/Deep clouds/);
 $('storms-ro').value='-1.2';$('storms-ro').oninput();assert.equal($('storms-cloud-download').disabled,true);assert.equal($('storms-cloud-preview').hidden,true);
 h.api.setActive(false);
});

test('ice giant depth and contour controls work independently of animation and Jupiter pressure',t=>{
 const h=harness(t),{$}=h;
 $('storms-lines').setAttribute('aria-pressed','true');
 h.api.setActive(true,'ice');
 h.step(100);
 assert.equal($('storms-layer-name').textContent,'Methane cirrus');
 assert.equal(Number($('storms-layer').max),6);
 assert.equal($('storms-up').disabled,true);
 $('storms-down').onclick();h.step(160);
 assert.equal($('storms-layer-name').textContent,'Concentrated haze');
 assert.equal($('storms-auto').getAttribute('aria-pressed'),'false');
 $('storms-lines').onclick();
 assert.equal($('storms-lines').getAttribute('aria-pressed'),'false');
 $('storms-down').onclick();h.step(180);
 assert.equal($('storms-layer-name').textContent,'Methane snow');
 $('storms-down').onclick();h.step(195);
 assert.equal($('storms-layer-name').textContent,'Hydrogen sulfide clouds');
 assert.match($('storms-layer-physical').textContent,/thickest/);
 $('storms-down').onclick();h.step(210);
 assert.equal($('storms-layer-name').textContent,'Deep storm deck');
 assert.equal($('storms-down').disabled,false);
 $('storms-down').onclick();h.step(230);
 assert.equal($('storms-layer-name').textContent,'Metallized water ice');
 assert.equal($('storms-lines').disabled,true);
 assert.ok(!$('storms-lightning').disabled);
 assert.equal($('storms-impact').hidden,true);
 assert.equal($('storms-down').disabled,true);
 h.api.setActive(true,'storms');h.step(260);
 assert.equal(Number($('storms-layer').max),8);
 assert.equal($('storms-layer-name').textContent,'Ammonia ice');
 assert.equal($('storms-lines').disabled,false);
 assert.ok(!$('storms-lightning').disabled);
 assert.match($('storms-layer-physical').textContent,/0.75 bar/);
 h.api.setActive(false);
});

test('water giant descends through both seas before reaching the glass', t=>{
 const h=harness(t),{$}=h;
 h.api.setActive(true,'water');
 h.step(100);
 assert.equal($('storms-profile').textContent,'WATER GIANT');
 assert.equal(Number($('storms-layer').max),7);
 const stops=['Anvil tops','Towering cumulonimbus','Torrential rain','Sea squalls',
  'Liquid methane','Liquid ammonia','Metallized water ice'];
 for (const [i,stop] of stops.entries()){
  $('storms-layer').value=String(i+1);
  $('storms-layer').oninput();
  h.step(150+i*30);
  assert.equal($('storms-layer-name').textContent,stop);
  assert.equal($('storms-lines').disabled,i>=4);
  assert.equal($('storms-down').disabled,i===6);
 }
 h.api.setActive(true,'ice');h.step(390);
 assert.equal($('storms-layer-name').textContent,'Methane cirrus');
 assert.equal($('storms-lines').disabled,false);
 h.api.setActive(false);
});

test('Rapid Jove traces speed 30 in solver units at all four flight depths', () => {
  const layers = rapidJoveShells(decodePolarClouds(RAPID_JOVE)); // Actual flight preset.
  assert.deepEqual(layers.map(layer => layer.level), [5, 11, 13, 17]);
  assert.deepEqual(layers.map(layer => layer.radius.toFixed(3)), ['0.985', '0.911', '0.877', '0.800']);
  for (const layer of layers) {
    const speeds = []; // Marching triangles interpolate between sampled speeds.
    for (let i = 0; i < layer.contour.length; i += 3) {
      const [x, y, z] = layer.contour.subarray(i, i + 3);
      const speed = Math.hypot(...layer.wind({x, y, z})) / RAPID_JOVE.flow_state.magic.speedScale;
      speeds.push(speed);
    }
    speeds.sort((a, b) => a - b);
    assert.ok(speeds.length > 0 && speeds.length % 2 === 0);
    assert.ok(Math.abs(speeds[speeds.length / 2] - 30) < .5);
  }
});
