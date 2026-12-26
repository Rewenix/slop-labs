// One-stroke interface glyphs, apart from the solid play, hearts and acorns.
const glyphs = {
  left: '<path d="M20 12H4M11 5l-7 7 7 7"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3zM15.5 8.5a5 5 0 010 7M18.5 5a9.5 9.5 0 010 14"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/>',
  settings:
    '<circle cx="12" cy="12" r="3.1"/><path d="M10 2h4l.6 2.4 2 .9 2.2-1.1 2.9 2.9-1.2 2.1.9 2 2 .7v3.7l-2.4.7-.85 1.94 1.1 2.2-2.9 2.7-2.1-1.1-2 .78-.6 2.4H10l-.6-2.4-2-.9-2.2 1.1-2.9-2.8 1.1-2.2-.84-1.9-2.4-.7V12l2.4-.7.84-2-1.1-2.1L5.2 4.3l2.2 1.1 2-.9z" transform="translate(2 0) scale(.85 .875)"/>',
  expand: '<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>',
  shrink: '<path d="M9 4v5H4m16 0h-5V4M9 20v-5H4m16 0h-5v5"/>',
  play: '<path fill="currentColor" stroke="none" d="M5 4.7C5 2.8 6.6 2 8.3 3l12 7.3c1.4.84 1.4 2.56 0 3.4L8.3 21C6.6 22 5 21.2 5 19.3Z"/>',
  pause: '<path d="M8 5v14m8-14v14" stroke-width="4"/>',
  camera:
    '<path d="M4.5 6.5h3l2-3h5l2 3h3A2.5 2.5 0 0 1 22 9v9a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 2 18V9a2.5 2.5 0 0 1 2.5-2.5Z"/><circle cx="12" cy="13" r="4"/>',
  book: '<path d="M2 5q5-2 10 1.5Q17 3 22 5v14q-5-2-10 1-5-3-10-1zM12 6.5V20"/>',
  map: '<path d="m2 6 6-3 8 3 6-3v15l-6 3-8-3-6 3zM8 3v15m8-12v15"/>',
  check: '<path d="m5 12 4.5 4.5L19 7" stroke-width="3"/>',
  x: '<path d="m6 6 12 12M6 18 18 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  award: '<path d="M7 3h10v5q0 7-5 7T7 8ZM7 5H2q.3 6 6 6m9-6h5q-.3 6-6 6M12 15v5m-4 1h8"/>',
  heart:
    '<path fill="currentColor" d="M12 20.5 3.3 12A5.66 5.66 0 0 1 11 3.9L12 5l1-1.1a5.66 5.66 0 0 1 7.7 8.1Z"/>',
  acorn:
    '<g transform="rotate(25 12 12)"><path fill="currentColor" stroke="none" d="M12 23C11 20 4.4 20 4.5 11H19.5C19.5 20 13 20 12 23ZM3 8q1-5 9-5t9 5q0 1.6-1.5 1.6h-15Q3 9.6 3 8"/><path d="M11 4q0-2 2-3"/></g>',
  tree: '<path d="M12 2 5 11h3l-5 7h18l-5-7h3zM12 18v4"/>',
  fork: '<path d="M9 22V2m-5 5 5-5 5 5M9 17l12-12M13 5h8v8"/>',
  grip: '<path d="M4 13V9a2 2 0 0 1 4 0v2-6a2 2 0 0 1 4 0v6-7a2 2 0 0 1 4 0v7-5a2 2 0 0 1 4 0v8c0 5-3 8-7 8-3 0-5-1-7-3l-4-5c-1-2 1-3 2-2l4 4"/>',
  walk: '<path d="M9 10l3-4 3 4 4 2m-7-6-2 8 5 2 1 6M10 14l-2 5-4 2"/><circle cx="13.5" cy="3" r="1.7"/>',
  glide: '<path d="m2 6 8 1.8Q12 4 14 7.8L22 6q-4 6-3 12l-7-3-7 3Q6 12 2 6ZM12 15c2 1 2.5 5 0 6"/>',
  fox: '<path d="m3 3 7 4h4l7-4-1.5 8 1 3-8.5 7-8.5-7 1-3zM7 12l2 1m8-1-2 1m-5 6 2-1 2 1"/>',
  hawk: '<path d="M1 5q6 0 10 4l1-2 3 .6-1 1.4q4-4 9-4-2 7-8 9l1 5H8l1-5Q3 12 1 5Z"/>',
  height: '<path d="m7 7 5-5 5 5m-5-5v17m-6 2h12"/>',
  jump: '<path d="M12 20V4m-7 7 7-7 7 7"/>',
  stash: '<path d="M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5M12 3v12m-5-5 5 5 5-5"/>',
  scan: '<path d="M2 12Q12 -3 22 12 12 27 2 12Z"/><circle cx="12" cy="12" r="3.5"/>',
  joystick: '<path d="m9 4 3-2 3 2M4 9l-2 3 2 3m5 5 3 2 3-2m5-5 2-3-2-3" stroke-width=".6"/>',
  rotate:
    '<g transform="rotate(-35 12 12)"><rect x="7" y="3" width="10" height="18" rx="2"/><path d="M12 18h.1"/></g><path d="M2 13q0 8 8 8m4-18q8 0 8 8m-3-3 3 3 1-4"/>',
  restart: '<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6"/>',
  arrow: '<path d="M4 12h16m-7-7 7 7-7 7"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
};
export const icon = (key) =>
  '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">' +
  glyphs[key] +
  '</svg>';
export function populateIcons() {
  for (const node of document.querySelectorAll('[data-icon]')) node.innerHTML = icon(node.dataset.icon);
}
