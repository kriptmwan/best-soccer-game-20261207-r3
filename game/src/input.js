// input.js — keyboard + mouse, nothing else.
// One job: turn keys and clicks into a control state the main loop reads.
// WASD/arrows move, SPACE hold+release shoots (charge = power), CLICK passes toward the
// click, SHIFT sprints (stamina), X slide-tackles, ENTER starts, R restarts, P pauses, M mutes,
// 1/2/3 pick a difficulty tier on the title screen.

export function createInput() {
  return {
    keys: new Set(),
    mouse: { x: 0, y: 0, clicked: false, clickX: 0, clickY: 0 },
    pressed: new Set(), // keys pressed since the last frame was consumed
  };
}

const KEYMAP = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  ShiftLeft: 'sprint',
  ShiftRight: 'sprint',
  Space: 'shoot',
  KeyX: 'tackle',
  Enter: 'start',
  KeyR: 'restart',
  KeyP: 'pause',
  KeyM: 'mute',
  Digit1: 'tier1',
  Digit2: 'tier2',
  Digit3: 'tier3',
};

export function attachInput(input, canvas) {
  window.addEventListener('keydown', (e) => {
    const name = KEYMAP[e.code];
    if (!name) return;
    if (name === 'shoot' || name === 'start') e.preventDefault();
    if (!input.keys.has(name)) input.pressed.add(name);
    input.keys.add(name);
  });
  window.addEventListener('keyup', (e) => {
    const name = KEYMAP[e.code];
    if (name) input.keys.delete(name);
  });
  window.addEventListener('blur', () => input.keys.clear());
  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    input.mouse.x = ((e.clientX - r.left) / r.width) * canvas.width;
    input.mouse.y = ((e.clientY - r.top) / r.height) * canvas.height;
  });
  canvas.addEventListener('mousedown', (e) => {
    const r = canvas.getBoundingClientRect();
    input.mouse.clickX = ((e.clientX - r.left) / r.width) * canvas.width;
    input.mouse.clickY = ((e.clientY - r.top) / r.height) * canvas.height;
    input.mouse.clicked = true;
  });
}

// Movement direction from the held keys, as a unit vector (or 0,0 when idle).
export function moveVector(input) {
  let x = 0;
  let y = 0;
  if (input.keys.has('left')) x -= 1;
  if (input.keys.has('right')) x += 1;
  if (input.keys.has('up')) y -= 1;
  if (input.keys.has('down')) y += 1;
  const len = Math.hypot(x, y);
  return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
}

// Was this action pressed since the last frame? Consumes it.
export function consumePress(input, name) {
  if (input.pressed.has(name)) {
    input.pressed.delete(name);
    return true;
  }
  return false;
}

export function endFrame(input) {
  input.pressed.clear();
  input.mouse.clicked = false;
}
