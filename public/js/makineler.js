/* Makine modelleri: metre cinsinden gerçek oranlı, koddan üretilen geometri.
   Her model yüzey üçgenleri + kenar çizgileri tutar; saha.js bunları nokta bulutuna çevirir.
   Eksenler: +x makinenin önü, +y yukarı, z yan. */

// ── 4x4 matris (sütun öncelikli) ──
export const M = {
  id: () => [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1],
  mul(a, b) {
    const o = new Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c*4+r] = a[r]*b[c*4] + a[4+r]*b[c*4+1] + a[8+r]*b[c*4+2] + a[12+r]*b[c*4+3];
    return o;
  },
  all: (...m) => m.reduce(M.mul),
  t: (x, y, z) => [1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1],
  s: (x, y, z) => [x,0,0,0, 0,y,0,0, 0,0,z,0, 0,0,0,1],
  rx(a) { const c = Math.cos(a), s = Math.sin(a); return [1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]; },
  ry(a) { const c = Math.cos(a), s = Math.sin(a); return [c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]; },
  rz(a) { const c = Math.cos(a), s = Math.sin(a); return [c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1]; },
  p: (m, [x, y, z]) => [m[0]*x+m[4]*y+m[8]*z+m[12], m[1]*x+m[5]*y+m[9]*z+m[13], m[2]*x+m[6]*y+m[10]*z+m[14]],
  d: (m, [x, y, z]) => [m[0]*x+m[4]*y+m[8]*z, m[1]*x+m[5]*y+m[9]*z, m[2]*x+m[6]*y+m[10]*z],
};

const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const norm = a => { const l = len(a) || 1; return [a[0]/l, a[1]/l, a[2]/l]; };

// Renk tonları: GOVDE boya, KOYU lastik/çelik, CAM, METAL parlak çelik, TOPRAK
export const GOVDE = 0, KOYU = 1, CAM = 2, METAL = 3, TOPRAK = 4;

export class Model {
  constructor() { this.tri = []; this.edge = []; }

  _tri(part, a, b, c, tone, n) {
    n = n || norm(cross(sub(b, a), sub(c, a)));
    this.tri.push({ part, a, b, c, n, tone });
  }
  line(part, a, b, tone = KOYU, n = [0, 1, 0]) { this.edge.push({ part, a, b, n, tone }); }

  /* Yan profili (x,y) z0..z1 arasında kalınlaştırır. Profil saat yönünün tersine verilir. */
  prism(part, poly, z0, z1, tone = GOVDE, { m = null, edges = true } = {}) {
    let area = 0;
    poly.forEach((p, i) => { const q = poly[(i+1) % poly.length]; area += p[0]*q[1] - q[0]*p[1]; });
    if (area < 0) poly = [...poly].reverse();
    const T = v => m ? M.p(m, v) : v, D = v => m ? norm(M.d(m, v)) : v;
    for (const [z, s] of [[z0, -1], [z1, 1]]) {
      for (const [i, j, k] of kulak(poly)) {
        this._tri(part, T([...poly[i], z]), T([...poly[j], z]), T([...poly[k], z]), tone, D([0, 0, s]));
      }
    }
    poly.forEach((p, i) => {
      const q = poly[(i+1) % poly.length], n = D(norm([q[1]-p[1], p[0]-q[0], 0]));
      const a = T([...p, z0]), b = T([...q, z0]), c = T([...q, z1]), d = T([...p, z1]);
      this._tri(part, a, b, c, tone, n); this._tri(part, a, c, d, tone, n);
      if (edges) {
        this.line(part, a, b, tone, D([0, 0, -1])); this.line(part, d, c, tone, D([0, 0, 1]));
        this.line(part, a, d, tone, n);
      }
    });
  }

  box(part, x0, x1, y0, y1, z0, z1, tone = GOVDE, o) {
    this.prism(part, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1, tone, o);
  }

  /* Dönel gövde: profil [[x, yarıçap]…], yerel x ekseni etrafında; m ile yerleştirilir. */
  lathe(part, prof, m, tone = KOYU, seg = 28) {
    const P = (x, r, a) => M.p(m, [x, r*Math.cos(a), r*Math.sin(a)]);
    for (let i = 0; i < prof.length - 1; i++) {
      const [x0, r0] = prof[i], [x1, r1] = prof[i+1], sl = norm([r0-r1, x1-x0, 0]);
      for (let s = 0; s < seg; s++) {
        const a = s/seg*Math.PI*2, b = (s+1)/seg*Math.PI*2, h = (a+b)/2;
        const n = norm(M.d(m, [sl[0], sl[1]*Math.cos(h), sl[1]*Math.sin(h)]));
        const p = P(x0, r0, a), q = P(x1, r1, a), u = P(x1, r1, b), v = P(x0, r0, b);
        if (r1 > 1e-4) this._tri(part, p, q, u, tone, n);
        if (r0 > 1e-4) this._tri(part, p, u, v, tone, n);
        if (r0 > .02) this.line(part, p, v, tone, n);
        if (i === prof.length - 2 && r1 > .02) this.line(part, q, u, tone, n);
      }
    }
  }
  silindir(part, m, r, l, tone, seg) { this.lathe(part, [[0, 0], [0, r], [l, r], [l, 0]], m, tone, seg); }

  /* Lastik: ekseni z. w genişlik, dişli kenar + jant. */
  tekerlek(part, x, r, z, w) {
    const m = M.mul(M.t(x, r, z - w/2), M.ry(-Math.PI/2));
    this.lathe(part, [[0, r*.55], [0, r*.92], [w*.14, r], [w*.86, r], [w, r*.92], [w, r*.55]], m, KOYU, 34);
    this.lathe(part, [[w*.12, 0], [w*.12, r*.2], [w*.2, r*.24], [w*.05, r*.55]], m, METAL, 18);
    this.lathe(part, [[w*.95, r*.55], [w*.8, r*.24], [w*.88, r*.2], [w*.88, 0]], m, METAL, 18);
    for (let s = 0; s < 34; s++) {
      const a = s/34*Math.PI*2, b = a + .09;
      this.line(part, [x + r*Math.cos(a), r + r*Math.sin(a), z - w*.36], [x + r*Math.cos(b), r + r*Math.sin(b), z], KOYU, [Math.cos(a), Math.sin(a), 0]);
      this.line(part, [x + r*Math.cos(b), r + r*Math.sin(b), z], [x + r*Math.cos(a), r + r*Math.sin(a), z + w*.36], KOYU, [Math.cos(a), Math.sin(a), 0]);
    }
  }

  /* Palet: boyu l, yüksekliği h, merkezi z. */
  palet(part, l, h, z, w) {
    const r = h/2, poly = [], n = 9;
    const pad = (l - h) / 14;
    for (let i = 0; i <= 14; i++) poly.push([-l/2 + r + i*pad, 0]);
    for (let i = 1; i < n; i++) { const a = -Math.PI/2 + i/n*Math.PI; poly.push([l/2 - r + r*Math.cos(a), r + r*Math.sin(a)]); }
    for (let i = 0; i <= 14; i++) poly.push([l/2 - r - i*pad, h]);
    for (let i = 1; i < n; i++) { const a = Math.PI/2 + i/n*Math.PI; poly.push([-l/2 + r + r*Math.cos(a), r + r*Math.sin(a)]); }
    this.prism(part, poly, z - w/2, z + w/2, KOYU);
    const yan = Math.sign(z) * w/2;
    for (let i = 0; i < 7; i++) {
      const x = -l/2 + r + (i + .5) * (l - h)/7;
      this.silindir(part, M.mul(M.t(x, .2, z + yan - .03), M.ry(-Math.PI/2)), .13, .08, METAL, 12);
    }
    for (const x of [-l/2 + r, l/2 - r])
      this.silindir(part, M.mul(M.t(x, r, z + yan - .03), M.ry(-Math.PI/2)), r*.68, .08, METAL, 18);
  }

  /* Parça matrislerini geometriye işleyip tek parçalı durağan model döndürür. */
  pisir(mats) {
    const o = new Model();
    for (const t of this.tri) { const m = mats[t.part] || M.id(); o.tri.push({ part: 0, a: M.p(m, t.a), b: M.p(m, t.b), c: M.p(m, t.c), n: norm(M.d(m, t.n)), tone: t.tone }); }
    for (const e of this.edge) { const m = mats[e.part] || M.id(); o.edge.push({ part: 0, a: M.p(m, e.a), b: M.p(m, e.b), n: norm(M.d(m, e.n)), tone: e.tone }); }
    return o;
  }

  /* Alan ağırlıklı n nokta örnekler: [x,y,z, nx,ny,nz, parça, ton, rastgele, kenar] */
  ornekle(n, kenarPay = .5) {
    const out = new Float32Array(n * 10), nk = Math.round(n * kenarPay), ny = n - nk;
    const tA = this.tri.map(t => len(cross(sub(t.b, t.a), sub(t.c, t.a))) / 2), tC = topla(tA);
    const eA = this.edge.map(e => len(sub(e.b, e.a)) + .01), eC = topla(eA);
    for (let i = 0; i < n; i++) {
      let p, src;
      if (i < ny) {
        src = this.tri[bul(tC, Math.random())];
        let u = Math.random(), v = Math.random(); if (u + v > 1) { u = 1-u; v = 1-v; }
        p = [0,1,2].map(k => src.a[k] + (src.b[k]-src.a[k])*u + (src.c[k]-src.a[k])*v);
      } else {
        src = this.edge[bul(eC, Math.random())];
        const u = Math.random(); p = [0,1,2].map(k => src.a[k] + (src.b[k]-src.a[k])*u);
      }
      out.set([...p, ...src.n, src.part, src.tone, Math.random(), i < ny ? 0 : 1], i*10);
    }
    return out;
  }
  ucgenler() {
    const out = new Float32Array(this.tri.length * 30); let i = 0;
    for (const t of this.tri) for (const v of [t.a, t.b, t.c]) { out.set([...v, ...t.n, t.part, t.tone, 0, 0], i); i += 10; }
    return out;
  }
}
const topla = a => { let s = 0; const c = a.map(v => s += v); return c.map(v => v / s); };
const bul = (c, r) => { let lo = 0, hi = c.length-1; while (lo < hi) { const m = (lo+hi) >> 1; c[m] < r ? lo = m+1 : hi = m; } return lo; };

/* Kulak kesme ile çokgen üçgenleme (içbükey kepçe ve bom profilleri için). */
function kulak(poly) {
  const idx = poly.map((_, i) => i), out = []; let guard = 0;
  const ar = (a, b, c) => (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]);
  while (idx.length > 3 && guard++ < 999) {
    let kesildi = false;
    for (let i = 0; i < idx.length; i++) {
      const p = idx[(i+idx.length-1) % idx.length], q = idx[i], r = idx[(i+1) % idx.length];
      const A = poly[p], B = poly[q], C = poly[r];
      const alan = ar(A, B, C);
      if (alan < -1e-9) continue;
      if (alan > 1e-9 && idx.some(k => k !== p && k !== q && k !== r && ar(A,B,poly[k]) > 1e-9 && ar(B,C,poly[k]) > 1e-9 && ar(C,A,poly[k]) > 1e-9)) continue;
      if (alan > 1e-9) out.push([p, q, r]);
      idx.splice(i, 1); kesildi = true; break;
    }
    if (!kesildi) break;
  }
  if (idx.length === 3) out.push([...idx]);
  return out;
}

// ═══════════════ EKSKAVATÖR (yaklaşık 21 ton sınıfı) ═══════════════
// Parçalar: 0 yürüyüş, 1 kule, 2 bom, 3 arm, 4 kova, 5 bom silindiri, 6 arm silindiri, 7 kovadaki toprak
export const BOM = 5.7, ARM = 2.95, PIVOT = [.55, 1.75, 0];

export function ekskavator() {
  const g = new Model();
  g.palet(0, 4.35, .98, -1.2, .6); g.palet(0, 4.35, .98, 1.2, .6);
  g.box(0, -1.1, 1.1, .42, .92, -.92, .92, KOYU);
  g.silindir(0, M.mul(M.t(0, .9, 0), M.rz(Math.PI/2)), .72, .2, METAL, 30);
  // kule
  g.prism(1, [[-2.15,1.1],[1.75,1.1],[1.75,1.34],[-2.15,1.34]], -1.36, 1.36, KOYU);
  g.prism(1, [[-2.1,1.34],[-.45,1.34],[-.45,2.36],[-.7,2.5],[-2.1,2.5]], -1.36, 1.36, GOVDE);
  g.prism(1, [[-2.75,1.22],[-2.1,1.12],[-2.1,2.44],[-2.45,2.42],[-2.72,2.2],[-2.85,1.8]], -1.34, 1.34, KOYU);
  g.box(1, -.45, 1.2, 1.34, 1.98, .42, 1.36, GOVDE);
  for (let i = 0; i < 9; i++) g.line(1, [-1.95+i*.13, 1.55, 1.37], [-1.95+i*.13, 2.2, 1.37], KOYU, [0,0,1]);
  for (let i = 0; i < 9; i++) g.line(1, [-1.95+i*.13, 1.55, -1.37], [-1.95+i*.13, 2.2, -1.37], KOYU, [0,0,-1]);
  g.silindir(1, M.mul(M.t(-1.25, 2.5, .75), M.rz(Math.PI/2)), .08, .5, KOYU, 12);
  // kabin
  const kab = [[-.38,1.34],[1.55,1.34],[1.72,1.95],[1.3,3.02],[-.3,3.02],[-.38,2.9]];
  g.prism(1, kab, -1.34, -.4, CAM);
  g.prism(1, [[-.42,2.98],[1.34,2.98],[1.28,3.09],[-.36,3.09]], -1.37, -.37, GOVDE);
  g.prism(1, [[-.4,1.32],[1.58,1.32],[1.7,1.9],[-.4,1.9]], -1.355, -.385, GOVDE);
  for (const z of [-1.36, -.38]) { g.line(1, [.55,1.4,z], [.55,3,z], KOYU, [0,0,Math.sign(z)]); g.line(1, [.6,1.4,z], [.6,3,z], KOYU, [0,0,Math.sign(z)]); }
  // korkuluk
  for (const z of [1.3, .5]) { g.line(1, [-.5,2.5,z],[-.5,3,z], METAL); g.line(1, [-1.8,2.5,z],[-1.8,3,z], METAL); g.line(1, [-1.8,3,z],[-.5,3,z], METAL); }
  // bom yatağı
  g.prism(1, [[.1,1.34],[1.1,1.34],[.72,1.98],[.38,1.98]], -.36, -.27, GOVDE); g.prism(1, [[.1,1.34],[1.1,1.34],[.72,1.98],[.38,1.98]], .27, .36, GOVDE);
  // bom (deve boynu)
  g.prism(2, [[-.18,-.16],[.12,-.2],[1.2,.18],[2.15,.62],[2.9,.66],[4.2,.28],[5.62,-.18],[5.86,.02],[5.7,.2],[4.4,.78],[3.05,1.28],[2.3,1.3],[1.55,.98],[.2,.28],[-.14,.17]], -.25, .25, GOVDE);
  g.prism(2, [[2.3,1.28],[2.75,1.28],[2.62,1.62],[2.45,1.62]], -.16, .16, GOVDE);
  g.silindir(2, M.mul(M.t(2.1, .66, -.52), M.ry(-Math.PI/2)), .09, 1.04, METAL, 12);
  for (const z of [-.12, .12]) { g.line(2, [.3,.4,z],[1.6,1.08,z], KOYU); g.line(2, [1.6,1.08,z],[2.4,1.4,z], KOYU); g.line(2, [3.1,1.36,z],[5.5,.36,z], KOYU); }
  // arm
  g.prism(3, [[-.72,.16],[-.62,.44],[-.1,.52],[.5,.4],[2.85,.13],[3.08,0],[2.92,-.14],[.4,-.22],[-.05,-.2]], -.19, .19, GOVDE);
  // kova silindiri + bağlantı kolları
  g.silindir(3, M.mul(M.t(.12, .66, 0), M.rz(-.09)), .095, 1.25, METAL, 14);
  g.silindir(3, M.mul(M.t(1.35, .55, 0), M.rz(-.09)), .055, 1.05, METAL, 12);
  g.prism(3, [[2.28,.1],[2.44,.1],[2.52,.5],[2.36,.5]], -.27, -.2, METAL); g.prism(3, [[2.28,.1],[2.44,.1],[2.52,.5],[2.36,.5]], .2, .27, METAL);
  // kova: φ=0 iken ağzı makineye (−x) bakar
  const dis = [[-.12,.1],[.18,.22],[.5,.1],[.86,-.3],[.94,-.72],[.74,-1.14],[.34,-1.36],[-.42,-1.46]];
  const ic  = [[-.42,-1.4],[.3,-1.28],[.64,-1.08],[.82,-.7],[.74,-.36],[.42,0],[-.1,-.04]];
  g.prism(4, [...dis, ...ic], -.6, .6, KOYU);
  const yan = [[-.12,.02],[.42,.02],[.8,-.34],[.88,-.72],[.68,-1.1],[.32,-1.32],[-.4,-1.42]];
  g.prism(4, yan, -.62, -.57, KOYU); g.prism(4, yan, .57, .62, KOYU);
  for (let i = 0; i < 5; i++) { const z = -.52 + i*.26; g.prism(4, [[-.38,-1.38],[-.38,-1.48],[-.68,-1.46]], z-.055, z+.055, METAL); }
  g.prism(4, [[-.1,.06],[.3,.06],[.24,.34],[-.02,.3]], -.24, .24, KOYU);
  // silindirler: birim boy, gövde %58 + mil
  for (const z of [-.44, .44]) { g.lathe(5, [[0,0],[0,.1],[.58,.1],[.58,.055],[1,.055],[1,0]], M.t(0,0,z), METAL, 14); }
  g.lathe(6, [[0,0],[0,.11],[.58,.11],[.58,.06],[1,.06],[1,0]], M.id(), METAL, 14);
  // kovadaki toprak
  g.prism(7, [[-.38,-1.34],[.3,-1.24],[.6,-1.04],[.76,-.7],[.68,-.38],[.4,-.08],[-.08,-.1],[-.42,-.4],[-.6,-.8]], -.54, .54, TOPRAK, { edges: false });
  return g;
}

/* Hedef: kova pimi (r, y) kule düzleminde; phi kovanın mutlak açısı. */
export function ekskavatorPoz(K, slew, r, y, phi, dolu) {
  const U = M.mul(K, M.ry(slew));
  let dx = r - PIVOT[0], dy = y - PIVOT[1], d = Math.hypot(dx, dy);
  const mx = BOM + ARM - .12; if (d > mx) { dx *= mx/d; dy *= mx/d; d = mx; }
  const a = Math.atan2(dy, dx) + Math.acos(Math.min(1, (BOM*BOM + d*d - ARM*ARM) / (2*BOM*d)));
  const ex = BOM*Math.cos(a), ey = BOM*Math.sin(a), b = Math.atan2(dy - ey, dx - ex);
  const B = M.mul(M.t(...PIVOT), M.rz(a)), S = M.all(M.t(PIVOT[0]+ex, PIVOT[1]+ey, 0), M.rz(b));
  const C = M.mul(M.t(PIVOT[0]+dx, PIVOT[1]+dy, 0), M.rz(phi));
  const sil = (p, q) => M.all(M.t(p[0], p[1], 0), M.rz(Math.atan2(q[1]-p[1], q[0]-p[0])), M.s(Math.hypot(q[0]-p[0], q[1]-p[1]), 1, 1));
  const k = Math.max(.001, dolu);
  return [K, U, M.mul(U, B), M.mul(U, S), M.mul(U, C),
    M.mul(U, sil([1.25, 1.28], M.p(B, [2.1, .66, 0]))),
    M.mul(U, sil(M.p(B, [2.53, 1.48, 0]), M.p(S, [-.55, .3, 0]))),
    M.all(U, C, M.t(.2, -.75, 0), M.s(k, k, k), M.t(-.2, .75, 0))];
}

// ═══════════════ KAMYON ALTYAPISI ═══════════════
function sasi(g, part, arka, on = [3.35]) {
  g.box(part, -4.0, 4.3, .82, 1.08, -.45, .45, KOYU);
  for (const x of on) for (const z of [-1.05, 1.05]) g.tekerlek(part, x, .54, z, .34);
  for (const x of arka) for (const z of [-.88, .88]) g.tekerlek(part, x, .54, z, .68);
  // kabin
  const k = [[2.55,1.0],[4.72,1.0],[4.78,1.75],[4.58,3.05],[4.3,3.18],[2.55,3.18]];
  g.prism(part, k, -1.22, 1.22, GOVDE);
  g.prism(part, [[4.74,1.98],[4.795,1.98],[4.64,2.86],[4.58,2.86]], -1.08, 1.08, CAM);
  for (const z of [-1.235, 1.235]) g.prism(part, [[3.2,1.98],[4.5,1.98],[4.38,2.82],[3.2,2.82]], Math.min(z, z*.985), Math.max(z, z*.985), CAM);
  g.box(part, 4.6, 4.86, .5, 1.0, -1.24, 1.24, KOYU);
  for (let i = 0; i < 5; i++) g.line(part, [4.8, 1.12+i*.13, -.85], [4.8, 1.12+i*.13, .85], KOYU, [1,0,0]);
  for (const z of [-1.42, 1.42]) g.box(part, 4.36, 4.46, 2.05, 2.6, z-.1, z+.1, KOYU);
  g.box(part, .9, 2.1, .5, .98, -1.18, -.7, METAL); g.box(part, .9, 2.1, .5, .98, .7, 1.18, METAL);
  for (const x of arka) for (const z of [-1.02, 1.02]) g.prism(part, [[x-.62,1.0],[x-.42,1.17],[x+.42,1.17],[x+.62,1.0],[x+.58,1.0],[x+.4,1.13],[x-.4,1.13],[x-.58,1.0]], z-.24, z+.24, KOYU);
}

// Parçalar: 0 kamyon, 1 damper, 2 yük
export function damperli() {
  const g = new Model();
  sasi(g, 0, [-1.7, -3.05]);
  const yan = [[-3.95,1.32],[2.35,1.32],[2.35,2.85],[-4.15,2.85]];
  g.prism(1, yan, -1.25, -1.17, GOVDE); g.prism(1, yan, 1.17, 1.25, GOVDE);
  g.box(1, -3.95, 2.35, 1.24, 1.34, -1.2, 1.2, KOYU);
  g.prism(1, [[2.27,1.32],[2.35,1.32],[2.35,3.12],[2.27,3.12]], -1.25, 1.25, GOVDE);
  g.prism(1, [[2.3,3.1],[3.55,3.36],[3.55,3.42],[2.3,3.2]], -1.2, 1.2, GOVDE);
  g.prism(1, [[-4.02,1.32],[-3.94,1.32],[-4.1,2.85],[-4.18,2.85]], -1.25, 1.25, GOVDE);
  for (let i = 0; i < 8; i++) { const x = -3.55 + i*.78; for (const s of [-1, 1]) g.box(1, x-.05, x+.05, 1.34, 2.85, s > 0 ? 1.25 : -1.32, s > 0 ? 1.32 : -1.25, GOVDE); }
  for (const s of [-1, 1]) g.box(1, -4.1, 2.35, 2.78, 2.9, s > 0 ? 1.22 : -1.34, s > 0 ? 1.34 : -1.22, GOVDE);
  // yük: tabanı sıfırda, y ile ölçeklenir
  const n = 14, h = (x, z) => (.75 + .8*(1-(x/3.1)**2)*(1-(z/1.2)**4)) + .07*Math.sin(x*4.3+z*5) + .05*Math.sin(z*9-x*2);
  for (let i = 0; i < n; i++) for (let j = 0; j < 6; j++) {
    const X = u => -3.1 + 6.2*u/n, Z = v => -1.16 + 2.32*v/6, P = (u, v) => [X(u), h(X(u), Z(v)), Z(v)];
    g._tri(2, P(i,j), P(i,j+1), P(i+1,j+1), TOPRAK); g._tri(2, P(i,j), P(i+1,j+1), P(i+1,j), TOPRAK);
  }
  return g;
}
export const damperliPoz = (K, dolu, kaldir = 0) => {
  const D = M.all(K, M.t(-3.6, 1.2, 0), M.rz(kaldir), M.t(3.6, -1.2, 0));
  return [K, D, M.all(D, M.t(-.85, 1.34, 0), M.s(1, Math.max(.001, dolu), 1))];
};

export function mikser() {
  const g = new Model(); sasi(g, 0, [-1.7, -3.05]);
  const m = M.mul(M.t(-4.0, 2.75, 0), M.rz(-.2));
  g.lathe(0, [[-.05,.0],[-.05,.55],[.5,.72],[2.1,1.2],[3.9,1.18],[5.3,.72],[5.75,.62],[5.75,0]], m, GOVDE, 36);
  for (let k = 0; k < 3; k++) for (let i = 0; i < 80; i++) {           // helis bantları
    const f = u => { const x = .5 + 4.8*u, r = x < 2.1 ? .72+(x-.5)/1.6*.48 : x < 3.9 ? 1.2 : 1.18-(x-3.9)/1.4*.46, a = u*9 + k*2.094; return M.p(m, [x, (r+.02)*Math.cos(a), (r+.02)*Math.sin(a)]); };
    g.line(0, f(i/80), f((i+1)/80), KOYU, [0,1,0]);
  }
  g.prism(0, [[-4.1,1.08],[-3.5,1.08],[-3.7,2.3],[-4.05,2.3]], -.6, .6, KOYU);
  g.prism(0, [[1.35,1.08],[2.1,1.08],[1.9,2.1],[1.5,2.1]], -.7, .7, KOYU);
  g.prism(0, [[-4.75,3.45],[-3.95,3.3],[-4.1,2.75],[-4.45,2.75]], -.45, .45, GOVDE);
  g.prism(0, [[-4.4,2.5],[-4.25,2.6],[-5.35,1.45],[-5.5,1.5]], -.24, .24, METAL);
  g.silindir(0, M.t(1.4, 1.6, -1.1), .28, .95, METAL, 16);
  return g.pisir([]);
}

export function vinc() {
  const g = new Model();
  const on = [3.35, 1.9], arka = [-1.7, -3.05];
  g.box(0, -4.6, 4.3, .8, 1.32, -1.2, 1.2, GOVDE);
  for (const x of [...on, ...arka]) for (const z of [-1.05, 1.05]) g.tekerlek(0, x, .62, z, .42);
  g.prism(0, [[3.1,.85],[5.0,.85],[5.1,1.4],[4.85,2.35],[3.1,2.35]], -1.22, 1.22, GOVDE);
  g.prism(0, [[5.03,1.5],[5.1,1.5],[4.9,2.24],[4.83,2.24]], -1.08, 1.08, CAM);
  for (const x of [.55, -4.35]) for (const s of [-1, 1]) {              // ayaklar
    g.box(0, x-.16, x+.16, .92, 1.16, s > 0 ? 1.2 : -2.75, s > 0 ? 2.75 : -1.2, METAL);
    g.silindir(0, M.mul(M.t(x, .08, s*2.62), M.rz(Math.PI/2)), .09, 1.0, METAL, 12);
    g.silindir(0, M.mul(M.t(x, 0, s*2.62), M.rz(Math.PI/2)), .34, .1, KOYU, 20);
  }
  g.prism(0, [[-3.4,1.34],[.4,1.34],[.4,1.95],[-1.2,2.35],[-3.4,2.35]], -.95, .95, GOVDE);
  g.box(0, -3.95, -3.2, 1.45, 2.5, -1.2, 1.2, KOYU);
  g.prism(0, [[-.6,1.5],[1.15,1.5],[1.2,2.2],[.85,3.0],[-.55,3.0]], -1.3, -.5, CAM);
  // teleskopik bom
  const B = M.mul(M.t(-2.4, 2.35, .15), M.rz(.86));
  [[0,5.6,.4],[5.6,8.4,.33],[8.4,10.8,.27],[10.8,12.8,.21]].forEach(([a, b, h], i) => g.prism(0, [[a,-h],[b,-h],[b,h],[a,h]], -h*.8, h*.8, i % 2 ? METAL : GOVDE, { m: B }));
  g.prism(0, [[12.7,-.3],[13.4,-.42],[13.4,.1],[12.7,.26]], -.2, .2, KOYU, { m: B });
  const u = M.p(B, [13.3, -.3, 0]);
  for (const z of [-.08, .08]) g.line(0, [u[0],u[1],u[2]+z], [u[0], 4.4, u[2]+z], KOYU);
  g.box(0, u[0]-.16, u[0]+.16, 3.8, 4.4, u[2]-.14, u[2]+.14, KOYU);
  g.lathe(0, [[0,0],[0,.13],[1,.13],[1,0]], M.all(M.t(-.35,1.95,.15), M.rz(Math.atan2(2.72,1.55)), M.s(3.0,1,1)), METAL, 14);
  return g.pisir([]);
}

export function beko() {
  const g = new Model();
  for (const z of [-.95, .95]) { g.tekerlek(0, -1.0, .78, z, .5); g.tekerlek(0, 1.35, .52, z*.98, .36); }
  g.box(0, -1.7, 2.0, .72, 1.05, -.45, .45, KOYU);
  g.prism(0, [[.35,1.0],[2.1,1.0],[2.15,1.5],[2.0,1.72],[.35,1.92]], -.48, .48, GOVDE);
  for (let i = 0; i < 6; i++) g.line(0, [2.14, 1.06+i*.08, -.4], [2.14, 1.06+i*.08, .4], KOYU, [1,0,0]);
  g.prism(0, [[-1.45,1.05],[.45,1.05],[.62,1.9],[.3,2.82],[-1.35,2.82],[-1.5,2.0]], -.78, .78, CAM);
  g.prism(0, [[-1.55,2.78],[.5,2.78],[.42,2.92],[-1.5,2.92]], -.86, .86, GOVDE);
  g.prism(0, [[-1.6,1.3],[-1.45,1.66],[-.6,1.66],[-.35,1.3],[-.45,1.3],[-.66,1.58],[-1.38,1.58],[-1.5,1.3]], -1.22, -.7, GOVDE);
  g.prism(0, [[-1.6,1.3],[-1.45,1.66],[-.6,1.66],[-.35,1.3],[-.45,1.3],[-.66,1.58],[-1.38,1.58],[-1.5,1.3]], .7, 1.22, GOVDE);
  g.silindir(0, M.mul(M.t(1.45, 1.75, .3), M.rz(Math.PI/2)), .05, .75, KOYU, 10);
  // ön yükleyici
  for (const s of [-1, 1]) {
    const a = s*.66, b = s*.56, lo = Math.min(a, b), hi = Math.max(a, b);
    g.prism(0, [[.55,1.75],[.6,1.5],[2.1,1.35],[2.85,.55],[3.05,.62],[2.3,1.6]], lo, hi, GOVDE);
    g.silindir(0, M.all(M.t(.75, 1.15, s*.61), M.rz(.1)), .06, 1.45, METAL, 12);
  }
  g.prism(0, [[2.95,1.0],[2.88,.3],[3.0,.08],[3.95,.04],[3.95,.1],[3.08,.16],[2.98,.36],[3.05,.98]], -1.16, 1.16, KOYU);
  for (const s of [-1.16, 1.1]) g.prism(0, [[2.95,1.0],[2.9,.1],[3.9,.06],[3.4,.6]], s, s+.06, KOYU);
  for (let i = 0; i < 8; i++) { const z = -1.02+i*.29; g.prism(0, [[3.9,.04],[3.9,.12],[4.16,.05]], z-.045, z+.045, METAL); }
  // arka kazıcı
  g.prism(0, [[-1.95,.55],[-1.7,.55],[-1.7,1.35],[-1.95,1.35]], -1.1, 1.1, KOYU);
  g.prism(0, [[-1.85,.7],[-2.3,.8],[-2.3,1.2],[-1.85,1.3]], -.22, .22, GOVDE);
  const B = M.mul(M.t(-2.2, 1.0, 0), M.rz(Math.PI - 1.0));
  g.prism(0, [[-.1,-.13],[1.2,-.32],[2.7,-.12],[2.82,0],[2.7,.13],[1.2,-.02],[-.1,.14]], -.13, .13, GOVDE, { m: B });
  const u = M.p(B, [2.72, 0, 0]), S = M.mul(M.t(...u), M.rz(-1.95));
  g.prism(0, [[-.5,.05],[-.4,.24],[.1,.2],[2.1,.09],[2.2,0],[2.1,-.09],[.1,-.15]], -.12, .12, GOVDE, { m: S });
  g.silindir(0, M.all(S, M.t(0,.34,0), M.rz(-.05)), .06, 1.7, METAL, 12);
  g.silindir(0, M.all(M.t(-2.2, 1.25, 0), M.rz(Math.PI-1.12)), .06, 1.9, METAL, 12);
  const w = M.p(S, [2.12, 0, 0]);
  const K = M.all(M.t(...w), M.rz(-.5), M.s(-.62, .62, 1));
  g.prism(0, [[-.12,.1],[.5,.1],[.94,-.72],[.74,-1.14],[.34,-1.36],[-.42,-1.46],[-.42,-1.38],[.3,-1.24],[.8,-.7],[.42,0],[-.1,0]], -.3, .3, KOYU, { m: K });
  for (const s of [-1, 1]) { g.box(0, -2.0, -1.8, .06, 1.2, s*1.05-.07, s*1.05+.07, KOYU); g.box(0, -2.14, -1.66, 0, .08, s*1.05-.2, s*1.05+.2, KOYU); }
  return g.pisir([]);
}

export function greyder() {
  const g = new Model();
  for (const z of [-.98, .98]) { g.tekerlek(0, -1.6, .68, z, .4); g.tekerlek(0, -3.1, .68, z, .4); g.tekerlek(0, 3.75, .68, z, .4); }
  g.box(0, 3.62, 3.88, .56, .82, -.9, .9, KOYU);
  g.prism(0, [[-4.1,.85],[-1.0,.85],[-1.0,1.95],[-1.35,2.1],[-4.1,1.95]], -.52, .52, GOVDE);
  for (let i = 0; i < 10; i++) for (const z of [-.53, .53]) g.line(0, [-3.8+i*.14, 1.1, z], [-3.8+i*.14, 1.78, z], KOYU, [0,0,Math.sign(z)]);
  g.box(0, -4.5, -4.1, .75, 1.35, -.9, .9, KOYU);
  g.prism(0, [[-1.15,.95],[.35,.95],[.55,1.55],[.38,3.15],[-1.15,3.15]], -.78, .78, CAM);
  g.prism(0, [[-1.25,3.1],[.55,3.1],[.5,3.24],[-1.2,3.24]], -.88, .88, GOVDE);
  g.prism(0, [[-1.17,.93],[.37,.93],[.53,1.42],[-1.17,1.42]], -.8, .8, GOVDE);
  g.silindir(0, M.mul(M.t(-2.2, 2.0, .3), M.rz(Math.PI/2)), .06, .8, KOYU, 12);
  g.prism(0, [[.3,1.1],[1.0,1.72],[2.4,2.0],[3.85,1.35],[4.05,.8],[4.05,1.5],[2.5,2.35],[.95,2.08],[.3,1.6]], -.17, .17, GOVDE);   // ana kiriş
  g.prism(0, [[3.98,.85],[1.1,.95],[1.1,1.08],[3.98,1.0]], -.1, .1, KOYU);
  g.lathe(0, [[0,.55],[0,.78],[.12,.78],[.12,.55]], M.mul(M.t(1.35,.9,0), M.rz(Math.PI/2)), METAL, 36);
  const B = M.all(M.t(1.3, 0, 0), M.ry(.5));
  g.prism(0, [[-.06,.06],[.1,.04],[.02,.3],[.05,.55],[.18,.76],[.1,.78],[-.06,.56],[-.1,.3]], -1.85, 1.85, METAL, { m: B });
  for (const z of [-.62, .62]) { g.silindir(0, M.all(M.t(1.35, .98, z), M.rz(Math.PI/2+.06)), .06, 1.35, METAL, 12); }
  g.box(0, 1.15, 1.5, 2.05, 2.3, -.72, .72, KOYU);
  return g.pisir([]);
}

/* Katalog için tek kareye sabitlenmiş ekskavatör ve damperli. */
export function katalog() {
  const ek = ekskavator().pisir(ekskavatorPoz(M.id(), 0, 6.4, 1.65, -.35, 0));
  const da = damperli().pisir(damperliPoz(M.id(), .9, 0));
  return { kepce: ek, beko: beko(), damperli: da, greyder: greyder(), vinc: vinc(), mikser: mikser() };
}
