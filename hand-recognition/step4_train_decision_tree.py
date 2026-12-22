"""Step 4: train the tree classifiers on the CNN features.

Trains a single Decision Tree and a random forest. Cross-validation picks the
best settings for each. `classifier` in config.yaml says which one the live
server uses. Both are tested on the validation set, and the most confused
gestures are printed.

Outputs
  models/          decision_tree.joblib, random_forest.joblib, rejection.npz
  reports/step4/   cross-validation results, best settings, tree rules,
                   validation scores and confusion matrices

Run:   python step4_train_decision_tree.py
"""
from __future__ import annotations

import argparse
import json

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import confusion_matrix
from sklearn.tree import export_text

from common import (Rejector, cfg_path, class_names, classification_summary, load_config, plot_confusion,
                    report_dir, save_json, tune_decision_tree, tune_random_forest)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default="config.yaml")
    args = ap.parse_args()
    cfg = load_config(args.config)
    labels = class_names(cfg)
    feat_dir = cfg_path(cfg, "processed_dir") / "features"
    out = report_dir(cfg, "step4")

    # The CNN features saved by step 3
    tr = np.load(feat_dir / "embeddings_train.npz", allow_pickle=True)
    va = np.load(feat_dir / "embeddings_val.npz", allow_pickle=True)
    n_fits = cfg["decision_tree"]["cv_folds"] * int(np.prod([len(v) for v in cfg["decision_tree"]["grid"].values()]))
    print(f"Grid search: {n_fits} fits on {len(tr['y'])} training hands")

    # Single Decision Tree: tune, then test on the validation set
    search = tune_decision_tree(tr["X"], tr["y"], tr["user_id"], cfg)
    tree = search.best_estimator_
    cv = pd.DataFrame(search.cv_results_).sort_values("rank_test_score")
    keep = [c for c in cv.columns if c.startswith("param_")] + ["mean_test_score", "std_test_score", "mean_train_score", "rank_test_score"]
    cv[keep].to_csv(out / "cv_results.csv", index=False)

    best = {"best_params": search.best_params_, "cv_mean": float(search.best_score_),
            "cv_std": float(cv.iloc[0]["std_test_score"]), "depth": int(tree.get_depth()),
            "leaves": int(tree.get_n_leaves()), "config_hash": cfg["_hash"]}
    save_json(best, out / "best_params.json")

    pred = tree.predict(va["X"])
    val = {"hybrid_val": classification_summary(va["y"], pred, labels),
           "cnn_softmax_val": classification_summary(va["y"], va["cnn_probs"].argmax(1), labels)}
    save_json(val, out / "val_metrics.json")
    cm = confusion_matrix(va["y"], pred, labels=range(len(labels)))
    plot_confusion(cm, labels, "Hybrid CNN + Decision Tree (validation)", out / "val_confusion_hybrid.png")

    # Save the tree as readable if/else rules
    names = [f"e{i}" for i in range(tr["X"].shape[1])]
    (out / "tree_rules.txt").write_text(export_text(tree, feature_names=names, class_names=labels, max_depth=8),
                                        encoding="utf-8")
    joblib.dump(tree, cfg_path(cfg, "models_dir") / "decision_tree.joblib")

    # Random forest: the same features and the same tuning
    if cfg.get("random_forest"):
        g = cfg["random_forest"]
        n_fits_rf = g["cv_folds"] * int(np.prod([len(v) for v in g["grid"].values()]))
        print(f"Random forest grid search: {n_fits_rf} fits")
        rf_search = tune_random_forest(tr["X"], tr["y"], tr["user_id"], cfg)
        forest = rf_search.best_estimator_
        rcv = pd.DataFrame(rf_search.cv_results_).sort_values("rank_test_score")
        rkeep = [c for c in rcv.columns if c.startswith("param_")] + ["mean_test_score", "std_test_score", "mean_train_score", "rank_test_score"]
        rcv[rkeep].to_csv(out / "cv_results_forest.csv", index=False)
        depths = [e.get_depth() for e in forest.estimators_]
        best_rf = {"best_params": rf_search.best_params_, "cv_mean": float(rf_search.best_score_),
                   "cv_std": float(rcv.iloc[0]["std_test_score"]), "trees": len(forest.estimators_),
                   "mean_tree_depth": float(np.mean(depths)), "config_hash": cfg["_hash"]}
        save_json(best_rf, out / "best_params_forest.json")
        rf_pred = forest.predict(va["X"])
        val["forest_val"] = classification_summary(va["y"], rf_pred, labels)
        save_json(val, out / "val_metrics.json")
        plot_confusion(confusion_matrix(va["y"], rf_pred, labels=range(len(labels))), labels,
                       "Hybrid CNN + Random Forest (validation)", out / "val_confusion_forest.png")
        joblib.dump(forest, cfg_path(cfg, "models_dir") / "random_forest.joblib")
        print("Random forest:", json.dumps(best_rf, indent=2))

    # The "unlike training" check for the live server (Rejector in common.py)
    rej_path = cfg_path(cfg, "models_dir") / "rejection.npz"
    if cfg.get("rejection"):
        r = cfg["rejection"]
        rej = Rejector.fit(tr["X"], va["X"], r["neighbours"], r["percentile"])
        rej.save(rej_path)
        val_rejected = float(rej.is_far(va["X"]).mean())
        save_json({"neighbours": r["neighbours"], "percentile": r["percentile"], "threshold": rej.threshold,
                   "val_rejected": val_rejected, "config_hash": cfg["_hash"]}, out / "rejection.json")
        print(f"Rejection limit {rej.threshold:.2f}: {val_rejected * 100:.1f}% of validation hands "
              f"would be answered 'no_gesture'")
    else:
        rej_path.unlink(missing_ok=True)

    # Print the results and the most confused gestures
    print(json.dumps(best, indent=2))
    print("Validation:", json.dumps(val, indent=2))
    norm = cm / np.maximum(cm.sum(1, keepdims=True), 1)
    pairs = sorted(((norm[i, j], labels[i], labels[j]) for i in range(len(labels)) for j in range(len(labels)) if i != j), reverse=True)
    print("\nMost confused pairs (true -> predicted):")
    for v, a, b in pairs[:5]:
        print(f"  {a:<12} -> {b:<12} {v * 100:5.1f}%")
    live = cfg.get("classifier", "decision_tree")
    print(f"\nValidation accuracy: single tree {val['hybrid_val']['accuracy'] * 100:.2f}%, "
          + (f"random forest {val['forest_val']['accuracy'] * 100:.2f}%, " if "forest_val" in val else "")
          + f"CNN softmax {val['cnn_softmax_val']['accuracy'] * 100:.2f}%. Live classifier (config.yaml): {live}.")
    print("Saved models/decision_tree.joblib" + (", models/random_forest.joblib" if "forest_val" in val else "")
          + f" and reports in {out}")


if __name__ == "__main__":
    main()
