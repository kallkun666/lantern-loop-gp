// track.js — the Lantern Loop circuit: a closed spline around a lantern lake,
// pre-rendered once to an offscreen canvas so the race itself stays cheap.
// World units are pixels; the world is 2800 x 2100 and the camera shows a window.

export const WORLD = { w: 2800, h: 2100 };
export const ROAD_HALF = 86;

// Control points of the racing loop (clockwise from the start straight).
const CONTROL = [
  [700, 1650], [1250, 1720], [1850, 1680], [2280, 1450], [2380, 1080],
  [2150, 760], [2320, 430], [2050, 240], [1600, 330], [1250, 210],
  [880, 300], [560, 520], [700, 860], [470, 1120], [480, 1460],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Sample the spline densely; every sample knows its tangent and normal.
export function buildSamples(perSegment = 56) {
  const samples = [];
  const n = CONTROL.length;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < perSegment; j++) {
      const [x, y] = catmullRom(p0, p1, p2, p3, j / perSegment);
      samples.push({ x, y, tx: 0, ty: 0, nx: 0, ny: 0 });
    }
  }
  for (let i = 0; i < samples.length; i++) {
    const a = samples[(i - 1 + samples.length) % samples.length];
    const b = samples[(i + 1) % samples.length];
    let dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    samples[i].tx = dx; samples[i].ty = dy;
    samples[i].nx = -dy; samples[i].ny = dx;
  }
  return samples;
}

export const SAMPLES = buildSamples();
export const LAP_SAMPLES = SAMPLES.length;

// Nearest sample to a point, searching near a hint index first (karts move
// smoothly, so the hint is almost always right) and falling back to a scan.
export function nearestSample(x, y, hint = -1) {
  let best = 0, bestD = Infinity;
  const consider = (i) => {
    const s = SAMPLES[i];
    const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (d < bestD) { bestD = d; best = i; }
  };
  if (hint >= 0) {
    for (let k = -70; k <= 70; k++) consider((hint + k + LAP_SAMPLES) % LAP_SAMPLES);
    if (bestD < 260 * 260) return { index: best, dist: Math.sqrt(bestD) };
  }
  for (let i = 0; i < LAP_SAMPLES; i += 2) consider(i);
  for (let k = -3; k <= 3; k++) consider((best + k + LAP_SAMPLES) % LAP_SAMPLES);
  return { index: best, dist: Math.sqrt(bestD) };
}

export function pointAt(index, lateral = 0) {
  const i = Math.floor(index);
  const s = SAMPLES[((i % LAP_SAMPLES) + LAP_SAMPLES) % LAP_SAMPLES];
  return { x: s.x + s.nx * lateral, y: s.y + s.ny * lateral, angle: Math.atan2(s.ty, s.tx), sample: s };
}

// The start/finish line sits on the southern straight.
export const START_INDEX = 28;

// Item-box rows and boost pads, placed by sample index.
export const ITEM_ROWS = [120, 300, 470, 640, 735].map((index) => ({
  index, laterals: [-48, 0, 48],
}));
export const BOOST_PADS = [205, 395, 560, 715].map((index) => ({ index, lateral: index % 2 ? -34 : 34 }));

// A dirt shortcut cuts the north-west hairpin across the meadow.
export const SHORTCUT = { from: 505, to: 575 };

// Deterministic pseudo-random for scenery (same festival every load).
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function ribbon(ctx, halfWidth, fill) {
  ctx.beginPath();
  for (let i = 0; i <= LAP_SAMPLES; i++) {
    const s = SAMPLES[i % LAP_SAMPLES];
    const x = s.x + s.nx * halfWidth, y = s.y + s.ny * halfWidth;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  for (let i = LAP_SAMPLES; i >= 0; i--) {
    const s = SAMPLES[i % LAP_SAMPLES];
    ctx.lineTo(s.x - s.nx * halfWidth, s.y - s.ny * halfWidth);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawKerbs(ctx) {
  for (let i = 0; i < LAP_SAMPLES; i += 7) {
    const s = SAMPLES[i];
    ctx.fillStyle = (i / 7) % 2 < 1 ? '#e8452c' : '#fff4e0';
    for (const side of [1, -1]) {
      ctx.save();
      ctx.translate(s.x + s.nx * side * (ROAD_HALF + 7), s.y + s.ny * side * (ROAD_HALF + 7));
      ctx.rotate(Math.atan2(s.ty, s.tx));
      ctx.fillRect(-16, -8, 32, 16);
      ctx.restore();
    }
  }
}

function drawTree(ctx, x, y, r, rand) {
  ctx.fillStyle = 'rgba(20,40,30,.35)';
  ctx.beginPath(); ctx.ellipse(x + 8, y + 10, r, r * 0.8, 0, 0, 7); ctx.fill();
  const greens = ['#1e5c46', '#26704f', '#2f8557', '#3a9a63'];
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = greens[Math.floor(rand() * greens.length)];
    ctx.beginPath();
    ctx.arc(x + (rand() - 0.5) * r, y + (rand() - 0.5) * r * 0.8, r * (0.55 + rand() * 0.3), 0, 7);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,214,120,.9)';
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.arc(x + (rand() - 0.5) * r * 1.4, y + (rand() - 0.5) * r, 3.2, 0, 7);
    ctx.fill();
  }
}

function drawLanternPost(ctx, x, y, hue) {
  ctx.strokeStyle = '#3a2a1e'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(x, y + 16); ctx.lineTo(x, y - 26); ctx.stroke();
  const glow = ctx.createRadialGradient(x, y - 34, 2, x, y - 34, 44);
  glow.addColorStop(0, 'rgba(255,190,90,.85)');
  glow.addColorStop(1, 'rgba(255,150,60,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y - 34, 44, 0, 7); ctx.fill();
  ctx.fillStyle = hue;
  ctx.beginPath(); ctx.ellipse(x, y - 34, 13, 17, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(120,40,20,.55)'; ctx.lineWidth = 2;
  for (const dx of [-7, 0, 7]) {
    ctx.beginPath(); ctx.moveTo(x + dx, y - 49); ctx.lineTo(x + dx, y - 19); ctx.stroke();
  }
  ctx.fillStyle = '#ffd98a'; ctx.fillRect(x - 6, y - 53, 12, 5); ctx.fillRect(x - 6, y - 20, 12, 5);
}

function drawTent(ctx, x, y, color, rand) {
  ctx.fillStyle = 'rgba(20,20,50,.3)';
  ctx.beginPath(); ctx.ellipse(x + 10, y + 34, 74, 18, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#f3e5cf'; ctx.fillRect(x - 62, y - 6, 124, 42);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? '#fff7e6' : color;
    ctx.beginPath();
    ctx.moveTo(x - 70 + i * 24, y - 4);
    ctx.lineTo(x - 58 + i * 24, y - 52);
    ctx.lineTo(x - 46 + i * 24, y - 4);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#5a3a22'; ctx.fillRect(x - 62, y + 30, 124, 8);
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = ['#ffb347', '#ff6b81', '#7ee8fa', '#c3f584'][Math.floor(rand() * 4)];
    ctx.beginPath(); ctx.arc(x - 54 + i * 18, y + 16 + Math.sin(i * 1.7) * 4, 5, 0, 7); ctx.fill();
  }
}

// Paint the whole festival circuit once; the race blits a window of it.
export function prerenderTrack() {
  const c = document.createElement('canvas');
  c.width = WORLD.w; c.height = WORLD.h;
  const ctx = c.getContext('2d');
  const rand = rng(20261223);

  // Dusk meadow.
  const meadow = ctx.createLinearGradient(0, 0, 0, WORLD.h);
  meadow.addColorStop(0, '#2c6e4f'); meadow.addColorStop(0.55, '#256145'); meadow.addColorStop(1, '#1d523c');
  ctx.fillStyle = meadow; ctx.fillRect(0, 0, WORLD.w, WORLD.h);
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,.045)' : 'rgba(0,0,0,.07)';
    ctx.fillRect(rand() * WORLD.w, rand() * WORLD.h, 26 + rand() * 60, 5 + rand() * 9);
  }
  // Mown stripes inside the loop.
  ctx.save();
  ctx.beginPath();
  SAMPLES.forEach((s, i) => (i === 0 ? ctx.moveTo(s.x, s.y) : ctx.lineTo(s.x, s.y)));
  ctx.closePath(); ctx.clip();
  for (let x = -400; x < WORLD.w; x += 150) {
    ctx.fillStyle = 'rgba(255,240,180,.05)';
    ctx.save(); ctx.translate(x, 0); ctx.rotate(0.35); ctx.fillRect(0, -400, 75, WORLD.h + 900); ctx.restore();
  }
  ctx.restore();

  // The lantern lake in the middle, with floating lanterns.
  const lake = ctx.createRadialGradient(1420, 980, 60, 1420, 980, 560);
  lake.addColorStop(0, '#3d7ea6'); lake.addColorStop(0.7, '#2b5f8a'); lake.addColorStop(1, '#224e78');
  ctx.fillStyle = lake;
  ctx.beginPath(); ctx.ellipse(1420, 980, 540, 400, -0.12, 0, 7); ctx.fill();
  ctx.strokeStyle = '#d9c08a'; ctx.lineWidth = 14; ctx.stroke();
  for (let i = 0; i < 46; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand());
    const x = 1420 + Math.cos(a) * r * 480, y = 980 + Math.sin(a) * r * 345;
    const g = ctx.createRadialGradient(x, y, 1, x, y, 26);
    g.addColorStop(0, 'rgba(255,200,110,.95)'); g.addColorStop(1, 'rgba(255,160,70,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 26, 0, 7); ctx.fill();
    ctx.fillStyle = ['#ff9e57', '#ffd166', '#ff6b81'][i % 3];
    ctx.beginPath(); ctx.ellipse(x, y, 7, 9, 0, 0, 7); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,.16)';
  for (let i = 0; i < 60; i++) ctx.fillRect(950 + rand() * 940, 640 + rand() * 680, 22 + rand() * 40, 3);

  // Dirt shortcut across the north-west meadow.
  const a = pointAt(SHORTCUT.from), b = pointAt(SHORTCUT.to);
  ctx.strokeStyle = '#a87c4f'; ctx.lineWidth = 92; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(a.x, a.y);
  ctx.quadraticCurveTo((a.x + b.x) / 2 - 60, (a.y + b.y) / 2 + 130, b.x, b.y); ctx.stroke();
  ctx.strokeStyle = 'rgba(90,60,30,.5)'; ctx.lineWidth = 4; ctx.setLineDash([16, 22]);
  ctx.beginPath(); ctx.moveTo(a.x, a.y);
  ctx.quadraticCurveTo((a.x + b.x) / 2 - 60, (a.y + b.y) / 2 + 130, b.x, b.y); ctx.stroke();
  ctx.setLineDash([]);

  // Road: gravel shoulder, asphalt, kerbs, centre dashes.
  ribbon(ctx, ROAD_HALF + 26, '#8a6f4d');
  ribbon(ctx, ROAD_HALF + 13, '#5b4a63');
  ribbon(ctx, ROAD_HALF, '#463d5c');
  ribbon(ctx, ROAD_HALF - 10, '#4e4468');
  drawKerbs(ctx);
  ctx.fillStyle = 'rgba(255,240,200,.75)';
  for (let i = 0; i < LAP_SAMPLES; i += 14) {
    const s = SAMPLES[i];
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(Math.atan2(s.ty, s.tx));
    ctx.fillRect(-13, -3, 26, 6); ctx.restore();
  }
  // Tyre marks on the racing line through the bends.
  ctx.strokeStyle = 'rgba(20,16,34,.28)'; ctx.lineWidth = 9;
  for (const lat of [-26, 26]) {
    ctx.beginPath();
    for (let i = 0; i <= LAP_SAMPLES; i += 4) {
      const p = pointAt(i, lat + Math.sin(i / 55) * 16);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath(); ctx.stroke();
  }

  // Boost pads: glowing chevrons.
  for (const pad of BOOST_PADS) {
    const p = pointAt(pad.index, pad.lateral);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.angle);
    ctx.fillStyle = 'rgba(64,224,255,.28)'; ctx.fillRect(-34, -30, 68, 60);
    ctx.fillStyle = '#54e0ff';
    for (const dx of [-22, 2]) {
      ctx.beginPath();
      ctx.moveTo(dx, -24); ctx.lineTo(dx + 22, 0); ctx.lineTo(dx, 24); ctx.lineTo(dx + 9, 0);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  // Start/finish checker band + grid slots behind it.
  const start = pointAt(START_INDEX);
  ctx.save(); ctx.translate(start.x, start.y); ctx.rotate(start.angle);
  for (let row = 0; row < 4; row++) for (let col = 0; col < 12; col++) {
    ctx.fillStyle = (row + col) % 2 ? '#17142b' : '#fff7e6';
    ctx.fillRect(-14 + row * 8, -ROAD_HALF + col * (ROAD_HALF * 2 / 12), 8, ROAD_HALF * 2 / 12);
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,247,230,.85)'; ctx.lineWidth = 4;
  for (let slot = 0; slot < 8; slot++) {
    const p = pointAt(START_INDEX - 14 - Math.floor(slot / 2) * 13, slot % 2 ? 40 : -40);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.angle);
    ctx.strokeRect(-26, -17, 52, 34); ctx.restore();
  }

  // Scenery kept clear of the road.
  const clearOfRoad = (x, y, margin) => nearestSample(x, y).dist > ROAD_HALF + margin;
  for (let i = 0; i < 150; i++) {
    const x = 60 + rand() * (WORLD.w - 120), y = 60 + rand() * (WORLD.h - 120);
    if (clearOfRoad(x, y, 55) && Math.hypot((x - 1420) / 560, (y - 980) / 420) > 1) {
      drawTree(ctx, x, y, 30 + rand() * 34, rand);
    }
  }
  const hues = ['#ff8c42', '#ffd166', '#ff6b81', '#c084fc', '#7ee8fa'];
  for (let i = 0; i < LAP_SAMPLES; i += 26) {
    const side = (i / 26) % 2 < 1 ? 1 : -1;
    const p = pointAt(i, side * (ROAD_HALF + 52));
    drawLanternPost(ctx, p.x, p.y, hues[Math.floor(i / 26) % hues.length]);
  }
  drawTent(ctx, 1150, 1450, '#e8452c', rand);
  drawTent(ctx, 1720, 1420, '#2a9d8f', rand);
  drawTent(ctx, 2050, 560, '#7c4dff', rand);
  drawTent(ctx, 760, 1180, '#f4a261', rand);
  drawTent(ctx, 1500, 480, '#e76f9a', rand);

  // Grandstand by the start straight.
  const gs = pointAt(START_INDEX + 6, -(ROAD_HALF + 120));
  ctx.save(); ctx.translate(gs.x, gs.y); ctx.rotate(gs.angle);
  ctx.fillStyle = '#6b4a8f'; ctx.fillRect(-190, -58, 380, 96);
  ctx.fillStyle = '#8a63b8'; ctx.fillRect(-190, -58, 380, 22);
  for (let r = 0; r < 4; r++) for (let i = 0; i < 44; i++) {
    ctx.fillStyle = hues[Math.floor(rand() * hues.length)];
    ctx.beginPath(); ctx.arc(-178 + i * 8.2 + (r % 2) * 4, -24 + r * 16, 3.4, 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#fff7e6';
  ctx.font = 'bold 30px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('LANTERN LOOP GP', 0, 30);
  ctx.restore();

  // Start gantry with hanging lanterns.
  ctx.save(); ctx.translate(start.x, start.y); ctx.rotate(start.angle);
  ctx.fillStyle = '#3a2a1e';
  ctx.fillRect(-8, -ROAD_HALF - 34, 16, 34); ctx.fillRect(-8, ROAD_HALF, 16, 34);
  ctx.fillRect(-10, -ROAD_HALF - 40, 20, ROAD_HALF * 2 + 80);
  ctx.fillStyle = '#e8452c'; ctx.fillRect(-13, -ROAD_HALF - 40, 26, ROAD_HALF * 2 + 80);
  ctx.fillStyle = '#fff7e6'; ctx.font = 'bold 26px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
  ctx.save(); ctx.rotate(Math.PI / 2); ctx.fillText('★ LANTERN LOOP ★', 0, 9); ctx.restore();
  for (let i = 0; i < 9; i++) {
    const y = -ROAD_HALF + 14 + i * (ROAD_HALF * 2 - 28) / 8;
    ctx.fillStyle = hues[i % hues.length];
    ctx.beginPath(); ctx.ellipse(20, y, 9, 12, 0, 0, 7); ctx.fill();
  }
  ctx.restore();

  // Dusk vignette baked in.
  const vg = ctx.createRadialGradient(WORLD.w / 2, WORLD.h / 2, 500, WORLD.w / 2, WORLD.h / 2, 1900);
  vg.addColorStop(0, 'rgba(30,16,70,0)'); vg.addColorStop(1, 'rgba(24,12,58,.42)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, WORLD.w, WORLD.h);
  return c;
}
