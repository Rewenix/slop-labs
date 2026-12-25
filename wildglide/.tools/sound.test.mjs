import test from 'node:test';
import assert from 'node:assert/strict';
import { ForestSound } from '../js/audio.js';

test('fox calls do not stack and a hawk can still call from the other side', () => {
  const sound = new ForestSound({ muted: false });
  const run = { p: { x: 0, y: 1, z: 0, yaw: 0, pitch: 0, roll: 0 } };
  const west = { predator: { x: -5, y: 1, z: 0 } };
  const east = { predator: { x: 5, y: 6, z: 0 } };
  const calls = [];
  sound.ctx = { currentTime: 4 };
  sound.sample = (name, volume, rate, pan) => calls.push({ name, pan });
  sound.play('bark', west, run);
  sound.play('bark', east, run);
  sound.ctx.currentTime += 0.2;
  sound.play('bark', west, run);
  sound.play('screech', east, run);
  assert.deepEqual(
    calls.map((c) => c.name),
    ['fox', 'hawk']
  );
  assert.ok(calls[0].pan < 0 && calls[1].pan > 0);
  sound.ctx.currentTime += 1.6;
  run.p.yaw = Math.PI;
  sound.play('bark', west, run);
  assert.equal(calls.length, 3);
  assert.ok(calls[2].pan > 0);
  run.p.roll = Math.PI;
  sound.ctx.currentTime += 1.6;
  sound.play('bark', west, run);
  assert.ok(calls[3].pan < 0);
  sound.settings.muted = true;
  sound.play('screech', east, run);
  assert.equal(calls.length, 4);
});
