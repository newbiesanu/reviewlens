"""ReviewLens v2.4 backend edge-case tests — run against a live backend.
Every case must return HTTP 200 with ok:true (or a clean ok:false for bad
requests) and never crash the server. The server must still answer /health
after the malformed cases.
"""
import json, subprocess, sys, time, urllib.request, urllib.error

BASE = "http://localhost:8787"
FAILS = []

def post(path, body, raw=False):
    data = body if raw else json.dumps(body).encode()
    req = urllib.request.Request(BASE + path, data=data,
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.load(r)
    except urllib.error.HTTPError as e:
        return e.code, json.load(e)
    except Exception as e:
        return None, {"error": str(e)}

def check(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + ((" — " + str(detail)) if detail and not cond else ""))
    if not cond:
        FAILS.append(name)

R = lambda t, rating: {"text": t, "rating": rating}

# 1. zero reviews
s, d = post("/analyse/reviews", {"platform": "Flipkart", "title": "X", "reviews": []})
check("0 reviews: ok + lowData + no verdict", s == 200 and d.get("ok") and d.get("lowData") is True
      and d.get("verdict") == "Not enough data" and d.get("score") is None, d)
# 2. one review
s, d = post("/analyse/reviews", {"platform": "Flipkart", "title": "X", "reviews": [R("Great product, loved it", 5)]})
check("1 review: lowData, no score", s == 200 and d.get("lowData") is True and d.get("score") is None, d)
# 3. three reviews -> NOT lowData, Low confidence, computed verdict
s, d = post("/analyse/reviews", {"platform": "Flipkart", "title": "X", "reviews": [
    R("Amazing quality, very comfortable and durable", 5),
    R("Good value for money, fits well", 4),
    R("Terrible, broke in a week, waste of money", 1)]})
check("3 reviews: not lowData, has score+verdict", s == 200 and d.get("lowData") is False
      and d.get("score") is not None and d.get("confidence") == "Low", d)
# 4. reviews: null
s, d = post("/analyse/reviews", {"platform": "Flipkart", "title": "X", "reviews": None})
check("reviews null: ok, 0 analysed", s == 200 and d.get("ok") and d.get("reviewCount") == 0, d)
# 5. reviews: not an array
s, d = post("/analyse/reviews", {"platform": "Flipkart", "title": "X", "reviews": "not an array"})
check("reviews string: ok, 0 analysed", s == 200 and d.get("ok") and d.get("reviewCount") == 0, d)
# 6. reviews field missing entirely
s, d = post("/analyse/reviews", {"platform": "Flipkart", "title": "X"})
check("reviews missing: ok, 0 analysed", s == 200 and d.get("ok") and d.get("reviewCount") == 0, d)
# 7. junk entries: nulls, empty text, missing rating, rating 9, rating "5", numbers
s, d = post("/analyse/reviews", {"platform": "Flipkart", "title": "X", "reviews": [
    None, {}, {"text": ""}, {"text": "  "}, {"text": "ok"}, {"text": "Real review, good quality product", "rating": 9},
    {"text": "Another real review, comfortable and nice", "rating": "5"},
    {"text": "Third real review, value for money", "rating": 4}, 42, "plain string review here"]})
check("junk entries: only valid reviews counted", s == 200 and d.get("ok") and d.get("reviewCount") == 4, d)
# (4, not 3: the plain string "plain string review here" IS a valid review;
# nulls, {}, empty text, "ok", and the number 42 are correctly dropped)
# 8. malformed JSON body -> clean 500 ok:false, server survives
s, d = post("/analyse/reviews", b"{not json", raw=True)
check("malformed JSON: clean error, no crash", s == 500 and d.get("ok") is False, (s, d))
# 9. server still alive after malformed input
try:
    with urllib.request.urlopen(BASE + "/health", timeout=5) as r:
        h = json.load(r)
    check("server alive after bad input", h.get("ok") is True, h)
except Exception as e:
    check("server alive after bad input", False, e)
# 10. 400 identical reviews -> deduped, capped, still ok
s, d = post("/analyse/reviews", {"platform": "Flipkart", "title": "X",
      "reviews": [R("Excellent product, very good quality and comfortable", 5)] * 400})
check("400 identical: deduped to few, ok", s == 200 and d.get("ok") and d.get("reviewCount", 999) < 10, d)
# 11. HTML/script injection in review text -> returned, popup escapes it
s, d = post("/analyse/reviews", {"platform": "Flipkart", "title": "X", "reviews": [
    R("<script>alert(1)</script> Great product really good", 5),
    R("Nice <img src=x onerror=alert(2)> quality product", 5),
    R("Good value, comfortable fit and durable", 4)]})
check("HTML in text: ok, text kept raw (popup escapes)", s == 200 and d.get("ok") and d.get("reviewCount") == 3, d)
# 12. distribution for 2 reviews is REAL counts (both 5-star -> 100% 5-star)
s, d = post("/analyse/reviews", {"platform": "Flipkart", "title": "X", "rating": 5, "reviews": [
    R("Amazing sound quality, battery lasts long", 5), R("Awesome product loved it", 5)]})
dist = {r["star"]: r["percent"] for r in d.get("ratingDistribution", [])}
check("2-review distribution is real (5-star 100%)", dist.get(5) == 100 and dist.get(4) == 0, dist)
# 13. /analyse/demo still works (old demo endpoint)
s, d = post("/analyse/demo", {})
check("/analyse/demo works", s == 200 and d.get("ok") and d.get("demo") is True, d)
# 14. /analyse with bad URL -> clean 400
s, d = post("/analyse", {"url": "not a url"})
check("/analyse bad URL: clean 400", s == 400 and d.get("ok") is False, (s, d))
# 15. unknown route -> 404
try:
    with urllib.request.urlopen(BASE + "/nope", timeout=5) as r:
        check("unknown route 404", r.status == 404)
except urllib.error.HTTPError as e:
    check("unknown route 404", e.code == 404, e.code)

print()
print("FAILURES:", FAILS if FAILS else "none — all backend edge cases pass")
sys.exit(1 if FAILS else 0)
