# The signer model

`signer.glb` is a rigged female character made with [MakeHuman](http://www.makehumancommunity.org)'s
Blender add-on **MPFB**, from MakeHuman's free system assets:

- body: female, about 25, average build; skin is an even blend of the young dark- and light-skinned
  female textures;
- default MakeHuman rig (163 bones: three per finger plus a metacarpal, and face bones for brows,
  lids, eyes and jaw);
- ponytail01 hair, eyebrow005 (recoloured dark brown), eyelashes02, high-poly eyes;
- female_elegantsuit01, recoloured in the app to a plain dark navy (signers wear plain, dark tops so
  the hands stand out).

**License.** MPFB's code is GPL, but the characters it makes and MakeHuman's system assets are CC0,
so the model can be shipped in a public web app. See MPFB's `LICENSE.ASSETS.md`.

## Rebuilding it

The scripts in `build/` run Blender headless as a Python module, no Blender window needed.

1. `pip install bpy` (Blender as a Python module; match its Python version).
2. Get MPFB from <https://github.com/makehumancommunity/mpfb2> and link `src/mpfb` into Blender's
   extensions folder as `extensions/user_default/mpfb` (for Blender 5.3 on Linux:
   `~/.config/blender/5.3/extensions/user_default/mpfb`).
3. Download the MakeHuman system asset pack (`makehuman_system_assets_cc0.zip`, linked from
   <http://static.makehumancommunity.org/assets/assetpacks.html>) and unzip it into MPFB's user
   data folder (`~/.config/blender/5.3/extensions/.user/user_default/mpfb/data`).
4. `python build/prep_assets.py <that data folder>`: makes the medium skin and recolours the brows.
5. `python build/build.py`: builds the character and saves `human.blend`.
6. `python build/export.py`: writes `signer.glb` (about 1.7 MB, WebP textures).
7. `python build/measure.py -- human.blend`: writes `measure.json`.

If anything about the body changed, copy the new numbers from `measure.json` into the app.

- `body.js`: the shoulder, the arm lengths and the face and body landmarks.
- `hands.js`: the knuckles, finger bone lengths and thumb.

Signs aim at those numbers, so a stale value puts a hand beside the chin instead of on it.
