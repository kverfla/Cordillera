# Measures the built model in app coordinates (scaled and offset as in body.js) and writes
# measure.json: shoulder, arm lengths, face profile, torso fronts and hand bones.
# Run: python measure.py -- human.blend
import bpy, os, json, sys
from mathutils import Vector, Matrix
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(sys.argv[sys.argv.index("--")+1]))
K = 1.08; DY = round(1.392 - 1.2611*K, 4); DZ = round(-0.0032 - 0.0208*K, 4)
rig = bpy.data.objects['Human.rig']; B = lambda n: rig.data.bones[n]
G = lambda v: [v.x*K, v.z*K + DY, -v.y*K + DZ]      # blender -> app world (gltf + offset)
R = lambda a, n=4: [round(c, n) for c in a]
dg = bpy.context.evaluated_depsgraph_get()
def pts(name, skip_helpers=True):
    o = bpy.data.objects[name]; me = o.evaluated_get(dg).to_mesh()
    hg = o.vertex_groups.get('HelperGeometry'); hi = hg.index if hg else -1
    return [G(o.matrix_world @ v.co) for v in me.vertices if not (skip_helpers and any(g.group == hi and g.weight > 0.5 for g in v.groups))]
body = pts('Human'); cloth = pts('Human.female_elegantsuit01'); eyes = pts('Human.high-poly', False)
def front(P, x, y, t=0.005):
    c = [p[2] for p in P if abs(p[0]-x) < t and abs(p[1]-y) < t]; return max(c) if c else None
out = {"offset": [0, DY, DZ], "scale": K}
for n in [b.name for b in rig.data.bones if b.name.startswith(("oris","levator","jaw","eye","head","neck","oculi","orbicularis"))]:
    out.setdefault("bones", {})[n] = R(G(B(n).head_local))
# arm
S = Vector(G(B('upperarm01.R').head_local))
E = Vector(G(B('upperarm02.R').tail_local)); Wr = Vector(G(B('wrist.R').head_local))
out["SHOULDER"] = R([-S.x, S.y, S.z]); out["UPPER_ARM"] = round((E-S).length, 4); out["FOREARM"] = round((Wr-E).length, 4)
# profile
ey = out["bones"]["eye.R"][1]; ex = abs(out["bones"]["eye.R"][0])
prof = [(round(y,4), front(body, 0, y, 0.003)) for y in [ey - 0.14 + i*0.004 for i in range(60)]]
out["profile"] = [(y, round(z,4) if z else None) for y, z in prof]
out["eyeFront"] = round(max(p[2] for p in eyes if p[0] < 0), 4)
out["earX"] = max(abs(p[0]) for p in body if abs(p[1]-ey) < 0.03 and p[2] < 0.12)
out["sides"] = {f"{x:.3f}": [(round(y,3), round(front(body, x, y) or -1, 4)) for y in [ey-0.08+i*0.01 for i in range(14)]] for x in [0.045, 0.055, 0.065]}
sy = S.y
out["torso"] = {f"{y:.3f}": [round(front(cloth, x, y, 0.008) or -1, 4) for x in (0, 0.05, 0.1, 0.13)] for y in [sy+0.06, sy, sy-0.05, sy-0.08, sy-0.15, sy-0.29, sy-0.45]}
out["thigh"] = front(cloth+body, 0.1, 0.9, 0.01)
# hand geometry in hand frame (right hand), scaled by K
W = B('wrist.R').head_local
Y = (B('finger3-1.R').head_local - W).normalized()
X = B('finger2-1.R').head_local - B('finger5-1.R').head_local; X = (X - Y*X.dot(Y)).normalized()
Z = X.cross(Y); M = Matrix((X, Y, Z))
H = lambda p: R([c*K for c in (M @ (p - W))])
hand = {}
for f in ["finger1-1","finger1-2","finger1-3","finger2-1","finger2-2","finger2-3","finger3-1","finger3-2","finger3-3","finger4-1","finger4-2","finger4-3","finger5-1","finger5-2","finger5-3"]:
    hand[f] = [H(B(f+".R").head_local), H(B(f+".R").tail_local)]
out["hand"] = hand
out["parents"] = {b.name: (b.parent.name if b.parent else None) for b in rig.data.bones if b.name.endswith(".R") and b.name.startswith(("finger","metacarpal","wrist","lowerarm","upperarm","shoulder","clavicle"))}
json.dump(out, open("measure.json", "w"), indent=1)
