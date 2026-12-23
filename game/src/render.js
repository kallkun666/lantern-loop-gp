// render.js — everything drawn per frame: karts with drivers and shadows,
// item boxes, ink puddles, particles, the HUD (lap counter, position, item
// slot, minimap, speedometer) and the title / countdown / results screens.

import { ITEM_DEFS } from './items.js';
import { LAP_SAMPLES, SAMPLES, WORLD } from './track.js';

export const VIEW = { w: 1280, h: 800 };

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, alpha = 0.62) {
  ctx.fillStyle = `rgba(24,16,54,${alpha})`;
  roundRect(ctx, x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,120,.55)'; ctx.lineWidth = 2; ctx.stroke();
}

export function drawKart(ctx, kart, time) {
  ctx.save();
  ctx.translate(kart.x, kart.y);
  // Soft shadow + boost flame behind the kart.
  ctx.fillStyle = 'rgba(12,8,32,.4)';
  ctx.beginPath(); ctx.ellipse(5, 9, 30, 19, kart.angle, 0, 7); ctx.fill();
  ctx.rotate(kart.angle);
  if (kart.boost > 0) {
    const flick = 26 + Math.sin(time * 40 + kart.id) * 9;
    const flame = ctx.createLinearGradient(-24, 0, -24 - flick - 22, 0);
    flame.addColorStop(0, 'rgba(255,240,180,.95)');
    flame.addColorStop(0.45, kart.boostKind === 'chili' ? 'rgba(255,83,64,.9)' : 'rgba(84,224,255,.9)');
    flame.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(-22, -9); ctx.lineTo(-24 - flick - 24, 0); ctx.lineTo(-22, 9);
    ctx.closePath(); ctx.fill();
  }
  // Wheels (front pair turns with steering).
  ctx.fillStyle = '#17142b';
  for (const [wx, wy, front] of [[16, -17, 1], [16, 17, 1], [-17, -18, 0], [-17, 18, 0]]) {
    ctx.save(); ctx.translate(wx, wy);
    if (front) ctx.rotate(kart.steerVis * 0.45);
    roundRect(ctx, -9, -6, 18, 12, 4); ctx.fill();
    ctx.fillStyle = '#cfd8ff'; ctx.beginPath(); ctx.arc(0, 0, 3.4, 0, 7); ctx.fill();
    ctx.fillStyle = '#17142b';
    ctx.restore();
  }
  // Body: nose, side pods, seat, rear wing.
  ctx.fillStyle = kart.color;
  ctx.beginPath();
  ctx.moveTo(30, 0); ctx.quadraticCurveTo(28, -13, 12, -15);
  ctx.lineTo(-14, -16); ctx.quadraticCurveTo(-26, -14, -26, 0);
  ctx.quadraticCurveTo(-26, 14, -14, 16); ctx.lineTo(12, 15);
  ctx.quadraticCurveTo(28, 13, 30, 0); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(20,12,44,.5)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.beginPath(); ctx.ellipse(16, 0, 11, 6.5, 0, 0, 7); ctx.fill();
  ctx.fillStyle = kart.suit;
  ctx.fillRect(-27, -19, 7, 38); // rear wing
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  ctx.font = 'bold 10px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(String(kart.id + 1), 16, 3.5);
  // Driver: suit, arms to the wheel, helmet with visor.
  ctx.fillStyle = kart.suit;
  ctx.beginPath(); ctx.ellipse(-4, 0, 13, 11, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = kart.suit; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(2, -8); ctx.lineTo(13, -6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(2, 8); ctx.lineTo(13, 6); ctx.stroke();
  ctx.strokeStyle = '#241a4d'; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.arc(14, 0, 7, -1.2, 1.2); ctx.stroke();
  ctx.fillStyle = kart.color;
  ctx.beginPath(); ctx.arc(-3, 0, 10.5, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.92)';
  ctx.beginPath(); ctx.arc(-6, 0, 10.5, Math.PI * 0.62, Math.PI * 1.38); ctx.fill();
  ctx.fillStyle = '#1d2b53';
  ctx.beginPath(); ctx.ellipse(4, 0, 5, 7.5, 0, 0, 7); ctx.fill();
  ctx.restore();

  if (kart.shield > 0) {
    ctx.save(); ctx.translate(kart.x, kart.y);
    const pulse = 40 + Math.sin(time * 6 + kart.id) * 3;
    const bubble = ctx.createRadialGradient(-10, -12, 4, 0, 0, pulse);
    bubble.addColorStop(0, 'rgba(190,245,255,.5)');
    bubble.addColorStop(0.8, 'rgba(84,224,255,.18)');
    bubble.addColorStop(1, 'rgba(84,224,255,.55)');
    ctx.fillStyle = bubble;
    ctx.beginPath(); ctx.arc(0, 0, pulse, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(190,245,255,.9)'; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.restore();
  }
  // Name plate (player gets a bouncing marker).
  ctx.save(); ctx.translate(kart.x, kart.y);
  ctx.font = 'bold 14px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(18,12,44,.66)';
  const label = kart.isPlayer ? '▼ YOU' : kart.name;
  const w = ctx.measureText(label).width + 14;
  const bob = kart.isPlayer ? Math.sin(time * 5) * 3 : 0;
  roundRect(ctx, -w / 2, -52 + bob, w, 20, 9); ctx.fill();
  ctx.fillStyle = kart.isPlayer ? '#ffd166' : '#fff7e6';
  ctx.fillText(label, 0, -38 + bob);
  ctx.restore();
}

export function drawItemBoxes(ctx, boxes, time) {
  for (const box of boxes) {
    if (box.taken > 0) continue;
    const bob = Math.sin(time * 3.4 + box.x * 0.01) * 4;
    ctx.save(); ctx.translate(box.x, box.y + bob); ctx.rotate(Math.sin(time * 2 + box.y) * 0.16);
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 40);
    glow.addColorStop(0, 'rgba(255,209,102,.75)'); glow.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, 40, 0, 7); ctx.fill();
    const grad = ctx.createLinearGradient(-17, -17, 17, 17);
    grad.addColorStop(0, '#ffe29a'); grad.addColorStop(0.5, '#ffb347'); grad.addColorStop(1, '#ff7b54');
    ctx.fillStyle = grad;
    roundRect(ctx, -17, -17, 34, 34, 8); ctx.fill();
    ctx.strokeStyle = '#fff7e6'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#7a2d12';
    ctx.font = 'bold 24px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('?', 0, 9);
    ctx.restore();
  }
}

export function drawPuddles(ctx, puddles, time) {
  for (const puddle of puddles) {
    ctx.save(); ctx.translate(puddle.x, puddle.y);
    ctx.globalAlpha = Math.min(1, puddle.life / 2);
    ctx.fillStyle = '#241436';
    ctx.beginPath();
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2;
      const r = 24 + Math.sin(a * 3 + puddle.x) * 7;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(180,140,255,.5)';
    ctx.beginPath(); ctx.ellipse(-6, -5, 9, 4, -0.5, 0, 7); ctx.fill();
    ctx.restore();
  }
}

export function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function formatTime(seconds) {
  if (!seconds || seconds < 0) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

export function drawHud(ctx, game) {
  const player = game.karts[0];
  // Lap counter + race clock, top centre — the finish line info at a glance.
  panel(ctx, VIEW.w / 2 - 168, 16, 336, 64);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 34px "Trebuchet MS", sans-serif';
  const lapShown = Math.min(player.lap, game.totalLaps);
  ctx.fillText(player.finished ? 'FINISH!' : `LAP ${lapShown} / ${game.totalLaps}`, VIEW.w / 2, 52);
  ctx.fillStyle = '#e8defc';
  ctx.font = 'bold 17px "Trebuchet MS", sans-serif';
  ctx.fillText(`⏱ ${formatTime(game.raceTime)}   best ${formatTime(player.bestLap)}`, VIEW.w / 2, 74);

  // Position, top left, with the live order under it.
  panel(ctx, 16, 16, 196, 218);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff7e6';
  ctx.font = 'bold 44px "Trebuchet MS", sans-serif';
  const suffix = ['st', 'nd', 'rd'][player.place - 1] || 'th';
  ctx.fillText(`${player.place}${suffix}`, 34, 66);
  ctx.font = 'bold 16px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#cfc4ff';
  ctx.fillText('of 8 karts', 118, 66);
  game.order.forEach((kart, i) => {
    const y = 94 + i * 17;
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(36, y - 5, 6, 0, 7); ctx.fill();
    ctx.font = kart.isPlayer ? 'bold 15px "Trebuchet MS", sans-serif' : '15px "Trebuchet MS", sans-serif';
    ctx.fillStyle = kart.isPlayer ? '#ffd166' : '#efe8ff';
    ctx.fillText(`${i + 1}. ${kart.name}${kart.finished ? ' ✓' : ''}`, 50, y);
  });

  // Item slot, bottom left: big icon, name, and how to fire it.
  panel(ctx, 16, VIEW.h - 118, 228, 102, player.itemFlash > 0 ? 0.85 : 0.62);
  ctx.textAlign = 'center';
  if (player.item) {
    const def = ITEM_DEFS[player.item];
    ctx.font = '52px "Trebuchet MS", sans-serif';
    ctx.fillText(def.icon, 54, VIEW.h - 48);
    ctx.fillStyle = def.color;
    ctx.font = 'bold 17px "Trebuchet MS", sans-serif';
    ctx.fillText(def.name, 164, VIEW.h - 66);
    ctx.fillStyle = '#e8defc'; ctx.font = '15px "Trebuchet MS", sans-serif';
    ctx.fillText('SPACE to use', 164, VIEW.h - 42);
  } else {
    ctx.fillStyle = '#b8aee0';
    ctx.font = 'bold 18px "Trebuchet MS", sans-serif';
    ctx.fillText('🎁 drive through a', 130, VIEW.h - 70);
    ctx.fillText('glowing ? box', 130, VIEW.h - 44);
  }

  // Speedometer, bottom right.
  const kmh = Math.round(player.speed * 0.36);
  panel(ctx, VIEW.w - 212, VIEW.h - 118, 196, 102);
  ctx.fillStyle = player.boost > 0 ? '#54e0ff' : '#fff7e6';
  ctx.font = 'bold 52px "Trebuchet MS", sans-serif';
  ctx.fillText(String(kmh), VIEW.w - 114, VIEW.h - 58);
  ctx.fillStyle = '#cfc4ff'; ctx.font = 'bold 16px "Trebuchet MS", sans-serif';
  ctx.fillText(player.boost > 0 ? 'km/h  BOOST!' : 'km/h', VIEW.w - 114, VIEW.h - 32);
  if (player.driftCharge > 0.15) {
    ctx.fillStyle = 'rgba(255,255,255,.22)';
    roundRect(ctx, VIEW.w - 192, VIEW.h - 24, 156, 8, 4); ctx.fill();
    ctx.fillStyle = player.driftCharge > 0.9 ? '#ff5340' : '#ffd166';
    roundRect(ctx, VIEW.w - 192, VIEW.h - 24, 156 * Math.min(1, player.driftCharge / 1.2), 8, 4); ctx.fill();
  }

  drawMinimap(ctx, game);

  // Centre announcements: countdown, final lap, wrong way.
  if (game.banner) {
    ctx.textAlign = 'center';
    ctx.font = 'bold 64px "Trebuchet MS", sans-serif';
    ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(24,16,54,.85)';
    ctx.strokeText(game.banner, VIEW.w / 2, 238);
    ctx.fillStyle = game.bannerColor || '#ffd166';
    ctx.fillText(game.banner, VIEW.w / 2, 238);
    if (game.bannerSub) {
      ctx.font = 'bold 26px "Trebuchet MS", sans-serif';
      ctx.lineWidth = 7; ctx.strokeText(game.bannerSub, VIEW.w / 2, 280);
      ctx.fillStyle = '#fff7e6'; ctx.fillText(game.bannerSub, VIEW.w / 2, 280);
    }
  }
  if (game.wrongWay) {
    ctx.textAlign = 'center';
    ctx.font = 'bold 40px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#ff6b6b';
    ctx.fillText('⚠ WRONG WAY ⚠', VIEW.w / 2, 170);
  }
}

function drawMinimap(ctx, game) {
  const x = VIEW.w - 252, y = 16, w = 236, h = 178;
  panel(ctx, x, y, w, h, 0.55);
  const sx = (wx) => x + 12 + (wx / WORLD.w) * (w - 24);
  const sy = (wy) => y + 12 + (wy / WORLD.h) * (h - 24);
  ctx.strokeStyle = 'rgba(255,247,230,.85)'; ctx.lineWidth = 5; ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i <= LAP_SAMPLES; i += 8) {
    const s = SAMPLES[i % LAP_SAMPLES];
    if (i === 0) ctx.moveTo(sx(s.x), sy(s.y)); else ctx.lineTo(sx(s.x), sy(s.y));
  }
  ctx.closePath(); ctx.stroke();
  for (const kart of game.karts) {
    ctx.fillStyle = kart.color;
    ctx.strokeStyle = kart.isPlayer ? '#fff' : 'rgba(20,12,44,.8)';
    ctx.lineWidth = kart.isPlayer ? 2.6 : 1.4;
    ctx.beginPath(); ctx.arc(sx(kart.x), sy(kart.y), kart.isPlayer ? 6.5 : 5, 0, 7);
    ctx.fill(); ctx.stroke();
  }
}

export function drawTitle(ctx, game, time) {
  ctx.fillStyle = 'rgba(18,12,44,.42)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  ctx.textAlign = 'center';
  // Hanging lanterns across the top.
  const hues = ['#ff8c42', '#ffd166', '#ff6b81', '#c084fc', '#7ee8fa'];
  for (let i = 0; i < 13; i++) {
    const x = 70 + i * 95;
    const y = 56 + Math.sin(i * 1.3) * 16 + Math.sin(time * 1.6 + i) * 4;
    ctx.strokeStyle = 'rgba(255,220,160,.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, y - 20); ctx.stroke();
    const glow = ctx.createRadialGradient(x, y, 2, x, y, 46);
    glow.addColorStop(0, 'rgba(255,190,90,.8)'); glow.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, 46, 0, 7); ctx.fill();
    ctx.fillStyle = hues[i % hues.length];
    ctx.beginPath(); ctx.ellipse(x, y, 17, 22, 0, 0, 7); ctx.fill();
  }
  ctx.font = 'bold 96px "Trebuchet MS", sans-serif';
  ctx.lineWidth = 16; ctx.strokeStyle = 'rgba(24,16,54,.9)';
  ctx.strokeText('LANTERN LOOP GP', VIEW.w / 2, 252);
  const grad = ctx.createLinearGradient(0, 170, 0, 260);
  grad.addColorStop(0, '#fff3c4'); grad.addColorStop(0.55, '#ffd166'); grad.addColorStop(1, '#ff8c42');
  ctx.fillStyle = grad;
  ctx.fillText('LANTERN LOOP GP', VIEW.w / 2, 252);
  ctx.font = 'bold 27px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#efe8ff';
  ctx.fillText('Eight karts · three laps around the lantern lake · one finish line', VIEW.w / 2, 300);
  panel(ctx, VIEW.w / 2 - 330, 336, 660, 196, 0.72);
  ctx.font = '21px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#fff7e6';
  const lines = [
    '🏎  W A S D / arrows — drive        SHIFT — drift for a boost',
    '🎁  ? boxes give Chili, Bubble, Ink & Magnet — SPACE to use',
    '🖱  Hold the mouse to steer toward it · C camera · P pause',
    '🌶  Blue chevrons boost · the dirt cut skips the hairpin',
  ];
  lines.forEach((line, i) => ctx.fillText(line, VIEW.w / 2, 382 + i * 40));
  const pulse = 0.75 + Math.sin(time * 4) * 0.25;
  ctx.globalAlpha = pulse;
  ctx.font = 'bold 38px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText('▶  CLICK or press ENTER to race  ◀', VIEW.w / 2, 618);
  ctx.globalAlpha = 1;
}

export function drawResults(ctx, game) {
  ctx.fillStyle = 'rgba(18,12,44,.55)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  ctx.textAlign = 'center';
  const player = game.karts[0];
  ctx.font = 'bold 76px "Trebuchet MS", sans-serif';
  ctx.lineWidth = 13; ctx.strokeStyle = 'rgba(24,16,54,.9)';
  const headline = player.place === 1 ? '🏆 YOU WIN!' : `🏁 ${player.place}${['st', 'nd', 'rd'][player.place - 1] || 'th'} PLACE`;
  ctx.strokeText(headline, VIEW.w / 2, 150);
  ctx.fillStyle = '#ffd166'; ctx.fillText(headline, VIEW.w / 2, 150);
  ctx.font = 'bold 24px "Trebuchet MS", sans-serif'; ctx.fillStyle = '#efe8ff';
  ctx.fillText(`Your time ${formatTime(player.finishTime || game.raceTime)} · best lap ${formatTime(player.bestLap)}`, VIEW.w / 2, 192);
  panel(ctx, VIEW.w / 2 - 300, 222, 600, 8 * 46 + 26, 0.78);
  game.order.forEach((kart, i) => {
    const y = 268 + i * 46;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,209,102,.22)';
      roundRect(ctx, VIEW.w / 2 - 282, y - 32, 564, 42, 10); ctx.fill();
    }
    ctx.textAlign = 'left';
    ctx.font = 'bold 26px "Trebuchet MS", sans-serif';
    ctx.fillStyle = ['#ffd166', '#e8e8f2', '#f0a868'][i] || '#efe8ff';
    ctx.fillText(`${i + 1}.`, VIEW.w / 2 - 262, y);
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(VIEW.w / 2 - 196, y - 9, 13, 0, 7); ctx.fill();
    ctx.fillStyle = kart.isPlayer ? '#ffd166' : '#fff7e6';
    ctx.fillText(kart.name, VIEW.w / 2 - 168, y);
    ctx.textAlign = 'right';
    ctx.font = '22px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#cfc4ff';
    ctx.fillText(kart.finished ? formatTime(kart.finishTime) : `lap ${Math.min(kart.lap, game.totalLaps)}`, VIEW.w / 2 + 262, y);
  });
  ctx.textAlign = 'center';
  ctx.font = 'bold 30px "Trebuchet MS", sans-serif'; ctx.fillStyle = '#ffd166';
  ctx.fillText('Press R or click to race again', VIEW.w / 2, 222 + 8 * 46 + 78);
}

export function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(18,12,44,.55)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  ctx.textAlign = 'center';
  ctx.font = 'bold 72px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#fff7e6';
  ctx.fillText('⏸ PAUSED', VIEW.w / 2, 380);
  ctx.font = 'bold 24px "Trebuchet MS", sans-serif'; ctx.fillStyle = '#cfc4ff';
  ctx.fillText('P to resume · R to restart', VIEW.w / 2, 432);
}
