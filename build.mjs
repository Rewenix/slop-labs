import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const gallery = join(root, '_gallery');
const read = path => readFileSync(path, 'utf8');
const escape = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');

function copyPublic(from, to) {
  cpSync(from, to, { recursive: true, filter: path => {
    const name = basename(path);
    if (name.startsWith('.') || name === 'node_modules') return false;
    if (lstatSync(path).isSymbolicLink()) throw Error('Remove symlink before publishing: ' + path);
    return true;
  }});
}

function projectCard(dir, slug) {
  const metadata = join(dir, 'project.json');
  const data = existsSync(metadata) ? JSON.parse(read(metadata)) : {};
  const title = data.title ?? slug.replaceAll('-', ' ').replace(/\b[a-z]/g, c => c.toUpperCase());
  const description = data.description ?? '';
  const category = data.category ?? 'Experiment';
  if (![title, category, description].every(value => typeof value === 'string') ||
      !title.trim() || !category.trim()) throw Error('Invalid project details in ' + metadata);
  const cover = ['webp','png','jpg','svg'].map(ext => 'cover.' + ext)
    .find(file => existsSync(join(dir, file)));
  const art = cover ? `<img alt="" src="./${slug}/${cover}">` : '<img class="placeholder" alt="" src="./assets/flask.svg">';
  const icon = new Map([['art', 'palette'], ['game', 'gamepad']]).get(category.toLowerCase()) ?? 'flask';
  return `<a class="project" href="./${slug}/">
    <div class="art">${art}
      <span class="tag"><svg aria-hidden="true"><use href="#${icon}"/></svg>${escape(category)}</span>
    </div>
    <div class="details">
      <div><h3>${escape(title)}</h3>${description ? '<p>' + escape(description) + '</p>' : ''}</div>
      <span class="go"><svg aria-hidden="true"><use href="#arrow"/></svg></span>
    </div>
  </a>`;
}

export function build(source = root) {
  const out = join(source, '_site');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out);
  const cards = [];
  for (const entry of readdirSync(source, { withFileTypes: true }).sort((a,b) => a.name.localeCompare(b.name, 'en'))) {
    const slug = entry.name;
    const dir = join(source, slug);
    if (!entry.isDirectory() || /^[._]/.test(slug) || slug === 'node_modules' ||
        !existsSync(join(dir, 'index.html'))) continue;
    if (slug === 'assets' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
      throw Error('Use a lowercase, hyphenated project folder (except "assets"): ' + slug);
    }
    copyPublic(dir, join(out, slug));
    cards.push(projectCard(dir, slug));
  }
  copyPublic(join(gallery, 'assets'), join(out, 'assets'));
  const html = read(join(gallery, 'index.html'))
    .replace('{{count}}', String(cards.length))
    .replace('{{projects}}', () => cards.join('\n') || '<p>No experiments yet.</p>');
  writeFileSync(join(out, 'index.html'), html);
  return cards.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(`Built ${build()} experiments in _site/`);
}
