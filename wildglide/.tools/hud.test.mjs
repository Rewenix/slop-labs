import assert from 'node:assert/strict';
import test from 'node:test';
import { markerY } from '../js/hud.js';

// Landscape phone with the Grip and Fork buttons visible at the same time.
const panel = (left, top, right, bottom) => ({ left, top, right, bottom });
const occupied = [
  panel(401, 12, 553, 46), // time, camera and pause
  panel(236, 51, 332, 70), // acorn pickup
  panel(488, 173, 536, 221), // climb back to the top
  panel(426, 189, 478, 241), // fork
  panel(478, 232, 540, 294), // leap
  panel(426, 256, 468, 298), // scout
];

test('hollow markers clear the pickup message and touch controls when hanging upside down', () => {
  const place = (x, y) => markerY(x, y, 47, 28, 320, occupied, true);
  assert.ok(place(284, 64) > 98);
  assert.ok(place(513, 182) < 145);
  assert.equal(place(358, 148), 148);
  for (let x = 45; x <= 523; x += 9) {
    for (let y = 64; y <= 256; y += 8) {
      const ny = place(x, y);
      assert.ok(ny >= 28 && ny <= 292);
      for (const box of occupied) {
        assert.ok(x + 47 <= box.left || x - 47 >= box.right || ny + 28 <= box.top || ny - 28 >= box.bottom);
      }
    }
  }
});

test('scout icons yield to a control or an existing marker', () => {
  const panels = [...occupied, panel(240, 130, 320, 172)];
  assert.equal(markerY(390, 64, 26, 23, 320, panels, false), null);
  assert.equal(markerY(270, 140, 26, 23, 320, panels, false), null);
  assert.equal(markerY(512, 197, 26, 23, 320, panels, false), null);
  assert.equal(markerY(384, 140, 26, 23, 320, panels, false), 140);
});
