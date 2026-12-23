import { noise, smoothstep } from './math.js';

export const WATER_LEVEL = -0.12;
export const WALK_RADIUS = 5.2;
export const SHORE_LIMIT = -4.3;

/** Sand height. The mesh, the feet and every prop all read from this one function. */
export function groundHeight(x, z) {
  let h = 0.045 * Math.sin(x * 0.62 + z * 0.27) * Math.sin(z * 0.51 - x * 0.19)
    + 0.012 * Math.sin(x * 2.6 + 1.4 * Math.sin(z * 1.1));
  const wade = -4.5 - z;
  if (wade > 0) h = h * (1 - 0.8 * smoothstep(0, 1.5, wade)) - 0.16 * wade * smoothstep(0, 1, wade);
  // Dunes rise well outside the walking area.
  const r = Math.hypot(x, z);
  h += smoothstep(9, 22, r) * smoothstep(-5, 1, z) * (0.5 + 1.3 * noise(x * 0.17, 0, z * 0.17));
  return Math.max(h, -2.2);
}
