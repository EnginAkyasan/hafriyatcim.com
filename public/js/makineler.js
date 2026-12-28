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

// Malzemeler: GOVDE turuncu boya, KOYU lastik/döküm, CAM koyu cam, METAL çelik, TOPRAK, ISIK led, LOGO, GRI antrasit boya, SEFFAF kabin camı, BEYAZ boya, YELEK
export const GOVDE = 0, KOYU = 1, CAM = 2, METAL = 3, TOPRAK = 4, ISIK = 5, LOGO = 6, GRI = 7, SEFFAF = 8, BEYAZ = 9, YELEK = 10;

const mat4 = m => new THREE.Matrix4().fromArray(m);
/* Köşeleri yuvarlar: keskin kutu yerine bükülmüş sac kenarı. b pahından küçük yay ters döneceği için atlanır. */
function yumusat(poly, r, b) {
  const o = [], n = poly.length;
  poly.forEach((p, i) => {
    const a = poly[(i+n-1)%n], c = poly[(i+1)%n], u = [a[0]-p[0], a[1]-p[1]], v = [c[0]-p[0], c[1]-p[1]], lu = Math.hypot(...u), lv = Math.hypot(...v), l = Math.min(r, .36*lu, .36*lv);
    if (l < 1.5*b || (u[0]*v[0]+u[1]*v[1])/(lu*lv) < -.97) return o.push(p);
    const q = [p[0]+u[0]/lu*l, p[1]+u[1]/lu*l], w = [p[0]+v[0]/lv*l, p[1]+v[1]/lv*l]; for (const t of [0, .33, .67, 1]) { const k = 1-t; o.push([k*k*q[0]+2*k*t*p[0]+t*t*w[0], k*k*q[1]+2*k*t*p[1]+t*t*w[1]]); }
  }); return o;
}

export class Model {
  constructor() { this.ag = new Map(); }

  _ekle(part, tone, g, m) {
    if (g.index) g = g.toNonIndexed();
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'kenar'].includes(a) && !(a === 'uv' && tone === LOGO)) g.deleteAttribute(a);
    if (!g.attributes.kenar) g.setAttribute('kenar', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1));
    if (m) { const x = mat4(m); g.applyMatrix4(x); if (x.determinant() < 0) cevir(g); }
    const k = part + ':' + tone; if (!this.ag.has(k)) this.ag.set(k, []); this.ag.get(k).push(g);
  }

  /* Yan profili (x,y) z0..z1 arasında kalınlaştırır; kenarlar pahlıdır, ışığı gerçek sac gibi tutar. */
  prism(part, poly, z0, z1, tone = GOVDE, { m = null, pah = null, yr = tone === GOVDE || tone === GRI || tone === BEYAZ ? .055 : 0 } = {}) {
    let alan = 0, cevre = 0, enKisa = 9;
    poly.forEach((p, i) => { const q = poly[(i+1) % poly.length], l = Math.hypot(q[0]-p[0], q[1]-p[1]); alan += p[0]*q[1] - q[0]*p[1]; cevre += l; enKisa = Math.min(enKisa, l); });
    const w = Math.abs(z1 - z0), b = pah ?? Math.min(.03, Math.abs(alan)/cevre*.2, w*.22, enKisa*.3);
    if (yr) poly = yumusat(poly, yr, b);
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(poly.map(p => new THREE.Vector2(...p))), { depth: w - 2*b, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 1 });
    g.translate(0, 0, Math.min(z0, z1) + b);
    // pahlı kenarı işaretle: boya önce orada aşınır
    const N = g.attributes.normal, e = new Float32Array(N.count); for (let i = 0; i < N.count; i++) { const z = Math.abs(N.getZ(i)); e[i] = z > .05 && z < .97 ? 1 : 0; } g.setAttribute('kenar', new THREE.BufferAttribute(e, 1));
    this._ekle(part, tone, g, m);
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

  /* Plan görünüşünden (x,z) yukarı doğru kalınlaştırma: karşı ağırlık, tampon, çamurluk. */
  plan(part, poly, y0, y1, tone = GOVDE, o = {}) { this.prism(part, poly.map(([x, z]) => [x, -z]), y0, y1, tone, { ...o, m: o.m ? M.mul(o.m, M.rx(-Math.PI/2)) : M.rx(-Math.PI/2) }); }
  /* Mafsal: iki yanda göbek, ortada mil başı ve kilit plakası. */
  mil(part, x, y, w, rr, m = null) {
    for (const s of [-1, 1]) { const at = (z, a) => { const q = M.mul(M.t(x, y, s*z), M.ry(s*-Math.PI/2)); return m ? M.mul(m, q) : q; };
      this.silindir(part, at(w, 0), rr, .05, GOVDE, 18); this.silindir(part, at(w+.045, 0), rr*.58, .03, METAL, 16); for (let i = 0; i < 4; i++) { const a = i*Math.PI/2 + .6; this.silindir(part, M.mul(at(w+.045, 0), M.t(0, rr*.79*Math.cos(a), rr*.79*Math.sin(a))), .016, .014, KOYU, 6); } }
  }
  /* Kapak: ince derz, menteşe ve kulp. */
  kapak(part, x0, x1, y0, y1, z, tone = KOYU) {
    const s = Math.sign(z), d = .007; for (const [a, b] of [[[x0,y0],[x1,y0]],[[x1,y0],[x1,y1]],[[x1,y1],[x0,y1]],[[x0,y1],[x0,y0]]]) this.line(part, [...a, z], [...b, z], tone, null, d);
    this.box(part, x1-.16, x1-.05, (y0+y1)/2-.022, (y0+y1)/2+.022, Math.min(z, z+s*.03), Math.max(z, z+s*.03), KOYU, { pah: .006 }); for (const y of [y0+.12, y1-.12]) this.box(part, x0-.03, x0+.03, y-.035, y+.035, Math.min(z, z+s*.018), Math.max(z, z+s*.018), KOYU, { pah: .004 });
  }
  /* Kabin: saydam cam, antrasit çerçeve, içinde koltuk, kumanda ve operatör. */
  kabin(part, poly, z0, z1, { alt = 0, bol = [], r = .04, kisi = true } = {}) {
    const lo = Math.min(z0, z1), hi = Math.max(z0, z1), n = poly.length, X = poly.map(p => p[0]), Y = poly.map(p => p[1]); this.prism(part, poly, lo+.02, hi-.02, SEFFAF, { pah: .01 });
    const cub = (a, b, k = r) => { const d = [b[0]-a[0], b[1]-a[1], b[2]-a[2]], l = Math.hypot(...d); this.box(part, -k, l+k, -k, k, -k, k, GRI, { yr: 0, pah: k*.4, m: M.all(M.t(...a), M.ry(-Math.atan2(d[2], d[0])), M.rz(Math.asin(d[1]/l))) }); };
    for (const z of [lo+.03, hi-.03]) { poly.forEach((p, i) => { const q = poly[(i+1)%n]; cub([...p, z], [...q, z]); }); for (const [x, y0, y1] of bol) cub([x, y0, z], [x, y1, z], r*.8); }
    poly.forEach(p => cub([...p, lo+.03], [...p, hi-.03]));
    const zm = (lo+hi)/2, xa = Math.min(...X)+.42, y = alt || Math.min(...Y)+.25, w = Math.min(.24, (hi-lo)*.3);
    this.box(part, xa-.1, xa+.42, y+.28, y+.42, zm-w, zm+w, KOYU, { pah: .03 }); this.prism(part, [[xa-.1,y+.36],[xa+.05,y+.36],[xa-.06,y+1.05],[xa-.2,y+1.05]], zm-w, zm+w, KOYU, { pah: .03 }); this.box(part, xa-.02, xa+.34, y, y+.3, zm-w*.7, zm+w*.7, KOYU);
    for (const s of [-1, 1]) { this.box(part, xa+.1, xa+.5, y+.46, y+.56, zm+s*w*1.25-.05, zm+s*w*1.25+.05, KOYU); this.silindir(part, M.mul(M.t(xa+.46, y+.56, zm+s*w*1.25), M.rz(Math.PI/2)), .018, .18, KOYU, 8); }
    if (!kisi) return; // operatör: yelek, kask
    this.prism(part, [[xa+.0,y+.42],[xa+.26,y+.42],[xa+.24,y+.86],[xa+.14,y+.96],[xa+.02,y+.94],[xa-.02,y+.7]], zm-.19, zm+.19, YELEK, { pah: .05 }); this.box(part, xa+.05, xa+.56, y+.40, y+.54, zm-.17, zm+.17, KOYU, { pah: .05 });
    const kt = M.mul(M.t(xa+.13, y+.98, zm), M.rz(Math.PI/2)); this.lathe(part, [[0,0],[0,.07],[.05,.09],[.13,.1],[.2,.09]], kt, KOYU, 14); this.lathe(part, [[.15,.0],[.15,.145],[.165,.145],[.18,.12],[.24,.11],[.29,.07],[.31,0]], kt, BEYAZ, 16);
    for (const s of [-1, 1]) this.boru(part, [[xa+.1,y+.86,zm+s*.2],[xa+.2,y+.66,zm+s*.27],[xa+.45,y+.7,zm+s*w*1.2]], .05, YELEK);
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
  // kule şasisi ve karşı ağırlık
  g.prism(1, [[-2.15,1.12],[1.75,1.12],[1.75,1.33],[-2.15,1.33]], -1.36, 1.36, GRI);
  const ag = [[-2.02,-1.38],[-2.55,-1.34],[-2.86,-1.12],[-2.97,-.86],[-2.97,.86],[-2.86,1.12],[-2.55,1.34],[-2.02,1.38]];
  g.plan(1, ag, 1.14, 2.36, GRI, { pah: .07, yr: .12 }); g.plan(1, ag.map(([x, z]) => [x*.985-.02, z*.96]), 2.33, 2.44, KOYU, { pah: .03 });
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const z = s*(.28+i*.2); g.prism(1, [[z-.06,1.24],[z+.02,1.24],[z+.12*s+.02,1.42],[z+.12*s-.06,1.42]], -.012, .012, GOVDE, { yr: 0, pah: .003, m: M.mul(M.t(-2.975, 0, 0), M.ry(-Math.PI/2)) }); }
  // motor bölmesi, kaput, yan depolar
  g.prism(1, [[-2.08,1.34],[-.45,1.34],[-.45,2.30],[-.62,2.46],[-2.08,2.46]], -1.36, 1.36, GOVDE, { yr: .09 });
  g.prism(1, [[-1.98,2.46],[-.75,2.46],[-.82,2.70],[-1.9,2.72]], -.78, .5, GRI, { yr: .08, pah: .05 });
  for (const s of [-1, 1]) { g.kapak(1, -1.98, -1.28, 1.44, 2.34, s*1.366); g.kapak(1, -1.2, -.54, 1.44, 2.34, s*1.366); g.box(1, -1.88, -1.40, 1.62, 2.22, s > 0 ? 1.35 : -1.375, s > 0 ? 1.375 : -1.35, KOYU);
    for (let i = 0; i < 9; i++) g.prism(1, [[-1.86,1.65+i*.065],[-1.42,1.65+i*.065],[-1.42,1.675+i*.065],[-1.86,1.675+i*.065]], s > 0 ? 1.36 : -1.40, s > 0 ? 1.40 : -1.36, GRI, { yr: 0, pah: .004 }); }
  g.box(1, -.42, 1.2, 1.34, 1.94, .44, 1.36, GOVDE, { yr: .08 }); g.kapak(1, .12, .72, 1.42, 1.86, 1.366); g.box(1, .84, 1.10, 1.40, 1.44, 1.34, 1.52, KOYU); g.box(1, 1.18, 1.24, 1.42, 1.80, .55, 1.25, KOYU);
  for (let i = 0; i < 5; i++) g.box(1, -.3+i*.3, -.14+i*.3, 1.94, 1.955, .56, 1.24, KOYU, { pah: .004 });
  g.silindir(1, M.mul(M.t(-1.62, 2.66, -.5), M.rz(Math.PI/2)), .075, .46, METAL, 14); g.silindir(1, M.mul(M.t(-1.62, 2.62, -.5), M.rz(Math.PI/2)), .12, .1, KOYU, 14);
  // kabin
  g.prism(1, [[-.4,1.33],[1.56,1.33],[1.63,1.62],[-.4,1.62]], -1.37, -.40, GOVDE);
  g.kabin(1, [[-.36,1.62],[1.62,1.62],[1.70,1.98],[1.32,2.98],[-.30,2.98]], -1.35, -.42, { bol: [[.48, 1.62, 2.98]], alt: 1.60 });
  g.prism(1, [[-.44,2.98],[1.40,2.98],[1.34,3.09],[-.36,3.12]], -1.39, -.38, GOVDE, { yr: .05, pah: .035 });
  g.box(1, .60, .66, 2.05, 2.3, -1.40, -1.36, KOYU);
  // korkuluk
  for (const z of [1.3, .5]) { g.boru(1, [[-.5,2.42,z],[-.5,2.9,z],[-.58,2.98,z],[-1.15,2.98,z],[-1.72,2.98,z],[-1.8,2.9,z],[-1.8,2.42,z]], .018, GRI); g.line(1, [-1.8,2.72,z],[-.5,2.72,z], GRI, null, .012); }
  // bom yatağı
  for (const s of [-1, 1]) g.prism(1, [[.0,1.34],[1.45,1.34],[1.40,1.5],[.80,1.98],[.34,1.98]], s > 0 ? .27 : -.37, s > 0 ? .37 : -.27, GOVDE); g.mil(1, .55, 1.75, .36, .17); g.mil(1, 1.25, 1.40, .36, .11);
  // bom (deve boynu)
  g.prism(2, [[-.18,-.16],[.12,-.2],[1.2,.18],[2.15,.62],[2.9,.66],[4.2,.28],[5.62,-.18],[5.86,.02],[5.7,.2],[4.4,.78],[3.05,1.28],[2.3,1.3],[1.55,.98],[.2,.28],[-.14,.17]], -.25, .25, GOVDE);
  g.prism(2, [[2.3,1.28],[2.75,1.28],[2.62,1.62],[2.45,1.62]], -.16, .16, GOVDE);
  g.silindir(2, M.mul(M.t(2.1, .66, -.52), M.ry(-Math.PI/2)), .09, 1.04, METAL, 12);
  for (const z of [-.12, .12]) { g.line(2, [.3,.4,z],[1.6,1.08,z], KOYU); g.line(2, [1.6,1.08,z],[2.4,1.4,z], KOYU); g.line(2, [3.1,1.36,z],[5.5,.36,z], KOYU); }
  // bom: yan takviye plakaları, mafsallar
  for (const s of [-1, 1]) { const q = [s > 0 ? .245 : -.268, s > 0 ? .268 : -.245]; g.prism(2, [[1.55,.52],[2.25,.76],[2.95,.80],[2.98,1.12],[2.35,1.18],[1.72,.92]], ...q, GOVDE); g.prism(2, [[4.95,.12],[5.62,-.10],[5.76,.03],[5.62,.13],[5.02,.42]], ...q, GOVDE); g.prism(2, [[-.12,-.1],[.5,.02],[.55,.28],[-.1,.12]], ...q, GOVDE); }
  g.mil(2, 2.1, .66, .44, .13); g.mil(2, 5.7, 0, .27, .15); g.mil(2, 2.53, 1.48, .16, .10);
  // arm
  g.prism(3, [[-.72,.16],[-.62,.44],[-.1,.52],[.5,.4],[2.85,.13],[3.08,0],[2.92,-.14],[.4,-.22],[-.05,-.2]], -.19, .19, GOVDE);
  g.mil(3, -.55, .3, .19, .11); g.mil(3, 2.95, 0, .2, .11); g.mil(3, .12, .66, .1, .1); for (const s of [-1, 1]) g.prism(3, [[-.5,.0],[.35,-.12],[.9,.0],[.35,.28],[-.35,.34]], s > 0 ? .185 : -.205, s > 0 ? .205 : -.185, GOVDE);
  g.prism(3, [[-.02,.42],[.28,.42],[.22,.74],[.04,.74]], -.1, .1, GOVDE);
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
  for (let i = 0; i < 5; i++) { const z = -.52 + i*.26; g.prism(4, [[-.38,-1.38],[-.38,-1.48],[-.68,-1.46]], z-.055, z+.055, METAL); g.prism(4, [[-.1,-1.5],[-.42,-1.5],[-.5,-1.44],[-.42,-1.36],[-.1,-1.41]], z-.075, z+.075, KOYU); }
  for (const z of [-.42, 0, .42]) g.prism(4, [[.52,.14],[.90,-.28],[.985,-.72],[.78,-1.17],[.36,-1.4],[-.2,-1.485],[-.2,-1.45],[.34,-1.355],[.74,-1.13],[.93,-.72],[.85,-.3],[.5,.09]], z-.05, z+.05, METAL); g.mil(4, 0, 0, .25, .1);
  for (const s of [-1, 1]) g.prism(4, [[.25,-1.36],[-.44,-1.46],[-.5,-1.2],[-.2,-1.02],[.1,-1.1]], s > 0 ? .61 : -.66, s > 0 ? .66 : -.61, METAL);
  g.prism(4, [[-.1,.06],[.3,.06],[.24,.34],[-.02,.3]], -.24, .24, KOYU);
  // silindirler: birim boy, gövde %58 + mil
  for (const z of [-.44, .44]) { g.lathe(5, [[0,0],[0,.1],[.05,.1],[.05,.088],[.5,.088],[.5,.105],[.58,.105],[.58,.055],[1,.055],[1,0]], M.t(0,0,z), METAL, 14); }
  g.lathe(6, [[0,0],[0,.11],[.05,.11],[.05,.097],[.5,.097],[.5,.115],[.58,.115],[.58,.06],[1,.06],[1,0]], M.id(), METAL, 14);
  // çalışma lambaları, led şeridi, hortumlar, aynalar, logo
  for (const z of [-1.18, -.56]) { g.box(1, 1.24, 1.36, 3.09, 3.2, z-.1, z+.1, KOYU); g.led(1, 1.35, 1.375, 3.105, 3.185, z-.085, z+.085); }
  for (const s of [-1, 1]) g.led(1, -2.90, -2.875, 1.98, 2.06, s*1.02-.09, s*1.02+.09);
  for (const s of [-1, 1]) { g.box(2, 2.62, 2.82, .98, 1.12, s*.3-.05, s*.3+.05, KOYU); g.led(2, 2.81, 2.835, 1.0, 1.1, s*.3-.04, s*.3+.04); }
  for (const z of [-.15, -.07, .07, .15]) g.boru(2, [[.15,.36,z],[.9,.84,z],[1.6,1.12,z],[2.3,1.42,z],[3.1,1.4,z],[4.3,.88,z],[5.35,.42,z]], .021);
  for (const z of [-.1, .1]) g.boru(3, [[-.5,.5,z],[-.1,.66,z],[.1,.8,z],[.4,.79,z]], .02);
  for (const s of [-1, 1]) g.boru(5, [[.02,.02,s*.44],[.02,.16,s*.44],[.3,.15,s*.44],[.54,.13,s*.44]], .018);
  g.boru(1, [[1.5,1.95,-1.34],[1.75,2.2,-1.52],[1.72,2.45,-1.55]], .016); g.box(1, 1.68, 1.74, 2.3, 2.62, -1.66, -1.46, KOYU);
  g.boru(1, [[.95,1.98,1.32],[1.2,2.3,1.45],[1.2,2.5,1.45]], .016); g.box(1, 1.17, 1.23, 2.38, 2.68, 1.36, 1.56, KOYU);
  g.silindir(1, M.mul(M.t(-.1, 3.09, -1.1), M.rz(Math.PI/2)), .055, .12, ISIK, 12);
  g.box(1, .1, .5, 1.36, 1.4, -1.5, -1.34, KOYU); g.box(1, .1, .5, 1.06, 1.1, -1.5, -1.34, KOYU);
  for (let i = 0; i < 12; i++) g.box(1, -1.8+i*.08, -1.765+i*.08, 2.70, 2.735, -.62, .36, KOYU, { pah: .004 });
  g.logo(2, 1.9, .27, M.all(M.t(4.0, .55, .256), M.rz(-.36))); g.logo(2, 1.9, .27, M.all(M.t(4.0, .55, -.256), M.rz(-.36), M.ry(Math.PI)));
  g.logo(1, 1.66, .24, M.all(M.t(-2.978, 1.84, 0), M.ry(-Math.PI/2)));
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
function sasi(g, part, arka, on = [3.35], { yanKoruma = true } = {}) {
  g.box(part, -4.0, 4.3, .82, 1.08, -.45, .45, KOYU);
  // her dingil kendi merkezinde ayrı parça: 3, 4, 5 (dönebilsin diye)
  let d = 3; for (const x of on) { for (const z of [-1.05, 1.05]) g.tekerlek(d, 0, .54, z, .34, 0); g.dingil = (g.dingil || []).concat([[d++, x, .54]]); }
  for (const x of arka) { for (const z of [-1.07, -.71, .71, 1.07]) g.tekerlek(d, 0, .54, z, .32, 0); g.dingil.push([d++, x, .54]); }
  // kabin: beyaz sac, çamurluk kemeri, siyah alt grup
  const kab = [[2.52,1.12],[2.68,1.12],[2.76,1.24],[3.0,1.38],[3.70,1.38],[3.94,1.24],[4.02,1.08],[4.76,1.08],[4.82,1.5],[4.80,1.98],[4.56,2.98],[4.38,3.14],[2.66,3.14],[2.52,3.0]];
  g.prism(part, kab, -1.21, 1.21, BEYAZ, { yr: .10, pah: .055 });
  g.prism(part, [[4.775,2.0],[4.835,2.0],[4.605,2.92],[4.545,2.92]], -1.10, 1.10, CAM, { pah: .018 });
  g.prism(part, [[4.50,2.96],[4.88,2.84],[4.90,2.87],[4.56,3.08]], -1.08, 1.08, KOYU);                       // güneşlik
  g.prism(part, [[4.80,1.14],[4.86,1.14],[4.865,1.84],[4.81,1.90]], -.98, .98, KOYU, { pah: .02 });                   // ızgara
  for (let i = 0; i < 5; i++) g.box(part, 4.855, 4.89, 1.20+i*.125, 1.255+i*.125, -.92, .92, GRI, { yr: 0, pah: .012 });
  g.box(part, 4.86, 4.90, 1.875, 1.90, -.96, .96, METAL, { pah: .005 });
  g.plan(part, [[4.42,-1.27],[4.80,-1.25],[4.99,-1.02],[5.03,-.7],[5.03,.7],[4.99,1.02],[4.80,1.25],[4.42,1.27]], .46, 1.05, GRI, { pah: .045, yr: .08 });
  g.box(part, 5.0, 5.045, .60, .78, -.42, .42, KOYU); for (let i = 0; i < 3; i++) g.silindir(part, M.t(5.02, .92, -.12+i*.12), .018, .02, METAL, 8);
  for (const s of [-1, 1]) {
    const q = (a, b) => s > 0 ? [a, b] : [-b, -a];
    g.box(part, 4.86, 5.012, .68, .92, ...q(.62, 1.02), KOYU, { pah: .03 }); g.silindir(part, M.t(4.99, .80, s*.73), .078, .03, ISIK, 18); g.silindir(part, M.t(4.99, .80, s*.91), .062, .03, ISIK, 18);
    g.led(part, 4.70, 4.73, 3.10, 3.135, ...q(.35, .75)); g.box(part, 4.4, 4.72, 3.08, 3.15, ...q(.30, .80), KOYU);
    // kapı, cam, kulp, basamak
    g.prism(part, [[3.16,2.02],[4.62,2.02],[4.44,2.82],[3.16,2.82]], ...q(1.195, 1.222), CAM, { pah: .008 }); g.line(part, [3.94,2.02,s*1.224],[3.94,2.78,s*1.224], KOYU, null, .014);
    for (const [a, b] of [[[3.08,1.44],[3.08,2.9]],[[3.08,2.9],[4.46,2.9]],[[4.46,2.9],[4.70,1.98]],[[4.70,1.98],[4.70,1.2]]]) g.line(part, [...a, s*1.212], [...b, s*1.212], KOYU, null, .008);
    g.box(part, 3.18, 3.42, 1.80, 1.85, ...q(1.21, 1.245), KOYU, { pah: .01 }); g.boru(part, [[2.98,1.55,s*1.22],[2.98,1.6,s*1.29],[2.98,2.55,s*1.29],[2.98,2.6,s*1.22]], .016, KOYU);
    g.prism(part, [[2.50,1.10],[2.66,1.10],[2.75,1.22],[3.0,1.36],[3.70,1.36],[3.95,1.22],[4.04,1.06],[4.12,1.06],[4.0,1.30],[3.73,1.45],[2.97,1.45],[2.68,1.30],[2.50,1.18]], ...q(1.17, 1.275), KOYU, { pah: .015 });
    g.box(part, 4.12, 4.6, .58, .63, ...q(1.1, 1.26), KOYU); g.box(part, 4.10, 4.62, .84, .89, ...q(1.1, 1.24), KOYU);
    // ayna
    g.boru(part, [[4.50,2.86,s*1.2],[4.66,2.92,s*1.42],[4.68,2.7,s*1.47],[4.66,2.05,s*1.45],[4.58,1.98,s*1.22]], .02, KOYU); g.box(part, 4.60, 4.72, 2.12, 2.66, ...q(1.34, 1.56), KOYU, { pah: .035 }); g.box(part, 4.592, 4.604, 2.16, 2.62, ...q(1.37, 1.53), METAL, { pah: .003 });
    // yan koruma, tepe tutamağı
    if (yanKoruma) { for (const y of [.62, .84]) g.box(part, -.85, .55, y, y+.09, ...q(1.16, 1.20), METAL, { pah: .012 }); for (const x of [-.7, .4]) g.box(part, x-.03, x+.03, .6, 1.0, ...q(1.12, 1.16), KOYU); }
    for (const x of arka) g.prism(part, [[x-.66,.98],[x-.44,1.17],[x+.44,1.17],[x+.66,.98],[x+.63,.96],[x+.42,1.135],[x-.42,1.135],[x-.63,.96]], ...q(.76, 1.26), KOYU);
    g.box(part, arka[arka.length-1]-.76, arka[arka.length-1]-.74, .28, .98, ...q(.62, 1.24), KOYU);                    // paçalık
  }
  // yakıt deposu, hava tankları, akü kutusu, egzoz
  g.prism(part, [[.72,.50],[2.05,.50],[2.05,1.02],[.72,1.02]], .66, 1.20, METAL, { yr: .10, pah: .05 }); for (const x of [.95, 1.78]) g.box(part, x-.03, x+.03, .485, 1.035, .65, 1.212, KOYU, { pah: .008 }); g.silindir(part, M.mul(M.t(1.4, 1.02, 1.0), M.rz(Math.PI/2)), .06, .05, KOYU, 14);
  g.silindir(part, M.t(.75, .86, -.92), .13, .8, KOYU, 18); g.silindir(part, M.t(.75, .60, -.92), .13, .8, KOYU, 18); g.box(part, 1.65, 2.2, .56, 1.0, -1.18, -.7, KOYU, { pah: .03 });
  g.silindir(part, M.mul(M.t(2.40, 1.05, -1.0), M.rz(Math.PI/2)), .085, 1.6, METAL, 16); g.silindir(part, M.mul(M.t(2.40, 2.6, -1.0), M.rz(Math.PI/2)), .055, .62, METAL, 14);
}

// Parçalar: 0 kamyon, 1 damper, 2 yük
export function damperli() {
  const g = new Model();
  sasi(g, 0, [-1.7, -3.05]);
  const yan = [[-3.95,1.32],[2.30,1.32],[2.30,2.80],[-4.12,2.80]];
  for (const s of [-1, 1]) { const q = (a, b) => s > 0 ? [a, b] : [-b, -a];
    g.prism(1, yan, ...q(1.13, 1.20), GOVDE, { yr: .03 }); g.prism(1, [[-4.16,2.72],[2.38,2.72],[2.38,2.90],[-4.18,2.90]], ...q(1.12, 1.31), GOVDE, { pah: .035, yr: 0 }); g.prism(1, [[-3.98,1.26],[2.34,1.26],[2.34,1.46],[-4.0,1.46]], ...q(1.10, 1.285), GRI, { pah: .03, yr: 0 });
    for (let i = 0; i < 9; i++) { const x = -3.78 + i*.735; if (i > 2 && i < 7) { g.box(1, x-.05, x+.05, 1.44, 1.86, ...q(1.19, 1.27), GOVDE, { yr: 0, pah: .02 }); continue; } g.prism(1, [[x-.06,1.42],[x+.06,1.42],[x+.05,2.75],[x-.05,2.75]], ...q(1.19, 1.285), GOVDE, { yr: 0, pah: .028 }); }
    for (let i = 0; i < 6; i++) g.box(0, -3.6+i*1.0, -3.42+i*1.0, 1.10, 1.14, ...q(.44, .47), ISIK, { pah: .004 });
    g.mil(1, -3.72, 1.30, .60, .09); g.boru(1, [[-4.06,2.80,s*1.1],[-4.22,2.86,s*1.1],[-4.26,2.72,s*1.1]], .035, KOYU); }
  g.box(1, -3.95, 2.33, 1.22, 1.34, -1.14, 1.14, KOYU);
  for (let i = 0; i < 9; i++) g.box(1, -3.7+i*.72, -3.62+i*.72, 1.10, 1.24, -.95, .95, GRI, { yr: 0 });
  g.prism(1, [[2.24,1.32],[2.34,1.32],[2.34,3.16],[2.24,3.16]], -1.20, 1.20, GOVDE); for (const z of [-.8, -.27, .27, .8]) g.box(1, 2.33, 2.40, 1.40, 3.05, z-.05, z+.05, GOVDE, { yr: 0, pah: .02 });
  g.prism(1, [[2.26,3.06],[3.60,3.34],[3.64,3.40],[3.58,3.42],[2.26,3.18]], -1.16, 1.16, GOVDE, { yr: 0 }); for (const z of [-.7, 0, .7]) g.prism(1, [[2.3,3.16],[3.55,3.40],[3.55,3.46],[2.3,3.25]], z-.03, z+.03, GRI, { yr: 0 });
  g.prism(1, [[-4.0,1.30],[-3.90,1.30],[-4.07,2.76],[-4.17,2.76]], -1.16, 1.16, GOVDE); for (const z of [-.75, 0, .75]) g.prism(1, [[-4.06,1.36],[-3.98,1.36],[-4.14,2.70],[-4.22,2.70]], z-.06, z+.06, GOVDE, { yr: 0, pah: .02 }); g.prism(1, [[-4.16,2.0],[-4.05,2.0],[-4.07,2.14],[-4.18,2.14]], -1.12, 1.12, GOVDE, { yr: 0, pah: .02 });
  g.lathe(0, [[0,0],[0,.13],[1.0,.13],[1.0,.105],[1.55,.105],[1.55,0]], M.mul(M.t(2.12, 1.02, 0), M.rz(Math.PI/2 - .04)), METAL, 16);   // ön silindir
  g.silindir(1, M.t(-3.9, 2.98, 1.05), .07, 6.1, KOYU, 12);                                                       // branda rulosu
  g.box(0, -4.22, -4.12, .62, .80, -1.1, 1.1, GRI, { yr: 0 }); for (const s of [-1, 1]) g.box(0, -4.16, -4.04, .8, 1.02, s*.86-.24, s*.86+.24, KOYU);
  for (const s of [-1, 1]) g.logo(1, 3.2, .46, M.all(M.t(-.10, 2.28, s*1.204), M.ry(s > 0 ? 0 : Math.PI)));
  for (const s of [-1, 1]) g.led(0, -4.175, -4.155, .86, .96, s*.86-.2, s*.86+.2);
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
  g.box(0, -3.9, 2.3, 1.06, 1.2, -.5, .5, GRI); for (const s of [-1, 1]) { for (let i = 0; i < 6; i++) g.box(0, -4.5, -4.15, 1.25+i*.28, 1.28+i*.28, s > 0 ? .62 : -1.02, s > 0 ? 1.02 : -.62, KOYU, { pah: .006 }); for (const z of [.62, 1.0]) g.line(0, [-4.3, .9, s*z], [-4.3, 3.6, s*z], KOYU, null, .02); }
  const m = M.mul(M.t(-4.0, 2.75, 0), M.rz(-.2));
  g.lathe(0, [[-.05,.0],[-.05,.55],[.5,.72],[2.1,1.2],[3.9,1.18],[5.3,.72],[5.75,.62],[5.75,0]], m, BEYAZ, 36);
  for (let k = 0; k < 3; k++) for (let i = 0; i < 80; i++) {           // helis bantları
    const f = u => { const x = .5 + 4.8*u, r = x < 2.1 ? .72+(x-.5)/1.6*.48 : x < 3.9 ? 1.2 : 1.18-(x-3.9)/1.4*.46, a = u*7 + k*2.094; return M.p(m, [x, (r+.004)*Math.cos(a), (r+.004)*Math.sin(a)]); };
    g.line(0, f(i/80), f((i+1.15)/80), GOVDE, null, .075);
  }
  g.prism(0, [[-4.1,1.08],[-3.5,1.08],[-3.7,2.3],[-4.05,2.3]], -.6, .6, GRI);
  g.prism(0, [[1.25,1.08],[2.2,1.08],[2.05,2.2],[1.4,2.2]], -.7, .7, GRI);
  g.prism(0, [[-4.75,3.45],[-3.95,3.3],[-4.1,2.75],[-4.45,2.75]], -.45, .45, GOVDE);
  g.prism(0, [[-4.4,2.5],[-4.25,2.6],[-5.35,1.45],[-5.5,1.5]], -.24, .24, GRI);
  g.silindir(0, M.t(1.4, 1.6, -1.1), .28, .95, METAL, 16);
  return sabitle(g);
}

export function vinc() {
  const g = new Model();
  const on = [3.35, 1.9], arka = [-1.7, -3.05];
  g.box(0, -4.6, 4.3, .8, 1.12, -1.1, 1.1, KOYU); g.box(0, -4.6, 3.0, 1.10, 1.32, -1.24, 1.24, GOVDE);
  for (const s of [-1, 1]) for (const x of [...on, ...arka]) g.prism(0, [[x-.74,1.02],[x-.5,1.27],[x+.5,1.27],[x+.74,1.02],[x+.70,1.0],[x+.48,1.23],[x-.48,1.23],[x-.70,1.0]], s > 0 ? .80 : -1.30, s > 0 ? 1.30 : -.80, KOYU);
  for (const x of [...on, ...arka]) for (const z of [-1.05, 1.05]) g.tekerlek(0, x, .62, z, .42);
  g.prism(0, [[3.0,1.25],[4.2,1.25],[4.3,.85],[5.02,.85],[5.1,1.4],[4.85,2.35],[3.0,2.35]], -1.22, 1.22, GOVDE, { yr: .1, pah: .055 });
  for (const s of [-1, 1]) { const q = (a, b) => s > 0 ? [a, b] : [-b, -a]; g.prism(0, [[3.35,1.52],[4.86,1.52],[4.72,2.18],[3.35,2.18]], ...q(1.205, 1.232), CAM, { pah: .008 }); g.kapak(0, 3.28, 4.18, 1.30, 2.24, s*1.226); g.box(0, 4.9, 5.13, .92, 1.16, ...q(.62, 1.08), KOYU, { pah: .03 }); g.boru(0, [[4.8,2.2,s*1.2],[4.95,2.25,s*1.45],[4.95,1.9,s*1.48]], .02, KOYU); g.box(0, 4.9, 5.0, 1.62, 2.04, ...q(1.38, 1.56), KOYU, { pah: .03 }); }
  g.plan(0, [[4.6,-1.26],[4.95,-1.22],[5.14,-.9],[5.14,.9],[4.95,1.22],[4.6,1.26]], .5, .86, GRI, { pah: .04, yr: .08 });
  g.prism(0, [[5.03,1.5],[5.1,1.5],[4.9,2.24],[4.83,2.24]], -1.08, 1.08, CAM);
  for (const x of [.55, -4.35]) for (const s of [-1, 1]) {              // ayaklar
    g.box(0, x-.16, x+.16, .92, 1.16, s > 0 ? 1.2 : -2.75, s > 0 ? 2.75 : -1.2, METAL);
    g.silindir(0, M.mul(M.t(x, .08, s*2.62), M.rz(Math.PI/2)), .09, 1.0, METAL, 12);
    g.silindir(0, M.mul(M.t(x, 0, s*2.62), M.rz(Math.PI/2)), .34, .1, KOYU, 20);
  }
  g.prism(0, [[-3.4,1.34],[.4,1.34],[.4,1.95],[-1.2,2.35],[-3.4,2.35]], -.95, .95, GOVDE);
  g.plan(0, [[-3.2,-1.22],[-3.8,-1.2],[-4.08,-.9],[-4.08,.9],[-3.8,1.2],[-3.2,1.22]], 1.45, 2.5, GRI, { pah: .06, yr: .1 }); for (const s of [-1, 1]) { g.kapak(0, -3.0, -1.9, 1.45, 2.2, s*.956); g.kapak(0, -4.4, -3.6, .86, 1.26, s*1.206); g.kapak(0, -.9, .2, .86, 1.26, s*1.206); }
  g.kabin(0, [[-.6,1.5],[1.15,1.5],[1.2,2.2],[.85,3.0],[-.55,3.0]], -1.3, -.5, { bol: [[.2,1.5,3.0]] }); g.prism(0, [[-.64,2.98],[.92,2.98],[.86,3.07],[-.6,3.08]], -1.34, -.46, GOVDE, { yr: .03 });
  // teleskopik bom
  const B = M.mul(M.t(-2.4, 2.35, .15), M.rz(.86));
  [[0,5.6,.4],[5.6,8.4,.33],[8.4,10.8,.27],[10.8,12.8,.21]].forEach(([a, b, h], i) => g.prism(0, [[a,-h],[b,-h],[b,h],[a,h]], -h*.8, h*.8, i % 2 ? METAL : GOVDE, { m: B }));
  for (const s of [-1, 1]) { g.silindir(0, M.t(5.11, 1.04, s*.74), .075, .03, ISIK, 16); g.silindir(0, M.t(5.11, 1.04, s*.95), .06, .03, ISIK, 16); g.logo(0, 3.6, .5, M.all(B, M.t(2.9, 0, s*.325), M.ry(s > 0 ? 0 : Math.PI))); }
  g.prism(0, [[12.7,-.3],[13.4,-.42],[13.4,.1],[12.7,.26]], -.2, .2, KOYU, { m: B });
  const u = M.p(B, [13.3, -.3, 0]);
  for (const z of [-.08, .08]) g.line(0, [u[0],u[1],u[2]+z], [u[0], 4.4, u[2]+z], KOYU);
  g.box(0, u[0]-.16, u[0]+.16, 3.8, 4.4, u[2]-.14, u[2]+.14, KOYU);
  g.lathe(0, [[0,0],[0,.16],[.62,.16],[.62,.11],[1,.11],[1,0]], M.all(M.t(.35,1.9,.15), M.rz(Math.atan2(2.75,-.2)), M.s(2.76,1,1)), METAL, 14); g.mil(0, .12, 4.62, .20, .14, M.t(0, 0, .15));
  return sabitle(g);
}

export function beko() {
  const g = new Model();
  for (const z of [-.95, .95]) { g.tekerlek(0, -1.0, .78, z, .5); g.tekerlek(0, 1.35, .52, z*.98, .36); }
  g.box(0, -1.7, 2.0, .72, 1.05, -.45, .45, KOYU);
  g.prism(0, [[.35,1.0],[2.1,1.0],[2.15,1.5],[2.0,1.72],[.35,1.92]], -.48, .48, GOVDE);
  for (let i = 0; i < 6; i++) g.line(0, [2.14, 1.06+i*.08, -.4], [2.14, 1.06+i*.08, .4], KOYU, [1,0,0]);
  g.kabin(0, [[-1.45,1.05],[.45,1.05],[.62,1.9],[.3,2.82],[-1.35,2.82],[-1.5,2.0]], -.78, .78, { bol: [[-.5,1.05,2.82]], alt: 1.12 }); for (const s of [-1, 1]) { g.kapak(0, .55, 1.95, 1.12, 1.56, s*.486); g.box(0, -.4, .3, .62, .68, s*.78-.14, s*.78+.14, KOYU); }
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
  g.kabin(0, [[-1.15,1.42],[.50,1.42],[.55,1.62],[.38,3.12],[-1.15,3.12]], -.78, .78, { bol: [[-.45,1.42,3.12]], alt: 1.45 }); for (const s of [-1, 1]) g.kapak(0, -3.95, -2.25, 1.0, 1.88, s*.526); g.boru(0, [[3.9,1.55,.3],[3.95,2.1,.3],[3.95,2.15,0],[3.95,2.1,-.3],[3.9,1.55,-.3]], .025, GRI);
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

/* Saha donanımı. Parçalar: 0 yığın tarafı (beton bariyer, duba), 1 sağ kenar (kazık, şerit), 2 yol ağzı. */
export function donanim() {
  const g = new Model();
  const duba = (p, x, z, a = 0) => { const m = M.all(M.t(x, 0, z), M.ry(a)); g.box(p, -.2, .2, 0, .045, -.2, .2, KOYU, { m, pah: .012 }); const k = M.mul(m, M.mul(M.t(0, .045, 0), M.rz(Math.PI/2))); const R = y => .135-.105*y/.68; for (const [a, b, t] of [[0,.22,GOVDE],[.22,.34,BEYAZ],[.34,.46,GOVDE],[.46,.56,BEYAZ],[.56,.68,GOVDE]]) g.lathe(p, [[a,R(a)],[b,R(b)],...(b === .68 ? [[b,0]] : [])], k, t, 14); };
  const bariyer = (p, x, z, a, t) => g.prism(p, [[-.30,0],[.30,0],[.30,.08],[.17,.30],[.09,.82],[-.09,.82],[-.17,.30],[-.30,.08]], -1.0, 1.0, t, { pah: .03, yr: .03, m: M.all(M.t(x, 0, z), M.ry(a)) });
  const kazik = (p, x, z, h = 1.15) => { g.box(p, x-.022, x+.022, -.1, h*.72, z-.022, z+.022, BEYAZ, { yr: 0, pah: .004 }); g.box(p, x-.023, x+.023, h*.72, h, z-.023, z+.023, GOVDE, { yr: 0, pah: .004 }); };
  for (let i = 0; i < 3; i++) bariyer(0, 7.6 + i*.05, -.8 - i*2.14, .03*i, BEYAZ); duba(0, 7.3, 1.1); duba(0, 6.9, 2.5, .4);
  for (let i = 0; i < 4; i++) kazik(1, i*2.0-3, 0); for (const y of [.62, 1.02]) g.boru(1, Array.from({ length: 13 }, (_, i) => [i*.5-3, y-.05*Math.sin((i%4)/4*Math.PI), 0]), .012, GOVDE);
  duba(2, 0, 0); duba(2, -1.9, .35, .5); duba(2, -3.9, .1, 1);
  return g;
}

/* Katalog için tek kareye sabitlenmiş ekskavatör ve damperli. */
export function katalog() {
  const ek = ekskavator().pisir(ekskavatorPoz(M.id(), 0, 6.4, 1.65, -.35, 0));
  const da = damperli().pisir(damperliPoz(M.id(), .9, 0));
  return { kepce: ek, beko: beko(), damperli: da, greyder: greyder(), vinc: vinc(), mikser: mikser() };
}
