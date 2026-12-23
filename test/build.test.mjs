import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { build } from '../build.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'slop-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function add(name, text = '') {
    const file = join(root, name);
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, text);
  }
  const home = () => readFileSync(join(root, '_site/index.html'), 'utf8');
  return { root, add, home };
}

test('adding and removing a project updates links, public files and count', t => {
  const { root, add, home } = fixture(t);
  add('old/index.html');
  add('frog-disco/index.html', 'A frog');
  add('frog-disco/music/beat.wav');
  add('frog-disco/.env');
  add('frog-disco/node_modules/example/index.html');
  add('_draft/index.html');
  add('misc/notes.md');
  assert.equal(build(root), 2);
  assert.match(home(), /Experiments <span>2<\/span>/);
  assert.match(home(), /href="\.\/frog-disco\/"/);
  assert.match(home(), /Frog Disco/);
  assert.ok(home().indexOf('frog-disco/') < home().indexOf('old/'));
  assert.ok(existsSync(join(root, '_site/frog-disco/music/beat.wav')));
  for (const name of ['frog-disco/.env', 'frog-disco/node_modules', '_draft', 'misc']) {
    assert.ok(!existsSync(join(root, '_site', name)));
  }
  add('new/index.html');
  assert.equal(build(root), 3);
  assert.match(home(), /href="\.\/new\/"/);
  rmSync(join(root, 'new/index.html'));
  assert.equal(build(root), 2);
  assert.doesNotMatch(home(), /new\//);
  assert.ok(!existsSync(join(root, '_site/new')));
});

test('metadata stays text and the cover URL is relative to the gallery', t => {
  const { root, add, home } = fixture(t);
  add('test-lab/index.html');
  add('test-lab/cover.webp');
  add('test-lab/project.json', JSON.stringify({
    title: 'This & That', category: 'Art', description: '<script> $&'
  }));
  build(root);
  assert.match(home(), /This &amp; That/);
  assert.match(home(), /&lt;script&gt; \$&amp;/);
  assert.match(home(), /src="\.\/test-lab\/cover.webp"/);
  assert.doesNotMatch(home(), /{{projects}}/);
});

test('invalid project folders and links fail clearly', t => {
  const { root, add } = fixture(t);
  add('Bad Name/index.html');
  assert.throws(() => build(root), /Bad Name/);
  rmSync(join(root, 'Bad Name/index.html'));
  add('lab/index.html');
  symlinkSync(root, join(root, 'lab/link'));
  assert.throws(() => build(root), /symlink/);
});
