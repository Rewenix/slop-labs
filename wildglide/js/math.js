export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const sat = (x) => clamp(x, 0, 1);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-dt * k));
export const smooth = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const wrap = (a) => a - TAU * Math.floor((a + Math.PI) / TAU);
export const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y);
export const bearing = (a, b) => Math.atan2(b.x - a.x, a.z - b.z);
export function random(seed) {
  function next() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  next.r = (min, max) => lerp(min, max, next());
  next.pick = (list) => list[Math.floor(next() * list.length)];
  return next;
}
export function timeText(sec) {
  if (sec == null) return '—';
  return Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0');
}
export function bestTime(sec) {
  if (sec == null) return '—';
  const ticks = Math.round(sec * 100);
  return timeText(ticks / 100) + '.' + String(ticks % 100).padStart(2, '0');
}
