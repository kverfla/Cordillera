#!/usr/bin/env python3
"""Build minifig-id/data/parts.json, the minifigure parts catalog, from
Rebrickable's free CSV downloads.

Usage:
    python3 tools/build-parts.py <folder with the .csv.gz files> [output path]

Download these from https://rebrickable.com/downloads/ (or
https://cdn.rebrickable.com/media/downloads/<name>.csv.gz) into one folder:
    parts, part_categories, inventories, inventory_parts, colors

Only parts that appear in at least one minifigure are kept: torsos, legs,
heads, headgear, hipwear, neckwear and accessories.

Output shape (compact; the app expands it):
    {
      "built": "YYYY-MM-DD",
      "source": "Rebrickable",
      "kinds": ["torso", "legs", ...],
      "colors": ["Black", "Yellow", ...],
      "images": ["https://cdn.rebrickable.com/media/parts/", ...],   # URL prefixes
      "parts": [[partNum, name, kindIdx, [colorIdx...], imagePrefixIdx, imageRest,
                 [figNum...], figCount], ...]
    }
`figNum` is the number in Rebrickable's fig-NNNNNN id (the same as in catalog.json).
"""
import csv
import datetime
import gzip
import io
import json
import os
import sys
from collections import Counter, defaultdict

MAX_FIGS = 24  # figures listed per part (the count says how many there are in all)

# Rebrickable part category -> the app's part kind
KINDS = {
    "60": "torso",       # Minifig Upper Body
    "61": "legs",        # Minifig Lower Body
    "59": "head",        # Minifig Heads
    "65": "headgear",    # Minifig Headwear (hair, hats, helmets)
    "72": "headgear",    # Minifig Headwear Accessories (visors, plumes)
    "70": "accessory",   # Minifig Hipwear
    "71": "accessory",   # Minifig Neckwear
    "27": "accessory",   # Minifig Accessories
    "73": "accessory",   # Minifig Shields, Weapons & Tools
}
KIND_ORDER = ["torso", "legs", "head", "headgear", "accessory"]


def rows(folder, name):
    with gzip.open(os.path.join(folder, f"{name}.csv.gz"), "rt", encoding="utf-8", newline="") as f:
        yield from csv.DictReader(f)


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    folder = sys.argv[1]
    out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), "..", "data", "parts.json")

    parts = {r["part_num"]: (r["name"], KINDS[r["part_cat_id"]]) for r in rows(folder, "parts") if r["part_cat_id"] in KINDS}
    colors = {r["id"]: r["name"] for r in rows(folder, "colors")}
    fig_inv = {}
    for r in rows(folder, "inventories"):
        if r["set_num"].startswith("fig-"):
            fig_inv[r["id"]] = int(r["set_num"][4:])

    part_figs = defaultdict(set)
    part_colors = defaultdict(Counter)
    part_images = defaultdict(Counter)
    for r in rows(folder, "inventory_parts"):
        fig = fig_inv.get(r["inventory_id"])
        p = r["part_num"]
        if fig is None or p not in parts or r["is_spare"] == "True":
            continue
        part_figs[p].add(fig)
        part_colors[p][r["color_id"]] += 1
        if r["img_url"]:
            part_images[p][r["img_url"]] += 1

    color_names, color_index = [], {}
    prefixes, prefix_index = [], {}

    def idx(table, index, value):
        if value not in index:
            index[value] = len(table)
            table.append(value)
        return index[value]

    out_parts = []
    for p, figs in part_figs.items():
        name, kind = parts[p]
        cols = [idx(color_names, color_index, colors.get(c, c)) for c, _ in part_colors[p].most_common(3)]
        img = part_images[p].most_common(1)[0][0] if part_images[p] else ""
        cut = img.rfind("/", 0, img.rfind("/")) + 1 if img else 0  # keep "<color>/<file>" as the rest
        pre, rest = (img[:cut], img[cut:]) if img else ("", "")
        listed = sorted(figs, reverse=True)[:MAX_FIGS]  # newest figure numbers first
        out_parts.append([p, name, KIND_ORDER.index(kind), cols, idx(prefixes, prefix_index, pre), rest, listed, len(figs)])

    out_parts.sort(key=lambda r: (r[2], -r[7], r[0]))
    data = {
        "built": datetime.date.today().isoformat(),
        "source": "Rebrickable",
        "kinds": KIND_ORDER,
        "colors": color_names,
        "images": prefixes,
        "parts": out_parts,
    }
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    raw = os.path.getsize(out)
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode="wb") as g:
        g.write(open(out, "rb").read())
    by_kind = Counter(KIND_ORDER[r[2]] for r in out_parts)
    print(f"{len(out_parts)} parts {dict(by_kind)}, {len(prefixes)} image prefixes -> {out} "
          f"({raw/1e6:.2f} MB, {len(buf.getvalue())/1e3:.0f} KB gzipped)")


if __name__ == "__main__":
    main()
