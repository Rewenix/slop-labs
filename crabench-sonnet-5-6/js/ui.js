// Buttons, status line, hover names and the labelled "specimen plate" view.
import { Vector3 } from 'three';

// `wide` labels only appear when there is room for them.
const PARTS = [
  { anchor: 'carapace', text: 'Carapace' },
  { anchor: 'rostrum', text: 'Five frontal teeth', wide: true },
  { anchor: 'margin', text: 'Serrated margin', wide: true },
  { anchor: 'eye', text: 'Stalked eye' },
  { anchor: 'antennule', text: 'Antennule', wide: true },
  { anchor: 'maxilliped', text: 'Mouthparts' },
  { anchor: 'claw', text: 'Claw (cheliped)' },
  { anchor: 'finger', text: 'Movable finger', wide: true },
  { anchor: 'merus', text: 'Merus', wide: true },
  { anchor: 'leg', text: 'Walking leg' },
  { anchor: 'tip', text: 'Dactyl (leg tip)', wide: true },
];

const SVG = 'http://www.w3.org/2000/svg';

export function createUI({ behaviour, crab, camera, resetView }) {
  const status = document.getElementById('status');
  const hint = document.getElementById('hint');
  const tip = document.getElementById('tip');
  const leaders = document.getElementById('leaders');
  const layer = document.getElementById('labels');
  const buttons = Object.fromEntries([...document.querySelectorAll('[data-action]')].map(b => [b.dataset.action, b]));
  let labelling = false;
  let shownStatus = '';

  const labels = PARTS.map(part => {
    const text = document.createElement('span');
    text.textContent = part.text;
    const line = document.createElementNS(SVG, 'polyline');
    const dot = document.createElementNS(SVG, 'circle');
    dot.setAttribute('r', '2.6');
    layer.append(text);
    leaders.append(line, dot);
    return { ...part, element: text, line, dot, width: 0, x: 0, y: 0, visible: false, side: 'own', pending: 'own', column: 0 };
  });

  const setVisible = (label, visible) => {
    label.visible = visible;
    for (const node of [label.element, label.line, label.dot]) node.style.display = visible ? '' : 'none';
  };
  labels.forEach(label => setVisible(label, false));

  // A part hidden behind the crab is named on its twin from the other side, or not at all.
  const spot = new Vector3();
  const inSight = label => {
    for (const side of ['own', 'twin']) {
      if (!crab.occluded(camera.position, crab.anchor(label.anchor, spot, side === 'twin'))) return side;
    }
    return null;
  };
  // Changes need two matching looks, so a leg swinging past does not make names flicker.
  const look = (label, atOnce = false) => {
    const side = inSight(label);
    if (atOnce || side === label.pending) label.side = side;
    label.pending = side;
  };
  let turn = 0;

  const dismissHint = () => hint.classList.add('gone');

  const actions = {
    feed: () => behaviour.dropFood(),
    snap: () => behaviour.snapClaws(),
    display: () => behaviour.provoke(),
    wander: () => {
      const on = !behaviour.wander;
      behaviour.setWander(on);
      buttons.wander.setAttribute('aria-pressed', String(on));
    },
    labels: () => {
      labelling = !labelling;
      buttons.labels.setAttribute('aria-pressed', String(labelling));
      if (labelling) labels.forEach(label => look(label, true));
      else labels.forEach(label => setVisible(label, false));
    },
    reset: resetView,
  };
  for (const [name, button] of Object.entries(buttons)) {
    button.addEventListener('click', event => {
      actions[name]();
      dismissHint();
      // After a mouse or touch click, hand the keyboard back to the crab (Space snaps).
      if (event.detail > 0) button.blur();
    });
  }

  const project = new Vector3();
  const toScreen = world => {
    project.copy(world).project(camera);
    return { x: (project.x + 1) * innerWidth / 2, y: (1 - project.y) * innerHeight / 2, front: project.z < 1 };
  };

  function layoutLabels() {
    const narrow = innerWidth < 720;
    const center = toScreen(crab.body.getWorldPosition(new Vector3()));
    const across = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(2);
    const radius = Math.abs(toScreen(crab.body.getWorldPosition(new Vector3()).add(across)).x - center.x);
    const columns = { '-1': [], 1: [] };

    // A couple of visibility checks per frame covers every name several times a second.
    for (let i = 0; i < 2; i++) look(labels[turn++ % labels.length]);

    for (const label of labels) {
      const anchor = toScreen(crab.anchor(label.anchor, new Vector3(), label.side === 'twin'));
      const show = label.side !== null && anchor.front && !(narrow && label.wide) && anchor.x > 0 && anchor.x < innerWidth;
      if (show !== label.visible) setVisible(label, show);
      if (!show) continue;
      label.from = anchor;
      label.width ||= label.element.offsetWidth;
      columns[anchor.x < center.x ? -1 : 1].push(label);
    }

    // Even out a lopsided plate by sending the most central names across. A name that has
    // already crossed gets a head start, so two similar ones do not keep trading places.
    const crowded = columns[-1].length > columns[1].length ? -1 : 1;
    const offCentre = label => Math.abs(label.from.x - center.x) - (label.column === -crowded ? 16 : 0);
    const movable = columns[crowded].filter(label => offCentre(label) < radius * 0.5).sort((a, b) => offCentre(a) - offCentre(b));
    while (columns[crowded].length - columns[-crowded].length > 2 && movable.length) {
      const label = movable.shift();
      columns[crowded].splice(columns[crowded].indexOf(label), 1);
      columns[-crowded].push(label);
    }

    // A phone has no room beside the crab, so there the names sit above and below it.
    const heights = [...columns[-1], ...columns[1]].map(label => label.from.y);
    const crabTop = Math.min(...heights);
    const crabBottom = Math.max(...heights);

    for (const side of [-1, 1]) {
      for (const label of columns[side]) label.column = side;
      const list = columns[side].sort((a, b) => a.from.y - b.from.y);
      if (!list.length) continue;
      const gap = narrow ? 29 : 31;
      const top = side < 0 ? (narrow ? 164 : 190) : (narrow ? 164 : 24);
      const bottom = innerHeight - (narrow ? 150 : 130);
      const above = list.filter(label => label.from.y < center.y).length;
      // Spread the names evenly enough that none overlap, then keep them on screen.
      list.forEach((label, i) => {
        const wanted = !narrow ? center.y + (label.from.y - center.y) * 1.5
          : i < above ? crabTop - 40 - (above - 1 - i) * gap
          : crabBottom + 46 + (i - above) * gap;
        label.y = Math.max(wanted, i ? list[i - 1].y + gap : top);
      });
      for (let i = list.length - 1; i >= 0; i--) {
        const limit = i === list.length - 1 ? bottom : list[i + 1].y - gap;
        list[i].y = Math.min(list[i].y, limit);
      }
      for (const label of list) place(label, side, narrow ? innerWidth : radius, center);
    }
  }

  /** Put one name in its column and draw its leader line. */
  function place(label, side, reach, center) {
    let x = center.x + side * reach;
    x = side < 0 ? Math.max(x, label.width + 10) : Math.min(x, innerWidth - label.width - 10);
    const left = side < 0 ? x - label.width : x;
    label.element.style.transform = `translate(${left.toFixed(1)}px, ${(label.y - 12).toFixed(1)}px)`;
    const { from } = label;
    const elbow = x - side * 18;
    let points = `${from.x},${from.y} ${elbow},${label.y} ${x},${label.y}`;
    // A part that reaches out as far as its own name gets a short straight line instead.
    if (side * (from.x - elbow) > 0) {
      const edgeY = label.y + (from.y < label.y ? -12 : 12);
      points = `${from.x},${from.y} ${Math.min(Math.max(from.x, left + 10), left + label.width - 10)},${edgeY}`;
    }
    label.line.setAttribute('points', points);
    label.dot.setAttribute('cx', from.x);
    label.dot.setAttribute('cy', from.y);
  }

  return {
    dismissHint,
    toggle: name => actions[name]?.(),

    showName(name, x, y) {
      tip.hidden = !name;
      if (!name) return;
      tip.textContent = name;
      const flip = x + tip.offsetWidth + 30 > innerWidth;
      tip.style.left = `${flip ? x - tip.offsetWidth - 28 : x}px`;
      tip.style.top = `${y}px`;
    },

    update() {
      if (behaviour.status !== shownStatus) {
        shownStatus = behaviour.status;
        status.textContent = shownStatus;
      }
      if (labelling) layoutLabels();
    },
  };
}
