// input.js — the pilot's hands: keyboard and mouse, turned into the four
// numbers the physics step reads (pitch, bank, throttle, boost).
// One job: read the controls, never the game state.

'use strict';

// The live control state. Keys are tracked by code; the mouse by position.
function newInputState() {
  return {
    keys: {},
    mouseX: 0.5, mouseY: 0.5, mouseInside: false, mouseDown: false,
    pressed: {}, // keys pressed since the last frame was consumed
  };
}

function attachInput(input, canvas) {
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (!input.keys[e.code]) input.pressed[e.code] = true;
    input.keys[e.code] = true;
  });
  window.addEventListener('keyup', (e) => { input.keys[e.code] = false; });
  window.addEventListener('blur', () => { input.keys = {}; });
  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    input.mouseX = (e.clientX - r.left) / r.width;
    input.mouseY = (e.clientY - r.top) / r.height;
    input.mouseInside = true;
  });
  canvas.addEventListener('mouseleave', () => { input.mouseInside = false; });
  canvas.addEventListener('mousedown', (e) => {
    if (e.button === 0) input.mouseDown = true;
  });
  window.addEventListener('mouseup', () => { input.mouseDown = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
}

// Was this key pressed since the last call? Consumes the press, so menus
// never double-fire on one tap.
function wasPressed(input, code) {
  const hit = !!input.pressed[code];
  input.pressed[code] = false;
  return hit;
}

// The four numbers the physics step wants, from whatever the pilot is doing.
// Keyboard wins when it is held; otherwise the mouse steers.
function readControls(input) {
  const k = input.keys;
  let pitchTarget = 0, bankTarget = 0;
  if (k['ArrowUp']) pitchTarget = 11;
  if (k['ArrowDown']) pitchTarget = -10;
  if (k['ArrowLeft']) bankTarget = -38;
  if (k['ArrowRight']) bankTarget = 38;

  if (pitchTarget === 0 && bankTarget === 0 && input.mouseInside) {
    // Mouse steering: where the pointer sits is where the plane wants to go.
    // Centre is level; the edges are full deflection.
    bankTarget = clamp((input.mouseX - 0.5) * 2 * 42, -42, 42);
    pitchTarget = clamp((0.5 - input.mouseY) * 2 * 12, -11, 12);
  }

  let throttleTarget = 0.55;
  if (k['KeyW'] || k['ShiftLeft'] || k['ShiftRight']) throttleTarget = 0.85;
  if (k['KeyS'] || k['ControlLeft'] || k['ControlRight']) throttleTarget = 0.25;
  const boost = (k['KeyB'] || input.mouseDown) ? 1 : 0;

  return { pitchTarget, bankTarget, throttleTarget, boost };
}
