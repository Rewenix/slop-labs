// Carcinus maenas, sculpted as signed distance fields.
// Units are centimetres. Body frame: +x crab's left, +y up, +z forward.
// Limb segments: proximal joint at the origin, segment runs along +x, +y dorsal.
#include "core.h"

// ------------------------------------------------------------------ carapace
struct Outline {
  static constexpr float X0 = -0.6f, Z0 = -3.8f, H = 0.0125f;
  int nx = 430, nz = 610;
  std::vector<float> d, s;
  Outline() {
    typedef std::pair<float, float> P;
    std::vector<P> c;
    auto line = [&](std::initializer_list<P> k) {
      Poly q(k, 10);
      for (auto& a : q.p) c.push_back(a);
    };
    auto bez = [&](P a, P m, P b) {
      for (int i = 1; i <= 10; i++) {
        float t = i / 10.f, u = 1 - t;
        c.push_back({u * u * a.first + 2 * u * t * m.first + t * t * b.first,
                     u * u * a.second + 2 * u * t * m.second + t * t * b.second});
      }
    };
    // three lobes between the eyes, then the orbit
    line({{0, 3.10},
          {0.15, 3.08},
          {0.29, 2.98},
          {0.38, 2.90},
          {0.48, 2.96},
          {0.69, 3.03},
          {0.90, 2.98},
          {1.07, 2.86},
          {1.21, 2.78}});
    line({{1.21, 2.78}, {1.25, 2.62}, {1.40, 2.46}, {1.64, 2.38}, {1.88, 2.42}, {2.03, 2.54}, {2.20, 2.78}});
    // five anterolateral teeth, each hooked forward
    P t[5] = {{2.21f, 2.80f}, {2.95f, 2.33f}, {3.49f, 1.78f}, {3.86f, 1.15f}, {4.24f, 0.52f}};
    P n[4] = {{2.67f, 2.17f}, {3.17f, 1.65f}, {3.545f, 1.04f}, {3.78f, 0.42f}};
    P m[4] = {{2.63f, 2.58f}, {3.28f, 2.02f}, {3.72f, 1.42f}, {3.97f, 0.80f}};
    for (int i = 0; i < 4; i++) {
      bez(t[i], m[i], n[i]);
      P a = n[i], b = t[i + 1];
      bez(a, {(a.first + b.first) * .5f + .03f, (a.second + b.second) * .5f - .05f}, b);
    }
    line({{4.24, 0.52},
          {4.08, 0.18},
          {3.78, -0.20},
          {3.28, -0.84},
          {2.70, -1.58},
          {2.22, -2.20},
          {1.94, -2.62},
          {1.66, -2.88},
          {1.20, -3.00},
          {0.60, -3.05},
          {0, -3.06}});
    d.resize(nx * nz);
    s.resize(nx * nz);
    parallel(nz, [&](int j) {
      for (int i = 0; i < nx; i++) {
        float x = X0 + i * H, z = Z0 + j * H, b = 1e9;
        bool in = false;
        int N = c.size();
        for (int sgn = 0; sgn < 2; sgn++)
          for (int k = 0; k < N - 1; k++) {
            float sx = sgn ? -1 : 1, ax = c[k].first * sx, az = c[k].second, bx = c[k + 1].first * sx,
                  bz = c[k + 1].second;
            float ex = bx - ax, ez = bz - az,
                  u = clampf(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez + 1e-12f), 0, 1);
            b = fminf(b, sq(x - ax - ex * u) + sq(z - az - ez * u));
            if ((az > z) != (bz > z) && x < ax + (z - az) / (bz - az) * ex) in = !in;
          }
        d[j * nx + i] = in ? -sqrtf(b) : sqrtf(b);
      }
    });
    // blurred copy for the broad ventral slopes, so tooth creases do not run inwards
    std::vector<float> t1(nx * nz);
    int R = 16;
    std::vector<float> w;
    float ws = 0;
    for (int k = -R; k <= R; k++) {
      w.push_back(gauss(k, 7));
      ws += w.back();
    }
    parallel(nz, [&](int j) {
      for (int i = 0; i < nx; i++) {
        float a = 0;
        for (int k = -R; k <= R; k++) a += w[k + R] * d[j * nx + std::min(nx - 1, std::max(0, i + k))];
        t1[j * nx + i] = a / ws;
      }
    });
    parallel(nz, [&](int j) {
      for (int i = 0; i < nx; i++) {
        float a = 0;
        for (int k = -R; k <= R; k++) a += w[k + R] * t1[std::min(nz - 1, std::max(0, j + k)) * nx + i];
        s[j * nx + i] = a / ws;
      }
    });
  }
  float look(const std::vector<float>& g, float x, float z) const {
    float u = (fabsf(x) - X0) / H, v = (z - Z0) / H;
    float cu = clampf(u, 0, nx - 1.001f), cv = clampf(v, 0, nz - 1.001f);
    int i = (int)cu, j = (int)cv;
    float a = cu - i, b = cv - j;
    float r = mixf(mixf(g[j * nx + i], g[j * nx + i + 1], a), mixf(g[(j + 1) * nx + i], g[(j + 1) * nx + i + 1], a), b);
    return r + H * hypotf(u - cu, v - cv);
  }
  float sd(float x, float z) const { return look(d, x, z); }
  float sm(float x, float z) const { return look(s, x, z); }
};
static Outline* OL;

static const Prof YC{{-3.06, 0.16}, {-2.6, 0.46}, {-2, 0.80},  {-1, 1.13},  {0, 1.26},
                     {1, 1.22},     {2, 1.00},    {2.6, 0.78}, {3.10, 0.55}};
static const Poly cervical{{0.0, -0.20}, {0.42, -0.14}, {0.72, 0.12}, {1.20, 0.50},
                           {1.80, 0.92}, {2.40, 1.18},  {3.05, 1.46}};
static const Poly cardiac{{0.50, -0.14}, {0.62, -0.55}, {0.56, -1.05}, {0.70, -1.60}, {1.02, -2.10}};
static const Poly gastric{{1.32, 2.30}, {1.52, 1.75}, {1.42, 1.15}, {1.18, 0.56}};
static const Poly ridge{{4.00, 0.44}, {3.45, 0.60}, {2.90, 0.62}, {2.38, 0.36}, {1.98, -0.04}, {1.62, -0.40}};

static float regions(float x, float z) {
  auto G = [&](float cx, float cz, float sx, float sz, float a) {
    return a * expf(-0.5f * (sq((x - cx) / sx) + sq((z - cz) / sz)));
  };
  float r = 0;
  r += G(0.80, 1.52, 0.46, 0.52, 0.085) + G(0.46, 2.38, 0.24, 0.17, 0.05) + G(0, 0.72, 0.52, 0.55, 0.06);
  r += G(2.25, 1.86, 0.42, 0.32, 0.07) + G(2.95, 0.56, 0.62, 0.27, 0.105) + G(1.95, -0.38, 0.62, 0.55, 0.11);
  r += G(1.62, -1.62, 0.62, 0.60, 0.075) + G(0, -0.92, 0.36, 0.42, 0.10) + G(0, -2.05, 0.62, 0.36, 0.035);
  r += G(0.62, 1.95, 0.24, 0.22, 0.040) + G(1.08, 1.66, 0.22, 0.24, 0.045) + G(0.86, 1.10, 0.24, 0.20, 0.035) +
       G(1.88, 1.62, 0.20, 0.24, 0.045) + G(2.62, 1.40, 0.24, 0.16, 0.050);
  r += G(3.35, 0.78, 0.26, 0.15, 0.045) + G(2.55, 0.72, 0.26, 0.17, 0.040) + G(2.70, 0.05, 0.34, 0.20, 0.045) +
       G(1.55, 0.20, 0.22, 0.20, 0.050) + G(2.35, -0.72, 0.30, 0.26, 0.035);
  r += G(1.35, -0.98, 0.22, 0.30, 0.050) + G(1.95, -1.42, 0.30, 0.26, 0.030) + G(0.24, -0.66, 0.16, 0.18, 0.030) +
       G(0.28, -1.12, 0.16, 0.22, 0.035) + G(1.10, -2.45, 0.34, 0.16, 0.030) + G(0.30, 1.30, 0.16, 0.40, 0.025);
  r += 0.040f * fbm(V(x * 1.35f, 0.3f, z * 1.35f), 3, 71) + 0.020f * fbm(V(x * 3.4f, 1.3f, z * 3.4f), 3, 73);
  return r;
}
static float grooves(float x, float z) {
  // the furrows wander and deepen unevenly, like the muscle scars they are
  float wx = x + 0.07f * fbm(V(x * 2.2f, 4.f, z * 2.2f), 3, 81),
        wz = z + 0.07f * fbm(V(x * 2.2f, 9.f, z * 2.2f), 3, 83), uc, uk;
  float dc = cervical.dist(wx, wz, &uc), dk = cardiac.dist(wx, wz, &uk);
  float g = mixf(0.115f, 0.050f, sstep(.25f, 1.f, uc)) * gauss(dc, mixf(0.085f, 0.13f, uc)) +
            0.105f * sstep(1.05f, .55f, uk) * gauss(dk, 0.085f) + 0.045f * gauss(gastric.dist(wx, wz), 0.12f);
  g += 0.060f * gauss(hypotf(wx - 0.56f, wz + 0.10f), 0.13f) +
       0.030f * gauss(hypotf(wx - 1.42f, (wz + 1.30f) * .7f), 0.09f);
  if (z > 1.7f) g += 0.03f * gauss(x, 0.07f) * sstep(1.7f, 2.2f, z);
  return g;
}
// Larger pearly tubercles: the curved branchial row, the cardiac pairs, a few on the front.
struct Tub {
  float x, z, r;
};
static std::vector<Tub> TUB;
static void buildTubercles() {
  float us[] = {0.10, 0.20, 0.30, 0.41, 0.52, 0.63, 0.73, 0.84, 0.94};
  float rs[] = {0.050, 0.062, 0.070, 0.080, 0.072, 0.084, 0.070, 0.078, 0.060};
  for (int i = 0; i < 9; i++) {
    auto p = ridge.at(us[i]);
    TUB.push_back({p.first + 0.03f * (i % 2 ? 1 : -1), p.second + 0.05f * (i % 3 - 1), rs[i]});
  }
  TUB.push_back({1.16, -0.52, 0.085});
  TUB.push_back({1.02, -0.70, 0.065});
  TUB.push_back({0.88, -1.22, 0.080});
  TUB.push_back({0.97, -1.38, 0.060});
  TUB.push_back({0.36, 2.42, 0.052});
  TUB.push_back({0.56, 2.36, 0.046});
  TUB.push_back({2.30, 1.98, 0.050});
  TUB.push_back({2.52, 1.80, 0.045});
}
static float tubercles(float x, float z, float* mask = nullptr) {
  float h = 0, m = 0;
  for (auto& t : TUB) {
    float d2 = sq(x - t.x) + sq(z - t.z);
    if (d2 > sq(t.r * 2.4f)) continue;
    float k = 1 - d2 / sq(t.r * 1.25f);
    if (k > 0) h = fmaxf(h, t.r * 0.62f * sqrtf(k));
    m = fmaxf(m, sstep(t.r * 1.45f, t.r * 0.8f, sqrtf(d2)));
  }
  if (mask) *mask = m;
  return h;
}
static float domeSmooth(float x, float z) {
  float ax = fabsf(x);
  return YC(z) - 0.052f * ax * ax - 0.00062f * sq(ax * ax);
}

static const V EYE_ORBIT(1.66f, 0.36f, 2.66f);
static const V COXA[5] = {V(1.42f, -0.78f, 1.36f), V(1.86f, -0.88f, 0.52f), V(1.98f, -0.90f, -0.34f),
                          V(1.84f, -0.86f, -1.16f), V(1.50f, -0.70f, -1.92f)};
static const float COXA_YAW[5] = {0.86f, 0.46f, 0.06f, -0.38f, -0.86f};

static float sdCarapace(V p) {
  float ax = fabsf(p.x);
  if (ax > 5 || fabsf(p.z) > 4 || p.y > 2.4f || p.y < -2.6f) {
    V q(fmaxf(ax - 4, 0), fmaxf(fabsf(p.y) - 1.4f, 0), fmaxf(fabsf(p.z) - 3, 0));
    return len(q) + 0.05f;
  }
  float d2 = OL->sd(ax, p.z), di = fmaxf(-d2, 0.f), ds = fmaxf(-OL->sm(ax, p.z), 0.f);
  float base = domeSmooth(ax, p.z), rim = expf(-di / 0.085f);
  float fade = sstep(0.0f, 0.35f, di);
  float top =
      base + (regions(ax, p.z) - grooves(ax, p.z)) * fade + tubercles(ax, p.z) * sstep(0.02f, 0.1f, di) - 0.15f * rim;
  // fine raised bead along the hind margins
  float rear = sstep(0.55f, 0.0f, p.z);
  top += 0.028f * gauss(di - 0.085f, 0.03f) * rear;
  // front face is steep, flanks shelve in towards the leg bases
  float ff = sstep(1.0f, 2.3f, p.z), fr = sstep(-1.6f, -2.7f, p.z);
  float edge = 0.07f + 0.27f * (1 - expf(-di / 0.12f));
  auto Tfun = [&](float q) {
    float Tl = 0.78f * (1 - expf(-q / 0.30f)) + 0.78f * sstep(0.30f, 2.0f, q),
          Tf = 1.00f * (1 - expf(-q / 0.35f)) + 1.25f * sstep(0.20f, 1.50f, q),
          Tr = 0.55f * (1 - expf(-q / 0.20f)) + 0.55f * sstep(0.10f, 1.0f, q);
    return mixf(mixf(Tl, Tr, fr), Tf, ff);
  };
  float T = edge + Tfun(ds), slope = (Tfun(ds + .02f) - Tfun(fmaxf(ds - .02f, 0.f))) / .04f + 2.2f * expf(-di / 0.12f);
  float bot = fmaxf(base - T, -1.36f + 0.04f * ax * ax);
  // pleural sutures and wrinkles on the underside flanks
  bot += (0.040f * gauss(ds - 0.62f - 0.10f * sinf(p.z * 1.4f), 0.035f) + 0.022f * gauss(ds - 1.10f, 0.05f) +
          0.016f * fbm(p * 3.1f, 3, 91)) *
         (1 - ff);
  float a = (p.y - top) * 0.93f, b = (bot - p.y) / sqrtf(1 + slope * slope * 0.9f);
  float d = smax(a, b, 0.05f);
  d = smax(d, d2, 0.045f);
  // eye sockets with a raised lip
  V e = V(ax, p.y, p.z) - EYE_ORBIT;
  float s = ellipsoid(rotY(e, -0.25f), V(0.47f, 0.31f, 0.46f));
  d -= 0.032f * gauss(s - 0.035f, 0.035f) * sstep(-0.2f, 0.1f, e.y + 0.25f);
  d = smax(d, -s, 0.05f);
  // pits for the antennules, socket for the antenna
  d = smax(d, -ellipsoid(V(ax - 0.44f, p.y - 0.20f, p.z - 2.98f), V(0.27f, 0.12f, 0.24f)), 0.05f);
  d = smax(d, -ellipsoid(V(ax - 1.09f, p.y - 0.15f, p.z - 2.76f), V(0.13f, 0.12f, 0.16f)), 0.04f);
  // shallow frame that the mouthparts close against
  V m = rotX(V(ax, p.y + 0.80f, p.z - 2.46f), -0.62f);
  V q(fabsf(m.x) - 0.84f, fabsf(m.y) - 0.66f, fabsf(m.z) - 0.16f);
  float box = len(V(fmaxf(q.x, 0), fmaxf(q.y, 0), fmaxf(q.z, 0))) + fminf(fmaxf(q.x, fmaxf(q.y, q.z)), 0) - 0.06f;
  d = smax(d, -box, 0.06f);
  // room for the leg bases
  for (int i = 0; i < 5; i++) {
    V c = V(ax, p.y, p.z) - COXA[i];
    float r = i == 0 ? 0.62f : 0.50f;
    d = smax(d, -(len(c) - r), 0.10f);
  }
  return d;
}

// ------------------------------------------------------------------ sternum and folded abdomen
static const Poly STER{{0, 1.80},     {0.50, 1.72},  {0.96, 1.40},  {1.42, 0.92},  {1.62, 0.20},
                       {1.64, -0.60}, {1.50, -1.40}, {1.18, -2.10}, {0.92, -2.62}, {0, -2.90}};
static const Prof ABW{{-3.1, 0.95}, {-2.75, 1.08}, {-2.35, 0.92}, {-1.9, 0.66}, {-1.2, 0.47},
                      {-0.3, 0.37}, {0.35, 0.28},  {0.68, 0.16},  {0.80, 0.02}};
static float sdSternum(V p) {
  float ax = fabsf(p.x);
  float dd = STER.dist(ax, p.z);
  bool in = false;
  {
    float x = ax, z = p.z;
    int N = STER.p.size();
    for (int k = 0; k < N - 1; k++) {
      float az = STER.p[k].second, bz = STER.p[k + 1].second;
      if ((az > z) != (bz > z) && x < STER.p[k].first + (z - az) / (bz - az) * (STER.p[k + 1].first - STER.p[k].first))
        in = !in;
    }
  }
  float o = in ? -dd : dd;
  float bot = -1.40f + 0.055f * ax * ax + 0.028f * sq(p.z + 0.4f) + 0.16f * sq(fmaxf(-p.z - 1.9f, 0));
  static const float sut[5] = {1.02f, 0.34f, -0.42f, -1.16f, -1.84f};
  float g = 0;
  for (float s : sut) g += gauss(p.z - s - 0.10f * (ax - 0.8f), 0.045f);
  bot += 0.055f * g * sstep(0.30f, 0.6f, ax);
  // the abdomen is a jointed flap tucked up along the midline
  float aw = ABW(p.z), ed = aw - ax;
  float lift = 0.12f * sstep(0.0f, 0.10f, ed) * sstep(0.82f, 0.70f, p.z);
  static const float seg[6] = {-2.62f, -2.28f, -1.86f, -0.98f, -0.34f, 0.26f};
  float ag = 0;
  for (float s : seg) ag += gauss(p.z - s, 0.035f);
  bot -= lift * (1 - 0.45f * clampf(ag, 0, 1)) - 0.03f * gauss(ed, 0.05f);
  float d = smax((bot - p.y) * 0.85f, p.y + 0.35f, 0.1f);
  d = smax(d, o, 0.22f);
  // first abdominal rings curl out from under the rear of the shell
  float tail = ellipsoid(p - V(0, -0.46f, -2.12f), V(1.08f, 0.52f, 0.68f));
  float th = atan2f(p.y + 0.46f, -(p.z + 2.12f));
  tail += 0.03f * (gauss(th - 0.55f, 0.07f) + gauss(th - 0.05f, 0.07f) + gauss(th + 0.5f, 0.07f));
  d = smin(d, tail, 0.12f);
  for (int i = 0; i < 5; i++) d = smax(d, -(len(V(ax, p.y, p.z) - COXA[i]) - (i == 0 ? 0.50f : 0.44f)), 0.08f);
  return d;
}

// ------------------------------------------------------------------ limb segments
struct Seg {
  float L;
  Prof h, w, cy, cz;
  float n = 2.2f, cap = 0.18f, e0 = 0, e1 = 0;
  float eval(V p, float& t, float& phi) const {
    t = clampf(p.x / L, 0, 1);
    float H = h(t), W = w(t), y = p.y - cy(t), z = p.z - cz(t);
    phi = atan2f(z / W, y / H);
    float d = sell(y, z, H, W, n);
    return smax(d, fmaxf(-p.x - e0, p.x - L - e1), cap);
  }
};
static float angd(float a, float b) {
  float d = fmodf(a - b + 9.42477796f, 6.28318531f) - 3.14159265f;
  return d;
}

struct Leg {
  float b, m, c, p, d;
  float k;
  bool paddle;
};
static const Leg LEG[4] = {{0.95f, 3.10f, 1.42f, 2.15f, 2.10f, 1.00f, false},
                           {1.00f, 3.45f, 1.55f, 2.45f, 2.40f, 1.04f, false},
                           {0.95f, 3.20f, 1.45f, 2.30f, 2.20f, 0.98f, false},
                           {0.85f, 2.45f, 1.20f, 1.55f, 1.85f, 0.90f, true}};

static float sdBase(V p, float L, float k) {  // coxa + basi-ischium
  float t = clampf(p.x / L, 0, 1);
  float d = ellipsoid(p - V(0.10f * k, 0, 0), V(0.42f, 0.40f, 0.36f) * k);
  Seg s{L,
        Prof{{0, .34f * k}, {.35, .27f * k}, {.55, .33f * k}, {.85, .35f * k}, {1, .30f * k}},
        Prof{{0, .30f * k}, {.35, .24f * k}, {.6, .28f * k}, {1, .24f * k}},
        Prof(0.f),
        Prof(0.f),
        2.2f,
        0.12f};
  float ph;
  d = smin(d, s.eval(p, t, ph), 0.05f);
  d = smax(d, -ellipsoid(p - V(L + 0.05f, -0.05f, 0), V(0.20f, 0.22f, 0.16f) * k), 0.05f);
  return d;
}
static float sdMerus(V p, const Leg& g) {
  float k = g.k;
  Seg s{g.m,
        Prof{{0, .24f * k},
             {.04, .30f * k},
             {.18, .40f * k},
             {.5, .46f * k},
             {.8, .42f * k},
             {.95, .36f * k},
             {1, .32f * k}},
        Prof{{0, .20f * k}, {.1, .23f * k}, {.5, .255f * k}, {.9, .24f * k}, {1, .22f * k}},
        Prof{{0, 0}, {.5, .07f}, {1, .02f}},
        Prof(0.f),
        2.0f,
        0.16f,
        0.02f,
        0.02f};
  float t, ph, d = s.eval(p, t, ph);
  float mid = sstep(0.03f, 0.2f, t) * sstep(1.0f, 0.88f, t);
  d -= 0.050f * gauss(angd(ph, 0), 0.20f) * mid;                                         // dorsal crest
  d -= 0.026f * (gauss(angd(ph, 2.62f), 0.16f) + gauss(angd(ph, -2.62f), 0.16f)) * mid;  // paired ventral keels
  d += 0.016f * (gauss(angd(ph, 0.62f), 0.14f) + gauss(angd(ph, -0.62f), 0.14f)) * mid;  // furrow beside the crest
  d -= 0.012f * fbm(p * 2.6f, 3, 5) * 1.6f;
  d += 0.022f * gauss(p.x - g.m * 0.93f, 0.045f) * sstep(-0.1f, 0.25f, p.y + 0.15f);  // collar before the joint
  d = smin(d, ellipsoid(V(p.x - g.m + 0.03f, p.y + 0.02f, fabsf(p.z) - 0.17f * k), V(0.15f, 0.15f, 0.075f) * k),
           0.05f);  // condyles
  d = smax(d, -ellipsoid(p - V(g.m + 0.09f, -0.12f * k, 0), V(0.25f, 0.29f, 0.155f) * k), 0.05f);
  return d;
}
static float sdCarpus(V p, const Leg& g) {
  float k = g.k;
  Seg s{g.c,
        Prof{{0, .17f * k}, {.08, .22f * k}, {.4, .31f * k}, {.8, .36f * k}, {1, .32f * k}},
        Prof{{0, .15f * k}, {.15, .20f * k}, {.6, .25f * k}, {1, .235f * k}},
        Prof{{0, 0}, {.45, .07f}, {1, .0f}},
        Prof(0.f),
        2.1f,
        0.14f,
        0.05f,
        0.0f};
  float t, ph, d = s.eval(p, t, ph);
  float mid = sstep(0.08f, 0.3f, t) * sstep(1.0f, 0.85f, t);
  d -= 0.034f * (gauss(angd(ph, 0.42f), 0.15f) + gauss(angd(ph, -0.42f), 0.15f)) * mid;
  d += 0.022f * gauss(angd(ph, 0), 0.16f) * mid;
  d -= 0.010f * fbm(p * 3.f, 3, 9) * 1.6f;
  d = smin(d, ellipsoid(V(p.x - g.c + 0.02f, p.y + 0.01f, fabsf(p.z) - 0.165f * k), V(0.13f, 0.13f, 0.07f) * k), 0.05f);
  d = smax(d, -ellipsoid(p - V(g.c + 0.09f, -0.10f * k, 0), V(0.21f, 0.25f, 0.145f) * k), 0.05f);
  return d;
}
static float sdPropodus(V p, const Leg& g) {
  float k = g.k;
  Seg s;
  if (g.paddle)
    s = Seg{g.p,
            Prof{{0, .20f * k}, {.1, .28f * k}, {.45, .41f * k}, {.8, .37f * k}, {1, .27f * k}},
            Prof{{0, .15f * k}, {.2, .165f * k}, {.7, .14f * k}, {1, .125f * k}},
            Prof{{0, 0}, {.5, -.03f}, {1, 0}},
            Prof(0.f),
            2.0f,
            0.13f,
            0.04f,
            0.f};
  else
    s = Seg{g.p,
            Prof{{0, .19f * k}, {.08, .26f * k}, {.35, .295f * k}, {.75, .25f * k}, {1, .205f * k}},
            Prof{{0, .15f * k}, {.15, .185f * k}, {.6, .175f * k}, {1, .15f * k}},
            Prof{{0, 0}, {.5, .025f}, {1, 0}},
            Prof(0.f),
            2.1f,
            0.13f,
            0.04f,
            0.f};
  float t, ph, d = s.eval(p, t, ph);
  float mid = sstep(0.05f, 0.2f, t) * sstep(1.0f, 0.86f, t);
  d -= 0.022f *
       (gauss(angd(ph, 0.55f), 0.13f) + gauss(angd(ph, -0.55f), 0.13f) + gauss(angd(ph, 2.5f), 0.13f) +
        gauss(angd(ph, -2.5f), 0.13f)) *
       mid;
  d += 0.024f * (gauss(angd(ph, 1.5708f), 0.20f) + gauss(angd(ph, -1.5708f), 0.20f)) * mid;  // long furrow on each face
  d = smin(d, ellipsoid(V(p.x - g.p + 0.02f, p.y, fabsf(p.z) - 0.105f * k), V(0.105f, 0.11f, 0.055f) * k), 0.04f);
  d = smax(d, -ellipsoid(p - V(g.p + 0.08f, -0.07f * k, 0), V(0.17f, 0.19f, 0.10f) * k), 0.04f);
  return d;
}
static float sdDactylus(V p, const Leg& g) {
  float k = g.k;
  Seg s;
  if (g.paddle)
    s = Seg{g.d,
            Prof{{0, .13f}, {.1, .19f}, {.35, .245f}, {.65, .185f}, {.88, .085f}, {1, .016f}},
            Prof{{0, .10f}, {.2, .105f}, {.6, .075f}, {.9, .04f}, {1, .014f}},
            Prof{{0, 0}, {.4, .01f}, {1, -.10f}},
            Prof(0.f),
            1.9f,
            0.05f,
            0.06f,
            0.f};
  else
    s = Seg{g.d,
            Prof{{0, .135f * k}, {.07, .175f * k}, {.25, .165f * k}, {.6, .115f * k}, {.86, .058f * k}, {1, .013f}},
            Prof{{0, .11f * k}, {.1, .13f * k}, {.6, .09f * k}, {.86, .048f * k}, {1, .012f}},
            Prof{{0, 0}, {.3, .035f}, {.6, .01f}, {1, -.19f}},
            Prof(0.f),
            1.9f,
            0.05f,
            0.06f,
            0.f};
  float t, ph, d = s.eval(p, t, ph);
  float mid = sstep(0.05f, 0.16f, t) * sstep(0.92f, 0.6f, t);
  for (int i = 0; i < 6; i++)
    d += 0.013f * gauss(angd(ph, 0.5236f + i * 1.0472f), 0.13f) * mid;  // fluted between six ribs
  return d;
}

// ------------------------------------------------------------------ claws
static float sdChBase(V p) {
  float d = ellipsoid(p - V(0.08f, 0, 0), V(0.52f, 0.50f, 0.46f));
  float t, ph;
  Seg s{1.15f,
        Prof{{0, .42f}, {.35, .36f}, {.6, .42f}, {1, .37f}},
        Prof{{0, .38f}, {.35, .32f}, {.65, .37f}, {1, .31f}},
        Prof(0.f),
        Prof(0.f),
        2.3f,
        0.16f};
  d = smin(d, s.eval(p, t, ph), 0.06f);
  return smax(d, -ellipsoid(p - V(1.22f, -0.02f, 0.04f), V(0.24f, 0.27f, 0.22f)), 0.05f);
}
static const float CM_L = 2.30f, CC_L = 1.55f;
static float sdChMerus(V p) {
  Seg s{CM_L,
        Prof{{0, .30f}, {.06, .37f}, {.3, .52f}, {.65, .62f}, {.92, .60f}, {1, .52f}},
        Prof{{0, .26f}, {.1, .32f}, {.5, .44f}, {.9, .48f}, {1, .43f}},
        Prof{{0, 0}, {.5, .06f}, {1, .02f}},
        Prof{{0, 0}, {.5, -.03f}, {1, 0}},
        2.2f,
        0.20f,
        0.03f,
        0.f};
  float t, ph, d = s.eval(p, t, ph);
  d = smax(d, dot(p - V(0, 0, .0f), norm(V(0, .42f, .90f))) - mixf(.27f, .43f, t), 0.16f);  // three-sided in section
  d = smax(d, dot(p, norm(V(0, -.80f, .60f))) - mixf(.29f, .50f, t), 0.18f);
  float mid = sstep(0.05f, 0.2f, t) * sstep(1.f, .9f, t);
  d -= 0.03f * gauss(angd(ph, 0.10f), 0.16f) * mid;
  d += 0.03f * gauss(p.x - CM_L * 0.91f, 0.05f) * sstep(-.2f, .3f, p.y);
  d -= 0.014f * fbm(p * 2.2f, 3, 21) * 1.6f;
  d = smin(d, sphere(V(p.x, fabsf(p.y) - 0.30f, p.z), V(CM_L - 0.02f, 0, 0.10f), 0.17f), 0.07f);
  return smax(d, -ellipsoid(p - V(CM_L + 0.12f, 0.0f, 0.16f), V(0.34f, 0.40f, 0.40f)), 0.06f);
}
static float sdChCarpus(V p) {
  Seg s{CC_L,
        Prof{{0, .27f}, {.1, .37f}, {.4, .60f}, {.75, .70f}, {1, .60f}},
        Prof{{0, .26f}, {.12, .36f}, {.45, .60f}, {.8, .64f}, {1, .52f}},
        Prof{{0, 0}, {.5, .06f}, {1, .04f}},
        Prof{{0, 0}, {.5, -.05f}, {1, -.02f}},
        2.25f,
        0.26f,
        0.06f,
        0.f};
  float t, ph, d = s.eval(p, t, ph);
  d -= 0.018f * fbm(p * 2.f, 3, 31) * 1.7f;
  d -= 0.028f * gauss(angd(ph, -0.55f), 0.20f) * sstep(.15f, .4f, t) * sstep(1.f, .85f, t);
  // the big spine on the inner corner
  d = smin(d, roundCone(p, V(0.92f, .10f, .44f), V(1.22f, .17f, 1.02f), 0.24f, 0.025f), 0.14f);
  d = smin(d, sphere(V(p.x, fabsf(p.y - .03f) - 0.32f, p.z), V(CC_L - 0.03f, 0, .02f), 0.18f), 0.08f);
  return smax(d, -ellipsoid(p - V(CC_L + 0.14f, 0.02f, 0.06f), V(0.30f, 0.42f, 0.36f)), 0.06f);
}
struct Claw {
  Curve fix, dac;
  Prof ph, pw, pc;
  float L;
  float px, py;
  bool crusher;
};
static Claw CLAW[2];
static void buildClaws() {
  // crusher
  CLAW[0].fix = Curve{{1.55f, -.34f, .52f, .46f}, {2.35f, -.56f, .47f, .42f},   {3.05f, -.66f, .37f, .335f},
                      {3.75f, -.60f, .27f, .25f}, {4.30f, -.40f, .165f, .155f}, {4.62f, -.17f, .045f, .045f}};
  CLAW[0].dac = Curve{{-.10f, -.02f, .33f, .31f}, {.38f, .10f, .40f, .335f},  {1.00f, .14f, .345f, .29f},
                      {1.60f, .01f, .25f, .225f}, {2.05f, -.24f, .15f, .14f}, {2.27f, -.50f, .04f, .04f}};
  CLAW[0].ph = Prof{{0, .34f}, {.10, .50f}, {.32, .86f}, {.6, 1.03f}, {.85, 1.00f}, {1, .90f}};
  CLAW[0].pw = Prof{{0, .30f}, {.12, .44f}, {.36, .66f}, {.62, .74f}, {.85, .67f}, {1, .52f}};
  CLAW[0].pc = Prof{{0, 0}, {.3, .04f}, {.7, .05f}, {1, .0f}};
  CLAW[0].L = 2.55f;
  CLAW[0].px = 2.42f;
  CLAW[0].py = 0.50f;
  CLAW[0].crusher = true;
  // cutter: slimmer palm, longer fingers
  CLAW[1].fix = Curve{{1.45f, -.28f, .46f, .40f}, {2.25f, -.47f, .39f, .35f},   {3.00f, -.55f, .30f, .27f},
                      {3.75f, -.50f, .22f, .20f}, {4.40f, -.32f, .135f, .125f}, {4.78f, -.10f, .035f, .035f}};
  CLAW[1].dac = Curve{{-.10f, -.02f, .29f, .27f},   {.38f, .08f, .335f, .28f},   {1.05f, .11f, .275f, .235f},
                      {1.70f, -.01f, .195f, .175f}, {2.22f, -.24f, .115f, .11f}, {2.50f, -.48f, .032f, .032f}};
  CLAW[1].ph = Prof{{0, .32f}, {.10, .45f}, {.32, .74f}, {.6, .87f}, {.85, .83f}, {1, .75f}};
  CLAW[1].pw = Prof{{0, .28f}, {.12, .40f}, {.36, .57f}, {.62, .62f}, {.85, .56f}, {1, .44f}};
  CLAW[1].pc = Prof{{0, 0}, {.3, .03f}, {.7, .04f}, {1, .0f}};
  CLAW[1].L = 2.50f;
  CLAW[1].px = 2.38f;
  CLAW[1].py = 0.42f;
  CLAW[1].crusher = false;
}
static float teeth(V p, const Curve& c, float side, bool crusher, float d, float* mask) {
  int n = crusher ? 7 : 11;
  float u0 = side > 0 ? .30f : .20f, u1 = .93f;
  float tm = 1e9;
  for (int i = 0; i < n; i++) {
    float f = i / (float)(n - 1), tx, ty, u = mixf(u0, u1, f);
    Curve::K k = c.sample(u, tx, ty);
    float nx = -ty * side, ny = tx * side;
    if (crusher) {
      float r = mixf(.185f, .06f, powf(f, .8f)) * (i % 2 ? .86f : 1.f);
      V b(k.x + nx * (k.h - r * .28f), k.y + ny * (k.h - r * .28f), 0);
      V q = p - b;
      V l(q.x * tx + q.y * ty, q.x * nx + q.y * ny, q.z);
      tm = fminf(tm, ellipsoid(l, V(r * 1.12f, r * .92f, r * .95f)));
    } else {
      float r = mixf(.105f, .05f, f) * (i % 3 == 1 ? 1.18f : .92f), hh = r * 1.75f;
      V b(k.x + nx * (k.h - r * .5f), k.y + ny * (k.h - r * .5f), 0),
          t(k.x + nx * (k.h + hh * .75f) + tx * r * .35f, k.y + ny * (k.h + hh * .75f) + ty * r * .35f, 0);
      V q(p.x, p.y, p.z * 1.25f);
      tm = fminf(tm, roundCone(q, b, t, r, .016f) * .85f);
    }
  }
  if (mask) *mask = tm;
  return smin(d, tm, crusher ? .045f : .03f);
}
static float sdPalm(V p, const Claw& c, float* tooth = nullptr, float* fu = nullptr) {
  V q = p;
  if (p.x > 2.f) q.z -= 0.030f * sq(p.x - 2.f);  // fingers curl gently inward
  Seg s{c.L, c.ph, c.pw, c.pc, Prof{{0, 0}, {.4, -.06f}, {.8, -.05f}, {1, 0}}, 2.25f, 0.34f, 0.05f, 0.10f};
  float t, ph, d = s.eval(q, t, ph);
  float mid = sstep(.1f, .3f, t) * sstep(1.05f, .85f, t);
  // two low granular keels along the top, one along the bottom
  d -= 0.024f * (gauss(angd(ph, .30f), .10f) + gauss(angd(ph, -.42f), .10f)) * mid +
       0.018f * gauss(angd(ph, 3.0f), .16f) * mid;
  d -= 0.012f * fbm(p * 1.9f, 3, 41) * 1.6f;
  float u, fp, f = c.fix.dist(q, 2.15f, u, fp);
  float fm = sstep(.28f, .5f, u) * sstep(.97f, .8f, u);
  for (float a : {1.02f, 1.75f, 2.45f})
    f += 0.017f * (gauss(angd(fp, a), .12f) + gauss(angd(fp, -a), .12f)) * fm;  // furrowed fingers
  d = smin(d, f, .34f);
  // gape at the root of the fingers, and the seat of the hinge
  float gp = ellipsoid(q - V(c.px + .62f, c.py - .34f, 0), V(.60f, .37f, 1.0f));
  d = smax(d, -gp, .10f);
  d = smax(d, -ellipsoid(q - V(c.px + .22f, c.py + .02f, 0), V(.36f, .40f, .30f)), .06f);
  d = smin(d, sphere(V(q.x, q.y, fabsf(q.z)), V(c.px - .03f, c.py, c.crusher ? .37f : .32f), c.crusher ? .155f : .135f),
           .07f);
  if (fu) *fu = f < d + .12f ? u : 0;
  return teeth(q, c.fix, 1, c.crusher, d, tooth);
}
static float sdDacClaw(V p, const Claw& c, float* tooth = nullptr, float* fu = nullptr) {
  V q = p;
  float x = p.x + c.px;
  if (x > 2.f) q.z -= 0.030f * sq(x - 2.f);
  float u, fp, d = c.dac.dist(q, 2.15f, u, fp);
  float fm = sstep(.12f, .35f, u) * sstep(.97f, .8f, u);
  for (float a : {.70f, 1.40f, 2.10f}) d += 0.016f * (gauss(angd(fp, a), .12f) + gauss(angd(fp, -a), .12f)) * fm;
  d -= 0.010f * fbm(p * 2.4f, 3, 51) * 1.6f * (1 - u);
  if (fu) *fu = u;
  return teeth(q, c.dac, -1, c.crusher, d, tooth);
}

// ------------------------------------------------------------------ head parts
static float sdEyestalk(V p) {  // runs along +x; the cornea caps the far end
  Seg s{0.50f,
        Prof{{0, .10f}, {.25, .125f}, {.6, .165f}, {1, .215f}},
        Prof{{0, .10f}, {.25, .12f}, {.6, .16f}, {1, .21f}},
        Prof(0.f),
        Prof(0.f),
        2.0f,
        0.07f,
        0.05f,
        0.06f};
  float t, ph;
  float d = s.eval(p, t, ph);
  d += 0.010f * gauss(p.x - .16f, .02f);
  return smin(d, ellipsoid(p - V(.565f, .165f, 0), V(.15f, .060f, .085f)),
              .07f);  // the stalk reaches over the eye as a small lobe
}
static float sdCornea(V p) {
  float d = ellipsoid(p - V(.60f, 0, 0), V(.215f, .222f, .235f));
  return smax(d, -(p.x - .47f), .02f);
}
static float plate(V p, float w0, float w1, float hgt, float th, float r) {
  float t = clampf(p.y / hgt, 0, 1);
  V q(fabsf(p.x) - mixf(w0, w1, t) + r, fabsf(p.y - hgt * .5f) - hgt * .5f + r, 0);
  float o = hypotf(fmaxf(q.x, 0), fmaxf(q.y, 0)) + fminf(fmaxf(q.x, q.y), 0) - r;
  float bulge = th * (1.f - .55f * sq(p.x / mixf(w0, w1, t)));
  return smax(o, fabsf(p.z) - bulge, .05f);
}
static float sdMaxilliped(V p) {  // outer mouthpart: ischium, merus and the slim exopod
  auto box = [](V q, float x0, float x1, float y0, float y1, float r, float th, float skew) {
    float cx = (x0 + x1) * .5f + skew * (q.y - y0), hx = (x1 - x0) * .5f;
    V e(fabsf(q.x - cx) - hx + r, fabsf(q.y - (y0 + y1) * .5f) - (y1 - y0) * .5f + r, 0);
    float o = hypotf(fmaxf(e.x, 0), fmaxf(e.y, 0)) + fminf(fmaxf(e.x, e.y), 0) - r, t = clampf((q.x - cx) / hx, -1, 1),
          u = clampf((q.y - y0) / (y1 - y0) * 2 - 1, -1, 1);
    return smax(o, fabsf(q.z) - th * (1 - .45f * t * t - .20f * u * u), .05f);
  };
  float d = box(p, -.285f, .255f, .0f, .86f, .09f, .150f, .0f);
  d += 0.030f * gauss(p.x + .075f, .035f) * sstep(.08f, .25f, p.y) * sstep(.80f, .62f, p.y) -
       0.010f * fbm(p * 5.f, 2, 61);
  d = smin(d, box(p, -.215f, .270f, .885f, 1.27f, .11f, .150f, .03f), .02f);
  float ex = box(p, .285f, .475f, .02f, 1.17f, .08f, .120f, -.05f);
  return smin(d, ex, .015f);
}
static float sdPalp(V p) {  // three little finger-joints folded down the inner edge
  float d = roundCone(p, V(0, 0, 0), V(-.06f, -.20f, .06f), .085f, .080f);
  d = smin(d, roundCone(p, V(-.06f, -.22f, .06f), V(-.05f, -.46f, .05f), .082f, .068f), .02f);
  return smin(d, roundCone(p, V(-.05f, -.48f, .05f), V(-.01f, -.74f, .02f), .066f, .022f), .02f);
}
static float sdAntBase(V p) {  // antennal peduncle along +x
  float d = roundCone(p, V(0, 0, 0), V(.17f, 0, 0), .095f, .090f);
  d = smin(d, roundCone(p, V(.20f, 0, 0), V(.36f, 0, 0), .074f, .066f), .015f);
  return smin(d, roundCone(p, V(.39f, 0, 0), V(.56f, 0, 0), .054f, .036f), .015f);
}
static float sdAntennule(V p) {  // elbowed, with a tapering brush at the tip
  float d = roundCone(p, V(0, 0, 0), V(.24f, .05f, 0), .075f, .050f);
  d = smin(d, roundCone(p, V(.25f, .06f, 0), V(.47f, .20f, 0), .046f, .036f), .012f);
  d = smin(d, roundCone(p, V(.47f, .20f, 0), V(.80f, .24f, .02f), .034f, .008f), .012f);
  return smin(d, roundCone(p, V(.47f, .20f, 0), V(.68f, .32f, -.03f), .026f, .008f), .012f);
}

// ------------------------------------------------------------------ parts table
struct Paint {
  float v[8] = {1, 0, 0, 0, 0, 0, 0, 0};
};  // ao thin pale horn | t crest groove spare
struct Hair {
  float t0, t1, phi, jitter, len, tilt;
  int n;
};
struct Part {
  std::string name;
  Sdf f;
  V lo, hi;
  float h;
  std::function<void(V, V, Paint&)> paint;
  std::vector<Hair> hair;
  const Seg* seg = nullptr;
  float L = 1, hr = .4f, wr = .3f;
  float ao = 1.0f;
  Sdf occ;
  int fur = 0;
  std::function<void(int, float*, V&, V&, V&, float&)> furAt;
};
static std::vector<Part> PARTS;

static void legPaint(V p, V n, Paint& q, float L, bool dact) {
  float t = clampf(p.x / L, 0, 1);
  q.v[4] = t;
  if (dact) {
    q.v[3] = sstep(.70f, .93f, t);
    q.v[2] = sstep(.10f, .0f, t) * .8f;
  } else
    q.v[2] = fmaxf(sstep(.055f, .0f, t) * .7f, sstep(1.f - .16f / L, 1.f - .02f / L, t));
  q.v[5] = sstep(.80f, .98f, n.y);
}
static void define() {
  auto add = [&](std::string n, Sdf f, V lo, V hi, float h, std::function<void(V, V, Paint&)> paint) -> Part& {
    Part p;
    p.name = n;
    p.f = f;
    p.lo = lo;
    p.hi = hi;
    p.h = h;
    p.paint = paint;
    PARTS.push_back(p);
    return PARTS.back();
  };
  {
    Part& c = add("carapace", sdCarapace, V(-4.5, -1.7, -3.3), V(4.5, 1.7, 3.4), .036f, [](V p, V n, Paint& q) {
      float ax = fabsf(p.x), di = fmaxf(-OL->sd(ax, p.z), 0.f), tm = 0;
      tubercles(ax, p.z, &tm);
      float up = sstep(-.15f, .25f, n.y);
      q.v[2] = fmaxf(tm * up, .85f * sstep(.13f, .0f, di) * sstep(-.35f, .1f, n.y));  // pale beads and rim
      V e = V(ax, p.y, p.z) - EYE_ORBIT;
      float s = ellipsoid(rotY(e, -.25f), V(.47f, .31f, .46f));
      q.v[2] = fmaxf(q.v[2], .9f * sstep(.13f, .03f, s));
      q.v[3] = 1 - up;  // underside
      q.v[6] = clampf(grooves(ax, p.z) / .085f, 0, 1) * up;
      q.v[5] = clampf(regions(ax, p.z) / .13f, 0, 1) * up;
      q.v[4] = clampf((p.z + 3.1f) / 6.2f, 0, 1);
    });
    c.ao = 1.4f;
    c.occ = [](V p) { return fminf(sdCarapace(p), sdSternum(p)); };
    c.fur = 760;
    c.furAt = [](int i, float* r, V& o, V& d, V& comb,
                 float& L) {  // soft fringe under the toothed margin and beside the mouth
      static const Poly path{{0.98, 2.35}, {1.55, 2.25}, {2.30, 2.05}, {3.00, 1.50},
                             {3.45, 0.80}, {3.62, 0.05}, {3.10, -0.75}};
      float s = i & 1 ? -1 : 1;
      auto q = path.at(r[0]);
      float y = -.12f - .62f * r[1];
      o = V(s * q.first * 1.6f, y - .35f, q.second * 1.6f);
      d = V(-s * q.first, .28f, -q.second);
      comb = V(s * .15f, -.75f, .25f);
      L = .20f;
    };
  }
  {
    Part& c = add("sternum", sdSternum, V(-1.9, -1.8, -3.2), V(1.9, -.2, 2.0), .036f, [](V p, V n, Paint& q) {
      q.v[3] = 1;
      q.v[2] = .35f * sstep(.10f, .0f, fabsf(ABW(p.z) - fabsf(p.x)));
      q.v[4] = clampf((p.z + 3.1f) / 6.2f, 0, 1);
    });
    c.ao = 1.4f;
    c.occ = [](V p) { return fminf(sdCarapace(p), sdSternum(p)); };
  }
  for (int i = 0; i < 4; i++) {
    const Leg& g = LEG[i];
    std::string s = "leg" + std::to_string(i + 2) + "_";
    float e = .62f;
    add(
        s + "base", [&g](V p) { return sdBase(p, g.b, g.k); }, V(-.5, -e, -e), V(g.b + .2f, e, e), .030f,
        [&g](V p, V n, Paint& q) {
          legPaint(p, n, q, g.b, false);
          q.v[2] = fmaxf(q.v[2], .35f);
        });
    {
      Part& c = add(
          s + "merus", [&g](V p) { return sdMerus(p, g); }, V(-.15, -e, -.45), V(g.m + .25f, e + .1f, .45), .030f,
          [&g](V p, V n, Paint& q) { legPaint(p, n, q, g.m, false); });
      c.L = g.m;
      c.hr = .46f;
      c.wr = .26f;
      c.hair = {{.35, .97, 3.14, .35, .16, .55, 26}, {.55, .97, 0, .2, .10, .6, 10}};
    }
    {
      Part& c = add(
          s + "carpus", [&g](V p) { return sdCarpus(p, g); }, V(-.15, -e, -.45), V(g.c + .25f, e + .1f, .45), .028f,
          [&g](V p, V n, Paint& q) { legPaint(p, n, q, g.c, false); });
      c.L = g.c;
      c.hr = .33f;
      c.wr = .25f;
      c.hair = {{.3, .97, .45, .2, .13, .6, 12}, {.3, .97, -.45, .2, .13, .6, 12}, {.3, .95, 3.14, .5, .14, .5, 14}};
    }
    {
      Part& c = add(
          s + "propodus", [&g](V p) { return sdPropodus(p, g); }, V(-.15, -e, -.35), V(g.p + .2f, e, .35), .026f,
          [&g](V p, V n, Paint& q) { legPaint(p, n, q, g.p, false); });
      c.L = g.p;
      c.hr = g.paddle ? .38f : .28f;
      c.wr = .17f;
      int d = g.paddle ? 2 : 1;
      float hl = g.paddle ? .30f : .17f;
      c.hair = {{.10, .98, 0, .16, hl, .7, 44 * d},
                {.10, .98, 3.14, .22, hl * 1.1f, .7, 52 * d},
                {.25, .98, 1.57, .5, .09, .8, 16},
                {.25, .98, -1.57, .5, .09, .8, 16}};
    }
    {
      Part& c = add(
          s + "dactylus", [&g](V p) { return sdDactylus(p, g); }, V(-.15, -.45, -.25), V(g.d + .08f, .4, .25), .018f,
          [&g](V p, V n, Paint& q) { legPaint(p, n, q, g.d, true); });
      c.L = g.d;
      c.hr = g.paddle ? .23f : .15f;
      c.wr = .10f;
      int d = g.paddle ? 2 : 1;
      float hl = g.paddle ? .27f : .13f;
      c.hair = {{.06, .74, 0, .25, hl, .75, 46 * d},
                {.06, .76, 3.14, .3, hl, .75, 50 * d},
                {.08, .66, 1.57, .5, .08, .85, 24},
                {.08, .66, -1.57, .5, .08, .85, 24}};
    }
  }
  add("ch_base", sdChBase, V(-.6, -.6, -.6), V(1.4, .6, .6), .034f, [](V p, V n, Paint& q) {
    legPaint(p, n, q, 1.15f, false);
    q.v[2] = fmaxf(q.v[2], .35f);
  });
  {
    Part& c = add("ch_merus", sdChMerus, V(-.2, -.8, -.7), V(CM_L + .3f, .85, .7), .032f,
                  [](V p, V n, Paint& q) { legPaint(p, n, q, CM_L, false); });
    c.L = CM_L;
    c.hr = .6f;
    c.wr = .45f;
    c.hair = {{.2, .95, .9, .5, .13, .5, 30}};
  }
  {
    Part& c = add("ch_carpus", sdChCarpus, V(-.2, -.85, -.85), V(CC_L + .3f, .9, 1.15), .032f, [](V p, V n, Paint& q) {
      legPaint(p, n, q, CC_L, false);
      q.v[2] = fmaxf(q.v[2], sstep(.78f, 1.0f, p.z));
    });
    c.L = CC_L;
    c.hr = .65f;
    c.wr = .6f;
  }
  for (int i = 0; i < 2; i++) {
    const Claw& c = CLAW[i];
    std::string s = i ? "cutter_" : "crusher_";
    auto tip = [](float u, float tm, Paint& q) {
      q.v[2] = fmaxf(sstep(.78f, .98f, u), .85f * sstep(.022f, -.012f, tm));
      q.v[3] = sstep(.16f, .55f, u) * (1 - q.v[2]);
    };
    Part& a = add(
        s + "palm", [&c](V p) { return sdPalm(p, c); }, V(-.2, -1.35, -1.0), V(5.0, 1.3, 1.05), .032f,
        [&c, tip](V p, V n, Paint& q) {
          float tm, fu;
          sdPalm(p, c, &tm, &fu);
          tip(fu, tm, q);
          q.v[4] = clampf(p.x / 5.f, 0, 1);
          q.v[2] = fmaxf(q.v[2], .8f * sstep(.12f, .0f, p.x));
          q.v[5] = sstep(.80f, .98f, n.y);
        });
    a.occ = [&c](V p) {
      V q = p - V(c.px, c.py, 0);
      return fminf(sdPalm(p, c), sdDacClaw(rotZ(q, -.30f), c));
    };
    a.ao = 1.0f;
    Part& b = add(
        s + "dactyl", [&c](V p) { return sdDacClaw(p, c); }, V(-.6, -.9, -.5), V(2.9, .75, .75), .026f,
        [&c, tip](V p, V n, Paint& q) {
          float tm, fu;
          sdDacClaw(p, c, &tm, &fu);
          tip(fu, tm, q);
          q.v[4] = clampf((p.x + c.px) / 5.f, 0, 1);
          q.v[5] = sstep(.80f, .98f, n.y);
        });
    b.occ = [&c](V p) {
      V q = rotZ(p, .30f) + V(c.px, c.py, 0);
      return fminf(sdPalm(q, c), sdDacClaw(p, c));
    };
    b.ao = .8f;
  }
  add("eyestalk", sdEyestalk, V(-.15, -.3, -.3), V(.9, .32, .3), .020f, [](V p, V, Paint& q) {
    q.v[4] = clampf(p.x / .6f, 0, 1);
    q.v[2] = .5f * sstep(.25f, .0f, p.x);
  });
  add("cornea", sdCornea, V(.35, -.3, -.3), V(.9, .3, .3), .018f, [](V, V, Paint&) {});
  {
    Part& c = add("maxilliped", sdMaxilliped, V(-.40, -.1, -.25), V(.60, 1.4, .25), .020f, [](V p, V, Paint& q) {
      q.v[4] = clampf(p.y / 1.3f, 0, 1);
      q.v[2] = .25f;
    });
    c.ao = .5f;
    c.fur = 150;
    c.furAt = [](int i, float* r, V& o, V& d, V& comb, float& L) {
      int k = i % 3;
      float y = .06f + 1.18f * r[0];
      L = .15f;
      if (k == 0) {
        o = V(-.9f, y, .1f * r[1]);
        d = V(1, 0, 0);
        comb = V(-.5f, -.3f, .35f);
      } else if (k == 1) {
        o = V(-.25f + .5f * r[1], 1.8f, .05f);
        d = V(0, -1, 0);
        comb = V(0, .3f, .6f);
        L = .12f;
      } else {
        o = V(1.1f, y, .05f);
        d = V(-1, 0, 0);
        comb = V(.4f, -.3f, .3f);
      }
    };
  }
  add("palp", sdPalp, V(-.25, -.85, -.12), V(.15, .15, .2), .016f, [](V p, V, Paint& q) {
    q.v[4] = clampf(-p.y / .75f, 0, 1);
    q.v[2] = .3f;
  });
  add("antbase", sdAntBase, V(-.15, -.15, -.15), V(.65, .15, .15), .014f, [](V p, V, Paint& q) {
    q.v[4] = clampf(p.x / .6f, 0, 1);
    q.v[2] = .3f;
  });
  add("antennule", sdAntennule, V(-.12, -.12, -.12), V(.85, .4, .12), .011f, [](V p, V, Paint& q) {
    q.v[4] = clampf(p.x / .8f, 0, 1);
    q.v[2] = .3f;
  });
}

// ------------------------------------------------------------------ drivers
static void writeBin(const std::string& path, const Mesh& m) {
  FILE* f = fopen(path.c_str(), "wb");
  uint32_t h[2] = {(uint32_t)m.p.size(), (uint32_t)m.i.size()};
  fwrite(h, 4, 2, f);
  fwrite(m.p.data(), 12, m.p.size(), f);
  fwrite(m.n.data(), 12, m.n.size(), f);
  fwrite(m.i.data(), 4, m.i.size(), f);
  fclose(f);
}
static bool readBin(const std::string& path, Mesh& m) {
  FILE* f = fopen(path.c_str(), "rb");
  if (!f) return false;
  uint32_t h[2];
  if (fread(h, 4, 2, f) != 2) return false;
  m.p.resize(h[0]);
  m.n.resize(h[0]);
  m.i.resize(h[1]);
  size_t r = fread(m.p.data(), 12, h[0], f);
  r += fread(m.n.data(), 12, h[0], f);
  r += fread(m.i.data(), 4, h[1], f);
  fclose(f);
  return r == h[0] * 2ull + h[1];
}

int main(int argc, char** argv) {
  std::string mode = argc > 1 ? argv[1] : "mesh", dir = argc > 2 ? argv[2] : ".", only = argc > 3 ? argv[3] : "";
  OL = new Outline();
  buildTubercles();
  buildClaws();
  PARTS.reserve(64);
  define();
  if (mode == "granules") {  // blue-noise studs over the back: crowded on the lobes, absent from the furrows, thinning
                             // to the rear
    struct G {
      float x, z, r, h, p;
    };
    std::vector<G> gs;
    std::vector<std::vector<int>> cell(100 * 80);
    uint32_t seed = 1;
    auto R = [&] { return h01(hash3(seed++, 91, 17)); };
    for (int tries = 0; tries < 900000; tries++) {
      float x = (R() * 2 - 1) * 4.4f, z = mixf(-3.1f, 3.15f, R()), di = -OL->sd(x, z);
      if (di < 0.06f) continue;
      float ax = fabsf(x), gv = grooves(ax, z) / .085f, tm;
      tubercles(ax, z, &tm);
      if (tm > .15f) continue;
      float rear = sstep(-0.05f, -1.5f, z - 0.18f * ax), crest = clampf(regions(ax, z) / .13f, 0, 1),
            n = fbm(V(x * 1.1f, 7.f, z * 1.1f), 3, 95);
      if (R() < rear * .55f + sstep(.45f, 1.0f, gv) * .95f - n * .5f) continue;
      float sp = mixf(mixf(.100f, .080f, crest), .128f, rear) * (1 + .35f * sstep(.2f, .8f, gv)),
            r = sp * mixf(.33f, .47f, R()) * mixf(1.f, .74f, rear);
      int cx = (int)((x + 4.6f) / .1f), cz = (int)((z + 3.4f) / .1f);
      bool ok = true;
      for (int j = std::max(0, cz - 2); j <= std::min(79, cz + 2) && ok; j++)
        for (int i = std::max(0, cx - 2); i <= std::min(99, cx + 2) && ok; i++)
          for (int k : cell[j * 100 + i])
            if (hypotf(gs[k].x - x, gs[k].z - z) < sp) {
              ok = false;
              break;
            }
      if (!ok) continue;
      cell[cz * 100 + cx].push_back(gs.size());
      gs.push_back({x, z, r, mixf(.5f, 1.f, R()) * mixf(1.f, .6f, rear),
                    clampf((.16f + .80f * powf(R(), 1.4f)) * mixf(1.f, .55f, rear) + .16f * crest + n * .5f, .06f, 1)});
    }
    for (auto& t : TUB)
      for (int s : {-1, 1}) gs.push_back({t.x * s, t.z, t.r * 1.15f, .55f, 1.f});
    FILE* f = fopen((dir + "/granules.bin").c_str(), "wb");
    fwrite(gs.data(), sizeof(G), gs.size(), f);
    fclose(f);
    fprintf(stderr, "  %zu granules\n", gs.size());
    return 0;
  }
  for (auto& P : PARTS) {
    if (!only.empty() && P.name.find(only) == std::string::npos) continue;
    if (mode == "mesh") {
      Mesh m = meshSdf(P.f, P.lo, P.hi, P.h);
      dropIslands(m);
      writeBin(dir + "/" + P.name + ".raw", m);
      fprintf(stderr, "  %-16s %7zu verts %8zu tris\n", P.name.c_str(), m.p.size(), m.i.size() / 3);
    } else {  // bake: occlusion, thickness, paint, hair roots on the simplified mesh
      Mesh m;
      if (!readBin(dir + "/" + P.name + ".lod", m)) {
        fprintf(stderr, "missing %s.lod\n", P.name.c_str());
        return 1;
      }
      Sdf occ = P.occ ? P.occ : P.f;
      int n = m.p.size();
      std::vector<uint8_t> out(n * 8);
      std::vector<V> dirs;
      const int ND = 56;
      for (int i = 0; i < ND; i++) {
        float u = (i + .5f) / ND, r = sqrtf(u), a = i * 2.39996323f;
        dirs.push_back(V(r * cosf(a), sqrtf(1 - u), r * sinf(a)));
      }
      parallel((n + 255) / 256, [&](int b) {
        for (int v = b * 256; v < std::min(n, (b + 1) * 256); v++) {
          V p = m.p[v], N = m.n[v], T = norm(cross(fabsf(N.y) < .9f ? V(0, 1, 0) : V(1, 0, 0), N)), B = cross(N, T);
          float rot = h01(hash3(v, 7, 3)) * 6.2832f, cr = cosf(rot), sr = sinf(rot), vis = 0;
          for (auto& d0 : dirs) {
            V d1(d0.x * cr - d0.z * sr, d0.y, d0.x * sr + d0.z * cr);
            V d = T * d1.x + N * d1.y + B * d1.z;
            float t = .02f, R = P.ao;
            bool hit = false;
            V o = p + N * .012f;
            for (int s = 0; s < 26 && t < R; s++) {
              float e = occ(o + d * t);
              if (e < .0015f) {
                hit = true;
                break;
              }
              t += fmaxf(e * .9f, .012f);
            }
            vis += hit ? 1 - sq(1 - fminf(t / R, 1.f)) : 1.f;
          }
          Paint q;
          P.paint(p, N, q);
          q.v[0] = vis / ND;
          float t = .02f;
          for (int s = 0; s < 24; s++) {
            float e = -P.f(p - N * t);
            if (e < .002f && t > .03f) break;
            t += fmaxf(e, .012f);
            if (t > 1.2f) break;
          }
          q.v[1] = expf(-t / .22f);
          for (int k = 0; k < 8; k++) out[v * 8 + k] = (uint8_t)lrintf(clampf(q.v[k], 0, 1) * 255);
        }
      });
      FILE* f = fopen((dir + "/" + P.name + ".paint").c_str(), "wb");
      fwrite(out.data(), 1, out.size(), f);
      fclose(f);
      if (!P.hair.empty() || P.fur) {
        std::vector<float> hr;
        int seed = 0;
        for (int i = 0; i < P.fur; i++) {  // free-form fringes: a ray picks the root, a direction combs it
          float r[5];
          for (int k = 0; k < 5; k++) r[k] = h01(hash3(i, 61 + k * 7, 9));
          V o, d, comb;
          float L;
          P.furAt(i, r, o, d, comb, L);
          d = norm(d);
          float q = 0;
          bool ok = false;
          for (int k = 0; k < 90; k++) {
            float e = P.f(o + d * q);
            if (e < .002f) {
              ok = true;
              break;
            }
            q += fmaxf(e * .6f, .002f);
            if (q > 6.f) break;
          }
          if (!ok) continue;
          V p = o + d * q, N = norm(grad(P.f, p, .01f)),
            D = norm(N * .55f + comb + V(r[2] - .5f, r[3] - .5f, r[4] - .5f) * .45f);
          for (float w : {p.x, p.y, p.z, D.x, D.y, D.z, L * (.55f + .8f * r[3]), r[4]}) hr.push_back(w);
        }
        for (auto& H : P.hair)
          for (int i = 0; i < H.n; i++, seed++) {
            float r0 = h01(hash3(seed, 11, 1)), r1 = h01(hash3(seed, 23, 2)), r2 = h01(hash3(seed, 37, 3)),
                  r3 = h01(hash3(seed, 41, 4)), r4 = h01(hash3(seed, 53, 5));
            float t = mixf(H.t0, H.t1, (i + r0) / H.n), a = H.phi + (r1 + r2 - 1) * H.jitter;
            V o(t * P.L, cosf(a) * P.hr * 1.5f, sinf(a) * P.wr * 1.5f), ax(t * P.L, 0, 0);
            V d = norm(ax - o);
            float s = 0;
            bool ok = false;
            for (int k = 0; k < 60; k++) {
              float e = P.f(o + d * s);
              if (e < .002f) {
                ok = true;
                break;
              }
              s += e * .8f;
              if (s > 1.5f) break;
            }
            if (!ok) continue;
            V q = o + d * s, N = norm(grad(P.f, q, .01f));
            V D = norm(N * (1 - H.tilt * .55f) + V(1, 0, 0) * (H.tilt * (.7f + .5f * r3)) +
                       V(0, r4 - .5f, r0 - .5f) * .35f);
            for (float w : {q.x, q.y, q.z, D.x, D.y, D.z, H.len * (.55f + .8f * r2), r1}) hr.push_back(w);
          }
        FILE* g = fopen((dir + "/" + P.name + ".hair").c_str(), "wb");
        fwrite(hr.data(), 4, hr.size(), g);
        fclose(g);
      }
      fprintf(stderr, "  baked %-16s %6d verts\n", P.name.c_str(), n);
    }
  }
  if (mode == "mesh" && only.empty()) {  // joint positions for the rig
    FILE* f = fopen((dir + "/rig.json").c_str(), "w");
    fprintf(f, "{\"coxa\":[");
    for (int i = 0; i < 5; i++)
      fprintf(f, "%s{\"p\":[%g,%g,%g],\"yaw\":%g}", i ? "," : "", COXA[i].x, COXA[i].y, COXA[i].z, COXA_YAW[i]);
    fprintf(f, "],\"legs\":[");
    for (int i = 0; i < 4; i++)
      fprintf(f, "%s[%g,%g,%g,%g,%g]", i ? "," : "", LEG[i].b, LEG[i].m, LEG[i].c, LEG[i].p, LEG[i].d);
    fprintf(f, "],\"cheliped\":[1.15,%g,%g],\"hinge\":[[%g,%g],[%g,%g]]}\n", CM_L, CC_L, CLAW[0].px, CLAW[0].py,
            CLAW[1].px, CLAW[1].py);
    fclose(f);
  }
  return 0;
}
