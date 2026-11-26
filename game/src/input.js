// Keyboard + mouse input. The game reads one plain object per frame:
// { pitch, roll, throttle, flaps, pause, ... } plus edge-triggered actions.
export function createInput() {
  return {
    keys: new Set(),
    pitch: 0, // -1 pull up .. 1 push down (from W/S or arrows)
    roll: 0, // -1 left .. 1 right (from A/D or arrows)
    throttle: 0, // the pilot must spool up; the aircraft never moves itself
    flaps: false,
    mouseX: 0, mouseY: 0,
    dragging: false,
    camYaw: 0, // mouse-drag look offset, radians
    camPitch: 0,
    pressed: new Set(), // edge-triggered keys, consumed by main.js
  };
}

const KEYMAP = {
  KeyW: 'pitchUp', ArrowUp: 'pitchUp',
  KeyS: 'pitchDown', ArrowDown: 'pitchDown',
  KeyA: 'rollLeft', ArrowLeft: 'rollLeft',
  KeyD: 'rollRight', ArrowRight: 'rollRight',
  ShiftLeft: 'throttleUp', ShiftRight: 'throttleUp',
  ControlLeft: 'throttleDown', ControlRight: 'throttleDown',
  KeyF: 'flaps',
  Space: 'pause',
  Enter: 'confirm',
  KeyM: 'mute',
  KeyR: 'restart',
  Digit1: 'cam1', Digit2: 'cam2', Digit3: 'cam3',
  Escape: 'menu',
};

export function bindInput(target, input) {
  const down = (e) => {
    const action = KEYMAP[e.code];
    if (!action) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat) {
      input.keys.add(action);
      input.pressed.add(action);
      if (action === 'flaps') input.flaps = !input.flaps;
      if (action === 'throttleUp') input.throttle = Math.min(1, input.throttle + 0.15);
      if (action === 'throttleDown') input.throttle = Math.max(0, input.throttle - 0.15);
    }
  };
  const up = (e) => {
    const action = KEYMAP[e.code];
    if (action) input.keys.delete(action);
  };
  target.addEventListener('keydown', down);
  target.addEventListener('keyup', up);
  target.addEventListener('blur', () => input.keys.clear());

  const canvas = target === globalThis.window ? globalThis.document.querySelector('canvas') : null;
  if (canvas) {
    canvas.addEventListener('mousedown', (e) => {
      input.dragging = true; input.mouseX = e.clientX; input.mouseY = e.clientY;
    });
    globalThis.window.addEventListener('mousemove', (e) => {
      if (!input.dragging) return;
      input.camYaw -= (e.clientX - input.mouseX) * 0.004;
      input.camPitch = Math.max(-0.4, Math.min(0.4, input.camPitch + (e.clientY - input.mouseY) * 0.003));
      input.mouseX = e.clientX; input.mouseY = e.clientY;
    });
    globalThis.window.addEventListener('mouseup', () => { input.dragging = false; });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      input.camZoom = (input.camZoom ?? 0) + Math.sign(e.deltaY) * -0.08;
      input.camZoom = Math.max(-0.3, Math.min(0.5, input.camZoom));
    }, { passive: false });
  }
  return () => {
    target.removeEventListener('keydown', down);
    target.removeEventListener('keyup', up);
  };
}

/** Fold the held keys into the per-frame control values. */
export function pollInput(input) {
  const k = input.keys;
  input.pitch = (k.has('pitchUp') ? -1 : 0) + (k.has('pitchDown') ? 1 : 0);
  input.roll = (k.has('rollLeft') ? -1 : 0) + (k.has('rollRight') ? 1 : 0);
  return input;
}

/** Take and clear one edge-triggered action, if it happened this frame. */
export function takePressed(input, action) {
  if (input.pressed.has(action)) { input.pressed.delete(action); return true; }
  return false;
}
