// Small signed-distance-field sculpting kit: vectors, noise, primitives, meshing, baking.
#pragma once
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <functional>
#include <string>
#include <thread>
#include <vector>

struct V {
  float x = 0, y = 0, z = 0;
  V() {}
  V(float a, float b, float c) : x(a), y(b), z(c) {}
};
static inline V operator+(V a, V b) { return V(a.x + b.x, a.y + b.y, a.z + b.z); }
static inline V operator-(V a, V b) { return V(a.x - b.x, a.y - b.y, a.z - b.z); }
static inline V operator*(V a, float s) { return V(a.x * s, a.y * s, a.z * s); }
static inline V operator/(V a, V b) { return V(a.x / b.x, a.y / b.y, a.z / b.z); }
static inline V operator*(V a, V b) { return V(a.x * b.x, a.y * b.y, a.z * b.z); }
static inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline V cross(V a, V b) { return V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
static inline float len(V a) { return sqrtf(dot(a, a)); }
static inline V norm(V a) {
  float l = len(a);
  return l > 1e-12f ? a * (1.f / l) : V(0, 1, 0);
}
static inline float clampf(float x, float a, float b) { return x < a ? a : (x > b ? b : x); }
static inline float mixf(float a, float b, float t) { return a + (b - a) * t; }
static inline float sstep(float a, float b, float x) {
  float t = clampf((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
static inline float sq(float x) { return x * x; }
static inline float gauss(float d, float s) { return expf(-0.5f * sq(d / s)); }

static inline float smin(float a, float b, float k) {
  float h = fmaxf(k - fabsf(a - b), 0.f) / k;
  return fminf(a, b) - h * h * k * 0.25f;
}
static inline float smax(float a, float b, float k) { return -smin(-a, -b, k); }

// ---------- noise ----------
static inline uint32_t hash3(int x, int y, int z, uint32_t s = 0) {
  uint32_t h = (uint32_t)x * 0x8da6b343u ^ (uint32_t)y * 0xd8163841u ^ (uint32_t)z * 0xcb1ab31fu ^ s * 0x9e3779b9u;
  h ^= h >> 15;
  h *= 0x2c1b3c6du;
  h ^= h >> 12;
  h *= 0x297a2d39u;
  h ^= h >> 15;
  return h;
}
static inline float h01(uint32_t h) { return (h & 0xffffff) / 16777215.f; }
static float vnoise(V p, uint32_t s = 0) {
  int xi = (int)floorf(p.x), yi = (int)floorf(p.y), zi = (int)floorf(p.z);
  float fx = p.x - xi, fy = p.y - yi, fz = p.z - zi;
  auto q = [](float t) { return t * t * t * (t * (t * 6 - 15) + 10); };
  float u = q(fx), v = q(fy), w = q(fz);
  auto g = [&](int dx, int dy, int dz) {
    uint32_t h = hash3(xi + dx, yi + dy, zi + dz, s);
    V gr(h01(h) * 2 - 1, h01(h * 0x9E3779B1u ^ (h >> 9)) * 2 - 1, h01(h * 0x85EBCA6Bu ^ (h >> 7)) * 2 - 1);
    return dot(gr, V(fx - dx, fy - dy, fz - dz));
  };
  float x00 = mixf(g(0, 0, 0), g(1, 0, 0), u), x10 = mixf(g(0, 1, 0), g(1, 1, 0), u);
  float x01 = mixf(g(0, 0, 1), g(1, 0, 1), u), x11 = mixf(g(0, 1, 1), g(1, 1, 1), u);
  return mixf(mixf(x00, x10, v), mixf(x01, x11, v), w);
}
static float fbm(V p, int oct = 4, uint32_t s = 0) {
  float a = 0.5f, r = 0;
  for (int i = 0; i < oct; i++) {
    r += a * vnoise(p, s + i * 17);
    p = p * 2.03f + V(3.1f, 1.7f, 5.3f);
    a *= 0.5f;
  }
  return r;
}
// Distance to the nearest of a jittered set of points, plus that point's random value.
static float worley(V p, float& id, uint32_t s = 0) {
  int xi = (int)floorf(p.x), yi = (int)floorf(p.y), zi = (int)floorf(p.z);
  float best = 9;
  id = 0;
  for (int dz = -1; dz <= 1; dz++)
    for (int dy = -1; dy <= 1; dy++)
      for (int dx = -1; dx <= 1; dx++) {
        uint32_t h = hash3(xi + dx, yi + dy, zi + dz, s);
        V c(xi + dx + 0.15f + 0.7f * h01(h), yi + dy + 0.15f + 0.7f * h01(h * 0x9E3779B1u ^ (h >> 9)),
            zi + dz + 0.15f + 0.7f * h01(h * 0x85EBCA6Bu ^ (h >> 7)));
        float d = len(p - c);
        if (d < best) {
          best = d;
          id = h01(h * 0xC2B2AE35u ^ (h >> 11));
        }
      }
  return best;
}

// ---------- primitives ----------
static inline float sphere(V p, V c, float r) { return len(p - c) - r; }
static inline float ellipsoid(V p, V r) {
  float k0 = len(p / r), k1 = len(p / (r * r));
  return k1 > 1e-6f ? k0 * (k0 - 1.f) / k1 : -fminf(r.x, fminf(r.y, r.z));
}
static inline float capsule(V p, V a, V b, float r) {
  V pa = p - a, ba = b - a;
  float h = clampf(dot(pa, ba) / dot(ba, ba), 0, 1);
  return len(pa - ba * h) - r;
}
static inline float roundCone(V p, V a, V b, float r1, float r2) {
  V pa = p - a, ba = b - a;
  float h = clampf(dot(pa, ba) / dot(ba, ba), 0, 1);
  return (len(pa - ba * h) - mixf(r1, r2, h)) * 0.97f;
}
static inline V rotZ(V p, float a) {
  float c = cosf(a), s = sinf(a);
  return V(c * p.x - s * p.y, s * p.x + c * p.y, p.z);
}
static inline V rotY(V p, float a) {
  float c = cosf(a), s = sinf(a);
  return V(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
}
static inline V rotX(V p, float a) {
  float c = cosf(a), s = sinf(a);
  return V(p.x, c * p.y - s * p.z, s * p.y + c * p.z);
}

// Super-ellipse cross-section distance (first-order).
static inline float sell(float y, float z, float h, float w, float n) {
  float ay = fabsf(y) / h, az = fabsf(z) / w, mn = fminf(h, w);
  float r = powf(powf(ay, n) + powf(az, n), 1.f / n);
  if (r < 1e-3f) return -mn;
  float k = powf(r, 1 - n), ky = powf(ay, n - 1) / h * k, kz = powf(az, n - 1) / w * k;
  float g = sqrtf(ky * ky + kz * kz);
  return fmaxf((r - 1) / fmaxf(g, 1e-4f), -mn);
}

// Smooth 1-D profile through key stations (monotone cubic, so it never overshoots).
struct Prof {
  std::vector<float> x, y, m;
  Prof() {}
  Prof(std::initializer_list<std::pair<float, float>> k) {
    for (auto& p : k) {
      x.push_back(p.first);
      y.push_back(p.second);
    }
    build();
  }
  Prof(float c) {
    x = {0, 1};
    y = {c, c};
    build();
  }
  void build() {
    int n = x.size();
    std::vector<float> d(n - 1);
    m.assign(n, 0);
    for (int i = 0; i < n - 1; i++) d[i] = (y[i + 1] - y[i]) / (x[i + 1] - x[i]);
    m[0] = d[0];
    m[n - 1] = d[n - 2];
    for (int i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) * 0.5f;
    for (int i = 0; i < n - 1; i++) {
      if (fabsf(d[i]) < 1e-9f) {
        m[i] = m[i + 1] = 0;
        continue;
      }
      float a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
      if (s > 9) {
        float t = 3 / sqrtf(s);
        m[i] = t * a * d[i];
        m[i + 1] = t * b * d[i];
      }
    }
  }
  float operator()(float t) const {
    int n = x.size();
    if (t <= x[0]) return y[0];
    if (t >= x[n - 1]) return y[n - 1];
    int i = 0;
    while (i < n - 2 && t > x[i + 1]) i++;
    float h = x[i + 1] - x[i], u = (t - x[i]) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * y[i] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * y[i + 1] +
           (u3 - u2) * h * m[i + 1];
  }
};

// Curve in the XY plane with an elliptical section: used for claw fingers and hooked shapes.
struct Curve {
  struct K {
    float x, y, h, w;
  };
  std::vector<K> s;
  std::vector<float> acc;
  float total = 0;
  Curve() {}
  Curve(std::initializer_list<K> k, int sub = 14) {
    std::vector<K> c(k);
    int n = c.size();
    auto at = [&](int i) { return c[std::max(0, std::min(n - 1, i))]; };
    for (int i = 0; i < n - 1; i++)
      for (int j = 0; j < sub + (i == n - 2); j++) {
        float t = j / (float)sub;
        K a = at(i - 1), b = at(i), d = at(i + 1), e = at(i + 2);
        auto cr = [&](float p0, float p1, float p2, float p3) {
          return 0.5f * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
                         (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
        };
        s.push_back({cr(a.x, b.x, d.x, e.x), cr(a.y, b.y, d.y, e.y), fmaxf(0.004f, cr(a.h, b.h, d.h, e.h)),
                     fmaxf(0.004f, cr(a.w, b.w, d.w, e.w))});
      }
    acc.push_back(0);
    for (size_t i = 1; i < s.size(); i++) acc.push_back(acc.back() + hypotf(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y));
    total = acc.back();
  }
  K sample(float u, float& tx, float& ty) const {
    float d = clampf(u, 0, 1) * total;
    size_t i = 0;
    while (i < s.size() - 2 && acc[i + 1] < d) i++;
    float t = clampf((d - acc[i]) / fmaxf(acc[i + 1] - acc[i], 1e-6f), 0, 1);
    float dx = s[i + 1].x - s[i].x, dy = s[i + 1].y - s[i].y, l = hypotf(dx, dy);
    tx = dx / l;
    ty = dy / l;
    return {mixf(s[i].x, s[i + 1].x, t), mixf(s[i].y, s[i + 1].y, t), mixf(s[i].h, s[i + 1].h, t),
            mixf(s[i].w, s[i + 1].w, t)};
  }
  // u = 0..1 along the curve, phi = angle around it (0 = +normal side)
  float dist(V p, float n, float& u, float& phi) const {
    float best = 1e9;
    int bi = 0;
    float bt = 0;
    for (size_t i = 0; i + 1 < s.size(); i++) {
      float ax = s[i].x, ay = s[i].y, bx = s[i + 1].x - ax, by = s[i + 1].y - ay;
      float t = clampf(((p.x - ax) * bx + (p.y - ay) * by) / (bx * bx + by * by), 0, 1);
      float d = sq(p.x - ax - bx * t) + sq(p.y - ay - by * t);
      if (d < best) {
        best = d;
        bi = i;
        bt = t;
      }
    }
    float ax = s[bi].x, ay = s[bi].y, bx = s[bi + 1].x - ax, by = s[bi + 1].y - ay, l = hypotf(bx, by);
    float nx = -by / l, ny = bx / l, qx = p.x - ax - bx * bt, qy = p.y - ay - by * bt;
    float side = qx * nx + qy * ny, along = qx * bx / l + qy * by / l;
    float h = mixf(s[bi].h, s[bi + 1].h, bt), w = mixf(s[bi].w, s[bi + 1].w, bt);
    u = (acc[bi] + bt * l) / total;
    phi = atan2f(p.z / w, side / h);
    float d = sell(side, p.z, h, w, n);
    if (fabsf(along) > 1e-4f) {  // past an end: round it off
      float o = fmaxf(d, 0.f);
      float r = fminf(h, w);
      float k = hypotf(along, fmaxf(d + r, 0.f)) - r;
      (void)o;
      d = fmaxf(d, k);
    }
    return d;
  }
};

// Distance to a 2-D polyline
struct Poly {
  std::vector<std::pair<float, float>> p;
  Poly() {}
  Poly(std::initializer_list<std::pair<float, float>> k, int sub = 8) {
    std::vector<std::pair<float, float>> c(k);
    int n = c.size();
    auto at = [&](int i) { return c[std::max(0, std::min(n - 1, i))]; };
    for (int i = 0; i < n - 1; i++)
      for (int j = 0; j < sub + (i == n - 2); j++) {
        float t = j / (float)sub;
        auto a = at(i - 1), b = at(i), d = at(i + 1), e = at(i + 2);
        auto cr = [&](float p0, float p1, float p2, float p3) {
          return 0.5f * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
                         (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
        };
        p.push_back({cr(a.first, b.first, d.first, e.first), cr(a.second, b.second, d.second, e.second)});
      }
  }
  float dist(float x, float z, float* along = nullptr) const {
    float best = 1e9, bu = 0;
    for (size_t i = 0; i + 1 < p.size(); i++) {
      float ax = p[i].first, ay = p[i].second, bx = p[i + 1].first - ax, by = p[i + 1].second - ay;
      float t = clampf(((x - ax) * bx + (z - ay) * by) / (bx * bx + by * by + 1e-12f), 0, 1);
      float d = sq(x - ax - bx * t) + sq(z - ay - by * t);
      if (d < best) {
        best = d;
        bu = (i + t) / (p.size() - 1);
      }
    }
    if (along) *along = bu;
    return sqrtf(best);
  }
  std::pair<float, float> at(float u) const {
    float f = clampf(u, 0, 1) * (p.size() - 1);
    int i = std::min((int)f, (int)p.size() - 2);
    f -= i;
    return {mixf(p[i].first, p[i + 1].first, f), mixf(p[i].second, p[i + 1].second, f)};
  }
};

// ---------- meshing ----------
typedef std::function<float(V)> Sdf;
struct Mesh {
  std::vector<V> p, n;
  std::vector<uint32_t> i;
};

template <class F>
static void parallel(int n, F f) {
  int T = std::max(1u, std::thread::hardware_concurrency());
  std::atomic<int> k(0);
  std::vector<std::thread> t;
  for (int j = 0; j < T; j++)
    t.emplace_back([&] {
      int i;
      while ((i = k++) < n) f(i);
    });
  for (auto& x : t) x.join();
}
static inline V grad(const Sdf& f, V p, float e) {
  // tetrahedral differences: four taps, no bias along the axes
  float a = f(V(p.x + e, p.y - e, p.z - e)), b = f(V(p.x - e, p.y - e, p.z + e)), c = f(V(p.x - e, p.y + e, p.z - e)),
        d = f(V(p.x + e, p.y + e, p.z + e));
  return V(a - b - c + d, -a - b + c + d, -a + b - c + d) * (0.25f / e);
}

static Mesh meshSdf(const Sdf& f, V lo, V hi, float h, int relax = 6) {
  const int B = 8;
  int bx = (int)ceilf((hi.x - lo.x) / (h * B)), by = (int)ceilf((hi.y - lo.y) / (h * B)),
      bz = (int)ceilf((hi.z - lo.z) / (h * B));
  int nx = bx * B + 1, ny = by * B + 1, nz = bz * B + 1;
  std::vector<float> g((size_t)nx * ny * nz, 1e3f);
  auto id = [&](int x, int y, int z) { return (size_t)z * ny * nx + (size_t)y * nx + x; };
  std::vector<uint8_t> act((size_t)bx * by * bz, 0);
  float R = 0.5f * B * h * 1.7321f;
  parallel(bz, [&](int k) {
    for (int j = 0; j < by; j++)
      for (int i = 0; i < bx; i++) {
        V c(lo.x + (i + 0.5f) * B * h, lo.y + (j + 0.5f) * B * h, lo.z + (k + 0.5f) * B * h);
        float d = f(c);
        if (fabsf(d) < R * 1.9f)
          act[(size_t)k * by * bx + j * bx + i] = 1;
        else if (d < 0)
          act[(size_t)k * by * bx + j * bx + i] = 2;
      }
  });
  for (int k = 0; k < bz; k++)
    for (int j = 0; j < by; j++)
      for (int i = 0; i < bx; i++)
        if (act[(size_t)k * by * bx + j * bx + i] == 2)
          for (int z = 0; z <= B; z++)
            for (int y = 0; y <= B; y++)
              for (int x = 0; x <= B; x++) g[id(i * B + x, j * B + y, k * B + z)] = -1e3f;
  parallel(nz, [&](int z) {
    for (int y = 0; y < ny; y++)
      for (int x = 0; x < nx; x++) {
        bool on = false;
        for (int c = 0; c < 8 && !on; c++) {
          int i = (x - (c & 1)) / B, j = (y - ((c >> 1) & 1)) / B, k = (z - ((c >> 2) & 1)) / B;
          if (x - (c & 1) < 0 || y - ((c >> 1) & 1) < 0 || z - ((c >> 2) & 1) < 0 || i >= bx || j >= by || k >= bz)
            continue;
          on = act[(size_t)k * by * bx + j * bx + i] == 1;
        }
        if (on) g[id(x, y, z)] = f(V(lo.x + x * h, lo.y + y * h, lo.z + z * h));
      }
  });
  Mesh m;
  std::vector<int> vi((size_t)nx * ny * nz, -1);
  for (int z = 0; z < nz - 1; z++)
    for (int y = 0; y < ny - 1; y++)
      for (int x = 0; x < nx - 1; x++) {
        float c[8];
        int s = 0;
        for (int k = 0; k < 8; k++) {
          c[k] = g[id(x + (k & 1), y + ((k >> 1) & 1), z + ((k >> 2) & 1))];
          if (c[k] < 0) s++;
        }
        if (s == 0 || s == 8) continue;
        static const int E[12][2] = {{0, 1}, {2, 3}, {4, 5}, {6, 7}, {0, 2}, {1, 3},
                                     {4, 6}, {5, 7}, {0, 4}, {1, 5}, {2, 6}, {3, 7}};
        V a;
        int n = 0;
        for (auto& e : E) {
          float u = c[e[0]], v = c[e[1]];
          if ((u < 0) == (v < 0)) continue;
          float t = u / (u - v);
          V p0(e[0] & 1, (e[0] >> 1) & 1, (e[0] >> 2) & 1), p1(e[1] & 1, (e[1] >> 1) & 1, (e[1] >> 2) & 1);
          a = a + p0 + (p1 - p0) * t;
          n++;
        }
        a = a * (1.f / n);
        vi[id(x, y, z)] = m.p.size();
        m.p.push_back(V(lo.x + (x + a.x) * h, lo.y + (y + a.y) * h, lo.z + (z + a.z) * h));
      }
  auto quad = [&](int a, int b, int c, int d, bool fl) {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (fl) std::swap(b, d);
    if (len(m.p[a] - m.p[c]) <= len(m.p[b] - m.p[d])) {
      for (int q : {a, b, c, a, c, d}) m.i.push_back(q);
    } else {
      for (int q : {a, b, d, b, c, d}) m.i.push_back(q);
    }
  };
  for (int z = 1; z < nz - 1; z++)
    for (int y = 1; y < ny - 1; y++)
      for (int x = 1; x < nx - 1; x++) {
        float a = g[id(x, y, z)];
        if ((a < 0) != (g[id(x + 1, y, z)] < 0))
          quad(vi[id(x, y - 1, z - 1)], vi[id(x, y, z - 1)], vi[id(x, y, z)], vi[id(x, y - 1, z)], !(a < 0));
        if ((a < 0) != (g[id(x, y + 1, z)] < 0))
          quad(vi[id(x - 1, y, z - 1)], vi[id(x - 1, y, z)], vi[id(x, y, z)], vi[id(x, y, z - 1)], !(a < 0));
        if ((a < 0) != (g[id(x, y, z + 1)] < 0))
          quad(vi[id(x - 1, y - 1, z)], vi[id(x, y - 1, z)], vi[id(x, y, z)], vi[id(x - 1, y, z)], !(a < 0));
      }
  // Even out the triangles, then snap every vertex back on to the true surface.
  int nv = m.p.size();
  auto project = [&](V p) {
    for (int k = 0; k < 3; k++) {
      float d = f(p);
      if (fabsf(d) < 1e-5f) break;
      V q = grad(f, p, h * 0.25f);
      float l = dot(q, q);
      if (l < 1e-6f) break;
      V s = q * (d / l);
      float sl = len(s);
      if (sl > h) s = s * (h / sl);
      p = p - s;
    }
    return p;
  };
  for (int it = 0; it <= relax; it++) {
    if (it) {
      std::vector<V> acc(nv);
      std::vector<float> cnt(nv, 0);
      for (size_t t = 0; t < m.i.size(); t += 3)
        for (int e = 0; e < 3; e++) {
          int a = m.i[t + e], b = m.i[t + (e + 1) % 3];
          acc[a] = acc[a] + m.p[b];
          cnt[a]++;
          acc[b] = acc[b] + m.p[a];
          cnt[b]++;
        }
      for (int v = 0; v < nv; v++)
        if (cnt[v] > 0) m.p[v] = m.p[v] * 0.5f + acc[v] * (0.5f / cnt[v]);
    }
    parallel((nv + 1023) / 1024, [&](int b) {
      for (int v = b * 1024; v < std::min(nv, (b + 1) * 1024); v++) m.p[v] = project(m.p[v]);
    });
  }
  m.n.resize(nv);
  parallel((nv + 1023) / 1024, [&](int b) {
    for (int v = b * 1024; v < std::min(nv, (b + 1) * 1024); v++) m.n[v] = norm(grad(f, m.p[v], h * 0.35f));
  });
  return m;
}

// Keep only pieces bigger than a sliver (stray islands come from thin features).
static void dropIslands(Mesh& m) {
  int n = m.p.size();
  std::vector<int> r(n);
  for (int i = 0; i < n; i++) r[i] = i;
  std::function<int(int)> find = [&](int a) {
    while (r[a] != a) a = r[a] = r[r[a]];
    return a;
  };
  for (size_t t = 0; t < m.i.size(); t += 3) {
    int a = find(m.i[t]), b = find(m.i[t + 1]), c = find(m.i[t + 2]);
    r[b] = a;
    r[find(c)] = find(a);
  }
  std::vector<int> cnt(n, 0);
  int big = 0;
  for (int i = 0; i < n; i++) cnt[find(i)]++;
  for (int i = 0; i < n; i++) big = std::max(big, cnt[i]);
  std::vector<uint32_t> out;
  for (size_t t = 0; t < m.i.size(); t += 3)
    if (cnt[find(m.i[t])] > big / 200)
      for (int e = 0; e < 3; e++) out.push_back(m.i[t + e]);
  if (out.size() != m.i.size()) fprintf(stderr, "    dropped %zu stray triangles\n", (m.i.size() - out.size()) / 3);
  m.i.swap(out);
}
