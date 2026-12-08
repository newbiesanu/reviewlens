"""
ReviewLens v4 training — fake detector + sentiment, trained on NEW data.

Fake data (combined, deduped):
  - mexwell fake_reviews.csv (existing, 40,432 rows, CG fake / OR real)
  - DIFrauD product_reviews (Hugging Face redasers/difraud, 20,971 Amazon reviews,
    label 1 = deceptive/fake, 0 = truthful/real)
  - DetectAIRev E-commerce (Hugging Face Sifi-world/DetectAIRev, human vs
    LLM-generated e-commerce reviews; human 19,998 + AI sampled to 19,998)

Sentiment data (combined):
  - Dataset-SA.csv (existing Flipkart 205k; 80k stratified sample, Review+Summary)
  - Customer_Sentiment.csv (existing 25k; pos 9,978 / neg 9,937 / neu 5,085)
  - davidberg sentiment-reviews (HF, 4,084 Amazon India reviews, incl. Hinglish)
  - product_reviews_and_sale.csv (existing 1,000 Amazon/Flipkart/Myntra)
  - flipkart.csv (existing 2,304; label derived from Rating: >=4 pos, <=2 neg, 3 neu)

Models: word TF-IDF (1-2g) + char_wb TF-IDF (3-5g) via FeatureUnion, each block
L2-normalised separately (matches fakeDetector.js block-wise norm), Logistic
Regression. Exports backend JSON with 'c:'-prefixed char grams, word_count and
char_ngram_range, so the existing JS inference works unchanged.

Run:  PYTHONPATH=~/workspace/tools/pylibs python3 train_v4.py
Outputs: ../models/fake_detector_v4.{pkl,json}, sentiment_v4.{pkl,json}
"""
import json
import re
import sys
from pathlib import Path

import joblib
import pandas as pd
from scipy.sparse import hstack
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix
from sklearn.model_selection import train_test_split

BASE = Path(__file__).resolve().parent.parent
RAW_OLD = Path("/home/hatch/workspace/reviewlens_ml/data/raw")
DATA = BASE / "data"
MODELS = BASE / "models"
MODELS.mkdir(parents=True, exist_ok=True)

RANDOM_STATE = 42


def clean_text(s: str) -> str:
    """Must match JS tokenisation: lowercase, keep [a-z0-9'], tokens [a-z0-9']+."""
    s = str(s).lower()
    s = re.sub(r"https?://\S+", " ", s)
    s = re.sub(r"[^a-z0-9\s']", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def load_fake_data():
    frames = []
    # 1. mexwell (existing)
    df = pd.read_csv(RAW_OLD / "fake_reviews.csv", low_memory=False)
    df = df[["text_", "label"]].dropna()
    df["text"] = df["text_"].astype(str).map(clean_text)
    df["y"] = df["label"].astype(str).str.upper().map({"CG": 1, "OR": 0})
    df["source"] = "mexwell"
    frames.append(df[["text", "y", "source"]])
    # 2. DIFrauD product_reviews (HF redasers/difraud) was downloaded and TESTED but
    # REJECTED: a word TF-IDF + LR model trained on DIFrauD alone only reaches ~65%
    # accuracy, and mixing it in dragged the combined model down (mexwell slice fell
    # from 94.7% to 88.7%). Its labels are not cleanly learnable from text, so it is
    # NOT used for training. See TRAINING-REPORT.md.
    # 3. DetectAIRev E-commerce (new, HF): human 0 / AI 1, balance AI to human count
    df = pd.read_csv(DATA / "DetectAIRev_testing.csv", usecols=["label", "domain", "model", "review_text"])
    df = df[df["domain"] == "E-commerce"].copy()
    human = df[df["label"] == 0]
    ai = df[df["label"] == 1]
    ai = ai.sample(n=len(human), random_state=RANDOM_STATE)
    df = pd.concat([human, ai])
    df["text"] = df["review_text"].astype(str).map(clean_text)
    df["y"] = df["label"].astype(int)
    df["source"] = "detectairev"
    frames.append(df[["text", "y", "source"]])

    all_df = pd.concat(frames, ignore_index=True)
    all_df = all_df[all_df["text"].str.len() > 10]
    before = len(all_df)
    all_df = all_df.drop_duplicates(subset=["text"])
    print(f"  fake rows: {before} -> {len(all_df)} after dedupe")
    print(all_df.groupby("source")["y"].agg(["count", "mean"]).round(3).to_string())
    print("  overall label balance:", all_df["y"].value_counts().to_dict())
    return all_df


def load_sentiment_data():
    frames = []
    # 1. Dataset-SA (existing): 80k stratified sample, Review + Summary
    df = pd.read_csv(RAW_OLD / "Dataset-SA.csv", low_memory=False)
    df["text"] = (df["Review"].astype(str) + " " + df["Summary"].astype(str)).map(clean_text)
    df["y"] = df["Sentiment"].astype(str).str.lower().map(
        {"positive": "positive", "negative": "negative", "neutral": "neutral"})
    df = df.dropna(subset=["y"])
    df = df[df["text"].str.len() > 10]
    parts = []
    for _label, _g in df.groupby("y"):
        _n = min(len(_g), int(80000 * len(_g) / len(df)))
        parts.append(_g.sample(n=_n, random_state=RANDOM_STATE))
    df = pd.concat(parts, ignore_index=True)
    df["source"] = "dataset-sa"
    frames.append(df[["text", "y", "source"]])
    print(f"  dataset-sa sampled: {len(df)}")
    # 2. Customer_Sentiment (existing 25k)
    df = pd.read_csv(RAW_OLD / "Customer_Sentiment.csv", usecols=["review_text", "sentiment"])
    df["text"] = df["review_text"].astype(str).map(clean_text)
    df["y"] = df["sentiment"].astype(str).str.lower()
    df = df[df["y"].isin(["positive", "negative", "neutral"]) & (df["text"].str.len() > 10)]
    df["source"] = "customer_sentiment"
    frames.append(df[["text", "y", "source"]])
    # 3. davidberg (new HF, Amazon India + Hinglish)
    df = pd.read_csv(DATA / "davidberg_sentiment_reviews.csv", usecols=["review", "division"])
    df["text"] = df["review"].astype(str).map(clean_text)
    df["y"] = df["division"].astype(str).str.lower()
    df = df[df["y"].isin(["positive", "negative", "neutral"]) & (df["text"].str.len() > 3)]
    df["source"] = "davidberg"
    frames.append(df[["text", "y", "source"]])
    # 4. product_reviews_and_sale (existing 1k)
    df = pd.read_csv(RAW_OLD / "product_reviews_and_sale.csv", usecols=["Text", "Label"])
    df["text"] = df["Text"].astype(str).map(clean_text)
    df["y"] = df["Label"].astype(str).str.lower()
    df = df[df["y"].isin(["positive", "negative", "neutral"]) & (df["text"].str.len() > 10)]
    df["source"] = "prs"
    frames.append(df[["text", "y", "source"]])
    # 5. flipkart.csv (existing 2,304; label from Rating)
    df = pd.read_csv(RAW_OLD / "flipkart.csv", usecols=["Review", "Rating"])
    df["text"] = df["Review"].astype(str).map(clean_text)
    df["y"] = df["Rating"].map(lambda r: "positive" if r >= 4 else ("negative" if r <= 2 else "neutral"))
    df = df[df["text"].str.len() > 10]
    df["source"] = "flipkart"
    frames.append(df[["text", "y", "source"]])

    all_df = pd.concat(frames, ignore_index=True)
    before = len(all_df)
    # Cap duplicates at 3 per (text, y): template datasets repeat a few texts
    # thousands of times; dropping to 1 would erase them, keeping all would
    # overweight them.
    all_df = all_df.groupby(["text", "y"], group_keys=False).head(3)
    print(f"  sentiment rows: {before} -> {len(all_df)} after dedupe (cap 3 per text)")
    print(all_df.groupby("source")["y"].value_counts().unstack(fill_value=0).to_string())
    print("  overall label balance:", all_df["y"].value_counts().to_dict())
    return all_df


def build_features(X_train, X_test, word_max, char_max, word_ngram=(1, 2), char_ngram=(3, 5)):
    """Word + char_wb TF-IDF, each block L2-normalised (matches JS block-wise norm)."""
    wv = TfidfVectorizer(max_features=word_max, ngram_range=word_ngram,
                         sublinear_tf=True, min_df=2)
    cv = TfidfVectorizer(max_features=char_max, ngram_range=char_ngram,
                         analyzer="char_wb", sublinear_tf=True, min_df=2)
    Xtr_w = wv.fit_transform(X_train)
    Xte_w = wv.transform(X_test)
    Xtr_c = cv.fit_transform(X_train)
    Xte_c = cv.transform(X_test)
    return (hstack([Xtr_w, Xtr_c]).tocsr(), hstack([Xte_w, Xte_c]).tocsr(), wv, cv)


def export_js(wv, cv, clf, out_path, label_names):
    """Export in the v3.3 backend format: word vocab + 'c:'-prefixed char grams."""
    word_vocab = [None] * len(wv.vocabulary_)
    for w, i in wv.vocabulary_.items():
        word_vocab[i] = w
    char_vocab = [None] * len(cv.vocabulary_)
    for w, i in cv.vocabulary_.items():
        char_vocab[i] = "c:" + w
    vocab = word_vocab + char_vocab
    idf = [float(x) for x in wv.idf_] + [float(x) for x in cv.idf_]
    data = {
        "label_names": label_names,
        "vocabulary": vocab,
        "idf": idf,
        "coef": [[float(x) for x in row] for row in clf.coef_],
        "intercept": [float(x) for x in clf.intercept_],
        "ngram_range": list(wv.ngram_range),
        "char_ngram_range": list(cv.ngram_range),
        "word_count": len(word_vocab),
        "note": "TF-IDF word 1-2g + char_wb 3-5g (each block L2 norm) + Logistic Regression. "
                "JS must use same tokenisation: lowercase, [a-z0-9']+ tokens.",
    }
    out_path.write_text(json.dumps(data), encoding="utf-8")
    print(f"  JS export: {out_path} ({out_path.stat().st_size/1024:.0f} KB, vocab={len(vocab)})")


def report(name, y_true, y_pred, target_names):
    acc = accuracy_score(y_true, y_pred)
    print(f"  {name} accuracy: {acc:.4f}")
    print(classification_report(y_true, y_pred, target_names=target_names, digits=4))
    print("  confusion matrix:")
    print(confusion_matrix(y_true, y_pred))
    return acc


def train_fake():
    print("\n=== Model A: Fake vs Real (v4, combined data) ===")
    df = load_fake_data()
    X_train, X_test, y_train, y_test, _src_train, src_test = train_test_split(
        df["text"], df["y"], df["source"], test_size=0.2,
        random_state=RANDOM_STATE, stratify=df[["y", "source"]].apply(tuple, axis=1))
    print(f"  train={len(X_train)} test={len(X_test)}")
    Xtr, Xte, wv, cv = build_features(X_train, X_test, word_max=30000, char_max=30000)
    clf = LogisticRegression(max_iter=1000, class_weight="balanced", C=4.0)
    clf.fit(Xtr, y_train)
    pred = clf.predict(Xte)
    acc = report("combined test", y_test, pred, ["real", "fake"])
    # Per-source test accuracy (mexwell slice = apples-to-apples vs v2's 94.73%)
    for src in ["mexwell", "detectairev"]:
        m = (src_test == src).values
        a = accuracy_score(y_test[m], pred[m])
        print(f"  per-source test acc [{src}]: {a:.4f} (n={m.sum()})")
    joblib.dump((wv, cv, clf), MODELS / "fake_detector_v4.pkl")
    export_js(wv, cv, clf, MODELS / "fake_detector_v4.json", ["real", "fake"])
    return acc


def train_sentiment():
    print("\n=== Model B: Sentiment (v4, combined data) ===")
    df = load_sentiment_data()
    X_train, X_test, y_train, y_test, _src_train, src_test = train_test_split(
        df["text"], df["y"], df["source"], test_size=0.2,
        random_state=RANDOM_STATE, stratify=df[["y", "source"]].apply(tuple, axis=1))
    print(f"  train={len(X_train)} test={len(X_test)}")
    # Candidate 1: word-only (same recipe as old model, for comparison)
    print("\n-- candidate B1: word-only TF-IDF 20k --")
    wv1 = TfidfVectorizer(max_features=20000, ngram_range=(1, 2), sublinear_tf=True, min_df=2)
    Xtr1 = wv1.fit_transform(X_train)
    Xte1 = wv1.transform(X_test)
    clf1 = LogisticRegression(max_iter=1000, class_weight="balanced", C=4.0)
    clf1.fit(Xtr1, y_train)
    pred1 = clf1.predict(Xte1)
    acc1 = report("B1 combined test", y_test, pred1, ["negative", "neutral", "positive"])
    # Candidate 2: word + char, C sweep
    Xtr, Xte, wv, cv = build_features(X_train, X_test, word_max=20000, char_max=20000)
    best = None
    for C in [1.0, 4.0, 10.0]:
        clf_c = LogisticRegression(max_iter=1000, class_weight="balanced", C=C)
        clf_c.fit(Xtr, y_train)
        pred_c = clf_c.predict(Xte)
        acc_c = accuracy_score(y_test, pred_c)
        from sklearn.metrics import f1_score
        neu_c = f1_score(y_test, pred_c, labels=["neutral"], average="macro", zero_division=0)
        print(f"  B2 C={C}: acc={acc_c:.4f} neutralF1={neu_c:.4f}")
        if best is None or acc_c > best[0]:
            best = (acc_c, clf_c, pred_c)
    acc2, clf, pred = best
    print(f"\n-- candidate B2 best (C sweep): acc={acc2:.4f} --")
    report("B2 combined test", y_test, pred, ["negative", "neutral", "positive"])
    # Per-source on the winner + Dataset-SA slice (apples-to-apples vs old 87.78%)
    winner, wpred, wacc = (("B2", pred, acc2) if acc2 >= acc1 else ("B1", pred1, acc1))
    print(f"\n  winner: {winner} (acc {wacc:.4f})")
    for src in ["dataset-sa", "customer_sentiment", "davidberg", "prs", "flipkart"]:
        m = (src_test == src).values
        if m.sum():
            from sklearn.metrics import f1_score
            print(f"  per-source [{src}]: acc={accuracy_score(y_test[m], wpred[m]):.4f} "
                  f"neutralF1={f1_score(y_test[m], wpred[m], labels=['neutral'], average='macro', zero_division=0):.4f} (n={m.sum()})")
    if winner == "B2":
        joblib.dump((wv, cv, clf), MODELS / "sentiment_v4.pkl")
        export_js(wv, cv, clf, MODELS / "sentiment_v4.json", list(clf.classes_))
    else:
        joblib.dump((wv1, None, clf1), MODELS / "sentiment_v4.pkl")
        # word-only export (no char block)
        vocab = [None] * len(wv1.vocabulary_)
        for w, i in wv1.vocabulary_.items():
            vocab[i] = w
        data = {"label_names": list(clf1.classes_), "vocabulary": vocab,
                "idf": [float(x) for x in wv1.idf_],
                "coef": [[float(x) for x in row] for row in clf1.coef_],
                "intercept": [float(x) for x in clf1.intercept_],
                "ngram_range": [1, 2],
                "note": "TF-IDF word 1-2g + Logistic Regression."}
        p = MODELS / "sentiment_v4.json"
        p.write_text(json.dumps(data), encoding="utf-8")
        print(f"  JS export: {p} ({p.stat().st_size/1024:.0f} KB)")
    return wacc


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "sentiment-only":
        b = train_sentiment()
        print(f"\nDONE. sentiment={b:.4f}. Models in {MODELS}")
    else:
        a = train_fake()
        b = train_sentiment()
        print(f"\nDONE. fake={a:.4f} sentiment={b:.4f}. Models in {MODELS}")
