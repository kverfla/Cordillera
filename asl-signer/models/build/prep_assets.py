# Prepares two custom assets in MPFB's user data folder, after the MakeHuman system asset pack
# has been unpacked there:
#  - skins/medium_female: an even blend of the young dark- and light-skinned female textures
#    (both share MakeHuman's UV layout), for a medium skin tone;
#  - eyebrow005 recoloured dark brown (the texture's colour is otherwise near black).
# Run: python prep_assets.py <MPFB user data dir>
import sys, os
from PIL import Image

data = sys.argv[1]
skins = os.path.join(data, "skins")
dark = Image.open(os.path.join(skins, "young_african_female", "young_darkskinned_female_diffuse.png")).convert("RGB")
light = Image.open(os.path.join(skins, "young_caucasian_female", "young_lightskinned_female_diffuse.png")).convert("RGB")
os.makedirs(os.path.join(skins, "medium_female"), exist_ok=True)
Image.blend(dark, light.resize(dark.size), 0.5).save(os.path.join(skins, "medium_female", "medium_female_diffuse.png"))
src = open(os.path.join(skins, "young_african_female", "young_african_female.mhmat")).read()
src = src.replace("young_darkskinned_female_diffuse", "medium_female_diffuse").replace("name young_african_female", "name medium_female")
open(os.path.join(skins, "medium_female", "medium_female.mhmat"), "w").write(src)

brow = os.path.join(data, "eyebrows", "eyebrow005", "eyebrow005.png")
im = Image.open(brow).convert("RGBA")
alpha = im.split()[3]
Image.merge("RGBA", [Image.new("L", im.size, c) for c in (62, 44, 33)] + [alpha]).save(brow)
print("ok")
