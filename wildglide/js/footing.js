import { Vector3 } from '../vendor/three.module.min.js';
import { lerp, smooth } from './math.js';
import { STEP_HEIGHT } from './motion.js';

// The movement capsule stands on one surface. In third person each
// foot, the muzzle and the trailing brush can meet different surfaces.
const { abs, sin, cos, max, sqrt, sign } = Math;

export class Footing {
  constructor(world) {
    this.world = world;
    this.normal = new Vector3();
    this.soil = new Vector3();
    this.position = new Vector3();
    this.solids = [];
    this.boxes = [];
    this.stones = [];
    for (const site of world.landmarks) {
      const c = cos(site.angle),
        s = sin(site.angle);
      for (const b of site.colliders || []) {
        this.solids.push({
          x: site.x + b.x * c + b.z * s,
          z: site.z - b.x * s + b.z * c,
          w: b.w / 2,
          d: b.d / 2,
          c,
          s,
          bottom: site.y + b.bottom,
          top: site.y + b.top,
          slope: b.slope || 0,
        });
      }
    }
  }
  nearby(p) {
    this.boxes.length = this.stones.length = 0;
    for (const b of this.solids) {
      if (p.y > b.top + 1.9 || p.y < b.bottom - 2.2) continue;
      const x = p.x - b.x,
        z = p.z - b.z;
      if (abs(x * b.c - z * b.s) < b.w + 1.9 && abs(x * b.s + z * b.c) < b.d + 1.9) this.boxes.push(b);
    }
    for (const r of this.world.rocks) {
      if (p.y - r.y < r.r * r.k + 1.9 && abs(p.x - r.x) < r.r + 1.9 && abs(p.z - r.z) < r.r + 1.9)
        this.stones.push(r);
    }
    // Fit the animal to the grade over its body length. Following every
    // bump under a single paw would rock the spine from side to side.
    this.normal.set(0, 1, 0);
    this.position.copy(p);
    this.terrain = p.mode === 'ground' && !p.water && !p.support && abs(p.y - p.ground) < 0.02;
    const built = p.mode === 'ground' && p.support === true;
    this.ramp = built && this.boxes.some((b) => b.slope);
    this.platform = built && !this.ramp;
    this.steps =
      (this.terrain || this.platform) && this.boxes.some((b) => !b.slope && abs(b.top - p.y) <= STEP_HEIGHT);
    if (this.terrain) {
      const { x, z } = p;
      const height = this.world.height;
      const r = 0.37;
      this.normal
        .set(height(x - r, z) - height(x + r, z), 2 * r, height(x, z - r) - height(x, z + r))
        .normalize();
      this.soil.copy(this.normal);
    }
    if (this.steps) {
      // Lean into a step as the forepaws reach it. Each paw still
      // uses the normal of the particular surface carrying its weight.
      const { x, z, y } = p;
      const sample = (a, b) => this.stepTop(a, b, max(y - STEP_HEIGHT, this.world.height(a, b)), y);
      const r = 0.4;
      this.normal
        .set(sample(x - r, z) - sample(x + r, z), 2 * r, sample(x, z - r) - sample(x, z + r))
        .normalize();
    } else if (this.ramp) {
      // Physics steps across the highest overlapping slab. The spine
      // and paws follow the continuous slope of the paving.
      this.position.y = this.height(p, p.y, this.normal);
    }
  }
  // Sample only reachable steps. Start raising the toes a little
  // before the edge so the tips clear the riser on the way up.
  stepTop(x, z, floor, standingY, lead = 0) {
    let height = floor;
    for (const b of this.boxes) {
      if (b.slope || b.top <= floor || b.top > standingY + STEP_HEIGHT) continue;
      const dx = x - b.x,
        dz = z - b.z;
      const edge = max(abs(dx * b.c - dz * b.s) - b.w, abs(dx * b.s + dz * b.c) - b.d);
      if (edge <= 0) height = max(height, b.top);
      else if (edge < lead) height = max(height, lerp(floor, b.top, smooth(lead, 0.015, edge)));
    }
    return height;
  }
  // Sample the surface under a paw, including the uphill side of a
  // bridge slab. Don't stretch down over an edge or up onto a railing.
  height(point, standingY, normal) {
    const { x, z } = point;
    let h = this.world.height(x, z);
    if (this.terrain) normal.copy(this.soil);
    else normal.set(0, 1, 0);
    for (const rock of this.stones) {
      const dx = x - rock.x,
        dz = z - rock.z;
      const q = rock.r * rock.r - dx * dx - dz * dz;
      if (q <= 0) continue;
      const top = rock.y + rock.k * sqrt(q);
      if (top > h && top < standingY + 0.29) {
        h = top;
        normal.set(dx, sqrt(q) / rock.k, dz).normalize();
      }
    }
    for (const b of this.boxes) {
      const dx = x - b.x,
        dz = z - b.z,
        u = dx * b.c - dz * b.s;
      if (abs(u) > b.w || abs(dx * b.s + dz * b.c) > b.d) continue;
      const top = b.top + b.slope * u;
      if (top > h && top < standingY + 0.29) {
        h = top;
        normal.set(-b.slope * b.c, 1, b.slope * b.s).normalize();
      }
    }
    if (abs(h - standingY) < (this.terrain ? 0.76 : 0.29)) return h;
    normal.set(0, 1, 0);
    return standingY;
  }
  clear(point, radius) {
    for (const rock of this.stones) {
      const dx = point.x - rock.x,
        dz = point.z - rock.z;
      const q = rock.r * rock.r - dx * dx - dz * dz;
      if (q > 0) point.y = max(point.y, rock.y + rock.k * sqrt(q) + radius);
    }
    for (const b of this.boxes) {
      const dx = point.x - b.x,
        dz = point.z - b.z;
      const u = dx * b.c - dz * b.s,
        v = dx * b.s + dz * b.c;
      const across = b.w + radius - abs(u),
        along = b.d + radius - abs(v);
      if (across <= 0 || along <= 0) continue;
      const rise = b.top + b.slope * u + radius - point.y;
      const fall = point.y + radius - b.bottom;
      if (rise <= 0 || fall <= 0) continue;
      // The seam between consecutive steps isn't a wall.
      if (rise <= radius + 0.122 && rise <= fall) point.y += rise;
      else if (fall <= across && fall <= along && fall <= rise) point.y -= fall;
      else if (rise <= across && rise <= along) point.y += rise;
      else if (across <= along) {
        const push = across * (sign(u) || 1);
        point.x += push * b.c;
        point.z -= push * b.s;
      } else {
        const push = along * (sign(v) || 1);
        point.x += push * b.s;
        point.z += push * b.c;
      }
    }
  }
}
