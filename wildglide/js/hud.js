import * as T from '../vendor/three.module.min.js';
import { timeText, clamp, dist } from './math.js';
import { CAPACITY, CACHE_SIZE } from './game.js';
import { icon } from './icons.js';
import { clinging, gripping } from './motion.js';
import { gripAction } from './traverse.js';
const $ = (id) => document.getElementById(id);
const { abs, min, max, atan2, round } = Math;
const key = (label) => '<kbd>' + label + '</kbd>';
const text = (el, value) => {
  if (el.textContent !== value) el.textContent = value;
};
const cacheAxis = () => new T.Vector3();
// Keep a marker's bearing and find the nearest free vertical slot. A
// secondary scout icon should disappear before it obscures a control.
export function markerY(x, y, rx, ry, height, occupied, priority) {
  const fits = (cy) =>
    !occupied.some((b) => x + rx > b.left && x - rx < b.right && cy + ry > b.top && cy - ry < b.bottom);
  if (fits(y)) return y;
  if (!priority) return null;
  let best = y,
    distance = Infinity;
  for (const box of occupied) {
    if (x + rx <= box.left || x - rx >= box.right) continue;
    for (const next of [box.top - ry - 2, box.bottom + ry + 2]) {
      if (next < ry || next > height - ry || abs(next - y) >= distance || !fits(next)) continue;
      best = next;
      distance = abs(next - y);
    }
  }
  return best;
}

function setIcon(button, id, label) {
  const i = button.querySelector('i');
  if (i.dataset.icon !== id) {
    i.dataset.icon = id;
    i.innerHTML = icon(id);
  }
  if (label) text(button.querySelector('span'), label);
}
class Marker {
  constructor() {
    const node = (this.node = document.createElement('div'));
    node.className = 'marker';
    node.innerHTML = '<i></i><strong></strong><span></span><b></b>';
    this.glyph = node.querySelector('i');
    this.label = node.querySelector('strong');
    this.distance = node.querySelector('span');
    this.pointer = node.querySelector('b');
    this.v = cacheAxis();
    $('markers').append(node);
  }
  show(item, cam, p, type, priority, width, height, mobile, used) {
    const threat = type === 'fox' || type === 'hawk',
      hollow = type === 'cache';
    const local = this.v
      .set(item.x, item.y + (threat ? 0.92 : hollow ? 0.75 : 0.62), item.z)
      .applyMatrix4(cam.matrixWorldInverse);
    const side = local.x,
      up = local.y;
    const proj = local.applyMatrix4(cam.projectionMatrix);
    const safeX = mobile ? 55 : 82,
      safeY = mobile ? 64 : 86;
    const dx = width * 0.5,
      dy = height * 0.5;
    const d = dist(item, p);
    const behind = proj.z > 1 || proj.z < -1;
    const x = dx * proj.x,
      y = -dy * proj.y;
    const edge = behind || abs(x) > dx - safeX || abs(y) > dy - safeY;
    if ((!priority && edge) || !Number.isFinite(x + y)) return false;
    let px = dx + x,
      py = dy + y;
    if (edge) {
      // Behind the player, point toward the shorter horizontal turn. When
      // the target is on this very trunk, keep the elevation cue instead.
      const vertical = hollow && p.tree === item.tree;
      const vX = behind ? (vertical ? 0 : side < 0 ? -1 : 1) : x;
      const vY = behind
        ? vertical
          ? Math.sign(p.y - item.y + 0.4)
          : clamp(-up / max(1, d), -0.45, 0.45)
        : y;
      const scale = min((dx - safeX) / max(0.001, abs(vX)), (dy - safeY) / max(0.001, abs(vY)));
      px = dx + vX * scale;
      py = dy + vY * scale;
      const below = py > height * 0.7;
      if (mobile && below) py = min(py, height * 0.56);
      if (!mobile) py = min(py, height - 126);
      this.pointer.style.rotate = atan2(vY, vX) + Math.PI * 0.5 + 'rad';
    }
    const cramped = mobile || height < 600;
    const limit = cramped ? 111 : 140;
    const corner = px < limit + 80 || px > width - limit;
    if (corner) py = max(py, px < width * 0.5 ? (cramped ? 112 : 145) : cramped ? 73 : 93);
    if (mobile && corner) py = min(py, height * 0.57);
    if (!priority && py > height - (cramped ? 74 : 112)) return false;
    const showName = priority && !threat && (d > 2 || edge);
    const rx = showName ? (cramped ? 47 : 58) : 26;
    const ry = edge ? (cramped ? 28 : 35) : 23;
    py = markerY(px, py, rx, ry, height, used, priority);
    if (py === null) return false;
    used.push({ left: px - rx, right: px + rx, top: py - ry, bottom: py + ry });
    this.node.hidden = false;
    const iconName = hollow ? 'stash' : type;
    if (this.type !== type) {
      this.type = type;
      this.glyph.innerHTML = icon(iconName);
    }
    const mode =
      'marker ' + type + (edge ? ' edge' : '') + (showName ? ' label' : '') + (priority ? '' : ' dim');
    if (this.node.className !== mode) this.node.className = mode;
    if (threat) {
      text(this.label, '');
      text(this.distance, '');
    } else {
      const target = hollow ? 'Hollow' : 'Acorn';
      text(this.label, showName ? target : '');
      text(this.distance, showName || !priority ? Math.ceil(d) + ' m' : '');
    }
    this.node.style.transform =
      'translate3d(' + Math.round(px) + 'px,' + Math.round(py) + 'px,0) translate(-50%,-50%)';
    return true;
  }
}
export class Hud {
  constructor(controls, settings) {
    this.controls = controls;
    this.settings = settings;
    this.list = Array.from({ length: 10 }, () => new Marker());
    this.notice = 0;
    this.previousTip = '';
    this.used = [];
    this.panels = Array.from(
      document.querySelectorAll(
        '#corners > *, #readout, #tip, #keys, #danger, #feedback, #stick, .touch-action'
      )
    );
  }
  reset(run) {
    this.g = run;
    this.layoutKey = '';
    this.notice = 0;
    this.previousTip = '';
    this.didClimb = false;
    this.didGlide = false;
    this.didScan = false;
    $('health').hidden = run.practice;
    $('practiceFlag').hidden = !run.practice;
    $('feedback').classList.remove('show');
    $('tip').hidden = true;
    $('targetCount').textContent = '/ ' + run.goal;
  }
  say(message, duration = 2.1, danger = false) {
    this.notice = duration;
    const n = $('feedback');
    n.innerHTML = message;
    n.className = danger ? 'show harm' : 'show';
    n.getAnimations().forEach((a) => {
      a.currentTime = 0;
    });
  }
  event(name, data) {
    const touch = this.controls.touch;
    switch (name) {
      case 'pickup':
        if (data.carried === CAPACITY) this.say(icon('acorn') + ' Pouch full · find a hollow', 1.8);
        else this.say(icon('acorn') + ' +1 acorn', 1.03);
        break;
      case 'stash':
        this.say(
          icon('check') + ' ' + data.count + (data.count === 1 ? ' acorn hidden' : ' acorns hidden'),
          2.1
        );
        break;
      case 'scan':
        this.didScan = true;
        break;
      case 'unavailable':
        this.say(
          data.why === 'empty'
            ? 'Collect an acorn first'
            : data.why === 'land'
              ? 'Grab the trunk first'
              : 'Get closer to a hollow'
        );
        break;
      case 'climb':
        this.didClimb = true;
        break;
      case 'blocked':
        this.say('Fork in the way · circle around it', 1.8);
        break;
      case 'open':
        this.didGlide = true;
        break;
      case 'edge':
        this.say('Forest edge · turn back');
        break;
      case 'hit':
        this.say(data.lost ? 'Hit! You dropped an acorn' : 'Hit! You lost a heart', 2.45, true);
        if (touch && navigator.vibrate) navigator.vibrate([48, 45, 72]);
        break;
    }
  }
  hints() {
    const g = this.g,
      p = g.p,
      touch = this.controls.touch;
    const jump = touch ? 'Jump' : key('Space'),
      scout = touch ? icon('scan') : key('F');
    const onBark = p.mode === 'climb';
    const near = onBark && p.tree.cache;
    if (g.dig) return 'Hiding acorns…';
    if (p.mount) return '';
    if (g.carried && g.cache && gripping(p)) {
      const count = min(g.carried, CACHE_SIZE - g.cache.count, g.goal - g.stored);
      return (
        (touch ? 'Tap Hide to stash ' : key('E') + ' Hide ') + count + (count === 1 ? ' acorn' : ' acorns')
      );
    }
    if (g.hunt.threat) return '';
    if (g.limb?.fork)
      return touch
        ? g.limb.back
          ? 'Tap Fork to return to the main branch'
          : 'Tap Fork to follow the side branch'
        : key('E') + (g.limb.back ? ' Return to main branch' : ' Follow side branch');
    if (g.limb) return touch ? 'Tap Perch to step onto the branch' : key('E') + ' Step onto branch';
    if (!this.settings.hints) return '';
    if (p.mode === 'cling') {
      if (p.returning) return 'Climbing back on top';
      if (p.treeTime > 7) return '';
      return touch
        ? 'Push forward to crawl · slide sideways to circle'
        : key('W') +
            key('S') +
            ' Crawl <em></em> ' +
            key('A') +
            key('D') +
            ' Circle <em></em> ' +
            jump +
            ' Leap';
    }
    if (p.water) return touch ? 'Head for the bank and jump out' : 'Swim to shore · ' + jump + ' Jump';
    if (near && g.carried && near.count < CACHE_SIZE) {
      const above = near.y > p.y + 0.4;
      return (
        (touch ? icon(above ? 'up' : 'down') : key(above ? 'W' : 'S')) +
        ' Climb ' +
        (above ? 'up' : 'down') +
        ' to the hollow'
      );
    }
    if (p.mode === 'glide') {
      return g.time < 22
        ? touch
          ? 'Drag to steer · release to land'
          : 'Look to steer · release ' + jump + ' to fold'
        : '';
    }
    if (p.mode === 'air') return 'Hold ' + jump + ' to glide';
    if (onBark) {
      if (p.h >= p.tree.maxH - 0.01) return 'Look out · hold ' + jump + ' to glide';
      if (g.time < 26 || p.treeTime < 4)
        return touch
          ? 'Slide up to climb · drag to aim · jump off'
          : key('W') +
              key('S') +
              ' Climb <em></em> ' +
              key('A') +
              key('D') +
              ' Circle <em></em> ' +
              jump +
              ' Leap';
    }
    if (!g.start)
      return touch
        ? 'Left stick to move · drag to look'
        : key('W') + key('A') + key('S') + key('D') + ' Move <em></em> Mouse to look';
    if (!this.didGlide && p.mode === 'branch') return 'Hold ' + jump + ' to leap and glide';
    if (g.carried === CAPACITY || g.carried + g.stored >= g.goal)
      return icon('stash') + ' Follow the hollow marker';
    if (!this.didClimb && p.mode === 'ground') return 'Run into a tree to climb';
    if (p.mode === 'ground' && g.time < 12)
      return touch ? 'Push forward to climb a trunk' : 'Run at a trunk · hold ' + key('W') + ' to climb';
    if (!this.didScan && g.time > 10 && g.time < 18) return scout + ' Scout acorns and hollows';
    return '';
  }
  // Measure the actual touch targets including safe-area insets. Avoid
  // reading layout during a steady climb or a free look around a limb.
  reserved(width, height) {
    const notice = this.notice > -0.3;
    const key = [
      width,
      height,
      this.controls.touch,
      $('hud').hidden,
      this.previousTip,
      $('touchGrip').hidden,
      $('touchHide').hidden,
      $('stick').style.translate,
      $('readout').hidden ? '' : $('readout').querySelector('span').textContent,
      $('danger').hidden ? '' : $('danger').textContent,
      notice ? $('feedback').textContent : '',
    ].join('|');
    if (key !== this.layoutKey) {
      this.layoutKey = key;
      this.bounds = [];
      for (const el of this.panels) {
        if (el.hidden || (el.id === 'feedback' && !notice)) continue;
        const box = el.getBoundingClientRect();
        if (box.width && box.height) this.bounds.push(box);
      }
    }
    return this.bounds;
  }
  markers(cam) {
    const width = innerWidth,
      height = innerHeight,
      g = this.g,
      p = g.p;
    let j = 0;
    this.used.length = 0;
    this.used.push(...this.reserved(width, height));
    const mobile = this.controls.touch;
    const add = (target, type, priority = true) => {
      if (!target || j >= this.list.length) return;
      const node = this.list[j];
      if (node.show(target, cam, p, type, priority, width, height, mobile, this.used)) {
        j++;
        return true;
      }
      return false;
    };
    const threat = g.hunt.threat;
    if (threat) add(threat, threat.kind);
    let primary = null;
    if (!g.dig && (!g.cache || !g.carried || !gripping(p))) {
      if (g.carried) {
        primary = g.nearest(true);
        add(primary, 'cache');
      } else if (g.start && (g.time > 3 || g.scan > 0 || g.stored > 0)) {
        primary = g.nearest(false);
        if (primary && (dist(primary, p) > 2.35 || g.scan > 0)) add(primary, 'acorn');
      }
    }
    if (g.scan > 0 && !g.dig) {
      const cands = [
        ...g.world.nuts.filter((n) => !n.taken),
        ...g.world.caches.filter((c) => c.count < CACHE_SIZE),
      ];
      cands.sort((a, b) => dist(a, p) - dist(b, p));
      const placed = [];
      if (primary) placed.push(primary);
      for (const item of cands) {
        if (j >= this.list.length || dist(item, p) > 35) break;
        if (placed.some((q) => dist(q, item) < 3.86)) continue;
        if (add(item, item.tree ? 'cache' : 'acorn', false)) placed.push(item);
      }
    }
    while (j < this.list.length) this.list[j++].node.hidden = true;
  }
  update(dt, cam) {
    const g = this.g,
      p = g.p;
    this.notice -= dt;
    if (this.notice <= 0) $('feedback').classList.remove('show');
    text($('hiddenCount'), String(g.stored));
    text($('timer').querySelector('b'), timeText(g.time));
    for (const [i, n] of [...$('health').children].entries()) n.classList.toggle('empty', i >= g.hearts);
    $('health').setAttribute('aria-label', g.hearts + ' lives');
    for (const [i, n] of [...$('pouch').querySelectorAll('i')].entries())
      n.classList.toggle('filled', i < g.carried);
    const threat = g.hunt.threat;
    $('danger').hidden = !threat;
    if (threat) {
      const hawk = threat.kind === 'hawk';
      setIcon($('danger'), threat.kind);
      text($('danger').querySelector('strong'), hawk ? 'Hawk diving' : 'Fox nearby');
      text($('danger').querySelector('span'), hawk ? 'Dodge or grab a trunk' : 'Climb to safety');
    }
    const isAir = p.mode === 'glide' || p.mode === 'air';
    const canHide = g.cache && g.carried && gripping(p) && !g.dig && !p.mount;
    const canPerch = g.limb && !canHide && !g.dig && !p.mount;
    const action = $('touchHide');
    action.hidden = !canHide && !canPerch;
    if (!action.hidden) {
      const fork = g.limb?.fork;
      setIcon(action, canHide ? 'stash' : fork ? 'fork' : 'tree', canHide ? 'Hide' : fork ? 'Fork' : 'Perch');
      action.setAttribute(
        'aria-label',
        canHide
          ? 'Hide acorns'
          : fork
            ? g.limb.back
              ? 'Return to main branch'
              : 'Follow side branch'
            : 'Step onto branch'
      );
    }
    const grip = g.dig ? '' : gripAction(p, g.limb);
    const gripButton = $('touchGrip');
    gripButton.hidden = $('gripKey').hidden = !grip;
    if (grip) {
      const label =
        grip === 'Grip'
          ? 'Grip branch'
          : grip === 'Top'
            ? 'Return to top'
            : grip === 'Walk'
              ? 'Walk on branch'
              : 'Stop circling';
      text($('gripLabel'), label);
      setIcon(
        gripButton,
        grip === 'Grip' ? 'grip' : grip === 'Top' ? 'up' : grip === 'Walk' ? 'walk' : 'pause',
        grip
      );
      if (gripButton.getAttribute('aria-label') !== label) gripButton.setAttribute('aria-label', label);
    }
    const jumpLabel = isAir ? 'Glide' : clinging(p) ? 'Leap' : 'Jump';
    setIcon($('touchJump'), isAir ? 'glide' : 'jump', jumpLabel);
    text($('jumpLabel'), jumpLabel);
    const hint = this.hints();
    if (hint !== this.previousTip) {
      $('tip').innerHTML = hint;
      $('tip').hidden = !hint;
      $('tip').classList.toggle('call', !!canHide);
      this.previousTip = hint;
    }
    $('dig').toggleAttribute('hidden', !g.dig);
    if (g.dig) $('dig').firstElementChild.style.strokeDasharray = g.dig * 100 + ' 100';
    $('readout').hidden = !(isAir || clinging(p));
    if (!$('readout').hidden) {
      text($('readout').querySelector('b'), round(max(0, p.y - p.ground)) + ' m');
      text(
        $('readout').querySelector('span'),
        p.mode === 'glide'
          ? 'Gliding'
          : p.mode === 'climb'
            ? 'Climbing'
            : p.mode === 'cling'
              ? p.frame.normal.y < -0.42
                ? 'Hanging'
                : 'Gripping'
              : 'Airborne'
      );
    }
    this.markers(cam);
  }
}
