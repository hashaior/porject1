# Models and renders the 12 Wardrobe items and the coin (assets/img/coin.webp) for Sharko Matches.
# Run:  blender -b --factory-startup -P tools/cosmetics/build.py -- OUT_DIR [samples] [item item ...]
# Writes OUT_DIR/<item>.png (transparent, trimmed, ink outline) and OUT_DIR/anchors.json.
#
# Sizes: hats and neck items use half a head width as 1 unit. Eye items use the gap between the eyes as 1 unit.
import bpy, sys, math, json, os, random
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]; SAMPLES = int(argv[1]) if len(argv) > 1 else 96; ONLY = argv[2:]
RES = 900; TILT = math.radians(9)
os.makedirs(OUT, exist_ok=True)
pi = math.pi; sin, cos = math.sin, math.cos

# ---------------------------------------------------------------- scene
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 8; sc.cycles.transparent_max_bounces = 12; sc.cycles.caustics_reflective = False; sc.cycles.caustics_refractive = False
    sc.render.film_transparent = True; sc.render.resolution_x = sc.render.resolution_y = RES
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '16'
    w = bpy.data.worlds.new('w'); sc.world = w; nt = w.node_tree or (setattr(w, 'use_nodes', True) or w.node_tree)
    nt.nodes.clear()
    o = nt.nodes.new('ShaderNodeOutputWorld'); b = nt.nodes.new('ShaderNodeBackground'); r = nt.nodes.new('ShaderNodeValToRGB')
    t = nt.nodes.new('ShaderNodeTexCoord'); s = nt.nodes.new('ShaderNodeSeparateXYZ'); m = nt.nodes.new('ShaderNodeMapRange')
    m.inputs['From Min'].default_value = -1; nt.links.new(t.outputs['Generated'], s.inputs[0]); nt.links.new(s.outputs['Z'], m.inputs['Value'])
    e = r.color_ramp.elements; e[0].position = .30; e[0].color = (.03, .035, .06, 1); e[1].position = .95; e[1].color = (.75, .82, 1, 1)
    x = e.new(.5); x.color = (.42, .43, .5, 1)
    nt.links.new(m.outputs['Result'], r.inputs[0]); nt.links.new(r.outputs[0], b.inputs[0]); nt.links.new(b.outputs[0], o.inputs[0]); b.inputs[1].default_value = .75
    def area(name, loc, size, power, color, target=(0, 0, .2)):
        l = bpy.data.lights.new(name, 'AREA'); l.size = size; l.energy = power; l.color = color
        ob = bpy.data.objects.new(name, l); sc.collection.objects.link(ob); ob.location = loc
        ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    area('key', (-3.2, -4.6, 5.0), 2.6, 460, (1, .955, .88))
    area('fill', (4.6, -4.2, 1.2), 3.6, 120, (.78, .88, 1))
    area('rimL', (-3.8, 3.4, 2.6), 1.8, 420, (.55, .92, 1))
    area('rimR', (3.8, 3.0, 3.2), 1.8, 420, (1, .8, .52))
    area('low', (0, -4, -3.4), 3, 50, (.7, .8, 1))
    area('front', (-.6, -9, 1.6), 7, 330, (1, .97, .92))  # a big soft panel for flat metal to reflect
    cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; c = bpy.data.objects.new('cam', cam); sc.collection.objects.link(c); sc.camera = c
    return sc

# ---------------------------------------------------------------- materials
def mat(name, color, metal=0, rough=.45, coat=0, sheen=0, ramp=None, const=False, bump=None, emit=0, alpha=1, sss=0):
    """ramp: [(position, colour)] over the mesh attribute "t". bump: (scale, strength) noise, or ('knit', count, strength)."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); I = p.inputs
    I['Base Color'].default_value = (*color, 1); I['Metallic'].default_value = metal; I['Roughness'].default_value = rough
    I['Coat Weight'].default_value = coat; I['Coat Roughness'].default_value = .06; I['Sheen Weight'].default_value = sheen * .12
    I['Alpha'].default_value = alpha; I['Subsurface Weight'].default_value = sss; I['Subsurface Radius'].default_value = (.2, .1, .06)
    src = None
    if ramp:
        a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = 't'; r = nt.nodes.new('ShaderNodeValToRGB')
        r.color_ramp.interpolation = 'CONSTANT' if const else 'EASE'; e = r.color_ramp.elements
        while len(e) < len(ramp): e.new(.5)
        for el, (pos, c) in zip(e, ramp): el.position = pos; el.color = (*c, 1)
        nt.links.new(a.outputs['Fac'], r.inputs[0]); nt.links.new(r.outputs[0], I['Base Color']); src = r.outputs[0]
    if emit:
        I['Emission Strength'].default_value = emit
        if src: nt.links.new(src, I['Emission Color'])
        else: I['Emission Color'].default_value = (*color, 1)
    if bump:
        b = nt.nodes.new('ShaderNodeBump'); n = nt.nodes.new('ShaderNodeTexNoise'); tc = nt.nodes.new('ShaderNodeTexCoord')
        n.inputs['Scale'].default_value = bump[0]; n.inputs['Detail'].default_value = 4; b.inputs['Strength'].default_value = bump[1]; b.inputs['Distance'].default_value = .05
        nt.links.new(tc.outputs['Object'], n.inputs['Vector']); nt.links.new(n.outputs['Fac'], b.inputs['Height']); nt.links.new(b.outputs[0], I['Normal'])
    return m

def srgb(h):
    h = h.lstrip('#'); return tuple(((v / 12.92) if v <= .04045 else ((v + .055) / 1.055) ** 2.4) for v in (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)))
GOLD = lambda: mat('gold', srgb('#FFC23C'), .92, .24, .3)
BRASS = lambda: mat('brass', srgb('#EDAA45'), .92, .3, .2)
STEEL = lambda: mat('steel', srgb('#B9CBD8'), 1, .3, bump=(9, .12))

# ---------------------------------------------------------------- geometry
def mesh(name, verts, faces, m, smooth=True, t=None, sub=0, bevel=0, solid=0, closed_normals=True):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.validate(); me.update()
    if t is not None: me.attributes.new('t', 'FLOAT', 'POINT').data.foreach_set('value', [float(x) for x in t])
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); me.materials.append(m)
    if closed_normals:
        import bmesh; bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    if solid: s = ob.modifiers.new('s', 'SOLIDIFY'); s.thickness = solid; s.offset = 0
    if bevel: b = ob.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 4; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(40)
    if sub: s = ob.modifiers.new('u', 'SUBSURF'); s.levels = s.render_levels = sub
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    return ob

def grid(name, f, nu, nv, m, wrap=False, t=None, **k):
    """f(u, v) -> point, with u and v from 0 to 1. wrap joins u=1 back to u=0."""
    cu = nu if wrap else nu + 1
    V = [f(i / nu, j / nv) for j in range(nv + 1) for i in range(cu)]
    T = [t(i / nu, j / nv) for j in range(nv + 1) for i in range(cu)] if t else None
    F = [(j * cu + i, j * cu + (i + 1) % cu, (j + 1) * cu + (i + 1) % cu, (j + 1) * cu + i) for j in range(nv) for i in range(nu)]
    return mesh(name, V, F, m, t=T, **k)

def lathe(name, prof, m, seg=128, rmod=None, t=None, **k):
    """prof: [(radius, z)] smoothed by the caller; rmod(theta, k) scales the radius."""
    n = len(prof) - 1
    def f(u, v):
        i = round(v * n); r, z = prof[i]; th = u * 2 * pi
        if rmod: r *= rmod(th, v)
        return (r * sin(th), -r * cos(th), z)
    return grid(name, f, seg, n, m, wrap=True, t=t, **k)

def smoothline(pts, n=48, closed=False):
    """Catmull-Rom through the points."""
    P = [Vector(p) for p in pts]; L = len(P); out = []
    segs = L if closed else L - 1
    for s in range(segs):
        a, b, c, d = (P[(s - 1) % L] if closed or s else P[0] * 2 - P[1]), P[s], P[(s + 1) % L], (P[(s + 2) % L] if closed or s + 2 < L else P[-1] * 2 - P[-2])
        for i in range(n):
            x = i / n; out.append(.5 * ((2 * b) + (c - a) * x + (2 * a - 5 * b + 4 * c - d) * x * x + (3 * b - a - 3 * c + d) * x ** 3))
    if not closed: out.append(P[-1])
    return out

def tube(name, pts, rad, m, ring=20, closed=False, flat=1, up=(0, 0, 1), t=None, caps=True, **k):
    """Sweeps an oval along pts. rad: number or function of 0..1. flat squeezes it along the "up" direction."""
    P = [Vector(p) for p in pts]; n = len(P); V = []; T = []; up = Vector(up)
    for i, p in enumerate(P):
        a = P[(i - 1) % n] if closed or i else P[0]; b = P[(i + 1) % n] if closed or i < n - 1 else P[-1]
        d = (b - a).normalized(); sd = d.cross(up)
        sd = sd.normalized() if sd.length > 1e-4 else Vector((1, 0, 0)); u2 = sd.cross(d).normalized()
        x = i / (n if closed else n - 1); r = rad(x) if callable(rad) else rad; fl = flat(x) if callable(flat) else flat
        for j in range(ring):
            q = j / ring * 2 * pi; V.append(p + sd * (cos(q) * r) + u2 * (sin(q) * r * fl)); T.append(t(x, j / ring) if t else x)
    F = [(i * ring + j, i * ring + (j + 1) % ring, ((i + 1) % n) * ring + (j + 1) % ring, ((i + 1) % n) * ring + j) for i in range(n if closed else n - 1) for j in range(ring)]
    if not closed and caps: F += [tuple(range(ring))[::-1], tuple((n - 1) * ring + j for j in range(ring))]
    return mesh(name, V, F, m, t=T, **k)

def slab(name, outline, depth, m, bevel=.03, loc=(0, 0, 0), rot=None, scale=1, t=None, dome=0):
    """A flat shape (points in x, z) with thickness and rounded edges, facing the camera."""
    n = len(outline); O = [Vector((x * scale, 0, z * scale)) for x, z in outline]; c = sum(O, Vector()) / n
    V = [p + Vector((0, -depth / 2, 0)) for p in O] + [p + Vector((0, depth / 2, 0)) for p in O]
    ts = t and [t(v.x / scale, v.z / scale) for v in V]
    F = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    if dome:  # rings towards the middle, bulging to the camera
        K = 7
        for k in range(1, K):
            a = k / K
            for p in O: q = p.lerp(c, a); V.append(q + Vector((0, -depth / 2 - dome * sin(a * pi / 2), 0)))
        V.append(c + Vector((0, -depth / 2 - dome, 0))); b = lambda k: 0 if k == 0 else 2 * n + (k - 1) * n
        for k in range(K - 1): F += [(b(k) + i, b(k + 1) + i, b(k + 1) + (i + 1) % n, b(k) + (i + 1) % n) for i in range(n)]
        F += [(b(K - 1) + i, len(V) - 1, b(K - 1) + (i + 1) % n) for i in range(n)] + [tuple(range(n, 2 * n))]
        ts = t and [t(v.x / scale, v.z / scale) for v in V]
    else: F += [tuple(range(n))[::-1], tuple(range(n, 2 * n))]
    ob = mesh(name, V, F, m, bevel=bevel, t=ts); ob.location = loc
    if rot is not None: ob.rotation_euler = rot
    return ob

def ball(loc, r, m, scale=(1, 1, 1), seg=32):
    ob = lathe('ball', [(max(1e-4, r * sin(i / 16 * pi)), -r * cos(i / 16 * pi)) for i in range(17)], m, seg); ob.location = loc; ob.scale = scale; return ob

def star(n=5, R=1, r=.5, rnd=6):
    pts = [((R if i % 2 == 0 else r) * sin(i * pi / n), (R if i % 2 == 0 else r) * cos(i * pi / n)) for i in range(2 * n)]
    return soften(pts, .22, rnd)
def soften(pts, a, k):
    """Rounds each corner by a share of its edges."""
    out = []; n = len(pts)
    for i in range(n):
        p, c, q = Vector(pts[i - 1]), Vector(pts[i]), Vector(pts[(i + 1) % n]); s, e = c.lerp(p, a), c.lerp(q, a)
        for j in range(k + 1): x = j / k; out.append(tuple(s * (1 - x) ** 2 + c * 2 * x * (1 - x) + e * x * x))
    return out
def heart(s=1, n=72):
    P = []
    for i in range(n):
        a = i / n * 2 * pi; P.append((s * 16 * sin(a) ** 3 / 17, s * (13 * cos(a) - 5 * cos(2 * a) - 2 * cos(3 * a) - cos(4 * a) + 2.4) / 17))
    return P

def torus(loc, R, r, m, rot=(pi / 2, 0, 0), seg=64, scale=(1, 1, 1)):
    ob = tube('torus', [(R * cos(i / seg * 2 * pi), R * sin(i / seg * 2 * pi), 0) for i in range(seg)], r, m, 16, True); ob.location = loc; ob.rotation_euler = rot; ob.scale = scale; return ob

def on_surface(ob, x, z):
    """Where a ray from the front hits ob: (point, normal)."""
    dg = bpy.context.evaluated_depsgraph_get(); dg.update(); tree = BVHTree.FromObject(ob, dg)
    hit = tree.ray_cast(ob.matrix_world.inverted() @ Vector((x, -9, z)), Vector((0, 1, 0))); return hit[0], (hit[1] if hit[1].y < 0 else -hit[1])
def stick(ob, x, z, on, lift=.02, spin=0):
    p, n = on_surface(on, x, z); q = (-n).to_track_quat('Y', 'Z'); ob.rotation_mode = 'QUATERNION'
    from mathutils import Quaternion
    ob.rotation_quaternion = q @ Quaternion((0, 1, 0), spin); ob.location = p + n * lift; return ob

def skull(loc, s, m, dark):
    ball((loc[0], loc[1], loc[2] + .06 * s), .30 * s, m, (1, .6, .92)); ball((loc[0], loc[1], loc[2] - .2 * s), .17 * s, m, (1, .62, .75))
    for x in (-1, 1): ball((loc[0] + x * .115 * s, loc[1] - .145 * s, loc[2] + .02 * s), .078 * s, dark, (1, .6, 1.12))
    ball((loc[0], loc[1] - .175 * s, loc[2] - .1 * s), .032 * s, dark, (1, .6, 1.3))
    for x in (-1, 0, 1): slab('tooth', soften([(-.03, -.05), (.03, -.05), (.03, .05), (-.03, .05)], .3, 3), .03 * s, dark, .004, (loc[0] + x * .07 * s, loc[1] - .105 * s, loc[2] - .27 * s), scale=s * .35)

# ---------------------------------------------------------------- the items
def crown():
    g = GOLD(); N = 8
    def top(u):
        d = abs(((u * N + .5) % 1) - .5) * 2      # 0 at a point, 1 between points
        return .42 + .62 * (1 - d) ** 1.25
    def f(u, v):
        z = v * top(u); r = .97 + .16 * z ** 1.4; th = u * 2 * pi; return (r * sin(th), -r * cos(th), z)
    grid('crown', f, 320, 14, g, wrap=True, solid=.075, bevel=.02)
    for z, r in ((.02, 1.0), (.36, 1.035)): tube('trim', [(r * sin(a / 96 * 2 * pi), -r * cos(a / 96 * 2 * pi), z) for a in range(96)], .062, g, 16, True)
    for i in range(48): a = i / 48 * 2 * pi; ball((1.05 * sin(a), -1.05 * cos(a), .115), .028, g, seg=14)
    red, blue, green, pearl = mat('ruby', srgb('#FF1F4B'), 0, .06, 1, emit=.12), mat('sapphire', srgb('#1E6BFF'), 0, .06, 1, emit=.12), mat('emerald', srgb('#12C76A'), 0, .06, 1, emit=.1), mat('pearl', srgb('#FFF3E2'), .1, .18, 1)
    for i in range(N):
        a = i / N * 2 * pi; r = 1.17; ball((r * sin(a), -r * cos(a), 1.12), .105, pearl)
        for off, m, s in ((0, [red, blue, red, green][i % 4], .118), (.5, [green, red, blue, red][i % 4], .062)):
            b = (i + off) / N * 2 * pi; p = (1.045 * sin(b), -1.045 * cos(b), .215 if off else .56)
            if not off:
                ball(p, s, m, (1, 1, 1.25)); t = torus(p, s * 1.12, .026, g, (pi / 2, 0, b)); t.scale = (1, 1.25, 1)
            else: ball(p, s, m)
    vel = mat('velvet', srgb('#B0122F'), 0, .8, sheen=1, bump=(14, .25))
    lathe('velvet', [(.93, .1), (.98, .45), (.86, .78), (.55, .95), (.02, .9)], vel, 96, lambda t, v: 1 + .045 * cos(8 * t) * v, sub=2)
    return (0, -1.05, 0)

def viking():
    st = STEEL(); br = BRASS(); D = lambda n, r=1.0: [(max(.002, r * cos(i / n * pi / 2)), r * 1.02 * sin(i / n * pi / 2)) for i in range(n + 1)]
    lathe('dome', D(28), st, 128)
    def arc(ang, r, w, m, a0, a1):   # a strap over the dome
        P = []
        for i in range(61): a = a0 + (a1 - a0) * i / 60; P.append((r * cos(a) * sin(ang), -r * cos(a) * cos(ang), r * 1.02 * sin(a)))
        return P
    for ang in (0, pi / 2, pi):
        P = arc(ang, 1.012, 0, br, .1, pi / 2); perp = Vector((cos(ang), sin(ang), 0)); V = []; F = []
        for i, p in enumerate(P):
            nrm = Vector(p).normalized()
            for w, h in ((-.12, 0), (-.105, .05), (.105, .05), (.12, 0)): V.append(Vector(p) + perp * w + nrm * h)
        for i in range(len(P) - 1): F += [(i * 4 + j, i * 4 + j + 1, i * 4 + j + 5, i * 4 + j + 4) for j in range(3)]
        mesh('strap', V, F, br, bevel=.012)
        for a in (.42, .72, 1.02, 1.3): q = Vector((cos(a) * sin(ang), -cos(a) * cos(ang), 1.02 * sin(a))); ball(q * 1.07, .042, st, seg=16)
    ball((0, 0, 1.07), .11, br, (1, 1, .8))
    lathe('band', [(1.0, -.02), (1.085, -.01), (1.105, .03), (1.105, .21), (1.085, .25), (1.0, .26)], br, 128, bevel=.01)
    for i in range(22): a = i / 22 * 2 * pi; ball((1.11 * sin(a), -1.11 * cos(a), .12), .045, st, seg=16)
    ivory = mat('horn', (1, 1, 1), 0, .38, .35, ramp=[(0, srgb('#8A5A2E')), (.12, srgb('#E9CF9F')), (.6, srgb('#FFF4DC')), (.86, srgb('#C79A62')), (1, srgb('#4A2D18'))], bump=(5, .15))
    for s in (-1, 1):
        P = smoothline([(s * .86, -.12, .42), (s * 1.28, -.18, .44), (s * 1.62, -.24, .72), (s * 1.70, -.28, 1.16), (s * 1.52, -.3, 1.6)], 22)
        tube('horn', P, lambda x: .25 * (1 - x) ** .72 + .012 + .012 * max(0, cos(x * 70)) * (1 - x), ivory, 28, up=(0, 1, 0))
        for x, r in ((.16, .262), (.30, .235)): i = int(x * (len(P) - 1)); d = (P[i + 1] - P[i]).to_track_quat('Z', 'Y').to_euler(); torus(P[i], r * .93, .045, br, d)
    return (0, -1.1, 0)

def ribs(n, a): return lambda th, v: 1 + a * abs(cos(n * th / 2)) - a / 2

def beanie():
    wool = lambda n, r, c=False: mat(n, (1, 1, 1), 0, .92, sheen=.6, ramp=r, const=c, bump=(60, .5))
    R, W, N = srgb('#D11630'), srgb('#FFF1E4'), srgb('#7D0E22'); H = 1.32
    body = wool('body', [(0, R), (.47, W), (.56, R), (.62, W), (.71, R)], True)
    prof = [(1.0 * max(.0, cos((i / 40) ** 1.55 * pi / 2)) ** .62 + .02, .1 + H * (i / 40)) for i in range(41)]
    lathe('body', prof, body, 448, lambda th, v: 1 + .045 * (abs(cos(17 * th)) - .5) * (1 - v * .4), t=lambda u, v: v)
    cuff = wool('cuff', [(0, N), (1, R)])
    cp = [(1.0, -.02), (1.1, -.05), (1.165, .02), (1.18, .16), (1.175, .32), (1.13, .42), (1.03, .44), (.98, .4)]
    lathe('cuff', [tuple(p)[::2] for p in smoothline([(r, 0, z) for r, z in cp], 6)], cuff, 448, lambda th, v: 1 + .06 * (abs(cos(21 * th)) - .5), t=lambda u, v: abs(cos(21 * u * 2 * pi)) * .9 + .1)
    # pom-pom: thousands of short strands
    random.seed(4); V = []; F = []; T = []; c = Vector((0, 0, 1.62)); g = 2.39996
    for i in range(3400):
        z = 1 - 2 * (i + .5) / 3400; q = math.sqrt(1 - z * z); d = Vector((q * cos(g * i), q * sin(g * i), z)); d = (d + Vector([random.uniform(-.2, .2) for _ in range(3)])).normalized()
        a = d.orthogonal().normalized(); b = d.cross(a); L = random.uniform(.31, .39); k = len(V)
        for lv, w in ((.12, .022), (L * .75, .017), (L, .003)):
            for j in range(3): V.append(c + d * lv + (a * cos(j * 2.094) + b * sin(j * 2.094)) * w); T.append(lv / .39)
        for l in (0, 3): F += [(k + l + j, k + l + (j + 1) % 3, k + l + 3 + (j + 1) % 3, k + l + 3 + j) for j in range(3)]
    mesh('pom', V, F, mat('pom', (1, 1, 1), 0, .85, sheen=.5, ramp=[(.2, srgb('#C9B7AE')), (.9, srgb('#FFFBF4'))]), t=T, closed_normals=False)
    return (0, -1.15, 0)

def wizard():
    cloth = mat('cloth', (1, 1, 1), 0, .7, sheen=.8, ramp=[(0, srgb('#4A1FA8')), (.5, srgb('#6A35D9')), (1, srgb('#8E5BFF'))], bump=(22, .22)); g = GOLD()
    spine = smoothline([(0, 0, 0), (0, 0, .7), (.05, 0, 1.3), (.24, 0, 1.78), (.62, 0, 1.98), (.86, 0, 1.76)], 14); n = len(spine) - 1
    def f(u, v):
        i = round(v * n); p = spine[i]; d = (spine[min(n, i + 1)] - spine[max(0, i - 1)]).normalized(); sd = Vector((0, 1, 0)).cross(d).normalized() * -1; bk = Vector((0, 1, 0))
        fold = .035 * sin(v * 34) * (v > .3) * (1 - v); r = .97 * (1 - v) ** .82 + .035 + fold; th = u * 2 * pi; return p + sd * (-r * sin(th)) + bk * (-r * cos(th))
    cone = grid('cone', f, 128, n, cloth, wrap=True, t=lambda u, v: v)
    lathe('brim', [(.9, .06), (1.05, .02), (1.35, -.015), (1.62, -.03), (1.76, 0), (1.72, .035), (1.4, .05), (1.05, .1), (.95, .14)], cloth, 160, None, t=lambda u, v: .15 + .5 * v, sub=1)
    for ob in [o for o in bpy.context.scene.objects if o.name.startswith('brim')]:
        for v in ob.data.vertices: r = math.hypot(v.co.x, v.co.y); a = math.atan2(v.co.x, -v.co.y); k = max(0, (r - .95) / .8); v.co.z += k * (.11 * cos(2 * a + pi) + .025 * sin(3 * a + .6))
    tube('edge', [(1.76 * sin(a / 160 * 2 * pi), -1.76 * cos(a / 160 * 2 * pi), 0 + 1.0 * (.11 * cos(2 * (a / 160 * 2 * pi) + pi) + .025 * sin(3 * (a / 160 * 2 * pi) + .6))) for a in range(160)], .034, g, 12, True)
    lathe('ribbon', [(.95, .08), (1.0, .1), (.985, .24), (.95, .38), (.9, .4)], mat('ribbon', srgb('#26105E'), 0, .55, .2), 128, bevel=.01)
    fr = soften([(-.24, -.2), (.24, -.2), (.24, .2), (-.24, .2)], .25, 6); tube('buckle', [(x, -1.04, z + .235) for x, z in fr], .045, g, 14, True)
    tube('pin', [(-.05, -1.06, .235), (.24, -1.07, .235)], .03, g, 12)
    glow = mat('star', srgb('#FFD84A'), .6, .25, .5, emit=.35)
    for x, z, s, r in ((-.42, .66, .15, .3), (.28, .78, .2, -.2), (-.12, 1.12, .12, .1), (.3, 1.3, .1, .5), (-.05, .55, .075, 0), (.6, .55, .085, .4), (.14, 1.62, .085, 0)):
        stick(slab('s', star(5, 1, .48), .09, glow, .02, scale=s), x, z, cone, .03, r)
    ball((.87, 0, 1.7), .085, glow)
    return (0, -1.05, .02)

def pirate():
    felt = mat('felt', (1, 1, 1), 0, .75, sheen=.7, ramp=[(0, srgb('#181233')), (1, srgb('#3A2E74'))], bump=(30, .2)); inner = mat('inner', srgb('#120D26'), 0, .85); g = GOLD()
    lathe('crownpart', [(.98, -.02), (1.0, .35), (.92, .8), (.66, 1.12), (.32, 1.24), (.01, 1.26)], felt, 96, sub=2, t=lambda u, v: .3 + .5 * v)
    def edge(u):   # u -1..1, the top edge of the turned-up brim
        a = abs(u); return 1.34 - 1.0 * a ** 1.45 + .34 * a ** 6
    def flap(side):
        def P(u, v):
            x = 1.62 * u; dep = .98 * cos(u * pi / 2) ** .8; lo = -.14 + .26 * abs(u) ** 2.2; z = lo + (edge(u) - lo) * v
            return Vector((x, side * (dep + .2 * v * (1 - .55 * abs(u)) + .035), z))
        return P
    F = flap(-1); B = flap(1)
    fr = grid('flap', lambda u, v: F(u * 2 - 1, v), 96, 16, felt, solid=.07, bevel=.02, t=lambda u, v: v)
    grid('back', lambda u, v: B(u * 2 - 1, v) + Vector((0, 0, .06 * v)), 96, 16, inner, solid=.07, bevel=.02)
    top = [F(i / 80 * 2 - 1, 1) for i in range(81)]; tube('trimT', top, .052, g, 14)
    tube('trimB', [F(i / 80 * 2 - 1, 0) for i in range(81)], .04, g, 14)
    line = [F(i / 80 * 1.72 - .86, .86) + Vector((0, -.05, 0)) for i in range(81)]; tube('braid', line, .017, g, 10)
    for s in (-1, 1): ball(F(s, .5) + Vector((0, -.02, 0)), .1, g)
    bone = mat('bone', srgb('#FFF2D8'), 0, .4, .3, sss=.15); dark = mat('dark', srgb('#140B22'), 0, .5)
    y = F(0, .55).y - .1
    for r in (.62, -.62):
        d = Vector((cos(r), 0, sin(r))); a, b = Vector((0, y + .02, .38)) - d * .42, Vector((0, y + .02, .38)) + d * .42
        tube('bone', [a, b], .05, bone, 16)
        for e, sg in ((a, -1), (b, 1)):
            for k in (-1, 1): ball(e + d * sg * .02 + Vector((-d.z, 0, d.x)) * .055 * k, .066, bone, seg=18)
    skull((0, y - .06, .54), 1.08, bone, dark)
    # feather: a curved blade with a cut edge
    sp = smoothline([(.62, -.42, .78), (.86, -.3, 1.24), (1.22, -.16, 1.56), (1.66, -.1, 1.62)], 24); n = len(sp) - 1; red = mat('feather', (1, 1, 1), 0, .6, sheen=1, ramp=[(0, srgb('#8C0F2A')), (.5, srgb('#F0283F')), (1, srgb('#FF8A5C'))])
    def fe(u, v):
        i = round(v * n); p = sp[i]; d = (sp[min(n, i + 1)] - sp[max(0, i - 1)]).normalized(); s = Vector((0, -1, 0)).cross(d).normalized(); w = .27 * sin(pi * min(1, v * .93 + .07)) ** .7 * (1 + .12 * sin(v * 60)); k = u * 2 - 1
        return p + s * k * w + d * (-.14 * abs(k)) + Vector((0, .1 * k * k, 0))
    grid('feather', fe, 14, n, red, solid=.02, t=lambda u, v: .25 + .6 * v + .15 * abs(u * 2 - 1))
    tube('quill', [p + Vector((0, -.03, 0)) for p in sp], lambda x: .024 * (1 - x) + .006, bone, 10)
    return (0, -1.0, -.1)

def temples(m, x=.98, z=.1, r=.045):
    for s in (-1, 1): tube('temple', smoothline([(s * x, 0, z), (s * (x + .07), .12, z), (s * (x + .06), .9, z - .03)], 12), r, m, 14)

def lensed(shape, inner, frame, glass, thick):
    """Two matching lenses at x = -0.5 and 0.5, each with a rounded frame."""
    for s in (-1, 1):
        tube('frame', [(s * .5 + x * s, 0, z) for x, z in shape], thick, frame, 18, True, up=(0, 1, 0))
        slab('lens', [(x * s, z) for x, z in inner], .05, glass, .01, (s * .5, .005, 0), t=lambda x, z: z * .85 + .5 - .18 * x * s, dome=.07)
        shine = mat('shine', (1, 1, 1), 0, .3, emit=1.3, alpha=.72)
        for k, w in ((-.13, .05), (-.02, .022)): slab('shine', soften([(k - w, -.02), (k + w, -.02), (k + w + .12, .2), (k - w + .12, .2)], .2, 3), .004, shine, 0, (s * .5 - .03, -.105, .02))

def shades():
    fr = mat('frame', srgb('#FF3D8B'), 0, .16, 1); gl = mat('lens', (1, 1, 1), .2, .08, 1, ramp=[(.1, srgb('#FF7AB8')), (.45, srgb('#6A2BC4')), (.9, srgb('#1B0E45'))])
    S = [(x, z - .02) for x, z in star(5, .56, .335, 5)]; lensed(S, [(x * .95, z * .95) for x, z in S], fr, gl, .062)
    tube('bridge', smoothline([(-.2, -.03, .1), (0, -.07, .15), (.2, -.03, .1)], 14), .05, fr, 16); temples(fr, .97, .14)
    g = GOLD()
    for s in (-1, 1): ball((s * .985, -.055, .145), .036, g, seg=16)
    return (0, 0, 0)

def hearts():
    fr = mat('frame', srgb('#FF1744'), 0, .14, 1); gl = mat('lens', (1, 1, 1), .1, .08, 1, ramp=[(.05, srgb('#FFC2D6')), (.45, srgb('#FF4F8B')), (.95, srgb('#B3124F'))])
    S = [(x, z * .98) for x, z in heart(.47)]; lensed(S, [(x * .95, z * .95) for x, z in S], fr, gl, .058)
    tube('bridge', smoothline([(-.12, -.02, .1), (0, -.07, .17), (.12, -.02, .1)], 14), .048, fr, 16); temples(fr, .93, .2)
    g = GOLD()
    for s in (-1, 1): ball((s * .5, 0, min(z for _, z in S)), .062, fr)
    for s in (-1, 1): ball((s * .945, -.05, .205), .034, g, seg=16)
    return (0, 0, 0)

def goggles():
    br = BRASS(); lea = mat('leather', srgb('#7A3E1C'), 0, .55, .15, bump=(26, .35)); rub = mat('rubber', srgb('#1D1620'), 0, .6); st = STEEL()
    gl = mat('glass', (1, 1, 1), .1, .05, 1, ramp=[(.05, srgb('#B8FFF4')), (.45, srgb('#22B8E6')), (.95, srgb('#0A3F9E'))], emit=.12); shine = mat('shine', (1, 1, 1), 0, .3, emit=1.3, alpha=.75)
    for s in (-1, 1):
        c = Vector((s * .5, 0, 0)); rot = (pi / 2, 0, 0)
        for nm, pr, m in (('cup', [(.4, -.2), (.475, -.18), (.485, .02), (.4, .04)], rub), ('rim', [(.33, .02), (.35, .11), (.40, .145), (.45, .125), (.47, .06), (.465, -.03), (.42, -.05)], br)):
            o = lathe(nm, [tuple(p)[::2] for p in smoothline([(r, 0, z) for r, z in pr], 5)], m, 96); o.location = c; o.rotation_euler = rot
        o = lathe('glass', [(.36, .06), (.33, .085), (.24, .125), (.12, .148), (.002, .155)], gl, 96, sub=2, t=lambda u, v: .5 - .5 * cos(u * 2 * pi) * (1 - v) * -1); o.location = c; o.rotation_euler = rot
        for i in range(10): a = i / 10 * 2 * pi + .3; ball(c + Vector((.425 * cos(a), -.14, .425 * sin(a))), .026, st, seg=14)
        slab('sh', soften([(-.2, .02), (-.1, .02), (.03, .24), (-.07, .24)], .25, 4), .004, shine, 0, c + Vector((-.02, -.165, -.02))); slab('sh', soften([(-.06, .0), (-.025, .0), (.1, .22), (.065, .22)], .2, 3), .004, shine, 0, c + Vector((-.0, -.165, -.02)))
        P = smoothline([(s * .93, .04, 0), (s * 1.13, .16, .01), (s * 1.26, .55, .02), (s * 1.24, 1.0, .03)], 14); tube('strap', P, .15, lea, 20, up=(0, 1, 0), flat=.3)
        fr = soften([(-.07, -.19), (.07, -.19), (.07, .19), (-.07, .19)], .3, 5); b = tube('buckle', [(x, 0, z) for x, z in fr], .028, br, 12, True); b.location = (s * 1.05, .06, .005); b.rotation_euler = (0, 0, s * .5)
    tube('bridge', smoothline([(-.12, -.05, .06), (0, -.11, .1), (.12, -.05, .06)], 12), .055, br, 16); tube('bridge', [(-.1, -.05, -.06), (.1, -.05, -.06)], .035, br, 14)
    return (0, 0, 0)

def monocle():
    g = GOLD(); c = Vector((-.5, 0, 0))
    o = lathe('ring', [tuple(p)[::2] for p in smoothline([(.37, 0, -.05), (.375, 0, .05), (.42, 0, .085), (.475, 0, .06), (.485, 0, -.02), (.43, 0, -.07), (.37, 0, -.05)], 6)], g, 128); o.location = c; o.rotation_euler = (pi / 2, 0, 0)
    for i in range(40): a = i / 40 * 2 * pi; ball(c + Vector((.43 * cos(a), -.085, .43 * sin(a))), .017, g, seg=10)
    gl = mat('glass', srgb('#BFEFFF'), 0, .04, 1, alpha=.3); slab('glass', [(.385 * cos(i / 64 * 2 * pi), .385 * sin(i / 64 * 2 * pi)) for i in range(64)], .03, gl, 0, c, dome=.05)
    shine = mat('shine', (1, 1, 1), 0, .3, emit=1.2, alpha=.8); slab('sh', soften([(-.24, .0), (-.13, .0), (.02, .27), (-.09, .27)], .25, 4), .004, shine, 0, c + Vector((0, -.085, -.03))); slab('sh', soften([(-.08, -.03), (-.04, -.03), (.11, .24), (.07, .24)], .2, 3), .004, shine, 0, c + Vector((0, -.085, -.03)))
    ball(c + Vector((-.46, 0, -.14)), .06, g); torus(c + Vector((-.5, 0, -.2)), .06, .02, g)
    P = smoothline([(-1.0, 0, -.25), (-1.04, 0, -.55), (-.92, 0, -.85), (-.66, 0, -.98), (-.44, 0, -.86)], 30); links(P, .062, g)
    return (0, 0, 0)

def links(P, size, m, fat=.3, w=.62):
    """Chain links along a line, every second one turned by 90 degrees."""
    d = [0]
    for a, b in zip(P, P[1:]): d.append(d[-1] + (b - a).length)
    step = size * 1.42; n = max(2, round(d[-1] / step)); out = []
    for k in range(n + 1):
        s = d[-1] * k / n; i = min(len(P) - 2, max(0, next((j for j in range(len(d) - 1) if d[j + 1] >= s), len(P) - 2))); p = P[i].lerp(P[i + 1], (s - d[i]) / max(1e-6, d[i + 1] - d[i])); t = (P[min(len(P) - 1, i + 1)] - P[max(0, i - 1)]).normalized()
        side = Vector((0, -1, 0)); x = t; y = side.cross(x).normalized(); z = x.cross(y)
        if k % 2: y, z = (y * .55 + z * .835), (z * .55 - y * .835)
        S = 40; V = [p + x * (size * cos(q)) + y * (size * w * sin(q)) for q in (j / S * 2 * pi for j in range(S))]
        out.append(tube('link', V, size * fat, m, 12, True, up=z))
    return out

def eyepatch():
    lea = mat('patch', (1, 1, 1), 0, .42, .35, ramp=[(0, srgb('#120C18')), (1, srgb('#3B2A44'))], bump=(28, .3)); strap = mat('strap', srgb('#6B3A1E'), 0, .55, .2, bump=(30, .3)); th = mat('thread', srgb('#F3C65B'), 0, .6); sil = mat('silver', srgb('#E8EEF4'), 1, .22)
    O = [(.45 * cos(a) * (1 - .1 * max(0, -sin(a)) ** 2), (.40 if sin(a) > 0 else .50) * sin(a)) for a in (i / 72 * 2 * pi for i in range(72))]
    slab('patch', O, .07, lea, .03, (.5, -.02, 0), t=lambda x, z: z + .5, dome=.12)
    tube('hem', [(.5 + x * .985, -.05, z * .985) for x, z in O], .034, lea, 14, True, up=(0, 1, 0), t=lambda x, j: .8)
    for i in range(26):
        a = i / 26 * 2 * pi; r = .82; k = 72 * i // 26; x, z = O[k]; x2, z2 = O[(k + 1) % 72]; d = Vector((x2 - x, 0, z2 - z)).normalized() * .034; p = Vector((.5 + x * r, -.125, z * r)); tube('st', [p - d, p, p + d], .013, th, 8)
    skull((.5, -.2, -.02), .62, sil, mat('dark', srgb('#140B22'), 0, .5))
    for P in ([(.18, -.02, .24), (-.15, -.12, .42), (-.62, -.05, .56), (-1.0, .22, .64), (-1.08, .6, .66)], [(.84, -.02, .2), (1.0, .14, .27), (1.09, .55, .31)]):
        tube('strap', smoothline(P, 18), .072, strap, 18, up=(0, 1, 0), flat=.34)
    for x, z in ((.2, .225), (.83, .19)): ball((x, -.07, z), .045, sil, seg=18)
    return (0, 0, 0)

def scarf():
    Y, B, W = srgb('#FFC531'), srgb('#1C3FA8'), srgb('#FFF6E2'); n = 9
    st = [(i / n, Y if i % 2 == 0 else B) for i in range(n)]; wool = mat('wool', (1, 1, 1), 0, .92, sheen=.6, ramp=st, const=True, bump=(55, .5))
    def wrap(z0, dip, r, w, ph):
        P = [(r * 1.0 * sin(a), -r * .62 * cos(a), z0 - dip * cos(a) ** 2) for a in (math.radians(-104 + 208 * i / 150) for i in range(151))]
        V = []; T = []; R = 40
        for i, p in enumerate(P):
            x = i / 150; a = Vector(P[max(0, i - 1)]); b = Vector(P[min(150, i + 1)]); d = (b - a).normalized(); up = Vector((0, 0, 1)); out = d.cross(up).normalized(); up = out.cross(d)
            for j in range(R):
                q = j / R * 2 * pi; rib = 1 + .07 * cos(9 * q); V.append(Vector(p) + out * (cos(q) * .13 * rib) + up * (sin(q) * w * rib)); T.append((x + ph) % 1)
        F = [(i * R + j, i * R + (j + 1) % R, (i + 1) * R + (j + 1) % R, (i + 1) * R + j) for i in range(150) for j in range(R)]; return mesh('wrap', V, F, wool, t=T)
    wrap(.16, .3, .97, .2, .05); wrap(-.06, .36, 1.05, .21, .0)
    def tail(x, y, ang, L, ph):
        c, s = cos(ang), sin(ang)
        def f(u, v):
            k = u * 2 - 1; ed = (1 - abs(k) ** 6) ** .5; lx = k * (.2 + .03 * v); lz = -v * L; return (x + lx * c - lz * s, y - .06 * ed - .05 * sin(v * 5) - .025 * cos(k * 14), -.24 + lx * s + lz * c)
        m = mat('tail', (1, 1, 1), 0, .92, sheen=.6, ramp=[(i / 5, Y if (i + ph) % 2 else B) for i in range(5)], const=True, bump=(55, .5)); grid('tail', f, 56, 40, m, solid=.09, bevel=.02, t=lambda u, v: min(.999, v))
        fr = mat('fringe', W, 0, .9, sheen=.5)
        for i in range(9): p = Vector(f((i + .5) / 9, 1)); tube('fr', smoothline([p, p + Vector((-.06 * s, -.01, -.09)), p + Vector((-.12 * s + .015 * (-1) ** i, 0, -.2))], 6), .021, fr, 8)
    tail(.5, -.72, .24, .74, 0); tail(.26, -.80, -.1, .9, 1)
    k = lathe('knot', [(.02, -.2), (.15, -.18), (.2, -.06), (.2, .08), (.14, .19), (.02, .21)], mat('knot', B, 0, .92, sheen=.6, bump=(55, .5)), 64, lambda th, v: 1 + .07 * cos(8 * th), sub=1); k.location = (.38, -.78, -.22); k.rotation_euler = (0, .35, 0); k.scale = (1.15, .8, 1)
    return (0, -.6, .1)

def chain():
    g = GOLD(); P = smoothline([(-.98, .3, .5), (-.93, -.2, .2), (-.62, -.52, -.26), (-.22, -.66, -.55), (0, -.68, -.61), (.22, -.66, -.55), (.62, -.52, -.26), (.93, -.2, .2), (.98, .3, .5)], 20); links(P, .125, g, .34, .72)
    c = Vector((0, -.76, -1.05)); torus(c + Vector((0, 0, .42)), .085, .032, g)
    o = lathe('disc', [(.002, .02), (.3, .02), (.315, .05), (.36, .085), (.42, .08), (.44, .03), (.44, -.05), (.4, -.08), (.002, -.08)], g, 128, bevel=.012); o.location = c; o.rotation_euler = (pi / 2, 0, 0)
    ic = mat('ice', srgb('#E9FAFF'), .2, .04, 1, emit=.25)
    for i in range(24): a = i / 24 * 2 * pi; ball(c + Vector((.378 * cos(a), -.09, .378 * sin(a))), .032, ic, seg=12)
    slab('in', [(.3 * cos(i / 64 * 2 * pi), .3 * sin(i / 64 * 2 * pi)) for i in range(64)], .02, mat('enamel', srgb('#123B8C'), .1, .2, 1), 0, c + Vector((0, -.03, 0)))
    slab('star', star(5, .27, .13, 4), .07, g, .022, c + Vector((0, -.06, 0)))
    return (0, -.6, 0)

def coin():
    """The Sharko coin: a shark fin over a wave, facing the camera."""
    rim, field, light = mat('rim', srgb('#F9B21F'), .45, .26, .5), mat('field', srgb('#E08410'), .35, .38, .3), mat('mark', srgb('#FFDF7A'), .25, .25, .5)
    a = lathe('rim', [(.78, .02), (.8, .075), (.86, .1), (.95, .1), (1.0, .06), (1.0, -.12), (.96, -.15), (.002, -.15)], rim, 160); b = lathe('field', [(.002, .03), (.5, .03), (.79, .03), (.8, -.05)], field, 128)
    for o in (a, b): o.rotation_euler = (pi / 2, 0, 0)
    q = lambda p, c, e, n=14: [tuple(Vector(p) * (1 - t) ** 2 + Vector(c) * 2 * t * (1 - t) + Vector(e) * t * t) for t in (i / n for i in range(n))]
    slab('fin', q((-.5, -.2), (-.18, .42), (.34, .56)) + q((.34, .56), (.1, .1), (.44, -.2)) + q((.44, -.2), (0, -.12), (-.5, -.2)), .1, light, .035, (0, -.06, 0))
    w = lambda x, d: (x, -.38 + .055 * sin(x * 9) + d); xs = [-.56 + 1.12 * i / 40 for i in range(41)]
    slab('wave', [w(x, .06) for x in xs] + [w(x, -.06) for x in xs[::-1]], .09, light, .03, (0, -.055, 0))
    return (0, 0, 0)

ITEMS = {'coin': coin, 'crown': crown, 'viking': viking, 'beanie': beanie, 'wizard': wizard, 'pirate': pirate, 'shades': shades, 'hearts': hearts, 'goggles': goggles, 'monocle': monocle, 'eyepatch': eyepatch, 'scarf': scarf, 'chain': chain}

# ---------------------------------------------------------------- render, outline, trim
def blur_max(a, r):
    """Grows a soft mask by r pixels with a round brush."""
    out = a.copy(); R = int(math.ceil(r))
    for dy in range(-R, R + 1):
        for dx in range(-R, R + 1):
            d = math.hypot(dx, dy)
            if d > r + .5 or (dx == 0 and dy == 0): continue
            out = np.maximum(out, np.roll(np.roll(a, dy, 0), dx, 1) * min(1, r + .5 - d))
    return out

meta = {}
p_meta = os.path.join(OUT, 'anchors.json')
if os.path.exists(p_meta): meta = json.load(open(p_meta))
for key, make in ITEMS.items():
    if ONLY and key not in ONLY: continue
    sc = reset(); anchor = Vector(make()); bpy.context.view_layer.update()
    tilt = math.radians(3) if key == 'coin' else TILT; up = Vector((0, sin(tilt), cos(tilt))); right = Vector((1, 0, 0)); fwd = Vector((0, cos(tilt), -sin(tilt)))
    dg = bpy.context.evaluated_depsgraph_get(); X = []; Z = []
    for o in sc.objects:
        if o.type != 'MESH': continue
        e = o.evaluated_get(dg); me = e.to_mesh(); co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); mw = np.array(o.matrix_world); co = co @ mw[:3, :3].T + mw[:3, 3]
        X += [co[:, 0].min(), co[:, 0].max()]; v = co @ np.array(up); Z += [v.min(), v.max()]; e.to_mesh_clear()
    cx, cz = (min(X) + max(X)) / 2, (min(Z) + max(Z)) / 2; span = max(max(X) - min(X), max(Z) - min(Z)) * 1.08
    cam = sc.camera; cam.data.ortho_scale = span; cam.location = right * cx + up * cz - fwd * 12; cam.rotation_euler = (pi / 2 - tilt, 0, 0); cam.data.clip_end = 60
    raw = os.path.join(OUT, f'_{key}.png'); sc.render.filepath = raw; bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(raw); im.colorspace_settings.name = 'Non-Color'; a = np.empty(RES * RES * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(RES, RES, 4)[::-1]
    # straight alpha in, dark ink line behind (like the drawn crew portraits); thicker on the coin, which is shown small
    al = a[..., 3]; line = blur_max(al, RES * (.02 if key == 'coin' else .0085)); ink = np.array(srgb('#000000') if False else (.085, .055, .15), np.float32)
    oa = al + line * (1 - al); rgb = (a[..., :3] * al[..., None] + ink * (line * (1 - al))[..., None]) / np.maximum(oa, 1e-5)[..., None]
    ys, xs = np.where(oa > .02); x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    out = np.dstack([rgb, oa])[y0:y1, x0:x1]; h, w = out.shape[:2]
    oi = bpy.data.images.new('o', w, h, alpha=True); oi.colorspace_settings.name = 'Non-Color'; oi.pixels.foreach_set(out[::-1].astype(np.float32).ravel()); oi.filepath_raw = os.path.join(OUT, f'{key}.png'); oi.file_format = 'PNG'; oi.save()
    os.remove(raw); u = span / RES
    ax = anchor.dot(right) - cx; az = anchor.dot(up) - cz    # the anchor, from the middle of the picture
    # left, top, width, height of the picture around the anchor, y down, in units
    meta[key] = [round(v, 3) for v in ((x0 - RES / 2) * u - ax, (y0 - RES / 2) * u + az, w * u, h * u)]
    print('DONE', key, meta[key], flush=True)
json.dump(meta, open(p_meta, 'w'), indent=1)
