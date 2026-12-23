// karts.js — kart physics (drift, boost, off-road), the AI drivers who follow
// the racing line with personalities, and race-progress bookkeeping.

import { LAP_SAMPLES, ROAD_HALF, START_INDEX, nearestSample, pointAt } from './track.js';

export const RACERS = [
  { name: 'You', color: '#ffcf3f', suit: '#e8452c', skill: 1 },
  { name: 'Momo', color: '#ff6b81', suit: '#8a2be2', skill: 0.985 },
  { name: 'Piko', color: '#54e0ff', suit: '#1565c0', skill: 0.972 },
  { name: 'Sable', color: '#8a63b8', suit: '#311b92', skill: 0.99 },
  { name: 'Juno', color: '#7ee787', suit: '#1b7a43', skill: 0.958 },
  { name: 'Rin', color: '#ff9e57', suit: '#b34700', skill: 0.965 },
  { name: 'Tova', color: '#f2f2f2', suit: '#37474f', skill: 0.95 },
  { name: 'Bram', color: '#4dd0a6', suit: '#00695c', skill: 0.94 },
];

export function makeKart(id, isPlayer) {
  const slot = id; // grid slot: two abreast behind the line
  const p = pointAt(START_INDEX - 14 - Math.floor(slot / 2) * 13, slot % 2 ? 40 : -40);
  return {
    id, isPlayer,
    name: RACERS[id].name, color: RACERS[id].color, suit: RACERS[id].suit,
    skill: RACERS[id].skill,
    x: p.x, y: p.y, angle: p.angle, vx: 0, vy: 0, speed: 0,
    steerVis: 0, drift: 0, driftCharge: 0,
    boost: 0, boostKind: '', shield: 0, magnet: 0,
    spin: 0, spinDir: 1, item: null, itemFlash: 0,
    sample: START_INDEX - 14 - Math.floor(slot / 2) * 13,
    progress: -14 - Math.floor(slot / 2) * 13, // samples past the line, unwrapped
    lap: 1, finished: false, finishTime: 0, place: slot + 1,
    offroad: false, aiOffset: (id % 3 - 1) * 30, aiWobble: id * 1.37,
    bestLap: 0, lapStart: 0,
  };
}

// Unwrapped progress: crossing the start sample bumps the lap counter.
export function updateProgress(kart, totalLaps, raceTime) {
  const near = nearestSample(kart.x, kart.y, kart.sample);
  let delta = near.index - kart.sample;
  if (delta > LAP_SAMPLES / 2) delta -= LAP_SAMPLES;
  if (delta < -LAP_SAMPLES / 2) delta += LAP_SAMPLES;
  // Ignore teleports from collisions; real driving moves a few samples/frame.
  if (Math.abs(delta) < 90) kart.progress += delta;
  kart.sample = near.index;
  kart.offroad = near.dist > ROAD_HALF + 6;
  const lap = Math.floor(kart.progress / LAP_SAMPLES) + 1;
  if (lap > kart.lap && !kart.finished) {
    const lapTime = raceTime - kart.lapStart;
    if (kart.lap >= 1 && lapTime > 5 && (kart.bestLap === 0 || lapTime < kart.bestLap)) {
      kart.bestLap = lapTime;
    }
    kart.lapStart = raceTime;
    kart.lap = lap;
    if (kart.lap > totalLaps) {
      kart.finished = true;
      kart.finishTime = raceTime;
    }
  } else if (lap < kart.lap && lap >= 1) {
    kart.lap = lap; // reversed back over the line
  }
  return near;
}

const MAX_SPEED = 345;
const BOOST_SPEED = 475;

function driveKart(kart, input, dt) {
  if (kart.spin > 0) {
    kart.spin -= dt;
    kart.angle += kart.spinDir * 9 * dt;
    kart.vx *= Math.pow(0.12, dt);
    kart.vy *= Math.pow(0.12, dt);
    kart.x += kart.vx * dt;
    kart.y += kart.vy * dt;
    kart.speed = Math.hypot(kart.vx, kart.vy);
    return;
  }
  const fx = Math.cos(kart.angle), fy = Math.sin(kart.angle);
  const forward = kart.vx * fx + kart.vy * fy;
  const wantDrift = input.drift && Math.abs(input.steer) > 0.25 && forward > 155;
  kart.drift = wantDrift ? Math.min(1, kart.drift + dt * 5) : Math.max(0, kart.drift - dt * 7);
  if (wantDrift) kart.driftCharge = Math.min(1.6, kart.driftCharge + dt);
  else if (kart.driftCharge > 0.45 && input.throttle > 0) {
    kart.boost = Math.max(kart.boost, 0.55 + kart.driftCharge * 0.45); // drift-release boost
    kart.boostKind = 'drift';
    kart.driftCharge = 0;
  } else if (!input.drift) kart.driftCharge = 0;

  const turnRate = (1.85 + kart.drift * 1.15) * Math.min(1, Math.abs(forward) / 150 + 0.25);
  kart.angle += input.steer * turnRate * dt * (forward < -10 ? -1 : 1);
  kart.steerVis += (input.steer - kart.steerVis) * Math.min(1, dt * 12);

  let cap = MAX_SPEED * (kart.isPlayer ? 1 : kart.skill);
  if (kart.boost > 0) { cap = BOOST_SPEED; kart.boost -= dt; }
  if (kart.offroad && kart.boost <= 0) cap = Math.min(cap, 178); // grass & dirt bite
  if (kart.shield > 0) kart.shield -= dt;
  if (kart.itemFlash > 0) kart.itemFlash -= dt;

  const accel = kart.boost > 0 ? 460 : 305;
  if (input.throttle > 0) {
    kart.vx += fx * accel * input.throttle * dt;
    kart.vy += fy * accel * input.throttle * dt;
  } else if (input.throttle < 0) {
    kart.vx += fx * 300 * input.throttle * dt;
    kart.vy += fy * 300 * input.throttle * dt;
  }
  // Grip: bleed sideways velocity; drifting keeps more of it.
  const nfx = Math.cos(kart.angle), nfy = Math.sin(kart.angle);
  const fwd = kart.vx * nfx + kart.vy * nfy;
  const side = -kart.vx * nfy + kart.vy * nfx;
  const grip = Math.pow(kart.drift > 0.4 ? 0.55 : 0.0018, dt);
  const drag = Math.pow(input.throttle === 0 ? 0.45 : 0.82, dt);
  let nf = fwd * drag;
  if (nf > cap) nf = cap + (nf - cap) * Math.pow(0.02, dt);
  if (nf < -150) nf = -150;
  const ns = side * grip;
  kart.vx = nfx * nf - nfy * ns;
  kart.vy = nfy * nf + nfx * ns;
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.speed = Math.hypot(kart.vx, kart.vy);
}

export function drivePlayer(kart, input, dt) {
  driveKart(kart, input, dt);
}

// AI: chase a point ahead on the racing line, brake for curvature, dodge
// puddles, rubber-band gently so the pack stays a race, use items sometimes.
export function driveAI(kart, world, dt, raceTime) {
  const lookAhead = 26 + kart.speed / 14;
  const wobble = Math.sin(raceTime * 0.35 + kart.aiWobble) * 22;
  let target = pointAt(kart.sample + lookAhead, kart.aiOffset + wobble);
  for (const puddle of world.puddles) {
    const dx = puddle.x - kart.x, dy = puddle.y - kart.y;
    if (dx * dx + dy * dy < 150 * 150) {
      target = { x: target.x - dy * 0.6, y: target.y + dx * 0.6 };
    }
  }
  const desired = Math.atan2(target.y - kart.y, target.x - kart.x);
  let diff = desired - kart.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const ahead = pointAt(kart.sample + 46);
  const here = pointAt(kart.sample);
  let curve = Math.abs(ahead.angle - here.angle);
  if (curve > Math.PI) curve = Math.PI * 2 - curve;
  const player = world.karts[0];
  const gap = (player.progress - kart.progress) / LAP_SAMPLES; // laps behind player
  const rubber = Math.max(-0.045, Math.min(0.075, gap * 0.16));
  const savedSkill = kart.skill;
  kart.skill = savedSkill + rubber;
  driveKart(kart, {
    steer: Math.max(-1, Math.min(1, diff * 2.1)),
    throttle: curve > 0.62 && kart.speed > 272 ? 0.25 : 1,
    drift: curve > 0.5 && kart.speed > 248,
  }, dt);
  kart.skill = savedSkill;
  if (kart.item && Math.random() < dt * 0.22) world.useItemFor(kart);
}

// Soft kart-to-kart bumps: separate overlapping karts, trade a little speed.
export function collideKarts(karts) {
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 0.01 && d2 < 44 * 44) {
        const d = Math.sqrt(d2), push = (44 - d) / 2;
        const ux = dx / d, uy = dy / d;
        a.x -= ux * push; a.y -= uy * push;
        b.x += ux * push; b.y += uy * push;
        const rel = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
        if (rel < 0) {
          a.vx += ux * rel * 0.55; a.vy += uy * rel * 0.55;
          b.vx -= ux * rel * 0.55; b.vy -= uy * rel * 0.55;
        }
      }
    }
  }
}

// Rank by finish time, then by unwrapped progress.
export function rankKarts(karts) {
  const sorted = [...karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  sorted.forEach((kart, i) => { kart.place = i + 1; });
  return sorted;
}
