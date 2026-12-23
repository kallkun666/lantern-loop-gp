// items.js — item boxes and the four festival items they hand out.
// Chili = boost, Bubble = shield, Ink = puddle dropped behind, Magnet = pull
// toward the kart ahead. Boxes respawn; position decides how kind the draw is.

import { ITEM_ROWS, pointAt } from './track.js';

export const ITEM_DEFS = {
  chili: { name: 'Chili Boost', icon: '🔥', color: '#ff5340' },
  bubble: { name: 'Bubble Shield', icon: '🫧', color: '#54e0ff' },
  ink: { name: 'Ink Puddle', icon: '🖤', color: '#8a63b8' },
  magnet: { name: 'Lantern Magnet', icon: '🧲', color: '#ffd166' },
};

export function makeItemBoxes() {
  const boxes = [];
  for (const row of ITEM_ROWS) {
    for (const lateral of row.laterals) {
      const p = pointAt(row.index, lateral);
      boxes.push({ x: p.x, y: p.y, index: row.index, taken: 0 });
    }
  }
  return boxes;
}

// Leaders get defensive ink and bubbles; the back of the field gets speed.
export function drawItem(position, fieldSize, rand = Math.random) {
  const r = rand();
  const back = position / Math.max(1, fieldSize);
  if (back > 0.65) return r < 0.55 ? 'chili' : r < 0.8 ? 'magnet' : 'bubble';
  if (back > 0.35) return r < 0.34 ? 'chili' : r < 0.58 ? 'bubble' : r < 0.82 ? 'magnet' : 'ink';
  return r < 0.4 ? 'ink' : r < 0.72 ? 'bubble' : 'chili';
}

export function updateBoxes(boxes, dt) {
  for (const box of boxes) if (box.taken > 0) box.taken = Math.max(0, box.taken - dt);
}

// Returns true when the kart collects a box this frame.
export function collectBox(boxes, kart, position, fieldSize) {
  if (kart.item) return false;
  for (const box of boxes) {
    if (box.taken > 0) continue;
    const dx = kart.x - box.x, dy = kart.y - box.y;
    if (dx * dx + dy * dy < 34 * 34) {
      box.taken = 6;
      kart.item = drawItem(position, fieldSize);
      kart.itemFlash = 1.4;
      return true;
    }
  }
  return false;
}

// Fire the held item. `world` carries the ink puddles and the field.
export function useItem(kart, world) {
  if (!kart.item || kart.spin > 0) return null;
  const item = kart.item;
  kart.item = null;
  if (item === 'chili') {
    kart.boost = Math.max(kart.boost, 1.6);
    kart.boostKind = 'chili';
  } else if (item === 'bubble') {
    kart.shield = 7;
  } else if (item === 'ink') {
    world.puddles.push({
      x: kart.x - Math.cos(kart.angle) * 42,
      y: kart.y - Math.sin(kart.angle) * 42,
      life: 14, owner: kart.id,
    });
  } else if (item === 'magnet') {
    kart.magnet = 2.6;
  }
  return item;
}

// Ink puddles spin whoever touches them — unless a bubble eats the hit.
export function updatePuddles(world, karts, dt, onSpin) {
  for (const puddle of world.puddles) puddle.life -= dt;
  world.puddles = world.puddles.filter((p) => p.life > 0);
  for (const kart of karts) {
    if (kart.spin > 0 || kart.finished) continue;
    for (const puddle of world.puddles) {
      if (puddle.owner === kart.id && puddle.life > 12.5) continue;
      const dx = kart.x - puddle.x, dy = kart.y - puddle.y;
      if (dx * dx + dy * dy < 30 * 30) {
        if (kart.shield > 0) {
          kart.shield = 0;
          puddle.life = 0;
          kart.itemFlash = 1;
        } else {
          kart.spin = 1.15;
          kart.spinDir = kart.id % 2 ? 1 : -1;
          puddle.life = 0;
          if (onSpin) onSpin(kart);
        }
        break;
      }
    }
  }
}
