"""Step 1 (Agile cycle 1, Section 3.5 stage 1): MediaPipe hand-landmark extraction
and data preparation (Section 3.4).

Reads the public dataset, keeps only the gesture classes mapped in config.yaml,
runs MediaPipe on every labelled hand, and stores a pre-processed crop plus the
21 landmarks. The detection report is the stage 1 test: any MediaPipe weakness
shows up here, before anything is built on top of it.

Outputs
  data/processed/crops/<class>/<sample_id>.png
  data/processed/manifest.csv           one row per extracted hand
  reports/step1/detection_report.csv    detection rate per source label
  reports/step1/detection_rate.png      figure for the report
  reports/step1/contact_<class>.jpg     visual check of the crops
  reports/step1/misses.csv              hands MediaPipe could not find
  reports/step1/summary.json

Run:   python step1_extract_landmarks.py            (full run)
       python step1_extract_landmarks.py --limit 300 (quick trial on 300 images)
"""
from __future__ import annotations

import argparse
import hashlib
import json
import random
import time
from collections import Counter, defaultdict
from pathlib import Path

import cv2
import pandas as pd

from common import (IMG_EXT, LM_COLS, HandDetector, Progress, cfg_path, class_names, contact_sheet,
                    detect_annotated_hand, load_config, make_hand_sample, pyplot, report_dir, save_json,
                    set_seed, source_to_class)


# --------------------------------------------------------------------------- dataset reading
def index_images(images_dir: Path) -> dict[str, Path]:
    idx = {}
    for p in images_dir.rglob("*"):
        if p.suffix.lower() in IMG_EXT:
            idx.setdefault(p.stem, p)
    return idx


SPLIT_NAMES = {"train": "train", "training": "train", "val": "val", "valid": "val",
               "validation": "val", "test": "test", "testing": "test"}


def load_records(cfg: dict):
    """Return a list of images, each with its labelled hands.

    Option A, folders (current plan): <images_dir>/<split>/<class>/<image>, as made by
    split_gestures.py. The class comes from the folder name and the split you made is kept.
    A folder-per-class layout without split folders also works; step 2 then splits it.
    Option B, HaGRID annotations: JSON files map image_id -> {bboxes, labels, user_id},
    bboxes as normalised [top-left x, top-left y, width, height].
    """
    images_dir, ann_dir = cfg_path(cfg, "images_dir"), cfg_path(cfg, "annotations_dir")
    if images_dir is None or not images_dir.exists():
        raise SystemExit(f"images_dir not found: {images_dir}. Edit paths in config.yaml.")
    records, stats = [], Counter()
    if ann_dir is not None and ann_dir.exists():
        stats["mode"] = "annotations"
        idx = index_images(images_dir)
        for jf in sorted(ann_dir.rglob("*.json")):
            data = json.loads(jf.read_text(encoding="utf-8"))
            stats["annotation_files"] += 1
            for image_id, rec in data.items():
                if not isinstance(rec, dict) or "bboxes" not in rec:
                    continue
                path = idx.get(image_id)
                if path is None:
                    stats["annotated_images_without_file"] += 1
                    continue
                hands = [([float(v) for v in b], str(l)) for b, l in zip(rec["bboxes"], rec["labels"])]
                records.append({"image_path": path, "image_id": image_id,
                                "user_id": rec.get("user_id") or f"img_{image_id}",
                                "user_known": "user_id" in rec, "presplit": "", "source": "",
                                "hands": hands})
    else:
        stats["mode"] = "folders"
        seen, duplicates = {}, []
        excluded = [e.strip("/\\").lower() for e in (cfg["paths"].get("exclude_sources") or [])]
        excluded_counts = Counter()
        for p in sorted(images_dir.rglob("*")):
            if p.suffix.lower() not in IMG_EXT:
                continue
            rel = p.relative_to(images_dir).parts
            # Layout: [<split>/]<class>/[<source subfolders>/]<image>. The class is the first folder
            # (after the split folder, if any); deeper folders such as three/three_v2 are sources.
            presplit = SPLIT_NAMES.get(rel[0].lower(), "") if len(rel) > 2 else ""
            parts = rel[1:-1] if presplit else rel[:-1]
            if not parts:
                stats["images_not_in_a_class_folder"] += 1
                continue
            label = parts[0].removeprefix("train_val_")
            source = "/".join(parts)
            hit = next((e for e in excluded if f"{source.lower()}/".startswith(f"{e}/")), None)
            if hit:                      # left out on purpose in config.yaml (exclude_sources)
                excluded_counts[hit] += 1
                continue
            # Exact copies would land in both train and test and inflate the scores
            digest = hashlib.md5(p.read_bytes()).hexdigest()
            if digest in seen:
                duplicates.append({"file": "/".join(rel), "same_as": seen[digest]})
                continue
            seen[digest] = "/".join(rel)
            image_id = "_".join(rel)[: -len(p.suffix)]          # unique even if two folders reuse a file name
            records.append({"image_path": p, "image_id": image_id, "user_id": f"img_{image_id}",
                            "user_known": False, "presplit": presplit, "source": source,
                            "hands": [(None, label)]})
            stats[f"presplit_{presplit or 'none'}"] += 1
        stats["exact_duplicates_skipped"] = len(duplicates)
        stats["excluded_by_config"] = dict(excluded_counts)
        for e in excluded:
            if not excluded_counts[e]:
                print(f"NOTE: exclude_sources entry '{e}' matched no images. Check the spelling.")
        dup_report = report_dir(cfg, "step1") / "duplicates_skipped.csv"
        if duplicates:
            pd.DataFrame(duplicates).to_csv(dup_report, index=False)
        else:
            dup_report.unlink(missing_ok=True)          # an old list would no longer be true
    stats["images"] = len(records)
    stats["annotated_hands"] = sum(len(r["hands"]) for r in records)
    return records, dict(stats)


def select_candidates(records, cfg, rng):
    """Group every labelled hand by model class and by version folder (e.g. three/three_v1).

    Returns queues[cls][version] = shuffled list of (record index, hand index). Nothing is
    capped here; next_candidate() decides what to process so every version gets an equal share.
    """
    s2c = source_to_class(cfg)
    queues = {c: defaultdict(list) for c in class_names(cfg)}
    unmapped = Counter()
    for ri, rec in enumerate(records):
        for hi, (_, src) in enumerate(rec["hands"]):
            cls = s2c.get(src)
            if cls is None:
                unmapped[src] += 1
            else:
                queues[cls][rec.get("source") or src].append((ri, hi))
    available = {}
    for cls, groups in queues.items():
        for lst in groups.values():
            rng.shuffle(lst)
        available[cls] = {v: len(lst) for v, lst in sorted(groups.items())}
        if not groups:
            print(f"WARNING: no source images found for class '{cls}' ({cfg['classes'][cls]})")
    return queues, available, dict(unmapped)


def next_candidate(queues, found, cap):
    """Yield (class, version, record index, hand index) in the order they should be processed.

    Equal share per version: within a class, the next image always comes from the version with
    the FEWEST hands found so far that still has unused images. So with 5 versions and a cap of
    1000, each version ends with 200 found hands. A version that runs out of images (or whose
    images MediaPipe keeps missing) stops at what it has, and the others share the remainder
    equally. Classes take turns, so a --limit trial run covers every class.
    """
    pos = defaultdict(int)
    while True:
        progressed = False
        for cls, groups in queues.items():
            if sum(found[cls].values()) >= cap:
                continue
            open_versions = [v for v in groups if pos[cls, v] < len(groups[v])]
            if not open_versions:
                continue
            v = min(open_versions, key=lambda k: (found[cls][k], k))
            ri, hi = groups[v][pos[cls, v]]
            pos[cls, v] += 1
            progressed = True
            yield cls, v, ri, hi
        if not progressed:
            return


# --------------------------------------------------------------------------- reporting
def write_reports(cfg, rows, misses, available, unmapped, stats, elapsed):
    out = report_dir(cfg, "step1")
    df = pd.DataFrame(rows)
    ms = pd.DataFrame(misses)
    if len(ms):
        ms.to_csv(out / "misses.csv", index=False)
    both = pd.concat([df.assign(found=1), ms.assign(found=0)], ignore_index=True)
    rep = (both.groupby(["label", "source"])["found"].agg(attempted="count", detected="sum")
           .reset_index())
    rep["rate"] = (rep["detected"] / rep["attempted"]).round(4)
    rep.to_csv(out / "detection_report.csv", index=False)
    per_cls = rep.groupby("label")[["attempted", "detected"]].sum()
    per_cls["rate"] = (per_cls["detected"] / per_cls["attempted"]).round(4)

    plt = pyplot()
    rep_sorted = rep.sort_values("rate")
    fig, ax = plt.subplots(figsize=(7, 0.32 * len(rep_sorted) + 1.5))
    colors = ["#0f5c4c" if c in cfg["action_classes"] else "#9a948c" for c in rep_sorted["label"]]
    ax.barh([f"{s} -> {c}" for s, c in zip(rep_sorted["source"], rep_sorted["label"])],
            rep_sorted["rate"] * 100, color=colors)
    ax.axvline(90, color="#c2361f", ls="--", lw=1)
    ax.set_xlabel("MediaPipe detection rate (%)")
    ax.set_xlim(0, 100)
    ax.set_title("Hands found by MediaPipe per source label (dashed line = 90% gate)")
    fig.tight_layout()
    fig.savefig(out / "detection_rate.png", dpi=160)
    plt.close(fig)

    proc = cfg_path(cfg, "processed_dir")
    rng = random.Random(cfg["seed"])
    for cls in class_names(cfg):
        sub = df[df["label"] == cls]
        if sub.empty:
            continue
        pick = sub.sample(min(48, len(sub)), random_state=rng.randint(0, 10 ** 6))
        imgs = [cv2.imread(str(proc / p)) for p in pick["crop_path"]]
        sheet = contact_sheet(imgs, list(pick["source"]))
        cv2.imwrite(str(out / f"contact_{cls}.jpg"), sheet)

    summary = {
        "config_hash": cfg["_hash"], "dataset": stats, "elapsed_min": round(elapsed / 60, 1),
        "hands_available_per_class": available, "unmapped_source_labels": unmapped,
        "extracted": int(len(df)), "missed": int(len(ms)),
        "detection_rate_per_class": per_cls["rate"].to_dict(),
        "median_mediapipe_ms": float(both["mp_ms"].median()),
    }
    save_json(summary, out / "summary.json")
    print("\nDetection rate per kiosk class (gate: action classes >= 90%)")
    for cls, r in per_cls.iterrows():
        flag = "" if cls not in cfg["action_classes"] else ("  PASS" if r["rate"] >= 0.9 else "  CHECK")
        print(f"  {cls:<12} {int(r['detected']):>5}/{int(r['attempted']):<5} {r['rate']*100:5.1f}%{flag}")
    print("\nDetection rate per source folder (lowest first)")
    for _, r in rep.sort_values("rate").iterrows():
        print(f"  {r['source']:<24} {int(r['detected']):>5}/{int(r['attempted']):<5} {r['rate']*100:5.1f}%")
    print(f"\nReports written to {out}")


# --------------------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--config", default="config.yaml")
    ap.add_argument("--limit", type=int, default=0, help="process only the first N images (trial run)")
    args = ap.parse_args()

    cfg = load_config(args.config)
    set_seed(cfg["seed"])
    rng = random.Random(cfg["seed"])
    t_start = time.time()

    records, stats = load_records(cfg)
    print(f"Found {stats['images']} images with {stats['annotated_hands']} annotated hands ({stats['mode']} mode)")
    if stats.get("excluded_by_config"):
        print("Left out by exclude_sources in config.yaml:", stats["excluded_by_config"])
    queues, available, unmapped = select_candidates(records, cfg, rng)
    cap = cfg.get("max_per_class") or 10 ** 9
    print("Unique images available per class:", {c: sum(v.values()) for c, v in available.items()})
    print(f"Target: up to {cap} hands found per class, shared equally between its version folders")
    if unmapped:
        print("Source labels not in config.yaml (ignored):", unmapped)

    found = {c: Counter(dict.fromkeys(v, 0)) for c, v in available.items()}   # hands found per class and version
    proc = cfg_path(cfg, "processed_dir", mkdir=True)
    images_dir = cfg_path(cfg, "images_dir")
    detector = HandDetector.from_config(cfg, mode="image", num_hands=2)
    rows, misses = [], []
    expected = sum(min(cap, sum(v.values())) for v in available.values())
    prog = Progress(args.limit or expected, "images")
    last_path, img = None, None
    for n, (cls, version, ri, hi) in enumerate(next_candidate(queues, found, cap), 1):
        if args.limit and n > args.limit:
            break
        rec = records[ri]
        if rec["image_path"] != last_path:
            img = cv2.imread(str(rec["image_path"]), cv2.IMREAD_COLOR)
            last_path = rec["image_path"]
        box, src = rec["hands"][hi]
        sample_id = f"{rec['image_id']}_h{hi}"
        base = {"sample_id": sample_id, "image_id": rec["image_id"],
                "image_path": rec["image_path"].relative_to(images_dir).as_posix(),
                "user_id": rec["user_id"], "user_known": rec["user_known"], "presplit": rec["presplit"],
                "source_label": src, "source": version, "label": cls, "hand_index": hi,
                "bbox_norm": json.dumps(box) if box is not None else ""}
        prog.update(n)
        if img is None:
            misses.append({**base, "mp_ms": 0.0, "best_iou": None, "reason": "unreadable"})
            continue
        hand, ms, ov = detect_annotated_hand(detector, img, box, cfg)
        base["mp_ms"] = round(ms, 2)
        if hand is None:
            misses.append({**base, "best_iou": ov, "reason": "not_detected"})
            continue
        crop, lmc = make_hand_sample(img, hand.landmarks, cfg)
        rel = Path("crops") / cls / f"{sample_id}.png"
        (proc / rel).parent.mkdir(parents=True, exist_ok=True)
        cv2.imwrite(str(proc / rel), crop)
        row = {**base, "crop_path": rel.as_posix(), "handedness": hand.handedness,
               "hand_score": round(hand.score, 4),
               "iou": None if ov is None else round(ov, 3),
               "img_w": img.shape[1], "img_h": img.shape[0]}
        row.update({c: float(v) for c, v in zip(LM_COLS, lmc.reshape(-1))})
        rows.append(row)
        found[cls][version] += 1
    detector.close()

    if not rows:
        raise SystemExit("No hands were extracted. Check the paths and the MediaPipe model.")
    pd.DataFrame(rows).to_csv(proc / "manifest.csv", index=False)
    print(f"\nSaved {len(rows)} hands to {proc / 'manifest.csv'}  ({len(misses)} misses)")
    print("\nHands kept per version (equal share; a version below its share ran out of images)")
    totals = {c: sum(found[c].values()) for c in class_names(cfg)}
    for cls, total in totals.items():
        parts = ", ".join(f"{v.split('/')[-1]} {k}" for v, k in sorted(found[cls].items()))
        print(f"  {cls:<12} {total:>5}  = {parts}")
    short = {c: t for c, t in totals.items() if t < cap}
    if short and not args.limit:
        print(f"Classes with fewer than {cap} hands found (need more images): {short}")
    stats["hands_per_version"] = {c: dict(found[c]) for c in class_names(cfg)}
    write_reports(cfg, rows, misses, available, unmapped, stats, time.time() - t_start)


if __name__ == "__main__":
    main()
