/* Makine modelleri: metre cinsinden gerçek oranlı, koddan üretilen geometri.
   Her model (parça, malzeme) başına bir ağ üretir; parçalar her karede matrisle oynatılır.
   Eksenler: +x makinenin önü, +y yukarı, z yan. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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

// Malzemeler: GOVDE boya, KOYU lastik/döküm, CAM, METAL parlak çelik, TOPRAK, ISIK led
export const GOVDE = 0, KOYU = 1, CAM = 2, METAL = 3, TOPRAK = 4, ISIK = 5, LOGO = 6;

const mat4 = m => new THREE.Matrix4().fromArray(m);

export class Model {
  constructor() { this.ag = new Map(); }

  _ekle(part, tone, g, m) {
    if (g.index) g = g.toNonIndexed();
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal'].includes(a) && !(a === 'uv' && tone === LOGO)) g.deleteAttribute(a);
    if (m) { const x = mat4(m); g.applyMatrix4(x); if (x.determinant() < 0) cevir(g); }
    const k = part + ':' + tone; if (!this.ag.has(k)) this.ag.set(k, []); this.ag.get(k).push(g);
  }

  /* Yan profili (x,y) z0..z1 arasında kalınlaştırır; kenarlar pahlıdır, ışığı gerçek sac gibi tutar. */
  prism(part, poly, z0, z1, tone = GOVDE, { m = null, pah = null } = {}) {
    let alan = 0, cevre = 0, enKisa = 9;
    poly.forEach((p, i) => { const q = poly[(i+1) % poly.length], l = Math.hypot(q[0]-p[0], q[1]-p[1]); alan += p[0]*q[1] - q[0]*p[1]; cevre += l; enKisa = Math.min(enKisa, l); });
    const w = Math.abs(z1 - z0), b = pah ?? Math.min(.03, Math.abs(alan)/cevre*.2, w*.22, enKisa*.3);
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(poly.map(p => new THREE.Vector2(...p))), { depth: w - 2*b, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 1 });
    g.translate(0, 0, Math.min(z0, z1) + b); this._ekle(part, tone, g, m);
  }
  box(part, x0, x1, y0, y1, z0, z1, tone = GOVDE, o) { this.prism(part, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1, tone, o); }

  /* İnce çubuk: panjur, korkuluk, halat. */
  line(part, a, b, tone = KOYU, n, r = .013) {
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), l = d.length(); if (l < 1e-4) return;
    const g = new THREE.CylinderGeometry(r, r, l, 6, 1); g.translate(0, l/2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate(...a); this._ekle(part, tone, g);
  }
  /* Eğri boru: hidrolik hortum, korkuluk. */
  boru(part, pts, r = .025, tone = KOYU, m) { this._ekle(part, tone, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), pts.length*7, r, 7), m); }

  /* Dönel gövde: profil [[x, yarıçap]…], yerel x ekseni etrafında. */
  lathe(part, prof, m, tone = KOYU, seg = 28) {
    seg = Math.round(seg*1.5); const pos = [], nor = [];
    for (let i = 0; i < prof.length-1; i++) {
      const [x0, r0] = prof[i], [x1, r1] = prof[i+1]; if (Math.abs(x0-x1) + Math.abs(r0-r1) < 1e-6) continue;
      const l = Math.hypot(r0-r1, x1-x0), nx = (r0-r1)/l, nr = (x1-x0)/l;
      for (let s = 0; s < seg; s++) {
        const a = s/seg*Math.PI*2, b = (s+1)/seg*Math.PI*2, P = (x, r, t) => [x, r*Math.cos(t), r*Math.sin(t)], Q = t => [nx, nr*Math.cos(t), nr*Math.sin(t)];
        const p = P(x0,r0,a), q = P(x1,r1,a), u = P(x1,r1,b), v = P(x0,r0,b);
        if (r1 > 1e-4) { pos.push(...p, ...u, ...q); nor.push(...Q(a), ...Q(b), ...Q(a)); }
        if (r0 > 1e-4) { pos.push(...p, ...v, ...u); nor.push(...Q(a), ...Q(b), ...Q(b)); }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); this._ekle(part, tone, g, m);
  }
  silindir(part, m, r, l, tone, seg) { const p = Math.min(r*.14, l*.1, .02); this.lathe(part, [[0, 0], [0, r-p], [p, r], [l-p, r], [l, r-p], [l, 0]], m, tone, seg); }

  /* Lastik: dişli, jantlı. */
  tekerlek(part, x, r, z, w, y = r) {
    const m = M.mul(M.t(x, y, z - w/2), M.ry(-Math.PI/2)), R = r*.955;
    this.lathe(part, [[w*.04, r*.56], [0, r*.62], [0, r*.8], [w*.05, r*.9], [w*.16, R], [w*.84, R], [w*.95, r*.9], [w, r*.8], [w, r*.62], [w*.96, r*.56]], m, KOYU, 34);
    for (const [a, b] of [[.1, 1], [.9, -1]]) {
      const X = v => w*(a + b*v); const pr = [[X(.1), 0], [X(-.02), r*.1], [X(-.02), r*.17], [X(.12), r*.2], [X(.16), r*.4], [X(-.04), r*.5], [X(-.05), r*.57]];
      this.lathe(part, b > 0 ? pr : [...pr].reverse(), m, METAL, 22);
      for (let i = 0; i < 8; i++) { const t = i/8*6.2832; this.silindir(part, M.mul(m, M.t(X(.1) - (b < 0 ? 0 : .02), r*.27*Math.cos(t), r*.27*Math.sin(t))), r*.03, .02 + w*.03, KOYU, 6); }
    }
    const n = Math.round(r*44);
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const a = (i + (s > 0 ? .5 : 0))/n*Math.PI*2;
      this.prism(part, [[-.036*r/.54, 0], [.036*r/.54, 0], [.028*r/.54, r*.05], [-.028*r/.54, r*.05]], -w*.21, w*.21, KOYU, { pah: .004, m: M.all(M.t(x, y, z), M.rz(a), M.t(0, r*.945, s*w*.24), M.ry(s*.38)) });
    }
  }

  /* Palet: pabuçlu zincir, makaralar, cer dişlisi. */
  palet(part, l, h, z, w) {
    const r = h/2, duz = l - h, cevre = 2*duz + Math.PI*h, n = Math.round(cevre/.2), dis = Math.sign(z);
    const nokta = s => {
      s = (s % cevre + cevre) % cevre;
      if (s < duz) return [-duz/2 + s, 0, 0]; s -= duz;
      if (s < Math.PI*r) { const a = -Math.PI/2 + s/r; return [duz/2 + r*Math.cos(a), r + r*Math.sin(a), s/r]; } s -= Math.PI*r;
      if (s < duz) return [duz/2 - s, h, Math.PI]; s -= duz;
      const a = Math.PI/2 + s/r; return [-duz/2 + r*Math.cos(a), r + r*Math.sin(a), Math.PI + s/r];
    };
    for (let i = 0; i < n; i++) {
      const [x, y, a] = nokta(i*cevre/n), m = M.all(M.t(x, y, z), M.rz(a));
      this.prism(part, [[-.094, 0], [-.094, .035], [.094, .035], [.094, 0], [.062, 0], [.055, -.035], [.04, -.035], [.034, 0]], -w/2, w/2, KOYU, { m, pah: .005 });
      this.box(part, -.08, .08, .035, .1, -w*.17, w*.17, KOYU, { m, pah: .006 });
    }
    const G = [[-duz/2-.1, h*.27], [duz/2+.1, h*.27], [duz/2-.05, h*.7], [-duz/2+.05, h*.7]]; this.prism(part, G, z - w*.3, z + w*.3, KOYU);
    for (let i = 0; i < 7; i++) this.silindir(part, M.mul(M.t(-duz/2 + (i+.5)*duz/7, .19, z - w*.36), M.ry(-Math.PI/2)), .125, w*.72, KOYU, 16);
    for (const [x, d] of [[-duz/2, 1], [duz/2, 0]]) {
      const M0 = M.mul(M.t(x, r, z - w*.38), M.ry(-Math.PI/2)), W = w*.76; this.lathe(part, [[0, 0], [0, r*.3], [W*.12, r*.36], [W*.12, r*.62], [0, r*.72], [0, r*.8], [W, r*.8], [W, r*.72], [W*.88, r*.62], [W*.88, r*.36], [W, r*.3], [W, 0]], M0, d ? METAL : KOYU, 22);
    }
    for (let i = 0; i < 4; i++) this.silindir(part, M.mul(M.t(-duz/2 + (i+.5)*duz/4, h*.5, z + dis*w*.3 - (dis < 0 ? .03 : 0)), M.ry(-Math.PI/2)), .035, .03, METAL, 6);
  }

  led(part, x0, x1, y0, y1, z0, z1, m = null) { this.box(part, x0, x1, y0, y1, z0, z1, ISIK, { m, pah: .004 }); }
  /* Düz yazı/logo levhası; m ile yerleştirilir, +z yüzüne bakar. */
  logo(part, w, h, m) { this._ekle(part, LOGO, new THREE.PlaneGeometry(w, h), m); }

  /* Parça matrislerini işleyip tek parçalı durağan model döndürür. */
  pisir(mats) {
    const o = new Model();
    for (const [k, l] of this.ag) { const [p, t] = k.split(':').map(Number), m = mats[p] || mats[0]; for (const g of l) o._ekle(0, t, g.clone(), m); }
    return o;
  }
  /* THREE grubu: grup.parca[i] matrisi doğrudan yazılır. */
  grup(malzeme) {
    const kok = new THREE.Group(); kok.parca = [];
    for (const [k, l] of this.ag) {
      const [p, t] = k.split(':').map(Number);
      if (!kok.parca[p]) { const g = kok.parca[p] = new THREE.Group(); g.matrixAutoUpdate = false; kok.add(g); }
      const a = new THREE.Mesh(mergeGeometries(l), malzeme[t]); a.castShadow = t !== LOGO && t !== ISIK; a.receiveShadow = true; a.frustumCulled = false; kok.parca[p].add(a);
    }
    kok.poz = l => l.forEach((m, i) => { const g = kok.parca[i]; if (g) { g.matrix.fromArray(m); g.matrixWorldNeedsUpdate = true; } });
    return kok;
  }
}
function cevir(g) { const p = g.attributes; for (const n in p) { const a = p[n], s = a.itemSize; for (let i = 0; i < a.count; i += 3) for (let k = 0; k < s; k++) { const x = a.array[(i+1)*s+k]; a.array[(i+1)*s+k] = a.array[(i+2)*s+k]; a.array[(i+2)*s+k] = x; } } }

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
  // çalışma lambaları, led şeridi, hortumlar, aynalar, logo
  for (const z of [-1.18, -.56]) { g.box(1, 1.24, 1.36, 3.09, 3.2, z-.1, z+.1, KOYU); g.led(1, 1.35, 1.375, 3.105, 3.185, z-.085, z+.085); }
  g.led(1, 1.605, 1.625, 1.42, 1.46, -1.3, -.44, null);
  for (const s of [-1, 1]) g.led(1, -2.0, -.55, 2.405, 2.43, s > 0 ? 1.355 : -1.368, s > 0 ? 1.368 : -1.355);
  g.led(1, -2.80, -2.78, 1.7, 1.76, -1.1, 1.1);
  for (const s of [-1, 1]) { g.box(2, 2.62, 2.82, .98, 1.12, s*.3-.05, s*.3+.05, KOYU); g.led(2, 2.81, 2.835, 1.0, 1.1, s*.3-.04, s*.3+.04); }
  for (const z of [-.15, -.07, .07, .15]) g.boru(2, [[.15,.36,z],[.9,.84,z],[1.6,1.12,z],[2.3,1.42,z],[3.1,1.4,z],[4.3,.88,z],[5.35,.42,z]], .021);
  for (const z of [-.1, .1]) g.boru(3, [[-.5,.5,z],[-.1,.66,z],[.1,.8,z],[.4,.79,z]], .02);
  for (const s of [-1, 1]) g.boru(5, [[.02,.02,s*.44],[.02,.16,s*.44],[.3,.15,s*.44],[.54,.13,s*.44]], .018);
  g.boru(1, [[1.5,1.95,-1.34],[1.75,2.2,-1.52],[1.72,2.45,-1.55]], .016); g.box(1, 1.68, 1.74, 2.3, 2.62, -1.66, -1.46, KOYU);
  g.boru(1, [[.95,1.98,1.32],[1.2,2.3,1.45],[1.2,2.5,1.45]], .016); g.box(1, 1.17, 1.23, 2.38, 2.68, 1.36, 1.56, KOYU);
  g.silindir(1, M.mul(M.t(-.1, 3.09, -1.1), M.rz(Math.PI/2)), .055, .12, ISIK, 12);
  g.box(1, .1, .5, 1.36, 1.4, -1.5, -1.34, KOYU); g.box(1, .1, .5, 1.06, 1.1, -1.5, -1.34, KOYU);
  for (const y of [1.5, 2.02]) { g.line(1, [-1.98, y, 1.365], [-.52, y, 1.365], KOYU); }
  g.box(1, -1.9, -.9, 2.5, 2.56, -.95, .35, KOYU); for (let i = 0; i < 12; i++) g.line(1, [-1.84+i*.08, 2.565, -.9], [-1.84+i*.08, 2.565, .3], METAL, null, .008);
  g.logo(2, 1.9, .27, M.all(M.t(4.0, .55, .256), M.rz(-.36))); g.logo(2, 1.9, .27, M.all(M.t(4.0, .55, -.256), M.rz(-.36), M.ry(Math.PI)));
  g.logo(1, 2.2, .32, M.all(M.t(-2.862, 1.98, 0), M.ry(-Math.PI/2), M.rx(-.18)));
  // kovadaki toprak
  g.prism(7, [[-.38,-1.34],[.3,-1.24],[.6,-1.04],[.76,-.7],[.68,-.38],[.4,-.08],[-.08,-.1],[-.42,-.4],[-.6,-.8]], -.54, .54, TOPRAK);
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
  // her dingil kendi merkezinde ayrı parça: 3, 4, 5 (dönebilsin diye)
  let d = 3; for (const x of on) { for (const z of [-1.05, 1.05]) g.tekerlek(d, 0, .54, z, .34, 0); g.dingil = (g.dingil || []).concat([[d++, x, .54]]); }
  for (const x of arka) { for (const z of [-1.07, -.71, .71, 1.07]) g.tekerlek(d, 0, .54, z, .32, 0); g.dingil.push([d++, x, .54]); }
  for (const s of [-1, 1]) {
    g.led(part, 4.862, 4.885, .68, .8, s*.92-.22, s*.92+.22); g.led(part, 4.60, 4.64, 3.02, 3.05, s*.6-.42, s*.6+.42);
    g.silindir(part, M.mul(M.t(1.0, .74, s*.94), M.id()), .27, 1.0, METAL, 20);
    g.box(part, 2.62, 3.16, .52, .56, s*1.2-.06, s*1.2+.06, KOYU); g.box(part, 2.62, 3.16, .78, .82, s*1.22-.05, s*1.22+.05, KOYU);
    g.line(part, [3.12, 1.2, s*1.236], [3.12, 2.95, s*1.236], KOYU); g.line(part, [4.52, 1.2, s*1.236], [4.52, 1.9, s*1.236], KOYU); g.box(part, 3.2, 3.42, 1.72, 1.76, s*1.24-.02, s*1.24+.02, KOYU);
    g.boru(part, [[4.45,2.9,s*1.2],[4.58,2.95,s*1.42],[4.5,2.6,s*1.42]], .018);
  }
  g.silindir(part, M.mul(M.t(2.42, 1.0, -.95), M.rz(Math.PI/2)), .07, 2.5, METAL, 14);
  // kabin
  const k = [[2.55,1.0],[4.72,1.0],[4.78,1.75],[4.58,3.05],[4.3,3.18],[2.55,3.18]];
  g.prism(part, k, -1.22, 1.22, GOVDE);
  g.prism(part, [[4.74,1.98],[4.795,1.98],[4.64,2.86],[4.58,2.86]], -1.08, 1.08, CAM);
  for (const z of [-1.235, 1.235]) g.prism(part, [[3.2,1.98],[4.5,1.98],[4.38,2.82],[3.2,2.82]], Math.min(z, z*.985), Math.max(z, z*.985), CAM);
  g.box(part, 4.6, 4.86, .5, 1.0, -1.24, 1.24, KOYU);
  for (let i = 0; i < 5; i++) g.line(part, [4.8, 1.12+i*.13, -.85], [4.8, 1.12+i*.13, .85], KOYU, [1,0,0]);
  for (const z of [-1.42, 1.42]) g.box(part, 4.36, 4.46, 2.05, 2.6, z-.1, z+.1, KOYU);
  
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
  for (const s of [-1, 1]) g.logo(1, 3.2, .46, M.all(M.t(-.45, 2.2, s*1.335), M.ry(s > 0 ? 0 : Math.PI)));
  for (const s of [-1, 1]) g.led(0, -4.03, -4.0, .86, .96, s*.8-.2, s*.8+.2);
  // yük: tabanı sıfırda, y ile ölçeklenir
  const h = (x, z) => .75 + .85*(1-(x/3.1)**2)*(1-(z/1.2)**4) + .09*Math.sin(x*4.3+z*5) + .06*Math.sin(z*9-x*2) + .04*Math.sin(x*13+z*11);
  const y = new THREE.PlaneGeometry(6.2, 2.32, 48, 18); y.rotateX(-Math.PI/2); const p = y.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, h(p.getX(i), p.getZ(i))); y.computeVertexNormals(); g._ekle(2, TOPRAK, y);
  return g;
}
export const damperliPoz = (K, dolu, kaldir = 0, yol = 0) => {
  const D = M.all(K, M.t(-3.6, 1.2, 0), M.rz(kaldir), M.t(3.6, -1.2, 0));
  return [K, D, M.all(D, M.t(-.85, 1.34, 0), M.s(1, Math.max(.001, dolu), 1)), ...DINGIL.map(x => M.all(K, M.t(x, .54, 0), M.rz(-yol/.54)))];
};
const DINGIL = [3.35, -1.7, -3.05];
const sabitle = g => { const l = [M.id()]; (g.dingil || []).forEach(([p, x, y]) => { l[p] = M.t(x, y, 0); }); return g.pisir(l); };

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
  return sabitle(g);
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
  for (const s of [-1, 1]) { g.led(0, 5.06, 5.1, 1.0, 1.12, s*.9-.2, s*.9+.2); g.logo(0, 3.6, .5, M.all(B, M.t(2.9, 0, s*.325), M.ry(s > 0 ? 0 : Math.PI))); }
  g.prism(0, [[12.7,-.3],[13.4,-.42],[13.4,.1],[12.7,.26]], -.2, .2, KOYU, { m: B });
  const u = M.p(B, [13.3, -.3, 0]);
  for (const z of [-.08, .08]) g.line(0, [u[0],u[1],u[2]+z], [u[0], 4.4, u[2]+z], KOYU);
  g.box(0, u[0]-.16, u[0]+.16, 3.8, 4.4, u[2]-.14, u[2]+.14, KOYU);
  g.lathe(0, [[0,0],[0,.13],[1,.13],[1,0]], M.all(M.t(-.35,1.95,.15), M.rz(Math.atan2(2.72,1.55)), M.s(3.0,1,1)), METAL, 14);
  return sabitle(g);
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
  for (const z of [-.6, .6]) { g.box(0, .44, .54, 2.92, 3.02, z-.1, z+.1, KOYU); g.led(0, .535, .555, 2.93, 3.01, z-.085, z+.085); g.box(0, -1.6, -1.5, 2.92, 3.02, z-.1, z+.1, KOYU); g.led(0, -1.615, -1.595, 2.93, 3.01, z-.085, z+.085); }
  for (const s of [-1, 1]) g.logo(0, 1.15, .17, M.all(M.t(1.25, 1.42, s*.49), M.ry(s > 0 ? 0 : Math.PI)));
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
  return g.pisir([M.id()]);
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
  for (const z of [-.6, .6]) { g.box(0, .46, .56, 3.24, 3.34, z-.1, z+.1, KOYU); g.led(0, .555, .575, 3.25, 3.33, z-.085, z+.085); }
  for (const s of [-1, 1]) g.logo(0, 1.5, .22, M.all(M.t(-2.0, 1.45, s*.55), M.ry(s > 0 ? 0 : Math.PI)));
  g.prism(0, [[.3,1.1],[1.0,1.72],[2.4,2.0],[3.85,1.35],[4.05,.8],[4.05,1.5],[2.5,2.35],[.95,2.08],[.3,1.6]], -.17, .17, GOVDE);   // ana kiriş
  g.prism(0, [[3.98,.85],[1.1,.95],[1.1,1.08],[3.98,1.0]], -.1, .1, KOYU);
  g.lathe(0, [[0,.55],[0,.78],[.12,.78],[.12,.55]], M.mul(M.t(1.35,.9,0), M.rz(Math.PI/2)), METAL, 36);
  const B = M.all(M.t(1.3, 0, 0), M.ry(.5));
  g.prism(0, [[-.06,.06],[.1,.04],[.02,.3],[.05,.55],[.18,.76],[.1,.78],[-.06,.56],[-.1,.3]], -1.85, 1.85, METAL, { m: B });
  for (const z of [-.62, .62]) { g.silindir(0, M.all(M.t(1.35, .98, z), M.rz(Math.PI/2+.06)), .06, 1.35, METAL, 12); }
  g.box(0, 1.15, 1.5, 2.05, 2.3, -.72, .72, KOYU);
  return g.pisir([M.id()]);
}

/* Katalog için tek kareye sabitlenmiş ekskavatör ve damperli. */
export function katalog() {
  const ek = ekskavator().pisir(ekskavatorPoz(M.id(), 0, 6.4, 1.65, -.35, 0));
  const da = damperli().pisir(damperliPoz(M.id(), .9, 0));
  return { kepce: ek, beko: beko(), damperli: da, greyder: greyder(), vinc: vinc(), mikser: mikser() };
}
