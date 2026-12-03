export const input = {
  keys: new Set(),
  pressed: new Set(),
  mouseDX: 0,
  mouseDY: 0,
  wheel: 0,
  dragging: false,
};

const GAME_KEYS = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON')) return;
  if (!input.keys.has(e.code)) input.pressed.add(e.code);
  input.keys.add(e.code);
  if (GAME_KEYS.includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => input.keys.delete(e.code));
window.addEventListener('blur', () => input.keys.clear());

window.addEventListener('mousedown', (e) => { if (e.target.id === 'game') input.dragging = true; });
window.addEventListener('mouseup', () => { input.dragging = false; });
window.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement || input.dragging) {
    input.mouseDX += e.movementX;
    input.mouseDY += e.movementY;
  }
});
window.addEventListener('wheel', (e) => { input.wheel += e.deltaY; }, { passive: true });

export const down = (...codes) => codes.some((c) => input.keys.has(c));
export function consumePressed(code) {
  if (input.pressed.has(code)) { input.pressed.delete(code); return true; }
  return false;
}
export function endFrame() {
  input.pressed.clear();
  input.mouseDX = 0;
  input.mouseDY = 0;
  input.wheel = 0;
}
