"""
Completes the test-set report of every saved model: all five metrics and the confusion matrix.

It rebuilds the exact test set used in the training notebooks (same cleaning, same 80/20 stratified split,
random_state=42) and scores the saved pipeline on it. As a safety check it first recomputes every metric that is
already stored in models/<disease>_metrics.json; it writes nothing for a model if any stored value differs,
because that would mean the test set is not the same one.

Adds to models/<disease>_metrics.json:  any missing test metric, "confusion_matrix" and "test_patients"
Writes:                                  docs/figures/confusion_<disease>.png

Run from the ai-ml-service folder:
    python -m src.prediction.test_report
"""
import json

import matplotlib

matplotlib.use("Agg")                     # save figures without opening a window
import joblib                             # noqa: E402
import matplotlib.pyplot as plt           # noqa: E402
import numpy as np                        # noqa: E402
from sklearn.metrics import (ConfusionMatrixDisplay, accuracy_score, confusion_matrix, f1_score,  # noqa: E402
                             precision_score, recall_score, roc_auc_score)

from src.explainability.global_importance import load_dataset  # noqa: E402
from src.prediction.predict import ROOT                         # noqa: E402
from src.prediction.train_utils import split_data               # noqa: E402

DISEASES = ["diabetes", "kidney", "liver", "heart"]
LABELS = {"diabetes": ["No diabetes", "Diabetes"], "kidney": ["No CKD", "CKD"],
          "liver": ["No liver disease", "Liver disease"], "heart": ["No heart disease", "Heart disease"]}
METRICS = ["roc_auc", "accuracy", "precision", "recall", "f1"]


def target(disease, df):
    """The outcome column, coded 1 = disease, exactly as in the training notebooks."""
    if disease == "diabetes":
        return df["Outcome"].astype(int)
    if disease == "kidney":
        return (df["class"].astype(str).str.strip() == "ckd").astype(int)
    if disease == "liver":
        return (df["Selector"] == 1).astype(int)
    return (df["num"] > 0).astype(int)                      # heart: any narrowing = disease


def evaluate(disease):
    """Score the saved model on the rebuilt test set."""
    stored = json.loads((ROOT / "models" / f"{disease}_metrics.json").read_text(encoding="utf-8"))
    pipeline = joblib.load(ROOT / "models" / f"{disease}_pipeline.joblib")
    df = load_dataset(disease)
    _, X_test, _, y_test = split_data(df[stored["features"]], target(disease, df))
    proba = pipeline.predict_proba(X_test)[:, 1]
    pred = (proba >= 0.5).astype(int)
    metrics = {"roc_auc": roc_auc_score(y_test, proba), "accuracy": accuracy_score(y_test, pred),
               "precision": precision_score(y_test, pred, zero_division=0), "recall": recall_score(y_test, pred),
               "f1": f1_score(y_test, pred)}
    tn, fp, fn, tp = confusion_matrix(y_test, pred, labels=[0, 1]).ravel()
    return stored, {k: round(float(v), 3) for k, v in metrics.items()}, \
        {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)}, len(y_test)


def mismatches(stored_metrics, recomputed):
    return {k: (v, recomputed.get(k)) for k, v in stored_metrics.items()
            if k in recomputed and abs(float(v) - recomputed[k]) > 0.0005}


def save_figure(disease, model_name, matrix, n):
    values = [[matrix["tn"], matrix["fp"]], [matrix["fn"], matrix["tp"]]]
    fig, ax = plt.subplots(figsize=(5.4, 4.4))
    ConfusionMatrixDisplay(confusion_matrix=np.array(values), display_labels=LABELS[disease]).plot(
        ax=ax, cmap="Blues", colorbar=False)
    ax.set_title(f"{disease.capitalize()}: {model_name}\ntest set, {n} patients, threshold 0.5", fontsize=10)
    ax.set_xlabel("Predicted by the model")
    ax.set_ylabel("Actual (from the dataset)")
    path = ROOT / "docs" / "figures" / f"confusion_{disease}.png"
    path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(path, dpi=150, bbox_inches="tight")
    plt.close(fig)
    return path


def main():
    print(f"{'disease':<10}{'check':<10}" + "".join(f"{m:<11}" for m in METRICS) + "TN  FP  FN  TP")
    for disease in DISEASES:
        if not (ROOT / "models" / f"{disease}_pipeline.joblib").exists():
            print(f"{disease:<10}missing model, skipped")
            continue
        stored, metrics, matrix, n = evaluate(disease)
        wrong = mismatches(stored.get("test_metrics", {}), metrics)
        if wrong:
            print(f"{disease:<10}MISMATCH  stored vs recomputed: {wrong}. Nothing written for this model.")
            continue
        added = [m for m in METRICS if m not in stored.get("test_metrics", {})]
        stored["test_metrics"] = {**metrics, **stored.get("test_metrics", {})}
        stored["confusion_matrix"], stored["test_patients"] = matrix, n
        (ROOT / "models" / f"{disease}_metrics.json").write_text(json.dumps(stored, indent=2), encoding="utf-8")
        save_figure(disease, stored["model"], matrix, n)
        print(f"{disease:<10}{'ok':<10}" + "".join(f"{metrics[m]:<11}" for m in METRICS)
              + f"{matrix['tn']:<4}{matrix['fp']:<4}{matrix['fn']:<4}{matrix['tp']:<4}"
              + (f"  added: {', '.join(added)}" if added else ""))
    print("\nFigures: docs/figures/confusion_<disease>.png. Next: python -m src.reporting.results_tables")


if __name__ == "__main__":
    main()
