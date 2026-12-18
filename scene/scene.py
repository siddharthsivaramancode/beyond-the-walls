"""A lookout asleep under an old tree, with a stone aqueduct on the horizon. Run with:
blender -b -P scene.py -- day|night out.png [scale]
"""
import bpy, math, random, sys
import numpy as np
from mathutils import Vector, Matrix, noise

args = sys.argv[sys.argv.index('--') + 1:]
NIGHT, OUT, SCALE = args[0] == 'night', args[1], float(args[2]) if len(args) > 2 else 1
random.seed(7)
rng = np.random.default_rng(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene

TREE = Vector((-2.35, 0.35, 0))
HAZE = (.045, .075, .17) if NIGHT else (.93, .70, .44)


# ---- materials ----
def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)


def mat(name, color, rough=.8, vary=None, haze=0, emit=0, bump=0, scale=6, translucent=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    out, b = n['Material Output'], n['Principled BSDF']
    c = srgb(color)
    b.inputs['Base Color'].default_value = (*c, 1)
    b.inputs['Roughness'].default_value = rough
    if 'Specular IOR Level' in b.inputs:
        b.inputs['Specular IOR Level'].default_value = .15
    if vary:
        a = n.new('ShaderNodeVertexColor')
        a.layer_name = vary
        l.new(a.outputs[0], b.inputs['Base Color'])
    if bump:
        t, bp = n.new('ShaderNodeTexNoise'), n.new('ShaderNodeBump')
        t.inputs['Scale'].default_value = scale
        t.inputs['Detail'].default_value = 8
        bp.inputs['Strength'].default_value = bump
        l.new(t.outputs[0], bp.inputs['Height'])
        l.new(bp.outputs[0], b.inputs['Normal'])
    last = b.outputs[0]
    if translucent:
        tr, mx = n.new('ShaderNodeBsdfTranslucent'), n.new('ShaderNodeMixShader')
        tr.inputs[0].default_value = (*c, 1)
        if vary:
            l.new(a.outputs[0], tr.inputs[0])
        mx.inputs[0].default_value = translucent
        l.new(last, mx.inputs[1]); l.new(tr.outputs[0], mx.inputs[2])
        last = mx.outputs[0]
    if emit:
        e, ad = n.new('ShaderNodeEmission'), n.new('ShaderNodeAddShader')
        e.inputs[0].default_value, e.inputs[1].default_value = (*c, 1), emit
        if vary:
            l.new(a.outputs[0], e.inputs[0])
        l.new(last, ad.inputs[0]); l.new(e.outputs[0], ad.inputs[1])
        last = ad.outputs[0]
    if haze:                                        # fades into the air with distance
        cam, mth, e, mx = n.new('ShaderNodeCameraData'), n.new('ShaderNodeMapRange'), n.new('ShaderNodeEmission'), n.new('ShaderNodeMixShader')
        mth.inputs['From Min'].default_value, mth.inputs['From Max'].default_value = 18, 420
        mth.inputs['To Max'].default_value = haze
        e.inputs[0].default_value = (*HAZE, 1)
        l.new(cam.outputs['View Distance'], mth.inputs['Value'])
        l.new(mth.outputs[0], mx.inputs[0]); l.new(last, mx.inputs[1]); l.new(e.outputs[0], mx.inputs[2])
        last = mx.outputs[0]
    l.new(last, out.inputs[0])
    return m


def mesh(name, verts, faces, material, colors=None, smooth=False):
    me = bpy.data.meshes.new(name)
    v, f = np.asarray(verts, np.float32), np.asarray(faces, np.int32)
    k = f.shape[1]
    me.vertices.add(len(v)); me.vertices.foreach_set('co', v.ravel())
    me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.ravel())
    me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(len(f), dtype=np.int32) * k)
    if colors is not None:
        a = me.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', np.c_[colors, np.ones(len(colors))].astype(np.float32).ravel())
    me.update(calc_edges=True); me.validate()
    if smooth:
        me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
    o = bpy.data.objects.new(name, me)
    o.data.materials.append(material)
    S.collection.objects.link(o)
    return o


def tube(name, pts, material, res=6, parent=None):
    """A smooth limb through (x, y, z, radius) points."""
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions, cu.bevel_depth, cu.bevel_resolution, cu.resolution_u, cu.use_fill_caps = '3D', 1, res, 8, True
    s = cu.splines.new('BEZIER')
    s.bezier_points.add(len(pts) - 1)
    for p, q in zip(s.bezier_points, pts):
        p.co, p.radius = q[:3], q[3]
        p.handle_left_type = p.handle_right_type = 'AUTO'
    o = bpy.data.objects.new(name, cu)
    cu.materials.append(material)
    S.collection.objects.link(o)
    o.parent = parent
    return o


def ball(name, at, size, material, parent=None, rot=(0, 0, 0), seg=32):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, location=at, rotation=rot)
    o = bpy.context.object
    o.name, o.scale, o.parent = name, size, parent
    o.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    return o


# ---- ground ----
def height(x, y):
    """The hill the lookout sleeps on, falling away to the valley."""
    d = np.hypot((x + 1.5) / 1.6, y)
    z = -.0062 * np.maximum(d - 2, 0) ** 2
    z = z - .035 * np.maximum(y - 4, 0) ** 1.55
    z = np.maximum(z, -34)
    return z + .05 * np.sin(x * 1.3 + 1) * np.cos(y * .9) + .025 * np.sin(x * 3.1) * np.sin(y * 2.3)


gx, gy = np.concatenate((-np.geomspace(400, 8, 70), np.linspace(-7.9, 7.9, 200), np.geomspace(8, 400, 70))), np.concatenate((np.linspace(-11, 12, 260), np.geomspace(12.2, 600, 130)))
X, Y = np.meshgrid(gx, gy)
Z = height(X, Y)
nx, ny = len(gx), len(gy)
i = np.arange(nx * ny).reshape(ny, nx)
F = np.stack((i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]), -1).reshape(-1, 4)
ground = mat('ground', '#5d7a35', .95, haze=.9, bump=.5, scale=14)
mesh('ground', np.stack((X, Y, Z), -1).reshape(-1, 3), F, ground, smooth=True)

if 1:
    n = 170000
    y = -9.5 + 27 * rng.random(n) ** 1.7
    x = (rng.random(n) - .5) * (7 + (y + 11) * 1.25)
    h = (.05 + .12 * rng.random(n) ** 2) * (1 + .5 * np.sin(x * 1.7 + y))
    keep = np.hypot(x - TREE.x, (y - TREE.y)) > .42
    x, y, h = x[keep], y[keep], h[keep]
    n = len(x)
    a, lean = rng.random(n) * 6.283, rng.normal(0, .045, (n, 2)) + (.03, 0)
    w = .0045 + .0035 * rng.random(n)
    z = height(x, y) - .01
    V = np.stack((np.c_[x - np.cos(a) * w, y - np.sin(a) * w, z], np.c_[x + np.cos(a) * w, y + np.sin(a) * w, z], np.c_[x + lean[:, 0], y + lean[:, 1], z + h]), 1).reshape(-1, 3)
    t = rng.random(n)[:, None]
    base = np.array(srgb('#4f7a2c')) * (1 - t) + np.array(srgb('#a9b84a')) * t
    col = np.repeat(base, 3, 0)
    col[0::3] *= .45; col[1::3] *= .45
    mesh('grass', V, np.arange(n * 3).reshape(-1, 3), mat('grass', '#6f9a3a', .7, vary='tint', haze=.9, translucent=.4), col)
    n = 420                                         # small flowers
    y = -8 + 15 * rng.random(n); x = (rng.random(n) - .5) * (7 + (y + 11) * 1.1)
    z = height(x, y) + .07 + .06 * rng.random(n)
    r = .014 + .012 * rng.random(n)
    V = np.stack([np.c_[x + r * np.cos(k * 1.2566), y - r * .4, z + r * np.sin(k * 1.2566)] for k in range(5)], 1).reshape(-1, 3)
    col = np.repeat(np.array([srgb('#fff6df'), srgb('#f3c64b'), srgb('#e8865f')])[rng.choice(3, n, p=[.6, .28, .12])], 5, 0)
    mesh('flowers', V, np.arange(n * 5).reshape(-1, 5), mat('flower', '#ffffff', vary='tint', emit=.25), col)


# ---- the tree ----
bark = mat('bark', '#5a4130', .95, bump=1, scale=9)
tips = []


def grow(p, d, r, length, depth):
    pts, steps = [(*p, r)], 4
    for k in range(steps):
        wob = Vector((noise.noise(p * 1.7 + Vector((k, depth, 0))), noise.noise(p * 1.3 + Vector((0, k, depth))), noise.noise(p + Vector((depth, 0, k)))))
        d = (d + wob * (.30 if depth else .12) + Vector((0, 0, .05))).normalized()
        p = p + d * length / steps
        pts.append((*p, r * (1 - .42 * (k + 1) / steps)))
    tube('limb', pts, bark, 3 if depth < 3 else 1)
    last = 5
    if depth >= last - 2:
        tips.append(p.copy())
    if depth >= last:
        return
    for k in range(3 if depth < 3 else 2):
        side = Vector((random.uniform(-1, 1), random.uniform(-.75, .75), random.uniform(-.25, .6)))
        side = (side - d * side.dot(d)).normalized()
        grow(p, (d * random.uniform(.5, .9) + side * random.uniform(.55, .95)).normalized(), r * random.uniform(.46, .6), length * random.uniform(.68, .86), depth + 1)


tz = float(height(np.array(TREE.x), np.array(TREE.y)))
trunk = [(TREE.x, TREE.y, tz - .25, .62), (TREE.x + .02, TREE.y, tz + .18, .43), (TREE.x - .05, TREE.y, tz + .9, .33), (TREE.x + .04, TREE.y, tz + 1.8, .29), (TREE.x + .12, TREE.y, tz + 2.5, .29)]
tube('trunk', trunk, bark, 8)
for k in range(7):                                  # roots
    a = k * .9 + .3
    if math.sin(a) < -.3 and math.cos(a) > 0:       # leave the sleeper some room
        continue
    e = Vector((TREE.x + math.cos(a) * random.uniform(.8, 1.35), TREE.y + math.sin(a) * random.uniform(.7, 1.2), 0))
    m = TREE.lerp(e, .5)
    hz = lambda v: float(height(np.array(v.x), np.array(v.y)))
    tube('root', [(TREE.x + math.cos(a) * .18, TREE.y + math.sin(a) * .18, tz + .34, .17), (m.x, m.y, hz(m) + .06, .1), (e.x, e.y, hz(e) - .04, .035)], bark, 4)
top = Vector(trunk[-1][:3]) - Vector((0, 0, .1))
for d in ((-.85, .1, .62), (.8, .15, .72), (.12, -.3, 1), (-.2, .5, .9), (.95, -.25, .42)):
    grow(top, Vector(d).normalized(), .17, 1.5, 1)

if 1:
    T = np.array([t[:] for t in tips])
    per = 46000 // len(T) + 1
    c = np.repeat(T, per, 0)
    off = rng.normal(0, 1, c.shape); off /= np.linalg.norm(off, axis=1)[:, None]
    c = c + off * (.50 * rng.random(len(c))[:, None] ** .45) * (1, 1, .7)
    n, s = len(c), .045 + .035 * rng.random(len(c))
    u1 = rng.normal(0, 1, (n, 3)); u1 /= np.linalg.norm(u1, axis=1)[:, None]
    u2 = np.cross(u1, rng.normal(0, 1, (n, 3))); u2 /= np.linalg.norm(u2, axis=1)[:, None]
    V = np.stack((c - u1 * s[:, None], c + u2 * s[:, None] * .55, c + u1 * s[:, None], c - u2 * s[:, None] * .55), 1).reshape(-1, 3)
    t, g = rng.random(n)[:, None], np.clip((c[:, 2] - T[:, 2].min()) / np.ptp(T[:, 2]), 0, 1)[:, None]
    col = (np.array(srgb('#3f6b25')) * (1 - t) + np.array(srgb('#93ad3c')) * t) * (.65 + .5 * g)
    gold = rng.random(n) < .13
    col[gold] = np.array(srgb('#e2a33c'))
    mesh('leaves', V, np.arange(n * 4).reshape(-1, 4), mat('leaf', '#5e8a30', .6, vary='tint', translucent=.45), np.repeat(col, 4, 0))
if NIGHT:                                           # fireflies over the grass
    n = 260
    x, y = rng.uniform(-7, 7, n), rng.uniform(-5, 9, n)
    c = np.c_[x, y, height(x, y) + .15 + 2.2 * rng.random(n) ** 2]
    rad = .008 + .014 * rng.random(n) ** 2
    V = np.stack([c + rad[:, None] * np.array(o) for o in ((1, 0, 0), (0, 0, 1), (-1, 0, 0), (0, 0, -1))], 1).reshape(-1, 3)
    mesh('fireflies', V, np.arange(n * 4).reshape(-1, 4), mat('firefly', '#ffd873', emit=9))


# ---- the lookout ----
skin, hair = mat('skin', '#e3ae88', .65), mat('hair', '#b98a4e', .55, bump=.3, scale=30)
jacket, shirt, pants = mat('jacket', '#31517a', .8, bump=.12, scale=40), mat('shirt', '#d9d2bd', .9), mat('pants', '#6d6a63', .85, bump=.1, scale=25)
boots, strap, blanket = mat('boots', '#8a4b2d', .45), mat('strap', '#5f3520', .5), mat('blanket', '#d19a35', .85, bump=.15, scale=14)
line = mat('line', '#2a1712', 1)

E = bpy.data.objects.new('lookout', None)
S.collection.objects.link(E)
E.location = (TREE.x + .50, TREE.y - .42, tz + .02)
E.rotation_euler = (0, 0, math.radians(-20))
E.scale = (1.12,) * 3
# He sits facing +x, back against the trunk, one knee up, one leg stretched out.
hip, chest, neck = (0, 0, .13), (-.135, 0, .47), (-.17, -.005, .66)
tube('torso', [(.02, 0, .10, .125), (-.05, 0, .25, .118), (-.115, 0, .43, .142), (-.155, 0, .57, .115), (-.165, 0, .64, .055)], shirt, 8, E)
tube('jacket', [(-.085, 0, .33, .140), (-.125, 0, .45, .156), (-.160, 0, .575, .128), (-.17, 0, .615, .085)], jacket, 8, E)
tube('belt', [(.0, 0, .155, .131), (-.015, 0, .185, .131)], strap, 8, E)
tube('neck', [(-.165, 0, .60, .046), (-.15, -.01, .70, .044)], skin, 5, E)
tube('legL', [(.03, .075, .115, .098), (.30, .10, .115, .078), (.50, .11, .095, .062)], pants, 7, E)          # stretched out
tube('bootL', [(.44, .108, .10, .071), (.62, .115, .085, .066), (.82, .12, .07, .050), (.87, .12, .065, .052)], boots, 7, E)
tube('footL', [(.865, .12, .045, .045), (.885, .12, .13, .046), (.895, .115, .215, .032)], boots, 7, E)
tube('legR', [(.03, -.075, .12, .098), (.19, -.10, .27, .084), (.31, -.11, .385, .068)], pants, 7, E)         # knee up
tube('kneeR', [(.28, -.108, .365, .066), (.335, -.112, .385, .064), (.37, -.112, .33, .062)], pants, 7, E)
tube('bootR', [(.36, -.112, .345, .069), (.405, -.115, .20, .064), (.43, -.115, .06, .048)], boots, 7, E)
tube('footR', [(.415, -.115, .04, .045), (.50, -.12, .04, .044), (.585, -.125, .03, .032)], boots, 7, E)
tube('armR', [(-.175, -.135, .56, .058), (-.11, -.205, .43, .052), (-.04, -.215, .315, .046)], jacket, 7, E)  # resting on his stomach
tube('foreR', [(-.04, -.215, .315, .046), (.035, -.15, .275, .041), (.085, -.075, .27, .034)], jacket, 7, E)
tube('handR', [(.08, -.08, .272, .026), (.125, -.03, .268, .031), (.155, .0, .258, .018)], skin, 5, E)
tube('armL', [(-.175, .135, .56, .058), (-.15, .21, .40, .052), (-.08, .24, .24, .045)], jacket, 7, E)        # fallen to his side
tube('foreL', [(-.08, .24, .24, .045), (.03, .25, .13, .038), (.11, .25, .07, .030)], jacket, 7, E)
tube('handL', [(.11, .25, .065, .026), (.17, .25, .05, .028), (.21, .245, .045, .015)], skin, 5, E)

# blanket: a sheet behind his back that spreads over the ground
U, VV = np.meshgrid(np.linspace(0, 1, 60), np.linspace(-1, 1, 70), indexing='ij')
wid = .16 + .30 * U ** .8
cx = np.where(U < .6, -.265 + .10 * U, -.205 - .0 * U) + .16 * np.abs(VV) ** 2.2 * (1 - .35 * U) + np.maximum(U - .72, 0) * .5 * np.abs(VV)
cy = VV * wid
cz = np.maximum(.635 - .80 * U, .018 + .018 * np.sin(VV * 11 + U * 5)) + .006
cx = cx + .016 * np.sin(VV * 13 + 1) * U
i = np.arange(U.size).reshape(U.shape)
F = np.stack((i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]), -1).reshape(-1, 4)
o = mesh('blanket', np.stack((cx, cy, cz), -1).reshape(-1, 3), F, blanket, smooth=True)
o.parent = E
s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = .012
tube('scarf', [(-.215, -.10, .625, .030), (-.125, -.075, .635, .030), (-.085, 0, .62, .027), (-.125, .075, .635, .030), (-.215, .10, .625, .030)], blanket, 5, E)

H = bpy.data.objects.new('head', None)
S.collection.objects.link(H)
H.parent, H.location = E, (-.115, -.02, .775)
H.rotation_euler = (math.radians(13), math.radians(17), math.radians(-38))        # nodding, turned a little to us
ball('skull', (0, 0, 0), (.102, .092, .118), skin, H)
ball('jaw', (.028, 0, -.062), (.070, .062, .062), skin, H)
ball('nose', (.107, 0, -.018), (.013, .010, .017), skin, H, seg=12)
for y in (-.090, .090):
    ball('ear', (-.005, y, -.015), (.018, .010, .027), skin, H, seg=12)
for y in (-.040, .040):
    s = 1 if y > 0 else -1
    tube('lid', [(.092, y - .019 * s, -.002, .0026), (.097, y, -.009, .0036), (.084, y + .020 * s, -.004, .0026)], line, 2, H)
    tube('brow', [(.099, y - .020 * s, .022, .003), (.096, y + .002 * s, .031, .0042), (.082, y + .024 * s, .026, .0028)], hair, 2, H)
tube('mouth', [(.094, -.014, -.063, .0018), (.098, 0, -.0645, .0026), (.094, .014, -.063, .0018)], line, 2, H)

cap = ball('cap', (-.016, 0, .020), (.106, .103, .113), hair, H)
for v in cap.data.vertices:                         # open the hair around the face
    if v.co.x > .45 and v.co.z < .42:
        v.co.x = .45
random.seed(3)
def lock(a, b, c, r):
    tube('lock', [(*a, r), (*b, r * .8), (*c, .0012)], hair, 3, H)
for k in range(64):                                 # messy locks all round, flowing down from the crown
    a, t = random.uniform(.85, 2 * math.pi - .85), random.uniform(.1, 1)
    d = Vector((math.cos(a), math.sin(a), 0))
    z0 = .125 - .10 * t
    p0 = Vector((-.02, 0, 0)) + d * (.045 + .052 * t) + Vector((0, 0, z0))
    p1 = Vector((-.02, 0, 0)) + d * (.108 + .012 * random.random()) + Vector((0, 0, z0 - .06))
    p2 = p1 + d * random.uniform(-.008, .028) + Vector((0, 0, -random.uniform(.05, .095)))
    lock(p0, p1, p2, random.uniform(.017, .026))
for y in (-.072, -.050, -.026, -.004, .020, .044, .068):                            # fringe
    lock((.02, y * .5, .128), (.094, y * .95, .088), (.107 - abs(y) * .35, y * 1.15 + random.uniform(-.012, .012), .030 - random.uniform(0, .022) - abs(y) * .25), .021)


# ---- far away: the aqueduct and the village ----
stone = mat('stone', '#8a8f9c' if NIGHT else '#b9a58a', .95, haze=.62, bump=.6, scale=.15)
WY, WTOP = 330, 24
def box(name, x0, x1, y0, y1, z0, z1, m):
    v = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    return mesh(name, v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (1, 5, 7, 3), (0, 2, 6, 4)], m)
box('channel', -420, 420, WY, WY + 8, WTOP - 4, WTOP, stone)
box('ledge', -420, 420, WY - 1, WY + 9, WTOP - 5, WTOP - 4, stone)
SPAN, PIER = 22, 5
for x in range(-418, 419, SPAN):                    # piers, with a round arch between each pair
    box('pier', x, x + PIER, WY, WY + 8, -60, WTOP - 5, stone)
    rad, mid, spring = (SPAN - PIER) / 2, x + PIER + (SPAN - PIER) / 2, WTOP - 5 - (SPAN - PIER) / 2 - 1
    v, f = [], []
    for k in range(17):
        a = math.pi * k / 16
        ax, az = mid - rad * math.cos(a), spring + rad * math.sin(a)
        v += [(ax, WY, az), (ax, WY, WTOP - 5), (ax, WY + 8, az)]
        if k:
            b = 3 * k
            f += [(b - 3, b, b + 1, b - 2), (b - 3, b - 1, b + 2, b)]
    mesh('arch', v, f, stone)
if 1:
    roof, house = mat('roof', '#4f6a78', .9, haze=.75), mat('house', '#e8d9b8', .9, haze=.75)
    for _ in range(330):
        x, y = random.uniform(-230, 230), random.uniform(175, 318)
        z, w, d, h = float(height(np.array(x), np.array(y))), random.uniform(3, 6), random.uniform(3, 5), random.uniform(3, 7)
        box('house', x - w, x + w, y - d, y + d, z - 2, z + h, house)
        v = [(x - w - .5, y - d - .5, z + h), (x + w + .5, y - d - .5, z + h), (x + w + .5, y + d + .5, z + h), (x - w - .5, y + d + .5, z + h), (x - w, y, z + h + 4), (x + w, y, z + h + 4)]
        mesh('roof', v + v[:2], [(0, 1, 5, 4), (2, 3, 4, 5), (0, 4, 3, 3), (1, 2, 5, 5)][:2], roof)
    bush = mat('bush', '#54713a', .9, haze=.8, bump=.8, scale=2)
    src = ball('bush', (0, 900, -90), (1, 1, 1), bush, seg=12)
    for _ in range(420):
        y = random.uniform(45, 300); x = random.uniform(-.75, .75) * (y + 20)
        o = bpy.data.objects.new('bush', src.data)
        r = random.uniform(1.6, 4.2)
        o.location, o.scale = (x, y, float(height(np.array(x), np.array(y))) + r * .5), (r, r, r * 1.15)
        S.collection.objects.link(o)


# ---- sky and light ----
w = bpy.data.worlds.new('sky')
S.world = w
w.use_nodes = True
n, l = w.node_tree.nodes, w.node_tree.links
bg, co, sep, ramp = n['Background'], n.new('ShaderNodeTexCoord'), n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeValToRGB')
l.new(co.outputs['Generated'], sep.inputs[0])
stops = [(0, '#1c2f5e'), (.10, '#16244d'), (.35, '#0b1433'), (1, '#050a1d')] if NIGHT else [(0, '#f6cf98'), (.07, '#f3c48b'), (.20, '#cfcfb4'), (.42, '#86b4c4'), (1, '#4a86ad')]
while len(ramp.color_ramp.elements) < len(stops):
    ramp.color_ramp.elements.new(.5)
for e, (p, c) in zip(ramp.color_ramp.elements, stops):
    e.position, e.color = p, (*srgb(c), 1)
l.new(sep.outputs['Z'], ramp.inputs[0])
tex, mp, cr, mix = n.new('ShaderNodeTexNoise'), n.new('ShaderNodeMapping'), n.new('ShaderNodeValToRGB'), n.new('ShaderNodeMix')
mix.data_type = 'RGBA'
l.new(co.outputs['Generated'], mp.inputs[0]); l.new(mp.outputs[0], tex.inputs['Vector'])
if NIGHT:
    mp.inputs['Scale'].default_value = (1, 1, 1)
    tex.inputs['Scale'].default_value, tex.inputs['Detail'].default_value = 230, 1
    cr.color_ramp.elements[0].position, cr.color_ramp.elements[1].position = .735, .80
    mix.inputs['B'].default_value = (2.2, 2.8, 4, 1)
else:
    mp.inputs['Scale'].default_value = (1, 1, 3.4)
    tex.inputs['Scale'].default_value, tex.inputs['Detail'].default_value, tex.inputs['Roughness'].default_value = 3.1, 9, .58
    cr.color_ramp.elements[0].position, cr.color_ramp.elements[1].position = .50, .72
    mix.inputs['B'].default_value = (*srgb('#fff0d6'), 1)
l.new(tex.outputs[0], cr.inputs[0]); l.new(cr.outputs[0], mix.inputs['Factor'])
l.new(ramp.outputs[0], mix.inputs['A']); l.new(mix.outputs['Result'], bg.inputs[0])
bg.inputs[1].default_value = .55 if NIGHT else .9

def lamp(kind, at, energy, color, **kw):
    d = bpy.data.lights.new('lamp', kind)
    d.energy, d.color = energy, srgb(color)
    for a, b in kw.items():
        setattr(d, a, b)
    o = bpy.data.objects.new('lamp', d)
    S.collection.objects.link(o)
    o.location = at
    return o

if NIGHT:
    lamp('POINT', (TREE.x + .1, TREE.y - .9, 2.6), 170, '#bfe0ff', shadow_soft_size=.8)
    lamp('POINT', (TREE.x + 2.4, TREE.y - 1.6, 2.1), 70, '#a8ccff', shadow_soft_size=1)
    lamp('SUN', (0, 0, 9), .35, '#7f9cff', angle=.3).rotation_euler = (math.radians(40), 0, math.radians(30))
else:
    lamp('SUN', (0, 0, 9), 4.6, '#ffd39a', angle=.03).rotation_euler = (math.radians(58), 0, math.radians(58))
    lamp('AREA', (1.5, -6, 3.2), 60, '#ffe6c4', size=4).rotation_euler = (math.radians(62), 0, 0)

cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
S.collection.objects.link(cam)
S.camera = cam
cam.location, cam.rotation_euler = (0, -8.6, 1.32), (math.radians(90), 0, 0)       # level, so the aqueduct stays straight
cam.data.lens, cam.data.sensor_width, cam.data.shift_y, cam.data.clip_end = 33, 36, .085, 2000

r = S.render
try:
    r.engine = 'BLENDER_EEVEE'
except TypeError:
    r.engine = 'BLENDER_EEVEE_NEXT'
for a, b in (('taa_render_samples', 64), ('use_shadows', True), ('use_raytracing', False)):
    if hasattr(S.eevee, a):
        setattr(S.eevee, a, b)
r.resolution_x, r.resolution_y, r.resolution_percentage = 1920, 1020, round(100 * SCALE)
r.image_settings.file_format, r.filepath = 'PNG', OUT
S.view_settings.view_transform, S.view_settings.look = 'AgX', 'AgX - Medium High Contrast'
bpy.ops.render.render(write_still=True)
f = 33 / 36 * 1920
print('AQUEDUCT TOP at', round(510 + .085 * 1920 - (WTOP - 1.32) / (WY + 8.6) * f), 'px of 1020')
