/** @file Style the illustrative Jupiter pressure profile in MagIC and Polar Storms. */
import {JUPITER_PRESSURES_BAR} from './magic-profile.js';

// The Jovian entropy palette follows the same pressure sequence as the cloud globe.
// Temperature and depth below 1 bar are display guides for the supplied pressure bands.
// Snow falls from the concentrated haze and shares that wind map. Keep the
// four optical channels and the glass fixed when inspecting the extra stop.
export const ICE_DEPTHS = [
  {deck:0, name:'Methane cirrus', description:'Fast jets comb ice plumes through the upper photochemical haze'},
  {deck:1, name:'Concentrated haze', description:'Blue haze races over the methane snow below'},
  {deck:1, snow:true, name:'Methane snow', description:'Ice crystals drift downwind into the thick cloud tops'},
  {deck:2, name:'Hydrogen sulfide clouds', description:'The thickest clouds form a slower, dense teal bank'},
  {deck:3, name:'Deep storm deck', description:'Lightning lights the indigo clouds above the dark interior'},
  {solid:true, name:'Metallized water ice', description:'Warm red-orange veins glow beneath the glass'},
];

/** Space the precipitation view between its parent haze and the sulfide bank. */
export function iceDisplayRadius(layer /* A weather stop from ICE_DEPTHS. */) {
  return displayRadius(layer.solid ? 4 : layer.deck + (layer.snow ? .5 : 0));
}

// The two traversable liquids are preview stops outside the four-channel wind pack.
export const WATER_DEPTHS = [
  {deck:0, name:'Anvil tops', description:'Sunlit cloud heads spread downwind above the storm deck'},
  {deck:1, name:'Towering cumulonimbus', description:'Dense updrafts rise from dark rain bases into the anvils'},
  {deck:2, name:'Torrential rain', description:'Wind sweeps curtains of rain across the lightning channels'},
  {deck:3, name:'Sea squalls', description:'Low clouds race over the whitecaps of the methane sea'},
  {liquid:'methane', name:'Liquid methane', description:'The lower atmosphere gives way to a dark blue sea'},
  {liquid:'ammonia', name:'Liquid ammonia', description:'Snow drifts through fog above green swells as foam rises from the glowing depths'},
  ICE_DEPTHS.at(-1),
];

export const JUPITER_DEPTHS = [
  {name:'Ammonia ice', depth:'~0 km', temperature:'110–165 K',
    colors:['#352c43', '#8a493b', '#ba8353', '#e0bd84', '#fff0ce']},
  {name:'Ammonium hydrosulfide', depth:'0–40 km', temperature:'165–250 K',
    colors:['#28150d', '#622915', '#9d4e21', '#c77e3d', '#f9bc75']},
  {name:'Water ice', depth:'60–110 km', temperature:'250–350 K',
    colors:['#080205', '#461010', '#822117', '#b3271c', '#f35032']},
  {name:'Charcoal storm deck', depth:'90–260 km', temperature:'340–650 K',
    colors:['#bc2a14', '#601e1b', '#29292d', '#43434b', '#616168']},
  {name:'Cherry glow', depth:'~300 km', temperature:'~800 K',
    colors:['#4c0308', '#540409', '#580409', '#5c050a', '#62060b']},
  {name:'Hot hydrogen and helium', depth:'~600 km', temperature:'1,100–1,400 K',
    colors:['#a11805', '#de3008', '#ef470c', '#ff6115', '#ff8028']},
  {name:'Golden liquid metal', depth:'~1,300 km', temperature:'2,000–2,500 K',
    colors:['#4f341a', '#ae6926', '#ffbd47', '#ffdb72', '#fff5ba']},
  {name:'White-hot liquid metal', depth:'Thousands of km', temperature:'4,000–6,000 K',
    colors:['#434858', '#8794a2', '#e6ded3', '#fff4d7', '#ffffff']},
];

const INNER_RADIUS = .37; // Keep the innermost winds legible in the preview.

/** Give each pressure interval equal screen space, including in tank mode. */
export function displayRadius(position /* Fractional position in the pressure table. */) {
  return 1 - (1 - INNER_RADIUS) * position / (JUPITER_PRESSURES_BAR.length - 1);
}

/** Format the reference pressure without losing the 0.75 bar cloud top. */
export function pressureLabel(bar /* Absolute pressure in bar. */) {
  return bar >= 1000 ? Number((bar / 1000).toPrecision(3))+' kbar' : Number(bar.toPrecision(3))+' bar';
}

/** Return stable pressure colors even when the preview starts inside the atmosphere. */
export function pressureStage(position /* Fractional position in the pressure table. */) {
  return Math.max(0, Math.round(position));
}

/** Select the first shell and the remaining pressure landmarks, without moving hidden levels. */
export function descentLevels(
  shells, // MagIC shells starting at the slider selection.
  decks, // The four exported indices relative to the selected shell.
) {
  const start = shells[0].pressurePosition; // Extra samples above the ammonia midpoint have negative positions.
  const outer = displayRadius(Math.min(0, start)); // Fit the upper boundary inside the globe.
  return shells.map(({radius, pressurePosition, pressureBar}, index) => {
    const distance = i => Math.abs(shells[i].radius - radius); // Compare normalized solver radii.
    const deck = decks.reduce((best, i, k) => distance(i) < distance(decks[best]) ? k : best, 0);
    return {
      deck,
      stage:pressureStage(pressurePosition),
      pressureBar,
      radius:displayRadius(pressurePosition) / outer,
      descent:index === 0 || (Number.isInteger(pressurePosition) && pressurePosition > Math.max(0, start)),
    };
  });
}
