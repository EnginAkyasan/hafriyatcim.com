/* Nokta bulutu motoru. Kütüphanesiz WebGL.
   KaziSahnesi    : ölçüsü canlı değişen çukur, çalışan ekskavatör ve damperli kamyon.
   MakineSahnesi  : noktaları bir makineden diğerine dönüşen katalog sahnesi. */
import { M, ekskavator, ekskavatorPoz, damperli, damperliPoz, katalog } from './makineler.js';

const azHareket = matchMedia('(prefers-reduced-motion: reduce)').matches;
const kucuk = Math.min(innerWidth, innerHeight) < 620;
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i+2), 16) / 255);
const kis = (v, a, b) => Math.max(a, Math.min(b, v));
const yum = t => t*t*(3 - 2*t);

function perspektif(fov, asp, n, f, sx, sy) {
  const t = 1 / Math.tan(fov/2);
  return [t/asp,0,0,0, 0,t,0,0, -sx,-sy,(f+n)/(n-f),-1, 0,0,2*f*n/(n-f),0];
}
function bak(e, c) {
  let z = e.map((v, i) => v - c[i]); const l = Math.hypot(...z); z = z.map(v => v/l);
  let x = [z[2], 0, -z[0]]; const k = Math.hypot(...x); x = x.map(v => v/k);
  const y = [z[1]*x[2]-z[2]*x[1], z[2]*x[0]-z[0]*x[2], z[0]*x[1]-z[1]*x[0]];
  const d = v => -(v[0]*e[0] + v[1]*e[1] + v[2]*e[2]);
  return [x[0],y[0],z[0],0, x[1],y[1],z[1],0, x[2],y[2],z[2],0, d(x),d(y),d(z),1];
}

// ── Ortak GLSL ──
const ORTAK = `
precision highp float;
uniform mat4 uVP; uniform vec3 uEye, uBg; uniform vec2 uFog; uniform float uAc, uPx, uT;
const vec3 GUNES = vec3(.48,.74,.47);
float sis(vec3 p){ return smoothstep(uFog.x, uFog.y, length(p.xz)); }
`;
const ARAZI = `
uniform vec3 uCukur; uniform vec3 uKat[5]; uniform vec3 uTon[5]; uniform vec3 uYer, uCizgi; uniform float uDuz;
float gr(vec2 p){ return sin(p.x*.9+1.3*sin(p.y*.7))*sin(p.y*1.1+.8*sin(p.x*.5)); }
float yuk(vec2 p){
  float d = max(abs(p.x)-(uCukur.x+13.), abs(p.y)-(uCukur.y+9.));
  float yol = p.x < 0. ? smoothstep(4., 20., abs(p.y+5.)) : 1.;
  float a = smoothstep(0., 50., d) * yol;
  float h = 3.2*sin(p.x*.071+.6)*cos(p.y*.063) + 2.1*sin(p.x*.13+p.y*.11) + 1.2*sin(p.y*.21-p.x*.05);
  return (1.-uDuz)*(a*(h+3.4)*1.25 + .045*gr(p*1.7));
}
vec3 katman(float d, vec2 p){
  float n = .16*sin(p.x*.8+p.y*.6)+.09*sin(p.x*2.1-p.y*1.7);
  d += n;
  vec3 c = mix(uKat[0], uKat[1], smoothstep(.36,.44,d));
  c = mix(c, uKat[2], smoothstep(1.55,1.68,d));
  c = mix(c, uKat[3], smoothstep(3.05,3.2,d));
  return mix(c, uKat[4], smoothstep(4.6,4.75,d));
}
bool icinde(vec2 p){ return abs(p.x) < uCukur.x && abs(p.y) < uCukur.y; }
`;

const PROG = {
  // arazi + çukur duvarı + çukur tabanı, nokta
  yerN: [ORTAK + ARAZI + `
attribute vec4 a; attribute float aTur; varying vec3 vC; varying float vA;
void main(){
  vec3 p; vec3 c; float g = 1.; float s = 1.;
  if (aTur < .5) {                                   // arazi
    p = vec3(a.x, 0., a.y); if (icinde(p.xz)) { gl_Position = vec4(2.,2.,2.,1.); gl_PointSize = 0.; return; }
    p.y = yuk(p.xz);
    float eg = yuk(p.xz+vec2(.7,.5)) - p.y;            // güneşe göre eğim: yamaçlar koyulaşır
    float t = clamp(.22 + .5*a.w*a.w + eg*.9 + .12*gr(p.xz*.9), .05, 1.);
    c = mix(uYer, uCizgi, t); s = .62 + .35*t;
  } else if (aTur < 4.5) {                           // duvarlar
    float t = aTur - 1.; vec2 k = uCukur.xy; float e = (a.w-.5)*.1;
    if (t < .5) p = vec3(a.x*k.x, 0., -k.y+e); else if (t < 1.5) p = vec3(a.x*k.x, 0., k.y+e);
    else if (t < 2.5) p = vec3(-k.x+e, 0., a.x*k.y); else p = vec3(k.x+e, 0., a.x*k.y);
    float d = a.y*uCukur.z; p.y = -d; c = katman(d, p.xz);
    g = .72 + .42*a.w; if (t > 1.5) g *= .86; s = 1.05;
  } else {                                           // taban
    p = vec3(a.x*uCukur.x, -uCukur.z + .05*gr(a.xy*uCukur.xy*2.) , a.y*uCukur.y);
    c = katman(uCukur.z, p.xz); g = .8 + .5*a.w;
    vec2 q = abs(fract(p.xz/5.+.5)-.5)*5.; g += .5*step(min(q.x,q.y), .06);
  }
  float r = length(p.xz), on = smoothstep(uAc-7., uAc, r);
  if (aTur < .5) p.y += on*on*2.4*a.w;
  gl_Position = uVP * vec4(p, 1.); gl_Position.z -= .0012*gl_Position.w;
  gl_PointSize = clamp(uPx*s*(.7+.6*a.w)/gl_Position.w, 1., 7.) * step(r, aTur < .5 ? uAc : uAc-7.);
  vC = mix(c*g, uBg, sis(p)); vC = mix(vC, uTon[0], on*step(uAc, 110.)); vA = 1.;
}`, `precision mediump float; varying vec3 vC; varying float vA;
void main(){ vec2 q = gl_PointCoord-.5; if (dot(q,q) > .25) discard; gl_FragColor = vec4(vC, vA); }`],

  // arazi dolgusu (arkadaki noktaları örter)
  yerD: [ORTAK + ARAZI + `
attribute vec4 a; attribute float aTur; varying vec3 vP; varying float vTur;
void main(){
  vec3 p; vec2 k = uCukur.xy; vTur = aTur;
  if (aTur < .5) { p = vec3(a.x, yuk(a.xy)-.05, a.y); }
  else if (aTur < 1.5) p = vec3(a.x*k.x, -a.y*uCukur.z, -k.y);
  else if (aTur < 2.5) p = vec3(a.x*k.x, -a.y*uCukur.z, k.y);
  else if (aTur < 3.5) p = vec3(-k.x, -a.y*uCukur.z, a.x*k.y);
  else if (aTur < 4.5) p = vec3(k.x, -a.y*uCukur.z, a.x*k.y);
  else p = vec3(a.x*k.x, -uCukur.z-.05, a.y*k.y);
  vP = p; gl_Position = uVP * vec4(p, 1.);
}`, '#extension GL_OES_standard_derivatives : enable\n' + ORTAK + ARAZI + `
varying vec3 vP; varying float vTur; uniform float uDolgu, uKal;
void main(){
  float r = length(vP.xz); if (r > uAc) discard;
  vec3 c;
  if (vTur < .5) { if (icinde(vP.xz)) discard; float e = max(abs(vP.x)-uCukur.x, abs(vP.z)-uCukur.y); 
    float eg = yuk(vP.xz+vec2(.7,.5)) - yuk(vP.xz); c = uYer*(1. - .28*clamp(eg,-.4,1.) + .02*gr(vP.xz*.6));
    vec2 g5 = vP.xz/5., f5 = fwidth(g5); vec2 l5 = abs(fract(g5-.5)-.5)/f5;
    float iz = (1.-min(min(l5.x,l5.y)/uKal,1.)) * (1.-smoothstep(40.,75.,length(vP.xz)));
    float y = vP.y/.6, l = abs(fract(y-.5)-.5)/max(fwidth(y), 1e-4), k5 = step(abs(fract(y/5.+.5)-.5), .11);
    float es = (1.-min(l/(uKal*(1.+k5)),1.)) * smoothstep(.25,.6,vP.y);
    c = mix(c, uCizgi, max(iz*.20, es*(.42+.4*k5))); c *= 1.-.16*exp(-e*1.1); }
  else if (vTur < 4.5) { float d = -vP.y; c = katman(d, vP.xz) * (vTur > 2.5 ? .60 : .74); c *= 1.-.30*smoothstep(0., 1., d/uCukur.z); }
  else { vec2 e = uCukur.xy - abs(vP.xz); c = katman(uCukur.z, vP.xz)*.62; c *= .62+.38*smoothstep(0., 2.6, min(e.x,e.y)); }
  c = mix(uBg, c, uDolgu);
  gl_FragColor = vec4(mix(c, uBg, sis(vP)), 1.);
}`],

  // makine noktaları (iki hedefli: dönüşüm için)
  makN: [ORTAK + `
attribute vec3 aP, aN, aP2, aN2; attribute vec4 aI, aI2;
uniform mat4 uM[8]; uniform vec3 uTon[5]; uniform float uDon, uGucu; varying vec3 vC;
void main(){
  mat4 m = uM[int(aI.x+.5)];
  vec3 p = (m*vec4(aP,1.)).xyz, n = normalize((m*vec4(aN,0.)).xyz + vec3(1e-5));
  vec3 c = uTon[int(aI.y+.5)]; float kenar = aI.w; float uc = 0.;
  if (uDon > 0.) {
    float t = clamp(uDon*1.7 - aI.z*.7, 0., 1.); t = t*t*(3.-2.*t); uc = sin(t*3.14159);
    vec3 p2 = (uM[0]*vec4(aP2,1.)).xyz, n2 = (uM[0]*vec4(aN2,0.)).xyz;
    float a = uc*(1.2+aI.z); p = mix(p, p2, t);
    p.xz = mat2(cos(a),-sin(a),sin(a),cos(a)) * p.xz * (1.+uc*.18); p.y += uc*(.5+1.9*aI.z);
    n = normalize(mix(n, n2, t)+vec3(1e-5)); c = mix(c, uTon[int(aI2.y+.5)], t); kenar = mix(kenar, aI2.w, t);
  }
  if (dot(n, uEye-p) < 0. && kenar < .5 && uc < .05) { gl_Position = vec4(2.,2.,2.,1.); gl_PointSize = 0.; return; }
  float isik = .50 + .62*max(dot(n, GUNES), 0.) + .10*n.y;
  isik *= mix(.86+.3*aI.z, 1.3, kenar);
  float r = length(p.xz);
  gl_Position = uVP * vec4(p, 1.); gl_Position.z -= .0011*gl_Position.w;
  gl_PointSize = clamp(uPx*uGucu*(kenar > .5 ? .74 : .66)/gl_Position.w, 1., 6.) * step(r, uAc);
  vC = mix(c*isik + kenar*.05, uBg, sis(p)); 
}`, `precision mediump float; varying vec3 vC;
void main(){ vec2 q = gl_PointCoord-.5; if (dot(q,q) > .25) discard; gl_FragColor = vec4(vC, 1.); }`],

  // makine gövdesi (dolu yüzey) ve zemine düşen gölge
  makD: [ORTAK + `
attribute vec3 aP, aN; attribute vec4 aI; uniform mat4 uM[8]; uniform vec3 uTon[5]; uniform float uGolge;
varying vec3 vC, vP;
void main(){
  mat4 m = uM[int(aI.x+.5)]; vec3 p = (m*vec4(aP,1.)).xyz, n = normalize((m*vec4(aN,0.)).xyz + vec3(1e-5));
  if (uGolge > .5) { p = vec3(p.x - GUNES.x*p.y/GUNES.y, .07, p.z - GUNES.z*p.y/GUNES.y); vC = vec3(0.); }
  else {
    float d = max(dot(n, GUNES), 0.); vec3 v = normalize(uEye-p), h = normalize(v+GUNES);
    vC = uTon[int(aI.y+.5)]*(.34 + .16*n.y + .72*d);
    if (aI.y < 3.5) vC += (aI.y > 1.5 && aI.y < 2.5 ? .34 : .10)*pow(max(dot(n,h),0.), 26.);
    vC = mix(vC, uBg, sis(p));
  }
  vP = p; gl_Position = uVP * vec4(p, 1.);
}`, `precision highp float; varying vec3 vC, vP; uniform float uGolge, uAc, uSil; uniform vec3 uCukur;
void main(){
  if (length(vP.xz) > uAc) discard;
  if (uSil > 0. && fract(52.9829189*fract(dot(floor(gl_FragCoord.xy), vec2(.06711056,.00583715)))) < uSil) discard;
  if (uGolge > .5) { if (abs(vP.x) < uCukur.x && abs(vP.z) < uCukur.y) discard; gl_FragColor = vec4(0.,0.,0.,uGolge*.42); return; }
  gl_FragColor = vec4(vC, 1.);
}`],

  // serbest noktalar: savrulan toprak, ölçü çizgileri
  toz: [ORTAK + `
attribute vec3 aP; attribute vec4 aR; attribute float aB; uniform float uKal; varying vec4 vC;
void main(){ gl_Position = uVP*vec4(aP,1.); gl_Position.z -= .002*gl_Position.w; gl_PointSize = clamp(uPx*aB/gl_Position.w, uKal*1.6, 16.) * step(length(aP.xz), uAc); vC = aR; }`,
  `precision mediump float; varying vec4 vC;
void main(){ vec2 q = gl_PointCoord-.5; if (dot(q,q) > .25) discard; gl_FragColor = vC; }`],
};

class Motor {
  constructor(kanvas, renk) {
    const gl = this.gl = kanvas.getContext('webgl', { antialias: true, stencil: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL yok');
    this.k = kanvas; this.p = {}; this.renk = {};
    for (const n in renk) this.renk[n] = Array.isArray(renk[n]) ? renk[n].flatMap(hex) : hex(renk[n]);
    gl.getExtension('OES_standard_derivatives'); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    this.gorunur = false; this.t = 0; this.son = 0;
    new IntersectionObserver(([e]) => { this.gorunur = e.isIntersecting; if (this.gorunur) this.iste(); }, { rootMargin: '80px' }).observe(kanvas);
    new ResizeObserver(() => { this.boyut(); this.iste(); }).observe(kanvas);
    this.boyut();
  }
  boyut() {
    const o = Math.min(devicePixelRatio || 1, kucuk ? 1.75 : 2), r = this.k.getBoundingClientRect();
    this.w = Math.max(1, r.width); this.h = Math.max(1, r.height);
    const W = Math.round(this.w*o), H = Math.round(this.h*o);
    if (this.k.width !== W || this.k.height !== H) { this.k.width = W; this.k.height = H; }
    this.gl.viewport(0, 0, W, H);
  }
  iste() {
    if (this.bekliyor || !this.gorunur) return; this.bekliyor = true;
    requestAnimationFrame(z => {
      this.bekliyor = false; const dt = Math.min(.05, (z - this.son)/1000 || .016); this.son = z;
      if (!azHareket) this.t += dt;
      const surer = this.kare(dt); if (!azHareket || surer) this.iste();
    });
  }
  prog(ad) {
    const gl = this.gl; if (this.p[ad]) return this.p[ad];
    const [v, f] = PROG[ad], p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
      const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(ad + ': ' + gl.getShaderInfoLog(o));
      gl.attachShader(p, o);
    }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(ad + ': ' + gl.getProgramInfoLog(p));
    const u = {}, a = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const x = gl.getActiveUniform(p, i), n = x.name.replace('[0]', ''); u[n] = [gl.getUniformLocation(p, x.name), x.type]; }
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { const n = gl.getActiveAttrib(p, i).name; a[n] = gl.getAttribLocation(p, n); }
    return this.p[ad] = { p, u, a };
  }
  kullan(ad, uni) {
    const gl = this.gl, P = this.prog(ad); gl.useProgram(P.p);
    const h = { ...this.ortak, ...uni };
    for (const n in P.u) {
      const v = h[n]; if (v === undefined) continue; const [l, t] = P.u[n];
      if (t === gl.FLOAT_MAT4) gl.uniformMatrix4fv(l, false, v); else if (t === gl.FLOAT_VEC3) gl.uniform3fv(l, v);
      else if (t === gl.FLOAT_VEC2) gl.uniform2fv(l, v); else gl.uniform1f(l, v);
    }
    for (let i = 0; i < 8; i++) gl.disableVertexAttribArray(i);
    return P;
  }
  tampon(d, dyn) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, dyn ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); return b; }
  bagla(P, b, adim, alanlar) {
    const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, b);
    for (const [n, s, o] of alanlar) { const l = P.a[n]; if (l === undefined) continue; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, adim*4, o*4); }
  }
  kamera({ hedef, az, el, uz, fov, sx, sy, sis, ac, nokta }) {
    const e = [hedef[0] + uz*Math.sin(az)*Math.cos(el), hedef[1] + uz*Math.sin(el), hedef[2] + uz*Math.cos(az)*Math.cos(el)];
    const VP = M.mul(perspektif(fov, this.w/this.h, uz*.05, uz*8 + 200, sx, sy), bak(e, hedef));
    this.VP = VP;
    this.ortak = { uVP: VP, uEye: e, uBg: this.renk.fon, uFog: sis, uAc: ac, uT: this.t, uTon: this.renk.ton, uKat: this.renk.kat || this.renk.ton, uYer: this.renk.yer, uCizgi: this.renk.cizgi, uDuz: this.duz ? 1 : 0, uKal: 1.1*this.k.width/this.w,
      uPx: nokta * this.k.height / (2*Math.tan(fov/2)) };
  }
  ekran(p) {
    const m = this.VP, w = m[3]*p[0]+m[7]*p[1]+m[11]*p[2]+m[15], q = M.p(m, p);
    return [(q[0]/w*.5+.5)*this.w, (.5-q[1]/w*.5)*this.h];
  }
  /* Ekran noktasının y=0 düzlemindeki karşılığı (köşeyi sürükleyerek çizmek için). */
  zemin(px, py) {
    const m = this.VP, X = px/this.w*2-1, Y = 1-py/this.h*2;
    const a = m[0]-X*m[3], b = m[8]-X*m[11], e = X*m[15]-m[12], c = m[1]-Y*m[3], d = m[9]-Y*m[11], f = Y*m[15]-m[13], D = a*d-b*c;
    return [(e*d-b*f)/D, (a*f-e*c)/D];
  }
  temizle() { const gl = this.gl; gl.clearColor(...this.renk.fon, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); }
  golge(cizimler, cukur, guc = 1) {
    const gl = this.gl; gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
    for (const c of cizimler) c({ uGolge: guc, uCukur: cukur });
    gl.disable(gl.STENCIL_TEST); gl.disable(gl.BLEND); gl.depthMask(true);
  }
}

const ALAN = [['aP',3,0],['aN',3,3],['aI',4,6]], ALAN2 = [['aP2',3,0],['aN2',3,3],['aI2',4,6]];
class Govde {
  constructor(m, model, n) { this.m = m; const t = model.ucgenler(); this.nt = t.length/10; this.bt = m.tampon(t); this.n = n; this.bn = m.tampon(model.ornekle(n)); }
  dolgu(mats, u) { const P = this.m.kullan('makD', { uGolge: 0, uSil: 0, uCukur: [0,0,0], uM: mats, ...u }); this.m.bagla(P, this.bt, 10, ALAN); this.m.gl.drawArrays(this.m.gl.TRIANGLES, 0, this.nt); }
  nokta(mats, u) {
    const gl = this.m.gl, P = this.m.kullan('makN', { uDon: 0, uGucu: 1, uM: mats, ...u }); this.m.bagla(P, this.bn, 10, ALAN);
    for (const n of ['aP2','aN2','aI2']) if (P.a[n] !== undefined) gl.vertexAttrib4f(P.a[n], 0, 0, 0, 0);
    gl.drawArrays(gl.POINTS, 0, this.n);
  }
}
const duz = l => { const o = []; for (let i = 0; i < 8; i++) o.push(...(l[i] || M.id())); return o; };

// ═══════════════ KAZI SAHNESİ ═══════════════
// zaman payı, kule dönüşü, r, y (d çarpanı + sabit), kova açısı, doluluk
const TUR = [
  [0.00, 0, 7.3, 0, 2.2, 1.05, 0], [0.10, 0, 7.25, -1, 1.45, 1.35, 0], [0.19, 0, 6.2, -1, 1.38, .75, .5], [0.29, 0, 5.0, -1, 1.5, -.3, 1],
  [0.36, 0, 5.1, -.8, 2.0, -1.2, 1], [0.50, .12, 5.7, 0, 4.2, -1.3, 1], [0.64, .97, 6.2, 0, 5.3, -1.2, 1], [0.70, 1, 6.25, 0, 5.2, -.7, 1],
  [0.77, 1, 6.3, 0, 5.1, 1.0, 0], [0.82, 1, 6.3, 0, 5.1, 1.3, 0], [0.93, .2, 7.0, 0, 3.6, 1.1, 0], [1.00, 0, 7.3, 0, 2.2, 1.05, 0],
];
function turda(f) {
  let i = 0; while (i < TUR.length-2 && f > TUR[i+1][0]) i++;
  const a = TUR[Math.max(0,i-1)], b = TUR[i], c = TUR[i+1], d = TUR[Math.min(TUR.length-1,i+2)], h = c[0]-b[0], t = (f-b[0])/h;
  return b.map((_, k) => {
    if (!k) return f;
    const eg = (x, y, z) => { const s1 = (y[k]-x[k])/((y[0]-x[0])||1), s2 = (z[k]-y[k])/((z[0]-y[0])||1); return s1*s2 <= 0 ? 0 : 2*s1*s2/(s1+s2); };
    const m0 = eg(a,b,c)*h, m1 = eg(b,c,d)*h, t2 = t*t, t3 = t2*t;
    return (2*t3-3*t2+1)*b[k] + (t3-2*t2+t)*m0 + (-2*t3+3*t2)*c[k] + (t3-t2)*m1;
  });
}

export class KaziSahnesi extends Motor {
  constructor(kanvas, { renk, etiket, acilis = true }) {
    super(kanvas, renk); this.etiket = etiket;
    this.hedef = [12, 9, 3]; this.simdi = [12, 9, azHareket ? 3 : .02]; this.kaydir = 0; this.fare = [0, 0]; this.fareS = [0, 0];
    this.ac = acilis && !azHareket ? 0 : 120; this.tur = azHareket ? .27 : .86; this.kova = 1; this.kamyonX = 0; this.dolu = .3; this.faz = 'yukle'; this.toz = [];
    this.ek = new Govde(this, ekskavator(), kucuk ? 26000 : 62000); this.ka = new Govde(this, damperli(), kucuk ? 16000 : 40000);
    this.yer(); this.serbest = this.tampon(new Float32Array(8*6000), true);
  }
  yer() {
    const nA = kucuk ? 50000 : 120000, nD = kucuk ? 5000 : 11000, nT = kucuk ? 9000 : 20000, d = [];
    for (let i = 0; i < nA; i++) { const r = 118*Math.pow(Math.random(), 1.05), a = Math.random()*Math.PI*2; d.push(r*Math.cos(a), r*Math.sin(a), 0, Math.random(), 0); }
    for (let k = 1; k < 5; k++) for (let i = 0; i < nD; i++) d.push(Math.random()*2-1, Math.random(), 0, Math.random(), k);
    for (let i = 0; i < nT; i++) d.push(Math.random()*2-1, Math.random()*2-1, 0, Math.random(), 5);
    this.nY = d.length/5; this.bY = this.tampon(new Float32Array(d));
    const g = [], N = 120, X = i => { const u = i/N*2-1; return Math.sign(u)*Math.pow(Math.abs(u), 1.7)*125; };
    const kare = (t, ...p) => { for (const q of [0,1,2,0,2,3]) g.push(...p[q], 0, 0, t); };
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) kare(0, [X(i),X(j)], [X(i+1),X(j)], [X(i+1),X(j+1)], [X(i),X(j+1)]);
    for (let k = 1; k < 5; k++) kare(k, [-1,0], [1,0], [1,1], [-1,1]);
    kare(5, [-1,-1], [1,-1], [1,1], [-1,1]);
    this.nG = g.length/5; this.bG = this.tampon(new Float32Array(g));
  }
  olcu(en, boy, der) { this.hedef = [en, boy, der]; this.iste(); }
  kare(dt) {
    const gl = this.gl, k = azHareket ? 1 : 1 - Math.exp(-dt*5.5); let fark = 0;
    if (this.ac > 14 || azHareket) for (let i = 0; i < 3; i++) { const f = this.hedef[i]-this.simdi[i]; this.simdi[i] += f*k; fark += Math.abs(f); }
    if (this.ac < 120) this.ac += dt*(16 + this.ac*.75);
    for (let i = 0; i < 2; i++) this.fareS[i] += (this.fare[i]-this.fareS[i])*(1-Math.exp(-dt*3));
    const [en, boy, der] = this.simdi, hx = en/2, hz = boy/2, c = [hx, hz, Math.max(.02, der)];

    // çalışma döngüsü
    if (!azHareket) {
      if (this.faz === 'yukle') {
        const o = this.tur; this.tur += dt/9.5;
        if (o < .71 && this.tur >= .71) this.bosalt = .55;
        if (this.tur >= 1) { this.tur -= 1; if (++this.kova > 4) { this.faz = 'git'; this.tur = 0; } }
      } else if (this.faz === 'git') { this.kamyonX += dt*(2 + this.kamyonX*.42); if (this.kamyonX > 95) { this.faz = 'gel'; this.dolu = 0; this.kamyonX = 60; } }
      else { this.kamyonX -= dt*Math.min(11, .35 + this.kamyonX*.8); if (this.kamyonX < .06) { this.kamyonX = 0; this.faz = 'yukle'; this.kova = 1; this.tur = .02; } }
    }
    const [, s, r, dk, y0, phi, dl] = turda(kis(this.tur, 0, 1));
    const ex = -hx - 2.95, kx = ex - 3.7, kz = -5.0, aci = Math.atan2(5.0, -3.7+.55);
    const E = ekskavatorPoz(M.t(ex, 0, 0), s*aci, r, dk*Math.min(der, 5.6) + y0, phi, kis(dl, 0, 1));
    const T = damperliPoz(M.mul(M.t(kx - this.kamyonX, 0, kz), M.ry(Math.PI)), this.dolu);
    if (this.bosalt > 0) {
      this.bosalt -= dt; this.dolu = Math.min(1, this.dolu + dt/.55*.24); const a = M.p(E[4], [-.3, -.9, 0]);
      for (let i = 0; i < (kucuk ? 10 : 26); i++) this.toz.push({ p: [a[0]+(Math.random()-.5)*1.1, a[1]+(Math.random()-.5)*.5, a[2]+(Math.random()-.5)*1.1], v: [(Math.random()-.5)*.8, -Math.random(), (Math.random()-.5)*.8], y: 2.0+Math.random()*.6, o: 1.4, b: .05+Math.random()*.09, r: this.renk.kat.slice(3+3*(Math.random()*2|0)) });
    }
    if (!azHareket && dl > .6 && s < .6 && Math.random() < .5) { const a = M.p(E[4], [.2, -1.2, (Math.random()-.5)]); this.toz.push({ p: a, v: [0,0,0], y: Math.abs(a[0]) < hx && Math.abs(a[2]) < hz ? -der : 0, o: 1.6, b: .04+Math.random()*.05, r: this.renk.kat.slice(3) }); }

    // kamera
    const dar = this.w/this.h < 1, Rh = Math.max(9.2, Math.hypot(this.hedef[0]/2, this.hedef[1]/2)*.74 + 4.6), kd = yum(kis(this.kaydir, 0, 1));
    if (this.R === undefined || azHareket) this.R = Rh; if (!this.tutuluyor) this.R += (Rh-this.R)*(1-Math.exp(-dt*3)); const R = this.R;
    const fov = .5, uz = R/Math.tan(fov/2)*(dar ? 1.22*Math.min(1.6, Math.max(1, .92*this.h/this.w)) : 1.0)*(1 - .42*kd);
    this.kamera({ hedef: [-3.1*(1-kd), .2 - der*.45*kd, 0], az: .60 + .10*Math.sin(this.t*.11) + this.fareS[0]*.16 + kd*.5, el: .37 - this.fareS[1]*.07 + (boy > 24 ? .06 : 0) + kd*.5, uz, fov,
      sx: (this.kaymaX ?? .2)*(1-kd), sy: (this.kaymaY ?? 0)*(1-kd), sis: [R*2.6, Math.min(116, R*7.5)], ac: this.ac, nokta: .050*Math.pow(R/9.2, .6)*(kucuk ? 1.25 : 1) });
    this.temizle();
    let P = this.kullan('yerD', { uCukur: c, uDolgu: 1 }); this.bagla(P, this.bG, 5, [['a',4,0],['aTur',1,4]]); gl.drawArrays(gl.TRIANGLES, 0, this.nG);
    P = this.kullan('yerN', { uCukur: c }); this.bagla(P, this.bY, 5, [['a',4,0],['aTur',1,4]]); gl.drawArrays(gl.POINTS, 0, this.nY);
    const mE = duz(E), mT = duz(T);
    this.golge([u => this.ek.dolgu(mE, u), u => this.ka.dolgu(mT, u)], c);
    this.ek.dolgu(mE); this.ka.dolgu(mT); this.ek.nokta(mE); this.ka.nokta(mT);
    this.ciz(c, dt);
    if (this.etiket) this.etiket({ en: this.ekran([0, .1, hz+1.5]), boy: this.ekran([hx+1.5, .1, 0]), der: this.ekran([hx, 0, -hz]), kose: this.ekran([hx, 0, hz]) }, this.ac > 40 && kd < .35);
    return fark > .01;
  }
  ciz([hx, hz, d], dt) {
    const gl = this.gl, v = [], C = this.renk.olcu;
    const cz = (a, b) => { const n = kis(Math.hypot(b[0]-a[0], b[1]-a[1], b[2]-a[2])*12, 8, 420)|0; for (let i = 0; i <= n; i++) { const t = i/n; v.push(a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t, ...C, 1, .11); } };
    if (this.ac > 30) {
      const o = 1.0, y = .12;
      cz([-hx,y,hz+o],[hx,y,hz+o]); cz([-hx,y,hz+.35],[-hx,y,hz+o+.35]); cz([hx,y,hz+.35],[hx,y,hz+o+.35]);
      cz([hx+o,y,-hz],[hx+o,y,hz]); cz([hx+.35,y,-hz],[hx+o+.35,y,-hz]); cz([hx+.35,y,hz],[hx+o+.35,y,hz]);
      cz([hx-.06,0,-hz+.06],[hx-.06,-d,-hz+.06]);
    }
    this.toz = this.toz.filter(p => (p.o -= dt) > 0 && p.p[1] > p.y).slice(-1500);
    for (const p of this.toz) { p.v[1] -= 9.8*dt; for (let i = 0; i < 3; i++) p.p[i] += p.v[i]*dt; v.push(...p.p, ...p.r.slice(0, 3), 1, p.b*1.6); }
    const f = new Float32Array(v.slice(0, 8*6000)); if (!f.length) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.serbest); gl.bufferSubData(gl.ARRAY_BUFFER, 0, f);
    const P = this.kullan('toz', {}); this.bagla(P, this.serbest, 8, [['aP',3,0],['aR',4,3],['aB',1,7]]); gl.drawArrays(gl.POINTS, 0, f.length/8);
  }
}

// ═══════════════ MAKİNE KATALOĞU ═══════════════
const KADRAJ = { kepce: [6.6, 2.3, 1.6], beko: [4.9, 1.6, .1], damperli: [5.6, 1.7, .2], greyder: [5.8, 1.6, 0], vinc: [9.2, 5.0, .6], mikser: [5.6, 1.9, .1] };
export class MakineSahnesi extends Motor {
  constructor(kanvas, { renk, ilk }) {
    super(kanvas, renk); this.duz = true; this.n = kucuk ? 36000 : 95000; this.m = {};
    const k = katalog(); for (const ad in k) { const t = k[ad].ucgenler(); this.m[ad] = { d: k[ad].ornekle(this.n), nt: t.length/10, bt: this.tampon(t) }; }
    this.a = this.b = ilk; this.don = 0; this.bA = this.tampon(this.m[ilk].d); this.bB = this.tampon(this.m[ilk].d);
    this.kad = [...KADRAJ[ilk]]; this.aci = .7; this.hiz = 0;
    const z = []; for (let i = 0; i < (kucuk ? 14000 : 36000); i++) { const r = 26*Math.sqrt(Math.random()), a = Math.random()*6.2832; z.push(r*Math.cos(a), r*Math.sin(a), 0, Math.random(), 0); }
    this.nZ = z.length/5; this.bZ = this.tampon(new Float32Array(z));
    const q = 60, g = []; for (const [x, y] of [[-q,-q],[q,-q],[q,q],[-q,-q],[q,q],[-q,q]]) g.push(x, y, 0, 0, 0); this.bG = this.tampon(new Float32Array(g));
  }
  sec(ad) {
    if (ad === this.b) return;
    if (this.don > .5 || this.don === 0) this.a = this.b;
    this.b = ad; const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bA); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.m[this.a].d);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.m[ad].d);
    this.don = azHareket ? 1 : .0001; if (azHareket) this.kad = [...KADRAJ[ad]]; this.iste();
  }
  kare(dt) {
    const gl = this.gl;
    if (this.don > 0) { this.don += dt/1.35; if (this.don >= 1) { this.a = this.b; this.don = 0; gl.bindBuffer(gl.ARRAY_BUFFER, this.bA); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.m[this.a].d); } }
    const h = KADRAJ[this.b], e = 1 - Math.exp(-dt*3.2); if (!azHareket) this.kad = this.kad.map((v, i) => v + (h[i]-v)*e);
    if (!this.tut) { this.hiz *= Math.exp(-dt*2.5); this.aci += this.hiz*dt + (azHareket ? 0 : dt*.16); }
    const [R, y, x] = this.kad, fov = .42, dar = this.w/this.h < 1.05;
    this.kamera({ hedef: [0, y, 0], az: 0, el: .20, uz: R/Math.tan(fov/2)*(dar ? kis(.98*this.h/this.w, 1, 1.5) : 1.02), fov, sx: dar ? 0 : (this.kaymaX ?? .3), sy: this.kaymaY ?? -.04, sis: [9, 25], ac: 200, nokta: .040*(R/6)*(kucuk ? 1.3 : 1) });
    this.temizle(); const c = [0, 0, .001], K = M.mul(M.ry(this.aci), M.t(-x, 0, 0)), mm = duz([K]);
    let P = this.kullan('yerD', { uCukur: c, uDolgu: 1 }); this.bagla(P, this.bG, 5, [['a',4,0],['aTur',1,4]]); gl.drawArrays(gl.TRIANGLES, 0, 6);
    P = this.kullan('yerN', { uCukur: c }); this.bagla(P, this.bZ, 5, [['a',4,0],['aTur',1,4]]); gl.drawArrays(gl.POINTS, 0, this.nZ);
    const dolgu = (ad, u) => { const g = this.m[ad], P = this.kullan('makD', { uGolge: 0, uSil: 0, uCukur: c, uM: mm, ...u }); this.bagla(P, g.bt, 10, ALAN); gl.drawArrays(gl.TRIANGLES, 0, g.nt); };
    const d = this.don, s0 = d ? kis(d*4, 0, 1) : 0, s1 = d ? kis((1-d)*4, 0, 1) : 1;
    this.golge([u => dolgu(this.a, u)], c, Math.max(.001, 1-s0)); if (d) this.golge([u => dolgu(this.b, u)], c, Math.max(.001, 1-s1));
    if (s0 < 1) dolgu(this.a, { uSil: s0 }); if (d && s1 < 1) dolgu(this.b, { uSil: s1 });
    P = this.kullan('makN', { uDon: d, uGucu: 1, uM: mm }); this.bagla(P, this.bA, 10, ALAN); this.bagla(P, this.bB, 10, ALAN2); gl.drawArrays(gl.POINTS, 0, this.n);
    return d > 0;
  }
}
