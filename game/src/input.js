// input.js — keyboard + mouse driving. Keys steer/throttle/drift; holding
// the mouse button steers toward the pointer, clicking buttons is handled by
// the main loop through the same pointer state.

export const keys = new Set();
export const pointer = { x: 640, y: 400, down: false, clicked: false };

export function installInput(canvas, onFirstGesture) {
  let gestured = false;
  const gesture = () => { if (!gestured) { gestured = true; onFirstGesture(); } };
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    gesture();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());
  const toCanvas = (e) => {
    const rect = canvas.getBoundingClientRect();
    pointer.x = (e.clientX - rect.left) / rect.width * canvas.width;
    pointer.y = (e.clientY - rect.top) / rect.height * canvas.height;
  };
  canvas.addEventListener('pointermove', toCanvas);
  canvas.addEventListener('pointerdown', (e) => {
    toCanvas(e);
    pointer.down = true;
    pointer.clicked = true;
    gesture();
  });
  window.addEventListener('pointerup', () => { pointer.down = false; });
}

const down = (...codes) => codes.some((c) => keys.has(c));

// One frame of driving input; mouse steering blends in while held.
export function readDriveInput(playerScreen) {
  let steer = (down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0);
  let throttle = (down('KeyW', 'ArrowUp') ? 1 : 0) - (down('KeyS', 'ArrowDown') ? 1 : 0);
  if (pointer.down && playerScreen) {
    const dx = pointer.x - playerScreen.x;
    steer = Math.max(-1, Math.min(1, dx / 130));
    throttle = pointer.y < playerScreen.y + 60 ? 1 : -0.6;
  }
  return {
    steer,
    throttle,
    drift: down('ShiftLeft', 'ShiftRight', 'KeyK'),
  };
}

export const pressed = {
  item: () => down('Space', 'KeyE', 'KeyJ'),
  pause: () => down('KeyP', 'Escape'),
  restart: () => down('KeyR'),
  camera: () => down('KeyC'),
  start: () => down('Enter', 'Space'),
};
