"""Past the edge: an original wanderer on a cliff above a sea of clouds.
blender -b -P edge.py -- back|front out.png [scale]
blender -b -P edge.py -- both past-the-edge.blend   (saves the whole scene to open and edit)
back = sky, sun and clouds. front = cliff and wanderer on a see-through background.
"""
import bpy, math, random, sys
import numpy as np
from mathutils import Vector, noise
a = sys.argv[sys.argv.index('--') + 1:]
LAYER, OUT, SCALE = a[0], a[1], float(a[2]) if len(a) > 2 else 1
random.seed(11); rng = np.random.default_rng(11)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene

def lin(h): return tuple(((int(h[i:i+2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (1, 3, 5))

def mat(name, color, rough=.9, bump=0, scale=8, fade=None, glow=0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b, out = n['Principled BSDF'], n['Material Output']
    b.inputs['Base Color'].default_value = (*lin(color), 1); b.inputs['Roughness'].default_value = rough
    if bump:
        t, p = n.new('ShaderNodeTexNoise'), n.new('ShaderNodeBump')
        t.inputs['Scale'].default_value, t.inputs['Detail'].default_value, p.inputs['Strength'].default_value = scale, 9, bump
        l.new(t.outputs[0], p.inputs['Height']); l.new(p.outputs[0], b.inputs['Normal'])
    last = b.outputs[0]
    if fade:
        c, r, e, x = n.new('ShaderNodeCameraData'), n.new('ShaderNodeMapRange'), n.new('ShaderNodeEmission'), n.new('ShaderNodeMixShader')
        r.inputs['From Min'].default_value, r.inputs['From Max'].default_value = fade[1], fade[2]
        e.inputs[0].default_value = (*lin(fade[0]), 1)
        l.new(c.outputs['View Distance'], r.inputs['Value']); l.new(r.outputs[0], x.inputs[0]); l.new(last, x.inputs[1]); l.new(e.outputs[0], x.inputs[2]); last = x.outputs[0]
    if glow:
        e = n.new('ShaderNodeEmission'); e.inputs[0].default_value, e.inputs[1].default_value = (*lin(color), 1), glow; last = e.outputs[0]
    l.new(last, out.inputs[0]); return m

def mesh(name, v, f, m, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, p)) for p in v], [], [tuple(map(int, q)) for q in f]); me.update()
    for p in me.polygons: p.use_smooth = smooth
    o = bpy.data.objects.new(name, me); me.materials.append(m); S.collection.objects.link(o); return o

def grid(fn, nu, nv, m, name='sheet', thick=0):
    v = [fn(i / (nu - 1), j / (nv - 1)) for i in range(nu) for j in range(nv)]
    f = [(i*nv+j, (i+1)*nv+j, (i+1)*nv+j+1, i*nv+j+1) for i in range(nu-1) for j in range(nv-1)]
    o = mesh(name, v, f, m)
    if thick: o.modifiers.new('t', 'SOLIDIFY').thickness = thick
    return o

def tube(pts, m, res=6):
    c = bpy.data.curves.new('t', 'CURVE'); c.dimensions, c.bevel_depth, c.bevel_resolution, c.use_fill_caps = '3D', 1, res, True
    s = c.splines.new('BEZIER'); s.bezier_points.add(len(pts) - 1)
    for p, q in zip(s.bezier_points, pts): p.co, p.radius, p.handle_left_type, p.handle_right_type = q[:3], q[3], 'AUTO', 'AUTO'
    o = bpy.data.objects.new('t', c); c.materials.append(m); S.collection.objects.link(o); return o

SUN = Vector((13, 190, 17))          # centre of the disc
def lamp(kind, at, to, energy, color, **k):
    d = bpy.data.lights.new('l', kind); d.energy, d.color = energy, lin(color)
    for q, w in k.items(): setattr(d, q, w)
    o = bpy.data.objects.new('l', d); S.collection.objects.link(o); o.location = at
    o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler(); return o

if LAYER != 'front':
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; n, l = w.node_tree.nodes, w.node_tree.links
    co, sp, rp = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeValToRGB')
    stops = [(0, '#ff9a52'), (.05, '#f4703a'), (.14, '#b63a2e'), (.27, '#5a2336'), (.45, '#221a33'), (1, '#0c1020')]
    while len(rp.color_ramp.elements) < len(stops): rp.color_ramp.elements.new(.5)
    for e, (p, c) in zip(rp.color_ramp.elements, stops): e.position, e.color = p, (*lin(c), 1)
    tx, mp, mr, mx = n.new('ShaderNodeTexNoise'), n.new('ShaderNodeMapping'), n.new('ShaderNodeMapRange'), n.new('ShaderNodeMix')
    mp.inputs['Scale'].default_value = (1.1, 1, 8); tx.inputs['Scale'].default_value, tx.inputs['Detail'].default_value = 3, 10
    mr.inputs['From Min'].default_value, mr.inputs['From Max'].default_value, mr.inputs['To Max'].default_value = .52, .74, .75
    mx.data_type = 'RGBA'; mx.inputs['B'].default_value = (*lin('#ff8a55'), 1)
    l.new(co.outputs['Generated'], sp.inputs[0]); l.new(sp.outputs['Z'], rp.inputs[0]); l.new(co.outputs['Generated'], mp.inputs[0]); l.new(mp.outputs[0], tx.inputs['Vector'])
    l.new(tx.outputs[0], mr.inputs['Value']); l.new(mr.outputs[0], mx.inputs['Factor']); l.new(rp.outputs[0], mx.inputs['A']); l.new(mx.outputs['Result'], n['Background'].inputs[0])
    bpy.ops.mesh.primitive_circle_add(vertices=256, radius=32, fill_type='NGON', location=SUN, rotation=(math.pi/2, 0, 0))
    bpy.context.object.data.materials.append(mat('sun', '#ffb95e', glow=1.7))
    # a rolling sea of clouds, puffier and darker toward us
    cloud = mat('cloud', '#e0a49a', 1, fade=('#f58a4e', 45, 190), bump=.12, scale=.6)
    xs, ys = np.linspace(-1, 1, 520), np.geomspace(9, 260, 420)
    v = []
    for y in ys:
        for x in xs:
            X = x * (y * .75 + 14); p = Vector((X * .09, y * .075, 0))
            p += Vector((noise.noise(p * 1.5), noise.noise(p * 1.5 + Vector((5, 5, 5))), 0)) * .35
            big = noise.noise(p * .8 + Vector((2, 7, 0)))
            h = sum(min(1, abs(noise.noise(p * 2.1 ** k * 1.6 + Vector((k * 9, 0, 3)))) * 2.2) ** .6 * .5 ** k for k in range(5))
            v.append((X, y, -12 + 3.2 * h + 5 * big))
    nv = len(xs)
    mesh('sea', v, [(i*nv+j, i*nv+j+1, (i+1)*nv+j+1, (i+1)*nv+j) for i in range(len(ys)-1) for j in range(nv-1)], cloud)
    peak = mat('peak', '#3a1f33', 1, fade=('#e56f45', 60, 260))
    for px, py, h, r in ((-52, 150, 22, 20), (-34, 120, 12, 13), (-70, 130, 15, 20), (62, 165, 17, 18), (80, 140, 24, 20)):
        def f(u, t, px=px, py=py, h=h, r=r):
            an, d = t * 2 * math.pi, u
            x, y = math.cos(an) * r * d, math.sin(an) * r * d
            q = Vector((x + px, y, px)) * .11
            crag = sum((1 - 2 * abs(noise.noise(q * 2 ** k))) * .52 ** k for k in range(6))
            return (px + x * 1.5, py + y, -14 + (h + 14) * ((1 - d) ** 1.1 * (.62 + .30 * crag)) + 1.2 * crag * (1 - d))
        grid(f, 130, 260, peak, 'peak')
    lamp('SUN', (13, 190, 30), (0, 0, -6), 5, '#ffb27a', angle=.08); lamp('SUN', (-20, -30, 60), (0, 40, 0), .5, '#7a78c8', angle=.5)
if LAYER == 'front':
    S.render.film_transparent = True
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (*lin('#3a2c4c'), 1); w.node_tree.nodes['Background'].inputs[1].default_value = .35
if LAYER != 'back':
    rock = mat('rock', '#3b2c33', .95, bump=1, scale=3.2)
    # the cliff: a ledge running right, rising to a broken point under the wanderer
    def cliff(u, t):
        x = -1.1 + u * 14; y = -5.2 + t * 6.2
        tip = 1 / (1 + math.exp(-(x + .15 - .25 * abs(y) ** 1.3) * 5))
        z = .10 * noise.noise(Vector((x * 1.1, y * 1.1, 2))) + .05 * noise.noise(Vector((x * 4, y * 4, 5))) - .03 * max(0, x - 2) ** 1.2
        edge = max(0, y - .35 - .25 * noise.noise(Vector((x * 1.6, 0, 8))))
        return (x, y, z - (1 - tip) * 5 - edge * 4)
    grid(cliff, 300, 200, rock, 'cliff')
    for _ in range(46):
        x, y, s = random.uniform(.2, 8), random.uniform(-3, .1), random.uniform(.03, .10)
        if x < .25 * abs(y) ** 1.3 + .75: continue
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=s, location=(x, y, .02 - .03 * max(0, x - 2) ** 1.2)); o = bpy.context.object; o.scale = (1, .8, .6); o.data.materials.append(rock)
        for q in o.data.vertices: q.co *= 1 + .35 * noise.noise(q.co * 9 + Vector((x, y, 0)))
    gr = mat('grass', '#6b4a35', .9)
    for _ in range(1500):
        x = random.uniform(.1, 9) ; y = random.uniform(-3.4, .2); h = random.uniform(.05, .22)
        z = -.03 * max(0, x - 2) ** 1.2
        if x < .25 * abs(y) ** 1.3 + .6 or noise.noise(Vector((x * 1.5, y * 1.5, 4))) < .05: continue
        mesh('g', [(x - .006, y, z - .05), (x + .006, y, z - .05), (x - h * random.uniform(.5, 1), y, z + h)], [(0, 1, 2)], gr)
    # ---- the wanderer, seen from behind. Wind blows from right to left.
    coat, dark, hair, scarf, metal = mat('coat', '#27384a', .8, .25, 30), mat('dark', '#1b1a20', .7), mat('hair', '#59657a', .6), mat('scarf', '#d9542f', .8, .2, 40), mat('metal', '#c8a25a', .3)
    X0 = .95
    tube([(X0-.13, 0, .06, .075), (X0-.125, .01, .32, .068), (X0-.10, 0, .60, .085), (X0-.07, 0, .95, .105)], dark)
    tube([(X0+.17, -.04, .06, .075), (X0+.155, -.02, .32, .068), (X0+.12, 0, .60, .085), (X0+.07, 0, .95, .105)], dark)
    for s, y in ((-.13, 0), (.17, -.04)): tube([(X0+s, y-.05, .05, .062), (X0+s*1.1, y+.12, .045, .055)], dark)
    tube([(X0, 0, .88, .145), (X0, 0, 1.08, .135), (X0, .01, 1.28, .172), (X0, .01, 1.40, .170), (X0, .01, 1.49, .095)], coat, 8)
    tube([(X0, .01, 1.46, .062), (X0, .02, 1.60, .055)], dark)
    tube([(X0-.06, .01, 1.445, .075), (X0-.185, .01, 1.385, .080), (X0-.235, 0, 1.18, .064), (X0-.245, .05, .95, .054), (X0-.25, .08, .80, .036)], coat)      # arms
    tube([(X0+.06, .01, 1.445, .075), (X0+.185, .01, 1.385, .080), (X0+.255, 0, 1.20, .064), (X0+.30, .05, .97, .052), (X0+.29, .08, .80, .036)], coat)
    for s in (-.25, .29): tube([(X0+s, .08, .80, .036), (X0+s, .1, .72, .032), (X0+s+.01, .1, .67, .018)], dark)
    def tail(side):                                                                  # long split coat, torn hem
        def f(u, t):
            an = (math.pi * (.02 + .98 * t)) * (1 if side else 1)
            half = t * .5 + (.5 if side else 0)
            th = math.pi * (1 - half)                                                # sweep round the back
            r = .15 + .20 * u ** 1.1
            x = math.cos(th) * r * 1.05; y = -math.sin(th) * r * .85
            blow = u ** 1.7 * (.62 if not side else .34)
            hem = 1 + .10 * noise.noise(Vector((t * 9, side * 5, 1))) + (.07 if int(t * 13) % 3 == 0 else 0)
            wave = .055 * u * math.sin(t * 15 + u * 5 + side)
            return (X0 + x - blow + wave, y - .10 * u + wave * .8, 1.12 - .86 * u * hem + blow * (.42 if not side else .18))
        return f
    for s in (0, 1): grid(tail(s), 50, 70, coat, 'tail', .012)
    tube([(X0-.135, -.03, 1.08, .022), (X0, -.15, 1.07, .022), (X0+.135, -.03, 1.08, .022)], dark)                             # belt and slung satchel strap
    tube([(X0+.15, -.07, 1.47, .016), (X0, -.185, 1.28, .016), (X0-.145, -.08, 1.06, .016)], scarf)
    def ribbon(off, length, lift, wdt):                                             # scarf ends streaming in the wind
        def f(u, t):
            x = X0 - .04 - length * u; z = 1.52 + off + lift * u + .13 * u * math.sin(u * 8 + off * 20)
            return (x, -.10 - .10 * math.sin(u * 7 + off * 9), z + (t - .5) * wdt * (1 + .5 * u) + (.05 * noise.noise(Vector((t * 8, off, 0))) if u > .97 else 0))
        return f
    grid(ribbon(0, 1.45, .28, .13), 90, 10, scarf, 'r', .008); grid(ribbon(-.06, 1.0, .02, .10), 80, 10, scarf, 'r', .008)
    tube([(X0-.10, -.01, 1.50, .05), (X0-.03, -.085, 1.53, .055), (X0+.06, -.07, 1.52, .052), (X0+.10, .01, 1.50, .05), (X0, .09, 1.5, .05), (X0-.10, -.01, 1.50, .05)], scarf)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=40, ring_count=24, location=(X0-.005, .015, 1.70)); h = bpy.context.object; h.scale = (.108, .122, .132); h.data.materials.append(hair); bpy.ops.object.shade_smooth()
    for k in range(120):                                                             # wind-torn hair, swept left
        th, ph = random.uniform(0, 2*math.pi), random.uniform(.05, 1.75)
        d = Vector((math.sin(ph)*math.cos(th), math.sin(ph)*math.sin(th), math.cos(ph)))
        p = Vector((X0-.005, .015, 1.70)) + Vector((d.x*.098, d.y*.11, d.z*.12)); L = random.uniform(.05, .12)
        q = p + d * .035 + Vector((-L * .35, -.01, .0)); e = q + Vector((-L * .8, random.uniform(-.03, .03), random.uniform(-.09, .02)))
        tube([(*p, .020), (*q, .015), (*e, .001)], hair, 2)
    lamp('SUN', (13, 190, 30), (0, 0, 1), 16, '#ffa563', angle=.05)
    lamp('AREA', (4.2, 2.2, 2.6), (X0, 0, 1.1), 420, '#ff8a4a', size=1.6); lamp('AREA', (-2.6, 2.0, 2.2), (X0, 0, 1.2), 260, '#ffb27a', size=1.4)
    lamp('AREA', (-2, -5, 3), (X0, 0, 1), 150, '#6f7fd0', size=4)

cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); S.collection.objects.link(cam); S.camera = cam
cam.location, cam.rotation_euler = (0, -8.0, 1.0), (math.radians(92.5), 0, 0)
cam.data.lens, cam.data.clip_end, cam.data.shift_y = 42, 3000, -.01
r = S.render
try: r.engine = 'BLENDER_EEVEE'
except TypeError: r.engine = 'BLENDER_EEVEE_NEXT'
S.eevee.taa_render_samples = 64
r.resolution_x, r.resolution_y, r.resolution_percentage = 1920, 1020, round(100 * SCALE)
r.image_settings.file_format, r.image_settings.color_mode, r.filepath = 'PNG', 'RGBA', OUT
S.view_settings.view_transform = 'AgX'; S.view_settings.look = 'AgX - High Contrast'
bpy.context.view_layer.update()
from bpy_extras.object_utils import world_to_camera_view as wc
c = wc(S, cam, SUN); e = wc(S, cam, SUN + Vector((32, 0, 0))); print('SUN', round(c.x*1920), round((1-c.y)*1020), 'radius', round((e.x-c.x)*1920))
if LAYER == 'both':
    import os
    r.filepath = '//past-the-edge.png'
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(OUT))
else:
    bpy.ops.render.render(write_still=True)
