"""Step 2: split the hands into train, validation and test sets.

Neighbouring photos are often near-identical video frames, so they are kept
together in blocks and a block never sits in two sets. Every version folder
appears in all three sets.

Outputs
  data/processed/manifest_split.csv     the manifest with a split column
  reports/step2/dataset_lineage.json    record of the sources, classes and counts
  reports/step2/dataset_lineage.md      the same record as tables

Run:   python step2_split_dataset.py
"""
from __future__ import annotations

import argparse
import datetime as dt

import numpy as np
import pandas as pd
from sklearn.model_selection import StratifiedGroupKFold

from common import cfg_path, class_names, load_config, report_dir, save_json

# Description of each class for the lineage report
SUBSTITUTION_NOTES = {
    "thumbs_up": "Thumb raised, other fingers closed.",
    "thumbs_down": "Thumb pointing down, other fingers closed.",
    "fist": "Closed fist.",
    "palm": "Open palm, fingers spread. Sent to the kiosk as open_palm.",
    "one": "Index finger raised (number 1).",
    "two": "Index and middle finger raised (number 2). Sent to the kiosk as peace.",
    "three": "Number 3: three fingers raised, plus three_v5 where the thumb and index finger touch and the other three fingers are raised.",
    "four": "Four fingers raised (number 4). four_v3 removed during data cleaning: 50x50 px near-identical frames from one dim room.",
    "no_gesture": "Relaxed hand that is not a command. Reject class, never triggers an action.",
}


def grouped_holdout(df, frac, seed):
    """Pick about `frac` of the rows, keeping each person in one set (only for data with person IDs)."""
    n_splits = max(2, int(round(1.0 / frac)))
    sgkf = StratifiedGroupKFold(n_splits=n_splits, shuffle=True, random_state=seed)
    _, hold = next(sgkf.split(df, df["label"], groups=df["user_id"]))
    mask = np.zeros(len(df), bool)
    mask[hold] = True
    return mask


def block_ids(df, block_size, min_blocks):
    """Give every run of neighbouring files in a version folder one block name.

    Small version folders use smaller blocks, so they can still reach all three sets.
    Returns (block names, block sizes).
    """
    # Pad the numbers so img2 sorts before img10
    natural = df["image_path"].astype(str).str.replace(r"\d+", lambda m: m.group(0).zfill(10), regex=True)
    order = df.assign(_k=natural).sort_values(["source", "_k"]).groupby("source").cumcount()
    n_per_source = df.groupby("source")["source"].transform("size")
    size = np.minimum(block_size, np.maximum(1, n_per_source // min_blocks))
    return df["source"].astype(str) + "#" + (order // size).astype(int).astype(str), size


def split_per_version(df, test_frac, val_frac, seed):
    """Split each version folder on its own: shuffle its blocks and share them out to the three sets."""
    rng = np.random.default_rng(seed)
    split = pd.Series("train", index=df.index, dtype=object)
    for source, part in df.groupby("source", sort=True):
        sizes = part.groupby("user_id").size()
        blocks = list(sizes.index)
        rng.shuffle(blocks)
        n = int(sizes.sum())
        if len(blocks) < 3:
            raise SystemExit(f"{source} has only {len(blocks)} block(s); it cannot be split three ways.")
        # Fill test, then validation; the blocks left over are train
        chosen = {"test": [], "val": []}
        i = 0
        for name, frac in (("test", test_frac), ("val", val_frac)):
            target, got = frac * n, 0
            while i < len(blocks) - 1 and (not chosen[name] or got + sizes[blocks[i]] / 2 <= target):
                chosen[name].append(blocks[i])
                got += int(sizes[blocks[i]])
                i += 1
        for name, ids in chosen.items():
            split[part.index[part["user_id"].isin(ids)]] = name
    return split


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default="config.yaml")
    args = ap.parse_args()
    cfg = load_config(args.config)
    proc = cfg_path(cfg, "processed_dir")
    df = pd.read_csv(proc / "manifest.csv")
    df["user_id"] = df["user_id"].astype(str)
    s = cfg["split"]
    user_known = bool(df["user_known"].all())

    # Split folders made before step 1, if any (astype(object) is needed by pandas 3.1+)
    presplit = df.get("presplit", pd.Series("", index=df.index)).astype(object).fillna("").astype(str)
    in_split = presplit != ""
    if in_split.any() and not in_split.all():
        raise SystemExit("Some images are inside train/validation/test folders and some are not. "
                         "Put every image in a split folder, or none of them.")
    if in_split.all() and {"train", "val", "test"} <= set(presplit):
        # Already split into folders: keep it
        df["split"] = presplit
        split_method = "kept the train / validation / test folders made before step 1"
    else:
        if in_split.all():
            print(f"Only {sorted(set(presplit))} folders hold images, so step 2 makes the train / val / test split.")
        if user_known:                                # person IDs: split by person
            split_method = "StratifiedGroupKFold hold-out, grouped by user_id"
            test_mask = grouped_holdout(df, s["test"], cfg["seed"])
            rest = df[~test_mask].reset_index()
            val_mask_rest = grouped_holdout(rest, s["val"] / (1 - s["test"]), cfg["seed"] + 1)
            df["split"] = "train"
            df.loc[test_mask, "split"] = "test"
            df.loc[rest.loc[val_mask_rest, "index"].to_numpy(), "split"] = "val"
        else:                                         # no person IDs (our dataset): split by blocks of files
            b = int(s.get("block_size") or 1)
            min_blocks = int(s.get("min_blocks_per_version") or 7)
            df["user_id"], size = block_ids(df, b, min_blocks)
            small = sorted(df.loc[size < b, "source"].unique())
            split_method = (f"Per-version grouped split: each version folder is split on its own into blocks of {b} "
                            "consecutive files"
                            + (f" (smaller blocks for {', '.join(small)}, so they can still be split three ways)" if small else "")
                            + ". Blocks are dealt out to train, validation and test in the target proportions, with at least "
                            "one block of every version in each split. The same people can appear in train and test, so the "
                            "test score is optimistic for new users; the live user test covers that")
            df["split"] = split_per_version(df, s["test"], s["val"], cfg["seed"])

    # Stop if a block or person ended up in two sets
    users = {k: set(df.loc[df["split"] == k, "user_id"]) for k in ("train", "val", "test")}
    overlap = {f"{a}&{b}": len(users[a] & users[b]) for a, b in (("train", "val"), ("train", "test"), ("val", "test"))}
    if any(overlap.values()) and split_method.startswith(("StratifiedGroupKFold", "Per-version")):
        raise SystemExit(f"User overlap between splits: {overlap}")
    df.to_csv(proc / "manifest_split.csv", index=False)

    # Count the hands per class, source and version
    classes = class_names(cfg)
    counts = (df.pivot_table(index="label", columns="split", values="sample_id", aggfunc="count", fill_value=0)
              .reindex(index=classes, columns=["train", "val", "test"], fill_value=0))
    counts["total"] = counts.sum(axis=1)
    src_counts = df.groupby(["label", "source_label"]).size().rename("n").reset_index()
    version_counts = (df.pivot_table(index="source", columns="split", values="sample_id", aggfunc="count", fill_value=0)
                      .reindex(columns=["train", "val", "test"], fill_value=0))
    missing = {v: [k for k in ("train", "val", "test") if r[k] == 0] for v, r in version_counts.iterrows()}
    missing = {v: m for v, m in missing.items() if m}
    if missing:
        print(f"WARNING: versions missing from a split: {missing}")

    # Save the record as JSON, then as Markdown tables
    lineage = {
        "created": dt.datetime.now().isoformat(timespec="seconds"),
        "config_hash": cfg["_hash"],
        "source": {"images_dir": cfg["paths"]["images_dir"], "annotations_dir": cfg["paths"]["annotations_dir"],
                   "datasets": cfg.get("dataset_sources") or []},
        "class_mapping": cfg["classes"], "substitution_notes": {c: SUBSTITUTION_NOTES.get(c, "") for c in classes},
        "preprocessing": cfg["preprocess"], "mediapipe": cfg["mediapipe"],
        "split_method": split_method,
        "split_fractions": {k: round(float((df["split"] == k).mean()), 3) for k in ("train", "val", "test")},
        "users_per_split": {k: len(v) for k, v in users.items()},
        "user_overlap": overlap,
        "counts": counts.to_dict(orient="index"),
        "source_label_counts": src_counts.to_dict(orient="records"),
        "version_counts": version_counts.to_dict(orient="index"),
        "versions_missing_a_split": missing,
    }
    out = report_dir(cfg, "step2")
    save_json(lineage, out / "dataset_lineage.json")

    md = ["# Dataset lineage", "",
          f"Created {lineage['created']} (config {cfg['_hash']}).", "",
          f"Split method: {lineage['split_method']}.", "",
          "Image sources:", *[f"- {d}" for d in (cfg.get("dataset_sources") or ["(fill in dataset_sources in config.yaml)"])], "",
          "| Kiosk class | Source labels | Train | Val | Test | Total |", "|---|---|---|---|---|---|"]
    for c in classes:
        r = counts.loc[c]
        md.append(f"| {c} | {', '.join(cfg['classes'][c])} | {r['train']} | {r['val']} | {r['test']} | {r['total']} |")
    t = counts.sum()
    md.append(f"| **Total** | | {t['train']} | {t['val']} | {t['test']} | {t['total']} |")
    md += ["", "| Kiosk class | Substitution note |", "|---|---|"]
    md += [f"| {c} | {note} |" for c, note in lineage["substitution_notes"].items()]
    md += ["", "| Version folder | Train | Val | Test |", "|---|---|---|---|"]
    md += [f"| {v} | {r['train']} | {r['val']} | {r['test']} |" for v, r in version_counts.iterrows()]
    md += ["", f"Groups (blocks) per split: {lineage['users_per_split']}. Overlap: {overlap}.",
           f"Versions missing from a split: {missing or 'none'}."]
    (out / "dataset_lineage.md").write_text("\n".join(md), encoding="utf-8")

    print(counts.to_string())
    print(f"\nUsers per split: {lineage['users_per_split']}  overlap: {overlap}")
    print(f"Saved {proc / 'manifest_split.csv'} and lineage files in {out}")


if __name__ == "__main__":
    main()
