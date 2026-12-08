# ReviewLens — Should You Buy It?

**ReviewLens is a Chrome extension + local Node backend that reads customer reviews on the Amazon / Flipkart / Myntra product page you have open, checks them for fake and suspicious patterns, and gives a clear, explainable verdict: Buy / Worth It / Think Twice / Avoid — with the reasons.**

> "Don't trust the stars. Trust the reality." — every number shown comes only from the reviews actually analysed. Nothing is invented.

## What it does

- **Automatic review fetching** — open a product page and up to 400 reviews are fetched in the background (no clicking through review pages). The popup analyses by itself when you open it.
- **ML fake-review detection** — TF-IDF + Logistic Regression trained on ~79k labelled reviews. It spots modern AI-written fakes (94.95% accuracy on them; the previous model scored 52.67%) and computes a genuine, fake-adjusted rating.
- **ML sentiment** — trained on ~62k reviews (88.07% test accuracy), shown next to the rule-based sentiment as a second opinion.
- **Explainable verdict** — a 0–10 score with per-aspect breakdowns (Quality, Value, Size/Fit, Comfort, Durability…), top complaints with a real buyer quote each, why-this-verdict reasons, trust score, quality-over-time trend, return risk, and a personalised verdict for what matters to you.
- **Honest about small samples (cold start)** — a newly launched product with 1–2 reviews gets **no Buy/Avoid guess at all**. The verdict is `Not enough data`, the score is a dash, and only an aggregate message is shown: genuinity cannot be guaranteed from so few reviews. What *is* shown is what could actually be checked — each review's fake score, verified purchase, and timing.
- **Pro mode (free in beta)** — price-history chart from your own checks, watch alerts (price drop / 30+ reviews), full-report download, review filters, and Ask-about-this-product (finds matching buyer quotes — quotes only, no AI guesses).
- **Compare platforms** — paste the same product from another marketplace and compare price + verdict.
- **Export** — download the analysed reviews as JSON and open them in the AI Product Reality Checker.

## Try it without a link (the two demos)

Load the extension, click its icon, and use the two demo buttons — both work offline, because the demo data is real backend output embedded in the popup:

1. **Full product demo** — 117 analysed reviews, score 8.3, Buy, High confidence. Every detail section is visible.
2. **Newly launched product demo** — only 2 reviews. No score, no verdict, only the "cannot guarantee" message. This is the cold-start answer for the project review.

## Run it (Windows)

1. **Start the backend** — in `reviewlens/`, double-click `START-ReviewLens.bat`. A black window opens saying `ReviewLens backend listening on http://localhost:8787`. Keep it open while you use ReviewLens.
2. **Load the extension** — Chrome → `chrome://extensions` → Developer mode ON → **Load unpacked** → select `reviewlens/extension`. It should show **ReviewLens 2.4.0**.
3. Open any Flipkart / Amazon / Myntra product page, wait a few seconds — the badge changes to "✓ N reviews ready". Click the ReviewLens icon for the verdict.

No `npm install` needed: the backend uses only Node's built-in modules. Requires Node.js 18+.

## Deploy it live (so the extension works without your laptop)

The backend is a plain Node server, so it runs on any free Node host. `render.yaml` at the repo root deploys it to [Render](https://render.com) (free tier):

1. Push this repo to GitHub.
2. In Render: **New → Web Service → connect this repo**. Render reads `render.yaml` (`node server.js`, no build step).
3. Copy the live URL (e.g. `https://reviewlens-backend.onrender.com`) and set it as the `API` base in `reviewlens/extension/popup.js`, then reload the extension.

Note: GitHub Pages cannot run this backend — it only hosts static pages. GitHub stores the code; Render (or Railway / Fly.io) runs it.

## Project structure

```
reviewlens/
  backend/          Node backend (built-in modules only) + trained ML models
    server.js       HTTP API: /health, /analyse, /analyse/demo, /analyse/reviews
    analysis.js     analysis engine: sentiment, aspects, complaints, trust, trend,
                    return risk, personalised verdict, low-data ("Not enough data") rule
    fakeDetector.js pure-JS inference for the fake-review model
    fake_detector.json / sentiment.json   exported TF-IDF + Logistic Regression models
  extension/        Chrome extension, Manifest V3 (version 2.4.0)
    popup.html / popup.css / popup.js    verdict UI, detail view, demos, Pro features
    content.js      reads reviews from the rendered product page, auto-fetch + retries
    background.js   service worker (badge)
    icons/          navy + teal brand icons
  START-ReviewLens.bat   one-click backend starter (Windows)
training/
  train_v4.py              trains both models (fake detector + sentiment)
  TRAINING-REPORT.md       datasets, recipes, results, honest limitations
  ReviewLens-Train-on-Colab.ipynb   same training, runnable in Google Colab (no login needed for datasets)
  test_backend_edge_cases.py   15 live backend edge-case tests (0/1/3 reviews, malformed input, …)
  test_popup_render.js         44 fake-DOM popup render tests (demos, low-data, Pro on/off, …)
  gen_demo_full.py             generates the 117-review demo from the real backend
```

## How the models were trained

See [`training/TRAINING-REPORT.md`](training/TRAINING-REPORT.md) for datasets, recipes and full results. In short:

| Model | Recipe | Test accuracy |
|---|---|---|
| Fake detector v4 | word + char TF-IDF + Logistic Regression, 60k features, ~79k rows | **94.02%** overall; **94.95%** on modern AI-written fakes |
| Sentiment v4 | word + char TF-IDF + Logistic Regression, 40k features, ~62k rows | **88.07%** (neutral F1 0.42 — the known weak spot) |

Datasets are public Hugging Face mirrors (no login needed); the Colab notebook downloads them automatically. Raw datasets are not committed to this repo — the notebook fetches them.

## Honest limitations

- Marketplace pages change often; review extraction is best-effort and falls back to clearly-labelled demo data when a page cannot be read.
- The ML models are estimates, not proof — the UI says so wherever a model number appears.
- With fewer than 3 reviews no verdict is given at all (see cold start above).
- The backend has no authentication — it is meant to run locally or as your own hosted service, not as a public API for strangers.

## License

MIT — see [LICENSE](LICENSE).
