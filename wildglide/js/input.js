import { clamp, sat, smooth } from './math.js';

const codes = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowLeft',
  'ArrowRight',
  'ArrowDown',
  'ArrowUp',
  'Space',
  'ShiftLeft',
  'ShiftRight',
  'KeyF',
  'KeyE',
  'KeyC',
  'KeyV',
  'KeyP',
  'Escape',
  'KeyM',
]);
const touchDevice = () => matchMedia('(pointer:coarse)').matches;
// Positive trunk angle is to screen left while looking into the bark.
// Choose a direction on stick/key engagement and keep it through free look.
export function orbitDirection(p, arm) {
  if (p?.mode !== 'climb') return 1;
  // The chase camera can lean around the trunk. Use the actual line
  // from the squirrel to the lens, before turning to frame the landing.
  const direction = arm ? arm.z * Math.cos(p.theta) - arm.x * Math.sin(p.theta) : Math.cos(p.yaw - p.theta);
  return direction < 0 ? -1 : 1;
}
const $ = (id) => document.getElementById(id);
export class Controls {
  constructor(settings, actions) {
    this.settings = settings;
    this.actions = actions;
    this.canvas = $('world');
    this.touch = touchDevice();
    this.touchMode(this.touch);
    this.keys = new Set();
    this.contacts = new Map();
    this.stick = $('stick');
    this.down = false;
    this.reset();
    window.addEventListener('keydown', (e) => this.keyboard(e, true));
    window.addEventListener('keyup', (e) => this.keyboard(e, false));
    window.addEventListener('blur', () => this.reset());
    document.addEventListener('mousemove', (e) => {
      if (!actions.playing() || !this.locked) return;
      if (Math.abs(e.movementX) > innerWidth * 0.7 || Math.abs(e.movementY) > innerHeight * 0.75) return;
      this.move(e.movementX, e.movementY, false);
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('pointerdown', (e) => this.start(e), { passive: false });
    window.addEventListener('pointermove', (e) => this.drag(e), { passive: false });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'])
      window.addEventListener(ev, (e) => this.end(e));
    document.addEventListener('pointerlockchange', () => {
      if (this.locked) {
        this.wasLocked = true;
        $('dragHint').hidden = true;
      } else if (this.wasLocked) {
        this.wasLocked = false;
        if (actions.playing()) actions.pause();
      }
    });
    document.addEventListener('pointerlockerror', () => this.dragFallback());
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.actions.playing()) e.preventDefault();
      },
      { passive: false }
    );
  }
  touchMode(value) {
    this.touch = value;
    document.body.classList.toggle('mobile', value);
    if (value) $('dragHint').hidden = true;
  }
  get locked() {
    return document.pointerLockElement === this.canvas;
  }
  lock() {
    if (this.touch || this.locked) return;
    try {
      if (!this.canvas.requestPointerLock) return this.dragFallback();
      this.canvas.requestPointerLock()?.catch(() => this.dragFallback());
    } catch {
      this.dragFallback();
    }
  }
  dragFallback() {
    if (!this.touch && !this.locked) {
      $('dragHint').hidden = false;
      clearTimeout(this.dragTimer);
      this.dragTimer = setTimeout(() => {
        $('dragHint').hidden = true;
      }, 5700);
    }
  }
  unlock() {
    this.reset();
    this.wasLocked = false;
    if (this.locked) document.exitPointerLock();
  }
  reset() {
    this.contacts.clear();
    this.keys.clear();
    this.orbitTree = null;
    this.jumpHeld = false;
    this.pressed = false;
    this.hide = false;
    this.grip = false;
    this.scan = false;
    this.touchX = 0;
    this.touchY = 0;
    this.dx = 0;
    this.dy = 0;
    this.stick.style.translate = '';
    this.stick.querySelector('span').style.transform = '';
    this.stick.classList.remove('holding');
    for (const n of document.querySelectorAll('.touch-action.holding')) n.classList.remove('holding');
  }
  keyboard(e, isDown) {
    if (!codes.has(e.code)) return;
    if (!this.actions.playing()) return;
    e.preventDefault();
    if (isDown) {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'Escape' || e.code === 'KeyP') {
        this.actions.pause();
        return;
      }
      if (e.code === 'KeyM') this.actions.mute();
      if (e.code === 'KeyV') this.actions.camera();
      if (e.code === 'Space') this.pressed = true;
      if (e.code === 'KeyE') this.hide = true;
      if (e.code === 'KeyC') this.grip = true;
      if (e.code === 'KeyF') this.scan = true;
    } else this.keys.delete(e.code);
  }
  move(dx, dy, touch) {
    const scale =
      this.settings.sensitivity * (touch ? 2.16 / Math.max(300, Math.min(innerHeight, 810)) : 0.00245);
    this.dx += dx * scale;
    this.dy -= dy * scale * (touch ? 0.87 : 1);
  }
  start(e) {
    if (!this.actions.playing()) return;
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action) {
      // Secondary touches (e.g. while steering) may never produce a click.
      if (action === 'camera' && e.button === 0) {
        if (e.cancelable) e.preventDefault();
        this.actions.camera();
      }
      return;
    }
    const touch = e.pointerType !== 'mouse';
    if (touch !== this.touch) this.touchMode(touch);
    if (!touch) {
      if (e.button !== 0 || this.locked) return;
      this.lock();
    }
    const x = e.clientX,
      y = e.clientY;
    let role = 'look';
    const button = e.target.closest('.touch-action');
    if (button) {
      if (button.id === 'touchJump') {
        role = 'jump';
        this.jumpHeld = true;
        this.pressed = true;
      }
      if (button.id === 'touchScout') {
        this.scan = true;
        role = 'scout';
      }
      if (button.id === 'touchHide') {
        this.hide = true;
        role = 'hide';
      }
      if (button.id === 'touchGrip') {
        this.grip = true;
        role = 'grip';
      }
      button.classList.add('holding');
    } else if (
      touch &&
      (x < innerWidth * 0.414 || e.target.closest('#stick')) &&
      ![...this.contacts.values()].some((t) => t.role === 'move')
    )
      role = 'move';
    const contact = { x, y, role, button, touch };
    if (role === 'move') {
      this.stick.style.translate = '';
      const box = this.stick.getBoundingClientRect();
      let ox = box.left + box.width * 0.5,
        oy = box.top + box.height * 0.5;
      contact.range = box.width * 0.39;
      if (Math.hypot(x - ox, y - oy) > box.width * 0.74) {
        const left = clamp(x, 0.55 * box.width, innerWidth * 0.41);
        const top = clamp(y, 0.65 * box.height, innerHeight - box.height * 0.55);
        this.stick.style.translate = left - ox + 'px ' + (top - oy) + 'px';
        ox = left;
        oy = top;
      }
      contact.ox = ox;
      contact.oy = oy;
      this.stick.classList.add('holding');
      this.joystick(contact, x, y);
    }
    this.contacts.set(e.pointerId, contact);
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {}
    if (e.cancelable) e.preventDefault();
  }
  joystick(contact, x, y) {
    const dx = x - contact.ox,
      dy = y - contact.oy;
    const length = Math.hypot(dx, dy),
      amount = sat(length / contact.range);
    const m = Math.max(0.001, length);
    const speed = sat((amount - 0.12) / 0.88);
    this.touchX = (dx / m) * speed;
    this.touchY = (-dy / m) * speed;
    // Let a thumb push straight up without an accidental bank off a branch.
    if (Math.abs(this.touchY) > 0.45) this.touchX *= smooth(0.105, 0.32, Math.abs(dx / dy));
    if (Math.abs(this.touchX) > 0.6) this.touchY *= smooth(0.095, 0.26, Math.abs(dy / dx));
    const k = (contact.range * amount) / m;
    this.stick.querySelector('span').style.transform = 'translate(' + dx * k + 'px,' + dy * k + 'px)';
  }
  drag(e) {
    const c = this.contacts.get(e.pointerId);
    if (!c || !this.actions.playing() || this.locked) return;
    const x = e.clientX,
      y = e.clientY;
    if (c.role === 'move') this.joystick(c, x, y);
    if (c.role === 'look' || c.role === 'jump') this.move(x - c.x, y - c.y, c.touch);
    c.x = x;
    c.y = y;
    if (e.cancelable) e.preventDefault();
  }
  end(e) {
    const c = this.contacts.get(e.pointerId);
    if (!c) return;
    if (c.role === 'move') {
      this.touchX = 0;
      this.touchY = 0;
      this.stick.querySelector('span').style.transform = '';
      this.stick.style.translate = '';
      this.stick.classList.remove('holding');
    }
    if (c.role === 'jump') this.jumpHeld = false;
    c.button?.classList.remove('holding');
    this.contacts.delete(e.pointerId);
  }
  consume() {
    const down = (code) => +this.keys.has(code);
    const p = this.actions.player?.();
    const x = clamp(this.touchX + down('KeyD') - down('KeyA'), -1, 1);
    const onTree = p?.mode === 'climb' && Math.abs(x) > 0.045 ? p.tree : null;
    if (this.orbitTree !== onTree || Math.sign(x) !== this.orbitInput) {
      this.orbitSign = onTree ? orbitDirection(p, this.actions.cameraArm?.()) : 1;
      this.orbitInput = Math.sign(x);
      this.orbitTree = onTree;
    }
    const input = {
      right: x * this.orbitSign,
      forward: clamp(this.touchY + down('KeyW') - down('KeyS'), -1, 1),
      turn: down('ArrowRight') - down('ArrowLeft'),
      tilt: down('ArrowUp') - down('ArrowDown'),
      jump: !!down('Space') || this.jumpHeld,
      pressed: this.pressed,
      hide: this.hide,
      grip: this.grip,
      scan: this.scan,
      sprint: !!(down('ShiftLeft') || down('ShiftRight')) || (this.touchY > 0.93 && this.actions.grounded()),
      dx: this.dx,
      dy: this.dy,
    };
    this.pressed = false;
    this.hide = false;
    this.grip = false;
    this.scan = false;
    this.dx = 0;
    this.dy = 0;
    return input;
  }
}
