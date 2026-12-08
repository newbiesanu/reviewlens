# ReviewLens Backend

Node.js backend using **only built-in modules** (http + global fetch) — no `npm install` needed.

## Run
```bash
cd backend
node server.js          # http://localhost:8787  (or PORT=9000 node server.js)
```

## Endpoints
- `GET  /health` → `{ok:true, service:"reviewlens-backend"}`
- `POST /analyse` body `{"url":"https://www.amazon.in/..."}` → detects platform (Amazon/Flipkart/Myntra/Other), fetches the product page with a browser User-Agent (9s timeout), extracts title, overall rating and review texts (best-effort: JSON-LD `reviewBody`, then heuristic sentence mining), then runs the analysis engine. Results cached in-memory for 10 minutes.
- `POST /analyse/demo` → runs the full analysis engine on realistic built-in sample reviews, so the whole pipeline is testable offline.
- `POST /analyse/reviews` body `{platform,title,rating,ratingsCount,reviewsCount,price,photoReviewCount,priorities,reviews:[{text,rating?,date?,hasPhoto?}]}` → analyses reviews the extension extracted from the rendered page (v2.0: dates feed the trend engine, `photoReviewCount` feeds the reality check, `priorities` personalise the verdict, `price` passes through).
- All three analysis endpoints accept `{priorities:["quality","sizeFit",…]}` and return the v2.0 fields: `personalised`, `trend`, `trust`, `returnRisk`, `realityCheck`, `aspectScores`, `allReviews`, and `price` (from price-specific markup only).

## Analysis engine (`analysis.js`)
No external AI key. Sentiment lexicon (positive/negative word lists, blended with star ratings when present), aspect extraction (quality, value, size/fit, delivery, comfort, durability, packaging) for pros/cons, repeated-complaint detection, rating distribution (real counts from the actual reviews — never estimated when any review carries a rating), and a 0–10 verdict score → **Buy (≥7.5) / Worth It (≥6) / Think Twice (≥4.5) / Avoid (<4.5)**, with a confidence level based on sample size. **Newly launched products (1–2 reviews) never get a Buy/Avoid guess**: the verdict is `Not enough data` and only the aggregate message is shown — genuinity cannot be guaranteed from so few reviews.

## Limitations
Sites frequently block automated fetching (403/captcha/login walls) and load reviews via JavaScript, so extraction is **best-effort**. When too few reviews are found, the API still returns the analysis of what was found plus an honest `note`, and the extension falls back to clearly-labelled demo data.
