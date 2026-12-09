'use strict';
/* ReviewLens popup logic v2.0. Works as an extension popup AND opened as a
 * plain web page (guards around chrome.*). */
const API = 'https://reviewlens-backend-production-87bd3ed6.up.railway.app';
const $ = id => document.getElementById(id);
const hasChrome = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;

// storage wrapper (chrome.storage.local, localStorage fallback for web-page mode)
const store = {
  get(keys) {
    if (hasChrome) return new Promise(r => chrome.storage.local.get(keys, r));
    const out = {}; const list = Array.isArray(keys) ? keys : Object.keys(keys || {});
    for (const k of list) { try { const v = localStorage.getItem('rl_' + k); out[k] = v ? JSON.parse(v) : (keys && keys[k]); } catch (e) { out[k] = keys && keys[k]; } }
    return Promise.resolve(out);
  },
  set(obj) {
    if (hasChrome) return new Promise(r => chrome.storage.local.set(obj, r));
    for (const [k, v] of Object.entries(obj)) { try { localStorage.setItem('rl_' + k, JSON.stringify(v)); } catch (e) {} }
    return Promise.resolve();
  },
  remove(keys) { if (hasChrome) chrome.storage.local.remove(keys); }
};

// ---- user state: priorities + Pro mode (persisted) ----
let priorities = [];
let proMode = false;
document.querySelectorAll('.prioChip').forEach(ch => ch.addEventListener('click', () => {
  const p = ch.dataset.prio;
  priorities = priorities.includes(p) ? priorities.filter(x => x !== p) : [...priorities, p];
  ch.classList.toggle('on', priorities.includes(p));
  store.set({ rlPriorities: priorities });
  if (lastResult) render(lastResult, lastResult.demo); // re-render note instantly; scores refresh on next analyse
}));
$('proToggle').addEventListener('change', () => {
  proMode = $('proToggle').checked;
  store.set({ rlPro: proMode });
  if (lastResult) render(lastResult, lastResult.demo);
});
store.get({ rlPriorities: [], rlPro: false }).then(res => {
  priorities = Array.isArray(res.rlPriorities) ? res.rlPriorities : [];
  document.querySelectorAll('.prioChip').forEach(ch => ch.classList.toggle('on', priorities.includes(ch.dataset.prio)));
  proMode = !!res.rlPro; $('proToggle').checked = proMode;
});

// ---- v2.4 demos: real backend output, embedded so the demo works offline ----
// Demo A — full detail: 117 analysed reviews (sample data, computed by the real engine).
const DEMO_FALLBACK = {"ok":true,"demo":true,"source":"demo","platform":"Amazon","url":"https://www.amazon.in/dp/DEMO123456","title":"StrideFlex Running Shoes for Men \u2014 Lightweight, Breathable (Demo Product)","fetched":true,"note":"Demo data \u2014 117 sample reviews for a full-detail demo, analysed by the real engine. Sample data, not a real product.","price":2499,"ratingsCount":null,"reviewsCount":null,"reviewCount":117,"reviewsReceived":140,"duplicatesRemoved":23,"overallRating":3.7,"genuineRating":3.7,"mlFake":{"available":true,"fakePercent":0,"fakeCount":0,"realCount":117,"total":117,"genuineRating":3.7,"shownRating":3.7,"note":"ML estimate trained on ~79k labelled reviews from 2 sources (94.0% test accuracy). Not proof \u2014 check the flagged reviews."},"mlSentiment":{"available":true,"positive":62,"neutral":15,"negative":23,"counts":{"positive":72,"neutral":18,"negative":27},"avgProbs":{"positive":0.577,"neutral":0.208,"negative":0.215},"total":117,"note":"ML sentiment trained on ~62k reviews from 5 sources (88.1% test accuracy). Hinglish lexicon sentiment is kept alongside it."},"buyReasons":["Genuine rating ~3.7\u2605 \u2014 only 0% of reviews look fake, so the shown rating looks trustworthy.","Why buy: Quality praised in 20 reviews.","Why buy: Value for money praised in 25 reviews.","Why buy: Comfort praised in 51 reviews.","Why think twice: Durability criticised in 9 reviews.","Why think twice: Delivery criticised in 4 reviews.","Why think twice: Packaging criticised in 4 reviews.","\u26a0\ufe0f Quality may be dropping: recent reviews average 3.2\u2605 vs 3.9\u2605 earlier."],"sentiment":{"positive":70,"neutral":3,"negative":27},"pros":["Quality praised in 20 reviews","Value for money praised in 25 reviews","Comfort praised in 51 reviews","Size / fit praised in 9 reviews"],"cons":["Durability criticised in 9 reviews","Delivery criticised in 4 reviews","Packaging criticised in 4 reviews"],"complaints":[{"label":"Quality","count":12,"example":"Ordered during the sale and stitching is poor and the shoe tore within weeks, regret buying this after 8 days of use."},{"label":"Durability","count":9,"example":"Bought these for my morning runs and feels cheap and flimsy, broke in a month, will return it, do not recommend after 34 days of use."},{"label":"Value for money","count":7,"example":"Bought these for my morning runs and feels cheap and flimsy, broke in a month, will return it, do not recommend after 34 days of use."},{"label":"poor quality","count":6,"example":"Got these for daily walking and faded badly after two washes, poor quality, very disappointed overall after 23 days of use."},{"label":"Delivery","count":4,"example":"After a lot of research I chose these and delivery was very late and the box was damaged, will return it, do not recommend after 37 days of\u2026"},{"label":"Packaging","count":4,"example":"After a lot of research I chose these and delivery was very late and the box was damaged, will return it, do not recommend after 37 days of\u2026"}],"ratingDistribution":[{"star":5,"percent":44},{"star":4,"percent":22},{"star":3,"percent":8},{"star":2,"percent":12},{"star":1,"percent":15}],"score":8.3,"verdict":"Buy","confidence":"High","lowData":false,"lowDataNote":null,"personalised":{"score":8.3,"verdict":"Buy","priorities":[],"aspectScores":{"quality":{"score":6.1,"mentions":35,"pos":20,"neg":12},"value":{"score":7.6,"mentions":35,"pos":25,"neg":7},"comfort":{"score":9.4,"mentions":54,"pos":51,"neg":3},"durability":{"score":3.6,"mentions":14,"pos":5,"neg":9},"sizeFit":{"score":8.2,"mentions":11,"pos":9,"neg":2},"delivery":{"score":0,"mentions":4,"pos":0,"neg":4},"packaging":{"score":0,"mentions":4,"pos":0,"neg":4}},"note":"Pick what matters to you above (Quality, Size / fit, \u2026) and this verdict will be weighted for you."},"trend":{"available":true,"datedCount":117,"recentRating":3.2,"olderRating":3.9,"recentPositive":54,"olderPositive":78,"drop":true,"series":[{"avgRating":4.3,"positive":95},{"avgRating":3.8,"positive":75},{"avgRating":3.7,"positive":68},{"avgRating":4,"positive":75},{"avgRating":3.4,"positive":58},{"avgRating":3,"positive":50}],"note":"\u26a0\ufe0f Quality may be dropping: recent reviews average 3.2\u2605 vs 3.9\u2605 earlier."},"trust":{"score":94,"level":"Low","signals":["23 duplicate page-reads removed before analysis (140 read, 117 analysed)","35% of reviews look duplicated or near-identical"],"adjustedRating":3.7,"duplicateRatio":0.35,"genericRatio":0,"mismatchRatio":0,"burstPercent":12,"mlFakePercent":0},"returnRisk":{"percent":4,"sizeIssuePercent":2,"level":"Low","sizingAdvice":"Consider ordering one size up \u2014 several buyers say it runs small.","smallVotes":2,"largeVotes":0},"realityCheck":{"photoReviews":18,"colourComplaints":0,"note":"18 of the reviews read on this page included a customer photo. No colour-difference complaints found."},"aspectScores":{"quality":{"score":6.1,"mentions":35,"pos":20,"neg":12},"value":{"score":7.6,"mentions":35,"pos":25,"neg":7},"comfort":{"score":9.4,"mentions":54,"pos":51,"neg":3},"durability":{"score":3.6,"mentions":14,"pos":5,"neg":9},"sizeFit":{"score":8.2,"mentions":11,"pos":9,"neg":2},"delivery":{"score":0,"mentions":4,"pos":0,"neg":4},"packaging":{"score":0,"mentions":4,"pos":0,"neg":4}},"topReviews":[{"text":"My brother recommended these and excellent quality, soft inner lining, wonderful product, highly recommended to everyone after 4 days of use.","rating":4,"helpful":180,"date":"2026-10-14","kind":"helpful"},{"text":"My brother recommended these and very comfortable for long runs, cushioning is excellent, highly recommended to everyone after 31 days of use.","rating":5,"helpful":178,"date":"2026-07-02","kind":"helpful"},{"text":"Saw the offer and ordered and no pain even after 5km, highly recommended, highly recommended to everyone after 17 days of use.","rating":4,"helpful":176,"date":"2026-08-21","kind":"helpful"}],"criticalReviews":[{"text":"Bought these for my morning runs and delivery was very late and the box was damaged, extremely unhappy with this purchase after 6 days of use.","rating":1,"helpful":175,"date":"2026-11-21","kind":"critical"},{"text":"Bought these for my morning runs and slippery on wet roads, dangerous, do not buy, regret buying this after 7 days of use.","rating":1,"helpful":172,"date":"2026-11-14","kind":"critical"},{"text":"My brother recommended these and stitching is poor and the shoe tore within weeks, very disappointed overall after 26 days of use.","rating":1,"helpful":116,"date":"2026-09-05","kind":"critical"}],"allReviews":[{"text":"Picked these up for the gym and amazing value for money, premium quality at this price, would definitely buy again after 10 days of use.","rating":5,"helpful":0,"date":"2026-06-21","kind":"helpful"},{"text":"Saw the offer and ordered and superb comfort and great looks, love them, overall very happy with it after 4 days of use.","rating":4,"helpful":55,"date":"2026-06-22","kind":"helpful"},{"text":"Picked these up for the gym and very comfortable for long runs, cushioning is excellent, superb product, fully satisfied after 36 days of use.","rating":5,"helpful":0,"date":"2026-06-08","kind":"helpful"},{"text":"Saw the offer and ordered and very comfortable for long runs, cushioning is excellent, would definitely buy again after 23 days of use.","rating":4,"helpful":55,"date":"2026-06-15","kind":"helpful"},{"text":"Ordered during the sale and lightweight and breathable, perfect for summer runs, highly recommended to everyone after 24 days of use.","rating":5,"helpful":0,"date":"2026-06-25","kind":"helpful"},{"text":"Ordered during the sale and very comfortable for long runs, cushioning is excellent, highly recommended to everyone after 26 days of use.","rating":5,"helpful":75,"date":"2026-06-20","kind":"helpful"},{"text":"Picked these up for the gym and sole is durable and the build quality is superb, superb product, fully satisfied after 6 days of use.","rating":4,"helpful":58,"date":"2026-06-27","kind":"helpful"},{"text":"Ordered during the sale and lightweight and breathable, perfect for summer runs, would definitely buy again after 26 days of use.","rating":5,"helpful":162,"date":"2026-06-25","kind":"helpful"},{"text":"Picked these up for the gym and sole is durable and the build quality is superb, loved it, worth every rupee after 19 days of use.","rating":5,"helpful":0,"date":"2026-06-27","kind":"helpful"},{"text":"Picked these up for the gym and excellent quality, soft inner lining, wonderful product, would definitely buy again after 12 days of use.","rating":4,"helpful":0,"date":"2026-06-22","kind":"helpful"},{"text":"Bought these for my morning runs and does the job, nothing special, ok overall, nothing great after 16 days of use.","rating":3,"helpful":0,"date":"2026-06-09","kind":"helpful"},{"text":"Picked these up for the gym and amazing value for money, premium quality at this price, overall very happy with it after 38 days of use.","rating":5,"helpful":0,"date":"2026-06-26","kind":"helpful"},{"text":"After a lot of research I chose these and best shoes I have bought in years, extremely comfortable, highly recommended to everyone after 11 days of use.","rating":5,"helpful":63,"date":"2026-06-11","kind":"helpful"},{"text":"Saw the offer and ordered and amazing value for money, premium quality at this price, superb product, fully satisfied after 39 days of use.","rating":4,"helpful":56,"date":"2026-06-24","kind":"helpful"},{"text":"Ordered during the sale and lightweight and breathable, perfect for summer runs, overall very happy with it after 11 days of use.","rating":5,"helpful":0,"date":"2026-06-05","kind":"helpful"},{"text":"Saw the offer and ordered and excellent quality, soft inner lining, wonderful product, overall very happy with it after 26 days of use.","rating":4,"helpful":0,"date":"2026-06-26","kind":"helpful"},{"text":"Ordered during the sale and superb comfort and great looks, love them, overall very happy with it after 36 days of use.","rating":5,"helpful":0,"date":"2026-06-15","kind":"helpful"},{"text":"Saw the offer and ordered and lightweight and breathable, perfect for summer runs, loved it, worth every rupee after 12 days of use.","rating":4,"helpful":0,"date":"2026-06-25","kind":"helpful"},{"text":"Got these for daily walking and colour looks completely different from the photos, cheated, extremely unhappy with this purchase after 34 days of use.","rating":1,"helpful":0,"date":"2026-06-24","kind":"critical"},{"text":"Picked these up for the gym and superb comfort and great looks, love them, superb product, fully satisfied after 11 days of use.","rating":4,"helpful":41,"date":"2026-06-28","kind":"helpful"},{"text":"After a lot of research I chose these and ok for the price, average product, ok overall, nothing great after 3 days of use.","rating":3,"helpful":92,"date":"2026-06-18","kind":"helpful"},{"text":"Picked these up for the gym and very uncomfortable, hurts my feet, worst purchase, very disappointed overall after 38 days of use.","rating":1,"helpful":0,"date":"2026-06-27","kind":"critical"},{"text":"Got these for daily walking and lightweight and breathable, perfect for summer runs, superb product, fully satisfied after 10 days of use.","rating":4,"helpful":0,"date":"2026-06-03","kind":"helpful"},{"text":"Saw the offer and ordered and superb comfort and great looks, love them, superb product, fully satisfied after 15 days of use.","rating":5,"helpful":0,"date":"2026-06-18","kind":"helpful"},{"text":"Saw the offer and ordered and fits true to size and looks stylish, loved it, worth every rupee after 25 days of use.","rating":4,"helpful":0,"date":"2026-07-25","kind":"helpful"},{"text":"Ordered during the sale and fits true to size and looks stylish, would definitely buy again after 23 days of use.","rating":5,"helpful":141,"date":"2026-07-17","kind":"helpful"},{"text":"Bought these for my morning runs and very comfortable for long runs, cushioning is excellent, overall very happy with it after 16 days of use.","rating":4,"helpful":8,"date":"2026-07-08","kind":"helpful"},{"text":"My brother recommended these and superb comfort and great looks, love them, would definitely buy again after 33 days of use.","rating":5,"helpful":33,"date":"2026-07-28","kind":"helpful"},{"text":"After a lot of research I chose these and slippery on wet roads, dangerous, do not buy, extremely unhappy with this purchase after 17 days of use.","rating":2,"helpful":0,"date":"2026-07-24","kind":"critical"},{"text":"Saw the offer and ordered and lightweight and breathable, perfect for summer runs, overall very happy with it after 24 days of use.","rating":5,"helpful":0,"date":"2026-07-26","kind":"helpful"},{"text":"Bought these for my morning runs and size runs small, order one size up, very disappointing, very disappointed overall after 27 days of use.","rating":1,"helpful":0,"date":"2026-07-15","kind":"critical"},{"text":"Picked these up for the gym and very uncomfortable, hurts my feet, worst purchase, will return it, do not recommend after 36 days of use.","rating":1,"helpful":0,"date":"2026-07-26","kind":"critical"},{"text":"Ordered during the sale and best shoes I have bought in years, extremely comfortable, would definitely buy again after 30 days of use.","rating":5,"helpful":0,"date":"2026-07-14","kind":"helpful"},{"text":"Bought these for my morning runs and very comfortable for long runs, cushioning is excellent, superb product, fully satisfied after 7 days of use.","rating":4,"helpful":0,"date":"2026-07-28","kind":"helpful"},{"text":"After a lot of research I chose these and no pain even after 5km, highly recommended, highly recommended to everyone after 15 days of use.","rating":5,"helpful":0,"date":"2026-07-28","kind":"helpful"},{"text":"My brother recommended these and very comfortable for long runs, cushioning is excellent, highly recommended to everyone after 31 days of use.","rating":5,"helpful":178,"date":"2026-07-02","kind":"helpful"},{"text":"Picked these up for the gym and average quality, works as expected, not bad for the price after 20 days of use.","rating":3,"helpful":14,"date":"2026-07-24","kind":"helpful"},{"text":"Bought these for my morning runs and very comfortable for long runs, cushioning is excellent, loved it, worth every rupee after 5 days of use.","rating":4,"helpful":0,"date":"2026-07-19","kind":"helpful"},{"text":"Bought these for my morning runs and feels cheap and flimsy, broke in a month, will return it, do not recommend after 34 days of use.","rating":2,"helpful":47,"date":"2026-07-17","kind":"critical"},{"text":"Ordered during the sale and fits true to size and looks stylish, highly recommended to everyone after 38 days of use.","rating":4,"helpful":152,"date":"2026-07-03","kind":"helpful"},{"text":"Needed new running shoes and no pain even after 5km, highly recommended, superb product, fully satisfied after 18 days of use.","rating":4,"helpful":80,"date":"2026-07-02","kind":"helpful"},{"text":"After a lot of research I chose these and good grip on the road even in rain, loved it, worth every rupee after 22 days of use.","rating":5,"helpful":0,"date":"2026-07-08","kind":"helpful"},{"text":"Ordered during the sale and excellent quality, soft inner lining, wonderful product, superb product, fully satisfied after 6 days of use.","rating":5,"helpful":0,"date":"2026-07-03","kind":"helpful"},{"text":"Picked these up for the gym and sole is durable and the build quality is superb, overall very happy with it after 25 days of use.","rating":5,"helpful":112,"date":"2026-07-17","kind":"helpful"},{"text":"Bought these for my morning runs and amazing value for money, premium quality at this price, superb product, fully satisfied after 37 days of use.","rating":5,"helpful":169,"date":"2026-07-27","kind":"helpful"},{"text":"Ordered during the sale and stitching is poor and the shoe tore within weeks, regret buying this after 8 days of use.","rating":2,"helpful":0,"date":"2026-07-04","kind":"critical"},{"text":"Needed new running shoes and excellent quality, soft inner lining, wonderful product, would definitely buy again after 15 days of use.","rating":5,"helpful":0,"date":"2026-07-05","kind":"helpful"},{"text":"Bought these for my morning runs and best shoes I have bought in years, extremely comfortable, loved it, worth every rupee after 7 days of use.","rating":5,"helpful":0,"date":"2026-08-28","kind":"helpful"},{"text":"Got these for daily walking and very comfortable for long runs, cushioning is excellent, loved it, worth every rupee after 18 days of use.","rating":5,"helpful":113,"date":"2026-08-27","kind":"helpful"},{"text":"Needed new running shoes and feels cheap and flimsy, broke in a month, very disappointed overall after 39 days of use.","rating":2,"helpful":0,"date":"2026-08-23","kind":"critical"},{"text":"Bought these for my morning runs and amazing value for money, premium quality at this price, loved it, worth every rupee after 24 days of use.","rating":5,"helpful":63,"date":"2026-08-14","kind":"helpful"},{"text":"Got these for daily walking and superb comfort and great looks, love them, highly recommended to everyone after 17 days of use.","rating":5,"helpful":0,"date":"2026-08-22","kind":"helpful"},{"text":"Got these for daily walking and faded badly after two washes, poor quality, very disappointed overall after 23 days of use.","rating":1,"helpful":0,"date":"2026-08-26","kind":"critical"},{"text":"Got these for daily walking and very uncomfortable, hurts my feet, worst purchase, regret buying this after 8 days of use.","rating":1,"helpful":9,"date":"2026-08-14","kind":"critical"},{"text":"Needed new running shoes and fits true to size and looks stylish, highly recommended to everyone after 21 days of use.","rating":5,"helpful":0,"date":"2026-08-28","kind":"helpful"},{"text":"Needed new running shoes and superb comfort and great looks, love them, highly recommended to everyone after 3 days of use.","rating":5,"helpful":66,"date":"2026-08-25","kind":"helpful"},{"text":"Ordered during the sale and faded badly after two washes, poor quality, extremely unhappy with this purchase after 26 days of use.","rating":1,"helpful":0,"date":"2026-08-24","kind":"critical"},{"text":"Picked these up for the gym and no pain even after 5km, highly recommended, overall very happy with it after 25 days of use.","rating":5,"helpful":0,"date":"2026-08-07","kind":"helpful"},{"text":"Ordered during the sale and slippery on wet roads, dangerous, do not buy, regret buying this after 21 days of use.","rating":2,"helpful":0,"date":"2026-08-22","kind":"critical"},{"text":"Got these for daily walking and no pain even after 5km, highly recommended, loved it, worth every rupee after 14 days of use.","rating":5,"helpful":0,"date":"2026-08-22","kind":"helpful"},{"text":"My brother recommended these and good grip on the road even in rain, superb product, fully satisfied after 27 days of use.","rating":4,"helpful":0,"date":"2026-08-13","kind":"helpful"},{"text":"My brother recommended these and lightweight and breathable, perfect for summer runs, would definitely buy again after 16 days of use.","rating":4,"helpful":0,"date":"2026-08-21","kind":"helpful"},{"text":"Saw the offer and ordered and no pain even after 5km, highly recommended, highly recommended to everyone after 17 days of use.","rating":4,"helpful":176,"date":"2026-08-21","kind":"helpful"},{"text":"Picked these up for the gym and sole started coming off in a month, terrible quality, waste of money, avoid it after 13 days of use.","rating":2,"helpful":0,"date":"2026-08-01","kind":"critical"},{"text":"Needed new running shoes and superb comfort and great looks, love them, superb product, fully satisfied after 30 days of use.","rating":5,"helpful":0,"date":"2026-09-26","kind":"helpful"},{"text":"After a lot of research I chose these and faded badly after two washes, poor quality, extremely unhappy with this purchase after 12 days of use.","rating":2,"helpful":0,"date":"2026-09-24","kind":"critical"},{"text":"After a lot of research I chose these and fits true to size and looks stylish, loved it, worth every rupee after 17 days of use.","rating":5,"helpful":19,"date":"2026-09-16","kind":"helpful"},{"text":"Ordered during the sale and good grip on the road even in rain, would definitely buy again after 28 days of use.","rating":5,"helpful":0,"date":"2026-09-08","kind":"helpful"},{"text":"Saw the offer and ordered and size runs small, order one size up, very disappointing, extremely unhappy with this purchase after 32 days of use.","rating":2,"helpful":90,"date":"2026-09-19","kind":"critical"},{"text":"Picked these up for the gym and faded badly after two washes, poor quality, extremely unhappy with this purchase after 33 days of use.","rating":1,"helpful":111,"date":"2026-09-10","kind":"critical"},{"text":"Got these for daily walking and sole is durable and the build quality is superb, highly recommended to everyone after 31 days of use.","rating":5,"helpful":0,"date":"2026-09-16","kind":"helpful"},{"text":"Bought these for my morning runs and no pain even after 5km, highly recommended, superb product, fully satisfied after 7 days of use.","rating":5,"helpful":0,"date":"2026-09-20","kind":"helpful"},{"text":"My brother recommended these and stitching is poor and the shoe tore within weeks, very disappointed overall after 26 days of use.","rating":1,"helpful":116,"date":"2026-09-05","kind":"critical"},{"text":"Saw the offer and ordered and no pain even after 5km, highly recommended, loved it, worth every rupee after 18 days of use.","rating":5,"helpful":0,"date":"2026-09-11","kind":"helpful"},{"text":"Needed new running shoes and superb comfort and great looks, love them, overall very happy with it after 16 days of use.","rating":5,"helpful":0,"date":"2026-09-16","kind":"helpful"},{"text":"Picked these up for the gym and ok for the price, average product, not bad for the price after 14 days of use.","rating":3,"helpful":0,"date":"2026-09-25","kind":"critical"},{"text":"Ordered during the sale and good grip on the road even in rain, highly recommended to everyone after 38 days of use.","rating":5,"helpful":0,"date":"2026-09-20","kind":"helpful"},{"text":"Ordered during the sale and sole is durable and the build quality is superb, would definitely buy again after 12 days of use.","rating":4,"helpful":0,"date":"2026-09-15","kind":"helpful"},{"text":"My brother recommended these and fits true to size and looks stylish, overall very happy with it after 40 days of use.","rating":5,"helpful":0,"date":"2026-09-07","kind":"helpful"},{"text":"Saw the offer and ordered and ok for the price, average product, ok overall, nothing great after 25 days of use.","rating":3,"helpful":165,"date":"2026-09-26","kind":"helpful"},{"text":"Ordered during the sale and no pain even after 5km, highly recommended, highly recommended to everyone after 29 days of use.","rating":5,"helpful":0,"date":"2026-09-11","kind":"helpful"},{"text":"After a lot of research I chose these and delivery was very late and the box was damaged, will return it, do not recommend after 37 days of use.","rating":2,"helpful":48,"date":"2026-11-14","kind":"critical"},{"text":"After a lot of research I chose these and superb comfort and great looks, love them, highly recommended to everyone after 29 days of use.","rating":5,"helpful":0,"date":"2026-09-21","kind":"helpful"},{"text":"Bought these for my morning runs and faded badly after two washes, poor quality, regret buying this after 33 days of use.","rating":1,"helpful":0,"date":"2026-10-19","kind":"critical"},{"text":"After a lot of research I chose these and feels cheap and flimsy, broke in a month, very disappointed overall after 7 days of use.","rating":2,"helpful":82,"date":"2026-11-13","kind":"critical"},{"text":"After a lot of research I chose these and fits true to size and looks stylish, highly recommended to everyone after 30 days of use.","rating":4,"helpful":0,"date":"2026-10-16","kind":"helpful"},{"text":"My brother recommended these and no pain even after 5km, highly recommended, would definitely buy again after 39 days of use.","rating":5,"helpful":141,"date":"2026-10-03","kind":"helpful"},{"text":"Needed new running shoes and superb comfort and great looks, love them, loved it, worth every rupee after 31 days of use.","rating":5,"helpful":64,"date":"2026-10-17","kind":"helpful"},{"text":"Ordered during the sale and fits true to size and looks stylish, loved it, worth every rupee after 36 days of use.","rating":5,"helpful":0,"date":"2026-10-08","kind":"helpful"},{"text":"Bought these for my morning runs and stitching is poor and the shoe tore within weeks, regret buying this after 5 days of use.","rating":1,"helpful":0,"date":"2026-10-01","kind":"critical"},{"text":"Bought these for my morning runs and average quality, works as expected, not bad for the price after 38 days of use.","rating":3,"helpful":122,"date":"2026-10-23","kind":"helpful"},{"text":"After a lot of research I chose these and very comfortable for long runs, cushioning is excellent, loved it, worth every rupee after 9 days of use.","rating":5,"helpful":0,"date":"2026-10-15","kind":"helpful"},{"text":"Got these for daily walking and excellent quality, soft inner lining, wonderful product, overall very happy with it after 11 days of use.","rating":4,"helpful":0,"date":"2026-10-13","kind":"helpful"},{"text":"Ordered during the sale and excellent quality, soft inner lining, wonderful product, overall very happy with it after 15 days of use.","rating":5,"helpful":0,"date":"2026-10-14","kind":"helpful"},{"text":"Got these for daily walking and stitching is poor and the shoe tore within weeks, will return it, do not recommend after 37 days of use.","rating":1,"helpful":0,"date":"2026-10-09","kind":"critical"},{"text":"My brother recommended these and excellent quality, soft inner lining, wonderful product, highly recommended to everyone after 4 days of use.","rating":4,"helpful":180,"date":"2026-10-14","kind":"helpful"},{"text":"Picked these up for the gym and delivery was very late and the box was damaged, very disappointed overall after 18 days of use.","rating":1,"helpful":0,"date":"2026-10-10","kind":"critical"},{"text":"Got these for daily walking and sole started coming off in a month, terrible quality, very disappointed overall after 21 days of use.","rating":2,"helpful":0,"date":"2026-10-09","kind":"critical"},{"text":"Ordered during the sale and amazing value for money, premium quality at this price, highly recommended to everyone after 31 days of use.","rating":4,"helpful":0,"date":"2026-10-27","kind":"helpful"},{"text":"After a lot of research I chose these and amazing value for money, premium quality at this price, superb product, fully satisfied after 30 days of use.","rating":5,"helpful":10,"date":"2026-10-23","kind":"helpful"},{"text":"Bought these for my morning runs and slippery on wet roads, dangerous, do not buy, regret buying this after 7 days of use.","rating":1,"helpful":172,"date":"2026-11-14","kind":"critical"},{"text":"My brother recommended these and slippery on wet roads, dangerous, do not buy, very disappointed overall after 38 days of use.","rating":2,"helpful":44,"date":"2026-11-27","kind":"critical"},{"text":"Got these for daily walking and best shoes I have bought in years, extremely comfortable, loved it, worth every rupee after 39 days of use.","rating":4,"helpful":0,"date":"2026-11-16","kind":"helpful"},{"text":"Needed new running shoes and lightweight and breathable, perfect for summer runs, highly recommended to everyone after 28 days of use.","rating":4,"helpful":171,"date":"2026-11-27","kind":"helpful"},{"text":"After a lot of research I chose these and not worth the price at all, waste of money, waste of money, avoid it after 20 days of use.","rating":2,"helpful":0,"date":"2026-11-04","kind":"critical"},{"text":"After a lot of research I chose these and average quality, works as expected, not bad for the price after 28 days of use.","rating":3,"helpful":132,"date":"2026-11-04","kind":"helpful"},{"text":"Bought these for my morning runs and delivery was very late and the box was damaged, waste of money, avoid it after 15 days of use.","rating":1,"helpful":33,"date":"2026-11-12","kind":"critical"},{"text":"Bought these for my morning runs and best shoes I have bought in years, extremely comfortable, overall very happy with it after 40 days of use.","rating":5,"helpful":0,"date":"2026-11-10","kind":"helpful"},{"text":"My brother recommended these and does the job, nothing special, ok overall, nothing great after 34 days of use.","rating":3,"helpful":0,"date":"2026-11-15","kind":"helpful"},{"text":"My brother recommended these and good grip on the road even in rain, overall very happy with it after 28 days of use.","rating":4,"helpful":129,"date":"2026-11-20","kind":"helpful"},{"text":"After a lot of research I chose these and colour looks completely different from the photos, cheated, regret buying this after 11 days of use.","rating":2,"helpful":0,"date":"2026-11-09","kind":"critical"},{"text":"Saw the offer and ordered and fits true to size and looks stylish, superb product, fully satisfied after 16 days of use.","rating":5,"helpful":0,"date":"2026-11-28","kind":"helpful"},{"text":"Ordered during the sale and excellent quality, soft inner lining, wonderful product, loved it, worth every rupee after 30 days of use.","rating":5,"helpful":116,"date":"2026-11-02","kind":"helpful"},{"text":"Ordered during the sale and faded badly after two washes, poor quality, will return it, do not recommend after 32 days of use.","rating":1,"helpful":0,"date":"2026-11-01","kind":"critical"},{"text":"Needed new running shoes and no pain even after 5km, highly recommended, overall very happy with it after 36 days of use.","rating":5,"helpful":81,"date":"2026-11-09","kind":"helpful"},{"text":"Bought these for my morning runs and delivery was very late and the box was damaged, extremely unhappy with this purchase after 6 days of use.","rating":1,"helpful":175,"date":"2026-11-21","kind":"critical"},{"text":"Ordered during the sale and ok for the price, average product, ok overall, nothing great after 8 days of use.","rating":3,"helpful":0,"date":"2026-11-10","kind":"helpful"}],"reviewsAnalysed":117};

// Demo B — newly launched product: only 2 reviews. The backend gives no Buy/Avoid
// verdict here (lowData) — the popup shows only the aggregate 'cannot guarantee' message.
const DEMO_NEW_LAUNCH = {"ok":true,"demo":true,"source":"demo","platform":"Flipkart","url":"https://www.flipkart.com/nebula-air-x9/p/itm0000000001","title":"Nebula Air X9 Wireless Earbuds (New Launch)","fetched":true,"note":"Demo data \u2014 a newly launched product with only 2 reviews. No verdict is given: genuinity cannot be guaranteed from 2 reviews.","price":null,"ratingsCount":null,"reviewsCount":null,"reviewCount":2,"reviewsReceived":2,"duplicatesRemoved":0,"overallRating":5,"genuineRating":5,"mlFake":{"available":true,"fakePercent":0,"fakeCount":0,"realCount":2,"total":2,"genuineRating":5,"shownRating":5,"note":"ML estimate trained on ~79k labelled reviews from 2 sources (94.0% test accuracy). Not proof \u2014 check the flagged reviews."},"mlSentiment":{"available":true,"positive":100,"neutral":0,"negative":0,"counts":{"positive":2,"neutral":0,"negative":0},"avgProbs":{"positive":1,"neutral":0,"negative":0},"total":2,"note":"ML sentiment trained on ~62k reviews from 5 sources (88.1% test accuracy). Hinglish lexicon sentiment is kept alongside it."},"buyReasons":["Only 2 reviews found \u2014 too few to guarantee genuinity. What we CAN check: each review's fake score, verified purchase, and timing.","Genuine rating ~5\u2605 \u2014 only 0% of reviews look fake, so the shown rating looks trustworthy.","Why buy: Most reviewers are happy overall (100% positive)."],"sentiment":{"positive":100,"neutral":0,"negative":0},"pros":["Most reviewers are happy overall (100% positive)"],"cons":[],"complaints":[],"ratingDistribution":[{"star":5,"percent":78},{"star":4,"percent":10},{"star":3,"percent":5},{"star":2,"percent":4},{"star":1,"percent":3}],"score":null,"verdict":"Not enough data","confidence":"Low","lowData":true,"lowDataNote":"Only 2 reviews found for this newly launched product \u2014 too few to guarantee genuinity. No Buy / Avoid verdict is given. What was checked instead: each review's fake score, verified purchase, and timing.","personalised":{"score":null,"verdict":"Not enough data","priorities":[],"aspectScores":{"quality":{"score":10,"mentions":1,"pos":1,"neg":0},"value":{"score":10,"mentions":1,"pos":1,"neg":0},"sizeFit":{"score":10,"mentions":1,"pos":1,"neg":0},"comfort":{"score":10,"mentions":1,"pos":1,"neg":0}},"note":"Only 1-2 reviews exist \u2014 any verdict on this product would be a guess. Check back when more buyers have reviewed it."},"trend":{"available":false,"datedCount":0,"recentRating":null,"olderRating":null,"recentPositive":null,"olderPositive":null,"drop":false,"series":[],"note":"Review dates weren't available on this page \u2014 trend needs at least 8 dated reviews."},"trust":{"score":100,"level":"Low","signals":["No strong fake-review signals found in this sample."],"adjustedRating":5,"duplicateRatio":0,"genericRatio":0,"mismatchRatio":0,"burstPercent":null,"mlFakePercent":0},"returnRisk":{"percent":0,"sizeIssuePercent":0,"level":"Low","sizingAdvice":"No strong sizing signal in these reviews.","smallVotes":0,"largeVotes":0},"realityCheck":{"photoReviews":0,"colourComplaints":0,"note":"0 of the reviews read on this page included a customer photo. No colour-difference complaints found."},"aspectScores":{"quality":{"score":10,"mentions":1,"pos":1,"neg":0},"value":{"score":10,"mentions":1,"pos":1,"neg":0},"sizeFit":{"score":10,"mentions":1,"pos":1,"neg":0},"comfort":{"score":10,"mentions":1,"pos":1,"neg":0}},"topReviews":[{"text":"Amazing sound quality, battery lasts long, very comfortable fit. Got it on launch day, totally worth it.","rating":5,"helpful":0,"date":null,"kind":"helpful"},{"text":"Awesome product loved it","rating":5,"helpful":0,"date":null,"kind":"helpful"}],"criticalReviews":[],"allReviews":[{"text":"Amazing sound quality, battery lasts long, very comfortable fit. Got it on launch day, totally worth it.","rating":5,"helpful":0,"date":null,"kind":"helpful"},{"text":"Awesome product loved it","rating":5,"helpful":0,"date":null,"kind":"helpful"}],"reviewsAnalysed":2};

function detectPlatform(url) {
  const u = String(url || '').toLowerCase();
  if (u.includes('amazon.')) return 'Amazon';
  if (u.includes('flipkart.')) return 'Flipkart';
  if (u.includes('myntra.')) return 'Myntra';
  return url ? 'Other' : '';
}
function updateBadge() {
  const p = detectPlatform($('urlInput').value.trim());
  const b = $('platformBadge');
  if (!p) { b.classList.add('hidden'); return; }
  b.textContent = p; b.className = 'badge ' + p.toLowerCase(); // re-triggers pop animation
}
$('urlInput').addEventListener('input', updateBadge);

// button ripple
$('analyseBtn').addEventListener('click', e => {
  const r = document.createElement('span'); r.className = 'ripple';
  const rect = e.currentTarget.getBoundingClientRect(); const d = Math.max(rect.width, rect.height);
  r.style.width = r.style.height = d + 'px';
  r.style.left = (e.clientX - rect.left - d / 2) + 'px'; r.style.top = (e.clientY - rect.top - d / 2) + 'px';
  e.currentTarget.appendChild(r); setTimeout(() => r.remove(), 600);
});

function showError(msg) {
  const el = $('error'); el.textContent = msg; el.classList.remove('hidden');
  el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; // restart shake
}
function clearError() { $('error').classList.add('hidden'); }
function setLoading(on) {
  $('analyseBtn').disabled = on;
  document.querySelector('.btnLabel').textContent = on ? 'Analysing…' : 'Analyse reviews';
  document.querySelector('.spinner').classList.toggle('hidden', !on);
  $('skeleton').classList.toggle('hidden', !on);
  if (on) $('results').classList.add('hidden');
}

async function postJSON(path, body) {
  const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}), signal: ctrl.signal });
    if (!res.ok) throw new Error('Backend HTTP ' + res.status);
    return await res.json();
  } finally { clearTimeout(to); }
}

// ---- read reviews from the rendered page (content script) ----
// Flipkart renders reviews with JS, so the backend's server-side fetch only
// sees ~1 review. The tab the user has open already has them all in its DOM.
let stashedExtraction = null; // set from chrome.storage (badge click on a product page)

// Match by PRODUCT IDENTITY, not exact URL (Flipkart itm id / pid, Amazon ASIN).
function productKey(u) {
  try {
    const x = new URL(String(u || ''));
    const host = x.hostname.toLowerCase();
    if (host.includes('flipkart.')) {
      const itm = x.pathname.match(/\/(?:p|product-reviews)\/(itm[0-9a-z]+)/i);
      if (itm) return 'flipkart:' + itm[1].toLowerCase();
      const pid = x.searchParams.get('pid');
      if (pid) return 'flipkart:pid:' + pid;
    }
    if (host.includes('amazon.')) {
      const asin = (x.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i) || [])[1];
      if (asin) return 'amazon:' + asin.toUpperCase();
    }
    const segs = x.pathname.split('/').filter(Boolean).slice(0, 3).join('/');
    return 'generic:' + x.origin + '/' + segs;
  } catch (e) { return null; }
}
function sameProductPage(a, b) {
  const ka = productKey(a), kb = productKey(b);
  if (ka && kb) return ka === kb;
  try { const x = new URL(a), y = new URL(b); return x.origin === y.origin && x.pathname === y.pathname; }
  catch (e) { return a === b; }
}
function getActiveTab() {
  return new Promise(res => {
    if (!(hasChrome && chrome.tabs)) return res(null);
    chrome.tabs.query({ active: true, currentWindow: true }, tabs => res((tabs && tabs[0]) || null));
  });
}
function sendExtract(tabId, type) {
  return new Promise(resolve => {
    let done = false; const finish = v => { if (!done) { done = true; resolve(v); } };
    const timeoutMs = type === 'REVIEWLENS_EXTRACT_ALL' ? 240000 : 30000; // all-reviews can fetch up to 40 pages
    const to = setTimeout(() => finish(null), timeoutMs);
    try {
      chrome.tabs.sendMessage(tabId, { type: type || 'REVIEWLENS_EXTRACT' }, resp => {
        clearTimeout(to);
        if (chrome.runtime.lastError) finish(null); else finish(resp || null);
      });
    } catch (e) { clearTimeout(to); finish(null); }
  });
}
async function requestExtraction(tab, type) {
  if (!tab || !tab.id) return null;
  let resp = await sendExtract(tab.id, type);
  if (!resp && hasChrome && chrome.scripting) { // content script not loaded yet — inject, then retry once
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
      await new Promise(r => setTimeout(r, 500));
      resp = await sendExtract(tab.id, type);
    } catch (e) { /* page may not allow injection */ }
  }
  return resp;
}
let lastUrl = '', lastTotalReviews = null, lastResult = null, lastComparison = null; // for Re-analyse / Fetch-all / share / compare
let lastExtraction = null; // v3.2: last page extraction, for Reality Checker export
// v3.2: set this to your published AI Product Reality Checker site URL (no trailing #).
// Leave empty to always use the JSON download + import path.
const RC_SITE_URL = '';

async function renderExtracted(ext, url) {
  // POST page-extracted reviews to the backend analysis engine. Returns true if rendered.
  lastExtraction = ext;
  try {
    const data = await postJSON('/analyse/reviews', {
      platform: ext.platform, title: ext.title, rating: ext.rating,
      ratingsCount: ext.ratingsCount, reviewsCount: ext.reviewsCount,
      reviews: ext.reviews, url: url || ext.url,
      price: (typeof ext.price === 'number') ? ext.price : null,
      photoReviewCount: (typeof ext.photoReviewCount === 'number') ? ext.photoReviewCount : null,
      priorities,
      pagesFetched: ext.pagesFetched || 0, totalReviewsFound: ext.totalReviewsFound || (ext.reviews || []).length
    });
    if (ext.allReviewsNote && data.ok) data.note = (data.note ? data.note + ' ' : '') + ext.allReviewsNote;
    if (!data.ok) throw new Error(data.error || 'Analysis failed');
    data.sourceLabel = 'from this page';
    setLoading(false);
    render(data, false);
    saveHistory(data);
    return true;
  } catch (e) { return false; }
}

// Analyse any URL (page-first when it matches the open tab, else backend).
// Used by the main flow AND by Compare (returns data instead of only rendering).
async function analyseUrlData(url, opts) {
  opts = opts || {};
  if (!opts.skipPage) {
    const tab = await getActiveTab();
    if (tab && tab.url && sameProductPage(tab.url, url)) {
      const ext = await requestExtraction(tab);
      if (ext && ext.reviews && ext.reviews.length >= 3) {
        lastExtraction = ext;
        try {
          const data = await postJSON('/analyse/reviews', {
            platform: ext.platform, title: ext.title, rating: ext.rating,
            ratingsCount: ext.ratingsCount, reviewsCount: ext.reviewsCount,
            reviews: ext.reviews, url, price: ext.price ?? null,
            photoReviewCount: ext.photoReviewCount ?? null, priorities
          });
          if (data.ok) return data;
        } catch (e) { /* fall through to backend */ }
      }
    }
  }
  return postJSON('/analyse', { url, nocache: !!opts.nocache, priorities });
}

async function analyse(url, useDemo, opts) {
  opts = opts || {};
  clearError();
  if (!useDemo && (!url || !/^https?:\/\//i.test(url))) { showError('Paste a valid product link first (https://…).'); return; }
  lastUrl = url || lastUrl;
  lastTotalReviews = null; lastComparison = null;
  $('progress').classList.add('hidden');
  setLoading(true);
  if (!useDemo) {
    if (stashedExtraction && stashedExtraction.reviews && stashedExtraction.reviews.length >= 3 &&
        Date.now() - (stashedExtraction.at || 0) < 10 * 60 * 1000 && sameProductPage(stashedExtraction.url, url)) {
      if (await renderExtracted(stashedExtraction, url)) return;
      setLoading(true);
    }
    const tab = await getActiveTab();
    if (tab && tab.url && sameProductPage(tab.url, url)) {
      const ext = await requestExtraction(tab);
      if (ext && ext.reviews && ext.reviews.length >= 3) {
        if (await renderExtracted(ext, url)) return;
        setLoading(true);
      }
    }
  }
  let data, demoUsed = false;
  try {
    data = useDemo ? await postJSON('/analyse/demo', { priorities }) : await analyseUrlData(url, { nocache: !!opts.nocache, skipPage: true });
    if (!data.ok) throw new Error(data.error || 'Analysis failed');
    if (!useDemo && (!data.reviewCount || data.reviewCount === 0)) { data = await postJSON('/analyse/demo', { priorities }); demoUsed = true; }
  } catch (e) {
    data = { ...DEMO_FALLBACK }; demoUsed = true; // backend unreachable -> demo fallback
  }
  setLoading(false);
  render(data, demoUsed || data.demo);
  saveHistory(data);
}

function animateCount(el, to, suffix) {
  const start = performance.now(), dur = 1100;
  (function tick(now) {
    const p = Math.min(1, (now - start) / dur), eased = 1 - Math.pow(1 - p, 3);
    el.textContent = (to * eased).toFixed(1);
    if (p < 1) requestAnimationFrame(tick);
  })(start);
}
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
const fmtINR = v => '₹' + Number(v).toLocaleString('en-IN');
const verdictClass = v => ({ 'Buy': 'buy', 'Worth It': 'worth', 'Think Twice': 'think', 'Avoid': 'avoid' }[v] || '');
const ASPECT_LABELS = { quality: 'Quality', value: 'Value for money', sizeFit: 'Size / fit', delivery: 'Delivery', comfort: 'Comfort', durability: 'Durability', packaging: 'Packaging' };

// ---- price tracking (user's own check history, chrome.storage) ----
async function trackPrice(d) {
  const chip = $('priceChip');
  const ph = $('priceHistory');
  chip.classList.add('hidden'); chip.className = 'priceChip hidden';
  if (ph) ph.classList.add('hidden');
  if (!d.price) { $('priceLine').classList.add('hidden'); return; }
  $('priceLine').textContent = 'Price now: ' + fmtINR(d.price) + (d.platform ? ' on ' + d.platform : '');
  $('priceLine').classList.remove('hidden');
  const key = productKey(d.url) || d.url || d.title;
  if (!key) return;
  const res = await store.get({ rlPrices: {} });
  const all = res.rlPrices || {};
  const snaps = Array.isArray(all[key]) ? all[key] : [];
  const prev = snaps.length ? snaps[snaps.length - 1] : null;
  let cls = 'first', msg;
  if (!prev) msg = '📍 Price tracking started — first time tracked at ' + fmtINR(d.price) + ' (from your own checks)';
  else if (d.price < prev.price) { cls = 'down'; msg = `↓ ${fmtINR(prev.price - d.price)} cheaper since your last check (${fmtINR(prev.price)} → ${fmtINR(d.price)}) — good time to buy, based on your own check history`; }
  else if (d.price > prev.price) { cls = 'up'; msg = `↑ ${fmtINR(d.price - prev.price)} costlier since your last check (${fmtINR(prev.price)} → ${fmtINR(d.price)}) — waiting may pay off, based on your own check history`; }
  else { cls = 'same'; msg = `→ Same price as your last check (${fmtINR(d.price)})`; }
  chip.textContent = msg; chip.className = 'priceChip ' + cls;
  if (!prev || prev.price !== d.price) {
    snaps.push({ price: d.price, at: Date.now() });
    all[key] = snaps.slice(-10);
    const keys = Object.keys(all);
    if (keys.length > 20) { // keep the 20 most recently updated products
      keys.sort((a, b) => ((all[a][all[a].length - 1] || {}).at || 0) - ((all[b][all[b].length - 1] || {}).at || 0));
      for (const k of keys.slice(0, keys.length - 20)) delete all[k];
    }
    await store.set({ rlPrices: all });
  }
  // ---- v2.4 Pro: price history chart (your own checks only) ----
  if (ph) {
    if (proMode && snaps.length >= 2) {
      const prices = snaps.map(s => s.price);
      const min = Math.min(...prices), max = Math.max(...prices);
      ph.classList.remove('hidden');
      $('priceBars').innerHTML = snaps.map((s, i) => {
        const h = max === min ? 50 : Math.max(10, Math.round((s.price - min) / (max - min) * 100));
        return `<div class="sparkBar" style="animation-delay:${i * 0.07}s" data-h="${h}" title="${fmtINR(s.price)}"></div>`;
      }).join('');
      requestAnimationFrame(() => requestAnimationFrame(() => document.querySelectorAll('#priceBars .sparkBar').forEach(b => b.style.height = b.dataset.h + '%')));
      $('priceHistoryNote').textContent = `Checked ${snaps.length} times by you. Lowest seen ${fmtINR(min)} · highest ${fmtINR(max)} · now ${fmtINR(d.price)}. Only your own checks — no market data.`;
    } else ph.classList.add('hidden');
  }
}

// ---- better alternatives (search links only — NOT verified picks) ----
function coreKeywords(title) {
  const stop = new Set(['buy','online','best','price','india','with','and','for','the','new','latest','offer','offers','pack','of','in','at','by']);
  const words = String(title || '').replace(/\([^)]*\)/g, ' ').replace(/[^a-zA-Z0-9 ]/g, ' ').split(/\s+/)
    .filter(w => w && !stop.has(w.toLowerCase()) && !/^\d+(mm|cm|ml|l|kg|g|gb|tb|mah|w|inch)?$/i.test(w) && !/^\d+$/.test(w));
  return words.slice(0, 6).join(' ');
}
function renderAlternatives(d) {
  const show = (d.score != null && d.score < 6) || d.verdict === 'Think Twice' || d.verdict === 'Avoid';
  $('altPanel').classList.toggle('hidden', !show);
  if (!show) return;
  const q = coreKeywords(d.title); if (!q) { $('altPanel').classList.add('hidden'); return; }
  const enc = encodeURIComponent(q);
  const links = [
    ['Amazon', 'https://www.amazon.in/s?k=' + enc],
    ['Flipkart', 'https://www.flipkart.com/search?q=' + enc],
    ['Myntra', 'https://www.myntra.com/' + q.toLowerCase().replace(/\s+/g, '-') + '?rawQuery=' + enc]
  ];
  $('altLinks').innerHTML = links.map(([n, u], i) => `<a class="altLink" style="animation-delay:${i * 0.07}s" href="${u}" target="_blank" rel="noopener">Search on ${n} ↗</a>`).join('');
}

function render(d, isDemo) {
  lastResult = d;
  reviewFilter = 'all';
  // Pro-only buttons: shown only when Pro is on.
  document.querySelectorAll('.proOnly').forEach(el => el.classList.toggle('hidden', !proMode));
  const ar = $('askResults'); if (ar) ar.innerHTML = '';
  $('results').classList.remove('hidden');
  $('demoNotice').classList.toggle('hidden', !isDemo);
  $('pTitle').textContent = d.title || 'Unknown product';
  const pb = $('pPlatform'); pb.textContent = d.platform || ''; pb.className = 'badge ' + String(d.platform || '').toLowerCase();
  $('pMeta').textContent = `· ${d.reviewCount || d.reviewsAnalysed || 0} reviews analysed` + (d.duplicatesRemoved ? ` (${d.duplicatesRemoved} duplicates removed)` : '') + (d.source === 'page' || d.sourceLabel ? ' · source: from this page' : '');
  if (d.note) { $('pNote').textContent = d.note; $('pNote').classList.remove('hidden'); } else $('pNote').classList.add('hidden');
  $('pRating').textContent = d.overallRating ? d.overallRating + ' ★' : '—';
  $('confidence').textContent = 'Confidence: ' + (d.confidence || 'Low') + (d.cached ? ' · cached result' : '');
  $('reanalyseBtn').classList.toggle('hidden', !d.cached);
  lastTotalReviews = (typeof d.reviewsCount === 'number') ? d.reviewsCount : lastTotalReviews;
  const analysed = d.reviewCount || d.reviewsAnalysed || 0;
  const showFetchAll = d.platform === 'Flipkart' && lastTotalReviews && lastTotalReviews > analysed;  $('fetchAllBtn').classList.toggle('hidden', !showFetchAll);
  if (showFetchAll) $('fetchAllBtn').textContent = `📥 Fetch all reviews (${analysed} of ${lastTotalReviews} analysed)`;

  // ---- v2.4: key facts strip ----
  const fs = $('factStrip');
  if (fs) {
    const bits = [];
    if (analysed) bits.push(`${analysed} analysed`);
    if (d.duplicatesRemoved) bits.push(`${d.duplicatesRemoved} duplicates removed`);
    if (d.realityCheck && d.realityCheck.photoReviews != null) bits.push(`${d.realityCheck.photoReviews} with photos`);
    if (d.genuineRating != null && d.overallRating != null) bits.push(`genuine ~${d.genuineRating}★ vs shown ${d.overallRating}★`);
    else if (d.genuineRating != null) bits.push(`genuine ~${d.genuineRating}★`);
    if (bits.length) { fs.textContent = bits.join(' · '); fs.classList.remove('hidden'); } else fs.classList.add('hidden');
  }

  // ---- v2.4: low-data (newly launched, 1-2 reviews) — aggregate message only ----
  // With so few reviews genuinity cannot be guaranteed, so no score and no
  // aspect/fit claims are shown at all — just what WAS checked.
  const isLowData = !!d.lowData;
  const ld = $('lowDataNotice');
  if (ld) {
    if (isLowData) {
      ld.textContent = d.lowDataNote || `Only ${analysed} review${analysed === 1 ? '' : 's'} found — too few to guarantee genuinity, so no Buy / Avoid verdict is given.`;
      ld.classList.remove('hidden');
    } else ld.classList.add('hidden');
  }

  const vb = $('verdictBadge'); vb.textContent = d.verdict;
  vb.className = 'verdict ' + verdictClass(d.verdict);
  vb.style.animation = 'none'; void vb.offsetWidth; vb.style.animation = '';

  const ring = $('ringFg'), C = 326.7, score = Number(d.score) || 0;
  if (isLowData) {
    ring.style.stroke = '#94a3b8';
    ring.style.strokeDashoffset = String(C); // empty ring — no score to show
    $('scoreNum').textContent = '—';
  } else {
    ring.style.stroke = score >= 7.5 ? '#22c55e' : score >= 6 ? '#84cc16' : score >= 4.5 ? '#f59e0b' : '#ef4444';
    requestAnimationFrame(() => { ring.style.strokeDashoffset = String(C - C * score / 10); });
    animateCount($('scoreNum'), score);
  }

  // ---- v2: personalised verdict card ----
  const pc = $('personalCard');
  if (d.personalised) {
    pc.classList.remove('hidden');
    $('personalScore').textContent = (d.personalised.score != null ? d.personalised.score : '—') + (d.personalised.score != null ? ' / 10' : '');
    const pv = $('personalVerdict'); pv.textContent = d.personalised.verdict || '—'; pv.className = 'miniVerdict ' + verdictClass(d.personalised.verdict);
    pv.style.animation = 'none'; void pv.offsetWidth; pv.style.animation = '';
    $('personalNote').textContent = d.personalised.note || '';
  } else pc.classList.add('hidden');

  // ---- v2: trend card (+ Pro sparkline) ----
  const tc = $('trendCard');
  if (d.trend) {
    tc.classList.remove('hidden');
    tc.classList.toggle('drop', !!d.trend.drop);
    $('trendNote').textContent = d.trend.note || '';
    const tb = $('trendBars');
    if (d.trend.available && (d.trend.olderRating != null || d.trend.recentRating != null)) {
      tb.classList.remove('hidden');
      const oV = d.trend.olderRating != null ? d.trend.olderRating : (d.trend.olderPositive || 0) / 20;
      const rV = d.trend.recentRating != null ? d.trend.recentRating : (d.trend.recentPositive || 0) / 20;
      $('trendOlderVal').textContent = d.trend.olderRating != null ? d.trend.olderRating + ' ★' : (d.trend.olderPositive + '% +');
      $('trendRecentVal').textContent = d.trend.recentRating != null ? d.trend.recentRating + ' ★' : (d.trend.recentPositive + '% +');
      $('trendOlderBar').style.width = '0%'; $('trendRecentBar').style.width = '0%';
      requestAnimationFrame(() => requestAnimationFrame(() => {
        $('trendOlderBar').style.width = Math.round(oV / 5 * 100) + '%';
        $('trendRecentBar').style.width = Math.round(rV / 5 * 100) + '%';
      }));
    } else tb.classList.add('hidden');
    const sw = $('sparkWrap');
    if (proMode && d.trend.available && d.trend.series && d.trend.series.length) {
      sw.classList.remove('hidden');
      $('spark').innerHTML = d.trend.series.map((s, i) => {
        const v = s.avgRating != null ? s.avgRating : (s.positive || 0) / 20;
        return `<div class="sparkBar" style="animation-delay:${i * 0.07}s" data-h="${Math.max(8, Math.round(v / 5 * 100))}" title="${s.avgRating != null ? s.avgRating + ' ★' : s.positive + '% positive'}"></div>`;
      }).join('');
      requestAnimationFrame(() => requestAnimationFrame(() => document.querySelectorAll('.sparkBar').forEach(b => b.style.height = b.dataset.h + '%')));
    } else sw.classList.add('hidden');
  } else tc.classList.add('hidden');

  // ---- v2: trust card ----
  const trc = $('trustCard');
  if (d.trust && d.trust.score != null) {
    trc.classList.remove('hidden');
    const tf = $('trustFill');
    tf.className = 'fill trustFill' + (d.trust.level === 'Medium' ? ' med' : d.trust.level === 'High' ? ' high' : '');
    tf.style.width = '0%';
    requestAnimationFrame(() => requestAnimationFrame(() => { tf.style.width = d.trust.score + '%'; }));
    $('trustVal').textContent = d.trust.score + '/100';
    $('trustLevel').textContent = (d.mlFake && d.mlFake.available)
      ? `Suspicion of fake / inflated reviews: ${d.trust.level}. ML model (trained on 40k reviews) + heuristics — estimate, not proof.`
      : `Suspicion of fake / inflated reviews: ${d.trust.level}. This is a heuristic score, not proof.`;
    // v3: genuine rating + fake % from ML model
    const gl = $('genuineLine');
    if (gl && d.genuineRating != null && d.mlFake && d.mlFake.available) {
      gl.textContent = `Genuine rating (ML): ~${d.genuineRating} ★ · ${d.mlFake.fakePercent}% reviews look fake (${d.mlFake.fakeCount} of ${d.mlFake.total}).`;
      gl.classList.remove('hidden');
    } else if (gl) gl.classList.add('hidden');
    const br = $('buyReasons');
    if (br) br.innerHTML = (d.buyReasons || []).map(s => `<li>${escapeHtml(s)}</li>`).join('');
    if (d.trust.adjustedRating != null) { $('trustAdjusted').textContent = `Real rating may be ~${d.trust.adjustedRating} ★ (stated: ${d.overallRating != null ? d.overallRating + ' ★' : '—'}).`; $('trustAdjusted').classList.remove('hidden'); }
    else $('trustAdjusted').classList.add('hidden');
    const sigs = (proMode || d.trust.level !== 'Low') ? (d.trust.signals || []) : (d.trust.signals || []).slice(0, 1);
    $('trustSignals').innerHTML = sigs.map(s => `<li>${escapeHtml(s)}</li>`).join('');
  } else trc.classList.add('hidden');

  // ---- v2.4: aspect breakdown (scores per thing buyers talk about) ----
  // Hidden for low-data products: a "10/10" from one review would be a lie.
  const aspects = d.aspectScores || (d.personalised && d.personalised.aspectScores) || {};
  const aspectEntries = Object.entries(aspects)
    .filter(([, v]) => v && v.mentions > 0)
    .sort((a, b) => b[1].mentions - a[1].mentions);
  const ac = $('aspectCard');
  if (!isLowData && aspectEntries.length) {
    ac.classList.remove('hidden');
    $('aspectRows').innerHTML = aspectEntries.map(([k, v]) => {
      const cls = v.score >= 7 ? 'good' : v.score >= 4 ? 'mid' : 'bad';
      return `<div class="aspectRow"><span>${escapeHtml(ASPECT_LABELS[k] || k)}</span><div class="bar"><div class="fill ${cls}" data-w="${Math.round(v.score * 10)}"></div></div><b>${v.score}/10 · ${v.mentions} mention${v.mentions > 1 ? 's' : ''}</b></div>`;
    }).join('');
    requestAnimationFrame(() => requestAnimationFrame(() => document.querySelectorAll('#aspectRows .fill').forEach(f => f.style.width = f.dataset.w + '%')));
  } else ac.classList.add('hidden');

  // ---- v2.4: why this verdict (full story, not just the score) ----
  const wc = $('whyCard');
  const reasons = d.buyReasons || [];
  if (reasons.length) {
    wc.classList.remove('hidden');
    $('whyList').innerHTML = reasons.map(r => `<li>${escapeHtml(r)}</li>`).join('');
    const n = analysed || 0;
    $('confidenceWhy').textContent = isLowData
      ? `No verdict is given with only ${n} review${n === 1 ? '' : 's'} — genuinity cannot be guaranteed. Check back when more buyers have reviewed it, or watch this product (Pro) and I will tell you when it reaches 30+ reviews.`
      : `Confidence: ${d.confidence || 'Low'} — based on ${n} review${n === 1 ? '' : 's'} analysed. ${n >= 30 ? '30+ reviews, so this verdict is well supported.' : n >= 10 ? '30+ reviews are needed for High confidence.' : 'Fewer than 10 reviews — treat this verdict as an early signal, not a final answer.'}`;
  } else wc.classList.add('hidden');

  // ---- v2.4: top complaints with a real buyer quote each ----
  // Hidden for low-data products: no repeated complaint can exist from 1-2 reviews.
  const cc = $('complaintCard');
  const comps = d.complaints || [];
  if (!isLowData && comps.length) {
    cc.classList.remove('hidden');
    const total = analysed || 1;
    $('complaintRows').innerHTML = comps.map(c => {
      const pct = Math.max(4, Math.round(c.count / total * 100));
      return `<div class="complaintRow"><div class="complaintHead"><span>⚠ ${escapeHtml(c.label)}</span><b>×${c.count} of ${total}</b></div><div class="bar"><div class="fill bad" data-w="${pct}"></div></div>${c.example ? `<p class="complaintQuote">“${escapeHtml(c.example)}”</p>` : ''}</div>`;
    }).join('');
    requestAnimationFrame(() => requestAnimationFrame(() => document.querySelectorAll('#complaintRows .fill').forEach(f => f.style.width = f.dataset.w + '%')));
  } else cc.classList.add('hidden');

  // ---- v2.4: best for / avoid if (from aspect scores) ----
  const fc = $('fitCard');
  const great = aspectEntries.filter(([, v]) => v.score >= 7).map(([k]) => ASPECT_LABELS[k] || k);
  const weak = aspectEntries.filter(([, v]) => v.score <= 4).map(([k]) => ASPECT_LABELS[k] || k);
  if (!isLowData && (great.length || weak.length)) {
    fc.classList.remove('hidden');
    $('fitText').innerHTML = `${great.length ? `<span class="fitGood">✓ Good for you if you care about: ${escapeHtml(great.join(', '))}.</span> ` : ''}${weak.length ? `<span class="fitBad">✕ Think twice if you care about: ${escapeHtml(weak.join(', '))}.</span>` : ''}`;
  } else fc.classList.add('hidden');

  // ---- v2: return risk + reality check ----
  const rc = $('riskCard');
  if (d.returnRisk) {
    rc.classList.remove('hidden');
    const rl = $('riskLevel'); rl.textContent = d.returnRisk.level + ' risk'; rl.className = 'riskLevel ' + d.returnRisk.level;
    $('riskText').textContent = `${d.returnRisk.percent}% of analysed reviews mention returns / refunds / exchanges${d.returnRisk.sizeIssuePercent ? `; ${d.returnRisk.sizeIssuePercent}% mention size issues` : ''}.`;
    $('sizingAdvice').textContent = d.returnRisk.sizingAdvice || '';
  } else rc.classList.add('hidden');
  const rec = $('realityCard');
  if (d.realityCheck && d.realityCheck.photoReviews != null) {
    rec.classList.remove('hidden');
    $('realityText').textContent = d.realityCheck.note || '';
  } else rec.classList.add('hidden');

  trackPrice(d);
  renderAlternatives(d);
  if (!lastComparison) { $('compareTableWrap').classList.add('hidden'); }

  // sentiment bars (animated widths)
  const setBar = (bar, pct, val) => { $(bar).style.width = '0%'; requestAnimationFrame(() => requestAnimationFrame(() => { $(bar).style.width = val + '%'; })); $(pct).textContent = val + '%'; };
  setBar('barPos', 'pctPos', d.sentiment.positive); setBar('barNeu', 'pctNeu', d.sentiment.neutral); setBar('barNeg', 'pctNeg', d.sentiment.negative);

  // ---- v2.4: ML sentiment check (second opinion from the trained model) ----
  const msl = $('mlSentimentLine');
  if (msl && d.mlSentiment && d.mlSentiment.available) {
    msl.textContent = `🤖 AI model check: ${d.mlSentiment.positive}% positive · ${d.mlSentiment.neutral}% neutral · ${d.mlSentiment.negative}% negative (ML sentiment, 88.1% test accuracy — it agrees with the bars above when the numbers are close).`;
    msl.classList.remove('hidden');
  } else if (msl) msl.classList.add('hidden');

  // rating distribution
  $('distRows').innerHTML = (d.ratingDistribution || []).map(r =>
    `<div class="sentRow"><span>${r.star} ★</span><div class="bar"><div class="fill distFill" data-w="${r.percent}"></div></div><b>${r.percent}%</b></div>`).join('');
  requestAnimationFrame(() => requestAnimationFrame(() => document.querySelectorAll('.distFill').forEach(f => f.style.width = f.dataset.w + '%')));

  $('prosList').innerHTML = (d.pros || []).map(p => `<li>${escapeHtml(p)}</li>`).join('') || '<li>No clear pros found</li>';
  $('consList').innerHTML = (d.cons || []).map(p => `<li>${escapeHtml(p)}</li>`).join('') || '<li>No clear cons found</li>';
  $('chips').innerHTML = (d.complaints || []).map(c => `<span class="chip">⚠ ${escapeHtml(c.label)} ×${c.count}</span>`).join('') || '<span class="chip">No repeated complaints 🎉</span>';

  // Pro mode: show ALL analysed reviews; otherwise top + critical.
  renderReviewCards(d);
  // ---- v2.4 Pro: watch alerts + ask card visibility ----
  checkWatch(d);
  const askC = $('askCard');
  if (askC) askC.classList.toggle('hidden', !proMode);
  $('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---- v2.4 Pro: review filters (All / 5★ / Critical / by aspect) ----
const REVIEW_FILTERS = [
  ['all', 'All'], ['5', '5 ★'], ['crit', 'Critical'],
  ['quality', 'Quality'], ['size', 'Size / fit'], ['comfort', 'Comfort'], ['durability', 'Durability']
];
const ASPECT_WORDS = {
  quality: ['quality', 'stitch', 'build', 'material', 'premium', 'cheap', 'flimsy'],
  size: ['size', 'fit', 'small', 'large', 'tight', 'loose', 'runs small'],
  comfort: ['comfort', 'comfortable', 'cushion', 'soft', 'pain', 'feet'],
  durability: ['durable', 'durability', 'last', 'tore', 'coming off', 'sole', 'wash', 'faded']
};
let reviewFilter = 'all';
function reviewListFor(d) {
  return (proMode && d.allReviews && d.allReviews.length) ? d.allReviews : [...(d.topReviews || []), ...(d.criticalReviews || [])];
}
function renderReviewCards(d) {
  const all = reviewListFor(d);
  let list = all;
  if (reviewFilter === '5') list = all.filter(r => r.rating === 5);
  else if (reviewFilter === 'crit') list = all.filter(r => r.kind === 'critical' || (typeof r.rating === 'number' && r.rating <= 2));
  else if (ASPECT_WORDS[reviewFilter]) {
    const words = ASPECT_WORDS[reviewFilter];
    list = all.filter(r => words.some(w => String(r.text || '').toLowerCase().includes(w)));
  }
  $('reviewCards').innerHTML = list.map((r, i) =>
    `<div class="reviewCard" style="animation-delay:${Math.min(i * 0.06, 0.6)}s"><span class="kind ${r.kind}">${r.kind === 'critical' ? 'Critical' : 'Helpful'}${r.rating ? ' · ' + r.rating + ' ★' : ''}${r.helpful ? ' · ' + r.helpful + ' helpful votes' : ''}${r.date ? ' · ' + escapeHtml(String(r.date)) : ''}</span><br>${escapeHtml(r.text)}</div>`).join('')
    || '<div class="reviewCard">No reviews match this filter.</div>';
  const rf = $('reviewFilters');
  if (rf) {
    if (proMode && all.length) {
      rf.classList.remove('hidden');
      rf.innerHTML = REVIEW_FILTERS.map(([k, label]) => `<button class="chip filterChip${reviewFilter === k ? ' on' : ''}" data-filter="${k}">${label}</button>`).join('');
      rf.querySelectorAll('.filterChip').forEach(b => b.addEventListener('click', () => { reviewFilter = b.dataset.filter; renderReviewCards(d); }));
    } else rf.classList.add('hidden');
  }
}

// ---- v2.4 Pro: watch this product (price drop / 30+ reviews) ----
const WATCH_KEY = 'rlWatches';
async function loadWatches() {
  const r = await store.get({ [WATCH_KEY]: {} });
  return (r && r[WATCH_KEY]) || {};
}
async function checkWatch(d) {
  const wa = $('watchAlert'), wc = $('watchCard');
  const key = productKey(d.url) || d.url || d.title;
  let w = null;
  try { const watches = await loadWatches(); w = key ? watches[key] : null; } catch (e) { w = null; }
  if (wa) {
    const msgs = [];
    if (w) {
      if (w.priceTarget != null && d.price != null && d.price <= w.priceTarget)
        msgs.push(`🔔 Price alert: now ${fmtINR(d.price)} — at or below your target ${fmtINR(w.priceTarget)}.`);
      if (w.wantReviews && (d.reviewCount || 0) >= 30)
        msgs.push(`🔔 Now has ${d.reviewCount} reviews — the verdict is much more reliable than when you watched it.`);
    }
    if (msgs.length) { wa.innerHTML = msgs.map(escapeHtml).join('<br>'); wa.classList.remove('hidden'); }
    else wa.classList.add('hidden');
  }
  if (wc) {
    if (!proMode) { wc.classList.add('hidden'); return; }
    wc.classList.remove('hidden');
    $('watchPrice').value = (w && w.priceTarget != null) ? w.priceTarget : '';
    $('watchReviews').checked = !!(w && w.wantReviews);
    $('watchStatus').textContent = w
      ? `Watching this product${w.priceTarget != null ? ` — price target ${fmtINR(w.priceTarget)}` : ''}${w.wantReviews ? ' · will tell you at 30+ reviews' : ''}. Checked every time you open this product.`
      : 'No watch set for this product yet.';
  }
}

// ---- v2.4 Pro: ask about this product (evidence search over analysed reviews) ----
const ASK_STOP = new Set(['the', 'a', 'an', 'is', 'it', 'this', 'that', 'does', 'do', 'are', 'was', 'were', 'how', 'what', 'why', 'when', 'for', 'with', 'and', 'or', 'of', 'to', 'in', 'on', 'my', 'i', 'you', 'your', 'its']);
function askAbout() {
  const q = ($('askInput').value || '').trim();
  const box = $('askResults');
  if (!q) { box.innerHTML = '<p class="cardText">Type a question first — e.g. "does it run small?"</p>'; return; }
  const d = lastResult;
  const all = (d && (d.allReviews || [...(d.topReviews || []), ...(d.criticalReviews || [])])) || [];
  const words = q.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !ASK_STOP.has(w));
  const scored = all.map(r => {
    const t = String(r.text || '').toLowerCase();
    let s = 0; words.forEach(w => { if (t.includes(w)) s++; });
    return { r, s };
  }).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 3);
  if (!scored.length) { box.innerHTML = '<p class="cardText">No analysed review talks about that — try different words, e.g. "size", "quality", "battery".</p>'; return; }
  box.innerHTML = `<p class="cardText"><b>${scored.length} review${scored.length > 1 ? 's' : ''} mention${scored.length > 1 ? '' : 's'} this:</b></p>` +
    scored.map(({ r }) => `<p class="complaintQuote">“${escapeHtml(r.text)}” — ${r.rating != null ? r.rating + '★' : 'no rating'}</p>`).join('') +
    '<p class="cardText">That is what buyers said — not an AI guess.</p>';
}

// ---- v2.4 Pro: download a full text report of the analysis ----
function downloadReport() {
  const d = lastResult; if (!d) return;
  const L = [];
  L.push('ReviewLens — Full report');
  L.push(`${d.title || 'Unknown product'} (${d.platform || ''})`);
  L.push(`Verdict: ${d.verdict}${d.score != null ? ' — ' + d.score + '/10' : ' (no score — not enough reviews)'}`);
  L.push(`Overall rating: ${d.overallRating != null ? d.overallRating + ' ★' : '—'} · Genuine rating (ML): ${d.genuineRating != null ? '~' + d.genuineRating + ' ★' : '—'} · Reviews analysed: ${d.reviewCount || 0}${d.duplicatesRemoved ? ' (' + d.duplicatesRemoved + ' duplicates removed)' : ''} · Confidence: ${d.confidence || 'Low'}`);
  if (d.lowData) L.push(`Note: ${d.lowDataNote || 'Only a few reviews exist — genuinity cannot be guaranteed.'}`);
  L.push('');
  const aspects = d.aspectScores || {};
  const entries = Object.entries(aspects).filter(([, v]) => v && v.mentions > 0).sort((a, b) => b[1].mentions - a[1].mentions);
  if (!d.lowData && entries.length) {
    L.push('How it scores on each thing:');
    entries.forEach(([k, v]) => L.push(`- ${ASPECT_LABELS[k] || k}: ${v.score}/10 (${v.mentions} mentions, ${v.pos} positive / ${v.neg} negative)`));
    L.push('');
  }
  if (d.buyReasons && d.buyReasons.length) { L.push('Why this verdict:'); d.buyReasons.forEach(r => L.push(`- ${r}`)); L.push(''); }
  if (!d.lowData && d.complaints && d.complaints.length) {
    L.push('Top complaints (with a real buyer quote each):');
    d.complaints.forEach(c => L.push(`- ${c.label} ×${c.count}${c.example ? ` — "${c.example}"` : ''}`));
    L.push('');
  }
  if (d.sentiment) L.push(`Sentiment: ${d.sentiment.positive}% positive · ${d.sentiment.neutral}% neutral · ${d.sentiment.negative}% negative${d.mlSentiment && d.mlSentiment.available ? ` · ML check: ${d.mlSentiment.positive}% positive / ${d.mlSentiment.negative}% negative` : ''}`);
  if (d.pros && d.pros.length) L.push(`Pros: ${d.pros.join('; ')}`);
  if (d.cons && d.cons.length) L.push(`Cons: ${d.cons.join('; ')}`);
  if (d.trust) L.push(`Trust: ${d.trust.score}/100 (${d.trust.level} suspicion)${d.mlFake && d.mlFake.available ? ` · ML fake estimate: ${d.mlFake.fakePercent}%` : ''}`);
  if (d.trend && d.trend.note) L.push(`Trend: ${d.trend.note}`);
  const top = (d.topReviews || []).concat(d.criticalReviews || []).slice(0, 5);
  if (top.length) { L.push(''); L.push('Sample reviews:'); top.forEach(r => L.push(`- [${r.rating != null ? r.rating + '★' : '—'}] ${r.text}`)); }
  L.push(''); L.push('Generated by ReviewLens from the reviews analysed. Every number comes only from those reviews — nothing invented.');
  const blob = new Blob([L.join('\n')], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'reviewlens-report.txt'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// tabs with transition (re-trigger pane animation)
document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === t));
  document.querySelectorAll('.tabPane').forEach(p => p.classList.remove('active'));
  const pane = $('tab-' + t.dataset.tab); pane.classList.add('active');
}));

// ---- v2: share / copy / download verdict card ----
function summaryText(d) {
  const top1 = (d.pros && d.pros[0]) || ''; const con1 = (d.cons && d.cons[0]) || '';
  return `🔍 ReviewLens verdict: ${d.title}\n${d.verdict} — ${d.score != null ? d.score + '/10' : 'no score (not enough reviews)'}${d.overallRating ? ' · ' + d.overallRating + ' ★' : ''}${d.price ? ' · ' + fmtINR(d.price) : ''} on ${d.platform}\n` +
    (top1 ? `👍 ${top1}\n` : '') + (con1 ? `👎 ${con1}\n` : '') + `Based on ${d.reviewCount || d.reviewsAnalysed || 0} analysed reviews.`;
}
/* v3.2: Reality Checker export ------------------------------------------- */
function rcPayload() {
  const ext = lastExtraction;
  if (!ext || !ext.reviews || ext.reviews.length < 3) return null;
  return {
    source: 'reviewlens',
    product: {
      name: ext.title || '',
      price: (typeof ext.price === 'number') ? ext.price : null,
      rating: (typeof ext.rating === 'number') ? ext.rating : null,
      marketplace: ext.platform || detectPlatform(ext.url || lastUrl),
      url: ext.url || lastUrl || ''
    },
    reviews: ext.reviews.map(r => ({ text: String(r.text || ''), rating: (typeof r.rating === 'number') ? r.rating : null }))
      .filter(r => r.text.trim().length > 0)
  };
}
function rcDownloadJSON() {
  const p = rcPayload();
  if (!p) { showError('Analyse a product with "Use current tab" first, then export.'); return; }
  const blob = new Blob([JSON.stringify(p)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'reviewlens-reviews.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function rcOpenSite() {
  const p = rcPayload();
  if (!p) { showError('Analyse a product with "Use current tab" first, then open Reality Checker.'); return; }
  if (!RC_SITE_URL) { rcDownloadJSON(); showError('Site link not set yet — JSON downloaded. Open AI Product Reality Checker → "Analyse from ReviewLens" → import the file.'); return; }
  try {
    const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(p)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    if (b64.length > 60000) { rcDownloadJSON(); showError('Too many reviews for a link — JSON downloaded. Import it on the Reality Checker site.'); return; }
    const url = RC_SITE_URL.replace(/#.*$/, '') + '#rl=' + b64;
    if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.create) chrome.tabs.create({ url });
    else window.open(url, '_blank');
  } catch (e) { rcDownloadJSON(); }
}
$('rcBtn').addEventListener('click', rcOpenSite);
$('rcJsonBtn').addEventListener('click', rcDownloadJSON);
/* ------------------------------------------------------------------------- */

$('shareWa').addEventListener('click', () => {
  if (!lastResult) return;
  const u = 'https://wa.me/?text=' + encodeURIComponent(summaryText(lastResult));
  if (hasChrome && chrome.tabs) chrome.tabs.create({ url: u }); else window.open(u, '_blank');
});
$('copyBtn').addEventListener('click', async () => {
  if (!lastResult) return;
  const btn = $('copyBtn');
  try { await navigator.clipboard.writeText(summaryText(lastResult)); }
  catch (e) {
    const ta = document.createElement('textarea'); ta.value = summaryText(lastResult);
    document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (err) {} ta.remove();
  }
  btn.textContent = 'Copied ✓'; btn.classList.add('copied');
  setTimeout(() => { btn.textContent = 'Copy summary'; btn.classList.remove('copied'); }, 1600);
});
$('cardBtn').addEventListener('click', () => {
  if (!lastResult) return;
  const d = lastResult;
  const cv = document.createElement('canvas'); cv.width = 600; cv.height = 340;
  const x = cv.getContext('2d');
  const grad = x.createLinearGradient(0, 0, 600, 340); grad.addColorStop(0, '#0f2a5c'); grad.addColorStop(0.55, '#1d4ed8'); grad.addColorStop(1, '#0d9488');
  x.fillStyle = grad; x.fillRect(0, 0, 600, 340);
  x.fillStyle = 'rgba(255,255,255,0.96)'; x.beginPath(); x.roundRect(18, 18, 564, 304, 18); x.fill();
  x.fillStyle = '#1e1b2e'; x.font = '800 21px system-ui, sans-serif';
  let title = String(d.title || 'Product'); if (title.length > 88) title = title.slice(0, 88) + '…';
  const words = title.split(' '); const lines = []; let line = '';
  for (const w of words) { if ((line + ' ' + w).trim().length > 46) { lines.push(line.trim()); line = w; } else line += ' ' + w; }
  lines.push(line.trim());
  lines.slice(0, 2).forEach((l, i) => x.fillText(l, 36, 58 + i * 27));
  // score ring
  const cx = 96, cy = 176, r = 52;
  x.lineWidth = 11; x.strokeStyle = '#ece9f7'; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.stroke();
  const sc = Number(d.score) || 0;
  x.strokeStyle = sc >= 7.5 ? '#22c55e' : sc >= 6 ? '#84cc16' : sc >= 4.5 ? '#f59e0b' : '#ef4444';
  x.beginPath(); x.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * sc / 10); x.stroke();
  x.fillStyle = '#1e1b2e'; x.font = '800 30px system-ui, sans-serif'; x.textAlign = 'center';
  x.fillText(d.lowData ? '—' : sc.toFixed(1), cx, cy + 4); x.font = '600 12px system-ui, sans-serif'; x.fillStyle = '#6b7280'; x.fillText('/ 10', cx, cy + 24);
  x.textAlign = 'left';
  // verdict pill
  const vc = { 'Buy': '#16a34a', 'Worth It': '#65a30d', 'Think Twice': '#d97706', 'Avoid': '#dc2626' }[d.verdict] || '#6b7280';
  x.fillStyle = vc; x.beginPath(); x.roundRect(176, 118, 190, 44, 22); x.fill();
  x.fillStyle = '#fff'; x.font = '800 21px system-ui, sans-serif'; x.fillText(d.verdict || '—', 196, 147);
  x.fillStyle = '#374151'; x.font = '600 14px system-ui, sans-serif';
  x.fillText(`${d.platform || ''}${d.overallRating ? ' · ' + d.overallRating + ' ★' : ''}${d.price ? ' · ' + fmtINR(d.price) : ''} · ${d.reviewCount || 0} reviews analysed`, 176, 190);
  x.font = '13px system-ui, sans-serif';
  (d.pros || []).slice(0, 2).forEach((p, i) => x.fillText('👍 ' + String(p).slice(0, 52), 176, 222 + i * 22));
  (d.cons || []).slice(0, 1).forEach((c, i) => x.fillText('👎 ' + String(c).slice(0, 52), 176, 266 + i * 22));
  x.fillStyle = '#1d4ed8'; x.font = '800 14px system-ui, sans-serif';
  x.fillText('🔍 ReviewLens — Should you buy it?', 36, 306);
  cv.toBlob(blob => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'reviewlens-verdict.png';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  });
});

// ---- v2: cross-platform comparison ----
$('compareBtn').addEventListener('click', async () => {
  if (!lastResult) { showError('Analyse a product first, then compare it.'); return; }
  const urls = [$('compareUrl1').value.trim(), $('compareUrl2').value.trim()].filter(u => /^https?:\/\//i.test(u));
  if (!urls.length) { showError('Paste at least one link for the same product on another platform.'); return; }
  clearError();
  const prog = $('compareProgress'); prog.classList.remove('hidden');
  const rows = [{ platform: lastResult.platform, price: lastResult.price ?? null, rating: lastResult.overallRating, score: lastResult.score, verdict: lastResult.verdict, url: lastResult.url }];
  for (const u of urls) {
    prog.textContent = `⏳ Analysing ${detectPlatform(u)} link…`;
    try {
      const data = await analyseUrlData(u);
      if (data && data.ok) rows.push({ platform: data.platform, price: data.price ?? null, rating: data.overallRating, score: data.score, verdict: data.verdict, url: u });
      else rows.push({ platform: detectPlatform(u), price: null, rating: null, score: null, verdict: 'Could not analyse', url: u });
    } catch (e) { rows.push({ platform: detectPlatform(u), price: null, rating: null, score: null, verdict: 'Backend unreachable', url: u }); }
  }
  prog.classList.add('hidden');
  // best value: lowest price among Buy/Worth It, else highest score
  const good = rows.filter(r => r.price != null && (r.verdict === 'Buy' || r.verdict === 'Worth It'));
  let best = null;
  if (good.length) best = good.reduce((a, b) => (b.price < a.price ? b : a));
  else { const scored = rows.filter(r => r.score != null); if (scored.length) best = scored.reduce((a, b) => (b.score > a.score ? b : a)); }
  $('compareTableWrap').classList.remove('hidden');
  $('compareTable').innerHTML = '<tr><th>Platform</th><th>Price</th><th>Rating</th><th>Score</th><th>Verdict</th></tr>' +
    rows.map(r => `<tr class="${best && r === best ? 'bestRow' : ''}"><td>${escapeHtml(r.platform || '')}${best && r === best ? ' ⭐' : ''}</td><td>${r.price != null ? fmtINR(r.price) : '—'}</td><td>${r.rating != null ? r.rating + ' ★' : '—'}</td><td>${r.score != null ? r.score + '/10' : '—'}</td><td>${escapeHtml(r.verdict || '—')}</td></tr>`).join('');
  $('compareBest').textContent = best ? `⭐ Best value: ${best.platform}${best.price != null ? ' at ' + fmtINR(best.price) : ''} (${best.verdict}, ${best.score}/10) — among the links compared.` : '';
  lastComparison = rows;
  saveHistory(lastResult);
});

// history in chrome.storage.local (guarded) — v2 entries may carry a comparison
function saveHistory(d) {
  if (!hasChrome) return;
  chrome.storage.local.get({ history: [] }, res => {
    const entry = { title: d.title, verdict: d.verdict, score: d.score, url: d.url, price: d.price ?? null, at: Date.now() };
    if (lastComparison) entry.comparison = lastComparison;
    const h = [entry, ...res.history.filter(x => x.url !== d.url)].slice(0, 5);
    chrome.storage.local.set({ history: h }, renderHistory);
  });
}
function renderHistory() {
  if (!hasChrome) return;
  chrome.storage.local.get({ history: [] }, res => {
    if (!res.history.length) { $('historyWrap').classList.add('hidden'); return; }
    $('historyWrap').classList.remove('hidden');
    $('historyList').innerHTML = '';
    res.history.forEach(h => {
      const div = document.createElement('div'); div.className = 'histItem';
      div.innerHTML = `<span class="t">${escapeHtml(h.title || h.url)}</span><span class="v">${escapeHtml(h.verdict)} · ${h.score != null ? h.score + '/10' : 'no score'}${h.comparison ? ' · ⚖️ compared' : ''}</span>`;
      div.title = 'Analyse again'; div.addEventListener('click', () => { $('urlInput').value = h.url; updateBadge(); analyse(h.url, false); });
      $('historyList').appendChild(div);
    });
  });
}

$('analyseBtn').addEventListener('click', () => analyse($('urlInput').value.trim(), false));
$('reanalyseBtn').addEventListener('click', () => { if (lastUrl) analyse(lastUrl, false, { nocache: true }); });
$('fetchAllBtn').addEventListener('click', async () => {
  // Ask the content script to fetch Flipkart's all-reviews pages.
  clearError();
  const url = $('urlInput').value.trim() || lastUrl;
  const tab = await getActiveTab();
  if (!tab || !tab.url || !sameProductPage(tab.url, url)) {
    showError('Open this Flipkart product page in the current tab first, then click Fetch all reviews.');
    return;
  }
  setLoading(true);
  const prog = $('progress');
  prog.textContent = '⏳ Fetching all review pages from Flipkart… this can take a few seconds.';
  prog.classList.remove('hidden');
  const ext = await requestExtraction(tab, 'REVIEWLENS_EXTRACT_ALL');
  prog.classList.add('hidden');
  if (ext && ext.reviews && ext.reviews.length >= 3) {
    if (await renderExtracted(ext, url)) return;
  }
  setLoading(false);
  showError('Could not fetch the all-reviews pages — Flipkart may be blocking them or they need JavaScript. Showing the reviews found on the product page instead.');
  if (lastUrl) analyse(lastUrl, false, { nocache: true });
});
$('demoBtn').addEventListener('click', () => {
  // Demo A — full detail (117 reviews). Embedded real backend output, so it
  // works even with the backend down — important for a live demo to judges.
  clearError();
  setLoading(false);
  render({ ...DEMO_FALLBACK }, true);
  saveHistory(DEMO_FALLBACK);
});
$('newLaunchDemoBtn').addEventListener('click', () => {
  // Demo B — newly launched product (2 reviews). No verdict is given;
  // the popup shows only the aggregate "cannot guarantee" message.
  clearError();
  setLoading(false);
  render({ ...DEMO_NEW_LAUNCH }, true);
  saveHistory(DEMO_NEW_LAUNCH);
});
$('watchSaveBtn').addEventListener('click', async () => {
  if (!lastResult) return;
  const key = productKey(lastResult.url) || lastResult.url || lastResult.title;
  if (!key) return;
  const target = parseInt($('watchPrice').value, 10);
  const wantReviews = $('watchReviews').checked;
  if ((isNaN(target) || target <= 0) && !wantReviews) { $('watchStatus').textContent = 'Set a price target or tick the 30+ reviews box first.'; return; }
  const watches = await loadWatches();
  watches[key] = { priceTarget: (!isNaN(target) && target > 0) ? target : null, wantReviews, at: Date.now() };
  await store.set({ [WATCH_KEY]: watches });
  $('watchStatus').textContent = 'Watch saved — I will tell you here when it triggers.';
  checkWatch(lastResult);
});
$('watchClearBtn').addEventListener('click', async () => {
  if (!lastResult) return;
  const key = productKey(lastResult.url) || lastResult.url || lastResult.title;
  const watches = await loadWatches();
  if (key && watches[key]) { delete watches[key]; await store.set({ [WATCH_KEY]: watches }); }
  $('watchStatus').textContent = 'Watch removed.';
  checkWatch(lastResult);
});
$('askBtn').addEventListener('click', askAbout);
$('askInput').addEventListener('keydown', e => { if (e.key === 'Enter') askAbout(); });
$('reportBtn').addEventListener('click', downloadReport);
$('tabBtn').addEventListener('click', async () => {
  clearError();
  if (hasChrome && chrome.tabs) {
    chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
      const u = tabs && tabs[0] && tabs[0].url;
      if (u && /amazon\.|flipkart\.|myntra\./i.test(u)) { $('urlInput').value = u; updateBadge(); analyse(u, false); }
      else showError('Current tab is not an Amazon / Flipkart / Myntra product page. Open the product page first — for Flipkart, expand its "Ratings and reviews" section, then click Use current tab.');
    });
  } else showError('“Use current tab” only works when loaded as a Chrome extension.');
});

// pick up a product URL / page extraction the content script stashed (auto-fetch on page load, or badge click)
if (hasChrome) chrome.storage.local.get({ pendingUrl: '', pageExtraction: null }, res => {
  if (res.pendingUrl) { $('urlInput').value = res.pendingUrl; updateBadge(); chrome.storage.local.remove('pendingUrl'); }
  if (res.pageExtraction && res.pageExtraction.reviews && res.pageExtraction.reviews.length) {
    stashedExtraction = res.pageExtraction;
    chrome.storage.local.remove('pageExtraction');
    // AUTO-ANALYSE: the page already fetched all reviews in the background,
    // so run the analysis as soon as the popup opens — no click needed.
    if (stashedExtraction.reviews.length >= 3 &&
        Date.now() - (stashedExtraction.at || 0) < 10 * 60 * 1000) {
      const u = ($('urlInput').value || '').trim() || stashedExtraction.url;
      if (u && sameProductPage(stashedExtraction.url, u)) {
        $('urlInput').value = u; updateBadge();
        analyse(u, false);
      }
    }
  }
});
renderHistory();
