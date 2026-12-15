# Builds the signer in Blender with MPFB and saves it as a .blend. See README.md.
# Run: python build.py [-- '{"out": "human.blend"}']
import bpy, sys, os, addon_utils, importlib, json
addon_utils.enable("bl_ext.user_default.mpfb", default_set=True)
P = "bl_ext.user_default.mpfb"
HumanService = importlib.import_module(P+".services.humanservice").HumanService
cfg = json.loads(sys.argv[sys.argv.index("--")+1]) if "--" in sys.argv else {}
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
info = HumanService._create_default_human_info_dict()
info["phenotype"].update({"gender":0.0,"age":0.5,"muscle":0.5,"weight":0.45,"height":0.45,"proportions":0.75,"cupsize":0.45,"firmness":0.6,
   "race":cfg.get("race",{"african":0.45,"caucasian":0.4,"asian":0.15})})
info["rig"]="default"
info["eyes"]="high-poly/high-poly.mhclo"
info["eyebrows"]=cfg.get("brows","eyebrow005/eyebrow005.mhclo")
info["eyelashes"]="eyelashes02/eyelashes02.mhclo"
info["hair"]=cfg.get("hair","ponytail01/ponytail01.mhclo")
info["clothes"]=cfg.get("clothes",["female_elegantsuit01/female_elegantsuit01.mhclo"])
info["skin_mhmat"]=cfg.get("skin","medium_female/medium_female.mhmat")
info["skin_material_type"]="MAKESKIN"
info["eyes_material_type"]="MAKESKIN"
s = HumanService.get_default_deserialization_settings(); s["subdiv_levels"]=0
body = HumanService.deserialize_from_dict(info, s)
print("OBJECTS", [(o.name,o.type,len(o.data.vertices) if o.type=='MESH' else '') for o in bpy.data.objects])
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(cfg.get("out","human.blend")))
