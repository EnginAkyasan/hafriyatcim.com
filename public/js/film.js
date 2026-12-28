/* Sinema katmanı: sahne çiziminden sonra çalışan geçişler ve atmosfer.
   Sıra: sahne → ambient occlusion → gün ışığı hüzmeleri → bloom → ton eşleme → renk düzenleme.
   `kalite` 2 tam, 1 hüzmesiz ve az örnekli, 0 yalnızca bloom ve renk; zayıf ekran kartında motor düşürür. */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const TAM = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const gecis = (uniforms, fragmentShader, defines = {}) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, defines, vertexShader: TAM, fragmentShader, depthTest: false, depthWrite: false }));
const V2 = () => ({ value: new THREE.Vector2() });

export class Film {
  constructor(r, sahne, kamera, { parlama, gunes = null, ornek = 4, kalite = 2, yaricap = 1.5, tavan = 60, renk = {} }) {
    Object.assign(this, { r, sahne, kamera, gunes, kalite });
    const T = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
    this.ana = T({ depthBuffer: true, samples: ornek, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.son = T(); this.a = T({ format: THREE.RGFormat }); this.b = T({ format: THREE.RGFormat }); this.h1 = T(); this.h2 = T();
    const derin = { value: this.ana.depthTexture }, ters = { value: kamera.projectionMatrixInverse };
    // Ekran uzayı AO: yüzey normali derinlikten kurulur, ek geometri çizimi gerekmez. Yarım çözünürlükte.
    this.ao = gecis({ derin, ters, px: V2(), odak: { value: 1 }, yar: { value: yaricap } }, `
varying vec2 u; uniform sampler2D derin; uniform mat4 ters; uniform vec2 px; uniform float odak, yar;
vec3 yer(vec2 q){ vec4 p = ters*vec4(vec3(q, texture2D(derin, q).x)*2.-1., 1.); return p.xyz/p.w; }
void main(){
  if (texture2D(derin, u).x >= 1.) { gl_FragColor = vec4(1., 9000., 0., 1.); return; }
  vec3 p = yer(u), a = yer(u+vec2(px.x,0.))-p, b = p-yer(u-vec2(px.x,0.)), c = yer(u+vec2(0.,px.y))-p, d = p-yer(u-vec2(0.,px.y));
  vec3 n = normalize(cross(abs(a.z) < abs(b.z) ? a : b, abs(c.z) < abs(d.z) ? c : d));
  float R = clamp(yar*odak/-p.z, 3., 110.), f = 6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715)))), t = 0.;
  for (int i = 0; i < ORNEK; i++) {
    float k = (float(i)+.5)/float(ORNEK), g = f + k*6.2832*3.; vec3 v = yer(u + vec2(cos(g), sin(g))*pow(k, 1.35)*R*px) - p;
    float q = dot(v, v); t += max(0., dot(v, n)/sqrt(q+1e-5) - .10)*max(0., 1.-q/(yar*yar))*smoothstep(0., .05+.0012*-p.z, sqrt(q));
  }
  gl_FragColor = vec4(max(0., 1. - 5.*t/float(ORNEK)), -p.z, 0., 1.);
}`, { ORNEK: 14 });
    this.bul = gecis({ t: { value: null }, y: V2() }, `
varying vec2 u; uniform sampler2D t; uniform vec2 y;
void main(){ vec2 m = texture2D(t, u).xy; float s = m.x, w = 1.; for (int i = -3; i <= 3; i++) if (i != 0) { vec2 q = texture2D(t, u + y*float(i)).xy; float k = exp(-float(i*i)*.12)*max(0., 1.-abs(q.y-m.y)/(.02*m.y+.05)); s += q.x*k; w += k; } gl_FragColor = vec4(s/w, m.y, 0., 1.); }`);
    // Gökyüzünün parlak kısmı güneşten dışa doğru dağıtılır; önüne giren makine ve tepe hüzmeyi keser.
    this.huz = gecis({ t: { value: null }, derin, g: V2(), ilk: { value: 1 } }, `
varying vec2 u; uniform sampler2D t, derin; uniform vec2 g; uniform float ilk;
void main(){ vec3 s = vec3(0.); vec2 d = (g-u)*(ilk > .5 ? .055 : .012), q = u; float w = 1., W = 0.;
  for (int i = 0; i < 12; i++) { vec3 c = texture2D(t, q).rgb; if (ilk > .5) c = min(c, vec3(4.))*step(1., texture2D(derin, q).x)*smoothstep(.9, .2, distance(q, g)); s += c*w; W += w; w *= .93; q += d; } gl_FragColor = vec4(s/W, 1.); }`);
    this.bir = gecis({ t: { value: this.ana.texture }, derin, ao: { value: null }, huz: { value: this.h2.texture }, ters, px: V2(), guc: { value: 1 }, hg: { value: 0 }, tavan: { value: tavan } }, `
varying vec2 u; uniform sampler2D t, derin, ao, huz; uniform mat4 ters; uniform vec2 px; uniform float guc, hg, tavan;
void main(){
  vec3 c = min(texture2D(t, u).rgb, vec3(tavan)); float d = texture2D(derin, u).x, o = 1.;
  if (guc > 0. && d < 1.) { vec4 p = ters*vec4(vec3(u, d)*2.-1., 1.); float z = -p.z/p.w, w = 0.; o = 0.;
    for (int i = 0; i < 4; i++) { vec2 q = texture2D(ao, u + (vec2(i&1, i>>1)-.5)*px).xy; float k = 1e-3 + max(0., 1.-abs(q.y-z)/(.03*z+.05)); o += q.x*k; w += k; }
    o = mix(1., o/w, guc); }
  // kapalı köşe zifiri değil: zeminden seken sıcak ışık kalır, doğrudan ışık alan yer az etkilenir
  float l = dot(c, vec3(.21,.72,.07)); vec3 k = pow(vec3(o), vec3(.86, 1., 1.08)); c *= mix(k, vec3(1.), .45*smoothstep(.35, 1.6, l));
  gl_FragColor = vec4(c + texture2D(huz, u).rgb*hg, 1.);
}`);
    this.parla = new UnrealBloomPass(new THREE.Vector2(4, 4), ...parlama);
    this.cik = new OutputPass(); this.cik.renderToScreen = true;
    const g = this.renk = { zaman: { value: 0 }, golge: { value: new THREE.Vector3(...(renk.golge || [0, 0, 0])) }, isik: { value: new THREE.Vector3(...(renk.isik || [0, 0, 0])) }, ayar: { value: new THREE.Vector4(renk.doygun ?? 1, renk.karsit ?? 0, renk.kenar ?? 0, renk.gren ?? 0) } };
    Object.assign(this.cik.uniforms, g); const m = this.cik.material;
    // Renk düzenleme: gölgeye soğuk, ışığa sıcak ton; yumuşak S eğrisi; kenar karartma; ince gren.
    m.fragmentShader = m.fragmentShader.replace('varying vec2 vUv;', 'varying vec2 vUv; uniform float zaman; uniform vec3 golge, isik; uniform vec4 ayar;');
    const k = m.fragmentShader.lastIndexOf('}');
    m.fragmentShader = m.fragmentShader.slice(0, k) + `
  vec3 c = clamp(gl_FragColor.rgb, 0., 1.); float l = dot(c, vec3(.2126,.7152,.0722));
  c = mix(vec3(l), c, ayar.x); c += golge*pow(1.-l, 3.)*smoothstep(0., .12, l) + isik*smoothstep(.35, 1., l);
  c = clamp(c, 0., 1.); c = mix(c, c*c*(3.-2.*c), ayar.y);
  vec2 q = vUv-.5; c *= 1.-ayar.z*smoothstep(.12, .62, dot(q, q)*1.35);
  c += (fract(sin(dot(gl_FragCoord.xy + zaman*61., vec2(12.9898, 78.233)))*43758.5453)-.5)*ayar.w*(1.-.6*l);
  gl_FragColor.rgb = c;
}`;
  }
  boyut(w, h) {
    const y = [Math.ceil(w/2), Math.ceil(h/2)], c = [Math.ceil(w/4), Math.ceil(h/4)]; this.ana.setSize(w, h); this.son.setSize(w, h); this.a.setSize(...y); this.b.setSize(...y); this.h1.setSize(...c); this.h2.setSize(...c); this.parla.setSize(w, h);
    this.ao.material.uniforms.px.value.set(1/y[0], 1/y[1]); this.bir.material.uniforms.px.value.set(1/y[0], 1/y[1]); this.w = w; this.h = h; this.y = y;
  }
  render(dt = 0) {
    const { r } = this, ciz = (g, h) => { r.setRenderTarget(h); g.render(r); };
    r.setRenderTarget(this.ana); r.render(this.sahne, this.kamera);
    const oto = r.autoClear; r.autoClear = false; const U = this.bir.material.uniforms, ku = this.kalite;
    U.guc.value = ku ? 1 : 0; U.hg.value = 0;
    if (ku) {
      const a = this.ao.material, n = ku > 1 ? 14 : 8; if (a.defines.ORNEK !== n) { a.defines.ORNEK = n; a.needsUpdate = true; }
      a.uniforms.odak.value = this.kamera.projectionMatrix.elements[5]*this.y[1]*.5; ciz(this.ao, this.a); const b = this.bul.material.uniforms;
      b.t.value = this.a.texture; b.y.value.set(1/this.y[0], 0); ciz(this.bul, this.b); b.t.value = this.b.texture; b.y.value.set(0, 1/this.y[1]); ciz(this.bul, this.a); U.ao.value = this.a.texture;
    }
    if (this.gunes && ku > 1) {
      const p = this.gunes.yon.clone().multiplyScalar(400).add(this.kamera.position).applyMatrix4(this.kamera.matrixWorldInverse), on = p.z < 0; p.applyMatrix4(this.kamera.projectionMatrix);
      const uzak = Math.max(Math.abs(p.x), Math.abs(p.y)); if (on && uzak < 2.2) {
        const g = this.huz.material.uniforms; g.g.value.set(p.x*.5+.5, p.y*.5+.5); g.ilk.value = 1; g.t.value = this.ana.texture; ciz(this.huz, this.h1); g.ilk.value = 0; g.t.value = this.h1.texture; ciz(this.huz, this.h2);
        U.hg.value = this.gunes.guc*(1 - THREE.MathUtils.smoothstep(uzak, 1.1, 2.2));
      }
    }
    ciz(this.bir, this.son); this.parla.render(r, null, this.son, dt, false); this.renk.zaman.value = (this.renk.zaman.value + dt) % 7; this.cik.render(r, null, this.son); r.autoClear = oto;
  }
}

// ── Atmosfer ──
/* Hava perspektifi: uzaklaştıkça renk, güneş yönünde sıcak, ters yönde soğuk pusa karışır; mavi daha çok saçılır. */
export function havaPerspektifi(gunes) {
  const g = `vec3(${gunes.toArray().map(v => v.toFixed(4)).join(',')})`, C = THREE.ShaderChunk;
  C.fog_pars_vertex = '#ifdef USE_FOG\nvarying float vFogDepth; varying vec3 vFogYon;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\nvFogDepth = -mvPosition.z; vFogYon = (vec4(mvPosition.xyz, 0.)*viewMatrix).xyz;\n#endif';
  C.fog_pars_fragment = '#ifdef USE_FOG\nuniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogYon;\n#ifdef FOG_EXP2\nuniform float fogDensity;\n#else\nuniform float fogNear, fogFar;\n#endif\n#endif';
  C.fog_fragment = `#ifdef USE_FOG
#ifdef FOG_EXP2
{ vec3 fy = normalize(vFogYon); float gs = max(dot(fy, ${g}), 0.), yo = fogDensity*vFogDepth*exp(-max(cameraPosition.y + vFogYon.y, 0.)*.022);
  vec3 pus = mix(fogColor, vec3(1.15,.64,.32), .06 + .66*pow(gs, 3.)) + vec3(.9,.48,.2)*pow(gs, 24.)*.5;
  gl_FragColor.rgb = gl_FragColor.rgb*exp(-yo*vec3(.75, .95, 1.3)) + pus*(1.-exp(-yo)); }
#else
gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(fogNear, fogFar, vFogDepth));
#endif
#endif`;
}

/* Gökyüzü: Rayleigh, Mie ve ozon için tek saçılımlı ışın yürütme. Güneş sabit olduğundan açılışta bir kez küp haritaya pişirilir. */
export function gokPisir(r, gunes, { boy = 768, pus = 1, bulut = 1 } = {}) {
  const hedef = new THREE.WebGLCubeRenderTarget(boy, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({ side: THREE.BackSide, depthTest: false, uniforms: { G: { value: gunes }, pus: { value: pus }, bulut: { value: bulut } },
    vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 v; uniform vec3 G; uniform float pus, bulut;
const float Y = 6360e3, A = 6430e3; const vec3 bR = vec3(5.8e-6,13.5e-6,33.1e-6), bO = vec3(.65e-6,1.88e-6,.085e-6);
float cik(vec3 o, vec3 d, float R){ float b = dot(o,d), c = dot(o,o)-R*R, D = b*b-c; return D < 0. ? -1. : -b+sqrt(D); }
vec3 yog(float h){ return vec3(exp(-h/7994.), exp(-h/1200.), max(0., 1.-abs(h-25e3)/15e3)); }
float r1(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(r1(i),r1(i+vec2(1,0)),f.x), mix(r1(i+vec2(0,1)),r1(i+vec2(1,1)),f.x), f.y); }
float fb(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 6; i++) { s += a*n(p); p = mat2(1.6,1.2,-1.2,1.6)*p; a *= .5; } return s; }
void main(){
  vec3 d = normalize(v); float yy = d.y; d.y = max(d.y, .004); d = normalize(d); vec3 o = vec3(0., Y+120., 0.), g = normalize(G); float bM = 17e-6*pus;
  float T = cik(o, d, A), dt = T/24., mu = dot(d,g); vec3 od = vec3(0.), R = vec3(0.), M = vec3(0.), gec = vec3(1.);
  for (int i = 0; i < 24; i++) { vec3 p = o + d*(float(i)+.5)*dt; vec3 y = yog(length(p)-Y)*dt; od += y; float L = cik(p, g, A), dl = L/8.; vec3 ol = vec3(0.);
    for (int j = 0; j < 8; j++) ol += yog(length(p+g*(float(j)+.5)*dl)-Y)*dl;
    vec3 t = od+ol; gec = exp(-(bR*t.x + bM*1.1*t.y + bO*t.z)); R += gec*y.x; M += gec*y.y; }
  float pR = .0597*(1.+mu*mu), k = .78, pM = .1194*((1.-k*k)*(1.+mu*mu))/((2.+k*k)*pow(1.+k*k-2.*k*mu, 1.5));
  vec3 c = 27.*(R*bR*(pR+.035) + M*bM*(pM+.03));
  float gy = pow(max(dot(normalize(vec3(d.x,0.,d.z)), normalize(vec3(g.x,0.,g.z)))*.5+.5, 0.), 2.); c = mix(c, dot(c, vec3(.3,.5,.2))*mix(vec3(1.18,.96,.88), vec3(1.95,.98,.40), gy), .78*exp(-d.y*4.6)); c *= mix(vec3(.96,.93,1.08), vec3(1.1,.97,.9), gy);
  // ince tüy bulutlar: güneşe yakın olan içinden parlar
  if (bulut > 0.) { vec2 q = d.xz/(d.y+.09); vec2 w = vec2(fb(q*.7+4.), fb(q*.7+9.)); float b = fb(vec2(q.x*.55+q.y*.25, q.y*1.7-q.x*.5)+w*1.7+2.), t = smoothstep(.40, .74, b)*smoothstep(.015, .14, d.y)*bulut;
    vec3 is = vec3(1.35,.74,.42)*(.55+1.9*pow(max(mu,0.),5.)) + vec3(.16,.19,.26); c = mix(c, is*mix(.62, 1.1, gy), t*.72); }
   c *= mix(vec3(1.), vec3(.42,.36,.31), smoothstep(0., -.12, yy));
  gl_FragColor = vec4(min(c, vec3(24.)), 1.);
}` })));
  const k = new THREE.CubeCamera(.1, 10, hedef), t = r.toneMapping; r.toneMapping = THREE.NoToneMapping; k.update(r, s); r.toneMapping = t; return hedef.texture;
}
