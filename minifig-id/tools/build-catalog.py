#!/usr/bin/env python3
"""Build minifig-id/data/catalog.json from Rebrickable's free CSV downloads.

Usage:
    python3 tools/build-catalog.py <folder with the .csv.gz files> [output path]

Download these from https://rebrickable.com/downloads/ (or
https://cdn.rebrickable.com/media/downloads/<name>.csv.gz) into one folder:
    minifigs, sets, themes, inventories, inventory_minifigs

Output shape (kept compact; the app expands it):
    {
      "built": "YYYY-MM-DD",
      "source": "Rebrickable",
      "themes": ["Star Wars", "Star Wars › Episode IV-VI", ...],
      "figs": [[num, name, parts, firstYear, lastYear, [themeIdx...], [setNum...]], ...]
    }
`num` is the number in Rebrickable's fig-NNNNNN id; its picture is
https://cdn.rebrickable.com/media/sets/fig-NNNNNN.jpg.
"""
import csv
import datetime
import gzip
import io
import json
import os
import sys
from collections import Counter, defaultdict

MAX_SETS = 4
MAX_THEMES = 3


def rows(folder, name):
    with gzip.open(os.path.join(folder, f"{name}.csv.gz"), "rt", encoding="utf-8", newline="") as f:
        yield from csv.DictReader(f)


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    folder = sys.argv[1]
    out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), "..", "data", "catalog.json")

    themes = {r["id"]: (r["name"], r["parent_id"]) for r in rows(folder, "themes")}

    def theme_path(tid):
        parts = []
        seen = set()
        while tid and tid in themes and tid not in seen:
            seen.add(tid)
            name, parent = themes[tid]
            parts.append(name)
            tid = parent
        return " › ".join(reversed(parts))

    sets = {r["set_num"]: (int(r["year"] or 0), r["theme_id"]) for r in rows(folder, "sets")}
    inv_set = {r["id"]: r["set_num"] for r in rows(folder, "inventories")}

    fig_sets = defaultdict(set)
    for r in rows(folder, "inventory_minifigs"):
        s = inv_set.get(r["inventory_id"])
        if s and s in sets:
            fig_sets[r["fig_num"]].add(s)

    theme_names = []
    theme_index = {}

    def theme_idx(path):
        if path not in theme_index:
            theme_index[path] = len(theme_names)
            theme_names.append(path)
        return theme_index[path]

    figs = []
    for r in rows(folder, "minifigs"):
        fig_num = r["fig_num"]
        if not fig_num.startswith("fig-"):
            continue
        in_sets = sorted(fig_sets.get(fig_num, ()), key=lambda s: (sets[s][0], s))
        years = [sets[s][0] for s in in_sets if sets[s][0]]
        theme_counts = Counter(theme_path(sets[s][1]) for s in in_sets)
        top_themes = [theme_idx(t) for t, _ in theme_counts.most_common(MAX_THEMES) if t]
        # Prefer real sets over polybags/promos with odd numbers when listing a few.
        listed = [s for s in in_sets if s[:1].isdigit()][:MAX_SETS] or in_sets[:MAX_SETS]
        figs.append([
            int(fig_num[4:]),
            r["name"],
            int(r["num_parts"] or 0),
            min(years) if years else 0,
            max(years) if years else 0,
            top_themes,
            listed,
        ])

    figs.sort(key=lambda f: f[0])
    data = {
        "built": datetime.date.today().isoformat(),
        "source": "Rebrickable",
        "themes": theme_names,
        "figs": figs,
    }
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    raw = os.path.getsize(out)
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode="wb") as g:
        g.write(open(out, "rb").read())
    print(f"{len(figs)} figures, {len(theme_names)} themes -> {out} ({raw/1e6:.2f} MB, {len(buf.getvalue())/1e3:.0f} KB gzipped)")


if __name__ == "__main__":
    main()
