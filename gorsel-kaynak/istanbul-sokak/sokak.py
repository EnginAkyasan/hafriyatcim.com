"""İstanbul sokağında altyapı kazısı: koddan kurulan Blender sahnesi. Kullanım: python sokak.py  -> sokak.blend
Eksenler: +y sokağın içi, x yan (sağ +), z yukarı; metre."""
import bpy, numpy as np, gzip, json, base64, math, os, random, sys
from mathutils import Vector, Matrix
D = os.path.dirname(os.path.abspath(__file__))
R = np.random.default_rng(1453); random.seed(1453)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene; KOL = S.collection

# ───────── gürültü ─────────
def _h(i, j, k=0):
    n = (i.astype(np.int64)*374761393 + j.astype(np.int64)*668265263 + k*2147483647*31) & 0xffffffff
    n = ((n ^ (n >> 13))*1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffff)/65535.0
def vn(x, y, s=0):
    i, j = np.floor(x), np.floor(y); f, g = x-i, y-j; f = f*f*(3-2*f); g = g*g*(3-2*g)
    a, b, c, d = _h(i, j, s), _h(i+1, j, s), _h(i, j+1, s), _h(i+1, j+1, s)
    return (a*(1-f)+b*f)*(1-g) + (c*(1-f)+d*f)*g
def fbm(x, y, o=5, s=0):
    t, a, n = 0, .5, 0
    for k in range(o): t = t + a*vn(x*2**k+k*17.3, y*2**k-k*9.1, s+k); n += a; a *= .5
    return t/n
ss = lambda a, b, x: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a), 0, 1))

# ───────── malzeme kurucu ─────────
class Mat:
    def __init__(s, ad):
        s.m = bpy.data.materials.new(ad); s.m.use_nodes = True; s.t = s.m.node_tree; s.t.nodes.clear()
        s.o = s.t.nodes.new('ShaderNodeOutputMaterial')
    def n(s, tip, giris=None, **ozel):
        q = s.t.nodes.new('ShaderNode'+tip)
        for k, v in ozel.items(): setattr(q, k, v)
        for k, v in (giris or {}).items(): s.ver(q.inputs[k], v)
        return q
    def ver(s, i, v):
        if isinstance(v, bpy.types.NodeSocket): s.t.links.new(v, i)
        elif isinstance(v, bpy.types.Node): s.t.links.new(v.outputs[0], i)
        else: i.default_value = (*v, 1) if isinstance(v, tuple) and len(v) == 3 and i.type == 'RGBA' else v
    def yer(s): return s.n('NewGeometry').outputs['Position']
    def olcek(s, v, k): return s.n('VectorMath', {0: v, 1: k}, operation='MULTIPLY').outputs[0]
    def gur(s, v, olcek, detay=5, sert=.55): return s.n('TexNoise', {'Vector': v, 'Scale': olcek, 'Detail': detay, 'Roughness': sert}).outputs[0]
    def ara(s, v, a, b, c=0., d=1.): return s.n('MapRange', {0: v, 1: a, 2: b, 3: c, 4: d}, interpolation_type='SMOOTHSTEP').outputs[0]
    def mt(s, op, a, b=0., c=0.): return s.n('Math', {0: a, 1: b, 2: c}, operation=op, use_clamp=False).outputs[0]
    def kar(s, f, a, b, tur='MIX'):
        q = s.t.nodes.new('ShaderNodeMix'); q.data_type = 'RGBA'; q.blend_type = tur; q.clamp_factor = True
        s.ver(q.inputs[0], f); s.ver(q.inputs[6], a); s.ver(q.inputs[7], b); return q.outputs[2]
    def oz(s, ad): return s.n('Attribute', attribute_name=ad)
    def bsdf(s, bump=None, guc=.3, mes=.02, **g):
        q = s.t.nodes.new('ShaderNodeBsdfPrincipled'); A = {'renk': 'Base Color', 'puruz': 'Roughness', 'metal': 'Metallic', 'kat': 'Coat Weight', 'katp': 'Coat Roughness', 'isik': 'Emission Color', 'isikg': 'Emission Strength', 'alfa': 'Alpha', 'gecir': 'Transmission Weight', 'sss': 'Subsurface Weight', 'kadife': 'Sheen Weight'}
        for k, v in g.items(): s.ver(q.inputs[A[k]], v)
        if bump is not None: s.ver(q.inputs['Normal'], s.n('Bump', {'Height': bump, 'Strength': guc, 'Distance': mes}))
        s.t.links.new(q.outputs[0], s.o.inputs[0]); return s.m

def duz(ad, renk, puruz=.6, metal=0., **k): return Mat(ad).bsdf(renk=renk, puruz=puruz, metal=metal, **k)

def siva(ad, renk, tugla=False):
    """Eski boya: yağmur akıntısı, dökülme, altta görünen sıva; yere yakın yerde kir."""
    m = Mat(ad); p = m.yer(); g = m.gur(p, .55, 6, .6); i = m.gur(p, 9, 5, .6); ak = m.gur(m.olcek(p, (3.2, 3.2, .16)), 1.6, 5, .6)
    z = m.n('SeparateXYZ', {0: p}).outputs[2]
    c = m.kar(m.ara(g, .35, .7, 0, .5), renk, tuple(x*.62 for x in renk)); c = m.kar(m.ara(ak, .48, .72, 0, .62), c, (.055, .05, .045))
    dok = m.ara(m.gur(p, .9, 8, .62), .60, .635); c = m.kar(dok, c, (.27, .235, .20)); c = m.kar(m.mt('MULTIPLY', m.ara(z, 3.2, .1), m.ara(i, .3, .7, .35, .95)), c, (.05, .044, .038))
    ao = m.n('AmbientOcclusion', {'Distance': .5}, samples=4).outputs[1]; c = m.kar(m.ara(ao, .75, .25, 0, .7), c, (.035, .03, .027))
    return m.bsdf(m.mt('SUBTRACT', m.mt('MULTIPLY', i, .35), dok), .5, .012, renk=c, puruz=m.ara(i, .2, .8, .72, .95))

def boya(ad, renk, kir=1., kat=.55, puruz=.36, met=0.):
    """İş makinesi boyası: pahta aşınma ve pas, akıntı, alttan yükselen çamur, yatay yüzeyde toz."""
    m = Mat(ad); p = m.yer(); geo = m.n('NewGeometry'); N = m.n('SeparateXYZ', {0: geo.outputs['Normal']}).outputs[2]; z = m.n('SeparateXYZ', {0: p}).outputs[2]
    k = m.oz('kenar').outputs['Fac']; g = m.gur(p, 1.1, 6, .6); i = m.gur(p, 14, 6, .65); c = m.gur(p, 46, 3, .6)
    renk2 = m.kar(m.ara(g, .35, .7, 0, .45), renk, tuple(x*.68 for x in renk))
    asin = m.mt('MAXIMUM', m.mt('MULTIPLY', k, m.ara(i, .44, .60)), m.ara(m.mt('ADD', m.mt('MULTIPLY', i, .6), m.mt('MULTIPLY', c, .4)), .645, .68)); asin = m.mt('MULTIPLY', asin, kir)
    pas = m.kar(m.ara(c, .35, .65), (.16, .055, .02), (.30, .27, .25)); renk2 = m.kar(asin, renk2, pas)
    ak = m.ara(m.gur(m.olcek(p, (5, 5, .35)), 1.8, 5, .6), .55, .75, 0, .5*kir); renk2 = m.kar(ak, renk2, (.07, .04, .025))
    ao = m.n('AmbientOcclusion', {'Distance': .25}, samples=4).outputs[1]
    cam = m.mt('MULTIPLY', m.ara(z, 1.9, .15), m.ara(m.mt('ADD', g, m.mt('MULTIPLY', i, .5)), .55, .95, .25, 1)); toz = m.mt('MULTIPLY', m.ara(N, .55, .95), m.ara(i, .3, .65, .15, .75)); kr = m.mt('MAXIMUM', cam, m.mt('MAXIMUM', toz, m.ara(ao, .7, .2, 0, .75))); kr = m.mt('MULTIPLY', kr, min(1, .9*kir))
    renk2 = m.kar(kr, renk2, m.kar(i, (.085, .058, .038), (.21, .155, .105)))
    ku = m.mt('SUBTRACT', 1., m.mt('MAXIMUM', kr, asin))
    h = m.mt('ADD', m.mt('MULTIPLY', i, .25), m.mt('SUBTRACT', m.mt('MULTIPLY', kr, m.mt('MULTIPLY', c, .9)), m.mt('MULTIPLY', asin, .5)))
    return m.bsdf(h, .35, .008, renk=renk2, puruz=m.mt('ADD', puruz, m.mt('MULTIPLY', m.mt('MAXIMUM', kr, m.mt('MULTIPLY', asin, .5)), .5)), metal=m.mt('MULTIPLY', m.mt('SUBTRACT', 1., kr), met) if met else m.mt('MULTIPLY', asin, .5), kat=m.mt('MULTIPLY', ku, kat), katp=.12)

def cam(ad, renk=(.012, .016, .02)):
    m = Mat(ad); i = m.gur(m.yer(), 3, 4); s = m.n('BsdfTransparent', {0: (.62, .68, .68)}); g = m.n('BsdfGlossy', {'Color': (1, 1, 1), 'Roughness': m.ara(i, .3, .7, .01, .07)})
    q = m.n('MixShader', {0: m.mt('ADD', .06, m.mt('MULTIPLY', m.n('Fresnel', {'IOR': 1.5}).outputs[0], 1.)), 1: s.outputs[0], 2: g.outputs[0]}); m.t.links.new(q.outputs[0], m.o.inputs[0]); return m.m
def isikli(ad, renk, g):
    m = Mat(ad); e = m.n('Emission', {0: renk, 1: g}); m.t.links.new(e.outputs[0], m.o.inputs[0]); return m.m

X = {
 'beyaz': siva('beyaz', (.62, .57, .49)), 'hardal': siva('hardal', (.56, .33, .12)), 'gul': siva('gul', (.50, .22, .17)), 'yesil': siva('yesil', (.24, .32, .25)), 'mavi': siva('mavi', (.21, .29, .36)), 'gri': siva('gri', (.33, .32, .31)), 'krem': siva('krem', (.58, .46, .32)), 'kiremit': siva('kiremit', (.40, .14, .08)),
 'soba': siva('soba', (.66, .61, .53)), 'ahsap': duz('ahsap', (.10, .045, .022), .55), 'pencere': duz('pencere', (.55, .53, .49), .45), 'dogramak': duz('dogramak', (.05, .035, .028), .5), 'cam': cam('cam'), 'demir': duz('demir', (.018, .018, .02), .5, .6),
 'kepenk': boya('kepenk', (.22, .24, .26), .9, .1, .5), 'ic': duz('ic', (.012, .010, .009), .9), 'perde': duz('perde', (.50, .46, .40), .9), 'perde2': duz('perde2', (.28, .20, .15), .9), 'lamba': isikli('lamba', (1, .56, .22), 5), 'dukkan': isikli('dukkan', (1, .62, .30), 2.6),
 'beton': siva('beton', (.33, .31, .28)), 'boru': duz('boru', (.10, .17, .30), .45), 'kablo': duz('kablo', (.01, .01, .011), .6), 'turuncu': duz('turuncu', (.75, .13, .02), .5), 'yelek': duz('yelek', (.52, .72, .03), .8), 'serit': duz('serit', (.75, .75, .72), .3, isik=(.8, .85, .8), isikg=.25), 'pantolon': duz('pantolon', (.022, .03, .052), .9, kadife=.3), 'ten': duz('ten', (.42, .20, .12), .55, sss=.1), 'kask': duz('kask', (.80, .76, .68), .3, kat=.4), 'kasks': duz('kasks', (.78, .42, .02), .3, kat=.4), 'cizme': duz('cizme', (.02, .015, .012), .7),
 'kbeyaz': duz('kbeyaz', (.72, .70, .66), .5), 'kirmizi': duz('kirmizi', (.55, .02, .015), .45), 'levha': duz('levha', (.85, .55, .02), .4), 'agac': duz('agac', (.05, .035, .025), .9), 'yaprak': duz('yaprak', (.045, .07, .02), .7),
}
def tente(ad, a, b):
    m = Mat(ad); y = m.n('SeparateXYZ', {0: m.yer()}).outputs[1]; s = m.ara(m.mt('PINGPONG', y, .22), .108, .112); c = m.kar(s, a, b); return m.bsdf(m.gur(m.yer(), 30, 3), .2, .01, renk=m.kar(m.ara(m.gur(m.yer(), 2, 5), .4, .8, 0, .6), c, (.08, .07, .06)), puruz=.85)
X['tente1'] = tente('tente1', (.45, .04, .03), (.62, .58, .50)); X['tente2'] = tente('tente2', (.05, .16, .10), (.60, .57, .50)); X['tente3'] = tente('tente3', (.05, .09, .22), (.60, .57, .50))
_m = Mat('ortukiremit'); _p = _m.yer(); _w = _m.n('TexWave', {'Vector': _p, 'Scale': 1.5}, bands_direction='Y').outputs[1]; X['damkiremit'] = _m.bsdf(_w, .8, .06, renk=_m.kar(_m.gur(_p, 6, 6), (.13, .04, .022), (.36, .14, .07)), puruz=.9)
_m = Mat('kul'); _p = _m.yer(); X['tas'] = _m.bsdf(_m.n('TexBrick', {'Vector': _m.n('Mapping', {'Vector': _m.n('TexCoord').outputs['UV'], 'Scale': (1, 1, 1)}).outputs[0], 'Color1': (1, 1, 1), 'Color2': (.7, .7, .7), 'Mortar': (0, 0, 0), 'Scale': 1., 'Mortar Size': .03, 'Brick Width': 1.1, 'Row Height': .5}).outputs[0], .6, .08, renk=_m.kar(_m.gur(_p, .4, 7, .65), (.16, .13, .10), (.44, .36, .27)), puruz=.92)

# ───────── ağ kurucu ─────────
def ag(ad, v, f, mat, yumusak=False, oz=None, uv=None):
    v = np.asarray(v, np.float32).reshape(-1, 3); f = np.asarray(f, np.int32); k = f.shape[1]; me = bpy.data.meshes.new(ad)
    me.vertices.add(len(v)); me.vertices.foreach_set('co', v.ravel()); me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.ravel()); me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(len(f), dtype=np.int32)*k)
    me.polygons.foreach_set('use_smooth', np.full(len(f), yumusak)); me.update(calc_edges=True)
    for n, a in (oz or {}).items(): me.attributes.new(n, 'FLOAT', 'POINT').data.foreach_set('value', np.asarray(a, np.float32).ravel())
    if uv is not None: me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.asarray(uv, np.float32)[f.ravel()].ravel())
    if mat: me.materials.append(mat)
    o = bpy.data.objects.new(ad, me); KOL.objects.link(o); return o
def izgara(nx, ny): i = np.arange(nx*ny).reshape(ny, nx); return np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
KU = np.array([[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]])
class Yigin:
    """Malzeme başına tek ağda toplanan kutu ve borular."""
    def __init__(s): s.v = {}; s.f = {}; s.n = {}
    def ekle(s, mat, v, f): n = s.n.get(mat, 0); s.v.setdefault(mat, []).append(v); s.f.setdefault(mat, []).append(np.asarray(f)+n); s.n[mat] = n+len(v)
    def kutu(s, mat, T, a, b):
        (x0, y0, z0), (x1, y1, z1) = a, b; c = np.array([[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]], float); s.ekle(mat, T(c), KU)
    def tup(s, mat, p, r, k=6):
        p = np.asarray(p, float); n = len(p); t = np.gradient(p, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]+1e-9; y = np.where(np.abs(t[:, 2:3]) > .9, [[1., 0, 0]], [[0, 0, 1.]]); u = np.cross(t, y); u /= np.linalg.norm(u, axis=1)[:, None]+1e-9; w = np.cross(t, u); a = np.arange(k)/k*2*np.pi; r = np.broadcast_to(r, n)
        v = (p[:, None]+r[:, None, None]*(np.cos(a)[None, :, None]*u[:, None]+np.sin(a)[None, :, None]*w[:, None])).reshape(-1, 3); i = np.arange(n*k).reshape(n, k); j = np.roll(i, -1, 1); s.ekle(mat, v, np.stack([i[:-1], j[:-1], j[1:], i[1:]], -1).reshape(-1, 4))
    def bitir(s, ad, pah=0, yumusak=False):
        for m in s.v:
            o = ag(f'{ad}_{m}', np.concatenate(s.v[m]), np.concatenate(s.f[m]), X[m], yumusak)
            if pah: b = o.modifiers.new('b', 'BEVEL'); b.width = pah; b.segments = 2; b.limit_method = 'ANGLE'
BIR = lambda v: np.asarray(v, float)

# ───────── zemin: Arnavut kaldırımı, kazı çukuru, çamur, su ─────────
CX0, CX1, CY0, CY1, DER = -4.5, .9, 2.3, 6.9, 1.7   # çukur
SU = -.035
def cukur(x, y):  # <0 içerisi
    q = np.maximum(np.maximum(CX0-x, x-CX1), np.maximum(CY0-y, y-CY1)); return q + .22*(fbm(x*1.3, y*1.3, 4, 3)-.5) + .10*(fbm(x*6, y*6, 3, 5)-.5)
def zemin(x, y, ince=True):
    q = cukur(x, y); yan = np.abs(x)
    h = -.012*(x/5)**2 + .05*(fbm(x*.45, y*.45, 4, 8)-.5) + .035*(fbm(x*1.7, y*1.7, 3, 9)-.5)
    # taş sıraları
    sy = .118; j = np.floor(y/sy); gen = .150; xo = x/gen + _h(j, j*0+3)*7 + .16*np.sin(j*1.7); i = np.floor(xo); kx = (xo-i)*gen; ky = y-j*sy; ro = _h(i, j, 1); r2 = _h(i, j, 2); r3 = _h(i, j, 4)
    e = np.minimum(np.minimum(kx, gen-kx), np.minimum(ky, sy-ky)); e = e + .006*(fbm(x*28, y*28, 2, 11)-.5); tas = ss(.004, .022, e)
    kal = tas*(.026+.010*ro) + tas*((kx/gen-.5)*(r2-.5)+(ky/sy-.5)*(r3-.5))*.014 + (.003*(fbm(x*40, y*40, 2, 12)-.5) if ince else 0)
    # kaldırım ve bordür
    ky_ = ss(5.28, 5.30, yan); lev = np.minimum(np.abs((y % .6)-.3), np.abs(((yan-5.55) % .6)-.3)); kdr = .15 - .008*(1-ss(.0, .012, .3-np.maximum(np.abs((y % .6)-.3), np.abs(((yan-5.55) % .6)-.3)))) + .006*_h(np.floor(y/.6), np.floor((yan-5.55)/.6), 6)
    # çamur: çukur çevresi ve iş makinesi yolu
    cm = np.maximum(ss(2.4, .25, q + 1.5*(fbm(x*.9, y*.9, 5, 14)-.5)), .92*ss(2.6, .9, np.abs(x-3.3) + 1.6*(fbm(x*.8, y*.8, 5, 15)-.5))*ss(2.0, 4.5, y)*ss(24, 13, y)); cm = cm*ss(5.32, 5.0, yan)
    cmh = .030 + .045*fbm(x*3.1, y*3.1, 5, 16)*1.3 + .018*fbm(x*17, y*17, 3, 17)
    # palet izi: pabuç diş izleri
    iz = np.zeros_like(x)
    for m in (2.55, 4.95):
        d = np.abs(x-m-.12*np.sin(y*.35)); iz = np.maximum(iz, ss(.34, .28, d)*ss(1.6, 2.2, y))
    cmh = cmh*(1-.75*iz) + iz*(.012+.034*ss(.35, .65, np.abs(((y/.2) % 1)-.5)*2))
    yol = h + kal*(1-cm*.55) + cm*cmh
    H = yol*(1-ky_) + ky_*kdr
    # kenarda kabarma ve kırık döküntü
    H = H + ss(1.0, .0, q)*ss(-.05, .1, q)*(.10*fbm(x*2.3, y*2.3, 5, 18)+.05*fbm(x*9, y*9, 3, 19))
    ic = ss(.03, -.20, q); kat = .10*(fbm(x*2+q*3, y*2, 4, 21)-.5)
    tab = -DER + .20*fbm(x*1.6, y*1.6, 5, 22) + .07*fbm(x*8, y*8, 3, 23) + .55*ss(.6, -.0, -q)*fbm(x*1.2, y*1.2, 3, 25)
    H = H*(1-ic) + tab*ic + ic*(1-ic)*4*kat*2
    return H, dict(camur=np.clip(cm+ic, 0, 1), derin=np.clip(-H, 0, 2)*(q < .1), tas=tas*(1-ky_), ton=ro, kaldirim=ky_, ic=ic)
def yama(ad, xs, ys, ince=True):
    x, y = np.meshgrid(xs, ys); H, oz = zemin(x, y, ince); oz['yuk'] = H
    return ag(ad, np.stack([x, y, H], -1), izgara(len(xs), len(ys)), X['zemin'], True, oz)

def zemin_mat():
    m = Mat('zemin'); p = m.yer(); A = lambda n: m.oz(n).outputs['Fac']; cm, tas, ton, kd, dr, yu = map(A, ('camur', 'tas', 'ton', 'kaldirim', 'derin', 'yuk')); N = m.n('SeparateXYZ', {0: m.n('NewGeometry').outputs['Normal']}).outputs[2]
    g = m.gur(p, .8, 6, .6); i = m.gur(p, 16, 6, .62); c = m.gur(p, 90, 3, .6)
    t = m.kar(ton, (.058, .056, .057), (.165, .150, .135)); t = m.kar(m.ara(i, .3, .75, 0, .5), t, (.035, .033, .032)); t = m.kar(tas, (.028, .022, .017), t)
    k = m.kar(m.gur(p, 3, 6), (.13, .12, .11), (.26, .24, .215)); t = m.kar(kd, t, k)
    cam_ = m.kar(i, (.060, .036, .020), (.155, .098, .058)); t = m.kar(m.mt('MULTIPLY', cm, m.ara(m.mt('ADD', i, m.mt('MULTIPLY', cm, .8)), .55, .85)), t, cam_)
    # kesit: kum yatak, dolgu, kil
    ke = m.mt('ADD', dr, m.mt('MULTIPLY', g, .25)); kes = m.kar(m.ara(ke, .22, .30), (.42, .29, .16), m.kar(m.ara(ke, .70, .85), (.17, .105, .06), (.30, .115, .045))); t = m.kar(m.ara(dr, .05, .10), t, m.kar(m.ara(i, .3, .7, 0, .6), kes, (.05, .032, .02)))
    # ıslaklık: alçak yer ve lekeler; koyulaştırır, parlatır
    isl = m.mt('MAXIMUM', m.ara(m.mt('SUBTRACT', yu, m.mt('MULTIPLY', m.mt('SUBTRACT', g, .5), .12)), .045, -.01), m.ara(g, .42, .60, .25, .95)); isl = m.mt('MULTIPLY', isl, m.ara(dr, .30, .06, .06, 1)); t = m.kar(isl, t, m.kar(.5, t, (.0, .0, .0)))
    pr = m.mt('ADD', m.mt('MULTIPLY', isl, -.62), m.ara(i, .3, .7, .74, .94))
    dv = m.mt('MULTIPLY', m.ara(dr, .05, .3), m.mt('MULTIPLY', m.gur(p, 4.5, 8, .66), 9)); return m.bsdf(m.mt('ADD', dv, m.mt('ADD', m.mt('MULTIPLY', i, .6), m.mt('MULTIPLY', c, .4))), .55, .009, renk=t, puruz=pr)
X['zemin'] = zemin_mat()
yama('z_on', np.arange(-7.6, 7.61, .017), np.arange(-2.2, 9.0, .017)); yama('z_orta', np.arange(-7.6, 7.61, .035), np.arange(9.0, 26, .035), False); yama('z_uzak', np.arange(-7.6, 7.61, .12), np.arange(26, 190, .25), False)
# su: birikintiler tek düzlemde, alçak yerde görünür; çukurun dibinde bulanık su
def su(ad, x0, x1, y0, y1, z, renk, dal):
    m = Mat(ad); p = m.yer(); return ag(ad, [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [[0, 1, 2, 3]], m.bsdf(m.gur(p, 5, 3), dal, .01, renk=renk, puruz=.03, kat=.3))

for _k, _b in enumerate(((-5.25, 5.25, -2.2, CY0-.12), (-5.25, 5.25, CY1+.12, 60), (-5.25, CX0-.12, CY0-.12, CY1+.12), (CX1+.12, 5.25, CY0-.12, CY1+.12))): su(f'su_yol{_k}', *_b, SU+.012, (.018, .015, .012), .05)
su('su_cukur', CX0-.4, CX1+.4, CY0-.4, CY1+.4, -DER+.13, (.075, .045, .026), .12)

# ───────── taş ve toprak döküntüleri ─────────
def tas_ag(ad, n, mat, kose=.35, olc=(1, 1, 1)):
    l = []
    for k in range(n):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1); o = bpy.context.object; me = o.data; v = np.empty(len(me.vertices)*3, np.float32); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3)
        if kose: 
            for _ in range(14): d = R.normal(size=3); d /= np.linalg.norm(d); t = R.uniform(.45, .85); a = v@d; v -= np.maximum(a-t, 0)[:, None]*d
        v *= 1+.22*(fbm(v[:, 0]*2.2+k*9, v[:, 1]*2.2+v[:, 2]*1.7, 4, k)-.5)[:, None]*2; v *= np.array(olc); me.vertices.foreach_set('co', v.ravel()); me.materials.append(mat); me.polygons.foreach_set('use_smooth', np.full(len(me.polygons), True)); KOL.objects.unlink(o) if o.name in KOL.objects else None; bpy.data.objects.remove(o); l.append(me)
    return l
_m = Mat('kesek'); _p = _m.n('TexCoord').outputs['Object']; X['kesek'] = _m.bsdf(_m.gur(_p, 5, 6, .65), .8, .15, renk=_m.kar(_m.gur(_m.yer(), 7, 5), (.055, .032, .018), (.19, .115, .065)), puruz=.95)
_m = Mat('parke'); _p = _m.n('TexCoord').outputs['Object']; X['parke'] = _m.bsdf(_m.gur(_p, 5, 6, .65), .6, .1, renk=_m.kar(_m.gur(_m.yer(), 3, 5), (.07, .064, .06), (.21, .185, .16)), puruz=.8)
KES = tas_ag('kesek', 7, X['kesek']); PAR = tas_ag('parke', 5, X['parke'], 1, (1, .8, .75))
def kon(me, x, y, z, s, don=None):
    o = bpy.data.objects.new('t', me); o.location = (x, y, z); o.scale = (s, s, s*R.uniform(.7, 1)); o.rotation_euler = don or tuple(R.uniform(0, 6.28, 3)); KOL.objects.link(o)
def serp(n, fn, me, s0, s1, us=3.):
    c = 0
    while c < n:
        p = fn(); 
        if p is None: continue
        x, y = p; s = s0+(s1-s0)*R.random()**us; z = float(zemin(np.array([[x]]), np.array([[y]]), False)[0][0, 0]); kon(me[R.integers(len(me))], x, y, z+s*.35, s); c += 1
def halka():
    x, y = R.uniform(CX0-2.2, CX1+3), R.uniform(CY0-2.4, CY1+2.4); q = float(cukur(np.array([[x]]), np.array([[y]]))[0, 0]); return (x, y) if .05 < q and abs(x) < 5.2 and R.random() < math.exp(-q*1.5) else None
serp(1500, halka, KES, .012, .10, 3.5); serp(110, halka, PAR, .055, .085, 1); serp(260, lambda: (R.uniform(CX0+.3, CX1-.3), R.uniform(CY0+.3, CY1-.3)), KES, .03, .16, 2.5)
serp(500, lambda: (R.normal(3.2, 1.3), R.uniform(3, 18)), KES, .01, .045, 3)
# toprak yığını (kazıdan çıkan) sol kaldırım dibinde
def yigin(cx, cy, rx, ry, h, n=170):
    u = np.linspace(-1.25, 1.25, n); x, y = np.meshgrid(u, u); r = np.sqrt(x*x+y*y) + .28*(fbm(x*2.2+cx, y*2.2, 5, 31)-.5); z = h*np.clip(1-r, 0, 1)**.95 + .10*h*fbm(x*9, y*9, 4, 32)*ss(1.1, .8, r) - .05
    o = ag('yigin', np.stack([cx+x*rx, cy+y*ry, z], -1), izgara(n, n), X['kesek_b'], True)
_m = Mat('kesek_b'); _p = _m.yer(); _i = _m.gur(_p, 9, 7, .68); X['kesek_b'] = _m.bsdf(_i, .9, .09, renk=_m.kar(_i, (.045, .026, .015), (.20, .12, .068)), puruz=.95)
yigin(-2.6, 9.9, 2.0, 2.1, 1.25)
for _ in range(420): a = R.uniform(0, 6.28); r = R.uniform(.2, 1.15); x, y = -2.6+2.0*r*math.cos(a), 9.9+2.1*r*math.sin(a); kon(KES[R.integers(7)], x, y, max(.03, 1.25*(1-r)*.95), .02+.11*R.random()**3)
# çukurda döşenen boru ve bağlantı bileziği; sokak kenarında bekleyen borular
Y = Yigin(); Y.tup('boru', [[-7, 4.9, -1.25], [2, 4.9, -1.25]], .24, 32); Y.tup('demir', [[-2.75, 4.9, -1.25], [-2.45, 4.9, -1.25]], .29, 32); Y.bitir('boru', 0, True)

# ───────── binalar ─────────
class Bina:
    def __init__(s, yan, y0, gen, kat, renk, cumba=0, balkon=False, dukkan=0, tohum=0, x=7.5, dz=0, zk=4.0, kh=3.15):
        r = random.Random(tohum); s.B = Yigin(); B = s.B
        T = lambda c: np.stack([yan*(x-c[:, 1]), y0+c[:, 0], c[:, 2]+dz], -1)   # (u sokak boyu, d dışarı, v yukarı)
        K = lambda m, u0, u1, v0, v1, d0, d1: B.kutu(m, T, (u0, d0, v0), (u1, d1, v1)); s.K = K; s.T = T
        n = max(2, round(gen/2.05)); a = gen/n; ust = zk+kat*kh; pw, ph = min(1.12, a*.56), 1.85
        K('ic', .1, gen-.1, .1, ust, -9, -.9); K(renk, .004, .02, 0, ust, -9, -.02); K(renk, gen-.02, gen-.004, 0, ust, -9, -.02)
        def pencere(u, v, w, h, d):
            f = 'pencere' if r.random() < .6 else 'dogramak'
            K('soba', u-w/2-.11, u+w/2+.11, v-.10, v, d-.02, d+.13); K('soba', u-w/2-.10, u-w/2, v, v+h+.10, d-.02, d+.035); K('soba', u+w/2, u+w/2+.10, v, v+h+.10, d-.02, d+.035); K('soba', u-w/2-.13, u+w/2+.13, v+h, v+h+.15, d-.02, d+.075)
            for q in (u-w/2, u+w/2-.06, u-.03): K(f, q, q+.06, v, v+h, d-.20, d-.13)
            for q in (v, v+h-.06, v+h*.68): K(f, u-w/2, u+w/2, q, q+.06, d-.20, d-.135)
            K('cam', u-w/2, u+w/2, v, v+h, d-.172, d-.168); z = r.random()
            if z < .13: K('lamba', u-w/2, u+w/2, v, v+h, d-.62, d-.60); K('perde', u-w/2, u-w*.22, v, v+h, d-.42, d-.40); K('perde', u+w*.25, u+w/2, v, v+h, d-.42, d-.40)
            elif z < .75: q = r.choice([1, .55, .8]); K(r.choice(['perde', 'perde', 'perde2']), u-w/2, u+w/2, v+h*(1-q), v+h, d-.34, d-.32)
        def duvar(u0, u1, v0, v1, d, pn):   # pencereli duvar şeridi
            q = u0
            for (u, w, vv, h) in pn: K(renk, q, u-w/2, v0, v1, d-.30, d); K(renk, u-w/2, u+w/2, v0, vv, d-.30, d); K(renk, u-w/2, u+w/2, vv+h, v1, d-.30, d); q = u+w/2; pencere(u, vv, w, h, d)
            K(renk, q, u1, v0, v1, d-.30, d)
        cb = set()
        if cumba: o = n//2; cb = set(range(max(0, o-cumba//2), min(n, o-cumba//2+cumba)))
        for k in range(kat):
            v0, v1 = zk+k*kh, zk+(k+1)*kh; ic = [i for i in range(n) if not (i in cb and k < kat-(kat > 4))]
            # sürekli duvar parçaları
            seg = []; 
            for i in range(n):
                if i in ic: 
                    if seg and seg[-1][-1] == i-1: seg[-1].append(i)
                    else: seg.append([i])
            for g in seg: duvar(g[0]*a, (g[-1]+1)*a, v0, v1, 0, [((i+.5)*a, pw, v0+.75, ph) for i in g])
            dis = [i for i in cb if i not in ic]
            if dis:
                u0, u1, dd = dis[0]*a+.08, (dis[-1]+1)*a-.08, .95; duvar(u0, u1, v0, v1, dd, [((i+.5)*a, pw, v0+.75, ph) for i in dis])
                K(renk, u0-.03, u0+.01, v0, v1, -.31, dd-.004); K(renk, u1-.01, u1+.03, v0, v1, -.31, dd-.004)
                K('soba', u0-.05, u1+.05, v0-.10, v0+.06, -.1, dd+.06)
                if k == 0:
                    for i in [u0+.15, (u0+u1)/2, u1-.15]:
                        for t in range(4): K('soba', i-.07, i+.07, v0-.18-.11*t, v0-.08-.11*t, -.05, dd*(1-t/4)**1.4)
            else: K('soba', 0, gen, v0-.07, v0+.07, -.02, .07)
            if balkon and k and not dis or (balkon and k):
                for i in ic[::2]:
                    u = (i+.5)*a; w = a*.92; K('beton', u-w/2, u+w/2, v0-.02, v0+.12, 0, .95)
                    for t in np.linspace(u-w/2+.03, u+w/2-.03, 13): B.tup('demir', T(np.array([[t, .92, v0+.1], [t, .92, v0+1.02]])), .011, 5)
                    for h_ in (1.02, .18): B.tup('demir', T(np.array([[u-w/2, .02, v0+h_], [u-w/2, .92, v0+h_], [u-w/2+.01, .92, v0+h_], [u+w/2-.01, .92, v0+h_], [u+w/2, .92, v0+h_], [u+w/2, .02, v0+h_]])), .018, 5)
                    if r.random() < .5:   # çamaşır
                        t = u-w/2+.12
                        while t < u+w/2-.3: q = r.uniform(.2, .42); K(r.choice(['kbeyaz', 'mavi', 'gul', 'kbeyaz', 'hardal']), t, t+q, v0+1.02-r.uniform(.4, .8), v0+1.04, .955, .967); t += q+.04
            if r.random() < .55: i = r.choice(range(n)); u = i*a; K('kbeyaz', u-.38, u+.38, v0+.35, v0+.90, .02, .32) if .5 < u < gen-.5 and i not in cb and i-1 not in cb else None
        # saçak, çatı
        K('soba', -.05, gen+.05, ust-.12, ust+.16, -.4, .30); K('soba', -.05, gen+.05, ust+.16, ust+.30, -.4, .45)
        if r.random() < .55: c = T(np.array([[-.1, .6, ust+.28], [gen+.1, .6, ust+.28], [gen+.1, -4.5, ust+2.3], [-.1, -4.5, ust+2.3], [-.1, .6, ust+.36], [gen+.1, .6, ust+.36], [gen+.1, -4.5, ust+2.42], [-.1, -4.5, ust+2.42]], float)); B.ekle('damkiremit', c, KU)
        else: K(renk, 0, gen, ust+.3, ust+1.1, -.3, -.02); K('soba', 0, gen, ust+1.1, ust+1.2, -.36, .05)
        for _ in range(3): u = r.uniform(.6, gen-.6); h = r.uniform(1.2, 2.6); K('kiremit', u-.28, u+.28, ust+.6, ust+1+h, -2.6, -2.0); K('beton', u-.34, u+.34, ust+1+h, ust+1.1+h, -2.7, -1.94)
        for _ in range(4):   # çanak anten
            u = r.uniform(.5, gen-.5); z = ust+r.uniform(1.1, 1.7); p = T(np.array([[u, -.35, z]]))[0]; bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=10, radius=.55, location=p, rotation=(1.0, 0, r.uniform(-.6, .6)+(0 if yan > 0 else .4)), scale=(1, 1, .28)); o = bpy.context.object; o.data.materials.append(X['pencere']); B.tup('demir', [p, p-np.array([0, 0, 1.2])], .025, 5)
        # iniş borusu
        B.tup('demir', T(np.array([[.14, .09, .2], [.14, .09, ust]])), .055, 8)
        # zemin kat: dükkânlar
        nd = max(1, round(gen/3.6)); g = gen/nd; K(renk, 0, gen, zk-.75, zk, -.3, 0); K('soba', 0, gen, zk-.14, zk+.04, -.05, .16)
        for i in range(nd):
            u0, u1 = i*g, (i+1)*g; K(renk, u0, u0+.26, 0, zk-.7, -.35, .03); K(renk, u1-.26, u1, 0, zk-.7, -.35, .03); t = r.random(); a0, a1 = u0+.26, u1-.26
            if t < .42:
                for q in np.arange(.15, zk-.8, .085): K('kepenk', a0, a1, q, q+.078, -.24, -.215 if int(q/.085) % 2 else -.205)
            else:
                K('beton', a0, a1, .1, .55, -.25, -.1); K('cam', a0, a1, .55, zk-.8, -.19, -.185); K('dukkan', a0+.1, a1-.1, 2.2, zk-.95, -1.6, -1.55); K('ahsap', a0, a1, .15, .95, -1.5, -1.0)
                for q in (a0, a0+(a1-a0)*.36, a0+(a1-a0)*.68, a1-.07): K('ahsap', q, q+.07, .15, zk-.75, -.24, -.12)
                for q in np.arange(a0+.2, a1-.2, .32): K(r.choice(['turuncu', 'hardal', 'yesil', 'kbeyaz', 'kirmizi']), q, q+.24, .95, .95+r.uniform(.2, .5), -1.4, -1.1)
            K(r.choice(['ahsap', 'mavi', 'yesil', 'kirmizi', 'dogramak']), a0-.05, a1+.05, zk-1.18, zk-.60, 0, .10)
            if dukkan and t < 2: s.yazi(next(YAZI), (u0+u1)/2, zk-.89, .115, .34)
            if r.random() < .6 and dukkan:   # tente: sarkan kumaş
                q = np.linspace(0, 1, 9); w = np.linspace(a0-.1, a1+.1, 26); W, Q = np.meshgrid(w, q); sark = .05*np.abs(np.sin((W-a0)*4.4))*Q; dd = .12+1.55*Q; vv = zk-1.20-.62*Q-.10*np.sin(Q*3.14)-sark
                W = np.vstack([W, W[-1:]]); dd = np.vstack([dd, dd[-1:]+.01]); vv = np.vstack([vv, vv[-1:]-.20-.035*np.cos(w*14.3)]); o = ag('tente', T(np.stack([W, dd, vv], -1).reshape(-1, 3)), izgara(26, 10), X[r.choice(['tente1', 'tente2', 'tente3'])], True)
                for q in (a0, a1): B.tup('demir', T(np.array([[q, .1, zk-1.82], [q, 1.62, zk-1.86]])), .016, 5)
        B.bitir('bina', 0)
    def yazi(s, t, u, v, d, h):
        c = bpy.data.curves.new('yazi', 'FONT'); c.body = t; c.font = FONT; c.size = h*1.25; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.extrude = .015; c.materials.append(X['kbeyaz']); o = bpy.data.objects.new('yazi', c); KOL.objects.link(o)
        p = s.T(np.array([[u, d, v]]))[0]; yan = 1 if p[0] > 0 else -1; o.location = p; o.rotation_euler = (math.pi/2, 0, -yan*math.pi/2)
FONT = bpy.data.fonts.load('/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf')
YAZI = ['FIRIN', 'KAHVE', 'BÜFE', 'HIRDAVAT', 'BERBER', 'MANAV', 'TERZİ', 'LOKANTA', 'KIRTASİYE', 'ÇİÇEKÇİ', 'ECZANE', 'BAKKAL']
YAZI = iter(YAZI*9)
RENK = ['hardal', 'krem', 'gul', 'gri', 'beyaz', 'yesil', 'mavi', 'kiremit']
def sira(yan, plan, y0):
    for i, (g, k, r, c, b) in enumerate(plan): Bina(yan, y0, g-.03, k, r, c, b, y0 < 45, 100*(yan+2)+i); y0 += g
sira(-1, [(9.2, 4, 'gri', 0, True), (8.2, 5, 'hardal', 2, False), (6.4, 4, 'gul', 1, False), (10.2, 5, 'krem', 3, False), (8.2, 6, 'mavi', 0, True), (8.2, 4, 'beyaz', 2, False), (12, 5, 'kiremit', 2, False), (10, 5, 'yesil', 2, False), (14, 4, 'krem', 3, False), (12, 5, 'gri', 0, True), (16, 4, 'hardal', 3, False)], -6)
sira(1, [(8.2, 5, 'krem', 0, True), (8.2, 4, 'yesil', 2, False), (10.2, 5, 'beyaz', 3, False), (6.4, 5, 'kiremit', 1, False), (8.2, 4, 'gri', 0, True), (8.2, 5, 'hardal', 2, False), (12, 4, 'gul', 2, False), (12, 4, 'krem', 2, False), (14, 3, 'beyaz', 3, False), (12, 4, 'mavi', 0, True), (16, 3, 'gul', 3, False)], -6)

# ───────── Galata Kulesi ─────────
def galata(cx, cy, z0):
    def don(pr, seg, mat, ad, uvs=None):
        a = np.linspace(0, 2*np.pi, seg+1); p = np.array(pr, float); v = np.stack([cx+p[:, None, 0]*np.cos(a), cy+p[:, None, 0]*np.sin(a), z0+np.repeat(p[:, None, 1], seg+1, 1)], -1); l = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))]); uv = np.stack(np.broadcast_arrays(a[None]*8, l[:, None]), -1).reshape(-1, 2); return ag(ad, v, izgara(seg+1, len(p)), X[mat], False, uv=uv)
    don([(8.6, -8), (8.45, 0), (8.3, 14), (8.25, 14.1), (8.25, 36), (8.6, 36.4), (8.6, 37.1), (8.2, 37.3), (8.2, 41.6), (8.9, 42.3), (9.3, 42.8), (9.3, 43.6), (8.9, 43.7)], 96, 'tas', 'kule'); don([(7.0, 43), (7.0, 49.0), (7.7, 49.4), (7.7, 49.9)], 96, 'tas', 'kule2')
    don([(7.75, 49.9), (6.6, 51.6), (5.0, 54.6), (3.2, 58.4), (1.5, 62.0), (.35, 64.2), (.12, 64.6), (.12, 67.6), (0, 67.7)], 96, 'kursun', 'kulah')
    B = Yigin()
    def pen(n, r, z, w, h, mat='ic', kem=True, of=0):
        for i in range(n):
            t = 2*np.pi*(i+of)/n; T = lambda c, t=t: np.stack([cx+(r+c[:, 1])*np.cos(t)-c[:, 0]*np.sin(t), cy+(r+c[:, 1])*np.sin(t)+c[:, 0]*np.cos(t), z0+c[:, 2]], -1)
            q = np.linspace(0, np.pi, 11); c = [(-w/2, z), (w/2, z)]+[(w/2*np.cos(x), z+h+w/2*np.sin(x)) for x in q]; m = len(c); v = T(np.array([(u, .06, y) for u, y in c])); B.ekle(mat, np.vstack([v, v.mean(0)]), [[k, (k+1) % m, m, m] for k in range(m)]); 
            if kem: B.ekle('soba', T(np.array([(-w/2-.25, .02, z-.35), (w/2+.25, .02, z-.35), (w/2+.25, .3, z-.35), (-w/2-.25, .3, z-.35), (-w/2-.25, .02, z), (w/2+.25, .02, z), (w/2+.25, .3, z), (-w/2-.25, .3, z)])), KU)
    pen(14, 8.22, 37.9, 1.7, 2.3); pen(14, 7.02, 44.4, 1.8, 2.7, 'lamba2', False); pen(10, 8.28, 27, .8, 1.5); pen(10, 8.3, 18, .8, 1.5, of=.5)
    for i in range(72): t = 2*np.pi*i/72; B.tup('demir', [[cx+9.2*math.cos(t), cy+9.2*math.sin(t), z0+43.6], [cx+9.2*math.cos(t), cy+9.2*math.sin(t), z0+44.8]], .035, 4)
    a = np.linspace(0, 2*np.pi, 73); B.tup('demir', np.stack([cx+9.2*np.cos(a), cy+9.2*np.sin(a), 0*a+z0+44.8], -1), .05, 5); B.bitir('kuled')
_m = Mat('kursun'); _p = _m.yer(); X['kursun'] = _m.bsdf(_m.gur(_p, 1, 5), .4, .1, renk=_m.kar(_m.gur(_p, .7, 6), (.07, .085, .10), (.17, .19, .20)), puruz=.6, metal=.3); X['lamba2'] = isikli('lamba2', (1, .60, .28), 1.6)
galata(-2.2, 172, 9)
# sokağın sonunu kapatan evler
for i, (x, y, w, h, r) in enumerate([(-14, 150, 9, 3, 'krem'), (-5.2, 153, 7, 2, 'gul'), (1.6, 151, 8, 2, 'hardal'), (9.4, 149, 9, 3, 'gri')]):
    B = Yigin(); B.kutu(r, BIR, (x, y, -1), (x+w, y+8, 4+h*3.1)); B.ekle('damkiremit', np.array([[x-.4, y-.5, 4+h*3.1], [x+w+.4, y-.5, 4+h*3.1], [x+w+.4, y+8.5, 4+h*3.1], [x-.4, y+8.5, 4+h*3.1], [x+w*.3, y+3.5, 6.2+h*3.1], [x+w*.7, y+3.5, 6.2+h*3.1], [x+w*.7, y+4.5, 6.2+h*3.1], [x+w*.3, y+4.5, 6.2+h*3.1]], float), KU)
    for k in range(h+1):
        for q in np.arange(x+.9, x+w-.8, 1.9): B.kutu('ic', BIR, (q, y-.03, 1+k*3.1), (q+1, y+.1, 2.7+k*3.1)); B.kutu('soba', BIR, (q-.1, y-.1, .85+k*3.1), (q+1.1, y+.05, 1+k*3.1))
    B.bitir('son')

# ───────── iş makineleri ─────────
MD = json.load(gzip.open(D+'/model.json.gz')); TON = {0: boya('m_govde', (.74, .125, .012)), 1: boya('m_koyu', (.022, .022, .024), 1., 0, .6), 2: cam('m_cam'), 3: boya('m_metal', (.46, .45, .44), .75, 0, .20, 1.), 4: X['kesek_b'], 5: isikli('m_isik', (1, .80, .55), 26), 7: boya('m_gri', (.045, .05, .055)), 8: cam('m_seffaf'), 9: boya('m_beyaz', (.62, .60, .55), .8), 10: X['yelek']}
_m = Mat('m_logo'); _t = _m.n('TexImage', interpolation='Cubic'); _t.image = bpy.data.images.load(D+'/logo.png'); _m.bsdf(renk=(.70, .66, .60), puruz=.5, alfa=_m.mt('MULTIPLY', _t.outputs['Alpha'], _m.ara(_m.gur(_m.yer(), 22, 5), .30, .42, .35, 1.))); TON[6] = _m.m
F = lambda s: np.frombuffer(base64.b64decode(s), np.float32).astype(float)
def makine(ad, parcalar, mats, don):
    """don(parca) -> 4x4; three (y yukarı) -> Blender (z yukarı)."""
    C = np.array([[1,0,0,0],[0,0,-1,0],[0,1,0,0],[0,0,0,1]], float)
    for q in parcalar:
        p, t = q['parca'], q['ton']; M4 = don(p) @ C @ np.array(mats[p] if p < len(mats) else mats[0], float).reshape(4, 4).T; v = F(q['konum']).reshape(-1, 3); n = F(q['normal']).reshape(-1, 3); v = v@M4[:3, :3].T+M4[:3, 3]; n = n@np.linalg.inv(M4[:3, :3]); n /= np.linalg.norm(n, axis=1)[:, None]+1e-9
        uv = F(q['uv']).reshape(-1, 2) if q['uv'] and t == 6 else None; o = ag(f'{ad}{p}_{t}', v, np.arange(len(v)).reshape(-1, 3), TON[11 if ad == 'eks' and p == 4 and t in (1, 3) else t], True, {'kenar': F(q['kenar'])} if q['kenar'] else None, uv); o.data.normals_split_custom_set([tuple(x) for x in n])
def rz(a, x=0, y=0, z=0): c, s = math.cos(a), math.sin(a); return np.array([[c,-s,0,x],[s,c,0,y],[0,0,1,z],[0,0,0,1]], float)
EK = (3.75, 10.3, .055); ACI = math.radians(226); TON[11] = boya('m_celik', (.13, .12, .11), 1.1, 0, .42, .8); makine('eks', MD['ekskavator'], MD['pozlar']['kaldir'], lambda p: rz(math.radians(-84) if p == 0 else ACI, *EK))
KAM = (-1.7, 25.5, .03); makine('kam', MD['damperli'], MD['kamyonPoz'], lambda p: rz(math.radians(-87), *KAM))
KOVA = np.array([EK[0]+6.5*math.cos(ACI), EK[1]+6.5*math.sin(ACI), EK[2]+2.35])
# kovadan dökülen toprak
for _ in range(900):
    t = R.random()**.8*.62; s = R.normal(0, .30); u = np.array([math.cos(ACI), math.sin(ACI), 0]); w = np.array([-math.sin(ACI), math.cos(ACI), 0]); p = KOVA+u*(-.35+.55*t+R.normal(0, .06+.16*t))+w*s*(1+.5*t)+np.array([0, 0, .1-4.9*t*t+R.normal(0, .08)]); kon(KES[R.integers(7)], *p, .006+.055*R.random()**4)

# ───────── insanlar: işaret mesafe alanından yontulan gövdeler ─────────
from skimage import measure
def sdf_ag(ad, kap, mat, T, h=.011, k=.045, kir=0, kes=None):
    kap = [(np.array(a, float), np.array(b, float), ra, rb) for a, b, ra, rb in kap]; lo = np.min([np.minimum(a, b)-max(ra, rb) for a, b, ra, rb in kap], 0)-.05; hi = np.max([np.maximum(a, b)+max(ra, rb) for a, b, ra, rb in kap], 0)+.05; ax = [np.arange(l, u, h) for l, u in zip(lo, hi)]; P = np.stack(np.meshgrid(*ax, indexing='ij'), -1); d = None
    for a, b, ra, rb in kap:
        ab = b-a; t = np.clip(((P-a)@ab)/(ab@ab+1e-9), 0, 1); q = np.linalg.norm(P-a-t[..., None]*ab, axis=-1)-(ra+(rb-ra)*t); d = q if d is None else (lambda m: np.minimum(d, q)-m*m*m*k/6)(np.maximum(k-np.abs(d-q), 0)/k)
    if kir: d = d+kir*(np.sin(P[..., 2]*62+5*np.sin(P[..., 0]*17)+4*np.sin(P[..., 1]*13))*.5+np.sin(P[..., 2]*31-P[..., 0]*40)*.5)
    if kes: d = np.maximum(d, kes(P))
    v, f, _, _ = measure.marching_cubes(d, 0, spacing=(h,)*3); return ag(ad, T(v+lo), f, mat, True)
def isci(x, y, yon, kask='kask', kol=((.05, .22, -.28), (.30, .12, -.18)), adim=.12, egil=0., z=None):
    """yon: baktığı yön (radyan, +x=0). kol: sol/sağ (ileri, dirsek açılması, bilek) kabaca."""
    z = z if z is not None else float(zemin(np.array([[x]]), np.array([[y]]), False)[0][0, 0]); c, s = math.cos(yon), math.sin(yon); T = lambda v: np.stack([x+v[:, 0]*c-v[:, 1]*s, y+v[:, 0]*s+v[:, 1]*c, z+v[:, 2]], -1)   # v: ileri, sol, yukarı
    e = egil; om = lambda i, d=0: (e*.9+d, i*.195, 1.43-e*.25); bac, ciz = [], []
    for i, a in ((1, adim), (-1, -adim)): diz = (a*.55+.03, i*.105, .50); ayk = (a*1.1-.02, i*.115, .12); bac += [((0, i*.09, .94), diz, .098, .072), (diz, ayk, .070, .062)]; ciz += [((a*1.1-.02, i*.115, .24), (a*1.1-.02, i*.115, .07), .066, .060), ((a*1.1-.03, i*.115, .055), (a*1.1+.15, i*.125, .045), .055, .045)]
    sdf_ag('pant', bac+[((0, .06, .97), (0, -.06, .97), .135, .135)], X['pantolon'], T, kir=.006); sdf_ag('cizme', ciz, X['cizme'], T)
    gv = [((0, .05, .98), (0, -.05, .98), .145, .145), ((e*.4, .03, 1.15), (e*.4, -.03, 1.15), .150, .150), ((e*.8, .09, 1.35), (e*.8, -.09, 1.35), .135, .135)]; sdf_ag('yelek', gv+[((e*.9, .13, 1.43), (e*.9, -.13, 1.43), .075, .075)], X['yelek'], T, kir=.005)
    for zz, r in ((1.03, .163), (1.20, .166)): sdf_ag('serit', gv, X['serit'], lambda v: T(v*np.array([1.015, 1.012, 1])), kir=.005, kes=lambda P, zz=zz: np.abs(P[..., 2]-zz)-.026)
    kl, el = [], []
    for i, (a, b, w) in zip((1, -1), kol): o = om(i); u_ = np.array([a, i*(.12+b*.35), -1+abs(a)*.9]); di = tuple(np.array(o)+.28*u_/np.linalg.norm(u_)); u_ = np.array([.35+a, -i*b*.35, w*1.8-.25]); bi = tuple(np.array(di)+.24*u_/np.linalg.norm(u_)); kl += [(o, di, .064, .052), (di, bi, .050, .040)]; el += [(bi, tuple(np.array(bi)+(np.array(bi)-np.array(di))*.42), .036, .030)]
    sdf_ag('kol', kl, X['turuncu'], T, kir=.005); sdf_ag('el', el, X['ten'], T)
    b = (e*1.15+.01, 0, 1.665-e*.35); sdf_ag('bas', [((e, 0, 1.46-e*.2), (b[0]-.01, 0, b[2]-.07), .055, .052), ((b[0]-.015, 0, b[2]+.02), (b[0]+.012, 0, b[2]-.045), .092, .070), ((b[0]+.085, 0, b[2]-.02), (b[0]+.095, 0, b[2]-.035), .016, .018)], X['ten'], T)
    sdf_ag('kask', [((b[0]-.01, 0, b[2]+.055), (b[0]-.01, 0, b[2]+.075), .118, .108)], X[kask], T, kes=lambda P: b[2]+.045-P[..., 2]); sdf_ag('siper', [((b[0]-.02, 0, b[2]+.05), (b[0]+.075, 0, b[2]+.05), .125, .112)], X[kask], T, h=.008, kes=lambda P: np.abs(P[..., 2]-b[2]-.05)-.008)
isci(-5.0, 8.0, math.radians(-12), 'kask', ((.10, .25, -.15), (.80, .3, .30)), .06); isci(-3.1, 13.6, math.radians(-50), 'kasks', ((.35, .15, .05), (.35, .10, .05)), .05); isci(-3.9, 14.3, math.radians(-15), 'kask', ((.05, .2, -.25), (.10, .2, -.20)), .10)

# ───────── şantiye güvenliği ─────────
Y = Yigin()
def bariyer(x, y, a, w=2.0):
    T = lambda c: c@np.array([[math.cos(a), math.sin(a), 0], [-math.sin(a), math.cos(a), 0], [0, 0, 1]])+np.array([x, y, float(zemin(np.array([[x]]), np.array([[y]]), False)[0][0, 0])])
    for v in (.42, .92):
        for i in range(8): Y.kutu('kirmizi' if i % 2 else 'kbeyaz', T, (-w/2+i*w/8, -.018, v), (-w/2+(i+1)*w/8, .018, v+.20))
    for s in (-1, 1): Y.kutu('demir', T, (s*w*.42-.025, .02, .03), (s*w*.42+.025, .06, 1.2)); Y.kutu('demir', T, (s*w*.42-.03, -.35, 0), (s*w*.42+.03, .38, .05))
bariyer(-5.0, 1.9, .16); bariyer(-3.4, 7.35, .05); 
for x, y in ((1.75, 4.0), (1.6, 6.3), (5.05, 5.6)):   # duba
    z = float(zemin(np.array([[x]]), np.array([[y]]), False)[0][0, 0]); a = np.linspace(0, 1, 6); pr = [0, .22, .34, .46, .57, .70]; Rr = lambda h: .145-.115*h/.70
    for i in range(5): Y.tup('turuncu' if i % 2 == 0 else 'kbeyaz', [[x, y, z+.03+pr[i]], [x, y, z+.03+pr[i+1]]], [Rr(pr[i]), Rr(pr[i+1])], 28)
    Y.kutu('demir', BIR, (x-.2, y-.2, z), (x+.2, y+.2, z+.045))
# levha
lx, ly = 2.05, 2.0; Y.tup('demir', [[lx, ly, 0], [lx, ly, 1.25]], .022, 8); Y.kutu('demir', BIR, (lx-.25, ly-.18, .02), (lx+.25, ly+.18, .09)); Y.bitir('guvenlik', .006)
def ucgen(r, d, mat): v = [[lx+r*math.sin(t), ly-.03-d, 1.45+r*math.cos(t)] for t in (0, 2.0944, 4.18879)]; v += [[a, b+.02, c] for a, b, c in v]; ag('lev', v, [[0, 2, 1], [3, 4, 5], [0, 1, 4], [0, 4, 3], [1, 2, 5], [1, 5, 4], [2, 0, 3], [2, 3, 5]], X[mat])
ucgen(.40, 0, 'kirmizi'); ucgen(.30, .004, 'levha'); sdf_ag('simge', [((-.02, 0, .24), (-.02, 0, .24), .032, .032), ((-.03, 0, .19), (-.06, 0, .10), .028, .028), ((-.06, 0, .10), (-.11, 0, 0), .017, .015), ((-.06, 0, .10), (.0, 0, 0), .017, .015), ((-.02, 0, .17), (.05, 0, .11), .013, .013), ((-.03, 0, .15), (.13, 0, .03), .008, .008), ((.10, 0, .0), (.17, 0, .0), .03, .02)], X['ic'], lambda v: v*np.array([1, .25, 1])+np.array([lx-.02, ly-.047, 1.33]), h=.005, k=.012)

# ───────── kablolar, sokak lambası, araç ─────────
Y = Yigin()
def tel(a, b, sar, r=.009): t = np.linspace(0, 1, 26); a, b = np.array(a, float), np.array(b, float); Y.tup('kablo', a+(b-a)*t[:, None]-np.array([0, 0, 1])*(4*sar*t*(1-t))[:, None], r, 5)
for y0, z0, y1, z1 in ((13, 9.6, 15, 10.4), (13.2, 9.5, 24, 9), (26, 10.8, 24, 9.8), (38, 9.2, 41, 11), (41, 11, 55, 10), (60, 10, 63, 11)): tel((-7.4, y0, z0), (7.4, y1, z1), .55)
for s in (-1, 1):
    for y0 in range(-4, 70, 9): tel((s*7.38, y0, 4.3+.3*(y0 % 2)), (s*7.38, y0+9, 4.4), .16, .012); tel((s*7.36, y0, 7.5), (s*7.36, y0+9, 7.3), .1, .008)
for s, y in ((-1, 14.5), (1, 21), (-1, 38), (1, 47)):
    q = np.linspace(0, math.pi/2, 9); Y.tup('demir', [[s*7.3, y, 5.4]]+[[s*(7.3-1.1*math.sin(t)), y, 5.4+.5*(1-math.cos(t))] for t in q], .035, 8); Y.kutu('demir', BIR, (min(s*6.0, s*6.4), y-.17, 5.62), (max(s*6.0, s*6.4), y+.17, 5.9)); Y.kutu('lamba', BIR, (min(s*6.06, s*6.34), y-.12, 5.57), (max(s*6.06, s*6.34), y+.12, 5.62))
Y.bitir('kablo', 0, False)

# ───────── kumaş benzetimi: bayrak ve şantiye filesi ─────────
def bayrak_dokusu():
    """Türk bayrağı, kanundaki oranlarla (G=1, boy 1.5)."""
    from PIL import Image, ImageDraw
    G = 1200; im = Image.new('RGB', (int(1.5*G), G), (227, 10, 23)); d = ImageDraw.Draw(im); dr = lambda cx, r, c: d.ellipse([(cx-r)*G, (.5-r)*G, (cx+r)*G, (.5+r)*G], fill=c); dr(.5, .25, (255, 255, 255)); dr(.5625, .2, (227, 10, 23))
    cx, r = .3625+1/3+.125, .125; pt = []
    for i in range(5):
        for a, q in ((math.pi+i*2*math.pi/5, r), (math.pi+(i+.5)*2*math.pi/5, r*.381966)): pt.append(((cx+q*math.cos(a))*G, (.5+q*math.sin(a))*G))
    d.polygon(pt, fill=(255, 255, 255)); im.resize((900, 600), Image.LANCZOS).save(D+'/bayrak.png')
bayrak_dokusu()
def kumas(ad, P, nx, ny, mat, pin, uv, ruz, kare=60, kutle=.12, sert=12):
    o = ag(ad, P, izgara(nx, ny), mat, True, uv=uv); vg = o.vertex_groups.new(name='p'); vg.add([int(i) for i in pin], 1, 'REPLACE'); c = o.modifiers.new('c', 'CLOTH'); q = c.settings; q.vertex_group_mass = 'p'; q.mass = kutle; q.quality = 7; q.tension_stiffness = q.compression_stiffness = q.shear_stiffness = sert; q.bending_stiffness = .06; q.air_damping = 1; c.point_cache.frame_end = kare
    f = bpy.data.objects.new('ruzgar', None); f.location = ruz[0]; f.rotation_euler = ruz[1]; KOL.objects.link(f); bpy.context.view_layer.objects.active = f; bpy.ops.object.select_all(action='DESELECT'); f.select_set(True); bpy.ops.object.forcefield_toggle(); f.field.type = 'WIND'; f.field.strength = ruz[2]; f.field.noise = 3.5; f.field.seed = 7
    S.frame_start = 1; S.frame_end = kare
    for k in range(1, kare+1): S.frame_set(k)
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data = me; bpy.data.objects.remove(f); S.frame_set(1); sb = o.modifiers.new('s', 'SUBSURF'); sb.levels = sb.render_levels = 1; return o
_m = Mat('bayrak'); _t = _m.n('TexImage'); _t.image = bpy.data.images.load(D+'/bayrak.png'); _b = _m.t.nodes.new('ShaderNodeBsdfPrincipled'); _m.ver(_b.inputs['Base Color'], _t.outputs[0]); _b.inputs['Roughness'].default_value = .75; _tr = _m.n('BsdfTranslucent', {0: _t.outputs[0]}); _x = _m.n('MixShader', {0: .4, 1: _b.outputs[0], 2: _tr.outputs[0]}); _m.t.links.new(_x.outputs[0], _m.o.inputs[0])
nx, ny = 46, 31; u, v = np.meshgrid(np.linspace(0, 1, nx), np.linspace(0, 1, ny)); BG = 1.25; bx, by, bz = -6.35, 11.6, 7.9
kumas('bayrak', np.stack([bx+.05+u*1.5*BG*.97, by+0*u+.05*np.sin(u*5), bz+v*BG], -1), nx, ny, _m.m, [i*nx for i in range(ny)], np.stack([u, v], -1).reshape(-1, 2), ((bx-3, by, bz+.6), (0, math.radians(84), math.radians(6)), 1500))
Y = Yigin(); Y.tup('demir', [[bx, by, bz-.55], [bx, by, bz+BG+.15]], .022, 8); Y.tup('demir', [[-7.4, by, bz-.6], [bx, by, bz-.5]], .025, 8); Y.tup('demir', [[-7.4, by, bz+.4], [bx, by, bz-.2]], .015, 6); Y.bitir('direk')
_m = Mat('file'); _uv = _m.n('TexCoord').outputs['UV']; _c = _m.n('SeparateXYZ', {0: _uv}); _a = _m.mt('MINIMUM', _m.mt('PINGPONG', _c.outputs[0], .5), _m.mt('PINGPONG', _c.outputs[1], .5)); _m.bsdf(renk=(.80, .16, .02), puruz=.5, alfa=_m.ara(_a, .20, .14)); nx, ny = 90, 20; u, v = np.meshgrid(np.linspace(0, 1, nx), np.linspace(0, 1, ny))
kumas('file', np.stack([-5.18+.10*np.sin(u*9), 1.5+u*6.2, .20+v*.98], -1), nx, ny, _m.m, [i+(ny-1)*nx for i in range(0, nx, 9)]+[i for i in range(0, nx, 22)]+[i+(ny-1)*nx for i in (nx-1,)], np.stack([u*6.2/.055, v*.98/.075], -1).reshape(-1, 2), ((-8, 4, 1), (0, math.radians(90), 0), 60), 34, .3, 8)
Y = Yigin(); [Y.tup('kbeyaz', [[-5.2+.10*math.sin(t*9), 1.5+t*6.2, .05], [-5.2+.10*math.sin(t*9), 1.5+t*6.2, 1.28]], .022, 8) for t in np.linspace(0, 1, 6)]; Y.bitir('kazik')

# martılar
Y = Yigin()
for x, y, z, k, a in ((-7, 62, 33, 1.5, .3), (-3.2, 70, 38, 1.4, -.2), (3.5, 58, 27, 1.3, .5), (6.0, 80, 41, 1.6, .1), (1.6, 90, 47, 1.5, -.4), (-9, 85, 46, 1.4, .2)):
    q = np.linspace(-1, 1, 15); kn = .34*np.sin(np.abs(q)*2.3)-.12*q*q; p = np.stack([q*k*math.cos(a), q*k*math.sin(a)*.4, kn*k*.8], -1)+[x, y, z]; w = (.17*(1-np.abs(q)**1.6)+.02)*k; v = np.concatenate([p+np.stack([0*w, w, .3*w], -1), p-np.stack([0*w, w, .3*w], -1)]); Y.ekle('kbeyaz', v, [[i, i+1, i+16, i+15] for i in range(14)]); Y.tup('kbeyaz', [[x, y-.35*k, z], [x, y, z], [x, y+.3*k, z]], [.02, .09*k, .03], 8)
Y.bitir('marti', 0, True)

# ───────── hava, ışık, kamera ─────────
GAZ, GYUK = math.radians(4.2), math.radians(17)   # güneş: sokağın ucunda, hafif sağda
W = bpy.data.worlds.new('gok'); S.world = W; W.use_nodes = True; T = W.node_tree; T.nodes.clear(); L = T.links.new
sky = T.nodes.new('ShaderNodeTexSky'); sky.sky_type = 'MULTIPLE_SCATTERING'; sky.sun_disc = False; sky.sun_elevation = GYUK; sky.sun_rotation = GAZ; sky.aerosol_density = 2.2; sky.air_density = 1.1
tc = T.nodes.new('ShaderNodeTexCoord'); sp = T.nodes.new('ShaderNodeSeparateXYZ'); L(tc.outputs['Generated'], sp.inputs[0]); zz = T.nodes.new('ShaderNodeMath'); zz.operation = 'MAXIMUM'; zz.inputs[1].default_value = .05; L(sp.outputs[2], zz.inputs[0]); dv = T.nodes.new('ShaderNodeVectorMath'); dv.operation = 'DIVIDE'; L(tc.outputs['Generated'], dv.inputs[0]); L(zz.outputs[0], dv.inputs[1]); nn = T.nodes.new('ShaderNodeTexNoise'); nn.inputs['Scale'].default_value = .55; nn.inputs['Detail'].default_value = 8; nn.inputs['Roughness'].default_value = .58; nn.inputs['Distortion'].default_value = .4; L(dv.outputs[0], nn.inputs['Vector']); mr = T.nodes.new('ShaderNodeMapRange'); mr.interpolation_type = 'SMOOTHSTEP'; mr.inputs[1].default_value = .46; mr.inputs[2].default_value = .74; mr.inputs[4].default_value = .75; L(nn.outputs[0], mr.inputs[0])
mx = T.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; L(mr.outputs[0], mx.inputs[0]); L(sky.outputs[0], mx.inputs[6]); cl = T.nodes.new('ShaderNodeVectorMath'); cl.operation = 'MULTIPLY_ADD'; cl.inputs[1].default_value = (.9, .82, .80); cl.inputs[2].default_value = (.55, .42, .36); L(sky.outputs[0], cl.inputs[0]); L(cl.outputs[0], mx.inputs[7]); bg = T.nodes.new('ShaderNodeBackground'); bg.name = 'gok'; L(mx.outputs[2], bg.inputs[0]); bg.inputs[1].default_value = .19; ow = T.nodes.new('ShaderNodeOutputWorld'); L(bg.outputs[0], ow.inputs[0])
def lamba(ad, tip, guc, renk, **k): l = bpy.data.lights.new(ad, tip); l.energy = guc; l.color = renk; o = bpy.data.objects.new(ad, l); KOL.objects.link(o); [setattr(l if hasattr(l, a) else o, a, b) for a, b in k.items()]; return o
gy = Vector((math.sin(GAZ)*math.cos(GYUK), math.cos(GAZ)*math.cos(GYUK), math.sin(GYUK))); g = lamba('gunes', 'SUN', 10, (1, .70, .42), angle=math.radians(.9)); g.rotation_euler = gy.to_track_quat('Z', 'Y').to_euler()
f = lamba('dolgu', 'AREA', 900, (.80, .88, 1), shape='RECTANGLE', size=11, size_y=9); f.location = (-3, -9, 9); f.rotation_euler = (Vector((2, 8, 1.5))-Vector(f.location)).to_track_quat('-Z', 'Y').to_euler(); f.data.energy = 1050; f2 = lamba('dolgu2', 'AREA', 850, (1, .80, .60), size=5); f2.location = (-6.2, 1.5, 8.5); f2.rotation_euler = (Vector((3, 9, 2))-Vector(f2.location)).to_track_quat('-Z', 'Y').to_euler(); f2.visible_camera = f2.visible_glossy = False; f.visible_camera = False; f.visible_glossy = False
_m = Mat('sis'); _v = _m.n('VolumeScatter', {'Color': (1, .95, .90), 'Density': .0014, 'Anisotropy': .55}); _m.t.links.new(_v.outputs[0], _m.o.inputs['Volume']); sis = Yigin(); X['sis'] = _m.m; sis.kutu('sis', BIR, (-60, -14, -4), (60, 260, 55)); sis.bitir('sis')
c = bpy.data.cameras.new('kam'); c.sensor_width = 36; c.lens = 25; c.shift_y = .072; c.dof.use_dof = True; c.dof.focus_distance = 12.5; c.dof.aperture_fstop = 4; o = bpy.data.objects.new('kam', c); o.location = (-2.0, -4.2, 2.05); o.rotation_euler = (math.radians(90), 0, math.radians(-2.5)); KOL.objects.link(o); S.camera = o
bpy.context.preferences.filepaths.use_relative_paths = False; bpy.ops.wm.save_as_mainfile(filepath=D+'/sokak.blend', compress=False); print('tamam', len(bpy.data.objects), sum(len(m.vertices) for m in bpy.data.meshes))
