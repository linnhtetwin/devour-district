'use strict';

const byId = (id) => document.getElementById(id);
// Comma thousand separators, matching the game's English text.
const formatNumber = new Intl.NumberFormat('en-US').format;
const canvas = byId('city');
const terrainCanvas = byId('terrain');
const terrain = byId('terrain-fallback');
const ctx = canvas.getContext('2d');
const arena = byId('arena');
const ui = Object.fromEntries([
  'hud', 'score', 'best', 'level', 'growth', 'timer', 'clock', 'pause', 'intro', 'start',
  'dialog', 'dialog-title', 'dialog-detail', 'continue', 'announcement', 'explore', 'menu', 'location', 'reduce-motion',
  'score-stat', 'next-unlock', 'combo', 'combo-mult', 'combo-count', 'combo-bar', 'callout', 'callout-title',
  'callout-detail', 'dialog-rank', 'dialog-stats', 'sound', 'hunger', 'hunger-bar',
].map((id) => [id, byId(id)]));

const blockWidth = 270;
const blockHeight = 228;
const duration = 90;
const spawn = { x: 0, y: 0 };
const districts = {
  downtown: { name: 'Glass Quarter', pavement: '#59516a', curb: '#777088' },
  gardens: { name: 'Mossbrook Gardens', pavement: '#456d60', curb: '#758b7a' },
  homes: { name: 'Lantern Row', pavement: '#645366', curb: '#827283' },
  freight: { name: 'Freight Yards', pavement: '#4d616d', curb: '#72828d' },
};
const districtTypes = ['gardens', 'downtown', 'homes', 'freight'];
const asphalt = '#515458';
const concrete = '#bdb8ad';
const modulo = (value, size) => ((value % size) + size) % size;
// Rail corridors run east-west every few rows; a river runs north-south every few columns.
const isRailRow = (row) => modulo(row - 2, 6) === 0;
const isRiverColumn = (column) => modulo(column - 4, 9) === 0;
const tracks = [{ offset: 92, direction: 1 }, { offset: 138, direction: -1 }];
// Airports cover 7 x 2 blocks: an apron row with terminal and hangars above a runway row.
function airportAt(column, row) {
  const across = modulo(column + 3, 18);
  const down = modulo(row + 3, 12);
  if (across > 6 || down > 1) return null;
  const end = across === 0 ? '-west' : across === 6 ? '-east' : '';
  return { across, down, kind: (down ? 'runway' : 'apron') + end, id: `${column - across},${row - down}`,
    x: (column - across) * blockWidth, y: (row - down) * blockHeight };
}
const runwayStart = 60;
const runwayLength = blockWidth * 7 - runwayStart * 2;
const flightCycle = 26;
// Two shipping lanes per river: a slow lane for ships and a fast lane for small boats.
const boatLanes = [
  { offset: 105, direction: 1, speed: 26, spacing: 760, fleet: ['cargo-ship', 'tugboat', 'cargo-ship', 'sailboat'] },
  { offset: 168, direction: -1, speed: 52, spacing: 520, fleet: ['speedboat', 'sailboat', 'speedboat', 'tugboat'] },
];
const craftPoints = {
  speedboat: 10, sailboat: 12, tugboat: 18, 'cargo-ship': 60, airliner: 80, 'small-plane': 28,
};
const polePositions = [80, 190];
const wireHeight = 37;
const trainSpacing = 2400;
const tileStyles = [
  ...districtTypes.flatMap((district) => [{ district }, { district, park: true }]),
  { district: 'downtown', complex: true }, { district: 'freight', complex: true },
  { kind: 'rail' }, { kind: 'station' }, { kind: 'river' }, { kind: 'rail-river' },
  ...['apron', 'runway'].flatMap((area) => ['-west', '', '-east'].map((end) => ({ kind: area + end }))),
];
const freightWagons = ['wagon', 'wagon-red', 'wagon-tank', 'wagon-coal', 'wagon-lumber'];
const poleColors = ['#a4a7ad', '#83868c', '#63666b', '#b6b9be'];
// Keyframes: hour, tint color, tint strength, streetlight level.
// Night stays light enough to read the streets, since Timed runs end at night.
const lightKeys = [
  [0, [24, 32, 78], .44, 1], [4.6, [24, 32, 78], .42, 1], [5.6, [70, 50, 110], .36, .9],
  [6.4, [255, 120, 70], .24, .45], [7.6, [255, 205, 160], .07, 0], [12, [255, 255, 255], 0, 0],
  [16.6, [255, 214, 160], .07, 0], [18.3, [255, 110, 60], .24, .35], [19.3, [80, 46, 120], .36, .85],
  [20.4, [24, 32, 78], .42, 1], [24, [24, 32, 78], .44, 1],
];
const light = { r: 255, g: 255, b: 255, amount: 0, lamps: 0 };
const sun = { x: 0, y: .5, length: .2, alpha: .3 };
// The hole only grows every 2 or 3 levels: sizes alternate between lasting 2 levels and 3 levels.
// Levels in between are smaller steps that keep progress moving without a bigger hole.
const earlyLevelScores = [0, 20, 45, 75, 105, 140, 210, 300, 390, 480, 580, 780, 1000, 1200, 1400];
const earlyRadii = [16, 24, 36, 51, 72, 98];
const colors = [
  ['#a687da', '#6a559b', '#493667', '#d3b9f9'],
  ['#79c9b5', '#477e7b', '#31595b', '#a9efda'],
  ['#dd8eb3', '#9c5c86', '#6b3a61', '#ffc0da'],
  ['#e6ad79', '#a57363', '#704b55', '#ffd1a3'],
  ['#90a8ed', '#556ca9', '#3a4c83', '#c0d4ff'],
];
const kenneyAtlas = new Image();
const shadowAtlas = document.createElement('canvas');
const vehicleModels = ['sedan', 'taxi', 'van', 'delivery'];
const starterModels = { cone: 'cone', crate: 'box', bin: 'dumpster' };
const buildingModels = {
  downtown: ['office', 'tower', 'shops'],
  gardens: ['house-a', 'house-c', 'house-j'],
  homes: ['house-a', 'house-c', 'house-j'],
  freight: ['workshop', 'factory'],
};
const atlas = document.createElement('canvas');
const groundTiles = new Map();
let terrainRenderer = null;
const blocks = new Map();
const swallowed = new Map();
let terrainBounds = null;
const trainCars = new Map();
const hornedTrains = new Set();
let railCars = [];
const craft = new Map();
let boats = [];
let planes = [];
let wires = [];
let railView = { rows: [], rivers: [], airports: new Map(), west: 0, east: 0, north: 0, south: 0 };
let hour = 19.3;
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const motionStorageKey = 'devour-district-reduced-motion';
let motionOverride = null;
let reducedMotion = motionPreference.matches;
const keys = new Set();
const directions = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyS: [0, 1], ArrowDown: [0, 1], KeyD: [1, 0], ArrowRight: [1, 0],
};
const size = { width: 1, height: 1, pixelRatio: 1 };
const player = { ...spawn, radius: 16, level: 0, score: 0, eaten: 0 };
const camera = { ...spawn, velocityX: 0, velocityY: 0, scale: 1 };
// The camera pulls back as the hole grows, so the hole keeps about the same share of the
// screen. Sizing by screen area keeps phones in portrait from filling up with the hole.
// minCameraScale limits how much city is loaded and drawn at once.
const viewPerRadius = 4.3;
const minCameraScale = .5;
const projection = { x: 0, y: 0, anchorX: 0, anchorY: 0, scale: 1, basis: [1, 0, 0, 1] };
const { pitch, yaw } = kenneyProjection;
const sinPitch = Math.sin(pitch);
const cosPitch = Math.cos(pitch);
const sinYaw = Math.sin(yaw);
const cosYaw = Math.cos(yaw);
let state = 'ready';
let mode = 'timed';
let remaining = duration;
let elapsed = 0;
let best = 0;
let objects = [];
let traffic = [];
let effects = [];
let pointer = null;
let previousTime = null;
// Difficulty tuning. Objects much smaller than the hole are "scraps": they score less,
// and they neither add to the combo nor keep it alive.
const frenzyThreshold = 20;
const frenzyRepeat = 40;
const frenzyLength = 5;
const frenzyGrowth = 1.15;
const frenzyBonus = 1.5;
const comboStep = 8;
const maxComboMultiplier = 5;
const scrapSize = .2;
const fullPointsSize = .35;
const combo = { count: 0, timer: 0, best: 0, frenzyNext: frenzyThreshold };
let frenzy = 0;
// Hunger: after a short grace period without a bite, the hole shrinks toward minVigor of its level size.
const hungerGrace = 1.8;
const hungerDrain = .06;
const minVigor = .6;
const hunger = { vigor: 1, idle: 0, warned: false };
let particles = [];
let rings = [];
let shake = 0;
let flash = { alpha: 0, color: '#a4f9d2' };
let pulse = 0;
let golds = 0;
let lastTick = null;
let callout = { until: 0, priority: 0 };
let clockTime = 0;
const fitOf = (model) => Math.hypot(kenneyFrames[model].size[0], kenneyFrames[model].size[1]) / 2;
const unlocks = [
  ['Trees', fitOf('tree-small')], ['Cars', fitOf('sedan')], ['Containers', fitOf('container-b')],
  ['Trains', fitOf('wagon')], ['Fountains', Math.hypot(52, 43) / 2], ['Shops & homes', fitOf('shops')],
  ['Offices', fitOf('office')], ['Towers', fitOf('tower')], ['Depots', fitOf('depot')], ['Malls', fitOf('hall')],
  ['Boats', fitOf('speedboat')], ['Light planes', fitOf('small-plane')], ['Ships', fitOf('cargo-ship')],
  ['Airliners', fitOf('airliner')], ['Hangars', fitOf('hangar')], ['Terminals', fitOf('terminal')],
].sort((a, b) => a[1] - b[1]);
const ranks = [[0, 'Pothole'], [120, 'Sinkhole'], [350, 'Crater'], [800, 'Chasm'], [1500, 'Abyss'], [2600, 'Black hole']];
const comboWords = ['NICE!', 'GREAT!', 'AWESOME!', 'UNSTOPPABLE!', 'LEGENDARY!', 'GODLIKE!'];

const sound = {
  context: null,
  master: null,
  noiseBuffer: null,
  muted: false,
  lastGulp: 0,
  init() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume();
      return;
    }
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    this.context = new AudioContextClass();
    const compressor = this.context.createDynamicsCompressor();
    this.master = this.context.createGain();
    this.master.gain.value = this.muted ? 0 : .45;
    this.master.connect(compressor);
    compressor.connect(this.context.destination);
    const length = this.context.sampleRate * .5;
    this.noiseBuffer = this.context.createBuffer(1, length, this.context.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let index = 0; index < length; index++) data[index] = Math.random() * 2 - 1;
  },
  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : .45;
  },
  tone(frequency, length, { type = 'sine', volume = .2, slide = 1, delay = 0 } = {}) {
    if (!this.context || this.muted) return;
    const start = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(30, frequency * slide), start + length);
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + .012);
    gain.gain.exponentialRampToValueAtTime(.0001, start + length);
    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start(start);
    oscillator.stop(start + length + .03);
  },
  rumble(length, volume, frequency) {
    if (!this.context || this.muted) return;
    const start = this.context.currentTime;
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    source.buffer = this.noiseBuffer;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(frequency, start);
    filter.frequency.exponentialRampToValueAtTime(60, start + length);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(.0001, start + length);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(start);
    source.stop(start + length);
  },
  gulp(fit, streak) {
    const now = performance.now();
    if (now - this.lastGulp < 45) return;
    this.lastGulp = now;
    const pitch = clamp(640 - fit * 4.4, 90, 640) * (1 + Math.min(streak, 30) * .022);
    this.tone(pitch, .15, { volume: .2, slide: .4 });
    if (fit > 24) this.rumble(.45, Math.min(.5, fit / 180), 420);
  },
  gold() {
    this.tone(1319, .12, { type: 'triangle', volume: .16 });
    this.tone(1760, .22, { type: 'triangle', volume: .16, delay: .07 });
    this.tone(2637, .35, { volume: .08, delay: .14 });
  },
  milestone(step) {
    const root = 523 * 2 ** (Math.min(step, 8) / 12);
    this.tone(root, .12, { type: 'triangle', volume: .13 });
    this.tone(root * 1.5, .2, { type: 'triangle', volume: .13, delay: .08 });
  },
  levelUp() {
    [523, 659, 784, 1047].forEach((frequency, index) => {
      this.tone(frequency, .2, { type: 'square', volume: .06, delay: index * .07 });
    });
    this.tone(1047, .55, { type: 'triangle', volume: .14, delay: .28 });
    this.rumble(.6, .25, 300);
  },
  frenzy() {
    this.tone(196, .7, { type: 'sawtooth', volume: .07, slide: 4 });
    this.tone(294, .7, { type: 'square', volume: .04, slide: 4, delay: .06 });
  },
  horn() {
    this.tone(311, .55, { type: 'sawtooth', volume: .035, slide: .97 });
    this.tone(370, .55, { type: 'sawtooth', volume: .03, slide: .97 });
    this.tone(311, .4, { type: 'sawtooth', volume: .03, slide: .97, delay: .65 });
  },
  deflate() {
    this.tone(330, .5, { type: 'triangle', volume: .1, slide: .45 });
    this.rumble(.35, .12, 200);
  },
  tick(final) {
    this.tone(final ? 1320 : 880, .07, { type: 'square', volume: final ? .08 : .045 });
  },
  end() {
    [784, 659, 523, 392].forEach((frequency, index) => {
      this.tone(frequency, .28, { type: 'triangle', volume: .12, delay: index * .12 });
    });
  },
};

try {
  best = Math.max(0, Number(localStorage.getItem('devour-district-best')) || 0);
} catch {
  // The game also runs when the browser blocks local storage.
}
ui.best.textContent = formatNumber(best);

try {
  motionOverride = localStorage.getItem(motionStorageKey);
} catch {
  // Use the system preference when storage is unavailable.
}

try {
  sound.muted = localStorage.getItem('devour-district-muted') === 'true';
} catch {
  // Sound stays on when storage is unavailable.
}

function syncSoundButton() {
  ui.sound.textContent = sound.muted ? 'Sound off' : 'Sound on';
  ui.sound.setAttribute('aria-pressed', String(!sound.muted));
}
syncSoundButton();

function syncMotionPreference() {
  reducedMotion = motionOverride === null ? motionPreference.matches : motionOverride === 'true';
  ui['reduce-motion'].checked = reducedMotion;
  document.documentElement.toggleAttribute('data-reduced-motion', reducedMotion);
  if (reducedMotion) {
    camera.scale = cameraScaleFor(levelAt(player.level).radius);
    effects = [];
    particles = [];
    rings = [];
    shake = 0;
    flash.alpha = 0;
  }
}

syncMotionPreference();

function clamp(number, min, max) {
  return Math.min(max, Math.max(min, number));
}

function cameraScaleFor(radius) {
  const { width, height } = size;
  const comfortable = clamp(Math.max(height / 400, width / 1000), 1, 1.7);
  const fit = Math.sqrt(width * height) / (2 * Math.max(105, radius * viewPerRadius));
  return clamp(Math.min(comfortable, fit), minCameraScale, 1.7);
}

function sizeTier(index) {
  return 2 * Math.floor(index / 5) + (index % 5 >= 2 ? 1 : 0);
}

function levelAt(index) {
  const extra = index - earlyLevelScores.length + 1;
  const tier = sizeTier(index);
  return {
    score: extra > 0 ? 1400 + 230 * extra + 12 * extra * (extra - 1) : earlyLevelScores[index],
    radius: tier < earlyRadii.length ? earlyRadii[tier] : 98 + 52 * (1 - .73 ** (tier - earlyRadii.length + 1)),
  };
}

function rect(context, x, y, width, height, color) {
  context.fillStyle = color;
  context.fillRect(x, y, width, height);
}

function rounded(context, x, y, width, height, radius, color) {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
  context.fillStyle = color;
  context.fill();
}

function ellipse(context, x, y, rx, ry, color) {
  context.beginPath();
  context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  context.fillStyle = color;
  context.fill();
}

function tracePolygon(path, points) {
  path.moveTo(points[0][0], points[0][1]);
  for (let index = 1; index < points.length; index++) path.lineTo(points[index][0], points[index][1]);
  path.closePath();
}

function polygon(points, color) {
  ctx.beginPath();
  tracePolygon(ctx, points);
  ctx.fillStyle = color;
  ctx.fill();
}

function coordinateHash(x, y, salt = 0) {
  let value = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ salt;
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return (value ^ (value >>> 16)) >>> 0;
}

function districtAt(x, y) {
  const areaX = Math.floor(x / (blockWidth * 5));
  const areaY = Math.floor(y / (blockHeight * 5));
  if ((areaX === -1 || areaX === 0) && (areaY === -1 || areaY === 0)) {
    return districtTypes[(areaY === 0 ? 2 : 0) + (areaX === 0 ? 1 : 0)];
  }
  return districtTypes[coordinateHash(areaX, areaY, 113) % districtTypes.length];
}

function addTraveler(add, type, x, y, variant, index) {
  const car = type === 'car';
  const inset = car ? 13 : 38 + index * 5;
  const width = blockWidth - inset * 2;
  const height = blockHeight - inset * 2;
  const length = 2 * (width + height);
  const route = { x: x + inset, y: y + inset, width, height, length };
  const speed = car ? 62 : 25;
  const direction = car ? -1 : index === 0 ? 1 : -1;
  const phase = length * (((variant * 29 + index * 43) % 100 + 10) / 110);
  const position = (phase + elapsed * speed * direction) % length;
  const point = routePoint(route, position);
  const shape = car ? vehicleModels[variant % vehicleModels.length] : [9, 8, 19];
  const item = add(type, point[0], point[1], shape, car ? 9 : 4, colors[variant % colors.length]);
  Object.assign(item, { route, position, direction, speed, heading: 0, alert: 0, stride: index });
  placeTraveler(item, 1);
}

function createBlock(key, column, row) {
  const x = column * blockWidth;
  const y = row * blockHeight;
  const layout = coordinateHash(column, row, 829);
  const variant = layout % colors.length;
  const district = districtAt(x, y);
  const airport = airportAt(column, row);
  if (airport) return createAirportBlock(key, column, row, airport, district);
  const plaza = column === 0 && row === 0;
  const rail = isRailRow(row);
  const river = isRiverColumn(column);
  const station = rail && !river && layout % 4 === 0;
  const kind = rail ? (river ? 'rail-river' : station ? 'station' : 'rail') : river ? 'river' : undefined;
  const park = !kind && !plaza && (district === 'gardens' ? layout % 4 !== 0 : layout % 11 === 0);
  const complex = !kind && !plaza && !park && (district === 'downtown' || district === 'freight') && layout % 5 === 1;
  const block = { x, y, district, park, complex, kind, objects: [] };
  const consumedIds = swallowed.get(key);
  const add = (type, worldX, worldY, shape, points, palette) => {
    const model = typeof shape === 'string' ? shape : null;
    const [width, height, elevation] = model ? kenneyFrames[model].size : shape;
    const id = block.objects.length;
    const item = { key, id, type, model, x: worldX, y: worldY, width, height, points, palette, elevation,
      fit: Math.hypot(width, height) / 2, eaten: consumedIds?.has(id) ?? false, eatenAt: -Infinity };
    block.objects.push(item);
    return item;
  };

  if (kind) {
    if (rail) {
      block.poles = polePositions.map((dx) => Object.assign(
        add('pole', x + dx, y + 68, [4, 4, 40], 2, poleColors), { depthBias: 78 }));
      if (!river) {
        add('sign', x + 42, y + 50, 'crossing-sign', 3, colors[2]);
        add('sign', x + 228, y + 178, 'crossing-sign', 3, colors[2]);
      }
      if (station) {
        for (const [index, platformY] of [[0, y + 60], [1, y + 168], [2, y + 63]]) {
          const variantSeed = coordinateHash(column, row, 2203 + index);
          const route = { x: x + 52, y: platformY, width: 166, height: 0, length: 332 };
          const position = route.length * (variantSeed % 100) / 100;
          const item = add('person', x, y, [9, 8, 19], 4, colors[variantSeed % colors.length]);
          Object.assign(item, { route, position, direction: index ? -1 : 1, speed: 20, heading: 0, alert: 0, stride: index });
          placeTraveler(item, 1);
        }
      } else if (!river) {
        add('crate', x + 70, y + 182, 'box', 3, colors[3]);
        add('bin', x + 205, y + 46, 'dumpster', 2, colors[1]);
      }
    }
    if (river) {
      for (const [dx, dy] of [[70, 34], [200, 34], [70, 194], [200, 194]]) add('lamp', x + dx, y + dy, 'streetlight', 3, colors[1]);
    }
    addTraveler(add, 'car', x, y, coordinateHash(column, row, 1013), 0);
    if (layout % 3 === 1) block.objects[coordinateHash(column, row, 577) % block.objects.length].golden = true;
    return block;
  }

  for (const [dx, dy] of [[135, 34], [135, 192], [38, 112], [232, 112]]) {
    add('lamp', x + dx, y + dy, 'streetlight', 3, colors[1]);
  }

  if (park) {
    add('fountain', x + 125, y + 115, [52, 43, 18], 21, colors[1]);
    for (const [dx, dy] of [[68, 62], [95, 79], [164, 71], [202, 65], [70, 157], [168, 151], [200, 162]]) {
      add('tree', x + dx, y + dy, (dx + variant) % 2 ? 'tree-small' : 'tree-large', 7, colors[1]);
    }
  } else if (complex) {
    const downtown = district === 'downtown';
    add('building', x + 135, y + 113, downtown ? 'hall' : 'depot', downtown ? 120 : 95, colors[(variant + 4) % colors.length]);
  } else {
    const [small, large, annex] = buildingModels[district];
    if (!plaza) add('building', x + 88, y + 95, small, 27, colors[variant]);
    add('building', x + 172, y + 139, large, 42, colors[(variant + 1) % colors.length]);
    if (district === 'freight') {
      add('container', x + 163, y + 63, 'container-a', 14, colors[3]);
      add('container', x + 169, y + 87, 'container-b', 12, colors[4]);
    } else if (variant % 2 === 0) {
      add('building', x + 169, y + 72, annex, 22, colors[(variant + 2) % colors.length]);
    } else {
      add('tree', x + 174, y + 65, 'tree-small', 7, colors[1]);
      add('tree', x + 205, y + 68, 'tree-large', 7, colors[1]);
    }
    add('tree', x + 66, y + 151, 'tree-large', 7, colors[1]);
    add('crate', x + 94, y + 156, 'box', 3, colors[3]);
  }

  add('bin', x + 50, y + 49, 'dumpster', 2, colors[1]);
  add('cone', x + 64, y + 26, 'cone', 2, colors[3]);
  add('cone', x + 84, y + 24, 'cone', 2, colors[3]);
  add('crate', x + 53, y + 68, 'box', 3, colors[3]);
  add('bin', x + 218, y + 170, 'dumpster', 2, colors[1]);
  add('cone', x + 207, y + 203, 'cone', 2, colors[3]);
  if (layout % 3 === 0) add('sign', x + 224, y + 38, 'stop-sign', 3, colors[2]);
  addTraveler(add, 'car', x, y, coordinateHash(column, row, 1013), 0);
  addTraveler(add, 'person', x, y, coordinateHash(column, row, 1469), 0);
  if (layout % 3 !== 0) addTraveler(add, 'person', x, y, coordinateHash(column, row, 1723), 1);

  if (plaza) {
    for (const [dx, dy, type] of [
      [20, 4, 'cone'], [40, 7, 'cone'], [59, 7, 'bin'], [-23, -7, 'cone'],
      [-44, -11, 'crate'], [-64, -10, 'cone'], [-84, -13, 'bin'],
      [12, 22, 'cone'], [12, 43, 'crate'], [16, 63, 'bin'], [14, 82, 'cone'],
    ]) {
      add(type, spawn.x + dx, spawn.y + dy, starterModels[type], type === 'crate' ? 3 : 2, colors[3]);
    }
    block.objects[block.objects.length - 1].golden = true;
  } else if (layout % 3 === 1) {
    block.objects[coordinateHash(column, row, 577) % block.objects.length].golden = true;
  }
  return block;
}

function seededRandom(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function speckle(ground, random, x, y, width, height, count, palette, size = 1.6) {
  for (let index = 0; index < count; index++) {
    ground.fillStyle = palette[index % palette.length];
    ground.fillRect(x + random() * width, y + random() * height, size * (.5 + random()), size * (.5 + random()));
  }
}

function paintStreets(ground, random, x, y) {
  rect(ground, x, y, blockWidth, blockHeight, asphalt);
  speckle(ground, random, x, y, blockWidth, blockHeight, 1500, ['#5d6064', '#46494d', '#64676b', '#4a4c4f']);
  // Patched cracks keep the asphalt from looking flat.
  ground.strokeStyle = '#3f4144';
  ground.lineWidth = 1;
  for (let crack = 0; crack < 5; crack++) {
    let cx = x + random() * blockWidth;
    let cy = y + random() * blockHeight;
    ground.beginPath();
    ground.moveTo(cx, cy);
    for (let step = 0; step < 4; step++) ground.lineTo(cx += random() * 14 - 7, cy += random() * 14 - 7);
    ground.stroke();
  }
  ground.fillStyle = '#ece6d4d0';
  for (let offset = 46; offset < blockWidth - 46; offset += 24) {
    ground.fillRect(x + offset, y, 12, 1.5);
    ground.fillRect(x + offset, y + blockHeight - 1.5, 12, 1.5);
  }
  for (let offset = 46; offset < blockHeight - 46; offset += 24) {
    ground.fillRect(x, y + offset, 1.5, 12);
    ground.fillRect(x + blockWidth - 1.5, y + offset, 1.5, 12);
  }
  ground.fillStyle = '#ebe7dccc';
  for (const crossX of [x + 37, x + blockWidth - 46]) {
    for (let stripe = 3; stripe < 30; stripe += 5) {
      ground.fillRect(crossX, y + stripe, 9, 3);
      ground.fillRect(crossX, y + blockHeight - stripe - 3, 9, 3);
    }
  }
  for (const crossY of [y + 36, y + blockHeight - 45]) {
    for (let stripe = 3; stripe < 32; stripe += 5) {
      ground.fillRect(x + stripe, crossY, 3, 9);
      ground.fillRect(x + blockWidth - stripe - 3, crossY, 3, 9);
    }
  }
}

function paintSidewalk(ground, random) {
  return (x, y, width, height) => {
    rect(ground, x, y, width, height, concrete);
    speckle(ground, random, x, y, width, height, width * height / 30, ['#c8c3b8', '#aaa598', '#b3aea3']);
  };
}

function paintLawn(ground, random, x, y, width, height, base = '#6c9a4f') {
  rect(ground, x, y, width, height, base);
  speckle(ground, random, x, y, width, height, width * height / 9,
    ['#7cab5c', '#5d8943', '#86b566', '#557f3d', '#6f9e52'], 2.2);
}

function paintLot(ground, random, tile) {
  const { x, y, district, park, complex } = tile;
  rounded(ground, x + 33, y + 29, 204, 166, 12, '#8a867d');
  rounded(ground, x + 35, y + 31, 200, 162, 10, concrete);
  speckle(ground, random, x + 35, y + 31, 200, 162, 900, ['#c9c4b9', '#aba69a', '#b5b0a4']);
  ground.fillStyle = '#a09b8f';
  for (let offset = 47; offset < 228; offset += 12) {
    ground.fillRect(x + offset, y + 31, 1, 7);
    ground.fillRect(x + offset, y + 186, 1, 7);
  }
  for (let offset = 44; offset < 186; offset += 12) {
    ground.fillRect(x + 35, y + offset, 7, 1);
    ground.fillRect(x + 228, y + offset, 7, 1);
  }
  const left = x + 42;
  const top = y + 38;
  ground.save();
  ground.beginPath();
  ground.roundRect(left, top, 186, 148, 6);
  ground.clip();
  if (park) {
    paintLawn(ground, random, left, top, 186, 148, '#6ea353');
    ground.strokeStyle = '#cdb98f';
    ground.lineWidth = 11;
    ground.lineCap = 'round';
    ground.beginPath();
    ground.moveTo(left, y + 120);
    ground.bezierCurveTo(x + 90, y + 100, x + 160, y + 140, x + 228, y + 108);
    ground.moveTo(x + 125, top);
    ground.bezierCurveTo(x + 112, y + 90, x + 140, y + 140, x + 122, y + 186);
    ground.stroke();
    ground.beginPath();
    ground.ellipse(x + 125, y + 115, 40, 34, 0, 0, Math.PI * 2);
    ground.stroke();
    ground.fillStyle = '#c4af85';
    ground.fill();
    for (let bed = 0; bed < 6; bed++) {
      const bx = left + 12 + random() * 160;
      const by = top + 10 + random() * 125;
      if (Math.hypot(bx - x - 125, by - y - 115) < 52) continue;
      speckle(ground, random, bx, by, 16, 10, 26, ['#e46a6a', '#f2c94c', '#f6f1e8', '#c77dd8'], 2.4);
    }
  } else if (complex) {
    rect(ground, left, top, 186, 148, '#55585b');
    speckle(ground, random, left, top, 186, 148, 700, ['#5f6266', '#4b4e51']);
    ground.fillStyle = '#e6e2d6b0';
    for (let stall = 0; stall < 186; stall += 12) {
      ground.fillRect(left + stall, top, 1.2, 14);
      ground.fillRect(left + stall, top + 134, 1.2, 14);
    }
  } else if (district === 'downtown') {
    rect(ground, left, top, 186, 148, '#a7a298');
    speckle(ground, random, left, top, 186, 148, 900, ['#b2ada3', '#9a958b']);
    ground.fillStyle = '#928d83';
    for (let offset = 0; offset < 186; offset += 18) ground.fillRect(left + offset, top, 1, 148);
    for (let offset = 0; offset < 148; offset += 18) ground.fillRect(left, top + offset, 186, 1);
    for (const [px, py] of [[48, 44], [206, 44], [48, 164], [206, 164]]) {
      rounded(ground, x + px - 1, y + py - 1, 18, 18, 3, '#6f6a62');
      paintLawn(ground, random, x + px + 1, y + py + 1, 14, 14, '#5f8f45');
    }
  } else if (district === 'freight') {
    rect(ground, left, top, 186, 148, '#8b8c88');
    speckle(ground, random, left, top, 186, 148, 900, ['#979893', '#7f807c', '#858681']);
    ground.fillStyle = '#76777366';
    for (let stain = 0; stain < 7; stain++) {
      ground.beginPath();
      ground.ellipse(left + random() * 186, top + random() * 148, 4 + random() * 9, 3 + random() * 5, random() * 3, 0, Math.PI * 2);
      ground.fill();
    }
    ground.fillStyle = '#7a7b77';
    for (let offset = 37; offset < 186; offset += 37) ground.fillRect(left + offset, top, 1, 148);
    ground.fillStyle = '#e7bf4bc0';
    for (let line = 0; line < 5; line++) ground.fillRect(x + 107 + line * 20, y + 178, 10, 2);
  } else {
    paintLawn(ground, random, left, top, 186, 148);
    ground.strokeStyle = '#4b7637';
    ground.lineWidth = 4;
    ground.strokeRect(left + 2, top + 2, 182, 144);
    rect(ground, x + 80, top, 16, 30, '#a39e93');
    rect(ground, x + 160, y + 166, 20, 20, '#a39e93');
    for (let stone = 0; stone < 4; stone++) rounded(ground, x + 66 + stone * 2, y + 160 - stone * 9, 7, 5, 2, '#b9b4a8');
    for (let bed = 0; bed < 3; bed++) {
      speckle(ground, random, left + 6 + random() * 40, top + 110 + random() * 26, 14, 8, 20, ['#e46a6a', '#f2c94c', '#f6f1e8'], 2.4);
    }
  }
  ground.restore();
}

function paintRiver(ground, random, x, y) {
  const sidewalk = paintSidewalk(ground, random);
  sidewalk(x + 34, y, 10, blockHeight);
  sidewalk(x + 226, y, 10, blockHeight);
  const water = ground.createLinearGradient(x + 44, 0, x + 226, 0);
  water.addColorStop(0, '#2f5868');
  water.addColorStop(.5, '#3d7189');
  water.addColorStop(1, '#2f5868');
  rect(ground, x + 44, y, 182, blockHeight, water);
  for (let wave = 0; wave < 90; wave++) {
    ground.fillStyle = wave % 3 ? '#5f93aa70' : '#a9d3e055';
    ground.fillRect(x + 52 + random() * 166, y + random() * blockHeight, 1.2, 5 + random() * 12);
  }
  rect(ground, x + 44, y, 5, blockHeight, '#7f7a6e');
  rect(ground, x + 221, y, 5, blockHeight, '#7f7a6e');
  for (const top of [y, y + blockHeight - 36]) {
    rect(ground, x + 40, top, 190, 36, asphalt);
    speckle(ground, random, x + 40, top, 190, 36, 260, ['#5d6064', '#46494d']);
    rect(ground, x + 40, top === y ? top + 32 : top, 190, 4, '#cfcbc1');
    ground.fillStyle = '#ece6d4d0';
    for (let offset = 46; offset < 224; offset += 24) ground.fillRect(x + offset, top === y ? y : y + blockHeight - 1.5, 12, 1.5);
  }
  rect(ground, x + 49, y + 36, 172, 6, '#1a333f60');
}

function paintRail(ground, random, x, y, { station, river }) {
  const sidewalk = paintSidewalk(ground, random);
  if (!river) {
    sidewalk(x + 34, y + 31, 202, 7);
    sidewalk(x + 34, y + 190, 202, 7);
    paintLawn(ground, random, x + 34, y + 38, 202, 152, '#6a8f4c');
  }
  if (station) {
    for (const [top, edge] of [[y + 50, y + 75], [y + 151, y + 151]]) {
      rect(ground, x + 34, top, 202, 28, '#c7c2b6');
      speckle(ground, random, x + 34, top, 202, 28, 300, ['#d2cdc2', '#b6b1a5']);
      rect(ground, x + 34, edge, 202, 3, '#e5bf2e');
      rect(ground, x + 92, top + (edge === top ? 14 : 2), 86, 11, '#56626d');
      rect(ground, x + 92, top + (edge === top ? 14 : 2), 86, 2, '#8d9aa5');
    }
  }
  if (river) {
    rect(ground, x + 40, y + 68, 190, 94, '#3f4246');
    speckle(ground, random, x + 40, y + 68, 190, 94, 300, ['#4a4d51', '#36393c']);
    rect(ground, x + 44, y + 162, 182, 6, '#1a333f70');
  }
  for (const { offset } of tracks) {
    const bedTop = y + offset - 15;
    const from = river ? x + 40 : x + 34;
    const width = river ? 190 : 202;
    if (!river) {
      rect(ground, from, bedTop - 2, width, 34, '#6f6a61');
    }
    rect(ground, from, bedTop, width, 30, '#8f877b');
    speckle(ground, random, from, bedTop, width, 30, 900, ['#a39b8f', '#7a7368', '#ada79c', '#6b655c'], 1.8);
    for (let sleeper = from + 2; sleeper < from + width - 2; sleeper += 6.5) {
      rect(ground, sleeper + .8, y + offset - 10, 3.2, 22, '#5d574f');
      rect(ground, sleeper, y + offset - 11, 3.2, 22, '#a8a298');
    }
    for (const crossing of [x, x + 236]) {
      rect(ground, crossing, y + offset - 10, 34, 20, '#3a3b3e');
      ground.fillStyle = '#2c2d30';
      for (let seam = 0; seam < 34; seam += 8.5) ground.fillRect(crossing + seam, y + offset - 10, 1, 20);
    }
    for (const rail of [-7, 5]) {
      rect(ground, x, y + offset + rail + .8, blockWidth, 2, '#3e3f43');
      rect(ground, x, y + offset + rail, blockWidth, 2.1, '#7d7f84');
      rect(ground, x, y + offset + rail, blockWidth, .8, '#e0e3e8');
    }
  }
  if (river) {
    for (const edge of [y + 68, y + 158]) {
      rect(ground, x + 40, edge, 190, 4, '#8c3f2e');
      ground.strokeStyle = '#a24c37';
      ground.lineWidth = 2;
      ground.beginPath();
      for (let truss = 0; truss < 190; truss += 19) {
        ground.moveTo(x + 40 + truss, edge + 2);
        ground.lineTo(x + 49.5 + truss, edge + (edge === y + 68 ? -4 : 8));
        ground.lineTo(x + 59 + truss, edge + 2);
      }
      ground.stroke();
    }
  } else {
    ground.fillStyle = '#4d5156';
    for (const fence of [y + 40, y + 187]) {
      if (station) continue;
      ground.fillRect(x + 34, fence, 202, 1.2);
      for (let post = 36; post < 236; post += 12) ground.fillRect(x + post, fence - 1, 2, 3.4);
    }
    ground.fillStyle = '#efebe0';
    for (const crossing of [x + 2, x + 238]) {
      ground.fillRect(crossing, y + 46, 30, 3);
      ground.fillRect(crossing, y + 180, 30, 3);
    }
  }
}

function blockAdder(block, key) {
  const consumedIds = swallowed.get(key);
  return (type, worldX, worldY, shape, points, palette) => {
    const model = typeof shape === 'string' ? shape : null;
    const [width, height, elevation] = model ? kenneyFrames[model].size : shape;
    const id = block.objects.length;
    const item = { key, id, type, model, x: worldX, y: worldY, width, height, points, palette, elevation,
      fit: Math.hypot(width, height) / 2, eaten: consumedIds?.has(id) ?? false, eatenAt: -Infinity };
    block.objects.push(item);
    return item;
  };
}

function createAirportBlock(key, column, row, airport, district) {
  const x = column * blockWidth;
  const y = row * blockHeight;
  const block = { x, y, district, kind: airport.kind, airport, objects: [] };
  const add = blockAdder(block, key);
  const layout = coordinateHash(column, row, 3301);
  const parked = (model, px, py, heading, points) => Object.assign(add('aircraft', px, py, model, points, colors[4]), { heading });
  if (airport.down === 0) {
    for (const dx of [70, 200]) add('lamp', x + dx, y + 38, 'streetlight', 3, colors[1]);
    if (airport.across === 0 || airport.across === 6) {
      add('building', x + 135, y + 92, 'hangar', 90, colors[0]);
      parked('small-plane', x + 105, y + 175, -Math.PI / 2, craftPoints['small-plane']);
      add('crate', x + 210, y + 160, 'box', 3, colors[3]);
      add('container', x + 205, y + 190, 'container-b', 12, colors[4]);
    } else if (airport.across === 1) {
      add('building', x + 92, y + 92, 'control-tower', 30, colors[0]);
      Object.assign(add('truck', x + 180, y + 82, 'service-truck', 9, colors[2]), { heading: 0 });
      Object.assign(add('truck', x + 200, y + 125, 'service-truck', 9, colors[2]), { heading: Math.PI });
      parked('small-plane', x + 170, y + 182, -Math.PI / 2, craftPoints['small-plane']);
    } else {
      add('building', x + 135, y + 80, 'terminal', 160, colors[0]);
      for (const [index, dx] of [105, 215].entries()) {
        if (coordinateHash(column, row, 71 + index) % 4 !== 0) parked('airliner', x + dx, y + 181, -Math.PI / 2, craftPoints.airliner);
        else Object.assign(add('truck', x + dx, y + 170, 'service-truck', 9, colors[2]), { heading: Math.PI / 2 });
      }
      add('crate', x + 160, y + 150, 'box', 3, colors[3]);
      add('crate', x + 170, y + 150, 'box', 3, colors[3]);
      add('cone', x + 60, y + 150, 'cone', 2, colors[3]);
    }
    if (layout % 3 === 1) block.objects[coordinateHash(column, row, 577) % block.objects.length].golden = true;
  } else {
    add('cone', x + 40, y + 40, 'cone', 2, colors[3]);
    add('cone', x + 230, y + 186, 'cone', 2, colors[3]);
  }
  return block;
}

function paintAirport(ground, random, x, y, kind) {
  const west = kind.endsWith('-west');
  const east = kind.endsWith('-east');
  const left = west ? x + 34 : x;
  const right = east ? x + 236 : x + blockWidth;
  const width = right - left;
  if (kind.startsWith('apron')) {
    const top = y + 34;
    rect(ground, left, top, width, blockHeight - 34, '#aeaca4');
    speckle(ground, random, left, top, width, blockHeight - 34, 1600, ['#b9b7af', '#a19f97', '#a8a69e']);
    ground.fillStyle = '#97958d';
    for (let joint = 0; joint <= blockWidth; joint += 30) ground.fillRect(x + joint, top, 1, blockHeight - 34);
    for (let joint = 48; joint < blockHeight; joint += 30) ground.fillRect(left, y + joint, width, 1);
    ground.fillStyle = '#e8c23a';
    ground.fillRect(left, y + blockHeight - 15, width, 2.4);
    for (const stand of [105, 215]) {
      if (x + stand < left || x + stand > right) continue;
      ground.fillRect(x + stand - 1.2, y + 132, 2.4, blockHeight - 147);
      ground.fillRect(x + stand - 9, y + 132, 18, 2.4);
    }
    ground.fillStyle = '#4d5156';
    ground.fillRect(left, top, width, 1.4);
    for (let post = left; post < right; post += 12) ground.fillRect(post, top - 1, 2, 3.4);
  } else {
    rect(ground, left, y, width, 194, '#7b9c5a');
    speckle(ground, random, left, y, width, 194, 2200, ['#87a965', '#6d8d4e', '#90b26c', '#718f50'], 2);
    rect(ground, left, y, width, 28, '#aeaca4');
    speckle(ground, random, left, y, width, 28, 300, ['#b9b7af', '#a19f97']);
    rect(ground, left, y + 13, width, 2, '#e8c23a');
    for (const connector of west || east ? [west ? x + 90 : x + 180] : [x + 135]) {
      rect(ground, connector - 15, y + 26, 30, 46, '#aeaca4');
      rect(ground, connector - 1, y + 15, 2, 56, '#e8c23a');
    }
    rect(ground, left, y + 70, width, 90, '#3d3f43');
    speckle(ground, random, left, y + 70, width, 90, 1200, ['#45474b', '#343639', '#4a4c50']);
    ground.fillStyle = '#f1efe8';
    ground.fillRect(left, y + 73, width, 2);
    ground.fillRect(left, y + 155, width, 2);
    for (let dash = 8; dash < blockWidth; dash += 40) {
      if (x + dash >= left && x + dash + 24 <= right) ground.fillRect(x + dash, y + 114, 24, 2);
    }
    if (west || east) {
      const keys = west ? left + 10 : right - 40;
      for (let stripe = y + 82; stripe < y + 150; stripe += 8.5) ground.fillRect(keys, stripe, 30, 4);
      ground.save();
      ground.translate(west ? left + 62 : right - 62, y + 115);
      ground.rotate(west ? Math.PI / 2 : -Math.PI / 2);
      ground.font = '900 26px system-ui, sans-serif';
      ground.textAlign = 'center';
      ground.textBaseline = 'middle';
      ground.fillText(west ? '09' : '27', 0, 0);
      ground.restore();
      ground.fillStyle = '#f1efe8';
      for (let bar = 0; bar < 3; bar++) ground.fillRect(west ? left + 90 + bar * 14 : right - 100 - bar * 14, y + 86, 10, 58);
    }
    ground.fillStyle = '#4d5156';
    ground.fillRect(left, y + 193, width, 1.4);
    for (let post = left; post < right; post += 12) ground.fillRect(post, y + 192, 2, 3.4);
  }
  if (west) rect(ground, x + 34, y + (kind.startsWith('apron') ? 34 : 0), 1.4, kind.startsWith('apron') ? 194 : 194, '#4d5156');
  if (east) rect(ground, x + 235, y + (kind.startsWith('apron') ? 34 : 0), 1.4, 194, '#4d5156');
}

function paintTile(ground, tile) {
  const random = seededRandom(tileStyles.indexOf(tile) * 7919 + 17);
  const { x, y, kind } = tile;
  ground.save();
  ground.beginPath();
  ground.rect(x, y, blockWidth, blockHeight);
  ground.clip();
  paintStreets(ground, random, x, y);
  if (kind === 'river' || kind === 'rail-river') paintRiver(ground, random, x, y);
  if (kind?.startsWith('apron') || kind?.startsWith('runway')) {
    paintAirport(ground, random, x, y, kind);
  } else if (kind?.startsWith('rail') || kind === 'station') {
    paintRail(ground, random, x, y, { station: kind === 'station', river: kind === 'rail-river' });
  } else if (!kind) {
    paintLot(ground, random, tile);
  }
  ground.restore();
}

function prepareTerrain() {
  atlas.width = blockWidth * 3;
  atlas.height = blockHeight * Math.ceil(tileStyles.length / 3);
  const ground = atlas.getContext('2d');
  rect(ground, 0, 0, atlas.width, atlas.height, asphalt);
  for (const [index, tile] of tileStyles.entries()) {
    Object.assign(tile, { x: index % 3 * blockWidth, y: Math.floor(index / 3) * blockHeight });
    groundTiles.set(tileKey(tile), tile);
    paintTile(ground, tile);
  }
  initTerrainRenderer();
}

function tileKey(tile) {
  return tile.kind ?? tile.district + (tile.park ? '-park' : tile.complex ? '-complex' : '');
}

function showFallbackTerrain() {
  if (!terrain.style.getPropertyValue('--terrain-atlas')) {
    terrain.style.setProperty('--terrain-atlas', `url(${atlas.toDataURL()})`);
  }
  terrain.hidden = false;
}

function initTerrainRenderer() {
  terrainRenderer = createTerrainRenderer(terrainCanvas, atlas, blockWidth, blockHeight);
  terrainCanvas.hidden = !terrainRenderer;
  if (terrainRenderer) terrain.hidden = true;
  else showFallbackTerrain();
  terrainBounds = null;
}

function updateTerrain(bounds) {
  if (terrainRenderer) {
    terrainRenderer.setBlocks(blocks, bounds);
    return;
  }
  for (const block of blocks.values()) {
    if (!block.element) {
      block.element = document.createElement('div');
      block.element.className = 'terrain-tile';
      block.element.style.width = `${blockWidth}px`;
      block.element.style.height = `${blockHeight}px`;
      block.element.style.backgroundPosition = `${-block.tile.x}px ${-block.tile.y}px`;
      terrain.append(block.element);
    }
    block.element.style.left = `${block.x - bounds.x}px`;
    block.element.style.top = `${block.y - bounds.y}px`;
  }
}

function resetWorld() {
  blocks.clear();
  terrain.replaceChildren();
  swallowed.clear();
  terrainBounds = null;
  objects = [];
  traffic = [];
  trainCars.clear();
  craft.clear();
  boats = [];
  planes = [];
  hornedTrains.clear();
  railCars = [];
  wires = [];
}

function streamWorld(width, height) {
  const corners = [worldAtScreen(0, 0), worldAtScreen(width, 0),
    worldAtScreen(0, height), worldAtScreen(width, height)];
  const columns = corners.map(([x]) => x);
  const rows = corners.map(([, y]) => y);
  const west = Math.min(...columns);
  const east = Math.max(...columns);
  const north = Math.min(...rows);
  const south = Math.max(...rows);
  const margin = 160;
  const reach = 175;
  const focus = state === 'ready' ? spawn : player;
  const minColumn = Math.floor(Math.min(west - margin, focus.x - reach) / blockWidth);
  const maxColumn = Math.floor(Math.max(east + margin, focus.x + reach) / blockWidth);
  const minRow = Math.floor(Math.min(north - margin, focus.y - reach) / blockHeight);
  const maxRow = Math.floor(Math.max(south + margin, focus.y + reach) / blockHeight);
  const boundsKey = [minColumn, maxColumn, minRow, maxRow].join(':');
  if (terrainBounds?.key === boundsKey) return;

  const nextBlocks = new Set();
  objects = [];
  traffic = [];
  wires = [];
  railView = { rows: [], rivers: [], airports: new Map(), west: minColumn * blockWidth, east: (maxColumn + 1) * blockWidth,
    north: minRow * blockHeight, south: (maxRow + 1) * blockHeight };
  for (let row = minRow; row <= maxRow; row++) if (isRailRow(row)) railView.rows.push(row);
  for (let column = minColumn; column <= maxColumn; column++) if (isRiverColumn(column)) railView.rivers.push(column);
  const x = minColumn * blockWidth;
  const y = minRow * blockHeight;
  terrainBounds = { key: boundsKey, x, y };
  for (let row = minRow; row <= maxRow; row++) {
    for (let column = minColumn; column <= maxColumn; column++) {
      const key = column + ',' + row;
      nextBlocks.add(key);
      let block = blocks.get(key);
      if (!block) {
        block = createBlock(key, column, row);
        block.tile = groundTiles.get(tileKey(block));
        blocks.set(key, block);
      }
      if (block.airport) railView.airports.set(block.airport.id, block.airport);
      for (const [index, pole] of (block.poles ?? []).entries()) {
        const start = block.x + polePositions[index];
        const end = index ? block.x + blockWidth + polePositions[0] : block.x + polePositions[1];
        for (const { offset } of tracks) {
          wires.push({ wire: true, pole, x: (start + end) / 2, y: block.y + offset, start, end, fit: 0, elevation: wireHeight });
        }
      }
      for (const object of block.objects) {
        if (object.eaten && elapsed - object.eatenAt >= .27) continue;
        objects.push(object);
        if (object.route && !object.eaten) traffic.push(object);
      }
    }
  }
  for (const [key, block] of blocks) {
    if (!nextBlocks.has(key)) {
      block.element?.remove();
      blocks.delete(key);
    }
  }
  updateTerrain(terrainBounds);
}

function routePoint(route, position) {
  const { x, y, width, height, length } = route;
  let distance = ((position % length) + length) % length;
  if (distance < width) return [x + distance, y];
  distance -= width;
  if (distance < height) return [x + width, y + distance];
  distance -= height;
  if (distance < width) return [x + width - distance, y + height];
  return [x, y + height - (distance - width)];
}

function routePose(route, position, turnRadius) {
  const before = routePoint(route, position - turnRadius);
  const after = routePoint(route, position + turnRadius);
  return [(before[0] + after[0]) / 2, (before[1] + after[1]) / 2];
}

function placeTraveler(item, smoothing) {
  const turnRadius = item.type === 'car' ? 12 : 5;
  const [x, y] = routePose(item.route, item.position, turnRadius);
  const [nextX, nextY] = routePose(item.route, item.position + item.direction * 5, turnRadius);
  const angle = Math.atan2(nextY - y, nextX - x);
  const turn = Math.atan2(Math.sin(angle - item.heading), Math.cos(angle - item.heading));
  item.x = x;
  item.y = y;
  item.heading += turn * smoothing;
}

function updateTraffic(delta) {
  for (const item of traffic) {
    if (item.eaten) continue;
    const car = item.type === 'car';
    const distance = Math.hypot(item.x - player.x, item.y - player.y);
    const threat = player.radius + (car ? 105 : 77);
    if (distance < threat && item.alert <= 0) {
      const ahead = routePoint(item.route, item.position + item.direction * 42);
      const behind = routePoint(item.route, item.position - item.direction * 42);
      const forwardDistance = Math.hypot(ahead[0] - player.x, ahead[1] - player.y);
      const reverseDistance = Math.hypot(behind[0] - player.x, behind[1] - player.y);
      if (reverseDistance > forwardDistance + 10) item.direction *= -1;
      item.alert = car ? 1.6 : 1.15;
    } else {
      item.alert = Math.max(0, item.alert - delta);
    }
    const speed = item.alert > 0 ? (car ? 154 : 96) : (car ? 62 : 25);
    item.speed += (speed - item.speed) * (1 - Math.exp(-6 * delta));
    item.position = (item.position + item.direction * item.speed * delta) % item.route.length;
    item.stride = (item.stride + item.speed * delta * .19) % (Math.PI * 2);
    placeTraveler(item, 1 - Math.exp(-10 * delta));
  }
}

function trainConsist(row, track, index) {
  const seed = coordinateHash(row * 31 + track, index, 4093);
  const commuter = (seed % 10 < 7) === (track === 0);
  if (commuter) {
    const middles = 2 + seed % 3;
    return [['metro-a'], ...Array.from({ length: middles }, (_, car) => [car % 2 ? 'metro-c' : 'metro-b']), ['metro-a', true]];
  }
  const wagons = 5 + (seed >>> 4) % 4;
  const cars = [['engine']];
  if (seed % 4 === 0) cars.push(['engine']);
  for (let car = 0; car < wagons; car++) cars.push([freightWagons[coordinateHash(seed, car, 7) % freightWagons.length]]);
  return cars;
}

function updateTrains() {
  const time = state === 'ready' ? clockTime : elapsed;
  const seen = new Set();
  railCars = [];
  for (const row of railView.rows) {
    for (const [trackIndex, track] of tracks.entries()) {
      const y = row * blockHeight + track.offset;
      const speed = 88 + coordinateHash(row, trackIndex, 31) % 34;
      const shift = coordinateHash(row, trackIndex, 57) % trainSpacing + track.direction * speed * time;
      const first = Math.floor((railView.west - shift - 650) / trainSpacing);
      const last = Math.ceil((railView.east - shift + 650) / trainSpacing);
      for (let index = first; index <= last; index++) {
        const head = index * trainSpacing + shift;
        const key = `rail:${row}:${trackIndex}:${index}`;
        let distance = 0;
        for (const [carIndex, [model, rear]] of trainConsist(row, trackIndex, index).entries()) {
          const [length, width, elevation] = kenneyFrames[model].size;
          const center = head - track.direction * (distance + length / 2);
          distance += length + 3;
          const id = key + ':' + carIndex;
          let car = trainCars.get(id);
          if (!car) {
            const engine = model === 'engine';
            car = {
              key, id: carIndex, type: 'train', model, width: length, height: width, elevation,
              points: engine ? 26 : model.startsWith('metro') ? 24 : 21, palette: colors[engine ? 3 : 4],
              fit: Math.hypot(length, width) / 2, eaten: swallowed.get(key)?.has(carIndex) ?? false,
              eatenAt: -Infinity, heading: (track.direction > 0 ? 0 : Math.PI) + (rear ? Math.PI : 0),
              lead: carIndex === 0, rear: Boolean(rear),
              golden: carIndex > 0 && coordinateHash(row + trackIndex, index, 991) % 6 === 0 && carIndex === 2,
            };
            trainCars.set(id, car);
          }
          seen.add(id);
          if (!car.eaten) {
            car.x = center;
            car.y = y;
          } else if (elapsed - car.eatenAt >= .27) {
            continue;
          }
          railCars.push(car);
          if (state === 'playing' && car.lead && !car.eaten && !hornedTrains.has(key)
            && Math.abs(center - player.x) < 340 && Math.abs(y - player.y) < 260
            && (center - player.x) * track.direction < 0) {
            hornedTrains.add(key);
            sound.horn();
          }
        }
      }
    }
  }
  for (const id of trainCars.keys()) if (!seen.has(id)) trainCars.delete(id);
}

function craftObject(id, key, model, type, heading) {
  let item = craft.get(id);
  if (!item) {
    const [width, height, elevation] = kenneyFrames[model].size;
    item = { key, id: 0, type, model, width, height, elevation, heading, points: craftPoints[model] ?? 20,
      palette: colors[4], fit: Math.hypot(width, height) / 2, eaten: swallowed.get(key)?.has(0) ?? false,
      eatenAt: -Infinity, altitude: 0, fade: 1, golden: coordinateHash(id.length, model.length, id.charCodeAt(id.length - 1)) % 9 === 0 };
    craft.set(id, item);
  }
  return item;
}

function keepCraft(item, list, seen, id) {
  seen.add(id);
  if (item.eaten && elapsed - item.eatenAt >= .27) return;
  list.push(item);
}

function updateCraft() {
  const time = state === 'ready' ? clockTime : elapsed;
  const seen = new Set();
  boats = [];
  planes = [];
  for (const column of railView.rivers) {
    for (const [laneIndex, lane] of boatLanes.entries()) {
      const x = column * blockWidth + lane.offset;
      const shift = coordinateHash(column, laneIndex, 211) % lane.spacing + lane.direction * lane.speed * time;
      const first = Math.floor((railView.north - shift - 120) / lane.spacing);
      const last = Math.ceil((railView.south - shift + 120) / lane.spacing);
      for (let index = first; index <= last; index++) {
        const id = `boat:${column}:${laneIndex}:${index}`;
        const model = lane.fleet[coordinateHash(column + laneIndex, index, 409) % lane.fleet.length];
        const boat = craftObject(id, id, model, 'boat', lane.direction > 0 ? Math.PI / 2 : -Math.PI / 2);
        if (!boat.eaten) {
          boat.x = x + Math.sin(time * .4 + index) * 4;
          boat.y = index * lane.spacing + shift;
          boat.bob = Math.sin(time * 2.2 + index * 1.7);
        }
        keepCraft(boat, boats, seen, id);
      }
    }
  }
  for (const airport of railView.airports.values()) {
    const offset = coordinateHash(airport.x, airport.y, 17) % flightCycle;
    const cycle = Math.floor((time + offset) / flightCycle);
    const phase = (time + offset) % flightCycle;
    const id = `plane:${airport.id}:${cycle}`;
    const model = coordinateHash(airport.x, cycle, 5) % 10 < 7 ? 'airliner' : 'small-plane';
    const plane = craftObject(id, id, model, 'aircraft', 0);
    const takeoff = cycle % 2 === 0;
    let distance;
    if (takeoff) {
      const roll = Math.max(0, phase - 3);
      distance = .5 * 15 * roll * roll;
      plane.altitude = Math.max(0, distance - 950) * .32;
    } else {
      distance = -760 + 150 * phase - 2.4 * phase * phase;
      plane.altitude = Math.max(0, 220 - distance) * .3;
    }
    plane.fade = clamp(Math.min(phase, flightCycle - phase) / 1.2, 0, 1);
    if (!plane.eaten) {
      plane.x = airport.x + runwayStart + distance;
      plane.y = airport.y + blockHeight + 115;
    }
    keepCraft(plane, planes, seen, id);
  }
  // Airliners cruising high over the city. They cast shadows but fly out of reach.
  const lanes = [Math.floor((railView.north - 300) / 1500), Math.ceil((railView.south + 300) / 1500)];
  for (let lane = lanes[0]; lane <= lanes[1]; lane++) {
    const y = lane * 1500 + coordinateHash(lane, 0, 77) % 600;
    const shift = coordinateHash(lane, 1, 79) % 5200 - 240 * time;
    const first = Math.floor((railView.west - shift - 200) / 5200);
    const last = Math.ceil((railView.east - shift + 200) / 5200);
    for (let index = first; index <= last; index++) {
      const id = `cruise:${lane}:${index}`;
      const plane = craftObject(id, id, 'airliner', 'aircraft', Math.PI);
      Object.assign(plane, { x: index * 5200 + shift, y, altitude: 190, cruising: true, golden: false });
      keepCraft(plane, planes, seen, id);
    }
  }
  for (const id of craft.keys()) if (!seen.has(id)) craft.delete(id);
}

function timeOfDay() {
  if (state === 'ready') return 19.3;
  if (mode === 'timed') return Math.min(23.9, 6 + elapsed / duration * 16);
  return (7 + elapsed / 240 * 24) % 24;
}

function clockLabel() {
  const minutes = Math.floor(hour * 6) * 10;
  const hours = Math.floor(minutes / 60) % 24;
  return `${hours % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
}

function updateLighting() {
  hour = timeOfDay();
  const next = lightKeys.findIndex(([keyHour]) => keyHour > hour);
  const [fromHour, fromColor, fromAmount, fromLamps] = lightKeys[next - 1];
  const [toHour, toColor, toAmount, toLamps] = lightKeys[next];
  const blend = (hour - fromHour) / (toHour - fromHour);
  const mix = (a, b) => a + (b - a) * blend;
  Object.assign(light, {
    r: mix(fromColor[0], toColor[0]), g: mix(fromColor[1], toColor[1]), b: mix(fromColor[2], toColor[2]),
    amount: mix(fromAmount, toAmount), lamps: mix(fromLamps, toLamps),
  });
  const arc = (hour - 6) / 12 * Math.PI;
  const day = Math.max(0, Math.sin(arc));
  Object.assign(sun, {
    x: hour > 5 && hour < 19 ? -Math.cos(arc) : 0,
    y: .5,
    length: hour > 5 && hour < 19 ? .12 + .45 * (1 - day) : .05,
    alpha: .1 + .24 * Math.min(1, day * 3),
  });
}

function project(x, y, z = 0) {
  const dx = x - projection.x;
  const dy = y - projection.y;
  const { basis, scale, anchorX, anchorY } = projection;
  return [
    anchorX + dx * basis[0] + dy * basis[2],
    anchorY + dx * basis[1] + dy * basis[3] - z * cosPitch * scale,
    scale,
  ];
}

function worldAtScreen(x, y) {
  const across = (x - projection.anchorX) / projection.scale;
  const forward = (y - projection.anchorY) / (projection.scale * sinPitch);
  return [projection.x + across * cosYaw + forward * sinYaw,
    projection.y - across * sinYaw + forward * cosYaw];
}

function surface(points, color) {
  if (points.every(Boolean)) polygon(points, color);
}

function drawBox(world, x, y, width, depth, bottom, height, palette, details = '') {
  const [roof, front, side, trim] = palette;
  const corners = [[x, y], [x + width, y], [x + width, y + depth], [x, y + depth]];
  const base = corners.map(([u, v]) => world(u, v, bottom));
  const top = corners.map(([u, v]) => world(u, v, bottom + height));
  if (![...base, ...top].every(Boolean)) return;
  for (let index = 0; index < corners.length; index++) {
    const next = (index + 1) % corners.length;
    const a = base[index];
    const b = base[next];
    const c = top[next];
    if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) <= 0) continue;
    polygon([a, b, c, top[index]], index % 2 ? side : front);
    if (!details) continue;

    const [u, v] = corners[index];
    const [endU, endV] = corners[next];
    const length = Math.hypot(endU - u, endV - v);
    const du = (endU - u) / length;
    const dv = (endV - v) / length;
    const spacing = details === 'container' ? 7 : Math.max(14, length / 7);
    const panels = new Path2D();
    const litPanels = new Path2D();
    for (let offset = 6; offset < length - 7; offset += spacing) {
      const faceX = u + du * offset;
      const faceY = v + dv * offset;
      const paneWidth = details === 'container' ? 2 : 7;
      for (let sill = 5; sill < height - 5; sill += details === 'container' ? height : 13) {
        const endX = faceX + du * paneWidth;
        const endY = faceY + dv * paneWidth;
        const low = bottom + sill;
        const high = bottom + (details === 'container' ? height - 2 : sill + 5);
        const points = [world(faceX, faceY, low), world(endX, endY, low),
          world(endX, endY, high), world(faceX, faceY, high)];
        if (points.every(Boolean)) {
          const panel = details !== 'container' && (offset + sill) % 4 < 2 ? litPanels : panels;
          tracePolygon(panel, points);
        }
      }
    }
    ctx.fillStyle = trim;
    ctx.fill(panels);
    ctx.fillStyle = '#ffe5b9bd';
    ctx.fill(litPanels);
  }
  polygon(top, roof);
  if (details) {
    surface([world(x + 2, y + depth - 3, bottom + height), world(x + width - 2, y + depth - 3, bottom + height),
      world(x + width - 2, y + depth - 1, bottom + height), world(x + 2, y + depth - 1, bottom + height)], trim);
  }
}

function drawStructure(item, world) {
  const { width, height, elevation, palette, type } = item;
  drawBox(world, -width / 2, -height / 2, width, height, 0, elevation, palette, type);
  if (type === 'building') {
    const [roof, front, side, trim] = palette;
    drawBox(world, -width * .24, -height * .24, width * .29, height * .28, elevation, 6, [trim, front, side, roof]);
    if (elevation > 65) {
      drawBox(world, width * .12, -height * .23, width * .24, height * .38, elevation, 12, palette);
    }
  }
}

function drawCar(item, world) {
  const [paint, shade, dark, glass] = item.palette;
  drawBox(world, -19, -8, 38, 16, 2, 7, [paint, shade, dark, glass]);
  drawBox(world, -11, -6, 18, 12, 9, 4, [glass, '#374458', '#293648', glass]);
  for (const edge of [-7, 4]) {
    surface([world(15, edge, 9), world(19, edge, 9), world(19, edge + 3, 9), world(15, edge + 3, 9)], '#fff1c2');
    surface([world(-19, edge, 9), world(-16, edge, 9), world(-16, edge + 3, 9), world(-19, edge + 3, 9)], '#ff686e');
  }
}

function drawKenney(item, screenX, screenY, scale, progress, image = kenneyAtlas) {
  const { frames } = kenneyFrames[item.model];
  const angle = (item.heading || 0) + progress * .45;
  const direction = Math.round(angle * frames.length / (2 * Math.PI));
  const index = ((direction % frames.length) + frames.length) % frames.length;
  const [x, y, width, height, left, top, spriteWidth, spriteHeight] = frames[index];
  ctx.drawImage(image, x, y, width, height, screenX + left * scale, screenY + top * scale,
    spriteWidth * scale, spriteHeight * scale);
}

function drawObject(item, animationTime) {
  const { type, x, y, width: w, height: h, palette, eaten } = item;
  const [base, shade, dark, light] = palette;
  const progress = eaten ? clamp((animationTime - item.eatenAt) / .27, 0, 1) : 0;
  const shrink = 1 - progress;
  const worldX = eaten ? x + (item.sinkX - x) * progress : x;
  const worldY = eaten ? y + (item.sinkY - y) * progress : y;
  const projected = project(worldX, worldY);
  if (shrink === 0) return;
  const [screenX, screenY, scale] = projected;
  ctx.save();
  ctx.globalAlpha = (1 - progress * .75) * (item.fade ?? 1);

  if (item.model && kenneyAtlas.naturalWidth) {
    const spriteScale = scale * shrink;
    const altitude = (item.altitude ?? 0) + (item.bob ?? 0) * .5;
    if (item.type === 'boat') drawWake(item, worldX, worldY);
    drawSilhouetteShadow(item, worldX, worldY, spriteScale, shrink);
    const lifted = altitude ? project(worldX, worldY, altitude) : projected;
    drawKenney(item, lifted[0], lifted[1], spriteScale, progress);
    ctx.restore();
    return;
  }

  if (type === 'building' || type === 'container' || type === 'car' || type === 'train' || type === 'pole') {
    drawShadow(worldX, worldY, item.elevation, w * .54 * scale * shrink, h * .37 * scale * shrink);
    const angle = (item.heading || 0) + progress * .45;
    const cos = Math.cos(angle) * shrink;
    const sin = Math.sin(angle) * shrink;
    const world = (u, v, z) => project(worldX + u * cos - v * sin, worldY + u * sin + v * cos, z * shrink);
    if (type === 'car') drawCar(item, world);
    else if (type === 'pole') {
      drawBox(world, -1.5, -1.5, 3, 3, 0, item.elevation, palette);
      drawBox(world, -1, -1, 2, 76, wireHeight, 2.5, palette);
    } else drawStructure(item, world);
    ctx.restore();
    return;
  }

  ctx.translate(screenX, screenY);
  ctx.scale(scale * shrink, scale * shrink);
  ellipse(ctx, 4, 5, w * .55, h * .51, '#17122165');
  switch (type) {
    case 'tree':
      rounded(ctx, -2, -8, 5, 13, 2, '#966957');
      ellipse(ctx, 0, -10, 13, 12, '#36696b');
      ellipse(ctx, -4, -14, 9, 9, '#69b69a');
      ellipse(ctx, 4, -11, 8, 8, '#519784');
      ellipse(ctx, -6, -16, 4, 3, '#9be0ad');
      break;
    case 'fountain':
      ellipse(ctx, 0, 0, 25, 20, dark);
      ellipse(ctx, 0, -4, 25, 20, light);
      ellipse(ctx, 0, -4, 21, 16, '#417e9c');
      ellipse(ctx, -4, -2, 11, 6, '#69b6cc');
      ellipse(ctx, 0, -7, 5, 4, light);
      ellipse(ctx, 0, -10, 2, 6, '#e0fbff');
      break;
    case 'person': {
      const stride = reducedMotion ? 0 : Math.sin(item.stride) * (item.alert > 0 ? 4.5 : 2);
      const lean = !reducedMotion && item.alert > 0 ? Math.cos(item.heading) * 3 : 0;
      polygon([[-3, -8], [0, -8], [stride - 1, 0], [stride - 4, 0]], '#28273c');
      polygon([[0, -8], [3, -8], [4 - stride, -1], [1 - stride, -1]], '#30293c');
      rounded(ctx, lean - 4, -16, 8, 10, 2, base);
      rect(ctx, lean - 5 - stride * .42, -14, 3, 6, shade);
      rect(ctx, lean + 3 + stride * .42, -14, 3, 6, base);
      ellipse(ctx, lean, -19, 3.4, 3.8, '#f2bb9f');
      ellipse(ctx, lean - .3, -21, 3.2, 2.1, dark);
      break;
    }
    case 'cone':
      rounded(ctx, -5, -4, 10, 9, 2, '#ca795b');
      polygon([[-4, 1], [0, -11], [4, 1]], '#ffae70');
      rect(ctx, -2, -4, 4, 2, '#ffe7c7');
      break;
    case 'crate':
      rounded(ctx, -w / 2, -h / 2, w, h, 2, shade);
      rounded(ctx, -w / 2, -h / 2 - 4, w, h - 2, 2, base);
      rect(ctx, -3, -h / 2 - 4, 4, h - 2, light);
      break;
    case 'bin':
      rounded(ctx, -5, -8, 10, 13, 2, '#3f7674');
      rounded(ctx, -6, -9, 12, 6, 2, '#8bd4b4');
      break;
    case 'sign':
      rect(ctx, -1, -22, 2, 22, '#b8b5ba');
      rounded(ctx, -6, -26, 12, 11, 3, '#cf555d');
      rect(ctx, -4, -21, 8, 2, '#fff0ed');
      break;
  }
  ctx.restore();
}

function drawShadow(worldX, worldY, elevation, radiusX, radiusY) {
  const reach = 3 + elevation * sun.length;
  const [x, y] = project(worldX + sun.x * reach, worldY + sun.y * reach);
  ellipse(ctx, x, y, radiusX, radiusY, `rgba(16, 20, 28, ${sun.alpha.toFixed(3)})`);
}

function drawWake(boat, worldX, worldY) {
  if (boat.type !== 'boat' || boat.eaten) return;
  const back = Math.sin(boat.heading) > 0 ? -1 : 1;
  const stern = boat.width / 2;
  const length = boat.model === 'speedboat' ? 70 : 45;
  const spread = boat.height * .5;
  const points = [[-spread, length], [0, 0], [spread, length]].map(([side, along]) =>
    project(worldX + side * (along ? 1 + along / 40 : 1) , worldY + back * (stern + along)));
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  ctx.lineTo(points[1][0], points[1][1]);
  ctx.lineTo(points[2][0], points[2][1]);
  ctx.strokeStyle = '#e6f4f8aa';
  ctx.lineWidth = 1.6 * points[1][2];
  ctx.stroke();
  const [x, y, scale] = project(worldX, worldY);
  ellipse(ctx, x, y, boat.width * .55 * scale, boat.height * .55 * scale * sinPitch * 1.6, '#d8eef455');
}

function drawSilhouetteShadow(item, worldX, worldY, scale, shrink) {
  // The sprite's own outline, pushed away from the sun by the object's height or altitude.
  const altitude = item.altitude ?? 0;
  const reach = 2 + altitude * Math.max(.25, sun.length * 1.4) + item.elevation * shrink * sun.length * .55;
  const [x, y] = project(worldX + sun.x * reach, worldY + sun.y * reach);
  ctx.save();
  ctx.globalAlpha *= sun.alpha * 1.3;
  drawKenney(item, x, y, scale, 0, shadowAtlas);
  ctx.restore();
}

function drawTerrainPatch(block, dx, dy, width, height) {
  const [x, y] = project(block.x + dx, block.y + dy);
  const ratio = size.pixelRatio;
  const [a, b, c, d] = projection.basis;
  ctx.setTransform(a * ratio, b * ratio, c * ratio, d * ratio, x * ratio, y * ratio);
  ctx.drawImage(atlas, block.tile.x + dx, block.tile.y + dy, width, height, 0, 0, width, height);
}

function drawBridgeDecks(hole, holeRadius) {
  // Redraw bridge decks over passing boats, leaving the hole uncovered.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, size.width, size.height);
  ctx.ellipse(hole[0], hole[1], holeRadius + 4, (holeRadius + 4) * sinPitch, 0, 0, Math.PI * 2);
  ctx.clip('evenodd');
  for (const block of blocks.values()) {
    if (block.kind !== 'river' && block.kind !== 'rail-river') continue;
    drawTerrainPatch(block, 40, 0, 190, 37);
    drawTerrainPatch(block, 40, blockHeight - 37, 190, 37);
    if (block.kind === 'rail-river') drawTerrainPatch(block, 40, 62, 190, 104);
  }
  ctx.restore();
}

function drawWire(wire) {
  if (wire.pole.eaten) return;
  const a = project(wire.start, wire.y, wireHeight);
  const b = project(wire.end, wire.y, wireHeight);
  const sag = project(wire.x, wire.y, wireHeight - 2.5);
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.quadraticCurveTo(2 * sag[0] - (a[0] + b[0]) / 2, 2 * sag[1] - (a[1] + b[1]) / 2, b[0], b[1]);
  ctx.strokeStyle = '#2a2c30';
  ctx.lineWidth = Math.max(.8, .9 * a[2]);
  ctx.stroke();
}

function glow(worldX, worldY, z, radius, color, flatten = true) {
  const [x, y, scale] = project(worldX, worldY, z);
  const size = radius * scale;
  ctx.save();
  ctx.translate(x, y);
  if (flatten) ctx.scale(1, sinPitch);
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, size);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
  ellipse(ctx, 0, 0, size, size, gradient);
  ctx.restore();
}

function drawNightLights(visible) {
  const level = light.lamps;
  ctx.globalCompositeOperation = 'lighter';
  for (const block of blocks.values()) {
    if (!block.kind?.startsWith('runway')) continue;
    for (let dx = 15; dx < blockWidth; dx += 30) {
      for (const dy of [72, 157]) {
        glow(block.x + dx, block.y + dy, 0, 6, `rgba(255, 235, 170, ${(.85 * level).toFixed(3)})`, false);
      }
    }
  }
  for (const object of visible) {
    if (object.eaten || object.wire) continue;
    const { x, y, type } = object;
    if (type === 'lamp') {
      glow(x, y, 0, 58, `rgba(255, 186, 104, ${(.34 * level).toFixed(3)})`);
      glow(x, y, 30, 9, `rgba(255, 236, 190, ${(.9 * level).toFixed(3)})`, false);
    } else if (type === 'car' || (type === 'train' && (object.lead || object.rear))) {
      const cos = Math.cos(object.heading);
      const sin = Math.sin(object.heading);
      const nose = object.width / 2;
      if (object.rear) {
        glow(x + cos * nose, y + sin * nose, 8, 10, `rgba(255, 40, 40, ${(.7 * level).toFixed(3)})`);
        continue;
      }
      glow(x + cos * (nose + 26), y + sin * (nose + 26), 0, 30, `rgba(255, 244, 214, ${(.32 * level).toFixed(3)})`);
      glow(x + cos * nose, y + sin * nose, 6, 6, `rgba(255, 250, 230, ${(.9 * level).toFixed(3)})`, false);
      if (type === 'car') glow(x - cos * nose, y - sin * nose, 5, 6, `rgba(255, 50, 50, ${(.6 * level).toFixed(3)})`);
    } else if (type === 'aircraft' || type === 'boat') {
      const z = (object.altitude ?? 0) + object.elevation * .5;
      const blink = Math.sin(clockTime * 6 + object.x * .01) > .6 ? 1 : .25;
      if (type === 'boat') {
        glow(x, y, object.elevation, 7, `rgba(255, 250, 230, ${(.8 * level).toFixed(3)})`, false);
        continue;
      }
      const cos = Math.cos(object.heading);
      const sin = Math.sin(object.heading);
      const span = object.height * .48;
      glow(x - sin * span, y + cos * span, z, 7, `rgba(80, 255, 120, ${(.9 * level).toFixed(3)})`, false);
      glow(x + sin * span, y - cos * span, z, 7, `rgba(255, 60, 60, ${(.9 * level).toFixed(3)})`, false);
      glow(x, y, z + 6, 9, `rgba(255, 255, 255, ${(blink * level).toFixed(3)})`, false);
      if (!object.altitude || object.altitude < 40) {
        glow(x + cos * (object.width * .5 + 30), y + sin * (object.width * .5 + 30), 0, 34, `rgba(255, 244, 214, ${(.3 * level).toFixed(3)})`);
      }
    } else if (type === 'building' && object.model) {
      // Warm light spilling from ground-floor windows.
      glow(x, y + object.height * .5, 0, object.width * .55, `rgba(255, 200, 120, ${(.14 * level).toFixed(3)})`);
    }
  }
  ctx.globalCompositeOperation = 'source-over';
}

function drawHole(worldX, worldY, radius) {
  const [x, y, scale] = project(worldX, worldY);
  const screenRadius = radius * scale;
  const hot = frenzy > 0;
  const starving = !hot && hungry();
  const rimColor = hot ? '#ff8ad0' : starving && (reducedMotion || Math.sin(clockTime * 9) > -.3) ? '#ffad66' : '#a4f9d2';
  if (!reducedMotion) {
    const glow = 1.48 + pulse * .25 + (hot ? .12 * Math.sin(clockTime * 14) + .15 : 0);
    const aura = ctx.createRadialGradient(0, 0, screenRadius * .7, 0, 0, screenRadius * glow);
    aura.addColorStop(0, hot ? '#ff7ac6a0' : '#9fffd583');
    aura.addColorStop(1, hot ? '#ffd16600' : '#92ffcc00');
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, sinPitch);
    ellipse(ctx, 0, 0, screenRadius * glow, screenRadius * glow, aura);
    ctx.restore();
  }

  const rim = (r, color) => ellipse(ctx, x, y, r, r * sinPitch, color);
  rim(screenRadius + (2 + pulse * 3) * scale, rimColor);
  rim(screenRadius, '#211731');
  rim(screenRadius * .86, '#080612');
  if (!reducedMotion) {
    // Swirling vortex arms inside the hole.
    ctx.lineCap = 'round';
    for (let arm = 0; arm < 3; arm++) {
      for (const [depth, speed, alpha] of [[.66, 2.2, '55'], [.4, 3.4, '33']]) {
        const start = clockTime * speed * (hot ? 2 : 1) + arm * Math.PI * 2 / 3 + depth * 4;
        ctx.beginPath();
        ctx.ellipse(x, y, screenRadius * depth, screenRadius * depth * sinPitch, 0, start, start + 1.1);
        ctx.strokeStyle = rimColor + alpha;
        ctx.lineWidth = Math.max(1, screenRadius * .07);
        ctx.stroke();
      }
    }
  }
  ctx.beginPath();
  ctx.ellipse(x, y, screenRadius * .89, screenRadius * sinPitch * .89, 0, Math.PI * 1.04, Math.PI * 1.75);
  ctx.strokeStyle = '#ecfff3bb';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  return [x, y];
}

function drawGoldGlow(item) {
  const [x, y, scale] = project(item.x, item.y);
  const beat = reducedMotion ? .5 : .5 + .5 * Math.sin(clockTime * 6 + item.id);
  const radius = (item.fit + 8 + beat * 5) * scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, sinPitch);
  const glow = ctx.createRadialGradient(0, 0, radius * .2, 0, 0, radius);
  glow.addColorStop(0, '#ffd166cc');
  glow.addColorStop(1, '#ffd16600');
  ellipse(ctx, 0, 0, radius, radius, glow);
  ctx.restore();
}

function drawGoldMarker(item) {
  const bob = reducedMotion ? 0 : Math.sin(clockTime * 4 + item.id) * 4;
  const [x, y, scale] = project(item.x, item.y, item.elevation + 14 + bob);
  const size = 6 * Math.min(scale, 1.4);
  const spin = reducedMotion ? 1 : Math.abs(Math.cos(clockTime * 3 + item.id));
  polygon([[x, y - size * 1.4], [x + size * spin, y], [x, y + size * 1.4], [x - size * spin, y]], '#ffd166');
  polygon([[x, y - size * 1.4], [x + size * spin * .45, y], [x, y]], '#fff6d6');
}

function resize() {
  const bounds = canvas.getBoundingClientRect();
  size.width = Math.max(1, bounds.width);
  size.height = Math.max(1, bounds.height);
  const maxPixels = terrainRenderer ? 1_600_000 : 500_000;
  const pixelBudget = Math.sqrt(maxPixels / (size.width * size.height));
  size.pixelRatio = Math.min(window.devicePixelRatio || 1, 2, Math.max(.7, pixelBudget));
  canvas.width = Math.round(size.width * size.pixelRatio);
  canvas.height = Math.round(size.height * size.pixelRatio);
  terrainCanvas.width = canvas.width;
  terrainCanvas.height = canvas.height;
}

function positionTerrain() {
  const [left, top] = project(terrainBounds.x, terrainBounds.y);
  terrain.style.transform = `matrix(${[...projection.basis, left, top].join(',')})`;
}

function objectDepth(object) {
  if (object.wire) return object.x * sinYaw + object.y * cosYaw + 30;
  if (object.altitude > 6) return 1e7 + object.altitude;
  const angle = yaw + (object.type === 'car' ? object.heading : 0);
  const reach = (Math.abs(Math.sin(angle)) * object.width + Math.abs(Math.cos(angle)) * object.height) / 2;
  return object.x * sinYaw + object.y * cosYaw + reach + (object.depthBias ?? 0);
}

function coversHole(object, hole) {
  if (object.eaten || object.elevation < 28 || object.type === 'lamp' || object.altitude > 6 || !object.model || !kenneyAtlas.naturalWidth) return false;
  const [x, y, scale] = project(object.x, object.y);
  const [, , , , left, top, width, height] = kenneyFrames[object.model].frames[0];
  const u = (hole[0] - x) / scale - left;
  const v = (hole[1] - y) / scale - top;
  return u > 3 && u < width - 3 && v > 3 && v < height - 3;
}

function render() {
  const { width, height, pixelRatio } = size;
  const intro = state === 'ready';
  const portrait = width <= 680;
  const scale = intro ? clamp(Math.max(width / 830, height / 480), .98, 1.75) : camera.scale;
  const focusX = intro ? spawn.x + 8 : camera.x;
  const focusY = intro ? spawn.y - 9 : camera.y;
  Object.assign(projection, {
    x: focusX,
    y: focusY,
    anchorX: width * (intro && !portrait ? .73 : .5) + (Math.random() - .5) * 2 * shake,
    anchorY: height * (intro ? (portrait ? .32 : .61) : reducedMotion ? .56 : .62) + (Math.random() - .5) * 2 * shake,
    scale,
    basis: [cosYaw * scale, sinYaw * sinPitch * scale, -sinYaw * scale, cosYaw * sinPitch * scale],
  });
  streamWorld(width, height);
  updateLighting();
  updateTrains();
  updateCraft();

  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  if (terrainRenderer) {
    terrainRenderer.draw(projection, terrainBounds, size, light);
  } else {
    positionTerrain();
    terrain.style.filter = `brightness(${(1 - light.amount * .9).toFixed(3)})`;
  }
  const hole = intro ? drawHole(focusX, focusY, 56) : drawHole(player.x, player.y, player.radius);
  const holeRadius = (intro ? 56 : player.radius) * projection.scale;
  const sailing = boats.filter((boat) => {
    const point = project(boat.x, boat.y);
    return point[0] > -150 && point[0] < width + 150 && point[1] > -150 && point[1] < height + 150;
  }).sort((a, b) => a.y - b.y);
  for (const boat of sailing) {
    const gold = boat.golden && !boat.eaten && !intro;
    if (gold) drawGoldGlow(boat);
    drawObject(boat, elapsed);
    if (gold) drawGoldMarker(boat);
  }
  drawBridgeDecks(hole, holeRadius);

  const visible = [];
  for (const object of [...objects, ...railCars, ...planes, ...wires]) {
    if (object.eaten && (reducedMotion || elapsed - object.eatenAt >= .27)) continue;
    if (intro && Math.hypot(object.x - focusX, object.y - focusY) < 60) continue;
    const point = project(object.x, object.y);
    // Zoomed far out, clutter only a few pixels wide is skipped. It can still be swallowed.
    if (object.fit * point[2] < 3.4 && !object.golden && !object.eaten && !object.wire) continue;
    const pad = (object.elevation + (object.altitude ?? 0) * 1.6 + object.fit + 12) * point[2];
    if (point[0] < -pad || point[0] > width + pad || point[1] < -pad || point[1] > height + pad) continue;
    object.viewDepth = objectDepth(object);
    visible.push(object);
  }
  visible.sort((a, b) => a.viewDepth - b.viewDepth);
  const golden = [];
  for (const object of visible) {
    if (object.wire) {
      drawWire(object);
      continue;
    }
    const gold = object.golden && !object.eaten && !intro;
    if (gold) {
      drawGoldGlow(object);
      golden.push(object);
    }
    drawObject(object, elapsed);
    if (gold) drawGoldMarker(object);
  }

  if (light.amount > .004) {
    // Tint everything drawn so far to match the terrain shader's time-of-day color.
    ctx.globalCompositeOperation = 'source-atop';
    rect(ctx, 0, 0, width, height, `rgba(${light.r | 0}, ${light.g | 0}, ${light.b | 0}, ${light.amount.toFixed(3)})`);
    ctx.globalCompositeOperation = 'source-over';
    if (light.amount > .2) golden.forEach(drawGoldMarker);
  }
  if (light.lamps > .02) drawNightLights([...visible, ...sailing]);
  if (light.amount > .2) {
    ctx.beginPath();
    ctx.ellipse(hole[0], hole[1], holeRadius, holeRadius * sinPitch, 0, 0, Math.PI * 2);
    ctx.strokeStyle = frenzy > 0 ? '#ff8ad0' : '#a4f9d2';
    ctx.globalAlpha = light.amount;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  for (const particle of particles) {
    const point = project(player.x + Math.cos(particle.angle) * particle.distance,
      player.y + Math.sin(particle.angle) * particle.distance, particle.z * particle.distance / particle.start);
    const dot = particle.size * point[2];
    ctx.globalAlpha = clamp(particle.distance / 12, 0, 1);
    rect(ctx, point[0] - dot / 2, point[1] - dot / 2, dot, dot, particle.color);
  }
  ctx.globalAlpha = 1;

  for (const ring of rings) {
    const age = (elapsed - ring.time) / .7;
    const [x, y, ringScale] = project(player.x, player.y);
    const radius = player.radius * ringScale * (1 + age * 1.6);
    ctx.beginPath();
    ctx.ellipse(x, y, radius, radius * sinPitch, 0, 0, Math.PI * 2);
    ctx.globalAlpha = 1 - age;
    ctx.lineWidth = 6 * (1 - age) + 1;
    ctx.strokeStyle = ring.color;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  if (!intro && visible.some((object) => coversHole(object, hole))) {
    // Mark the center when an opaque sprite covers the hole.
    ellipse(ctx, hole[0], hole[1], 7, 5, '#141122');
    ctx.beginPath();
    ctx.ellipse(hole[0], hole[1], 7, 5, 0, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#a4f9d2';
    ctx.stroke();
  }

  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  for (const effect of effects) {
    const age = elapsed - effect.time;
    const point = project(effect.x, effect.y, 14 + age * 55);
    const pop = 1 + Math.max(0, .12 - age) * 5;
    ctx.font = `900 ${Math.round(effect.size * pop)}px system-ui, sans-serif`;
    ctx.globalAlpha = clamp(1 - (age - .5) / .4, 0, 1);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#140d22';
    ctx.strokeText(effect.label, point[0], point[1]);
    ctx.fillStyle = effect.color;
    ctx.fillText(effect.label, point[0], point[1]);
  }
  ctx.globalAlpha = 1;

  if (flash.alpha > .01) {
    ctx.globalAlpha = flash.alpha;
    rect(ctx, 0, 0, width, height, flash.color);
    ctx.globalAlpha = 1;
  }

  if (intro && !portrait) {
    const fade = ctx.createLinearGradient(0, 0, 0, height);
    fade.addColorStop(0, '#21152f55');
    fade.addColorStop(.52, '#21152f00');
    fade.addColorStop(1, '#21152f88');
    rect(ctx, 0, 0, width, height, fade);
  }
}

function placeName() {
  if (airportAt(Math.floor(player.x / blockWidth), Math.floor(player.y / blockHeight))) return 'City Airport';
  if (isRailRow(Math.floor(player.y / blockHeight))) return 'Central Line';
  if (isRiverColumn(Math.floor(player.x / blockWidth))) return 'Riverside';
  return districts[districtAt(player.x, player.y)].name;
}

function updateHud() {
  const seconds = Math.ceil(remaining);
  const labels = {
    score: formatNumber(player.score),
    level: `LEVEL ${player.level + 1}`,
    timer: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
    location: `${placeName()} · ${clockLabel()}`,
  };
  for (const [id, value] of Object.entries(labels)) {
    if (ui[id].textContent !== value) ui[id].textContent = value;
  }
  const current = levelAt(player.level).score;
  const next = levelAt(player.level + 1).score;
  const progress = Math.fround((player.score - current) / (next - current));
  if (ui.growth.value !== progress) ui.growth.value = progress;
  const showHunger = hunger.vigor < .995;
  if (ui.hunger.hidden === showHunger) ui.hunger.hidden = !showHunger;
  if (showHunger) {
    ui['hunger-bar'].style.transform = `scaleX(${((hunger.vigor - minVigor) / (1 - minVigor)).toFixed(3)})`;
    ui.hunger.toggleAttribute('data-draining', hungry());
  }
  const upcoming = nextUnlock(player.level);
  const hint = upcoming ? `Next: ${upcoming.names} · LV ${upcoming.level + 1}` : 'Max power';
  if (ui['next-unlock'].textContent !== hint) ui['next-unlock'].textContent = hint;

  const showCombo = combo.count >= 2 || frenzy > 0;
  if (ui.combo.hidden === showCombo) ui.combo.hidden = !showCombo;
  if (showCombo) {
    const multiplier = `×${pointMultiplier()}`;
    if (ui['combo-mult'].textContent !== multiplier) {
      ui['combo-mult'].textContent = multiplier;
      restartAnimation(ui['combo-mult']);
    }
    const label = frenzy > 0 ? `Frenzy · ${formatNumber(combo.count)} combo` : `${formatNumber(combo.count)} combo`;
    if (ui['combo-count'].textContent !== label) ui['combo-count'].textContent = label;
    const fill = frenzy > 0 ? frenzy / frenzyLength : combo.timer / comboWindow();
    ui['combo-bar'].style.transform = `scaleX(${clamp(fill, 0, 1).toFixed(3)})`;
  }
}

function restartAnimation(element, className) {
  if (className) element.classList.remove(className);
  else element.style.animation = 'none';
  void element.offsetWidth;
  if (className) element.classList.add(className);
  else element.style.animation = '';
}

function comboWindow() {
  return 1.6 + Math.min(player.level, 8) * .05;
}

function pointMultiplier() {
  return Math.min(maxComboMultiplier, 1 + Math.floor(combo.count / comboStep)) * (frenzy > 0 ? frenzyBonus : 1);
}

function unlockLevel(fit) {
  let level = 0;
  while (levelAt(level).radius * .98 < fit && level < 40) level++;
  return level;
}

function nextUnlock(level) {
  const reach = levelAt(level).radius * .98;
  const next = unlocks.find(([, fit]) => fit > reach);
  if (!next) return null;
  const target = unlockLevel(next[1]);
  const names = unlocks.filter(([, fit]) => fit > reach && unlockLevel(fit) === target).map(([name]) => name);
  return { names: names.join(' + '), level: target };
}

function showCallout(title, detail, tone, priority = 1) {
  if (clockTime < callout.until && priority < callout.priority) return;
  callout = { until: clockTime + 1.1, priority };
  ui['callout-title'].textContent = title;
  ui['callout-detail'].textContent = detail;
  ui.callout.dataset.tone = tone;
  restartAnimation(ui.callout, 'show');
}

function setState(next) {
  state = next;
  arena.dataset.state = next;
  keys.clear();
  pointer = null;
  previousTime = null;
  ui.intro.hidden = next !== 'ready';
  ui.hud.hidden = next === 'ready';
  ui.location.hidden = next === 'ready';
  ui.hud.inert = next !== 'playing';
  ui.dialog.hidden = next !== 'paused' && next !== 'finished';
  if (next !== 'playing') {
    ui.callout.classList.remove('show');
    if (next === 'ready') {
      arena.removeAttribute('data-urgent');
      arena.removeAttribute('data-frenzy');
    }
  }
}

function startGame(nextMode) {
  mode = nextMode;
  Object.assign(player, { ...spawn, radius: levelAt(0).radius, level: 0, score: 0, eaten: 0 });
  Object.assign(hunger, { vigor: 1, idle: 0, warned: false });
  Object.assign(camera, spawn, { velocityX: 0, velocityY: 0, scale: cameraScaleFor(levelAt(0).radius) });
  remaining = duration;
  elapsed = 0;
  effects = [];
  particles = [];
  rings = [];
  Object.assign(combo, { count: 0, timer: 0, best: 0, frenzyNext: frenzyThreshold });
  frenzy = 0;
  shake = 0;
  pulse = 0;
  flash.alpha = 0;
  golds = 0;
  lastTick = null;
  arena.removeAttribute('data-urgent');
  arena.removeAttribute('data-frenzy');
  sound.init();
  resetWorld();
  setState('playing');
  window.leaderboard?.startRun(mode);
  ui.clock.hidden = mode === 'timeless';
  updateHud();
  render();
  ui.pause.focus({ preventScroll: true });
  ui.announcement.textContent = mode === 'timeless' ? 'Timeless mode started.' : '90-second timed mode started.';
}

function pauseGame() {
  if (state !== 'playing') return;
  setState('paused');
  window.leaderboard?.offer(null);
  ui['dialog-rank'].hidden = true;
  ui['dialog-stats'].hidden = true;
  ui['dialog-title'].textContent = 'Game paused';
  ui['dialog-detail'].textContent = mode === 'timeless' ? 'Timeless mode' : `${ui.timer.textContent} remaining`;
  ui.continue.textContent = 'Resume';
  ui.continue.focus();
}

function resumeGame() {
  setState('playing');
  ui.pause.focus({ preventScroll: true });
}

function finishGame() {
  setState('finished');
  const newBest = mode === 'timed' && player.score > best;
  if (newBest) {
    best = player.score;
    ui.best.textContent = formatNumber(best);
    try {
      localStorage.setItem('devour-district-best', String(best));
    } catch {
      // Keep the record in memory for this visit.
    }
  }
  sound.end();
  arena.removeAttribute('data-urgent');
  arena.removeAttribute('data-frenzy');
  const rank = ranks.filter(([score]) => player.score >= score).at(-1)[1];
  ui['dialog-title'].textContent = 'Time’s up!';
  ui['dialog-rank'].textContent = `You became a ${rank}`;
  ui['dialog-rank'].hidden = false;
  ui['dialog-detail'].replaceChildren(`${formatNumber(player.score)} points`);
  if (newBest) {
    const badge = document.createElement('span');
    badge.className = 'new-best';
    badge.textContent = 'NEW BEST';
    ui['dialog-detail'].append(badge);
  } else if (best > 0) {
    ui['dialog-detail'].append(` · ${formatNumber(best - player.score)} short of your best`);
  }
  ui['dialog-stats'].replaceChildren(...[
    ['OBJECTS', player.eaten], ['LEVEL', player.level + 1], ['BEST COMBO', combo.best], ['GOLD', golds],
  ].map(([label, value]) => {
    const item = document.createElement('div');
    const term = document.createElement('dt');
    const detail = document.createElement('dd');
    term.textContent = label;
    detail.textContent = formatNumber(value);
    item.append(term, detail);
    return item;
  }));
  ui['dialog-stats'].hidden = false;
  ui.continue.textContent = 'Play again';
  window.leaderboard?.offer({ score: player.score, level: player.level + 1, eaten: player.eaten, bestCombo: combo.best });
  ui.continue.focus();
}

function followPlayer(delta) {
  // Critically damped tracking keeps camera velocity continuous on reversals and stops.
  const frequency = 11;
  const decay = Math.exp(-frequency * delta);
  const offsetX = camera.x - player.x;
  const offsetY = camera.y - player.y;
  const stepX = camera.velocityX + frequency * offsetX;
  const stepY = camera.velocityY + frequency * offsetY;
  camera.x = player.x + (offsetX + stepX * delta) * decay;
  camera.y = player.y + (offsetY + stepY * delta) * decay;
  camera.velocityX = (camera.velocityX - frequency * stepX * delta) * decay;
  camera.velocityY = (camera.velocityY - frequency * stepY * delta) * decay;

  // Reduced motion steps the zoom once per level instead of animating it.
  const targetScale = cameraScaleFor(levelAt(player.level).radius * (frenzy > 0 && !reducedMotion ? frenzyGrowth : 1));
  if (reducedMotion) camera.scale = targetScale;
  else camera.scale *= (targetScale / camera.scale) ** (1 - Math.exp(-2.4 * delta));
}

function update(delta, clockDelta = delta) {
  elapsed += delta;
  if (mode === 'timed') {
    remaining = Math.max(0, remaining - clockDelta);
    if (remaining === 0) {
      updateHud();
      finishGame();
      return;
    }
  }

  let x = 0;
  let y = 0;
  for (const key of keys) {
    x += directions[key][0];
    y += directions[key][1];
  }
  x = clamp(x, -1, 1);
  y = clamp(y, -1, 1);
  if (pointer) {
    x = (pointer.x - pointer.originX) / 45;
    y = (pointer.y - pointer.originY) / 45;
    if (Math.hypot(x, y) < .1) x = y = 0;
  }
  const magnitude = Math.max(1, Math.hypot(x, y));
  const speed = Math.max(172, 226 - sizeTier(player.level) * 9) * (frenzy > 0 ? 1.15 : 1);
  // Input stays screen-relative even though the street grid is rotated.
  const moveX = (x * cosYaw + y * sinYaw) / magnitude;
  const moveY = (y * cosYaw - x * sinYaw) / magnitude;
  player.x += moveX * speed * delta;
  player.y += moveY * speed * delta;
  updateTraffic(delta);
  effects = effects.filter((effect) => elapsed - effect.time < .9);
  rings = rings.filter((ring) => elapsed - ring.time < .7);
  updateParticles(delta);
  updateTension(delta);
  for (const object of [...objects, ...railCars, ...boats, ...planes]) {
    if (object.eaten || object.fit > player.radius * .98 || object.altitude > 6) continue;
    if (Math.abs(player.x - object.x) > player.radius || Math.abs(player.y - object.y) > player.radius) continue;
    const distance = Math.hypot(player.x - object.x, player.y - object.y);
    if (distance > player.radius - object.fit * .46) continue;
    eatObject(object);
  }
  updateHunger(delta);
  const targetRadius = levelAt(player.level).radius * hunger.vigor * (frenzy > 0 ? frenzyGrowth : 1);
  player.radius += (targetRadius - player.radius) * (1 - Math.exp(-10 * delta));
  followPlayer(delta);
  updateHud();
}

function eatObject(object) {
  Object.assign(object, { eaten: true, eatenAt: elapsed, sinkX: player.x, sinkY: player.y });
  if (!swallowed.has(object.key)) swallowed.set(object.key, new Set());
  swallowed.get(object.key).add(object.id);
  player.eaten++;
  const levelRadius = levelAt(player.level).radius;
  const scrap = object.fit < levelRadius * scrapSize && !object.golden;
  if (!scrap) {
    combo.count++;
    combo.timer = comboWindow();
  }
  hunger.idle = 0;
  hunger.vigor = Math.min(1, hunger.vigor + (scrap ? .02 : .05) + object.fit * .004);
  if (hunger.vigor > .97) hunger.warned = false;
  combo.best = Math.max(combo.best, combo.count);
  const multiplier = pointMultiplier();
  const worth = object.points * clamp(object.fit / (levelRadius * fullPointsSize), .25, 1);
  const points = Math.max(1, Math.round((object.golden ? worth * 3 + 5 : worth) * multiplier));
  player.score += points;
  pulse = 1;
  sound.gulp(object.fit, combo.count);
  restartAnimation(ui['score-stat'], 'bump');

  if (!reducedMotion) {
    effects.push({
      x: object.x, y: object.y, time: elapsed, label: `+${formatNumber(points)}`,
      size: clamp(16 + points / 3, 16, 38),
      color: object.golden ? '#ffd166' : multiplier > 1 ? (frenzy > 0 ? '#ffb3e1' : '#e2d4ff') : '#d9ffec',
    });
    spawnParticles(object);
    if (object.fit > 24) shake = Math.max(shake, Math.min(13, object.fit / 6));
  }

  if (object.golden) {
    golds++;
    sound.gold();
    if (mode === 'timed') {
      remaining += 2;
      restartAnimation(ui.clock, 'gain');
      if (!reducedMotion) effects.push({ x: object.x, y: object.y - 24, time: elapsed, label: '+2s', size: 24, color: '#ffd166' });
    }
    if (!reducedMotion) flash = { alpha: .22, color: '#ffd166' };
    showCallout('GOLD!', mode === 'timed' ? 'Triple points · +2 seconds' : 'Triple points', 'gold', 2);
    ui.announcement.textContent = mode === 'timed' ? 'Gold bonus. Plus 2 seconds.' : 'Gold bonus.';
  }

  if (!scrap && combo.count >= combo.frenzyNext && frenzy <= 0) {
    frenzy = frenzyLength;
    combo.frenzyNext = combo.count + frenzyRepeat;
    arena.setAttribute('data-frenzy', '');
    sound.frenzy();
    if (!reducedMotion) {
      flash = { alpha: .28, color: '#ff7ac6' };
      rings.push({ time: elapsed, color: '#ff8ad0' });
    }
    showCallout('FRENZY!', '1.5× points · Bigger hole', 'frenzy', 3);
    ui.announcement.textContent = `Frenzy. One and a half times the points and a bigger hole for ${frenzyLength} seconds.`;
  } else if (!scrap && combo.count % comboStep === 0) {
    const step = Math.min(comboWords.length - 1, combo.count / comboStep - 1);
    sound.milestone(step);
    showCallout(comboWords[step], `${formatNumber(combo.count)} combo · ×${pointMultiplier()}`, 'combo', 1);
  }

  const oldLevel = player.level;
  while (levelAt(player.level + 1).score <= player.score) player.level++;
  if (player.level !== oldLevel) levelUp(oldLevel);
}

function levelUp(oldLevel) {
  const before = levelAt(oldLevel).radius * .98;
  const after = levelAt(player.level).radius * .98;
  const grew = after > before;
  const unlocked = unlocks.filter(([, fit]) => fit > before && fit <= after).map(([name]) => name);
  let growthLevel = player.level + 1;
  while (levelAt(growthLevel).radius <= levelAt(player.level).radius) growthLevel++;
  const detail = !grew ? `Hole grows at level ${growthLevel + 1}`
    : unlocked.length ? `${unlocked.join(' + ')} unlocked!` : 'Your hole grew larger';
  sound.levelUp();
  if (!reducedMotion) {
    // Only levels that grow the hole get the full shake and rings.
    flash = { alpha: grew ? .35 : .18, color: '#a4f9d2' };
    if (grew) {
      shake = Math.max(shake, 10);
      rings.push({ time: elapsed, color: '#a4f9d2' }, { time: elapsed + .12, color: '#ffffff' });
    }
  }
  showCallout(`LEVEL ${player.level + 1}`, detail, 'level', 4);
  ui.announcement.textContent = `Level ${player.level + 1}. ${detail}.`;
}

function spawnParticles(object) {
  const count = Math.round(clamp(object.fit / 2.5, 4, 18));
  const palette = object.golden ? ['#ffd166', '#fff3c4'] : [object.palette[0], object.palette[3], '#ffffff'];
  for (let index = 0; index < count; index++) {
    const angle = Math.atan2(object.y - player.y, object.x - player.x) + (Math.random() - .5) * 1.6;
    const start = Math.max(8, Math.hypot(object.x - player.x, object.y - player.y) + object.fit * (.4 + Math.random() * .8));
    particles.push({
      angle, start, distance: start, z: Math.random() * (object.elevation + 6),
      spin: (2.5 + Math.random() * 3) * (Math.random() < .5 ? -1 : 1),
      size: 2 + Math.random() * 3.5, color: palette[index % palette.length],
    });
  }
  if (particles.length > 400) particles.splice(0, particles.length - 400);
}

function updateParticles(delta) {
  for (const particle of particles) {
    particle.angle += particle.spin * delta * (1 + 20 / (particle.distance + 6));
    particle.distance -= (45 + particle.distance * 3.2) * delta;
  }
  particles = particles.filter((particle) => particle.distance > 2);
  shake *= Math.exp(-9 * delta);
  if (shake < .2) shake = 0;
  flash.alpha *= Math.exp(-5 * delta);
  pulse *= Math.exp(-7 * delta);
}

function hungry() {
  return state === 'playing' && frenzy <= 0 && hunger.idle > hungerGrace && hunger.vigor > minVigor;
}

function updateHunger(delta) {
  hunger.idle += delta;
  if (!hungry()) return;
  if (!hunger.warned) {
    hunger.warned = true;
    sound.deflate();
    showCallout('HUNGRY!', 'Eat to stop shrinking', 'hunger', 2);
    ui.announcement.textContent = 'Hungry. The hole is shrinking. Eat something to stop it.';
  }
  hunger.vigor = Math.max(minVigor, hunger.vigor - hungerDrain * delta);
}

function updateTension(delta) {
  if (combo.count > 0) {
    combo.timer -= delta;
    if (combo.timer <= 0) {
      combo.count = 0;
      combo.frenzyNext = frenzyThreshold;
    }
  }
  if (frenzy > 0) {
    frenzy = Math.max(0, frenzy - delta);
    if (frenzy === 0) arena.removeAttribute('data-frenzy');
  }
  if (mode === 'timed') {
    const urgent = remaining <= 10;
    if (urgent !== arena.hasAttribute('data-urgent')) arena.toggleAttribute('data-urgent', urgent);
    const second = Math.ceil(remaining);
    if (urgent && second !== lastTick) {
      lastTick = second;
      sound.tick(second <= 3);
    }
  }
}

function frame(time) {
  clockTime = time / 1000;
  if (state === 'playing' && previousTime !== null) {
    const wallTime = (time - previousTime) / 1000;
    update(Math.min(wallTime, .05), wallTime);
    render();
  } else if (state === 'ready' && !reducedMotion) {
    render();
  }
  previousTime = time;
  requestAnimationFrame(frame);
}

window.addEventListener('keydown', (event) => {
  // Typing a leaderboard name must not move the hole or restart the game.
  if (event.target instanceof HTMLInputElement && event.target.type !== 'checkbox') return;
  if (event.code === 'KeyR' && state === 'finished' && !event.repeat) {
    startGame(mode);
    return;
  }
  if (event.code === 'Escape') {
    if (state === 'playing') pauseGame();
    else if (state === 'paused' && !event.repeat) resumeGame();
  }
  if (state === 'playing' && Object.hasOwn(directions, event.code)) {
    event.preventDefault();
    keys.add(event.code);
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', pauseGame);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseGame();
});

canvas.addEventListener('pointerdown', (event) => {
  if (state !== 'playing' || pointer || event.button !== 0) return;
  canvas.setPointerCapture(event.pointerId);
  pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, originX: event.clientX, originY: event.clientY };
});
canvas.addEventListener('pointermove', (event) => {
  if (!pointer || pointer.id !== event.pointerId) return;
  pointer.x = event.clientX;
  pointer.y = event.clientY;
  const distance = Math.hypot(pointer.x - pointer.originX, pointer.y - pointer.originY);
  if (distance > 58) {
    pointer.originX = pointer.x - (pointer.x - pointer.originX) * 58 / distance;
    pointer.originY = pointer.y - (pointer.y - pointer.originY) * 58 / distance;
  }
});
for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(eventName, (event) => {
    if (pointer?.id === event.pointerId) pointer = null;
  });
}

ui.start.addEventListener('click', () => startGame('timed'));
ui.explore.addEventListener('click', () => startGame('timeless'));
ui['reduce-motion'].addEventListener('change', () => {
  motionOverride = String(ui['reduce-motion'].checked);
  try {
    localStorage.setItem(motionStorageKey, motionOverride);
  } catch {
    // Keep the choice for this visit.
  }
  syncMotionPreference();
  render();
});
motionPreference.addEventListener('change', () => {
  if (motionOverride !== null) return;
  syncMotionPreference();
  render();
});
ui.pause.addEventListener('click', pauseGame);
ui.sound.addEventListener('click', () => {
  sound.setMuted(!sound.muted);
  sound.init();
  syncSoundButton();
  try {
    localStorage.setItem('devour-district-muted', String(sound.muted));
  } catch {
    // Keep the choice for this visit.
  }
});
ui.continue.addEventListener('click', () => {
  if (state === 'paused') resumeGame();
  else if (state === 'finished') startGame(mode);
});
ui.menu.addEventListener('click', () => {
  setState('ready');
  effects = [];
  elapsed = 0;
  resetWorld();
  render();
  (mode === 'timed' ? ui.start : ui.explore).focus({ preventScroll: true });
});

terrainCanvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  terrainRenderer = null;
  terrainCanvas.hidden = true;
  showFallbackTerrain();
  terrainBounds = null;
  resize();
  render();
});
terrainCanvas.addEventListener('webglcontextrestored', () => {
  initTerrainRenderer();
  resize();
  render();
});
prepareTerrain();
resize();
render();
kenneyAtlas.addEventListener('load', () => {
  // A black silhouette copy of the atlas draws the shadows of planes in flight.
  shadowAtlas.width = kenneyAtlas.naturalWidth;
  shadowAtlas.height = kenneyAtlas.naturalHeight;
  const silhouette = shadowAtlas.getContext('2d');
  silhouette.drawImage(kenneyAtlas, 0, 0);
  silhouette.globalCompositeOperation = 'source-in';
  rect(silhouette, 0, 0, shadowAtlas.width, shadowAtlas.height, '#10141c');
  if (state !== 'playing') render();
});
kenneyAtlas.src = 'assets/kenney.webp';
// After an automatic update from the end screen (pwa.js), the next game starts by itself.
try {
  const autostart = sessionStorage.getItem('devour-district-autostart');
  sessionStorage.removeItem('devour-district-autostart');
  if (autostart === 'timed' || autostart === 'timeless') {
    startGame(autostart);
    // Browsers only allow sound after a tap or key press.
    for (const eventName of ['pointerdown', 'keydown']) window.addEventListener(eventName, () => sound.init(), { once: true });
  }
} catch {
  // Without session storage the player starts from the menu.
}
new ResizeObserver(() => {
  resize();
  render();
}).observe(canvas);
requestAnimationFrame(frame);
