/* Gerçek zamanlı 3B sahneler (three.js, fiziksel malzemeler).
   KaziSahnesi    : ölçüsü canlı değişen çukur, çalışan ekskavatör ve kamyon, lazer tarama.
   MakineSahnesi  : stüdyoda dönen makine kataloğu; makineler tarama düzlemiyle değişir. */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { M, ekskavator, ekskavatorPoz, damperli, damperliPoz, katalog } from './makineler.js';

const azHareket = matchMedia('(prefers-reduced-motion: reduce)').matches;
const kucuk = Math.min(innerWidth, innerHeight) < 620;
const kis = (v, a, b) => Math.max(a, Math.min(b, v));
const yum = t => t*t*(3 - 2*t);
const GUNES = new THREE.Vector3(-.30, .20, -.93).normalize();
const DOKU = new URL('../doku/toprak.webp', import.meta.url).href;

// ── Malzemeler ──
function logoDokusu(renk, nokta) {
  const k = document.createElement('canvas'); k.width = 1024; k.height = 148; const c = k.getContext('2d'), t = new THREE.CanvasTexture(k);
  const ciz = () => { c.clearRect(0, 0, 1024, 148); c.font = '800 132px Archivo, "Arial Narrow", Arial'; try { c.fontStretch = 'extra-condensed'; } catch {} c.textBaseline = 'middle'; const a = 'hafriyatcim', b = '.com', w = c.measureText(a).width, v = c.measureText(b).width, s = Math.min(1, 1000/(w+v)); c.save(); c.translate(512, 70); c.scale(s, 1); c.fillStyle = renk; c.fillText(a, -(w+v)/2, 0); c.fillStyle = nokta; c.fillText(b, -(w+v)/2 + w, 0); c.restore(); t.needsUpdate = true; };
  ciz(); document.fonts?.load('800 100px Archivo').then(ciz).catch(() => {}); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/* Sahadan çıkmış makine: alta doğru toz, yatay yüzeylerde birikme, yer yer leke. */
function kirlet(m, guc, tozRengi) {
  const u = { uKir: { value: guc }, uToz: { value: new THREE.Color(tozRengi) }, tDoku: { value: doku() }, uKes: { value: new THREE.Vector4(0, 1, 0, 1e5) }, uKesR: { value: new THREE.Color('#fff') } }; m.userData.u = u;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vYer, vYon, vDn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvYer = position; vYon = normal; vDn = (modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vYer, vYon, vDn; uniform float uKir; uniform vec3 uToz, uKesR; uniform vec4 uKes; uniform sampler2D tDoku; float kirli = 0.;`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (dot(vDn, uKes.xyz) > uKes.w) discard;')
      .replace('#include <map_fragment>', `#include <map_fragment>
{ vec3 b = abs(vYon); vec2 q = b.y > .6 ? vYer.xz : b.x > .6 ? vYer.zy : vYer.xy;
  float g = texture2D(tDoku, q*.21).b, k = texture2D(tDoku, q*.9+.3).b, a = texture2D(tDoku, vec2(q.x*.9, q.y*.09)).b;
  float alt = smoothstep(2.6, .1, vDn.y); kirli = uKir*clamp(alt*.75 + smoothstep(.5,1.,vYon.y)*.45 + (g-.5)*1.5 + (a-.5)*.9 - .12, 0., 1.)*(.55+.75*k);
  kirli = clamp(kirli, 0., .92); diffuseColor.rgb = mix(diffuseColor.rgb*(.94+.12*g), uToz*(.65+.7*k), kirli); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .95, kirli);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.-kirli;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float d = uKes.w - dot(vDn, uKes.xyz); if (uKes.w < 1e4) totalEmissiveRadiance += uKesR*(exp(-d*22.)*5. + exp(-d*3.)*.35); }')
      .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>');
  };
  return m;
}
let _doku; const doku = () => _doku ||= Object.assign(new THREE.TextureLoader().load(DOKU, () => { for (const s of sahneler) s.iste(); }), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
const sahneler = [];
function malzemeler(govde, { kir = .8, logo = '#1b1512', nokta = '#e85d0c', toz = '#8a5a38', isik = 7 } = {}) {
  const P = (o) => new THREE.MeshPhysicalMaterial(o), l = {};
  l[0] = kirlet(P({ color: govde, roughness: .38, metalness: 0, clearcoat: .8, clearcoatRoughness: .18 }), kir, toz);
  l[1] = kirlet(P({ color: '#17181a', roughness: .62, metalness: .25 }), kir*1.05, toz);
  l[2] = kirlet(P({ color: '#06090b', roughness: .04, metalness: .1, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 1.5 }), kir*.35, toz);
  l[3] = kirlet(P({ color: '#b9bcc0', roughness: .24, metalness: 1 }), kir*.7, toz);
  l[4] = kirlet(P({ color: '#5a3520', roughness: 1 }), 0, toz);
  l[5] = kirlet(P({ color: '#fff', emissive: '#ffe9d2', emissiveIntensity: isik }), 0, toz);
  l[6] = kirlet(P({ map: logoDokusu(logo, nokta), transparent: true, roughness: .45, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }), 0, toz);
  l.hepsi = [0,1,2,3,4,5,6].map(i => l[i]); return l;
}

// ── Ortak motor ──
class Motor {
  constructor(kanvas, { pozlama = 1, parlama = [.35, .5, 1], egri = THREE.ACESFilmicToneMapping }) {
    this.k = kanvas; const r = this.r = new THREE.WebGLRenderer({ canvas: kanvas, antialias: false, powerPreference: 'high-performance' });
    r.toneMapping = egri; r.toneMappingExposure = pozlama; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.s = new THREE.Scene(); this.c = new THREE.PerspectiveCamera(30, 1, .3, 900);
    this.b = new EffectComposer(r, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: kucuk ? 2 : 4 }));
    this.b.addPass(new RenderPass(this.s, this.c)); this.parla = new UnrealBloomPass(new THREE.Vector2(4, 4), ...parlama); this.b.addPass(this.parla); this.b.addPass(new OutputPass());
    this.oran = Math.min(devicePixelRatio || 1, kucuk ? 1.6 : 1.75); this.t = 0; this.son = 0; this.yavas = 0; sahneler.push(this);
    new IntersectionObserver(([e]) => { this.gorunur = e.isIntersecting; if (this.gorunur) this.iste(); }, { rootMargin: '60px' }).observe(kanvas);
    new ResizeObserver(() => { this.boyut(); this.iste(); }).observe(kanvas); this.boyut();
  }
  boyut() {
    const r = this.k.getBoundingClientRect(); this.w = Math.max(2, r.width); this.h = Math.max(2, r.height);
    this.r.setPixelRatio(this.oran); this.r.setSize(this.w, this.h, false); this.b.setPixelRatio(this.oran); this.b.setSize(this.w, this.h);
  }
  iste() {
    if (this.bekliyor || !this.gorunur) return; this.bekliyor = true;
    requestAnimationFrame(z => {
      this.bekliyor = false; const ham = (z - this.son)/1000, dt = Math.min(.05, ham || .016); this.son = z; if (!azHareket) this.t += dt;
      // zayıf ekran kartında çözünürlüğü kademeli düşür
      if (ham < .5) { this.yavas = this.yavas*.95 + ham*.05; if (this.yavas > .030 && this.oran > .75 && this.t - (this.sonAyar || 0) > 1.5) { this.oran = Math.max(.75, this.oran*.82); this.sonAyar = this.t; this.boyut(); } }
      const surer = this.kare(dt); this.b.render(dt); if (!azHareket || surer) this.iste();
    });
  }
  kamera(hedef, az, el, uz, fov, sx, sy) {
    const c = this.c; c.fov = fov*57.2958; c.aspect = this.w/this.h; c.near = uz*.06; c.far = uz*6 + 500; c.updateProjectionMatrix();
    c.projectionMatrix.elements[8] = -sx; c.projectionMatrix.elements[9] = -sy; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    c.position.set(hedef[0] + uz*Math.sin(az)*Math.cos(el), hedef[1] + uz*Math.sin(el), hedef[2] + uz*Math.cos(az)*Math.cos(el)); c.lookAt(...hedef); c.updateMatrixWorld();
    this.VP = new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).elements;
  }
  ekran(p) { const m = this.VP, w = m[3]*p[0]+m[7]*p[1]+m[11]*p[2]+m[15], q = M.p(m, p); return [(q[0]/w*.5+.5)*this.w, (.5-q[1]/w*.5)*this.h]; }
  /* Ekran noktasının y=0 düzlemindeki karşılığı (köşeyi sürükleyerek çizmek için). */
  zemin(px, py) {
    const m = this.VP, X = px/this.w*2-1, Y = 1-py/this.h*2;
    const a = m[0]-X*m[3], b = m[8]-X*m[11], e = X*m[15]-m[12], c = m[1]-Y*m[3], d = m[9]-Y*m[11], f = Y*m[15]-m[13], D = a*d-b*c;
    return [(e*d-b*f)/D, (a*f-e*c)/D];
  }
}

// ── Arazi: tek yükseklik alanı, çukur dahil ──
const YUK = `
uniform vec3 uCukur; uniform float uR;
float rs(vec2 p){ p = fract(p*vec2(.1031,.1030)); p += dot(p, p.yx+33.33); return fract((p.x+p.y)*p.x*37.7); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(rs(i),rs(i+vec2(1,0)),f.x), mix(rs(i+vec2(0,1)),rs(i+vec2(1,1)),f.x), f.y)*2.-1.; }
float duvar(vec2 p){ float g = .10*vn(p*1.3)+.05*vn(p*4.1); return max(abs(p.x)-uCukur.x, abs(p.y)-uCukur.y) + g; }
float yuk(vec2 p){
  float d = max(abs(p.x+3.)-(uCukur.x+17.), abs(p.y)-(uCukur.y+10.)), a = smoothstep(0., 70., d);
  float yol = p.x < 0. ? smoothstep(4., 26., abs(p.y+5.)) : 1.;
  float h = a*yol*(6.5 + 6.*sin(p.x*.043+.9)*cos(p.y*.037+.4) + 3.6*sin(p.x*.09+p.y*.071) + 1.7*vn(p*.13) + .6*vn(p*.4));
  h += .05*vn(p*.8) + .025*vn(p*2.7) + .012*vn(p*8.);
  // kamyon ve palet izleri
  float x0 = -uCukur.x - 1.3, iz = smoothstep(x0+1.5, x0-1., p.x);
  float t1 = abs(abs(p.y+5.)-.98); h -= iz*.075*smoothstep(.38,.22,t1)*(1.+.35*sin(p.x*21.)*sin(p.y*30.)); h += iz*.035*smoothstep(.2,.0,abs(t1-.47));
  float t2 = abs(abs(p.y)-1.2); h -= smoothstep(x0-.2,x0-1.2,p.x)*smoothstep(x0-9.,x0-6.,p.x)*.05*smoothstep(.42,.3,t2)*(1.+.7*sin(p.x*31.));
  // çukur: hafif şevli duvar, ufalanan kenar, dişli taban
  float D = uCukur.z, w = .16 + .09*D, q = duvar(p), s = smoothstep(.04, -w, q);
  h += (1.-s)*.10*smoothstep(1.3, .1, q)*smoothstep(.2,1.5,D)*(1.+vn(p*2.2));
  float taban = -D + .05*vn(p*1.7) + .03*sin(p.y*20.)*smoothstep(.1,.8,vn(p*.5)+.4);
  float bas = .06*D*vn(vec2(p.x+p.y, p.x-p.y)*1.1)*s*(1.-s)*4.;
  return mix(h, taban, s) + bas;
}
float kir(float t, float k){   // -4..4 aralığındaki ızgara değerini, çukur kenarında sıklaşan konuma çevirir
  float s = sign(t), a = abs(t), w = .35+.12*uCukur.z, i = max(k-w-.1, k*.4), o = k + .22;
  if (a < 1.) return s*a*i; if (a < 2.) return s*mix(i, o, a-1.); if (a < 3.) return s*mix(o, o+9., (a-2.)*(a-2.)*.6+(a-2.)*.4); float f = a-3.; return s*(o+9.+f*f*150.+f*22.); }
`;
const YER_V = s => s.replace('#include <common>', '#include <common>\n' + YUK + '\nvarying vec3 vP, vG;')
  .replace('#include <beginnormal_vertex>', `vec2 xz = vec2(kir(position.x, uCukur.x), kir(position.z, uCukur.y)); float hh = yuk(xz), ep = .035 + .0012*length(xz);
vec3 objectNormal = normalize(vec3(hh-yuk(xz+vec2(ep,0.)), ep, hh-yuk(xz+vec2(0.,ep)))); vG = objectNormal;`)
  .replace('#include <begin_vertex>', 'vec3 transformed = vec3(xz.x, hh, xz.y); vP = transformed;');
const DER_V = s => s.replace('#include <common>', '#include <common>\n' + YUK).replace('#include <begin_vertex>', 'vec2 xz = vec2(kir(position.x, uCukur.x), kir(position.z, uCukur.y)); vec3 transformed = vec3(xz.x, yuk(xz), xz.y);');

function araziYap(u) {
  const adim = (n0, n1, n2, n3) => { const l = []; const ek = (a, b, n) => { for (let i = 0; i < n; i++) l.push(a + (b-a)*i/n); }; ek(-4,-3,n3); ek(-3,-2,n2); ek(-2,-1,n1); ek(-1,1,n0); ek(1,2,n1); ek(2,3,n2); ek(3,4,n3); l.push(4); return l; };
  const A = kucuk ? adim(26, 16, 18, 26) : adim(56, 30, 40, 44), n = A.length, pos = new Float32Array(n*n*3), ix = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { pos.set([A[i], 0, A[j]], (j*n+i)*3); if (i < n-1 && j < n-1) { const a = j*n+i; ix.push(a, a+n, a+1, a+1, a+n, a+n+1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n*n*3), 3)); g.setIndex(ix);
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u); s.vertexShader = YER_V(s.vertexShader);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vP, vG; uniform vec3 uCukur, uLazer; uniform sampler2D tDoku; uniform float uTara, uIzgara; float pay = 0.;
vec3 oku(float o, vec3 b){ // üç eksenli, iki ölçekli
  vec3 c = vec3(0.); if (b.y > .01) c += b.y*(texture2D(tDoku, vP.xz*o).rgb*.6 + texture2D(tDoku, vP.zx*o*.23+.37).rgb*.4);
  if (b.x > .01) c += b.x*texture2D(tDoku, vP.zy*o).rgb; if (b.z > .01) c += b.z*texture2D(tDoku, vP.xy*o).rgb; return c; }
vec3 kat(float d){
  vec3 c = mix(vec3(.125,.085,.058), vec3(.46,.315,.185), smoothstep(.28,.42,d));
  c = mix(c, vec3(.33,.165,.088), smoothstep(1.3,1.5,d)); c = mix(c, vec3(.205,.118,.078), smoothstep(2.7,2.95,d)); return mix(c, vec3(.185,.175,.165), smoothstep(4.3,4.6,d)); }`)
      .replace('#include <map_fragment>', `vec3 bb = pow(abs(normalize(vG)), vec3(5.)); bb /= bb.x+bb.y+bb.z;
vec3 t1 = oku(.30, bb), t2 = oku(.071, bb); pay = t1.b*.62+t2.b*.38;
float der = -vP.y + (t2.b-.5)*.8 + .10*sin(vP.x*1.1+vP.z*.7); float ic = smoothstep(.12,.3,-vP.y)*step(max(abs(vP.x)-uCukur.x, abs(vP.z)-uCukur.y), .3);
vec3 yuzey = mix(vec3(.215,.150,.102), vec3(.315,.225,.152), smoothstep(.30,.78,t2.b)); 
vec3 tc = mix(yuzey, kat(der), ic); tc *= .52 + 1.25*pay*pay; 
float kose = smoothstep(0., 1.5, min(uCukur.x-abs(vP.x), uCukur.y-abs(vP.z))); tc *= mix(1., .55+.45*kose, ic*smoothstep(uCukur.z*.4, uCukur.z, -vP.y));
diffuseColor.rgb = tc;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = .98 - .22*smoothstep(.3,.1,t2.b);')
      .replace('#include <normal_fragment_maps>', `{ vec2 n1 = (t1.rg-.5)*2., n2 = (t2.rg-.5)*2.; vec2 k = n1*1.0 + n2*.45; k *= 1./(1.+length(vP.xz)*.008);
vec3 N = normalize(vG), T = normalize(abs(N.y) > .6 ? vec3(1.,-N.x/max(N.y,.2),0.) : cross(vec3(0.,1.,0.), N)), B = cross(N, T); normal = normalize((viewMatrix*vec4(normalize(N + T*k.x - B*k.y), 0.)).xyz); }`)
      .replace('#include <emissivemap_fragment>', `{ float r = length(vP.xz), iz = smoothstep(uTara-15., uTara, r)*step(r, uTara), on = exp(-abs(uTara-r)*2.2);
  float y = vP.y/.5, cy = 1.-min(abs(fract(y-.5)-.5)/max(fwidth(y),1e-4)/1.2, 1.); vec2 g = vP.xz, f = fwidth(g), l = abs(fract(g-.5)-.5)/f; float cg = 1.-min(min(l.x,l.y)/1.1, 1.);
  cg *= smoothstep(.35,.1,max(f.x,f.y)); float ust = smoothstep(.0,.4,vP.y);
  float yan = 1.-step(.25, -vP.y); totalEmissiveRadiance += uLazer*(iz*iz*(cg*.55 + cy*max(ust,1.-yan)*1.2) + on*1.1)*uIzgara;
  float q = max(abs(vP.x)-uCukur.x, abs(vP.z)-uCukur.y); totalEmissiveRadiance += uLazer*.0*q; }`);
  };
  const a = new THREE.Mesh(g, m); a.frustumCulled = false; a.receiveShadow = a.castShadow = true;
  a.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); a.customDepthMaterial.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = DER_V(s.vertexShader); };
  return a;
}
const tepe = (x, z, hx, hz) => { const d = Math.max(Math.abs(x+3)-(hx+17), Math.abs(z)-(hz+10)), a = kis(d/70, 0, 1), k = a*a*(3-2*a), y = x < 0 ? yum(kis((Math.abs(z+5)-4)/22, 0, 1)) : 1; return k*y*(6.5 + 6*Math.sin(x*.043+.9)*Math.cos(z*.037+.4) + 3.6*Math.sin(x*.09+z*.071)); };

/* Tozlu akşam göğü. Aynı gök hem arka plan hem yansıma kaynağıdır. */
const gok = (guc = 1) => new THREE.Mesh(new THREE.SphereGeometry(420, 40, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { g: { value: GUNES }, k: { value: guc } },
  vertexShader: 'varying vec3 v; void main(){ v = normalize(position); vec4 p = projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position = p.xyww; }',
  fragmentShader: `varying vec3 v; uniform vec3 g; uniform float k;
float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){ vec3 d = normalize(v), gy = normalize(vec3(g.x, .05, g.z)); float y = d.y, yk = pow(max(dot(normalize(vec3(d.x,0.,d.z)), normalize(vec3(g.x,0.,g.z)))*.5+.5, 0.), 2.);
 vec3 uf = mix(vec3(.20,.12,.12), vec3(1.25,.40,.085), yk); vec3 c = mix(uf, vec3(.20,.125,.15), smoothstep(-.02,.18,y)); c = mix(c, vec3(.045,.058,.098), smoothstep(.08,.55,y)); c = mix(c, vec3(.10,.07,.06), smoothstep(.0,-.10,y));
 vec2 q = d.xz/(abs(y)+.10); float b = n(q*vec2(.55,1.3)+3.)*.5+n(q*vec2(1.3,3.1))*.3+n(q*vec2(3.,7.))*.2; float bl = smoothstep(.46,.82,b)*smoothstep(.01,.10,y); c = mix(c, uf*mix(.45,1.15,yk)+vec3(.02), bl*.55*smoothstep(.75,.1,y));
 float s = max(dot(d, gy), 0.); c += vec3(1.6,.55,.14)*(pow(s,16.)*.26 + pow(s,140.)*.8) + vec3(9.,5.2,2.4)*pow(max(dot(d,g),0.),900.); gl_FragColor = vec4(c*k,1.); }` }));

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

/* Yumuşak toz ve savrulan toprak: tek nokta tamponu. */
class Toz {
  constructor(n) {
    this.n = n; this.l = []; const g = this.g = new THREE.BufferGeometry(); for (const [a, s] of [['position',3],['renk',4],['boy',1]]) g.setAttribute(a, new THREE.BufferAttribute(new Float32Array(n*s), s).setUsage(THREE.DynamicDrawUsage));
    this.o = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { f: { value: 1 } },
      vertexShader: 'attribute vec4 renk; attribute float boy; uniform float f; varying vec4 c; void main(){ c = renk; vec4 p = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*p; gl_PointSize = min(boy*f/-p.z, 420.); }',
      fragmentShader: 'varying vec4 c; void main(){ float r = length(gl_PointCoord-.5)*2.; float a = c.a > .9 ? step(r,.9) : c.a*pow(max(1.-r,0.),1.6); if (a < .004) discard; gl_FragColor = vec4(c.rgb,a); }' })); this.o.frustumCulled = false; this.o.renderOrder = 5;
  }
  ekle(p) { if (this.l.length < this.n) this.l.push(p); }
  kare(dt, f) {
    this.o.material.uniforms.f.value = f; this.l = this.l.filter(p => (p.o -= dt) > 0 && (p.duman || p.p[1] > p.y));
    const { position: P, renk: R, boy: B } = this.g.attributes;
    this.l.forEach((p, i) => { p.v[1] += (p.duman ? .05 : -9.8)*dt; const sn = p.duman ? Math.exp(-dt*1.3) : 1; for (let k = 0; k < 3; k++) { p.v[k] *= sn; p.p[k] += p.v[k]*dt; } const y = p.o/p.o0; P.setXYZ(i, ...p.p); R.setXYZW(i, ...p.r, p.duman ? p.a*Math.min(1, (1-y)*5)*y : 1); B.setX(i, p.duman ? p.b*(1+(1-y)*2.4) : p.b); });
    this.g.setDrawRange(0, this.l.length); P.needsUpdate = R.needsUpdate = B.needsUpdate = true;
  }
}

export class KaziSahnesi extends Motor {
  constructor(kanvas, { etiket, acilis = true }) {
    super(kanvas, { pozlama: 1.0, parlama: [.38, .6, 1.1] }); this.etiket = etiket;
    this.hedef = [12, 9, 3]; this.simdi = [12, 9, azHareket || !acilis ? 3 : .02]; this.kaydir = 0; this.fare = [0, 0]; this.fareS = [0, 0];
    this.gecen = azHareket || !acilis ? 99 : 0; this.tur = azHareket ? .27 : .9; this.kova = 1; this.kamyonX = 0; this.yol = 0; this.dolu = .35; this.faz = 'yukle';
    const s = this.s; s.fog = new THREE.FogExp2('#8a4a2c', .009);
    const g = gok(); s.add(g); const pm = new THREE.PMREMGenerator(this.r), es = new THREE.Scene(); es.add(gok(1.0)); s.environment = pm.fromScene(es, .02, 1, 1000).texture; s.environmentIntensity = .95;
    const L = this.L = new THREE.DirectionalLight('#ff9d55', 5.4); L.castShadow = true; L.shadow.mapSize.setScalar(kucuk ? 1024 : 2048); L.shadow.bias = -.0006; L.shadow.normalBias = .045; L.shadow.radius = 3.5; s.add(L, L.target);
    s.add(new THREE.HemisphereLight('#8fa3c8', '#3a2417', .95));
    this.u = { uCukur: { value: new THREE.Vector3(6, 4.5, 3) }, uR: { value: 9 }, tDoku: { value: doku() }, uTara: { value: 0 }, uIzgara: { value: 1 }, uLazer: { value: new THREE.Color('#ffe2c4').multiplyScalar(1.7) } };
    s.add(araziYap(this.u)); const m = malzemeler('#f0600f', { kir: .5, logo: '#ffffff', nokta: '#1b1512', toz: '#9a7552' }); this.ek = ekskavator().grup(m); this.ka = damperli().grup(m); s.add(this.ek, this.ka);
    // kepçe önünü aydınlatan lamba
    this.lamba = new THREE.SpotLight('#ffe9d0', 340, 34, .66, .85, 1.8); s.add(this.lamba, this.lamba.target);
    // kamyon farları ve dolgu: arkadan gelen güneşe karşı makinenin yüzü okunsun
    this.far = new THREE.SpotLight('#ffe9d0', 300, 46, .5, .9, 1.7); s.add(this.far, this.far.target);
    const dolgu = new THREE.DirectionalLight('#cfdcff', 1.15); dolgu.position.set(30, 26, 44); s.add(dolgu);
    this.taslar(); this.hologram(); this.toz = new Toz(kucuk ? 500 : 1400); s.add(this.toz.o);
  }
  taslar() {
    const n = kucuk ? 500 : 1500, g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = .78 + .3*Math.sin(x*5.1+y*3.3)*Math.sin(z*4.7+x); p.setXYZ(i, x*k, y*k*.66, z*k*.86); } g.computeVertexNormals();
    const i = this.tas = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: .96, flatShading: true }), n); i.castShadow = i.receiveShadow = true; i.frustumCulled = false; const c = new THREE.Color();
    this.tasV = Array.from({ length: n }, (_, k) => { const r = 3 + 62*Math.pow(Math.random(), 1.5), a = Math.random()*6.2832, b = .025 + .30*Math.pow(Math.random(), 7); i.setColorAt(k, c.setHSL(.055 + Math.random()*.02, .28 + Math.random()*.25, .13 + Math.random()*.17)); return { x: r*Math.cos(a), z: r*Math.sin(a), b, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random()*.5, Math.random()*6, Math.random()*.5)) }; });
    this.s.add(i);
  }
  tasDiz(hx, hz) {
    const m = new THREE.Matrix4(), v = new THREE.Vector3(), o = new THREE.Vector3();
    this.tasV.forEach((t, i) => { const ic = Math.abs(t.x) < hx+.35 && Math.abs(t.z) < hz+.35, yol = t.x < -hx && Math.abs(t.z+2) < 5.4 && t.b > .09; m.compose(v.set(t.x, tepe(t.x, t.z, hx, hz) + t.b*.15, t.z), t.q, o.setScalar(ic || yol ? 0 : t.b)); this.tas.setMatrixAt(i, m); }); this.tas.instanceMatrix.needsUpdate = true;
  }
  /* Ölçü hologramı: köşe ışınları, üst çerçeve, taban çerçevesi, ölçü okları */
  hologram() {
    const mal = this.holo = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd9b8').multiplyScalar(2.4), fog: false, transparent: true, opacity: 0 }); this.cub = Array.from({ length: 21 }, () => { const c = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mal); this.s.add(c); return c; });
    this.isin = Array.from({ length: 4 }, () => { const g = new THREE.CylinderGeometry(.022, .022, 1, 8, 1, true); g.translate(0, .5, 0); const c = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { o: { value: 0 } }, vertexShader: 'varying float y; void main(){ y = position.y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float y; uniform float o; void main(){ gl_FragColor = vec4(vec3(2.4,1.7,1.1)*pow(1.-y,1.7)*o,1.); }' })); this.s.add(c); return c; });
  }
  holoDiz(hx, hz, D, o, k) {
    this.holo.opacity = o; let i = 0; const e = .022*k, cz = (a, b, w = e) => { const c = this.cub[i++]; c.visible = o > .01; c.position.set((a[0]+b[0])/2, (a[1]+b[1])/2, (a[2]+b[2])/2); c.scale.set(Math.abs(a[0]-b[0])+w, Math.abs(a[1]-b[1])+w, Math.abs(a[2]-b[2])+w); };
    const y = .16, f = -D + .12, a = hx + 1, b = hz + 1; 
    cz([-hx,y,-hz],[hx,y,-hz]); cz([-hx,y,hz],[hx,y,hz]); cz([-hx,y,-hz],[-hx,y,hz]); cz([hx,y,-hz],[hx,y,hz]);
    const ix = hx - .25 - .09*D, iz = hz - .25 - .09*D; cz([-ix,f,-iz],[ix,f,-iz]); cz([-ix,f,iz],[ix,f,iz]); cz([-ix,f,-iz],[-ix,f,iz]); cz([ix,f,-iz],[ix,f,iz]);
    cz([-hx,y,b],[hx,y,b]); cz([-hx,y,b-.35],[-hx,y,b+.35]); cz([hx,y,b-.35],[hx,y,b+.35]); cz([a,y,-hz],[a,y,hz]); cz([a-.35,y,-hz],[a+.35,y,-hz]); cz([a-.35,y,hz],[a+.35,y,hz]);
    while (i < this.cub.length) this.cub[i++].visible = false;
    [[-hx,-hz],[hx,-hz],[hx,hz],[-hx,hz]].forEach(([x, z], j) => { const c = this.isin[j]; c.position.set(x, y, z); c.scale.set(k, 2.1*k, k); c.material.uniforms.o.value = o*(.8+.2*Math.sin(this.t*2.2+j)); });
  }
  olcu(en, boy, der) { this.hedef = [en, boy, der]; this.iste(); }
  kare(dt) {
    this.gecen += dt; const k = azHareket ? 1 : 1 - Math.exp(-dt*5); let fark = 0;
    if (this.gecen > 1.5) for (let i = 0; i < 3; i++) { const f = this.hedef[i]-this.simdi[i]; this.simdi[i] += f*(this.gecen < 5 && i === 2 ? k*.45 : k); fark += Math.abs(f); }
    for (let i = 0; i < 2; i++) this.fareS[i] += (this.fare[i]-this.fareS[i])*(1-Math.exp(-dt*3));
    const [en, boy, der] = this.simdi, hx = en/2, hz = boy/2; this.u.uCukur.value.set(hx, hz, Math.max(.01, der));
    if (fark > .005 || !this.dizili) { this.tasDiz(hx, hz); this.dizili = true; }

    if (!azHareket) {
      const ox = this.kamyonX;
      if (this.faz === 'yukle') {
        const o = this.tur; this.tur += dt/10.5; if (o < .71 && this.tur >= .71) this.bosalt = .6;
        if (this.tur >= 1) { this.tur -= 1; if (++this.kova > 4) { this.faz = 'git'; this.tur = 0; } }
      } else if (this.faz === 'git') { this.hizK = Math.min(9, (this.hizK || 0) + dt*1.3); this.kamyonX += dt*this.hizK; if (this.kamyonX > 95) { this.faz = 'gel'; this.dolu = 0; this.kamyonX = 60; this.hizK = 0; } }
      else { this.kamyonX -= dt*Math.min(8, .3 + this.kamyonX*.6); if (this.kamyonX < .05) { this.kamyonX = 0; this.faz = 'yukle'; this.kova = 1; this.tur = .02; } }
      if (Math.abs(this.kamyonX-ox) < 5) this.yol += this.kamyonX - ox;
    }
    const [, dn, r, dk, y0, phi, dl] = turda(kis(this.tur, 0, 1)), ex = -hx - 2.95, kx = ex - 3.7, kz = -5.0, aci = Math.atan2(5.0, -3.7+.55);
    const E = ekskavatorPoz(M.t(ex, .02, 0), dn*aci, r, dk*Math.min(der, 5.6) + y0, phi, kis(dl, 0, 1)), T = damperliPoz(M.mul(M.t(kx - this.kamyonX, -.03, kz), M.ry(Math.PI)), this.dolu, 0, this.yol);
    this.ek.poz(E); this.ka.poz(T);
    const lp = M.p(E[2], [2.8, 1.0, 0]), lh = M.p(E[4], [.2, -.8, 0]); this.lamba.position.set(...lp); this.lamba.target.position.set(...lh); this.lamba.target.updateMatrixWorld();
    this.far.position.set(...M.p(T[0], [4.9, 1.0, 0])); this.far.target.position.set(...M.p(T[0], [18, -.6, 0])); this.far.target.updateMatrixWorld();
    // toprak ve toz
    const top = () => { const v = .7 + Math.random()*.7; return [.40*v, .26*v, .15*v]; }, duman = (p, v, b, a, o) => this.toz.ekle({ p, v, y: -99, o, o0: o, b, a, duman: true, r: [.80, .46, .27] });
    if (this.bosalt > 0) {
      this.bosalt -= dt; this.dolu = Math.min(1, this.dolu + dt/.6*.24); const a = M.p(E[4], [-.3, -.9, 0]), R = () => Math.random()-.5;
      for (let i = 0; i < (kucuk ? 9 : 26); i++) this.toz.ekle({ p: [a[0]+R()*1.1, a[1]+R()*.5, a[2]+R()*1.1], v: [R()*.8, -Math.random(), R()*.8], y: 1.9+Math.random()*.5, o: 1.4, o0: 1.4, b: .04+Math.random()*.11, r: top() });
      for (let i = 0; i < 2; i++) duman([a[0]+R()*1.4, 2.6+Math.random(), a[2]+R()*1.4], [R()*1.2-.3, .5+Math.random()*.5, R()*1.2], 1.6+Math.random(), .16, 2.6);
    }
    if (!azHareket && dl > .6 && dn < .6 && Math.random() < .7) { const a = M.p(E[4], [.2, -1.2, Math.random()-.5]); this.toz.ekle({ p: a, v: [0,0,0], y: Math.abs(a[0]) < hx && Math.abs(a[2]) < hz ? -der : 0, o: 1.6, o0: 1.6, b: .03+Math.random()*.05, r: top() }); }
    if (!azHareket && this.tur > .12 && this.tur < .3 && this.faz === 'yukle' && Math.random() < .35) { const a = M.p(E[4], [-.2, -1.3, (Math.random()-.5)]); duman(a, [Math.random()*.4-.2, .35, Math.random()*.4-.2], 1.2, .13, 2.2); }
    if (this.faz === 'git' && this.kamyonX > .5 && Math.random() < .5) duman([kx - this.kamyonX + 3.2, .4, kz + (Math.random()-.5)*2], [.4, .5, (Math.random()-.5)*.6], 2.2, .15, 3.4);

    // kamera
    const dar = this.w/this.h < 1, Rh = Math.max(7.0, Math.hypot(this.hedef[0]/2, this.hedef[1]/2)*.62 + 3.3), kd = yum(kis(this.kaydir, 0, 1));
    if (this.R === undefined || azHareket) this.R = Rh; if (!this.tutuluyor) this.R += (Rh-this.R)*(1-Math.exp(-dt*3)); const R = this.R, gir = azHareket ? 0 : 1 - yum(kis(this.gecen/3.4, 0, 1));
    const fov = .54, uz = R/Math.tan(fov/2)*(dar ? 1.2*kis(.92*this.h/this.w, 1, 1.6) : 1)*(1 - .42*kd)*(1 + .35*gir);
    this.kamera([-3.1*(1-kd), .5 - der*.45*kd, 0], .60 + .07*Math.sin(this.t*.13) + this.fareS[0]*.14 + kd*.5 - gir*.5, .205 - this.fareS[1]*.04 + (boy > 24 ? .06 : 0) + kd*.5 - gir*.10, uz, fov, (this.kaymaX ?? .2)*(1-kd), (this.kaymaY ?? 0)*(1-kd));
    this.s.fog.density = .30/(uz + 8);
    const L = this.L, S = R*1.55 + 3; L.position.copy(GUNES).multiplyScalar(80); L.target.position.set(-2, 0, 0); L.position.add(L.target.position); Object.assign(L.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 10, far: 160 }); L.shadow.camera.updateProjectionMatrix();
    // tarama: açılışta bir kez, sonra 11 saniyede bir
    const c = this.gecen < 6 ? this.gecen*22 : ((this.gecen - 6) % 11)*20; this.u.uTara.value = azHareket ? -99 : c; this.u.uIzgara.value = kis(1.25 - c/95, 0, 1);
    const oh = azHareket ? 1 : yum(kis((this.gecen - 2)/1.2, 0, 1)); this.holoDiz(hx, hz, der, oh*(1-kis(kd*2.5,0,1)), R/7);
    this.toz.kare(dt, this.h*this.oran/(2*Math.tan(fov/2)));
    if (this.etiket) this.etiket({ en: this.ekran([0, .1, hz+1.5]), boy: this.ekran([hx+1.5, .1, 0]), der: this.ekran([hx, 0, -hz]), kose: this.ekran([hx, 0, hz]) }, oh > .5 && kd < .35);
    return fark > .01;
  }
}

// ═══════════════ MAKİNE KATALOĞU ═══════════════
const KADRAJ = { kepce: [5.1, 2.4, 1.6], beko: [3.9, 1.6, .1], damperli: [4.7, 1.7, .2], greyder: [4.6, 1.6, 0], vinc: [8.0, 5.3, .6], mikser: [4.7, 1.9, .1] };
export class MakineSahnesi extends Motor {
  constructor(kanvas, { ilk }) {
    super(kanvas, { pozlama: 1.0, parlama: [.28, .5, 1.1], egri: THREE.NeutralToneMapping }); const s = this.s, fon = new THREE.Color('#1a1613'); s.background = fon; s.fog = new THREE.Fog(fon, 24, 58);
    s.add(new THREE.Mesh(new THREE.SphereGeometry(300, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { f: { value: fon } }, vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = (projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.)).xyww; }',
      fragmentShader: 'varying vec3 v; uniform vec3 f; void main(){ vec3 d = normalize(v); float g = exp(-pow(d.x*2.6,2.))*exp(-pow((d.y-.02)*5.,2.)); gl_FragColor = vec4(f*mix(1.,.45,smoothstep(.05,.5,d.y)) + vec3(.060,.024,.010)*g*smoothstep(.0,.22,d.y), 1.); }' })));
    // stüdyo: tavanda uzun ışık panelleri; boyada ve camda şerit yansıma bırakır
    const es = new THREE.Scene(), pn = (x, y, z, w, h, r, g) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(r).multiplyScalar(g), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); };
    es.background = new THREE.Color('#4a4340'); pn(0, 9, 0, 14, 2.2, '#fff4ea', 9); pn(0, 8, 7, 14, 1.2, '#fff4ea', 8); pn(0, 8, -7, 14, 1.2, '#ffffff', 8); pn(12, 3, 3, 3, 6, '#ff7a2a', 7); pn(-12, 3.4, -4, 3, 6, '#ff6a18', 9); pn(3, 2.5, 13, 9, 2, '#fff6ee', 2.2);
    s.environment = new THREE.PMREMGenerator(this.r).fromScene(es, .015).texture; s.environmentIntensity = 1.15;
    const L = new THREE.DirectionalLight('#fff4ea', 3.4); L.position.set(7, 16, 9); L.castShadow = true; L.shadow.mapSize.setScalar(kucuk ? 1024 : 2048); L.shadow.radius = 6; L.shadow.normalBias = .04; Object.assign(L.shadow.camera, { left: -11, right: 11, top: 13, bottom: -8, near: 2, far: 45 }); L.shadow.camera.updateProjectionMatrix(); s.add(L);
    const A = new THREE.DirectionalLight('#ff7a30', 3.2); A.position.set(-11, 6, -10); s.add(A);
    // parlak beton zemin: altındaki aynalı kopya yansımayı verir
    this.zeminM = new THREE.MeshPhysicalMaterial({ color: '#38302b', roughness: .62, metalness: 0, specularIntensity: .22, transparent: true, opacity: .86, envMapIntensity: .22 });
    this.zeminM.onBeforeCompile = q => { q.uniforms.tDoku = { value: doku() }; this.zU = q.uniforms.uT = { value: 0 }; q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = (modelMatrix*vec4(position,1.)).xyz;');
      q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; uniform sampler2D tDoku; uniform float uT;').replace('#include <map_fragment>', 'float zt = texture2D(tDoku, vP.xz*.05).b*.6+texture2D(tDoku, vP.zx*.013).b*.4; diffuseColor.rgb *= .6+.9*zt; diffuseColor.a = clamp(.72+.35*zt, 0., .97);').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness*(.7+.6*zt);')
        .replace('#include <emissivemap_fragment>', '{ float r = length(vP.xz); vec2 f = fwidth(vP.xz), l = abs(fract(vP.xz-.5)-.5)/f; float g = 1.-min(min(l.x,l.y),1.); float h = 1.-min(abs(r-8.2)/max(fwidth(r),1e-3)/1.4,1.); float a = atan(vP.z,vP.x); float c = step(.5, fract(a*28.6479)); float h2 = (1.-min(abs(r-8.5)/.09,1.))*c; totalEmissiveRadiance += vec3(1.,.42,.12)*(g*.10*smoothstep(13.,2.,r) + h*1.6 + h2*.5); }'); };
    const z = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), this.zeminM); z.rotation.x = -Math.PI/2; z.receiveShadow = true; z.renderOrder = 1; s.add(z);
    this.mal = malzemeler('#e9590b', { kir: .16, logo: '#ffffff', nokta: '#1b1512', toz: '#6d4c38', isik: 5 }); this.mal2 = malzemeler('#e9590b', { kir: .16, logo: '#ffffff', nokta: '#1b1512', toz: '#6d4c38', isik: 5 });
    this.model = katalog(); this.g = {}; this.don = 0; this.b0 = null; this.kad = [...KADRAJ[ilk]]; this.aci = .7; this.hiz = 0; this.kok = new THREE.Group(); this.ayna = new THREE.Group(); this.ayna.scale.y = -1; s.add(this.kok, this.ayna);
    this.duzlem = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { o: { value: 0 } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 v; uniform float o; void main(){ vec2 e = smoothstep(vec2(0.),vec2(.06),v)*smoothstep(vec2(0.),vec2(.06),1.-v); vec2 g = abs(fract(v*vec2(34.,22.))-.5); float l = smoothstep(.46,.5,max(g.x,g.y)); gl_FragColor = vec4(vec3(1.,.5,.2)*(.05+l*.10)*e.x*e.y*o,1.); }' })); this.duzlem.rotation.y = Math.PI/2; s.add(this.duzlem);
    this.aktif = ilk; this.koy(ilk, this.mal);
  }
  al(ad, mal) { const k = ad + (mal === this.mal ? 'a' : 'b'); return this.g[k] ||= (() => { const a = this.model[ad].grup(mal), b = a.clone(); b.traverse(o => { o.castShadow = o.receiveShadow = false; }); a.poz([M.t(-KADRAJ[ad][2], 0, 0)]); b.children.forEach(c => { c.matrixAutoUpdate = false; c.matrix.fromArray(M.t(-KADRAJ[ad][2], 0, 0)); }); return [a, b]; })(); }
  koy(ad, mal) { const [a, b] = this.al(ad, mal); this.kok.add(a); this.ayna.add(b); return [a, b]; }
  kes(mal, yon, w) { for (const m of mal.hepsi) m.userData.u.uKes.value.set(yon, 0, 0, w); }
  sec(ad) {
    if (ad === this.aktif) return; if (this.don) this.bitir();
    this.eski = this.aktif; this.aktif = ad; [this.mal, this.mal2] = [this.mal2, this.mal]; for (const m of [...this.mal.hepsi, ...this.mal2.hepsi]) m.userData.u.uKesR.value.set('#ff9a4d');
    this.koy(ad, this.mal); this.don = 1e-4; if (azHareket) { this.bitir(); this.kad = [...KADRAJ[ad]]; } this.iste();
  }
  bitir() { this.don = 0; for (const g of [this.kok, this.ayna]) while (g.children.length > 1) g.remove(g.children[0]); this.kes(this.mal, 1, 1e5); this.kes(this.mal2, 1, 1e5); }
  kare(dt) {
    const h = KADRAJ[this.aktif], e = 1 - Math.exp(-dt*3); if (!azHareket) this.kad = this.kad.map((v, i) => v + (h[i]-v)*e);
    if (!this.tut) { this.hiz *= Math.exp(-dt*2.5); this.aci += this.hiz*dt + (azHareket ? 0 : dt*.14); } this.kok.rotation.y = this.ayna.rotation.y = this.aci;
    // tarama düzlemi soldan sağa geçer: önünde eski makine, arkasında yenisi
    if (this.don) { this.don += dt/1.5; if (this.don >= 1) this.bitir(); else { const G = 9.5, x = -G + 2*G*yum(this.don); this.kes(this.mal, 1, x); this.kes(this.mal2, -1, -x); this.duzlem.position.set(x, 3.2, 0); this.duzlem.scale.set(8, 6.4, 1); } }
    this.duzlem.visible = !!this.don; this.duzlem.material.uniforms.o.value = this.don ? Math.min(1, Math.min(this.don, 1-this.don)*8) : 0;
    const [R, y] = this.kad, fov = .42, dar = this.w/this.h < 1.05;
    this.kamera([0, y, 0], 0, .16, R/Math.tan(fov/2)*(dar ? kis(.98*this.h/this.w, 1, 1.5) : 1.04), fov, dar ? 0 : (this.kaymaX ?? .3), this.kaymaY ?? -.04);
    return this.don > 0;
  }
}
