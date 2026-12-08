"""Generate Demo A: a full-detail demo product with ~140 reviews.
Runs them through the REAL backend and saves the real analysis response,
so the popup demo shows genuine computed values (aspects, complaints with
quotes, trend, trust, ML sentiment) — not hand-written numbers.
Product: StrideFlex Running Shoes for Men (keeps the existing demo product).
"""
import json, random, subprocess, time, urllib.request

random.seed(42)
openers = ['Bought these for my morning runs', 'Ordered during the sale', 'Got these for daily walking',
           'Picked these up for the gym', 'My brother recommended these', 'Needed new running shoes',
           'Saw the offer and ordered', 'After a lot of research I chose these']
pos_mids = ['very comfortable for long runs, cushioning is excellent', 'lightweight and breathable, perfect for summer runs',
            'good grip on the road even in rain', 'fits true to size and looks stylish',
            'amazing value for money, premium quality at this price', 'sole is durable and the build quality is superb',
            'no pain even after 5km, highly recommended', 'best shoes I have bought in years, extremely comfortable',
            'superb comfort and great looks, love them', 'excellent quality, soft inner lining, wonderful product']
neg_mids = ['size runs small, order one size up, very disappointing', 'sole started coming off in a month, terrible quality',
            'stitching is poor and the shoe tore within weeks', 'very uncomfortable, hurts my feet, worst purchase',
            'colour looks completely different from the photos, cheated', 'not worth the price at all, waste of money',
            'faded badly after two washes, poor quality', 'delivery was very late and the box was damaged',
            'feels cheap and flimsy, broke in a month', 'slippery on wet roads, dangerous, do not buy']
neu_mids = ['ok for the price, average product', 'does the job, nothing special',
            'decent for daily use, fine for walking', 'average quality, works as expected']
pos_closers = ['overall very happy with it', 'would definitely buy again', 'loved it, worth every rupee',
               'highly recommended to everyone', 'superb product, fully satisfied']
neg_closers = ['very disappointed overall', 'will return it, do not recommend', 'regret buying this',
               'waste of money, avoid it', 'extremely unhappy with this purchase']
neu_closers = ['not bad for the price', 'ok overall, nothing great']

reviews = []
# 140 reviews over ~6 months (2026-06 to 2026-11); recent ones slightly worse
# so the trend card has something real to show.
for i in range(140):
    month = 6 + (i * 6 // 140)  # Jun..Nov
    day = random.randint(1, 28)
    date = f"2026-{month:02d}-{day:02d}"
    recent = month >= 10
    r = random.random()
    if recent:
        rating = 5 if r < 0.45 else (4 if r < 0.60 else (1 if r < 0.80 else (2 if r < 0.90 else 3)))
    else:
        rating = 5 if r < 0.55 else (4 if r < 0.75 else (1 if r < 0.88 else (2 if r < 0.95 else 3)))
    if rating >= 4:
        mid = random.choice(pos_mids)
    elif rating <= 2:
        mid = random.choice(neg_mids)
    else:
        mid = random.choice(neu_mids)
    closer = random.choice(pos_closers) if rating >= 4 else (random.choice(neg_closers) if rating <= 2 else random.choice(neu_closers))
    text = f"{random.choice(openers)} and {mid}, {closer} after {random.randint(2, 40)} days of use."
    reviews.append({"text": text, "rating": rating, "date": date,
                    "helpful": random.randint(0, 180) if random.random() < 0.4 else 0})

payload = {
    "platform": "Amazon",
    "title": "StrideFlex Running Shoes for Men — Lightweight, Breathable (Demo Product)",
    "rating": 4.1,
    "reviews": reviews,
    "url": "https://www.amazon.in/dp/DEMO123456",
    "price": 2499,
    "photoReviewCount": 18,
}
req = urllib.request.Request(
    "http://localhost:8787/analyse/reviews",
    data=json.dumps(payload).encode(),
    headers={"Content-Type": "application/json"},
)
with urllib.request.urlopen(req, timeout=60) as resp:
    data = json.load(resp)

print("reviewCount:", data["reviewCount"], "| score:", data["score"], "| verdict:", data["verdict"],
      "| confidence:", data["confidence"], "| lowData:", data.get("lowData"))
print("sentiment:", data["sentiment"], "| mlSentiment:", data.get("mlSentiment"))
print("aspects:", {k: (v["score"], v["mentions"]) for k, v in data["aspectScores"].items()})
print("complaints:", data["complaints"])
print("trend:", data["trend"]["available"], data["trend"].get("note", "")[:100])
print("trust:", data["trust"]["score"], data["trust"]["level"], "| mlFake:", data["mlFake"])
print("genuineRating:", data["genuineRating"], "| overallRating:", data["overallRating"])
print("topReviews:", len(data["topReviews"]), "| critical:", len(data["criticalReviews"]),
      "| allReviews:", len(data["allReviews"]))
json.dump(data, open("/tmp/demo_full_response.json", "w"), indent=1)
print("saved /tmp/demo_full_response.json")
