"""Step 1: find the hand in every dataset photo with MediaPipe.

Reads the photos of the classes in config.yaml, then saves a clean hand crop
and the 21 landmarks of each hand. The report shows how often MediaPipe found
the hand.

Outputs
  data/processed/crops/<class>/*.png    hand crops
  data/processed/manifest.csv           one row per hand
  reports/step1/                        detection rates, missed photos, sample crops

Run:   python step1_extract_landmarks.py               (all photos)
       python step1_extract_landmarks.py --limit 300   (quick trial)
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


# ---------- reading the dataset ----------
def index_images(images_dir: Path) -> dict[str, Path]:
    """Map each image name to its file."""
    idx = {}
    for p in images_dir.rglob("*"):
        if p.suffix.lower() in IMG_EXT:
            idx.setdefault(p.stem, p)
    return idx


# Folder names accepted for each split
SPLIT_NAMES = {"train": "train", "training": "train", "val": "val", "valid": "val",
               "validation": "val", "test": "test", "testing": "test"}


def load_records(cfg: dict):
    """List every photo and the hands labelled in it.

    Folder data (used here): <images_dir>/<class>/<version folder>/<image>. The
    class comes from the folder name. A train/validation/test folder on top is kept.
    Annotated data (HaGRID): only when annotations_dir is set. Not used in this project.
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
            # Folder order: [split]/class/[version]/image
            presplit = SPLIT_NAMES.get(rel[0].lower(), "") if len(rel) > 2 else ""
            parts = rel[1:-1] if presplit else rel[:-1]
            if not parts:
                stats["images_not_in_a_class_folder"] += 1
                continue
            label = parts[0].removeprefix("train_val_")
            source = "/".join(parts)
            hit = next((e for e in excluded if f"{source.lower()}/".startswith(f"{e}/")), None)
            if hit:
                excluded_counts[hit] += 1
                continue
            # Skip exact copies, so the same photo cannot be in both train and test
            digest = hashlib.md5(p.read_bytes()).hexdigest()
            if digest in seen:
                duplicates.append({"file": "/".join(rel), "same_as": seen[digest]})
                continue
            seen[digest] = "/".join(rel)
            image_id = "_".join(rel)[: -len(p.suffix)]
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
            dup_report.unlink(missing_ok=True)          # remove an outdated list
    stats["images"] = len(records)
    stats["annotated_hands"] = sum(len(r["hands"]) for r in records)
    return records, dict(stats)


def select_candidates(records, cfg, rng):
    """Group the hands by class and version folder (e.g. three/three_v1), in random order.

    Returns (hands to process, number available, labels not in config.yaml).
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
    """Choose the next photo so every version folder gets an equal share.

    Each class always takes from the version with the fewest hands found so far,
    until it reaches the cap or runs out of photos.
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


# ---------- reports ----------
def write_reports(cfg, rows, misses, available, unmapped, stats, elapsed):
    """Save and print the detection rates, sample crops and summary."""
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

    # Bar chart of the detection rates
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

    # Sample crops of each class, to check by eye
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


# ---------- main ----------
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

    found = {c: Counter(dict.fromkeys(v, 0)) for c, v in available.items()}   # hands found so far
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
        # Find the hand, then save its crop and landmarks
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
