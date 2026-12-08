# ReviewLens v4 — Training Report

Date: 2026-12-09. Work folder: `~/workspace/reviewlens_v4/`
(data/, models/, scripts/, TRAINING-REPORT.md, reviewlens_v4_update.zip).
The user's working install (reviewlens_FINAL v3.2) was never touched.
Baselines to beat: fake detector v2 94.73% / F1 0.9471; sentiment 87.78%,
neutral F1 0.38.

## 1. Datasets searched

### Fake-review detection

| Dataset | Source | Rows | Labels | Language | Used? |
|---|---|---|---|---|---|
| mexwell fake reviews (Salminen et al.) | already local, HF mirror debojit01/fake-review-dataset | 40,432 → 40,399 after dedupe | CG fake 20,214 / OR real 20,216 | English | YES |
| DIFrauD product_reviews | Hugging Face redasers/difraud | 20,971 (16,776 train / 2,097 val / 2,098 test) | 1 = deceptive 10,492 / 0 = truthful 10,479 | English | NO — rejected (see §2) |
| DetectAIRev E-commerce | Hugging Face Sifi-world/DetectAIRev | 73,347 e-commerce; used 38,307 (19,998 human + 19,998 AI sampled across Mistral/Llama/Phi/gemma) | 1 = AI-generated / 0 = human | English | YES |
| Ott Deceptive Opinion Spam | Cornell / UNIDECOR | 1,600 hotel reviews | deceptive / truthful | English | NO — hotel domain, too small |
| Kaggle AMTL preprocessed fake reviews | kaggle.com/datasets/devmaster347/fake-review-detection-systemamtl | 40,388 | same mexwell data, preprocessed | English | NO — duplicate of mexwell |
| Datafiniti Amazon reviews (is_fake) | Kaggle, via Springer chapter | 34,660 + 5,000 + 28,332 | is_fake flag, labelling method unclear | English | NO — Kaggle login required, labels unverified |

### Sentiment

| Dataset | Source | Rows | Labels | Language | Used? |
|---|---|---|---|---|---|
| Dataset-SA (Flipkart) | already local (Kaggle niraliivaghani) | 205,053 → 79,999 stratified sample | positive 81% / negative 14% / neutral 5% | English + some Hinglish | YES |
| Customer_Sentiment | already local | 25,000 | positive 9,978 / negative 9,937 / neutral 5,085 | English | YES (but only 45 rows survive — see §4) |
| davidberg sentiment-reviews | Hugging Face davidberg/sentiment-reviews | 4,084 | positive 3,066 / neutral 536 / negative 482 | English + Hinglish, pre-cleaned text | YES |
| product_reviews_and_sale | already local | 1,000 | Positive / Neutral / Negative | English | YES (45 rows survive) |
| flipkart.csv | already local (harishedison) | 2,304 | derived from Rating: ≥4 pos, ≤2 neg, 3 neu | English | YES |
| Amazon Polarity | Hugging Face fancyzhx/amazon_polarity | 3,600,000 train | binary pos/neg only, no neutral | English | NO — 1.1 GB download, no neutral class, would not fix the neutral weak spot |

### Google Colab
No interactive Colab session was run (not possible from here). Colab notebooks
were used only as a source of ideas: the GUVI "Fake Review Detection System"
handbook and a Frontiers DistilBERT study both confirm the standard recipe
(TF-IDF + Logistic Regression for a small deployable model; transformers only
for a server-side model, which does not fit a pure-JS browser extension).
The DistilBERT study reports 93.5% accuracy on hotel reviews — not comparable
to our product-review task and not shippable as backend JSON.

### Kaggle login
The kaggle CLI is installed but has no credentials configured in this VM
("Authentication required to call the Kaggle API"). No Kaggle login was used
and none was asked for. All new datasets came from public Hugging Face URLs
(no login needed).

## 2. DIFrauD — downloaded, tested, REJECTED
DIFrauD product_reviews (20,971 Amazon reviews) looked ideal on paper, but:
- A word TF-IDF + Logistic Regression model trained on DIFrauD alone reaches
  only **65.27%** accuracy on its own held-out test. The labels are barely
  learnable from text (sample texts read like ordinary genuine reviews in both
  classes).
- Mixing it into the combined fake training dragged the model down: combined
  test 84.73%, mexwell slice 88.65% (vs 94.73% for the old mexwell-only model).
- Decision: DIFrauD is NOT used for training. Files kept in data/ for reference.

## 3. Fake detector v4 — results

Recipe (both models): word TF-IDF 1–2g (30k features) + char_wb TF-IDF 3–5g
(30k features), each block L2-normalised, Logistic Regression C=4.0,
class_weight=balanced. Train 62,964 / test 15,742 (80/20 stratified split).

| Model | Test set | Accuracy | Fake F1 | Real F1 |
|---|---|---|---|---|
| v2 (old, mexwell only) | mexwell only | 94.73% | 0.9471 | — |
| v2 (old) | DetectAIRev e-commerce (600-sample, JS) | **52.67%** | — | — |
| v2 (old) | mixed mexwell + DetectAIRev (600+600, JS) | 75.67% | — | — |
| **v4 (new)** | **combined** | **94.02%** | **0.9397** | **0.9406** |
| v4 (new) | mexwell slice | 93.13% | — | — |
| v4 (new) | DetectAIRev slice | 94.95% | — | — |

Headline: v4 gives up ~1.6 points on GPT-2-era fakes to gain **+42 points on
modern LLM-written fakes** (52.7% → 95.0%). On any test containing today's
AI-generated reviews, v4 is far better; on purely old-style data it is
marginally worse. Exported as models/fake_detector_v4.json (3,022 KB, 60k vocab).

## 4. Sentiment v4 — results

Recipe: word TF-IDF 1–2g (20k) + char_wb TF-IDF 3–5g (20k), Logistic
Regression class_weight=balanced, C swept {1.0, 4.0, 10.0} → C=10.0 won.
Train 49,249 / test 12,313.

| Model | Test accuracy | Neutral F1 | Negative F1 | Positive F1 |
|---|---|---|---|---|
| old (Dataset-SA only, word-only) | 87.78% | 0.38 | — | — |
| v4 candidate B1 (word-only 20k) | 87.43% | 0.4061 | 0.8391 | 0.9357 |
| **v4 candidate B2 (word+char, C=10)** | **88.07%** | **0.4248** | **0.8370** | **0.9393** |
| v4 B2, Dataset-SA slice only | 88.49% | 0.3970 | — | — |

Neutral F1 improved 0.38 → 0.42. The improvement is modest because the extra
neutral sources turned out to be template datasets: Customer_Sentiment
(25,000 rows) contains only ~15 unique review texts, and
product_reviews_and_sale (1,000 rows) also ~15 — after dedupe (capped at 3
copies per text) they contribute just 45 rows each. The real gains came from
word+char features and C tuning on Dataset-SA itself. Neutral remains the
weak spot: Dataset-SA's neutral labels are noisy (labelled from the Summary,
not the review text), and only 6% of the training data is neutral.
Exported as models/sentiment_v4.json (3,657 KB, 40k vocab).

## 5. Verification (mandatory) — JS == Python

A real bug was found and fixed during verification. The shipped v3.3
fakeDetector.js tokenised words with `/[a-z0-9']+/g`, keeping single-letter
words ("I", "a"). sklearn's word vectoriser drops them (token_pattern
`\b\w\w+\b`, 2+ chars), so words around "I" become adjacent for bigrams
("comfortable. I love" → "comfortable love" in Python, missing in JS).
Result on first check: fake probability differed by up to 0.119 on real
review text containing "I". The v3.3 verification had passed only because
its 4 sample texts contained no single-letter words.

Fix (in scripts/fakeDetector.js, shipped in the pack): word unigrams/bigrams
now use `/[a-z0-9]{2,}/g` (sklearn's rule; contractions split, "don't" →
"don"); character grams still use the raw whitespace words (single letters
and apostrophes included), exactly as sklearn's char_wb does.

After the fix: **PASS — JS == Python on 206 samples** (6 hand-picked +
200 random held-out test reviews), max difference 1.8e-15. This fix also
makes the OLD v2 model score correctly — the v3.2 backend was silently
running it with the wrong tokenisation.

## 6. Live test

v3.2 backend copy + v4 model files + fixed fakeDetector.js, POST
/analyse/reviews with the 99 cleaned Poco X8 Pro Flipkart reviews
(reviewlens-reviews-CLEANED.json), compared with the untouched v3.2 backend
on the same file:

| | Old v3.2 | New v4 |
|---|---|---|
| Fake % | 14% (14/98) | 11% (11/98) |
| Genuine rating | 4.4 | 4.4 |
| ML sentiment (pos/neu/neg) | 76/12/12 | 82/7/11 |
| Score / verdict | 10 / Buy | 10 / Buy |

Verdict unchanged; the two models agree closely on real reviews.

## 7. What was NOT done / could not be got
- DIFrauD: rejected (labels not learnable, §2).
- Ott corpus: hotel domain, 1,600 rows — too small and wrong domain.
- Amazon Polarity: 1.1 GB, binary only, no neutral — skipped.
- Kaggle-only datasets (Datafiniti is_fake): not downloaded — no Kaggle
  credentials in this VM, and the label method was unverified.
- No transformer (BERT/RoBERTa/DistilBERT) model: cannot run in the pure-JS
  backend and would be ~250 MB; the TF-IDF + LR models ship as ~3 MB JSON.
- Neutral F1 is still only 0.42 — the ceiling is the noisy Dataset-SA neutral
  labels. A real fix needs cleaner neutral labels (human-labelled or
  rating-3 reviews with verified-neutral text), not more of the same data.
- The v4 fake model is slightly worse than v2 on old GPT-2-style fakes
  (93.1% vs 94.7% on the mexwell slice). If the user only cares about
  old-style fakes, v2 stays better; for today's LLM fakes, v4 is the only
  one that works.

## 8. Files delivered
- `reviewlens_v4_update.zip` — reviewlens/backend/fake_detector.json (v4),
  sentiment.json (v4), fakeDetector.js (fixed tokenisation), analysis.js
  (only the two popup note strings updated to v4 numbers), plus
  UPDATE-v4-READ-FIRST.md with install steps.
- `models/fake_detector_v4.{pkl,json}`, `models/sentiment_v4.{pkl,json}`
- `scripts/train_v4.py` (training), `scripts/verify_v4.js` (JS==Python check),
  `scripts/eval_old_v2.js` (old model on new test data),
  `scripts/fakeDetector.js` (fixed inference JS)
- `data/` — difraud_product_reviews_*.jsonl, DetectAIRev_testing.csv,
  davidberg_sentiment_reviews.csv (downloaded this run; old CSVs were read
  from ~/workspace/reviewlens_ml/data/raw/ and not copied)
- `train_v4.log`, `train_sentiment2.log` — full training output

## Addendum — 2026-12-09: public datasets found, Colab notebook fully automatic

The user asked MARKI to do everything, including finding the datasets. Two public
Hugging Face mirrors of the Flipkart sentiment data were found and verified:

- `ml-hub/flipkart-reviews-dataset` — 30k train + 10k test, 100% of its unique
  texts are inside the local Dataset-SA.csv (a true 40k-row subset of it).
- `hanaearg/EcommerceSentiment` — 64,020 rows, Text + Sentiment; only 123 of its
  texts overlap Dataset-SA (mostly different reviews), with far better neutral
  coverage (9,472 neutral vs Dataset-SA's ~5%).

Public-only sentiment model (ml-hub 40k + hanaearg 64k + davidberg 4k, same
word+char TF-IDF + LR recipe, C=1.0 best): combined test accuracy **80.75%**,
neutral F1 **0.4729** (better than v4's 0.42). Per-source: mlhub 90.81%,
hanaearg 76.29% (its labels are noisier/harder), davidberg 75.93%.
Model: `models/sentiment_public.json` (3.6 MB). It was NOT shipped in place of
v4 sentiment (88.07%) because overall accuracy is lower; the trade is
zero-login convenience vs a few accuracy points, with better neutral detection.

The Colab notebook (`ReviewLens-Train-on-Colab.ipynb`) now downloads ALL datasets
automatically from public Hugging Face links — no upload, no Kaggle login.
A `train_test_split` unpacking bug found in the first notebook draft was fixed.

Mixed model tried (Dataset-SA 80k + hanaearg 64k + davidberg 4k, C=4.0 best):
combined test accuracy **83.46%**, neutral F1 **0.4883** — neutral detection clearly
better than v4 (0.42; on the Dataset-SA slice alone neutral F1 0.525), but overall
accuracy lower than v4's 88.07% because hanaearg's labels are harder/noisier
(77.51% per-source). NOT shipped: v4 stays the model in reviewlens_COMPLETE_v4.zip.
Trade-off recorded for the user: if neutral detection matters more than overall
accuracy, the mixed recipe is the better choice.
