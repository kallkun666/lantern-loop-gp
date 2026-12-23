// main.js — Lantern Loop GP game loop: title → countdown on the grid →
// three laps against seven AI karts with items, drift boosts and a dirt
// shortcut → finish and results. Also hosts the deterministic ?shot= scenes
// used for the entry screenshots and the window.__lantern test hook.

import { ensureAudio, engineSound, sfx } from './audio.js';
import { installInput, pointer, pressed, readDriveInput } from './input.js';
import { collectBox, makeItemBoxes, updateBoxes, updatePuddles, useItem } from './items.js';
import { collideKarts, driveAI, drivePlayer, makeKart, rankKarts, updateProgress } from './karts.js';
import { VIEW, drawHud, drawItemBoxes, drawKart, drawParticles, drawPaused, drawPuddles, drawResults, drawTitle } from './render.js';
import { BOOST_PADS, LAP_SAMPLES, WORLD, pointAt, prerenderTrack } from './track.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const trackCanvas = prerenderTrack();
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');

const game = {
  mode: 'title', // title | countdown | race | results
  paused: false,
  totalLaps: 3,
  raceTime: 0,
  countdown: 0,
  countShown: 4,
  karts: [],
  order: [],
  boxes: makeItemBoxes(),
  puddles: [],
  particles: [],
  banner: '',
  bannerSub: '',
  bannerColor: '#ffd166',
  bannerUntil: 0,
  wrongWay: false,
  cameraZoom: 1,
  camX: WORLD.w / 2,
  camY: WORLD.h / 2,
  finalLapAnnounced: false,
  autopilot: false,
  useItemFor(kart) {
    const used = useItem(kart, game);
    if (used && kart.isPlayer) { sfx.useItem(); if (used === 'chili') sfx.boost(); }
    return used;
  },
};

function resetRace() {
  game.karts = Array.from({ length: 8 }, (_, i) => makeKart(i, i === 0));
  game.order = rankKarts(game.karts);
  game.boxes = makeItemBoxes();
  game.puddles = [];
  game.particles = [];
  game.raceTime = 0;
  game.finalLapAnnounced = false;
  game.wrongWay = false;
  const player = game.karts[0];
  game.camX = player.x; game.camY = player.y;
}

function startCountdown() {
  resetRace();
  game.mode = 'countdown';
  game.countdown = 3.6;
  game.countShown = 4;
  game.banner = '';
}

function announce(text, sub, seconds, color = '#ffd166') {
  game.banner = text;
  game.bannerSub = sub || '';
  game.bannerColor = color;
  game.bannerUntil = game.raceTime + seconds;
}

function spawnParticles(x, y, color, count, speed, life, size) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.35 + Math.random() * 0.85);
    game.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: life * (0.6 + Math.random() * 0.7), maxLife: life,
      color, size: size * (0.6 + Math.random() * 0.8),
    });
  }
}

let itemWasDown = false;
let pauseWasDown = false;
let cameraWasDown = false;

function stepRace(dt) {
  game.raceTime += dt;
  const player = game.karts[0];

  // Player (or the autopilot used by tests / screenshot scenes).
  if (game.autopilot) {
    driveAI(player, game, dt, game.raceTime);
  } else {
    const screen = worldToScreen(player.x, player.y);
    drivePlayer(player, readDriveInput(screen), dt);
    const itemDown = pressed.item();
    if (itemDown && !itemWasDown) game.useItemFor(player);
    itemWasDown = itemDown;
  }
  for (let i = 1; i < game.karts.length; i++) {
    driveAI(game.karts[i], game, dt, game.raceTime);
  }
  collideKarts(game.karts);

  for (const kart of game.karts) {
    const lapBefore = kart.lap;
    updateProgress(kart, game.totalLaps, game.raceTime);
    // Boost pads.
    for (const pad of BOOST_PADS) {
      let d = Math.abs(kart.sample - pad.index);
      if (d > LAP_SAMPLES / 2) d = LAP_SAMPLES - d;
      if (d < 3 && kart.boost <= 0) {
        const p = pointAt(pad.index, pad.lateral);
        if (Math.hypot(kart.x - p.x, kart.y - p.y) < 52) {
          kart.boost = 1.05; kart.boostKind = 'pad';
          if (kart.isPlayer) sfx.boost();
        }
      }
    }
    // Magnet: tug toward the kart directly ahead.
    if (kart.magnet > 0) {
      kart.magnet -= dt;
      const ahead = game.order[kart.place - 2];
      if (ahead) {
        const dx = ahead.x - kart.x, dy = ahead.y - kart.y;
        const d = Math.hypot(dx, dy) || 1;
        kart.vx += dx / d * 260 * dt;
        kart.vy += dy / d * 260 * dt;
        if (Math.random() < dt * 22) {
          spawnParticles(kart.x, kart.y, '#ffd166', 1, 30, 0.5, 3.4);
        }
      }
    }
    if (collectBox(game.boxes, kart, kart.place, game.karts.length) && kart.isPlayer) {
      sfx.pickup();
      spawnParticles(kart.x, kart.y - 14, '#ffd166', 16, 120, 0.7, 3.6);
    }
    // Drift sparks + boost trail + off-road dust.
    if (kart.drift > 0.5 && kart.speed > 165) {
      spawnParticles(kart.x - Math.cos(kart.angle) * 18, kart.y - Math.sin(kart.angle) * 18,
        kart.driftCharge > 0.9 ? '#ff8c42' : '#7ee8fa', 2, 70, 0.4, 3);
    }
    if (kart.boost > 0) {
      spawnParticles(kart.x - Math.cos(kart.angle) * 30, kart.y - Math.sin(kart.angle) * 30,
        kart.boostKind === 'chili' ? '#ff7b54' : '#54e0ff', 2, 46, 0.45, 4.2);
    }
    if (kart.offroad && kart.speed > 145 && Math.random() < dt * 26) {
      spawnParticles(kart.x, kart.y, 'rgba(190,160,110,.9)', 1, 55, 0.7, 4.6);
    }
    if (kart.isPlayer && kart.lap > lapBefore && !kart.finished) {
      if (kart.lap === game.totalLaps && !game.finalLapAnnounced) {
        game.finalLapAnnounced = true;
        announce('FINAL LAP!', 'Cross the checker line first 🏁', 2.6, '#ff9e57');
      } else {
        announce(`LAP ${Math.min(kart.lap, game.totalLaps)}`, '', 1.6);
      }
      sfx.lap();
    }
    if (kart.finished && kart.finishTime === game.raceTime && kart.isPlayer) {
      announce('🏁 FINISH!', '', 3, '#7ee787');
      sfx.fanfare();
      spawnParticles(kart.x, kart.y, '#ffd166', 60, 260, 1.3, 4.4);
      spawnParticles(kart.x, kart.y, '#ff6b81', 40, 210, 1.2, 4);
      setTimeout(() => { if (game.mode === 'race') game.mode = 'results'; }, 2600);
    }
  }

  updateBoxes(game.boxes, dt);
  updatePuddles(game, game.karts, dt, (kart) => {
    spawnParticles(kart.x, kart.y, '#b48cff', 20, 150, 0.8, 4);
    if (kart.isPlayer) sfx.spin();
  });
  game.order = rankKarts(game.karts);

  // Wrong-way: facing back down the track at speed.
  const aheadPoint = pointAt(player.sample + 12);
  const facing = Math.cos(player.angle) * (aheadPoint.x - player.x)
    + Math.sin(player.angle) * (aheadPoint.y - player.y);
  game.wrongWay = facing < -30 && player.speed > 120 && !player.finished;

  if (game.banner && game.raceTime > game.bannerUntil) game.banner = '';

  // Particles.
  for (const p of game.particles) {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= Math.pow(0.3, dt); p.vy *= Math.pow(0.3, dt);
  }
  game.particles = game.particles.filter((p) => p.life > 0);

  engineSound(Math.min(1, player.speed / 470), player.drift > 0.5 && player.speed > 165, true);
}

function stepCountdown(dt) {
  game.countdown -= dt;
  const shown = Math.ceil(game.countdown);
  if (shown !== game.countShown && shown >= 1 && shown <= 3) {
    game.countShown = shown;
    game.banner = String(shown);
    game.bannerSub = 'On the grid — hold W to launch!';
    game.bannerColor = '#ff9e57';
    sfx.countBeep();
  }
  if (game.countdown <= 0) {
    game.mode = 'race';
    game.raceTime = 0;
    for (const kart of game.karts) kart.lapStart = 0;
    announce('GO! 🏁', 'Three laps — good luck!', 1.5, '#7ee787');
    sfx.goBeep();
  }
}

function worldToScreen(x, y) {
  const zoom = game.cameraZoom;
  return {
    x: (x - game.camX) * zoom + VIEW.w / 2,
    y: (y - game.camY) * zoom + VIEW.h / 2,
  };
}

function updateCamera(dt) {
  const player = game.karts[0];
  if (!player) return;
  const lookX = player.x + player.vx * 0.32;
  const lookY = player.y + player.vy * 0.32;
  const blend = Math.min(1, dt * 4.2);
  game.camX += (lookX - game.camX) * blend;
  game.camY += (lookY - game.camY) * blend;
  const halfW = VIEW.w / 2 / game.cameraZoom, halfH = VIEW.h / 2 / game.cameraZoom;
  game.camX = Math.max(halfW - 120, Math.min(WORLD.w - halfW + 120, game.camX));
  game.camY = Math.max(halfH - 120, Math.min(WORLD.h - halfH + 120, game.camY));
}

function render(time) {
  ctx.fillStyle = '#1d1745';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const zoom = game.cameraZoom;
  ctx.save();
  ctx.translate(VIEW.w / 2, VIEW.h / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-game.camX, -game.camY);
  ctx.drawImage(trackCanvas, 0, 0);
  drawPuddles(ctx, game.puddles, time);
  drawItemBoxes(ctx, game.boxes, time);
  // Karts sorted by y so lower ones overlap naturally.
  const sorted = [...game.karts].sort((a, b) => a.y - b.y);
  for (const kart of sorted) drawKart(ctx, kart, time);
  drawParticles(ctx, game.particles);
  ctx.restore();

  // Dusk grade over the world, under the HUD.
  const grade = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  grade.addColorStop(0, 'rgba(64,40,140,.16)');
  grade.addColorStop(0.6, 'rgba(30,16,70,0)');
  grade.addColorStop(1, 'rgba(20,10,50,.24)');
  ctx.fillStyle = grade;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);

  if (game.mode === 'title') drawTitle(ctx, game, time);
  else {
    drawHud(ctx, game);
    if (game.mode === 'results') drawResults(ctx, game);
    if (game.paused) drawPaused(ctx);
  }
}

// --- Deterministic screenshot scenes (?shot=grid|race|item|finish) ---
function setupShot(name) {
  resetRace();
  game.mode = 'race';
  game.autopilot = true;
  const player = game.karts[0];
  if (name === 'grid') {
    game.mode = 'countdown';
    game.banner = '3';
    game.bannerSub = 'On the grid — eight karts, three laps';
    game.bannerColor = '#ff9e57';
    game.camX = player.x + 130; game.camY = player.y - 40;
    game.cameraZoom = 1.02;
  } else if (name === 'race') {
    // Mid-race pack through the eastern sweep, player drifting with sparks.
    const raceSlots = [266, 276, 256, 246, 238, 284, 230, 222];
    game.karts.forEach((kart, i) => {
      const p = pointAt(raceSlots[i], (i % 3 - 1) * 38);
      kart.x = p.x; kart.y = p.y; kart.angle = p.angle + (i === 0 ? 0.34 : 0.05);
      kart.sample = raceSlots[i];
      kart.progress = LAP_SAMPLES + raceSlots[i];
      kart.lap = 2;
      kart.speed = 298;
      kart.vx = Math.cos(p.angle) * 298; kart.vy = Math.sin(p.angle) * 298;
    });
    player.drift = 1; player.driftCharge = 1.1;
    player.item = 'chili'; player.itemFlash = 1;
    game.raceTime = 31.6;
    player.bestLap = 17.9;
    for (let i = 0; i < 26; i++) {
      spawnParticles(player.x - 20 + (Math.random() - 0.5) * 50,
        player.y + (Math.random() - 0.5) * 44, i % 2 ? '#7ee8fa' : '#ff8c42', 1, 24, 0.9, 3.6);
    }
    game.order = rankKarts(game.karts);
    game.camX = player.x + 90; game.camY = player.y - 30;
    game.cameraZoom = 1.05;
    announce('LAP 2', 'Drift the sweep, release for boost!', 99);
  } else if (name === 'item') {
    // Item row on the northern straight: bubble up, ink behind, boxes ahead.
    const itemSlots = [458, 474, 444, 488, 434, 500, 424, 414];
    game.karts.forEach((kart, i) => {
      const p = pointAt(itemSlots[i], (i % 3 - 1) * 40);
      kart.x = p.x; kart.y = p.y; kart.angle = p.angle;
      kart.sample = itemSlots[i];
      kart.progress = LAP_SAMPLES * 2 + itemSlots[i];
      kart.lap = 3;
      kart.speed = 322;
      kart.vx = Math.cos(p.angle) * 322; kart.vy = Math.sin(p.angle) * 322;
    });
    player.shield = 6;
    player.item = 'magnet'; player.itemFlash = 1.2;
    game.karts[2].item = 'ink';
    const inkAt = pointAt(446, 18);
    game.puddles.push({ x: inkAt.x, y: inkAt.y, life: 12, owner: 2 });
    game.raceTime = 47.3;
    player.bestLap = 17.4;
    game.order = rankKarts(game.karts);
    game.camX = player.x + 110; game.camY = player.y;
    game.cameraZoom = 1.05;
    announce('FINAL LAP!', '? boxes ahead — grab a comeback item', 99, '#ff9e57');
  } else if (name === 'finish') {
    // Crossing the checker line first, confetti in the air.
    game.karts.forEach((kart, i) => {
      const p = pointAt(34 - i * 10, (i % 3 - 1) * 42);
      kart.x = p.x; kart.y = p.y; kart.angle = p.angle;
      kart.sample = 34 - i * 10;
      kart.progress = LAP_SAMPLES * 3 + 34 - i * 10;
      kart.lap = i === 0 ? 4 : 3;
      kart.speed = 348;
      kart.vx = Math.cos(p.angle) * 348; kart.vy = Math.sin(p.angle) * 348;
    });
    player.finished = true;
    player.finishTime = 54.8;
    player.bestLap = 17.6;
    player.boost = 1; player.boostKind = 'chili';
    game.raceTime = 54.8;
    for (const color of ['#ffd166', '#ff6b81', '#7ee8fa', '#7ee787']) {
      spawnParticles(player.x, player.y - 30, color, 26, 250, 1.6, 4.4);
    }
    game.order = rankKarts(game.karts);
    game.camX = player.x + 60; game.camY = player.y - 26;
    game.cameraZoom = 1.05;
    announce('🏁 FINISH!', 'You cross the line first!', 99, '#7ee787');
  }
}

resetRace();
if (shotMode) setupShot(shotMode);

installInput(canvas, ensureAudio);

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const time = now / 1000;

  if (!shotMode) {
    const pauseDown = pressed.pause();
    if (pauseDown && !pauseWasDown && (game.mode === 'race' || game.mode === 'countdown')) {
      game.paused = !game.paused;
    }
    pauseWasDown = pauseDown;
    const cameraDown = pressed.camera();
    if (cameraDown && !cameraWasDown) {
      game.cameraZoom = game.cameraZoom > 0.85 ? 0.62 : 1.05;
    }
    cameraWasDown = cameraDown;
    if (pressed.restart() && game.mode !== 'title') {
      game.paused = false;
      startCountdown();
    }
    if (game.mode === 'title' && (pointer.clicked || pressed.start())) {
      ensureAudio();
      startCountdown();
    } else if (game.mode === 'results' && (pointer.clicked || pressed.restart())) {
      startCountdown();
    }
    pointer.clicked = false;

    if (!game.paused) {
      if (game.mode === 'countdown') stepCountdown(dt);
      else if (game.mode === 'race') {
        // Fixed-ish substeps keep kart collisions stable at low frame rates.
        const steps = Math.max(1, Math.ceil(dt / (1 / 90)));
        for (let i = 0; i < steps; i++) stepRace(dt / steps);
      } else if (game.mode === 'title') {
        // Slow orbit over the circuit behind the title.
        game.camX = WORLD.w / 2 + Math.cos(time * 0.07) * 520;
        game.camY = WORLD.h / 2 + Math.sin(time * 0.07) * 330;
        game.cameraZoom = 0.62;
      }
      if (game.mode === 'race' || game.mode === 'countdown' || game.mode === 'results') {
        updateCamera(dt);
      }
    }
  } else {
    // Screenshot scenes: gentle particle drift only, composition stays put.
    for (const p of game.particles) { p.x += p.vx * dt * 0.25; p.y += p.vy * dt * 0.25; }
  }
  render(time);
}
requestAnimationFrame(frame);

// Test hook: headless drivers step the race and read the outcome.
window.__lantern = {
  game,
  startCountdown,
  step(dt) {
    if (game.mode === 'countdown') stepCountdown(dt);
    else if (game.mode === 'race') stepRace(dt);
  },
};
