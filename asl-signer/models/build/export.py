# Exports the .blend from build.py as a web-sized GLB. See README.md.
# Run: python export.py [-- '{"blend": "human.blend", "out": "signer.glb"}']
import bpy, sys, os, json
cfg = json.loads(sys.argv[sys.argv.index("--")+1]) if "--" in sys.argv else {}
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(cfg.get("blend","human.blend")))
TEX = cfg.get("tex", 1024)
meshes = [o for o in bpy.data.objects if o.type=='MESH']
for o in meshes:
    bpy.context.view_layer.objects.active = o
    for s in bpy.context.selected_objects: s.select_set(False)
    o.select_set(True)
    if o.data.shape_keys:
        bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    for m in list(o.modifiers):
        if m.type in ('MASK',):
            try: bpy.ops.object.modifier_apply(modifier=m.name)
            except Exception as e: print("mask fail", o.name, e)
        elif m.type in ('SUBSURF',):
            o.modifiers.remove(m)
    print("MESH", o.name, len(o.data.vertices), len(o.data.polygons), [m.type for m in o.modifiers], [ms.material.name for ms in o.material_slots if ms.material])
# shrink textures
# The outfit is recoloured in the app: drop its diffuse and AO images, keep the normal map.
for mat in bpy.data.materials:
    if mat.node_tree and 'suit' in mat.name:
        for n in list(mat.node_tree.nodes):
            if n.type == 'TEX_IMAGE' and n.image and ('diffuse' in n.image.name or '_ao' in n.image.name):
                mat.node_tree.nodes.remove(n)
def target(name):
    if 'female_diffuse' in name: return 2048
    if 'eyebrow' in name or 'eyelash' in name: return 256
    if 'eye' in name: return 512
    return 1024
for img in bpy.data.images:
    t = target(img.name)
    if img.size[0] > t:
        img.scale(t, int(t*img.size[1]/img.size[0]))
    print("IMG", img.name, tuple(img.size))
bpy.ops.export_scene.gltf(filepath=os.path.abspath(cfg.get("out","signer.glb")), export_format='GLB',
    export_skins=True, export_morph=False, export_animations=False, export_yup=True,
    export_image_format='WEBP', export_image_quality=82, export_apply=False)
print("SIZE", os.path.getsize(cfg.get("out","signer.glb")))
