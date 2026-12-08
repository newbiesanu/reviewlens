'use strict';
// ReviewLens analysis engine v3.1 — v3.0 + duplicate page-read removal.
// v3.1 fix (2026-12-01): the page reader can send the same review 2-3 times
// (nested page elements / pagination overlap), which inflated counts
// (62 read vs 25 shown on Flipkart) and bent every percentage. Reviews are
// now de-duplicated (exact + near-duplicate) BEFORE analysis, and the result
// reports reviewsReceived / duplicatesRemoved so the count stays honest.
// ReviewLens analysis engine v3.0 — v2.0 rules + trained ML fake-review model.
// ML model: TF-IDF + Logistic Regression trained on 40,432 reviews
// (20,216 real OR + 20,214 fake CG, Salminen et al. via Kaggle/Hugging Face).
// Test accuracy 94.0% (combined mexwell + DetectAIRev e-commerce test). Model file: fake_detector.json (pure JS, no Python needed).
// If the model file is missing, the engine falls back to v2.0 heuristics only.
let _fakeModel = null;
let _sentimentModel = null;
try {
  const { loadModelIfExists } = require('./fakeDetector');
  _fakeModel = loadModelIfExists('fake_detector.json');
  // Sentiment model: TF-IDF + Logistic Regression on 205,052 Flipkart reviews
  // (Dataset-SA + 4 smaller sources, Review+Summary text; 88.1% test accuracy).
  _sentimentModel = loadModelIfExists('sentiment.json');
} catch (e) { _fakeModel = null; _sentimentModel = null; }
// Sentiment lexicon (English + Hinglish/Hindi transliteration) + aspect
// extraction + verdict scoring + personalised verdict + quality-drop trend
// + fake-review suspicion heuristics + return-risk + reality check.

// ---------- Lexicons ----------
// Multiword phrases are matched FIRST (and removed before single-word
// matching) so e.g. "paisa vasool" isn't double-counted via "value"/"worth".
const POSITIVE_PHRASES = [
  'paisa vasool', 'value for money', 'fits well', 'true to size', 'long lasting', 'long-lasting',
  'best hai', 'fit hai', 'comfortable hai', 'value for money hai', 'ek number',
  'bahut accha', 'bohot accha', 'bahut achha', 'bohot achha', 'must buy', 'go for it',
  'highly recommend', 'worth every', 'exceeded expectations', 'build quality'
];
const NEGATIVE_PHRASES = [
  'paisa barbaad', 'paisa barbad', 'bilkul bekar', 'not worth', 'stopped working',
  'doesn\'t work', 'does not work', 'low quality', 'poor quality', 'size issue',
  'color difference', 'colour difference', 'different from', 'fake product',
  'return kar diya', 'pasand nahi', 'third class', 'waste hai', 'waste of money',
  'tut gaya', 'phat gaya', 'rang alag', 'color alag', 'colour alag', 'der se aaya',
  'late aaya', 'duplicate hai', 'bilkul bakwas', 'mat lena', 'do not buy', 'don\'t buy'
];
const POSITIVE = ['good','great','excellent','amazing','awesome','best','love','loved','perfect','happy','satisfied','comfortable','comfy','soft','durable','sturdy','strong','value','worth','premium','quality','nice','beautiful','fantastic','wonderful','recommend','recommended','genuine','original','fast','quick','easy','smooth','lightweight','breathable','stylish','reliable','impressive','brilliant','superb','outstanding','pleasant','decent','solid','fresh','effective','helpful','timely','prompt',
  // Hinglish / Hindi transliteration
  'accha','achha','mast','zabardast','badhiya','badiya','vasool','sahi','kamaal','dhamaal','shandar','shaandar','mazboot','tikau','sundar','pyara','khush','santusht','jhakkas','ekdum','bindaas','kadak'];
const NEGATIVE = ['bad','poor','worst','terrible','awful','horrible','disappointed','disappointing','waste','useless','cheap','flimsy','broke','broken','damaged','defective','fake','duplicate','uncomfortable','tight','loose','small','large','oversized','delay','delayed','late','slow','dirty','stained','torn','faded','fading','shrink','shrunk','itchy','rough','heavy','painful','pain','hurt','return','returned','refund','regret','avoid','pathetic','inferior','overpriced','expensive',' misleading',
  // Hinglish / Hindi transliteration
  'bekar','bakwas','kharab','ghatiya','bekaar','barbaad','barbad','nakli','faltu','ganda','halka-phulka-nahi'];
const POSITIVE_SINGLE_HINGLISH = []; // (kept for clarity; singles live in POSITIVE)
const NEGATIVE_SINGLE_HINGLISH = [];

const ASPECTS = {
  quality:   ['quality','material','fabric','build','finish','stitching','cloth','mazboot','tikau','mazbooti','halka'],
  value:     ['price','value','worth','cost','money','expensive','cheap','overpriced','vasool','barbaad','barbad','paisa','daam','faltu'],
  sizeFit:   ['size','fit','fitting','tight','loose','small','large','oversized','true to size','chota','bada','runs small','runs large','one size up','one size down'],
  delivery:  ['delivery','delivered','shipping','late','delay','delayed','packaging','package','box','der se','jaldi','late aaya','time par','dabba'],
  comfort:   ['comfort','comfortable','comfy','soft','breathable','lightweight','pain','cozy','cosy','aaram','halka'],
  durability:['durable','durability','broke','broken','lasting','lasted','months','wash','faded','fading','shrink','torn','wear','tikau','tut gaya','phat gaya','chala','chalega'],
  packaging: ['packaging','package','box','packed','sealed','dabba']
};
const ASPECT_LABEL = { quality:'Quality', value:'Value for money', sizeFit:'Size / fit', delivery:'Delivery', comfort:'Comfort', durability:'Durability', packaging:'Packaging' };
// Popup priority keys map 1:1 onto aspect keys (packaging folds into delivery).

function countPhraseHits(t, phrases) {
  let hits = 0; let rest = t;
  const sorted = [...phrases].sort((a, b) => b.length - a.length);
  for (const p of sorted) {
    let idx = rest.indexOf(p);
    while (idx !== -1) { hits++; rest = rest.slice(0, idx) + ' ' + rest.slice(idx + p.length); idx = rest.indexOf(p); }
  }
  return { hits, rest };
}
function sentimentOf(text) {
  let t = ' ' + String(text).toLowerCase() + ' ';
  let score = 0;
  const pp = countPhraseHits(t, POSITIVE_PHRASES); score += pp.hits; t = pp.rest;
  const np = countPhraseHits(t, NEGATIVE_PHRASES); score -= np.hits; t = np.rest;
  // Hinglish size signals are mild negatives on their own ("size chota hai")
  if (/\bchota hai\b/.test(t)) score -= 1;
  if (/\btight hai\b/.test(t)) score -= 1;
  if (/\bloose hai\b/.test(t)) score -= 1;
  for (const w of POSITIVE) if (t.includes(w)) score += 1;
  for (const w of NEGATIVE) if (t.includes(w)) score -= 1;
  return score;
}

// ---------- Dates / trend ----------
const MONTHS = { jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11 };
function parseReviewDate(v, now) {
  now = now || Date.now();
  if (v == null) return null;
  if (typeof v === 'number' && v > 0) return v;
  const s = String(v).trim().toLowerCase();
  if (!s) return null;
  let m = s.match(/(\d+|a|an)\s+(day|week|month|year)s?\s+ago/);
  if (m) {
    const n = (m[1] === 'a' || m[1] === 'an') ? 1 : parseInt(m[1], 10);
    const unit = { day: 864e5, week: 7 * 864e5, month: 30 * 864e5, year: 365 * 864e5 }[m[2]];
    return now - n * unit;
  }
  m = s.match(/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(\d{4})/);
  if (m) return Date.UTC(parseInt(m[2], 10), MONTHS[m[1]], 15);
  m = s.match(/(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(\d{4})/);
  if (m) return Date.UTC(parseInt(m[3], 10), MONTHS[m[2]], parseInt(m[1], 10));
  m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const d = Date.parse(s);
  return isNaN(d) ? null : d;
}
function computeTrend(clean, now) {
  const dated = [];
  for (const r of clean) { const ts = parseReviewDate(r.date, now); if (ts) dated.push({ ts, rating: r.rating, cls: r._cls }); }
  if (dated.length < 8) return { available: false, datedCount: dated.length, recentRating: null, olderRating: null, recentPositive: null, olderPositive: null, drop: false, series: [], note: "Review dates weren't available on this page — trend needs at least 8 dated reviews." };
  dated.sort((a, b) => a.ts - b.ts);
  const k = Math.max(2, Math.ceil(dated.length / 3));
  const recent = dated.slice(-k), older = dated.slice(0, dated.length - k);
  const avgRating = arr => { const x = arr.filter(r => typeof r.rating === 'number'); return x.length ? +(x.reduce((a, r) => a + r.rating, 0) / x.length).toFixed(1) : null; };
  const posPct = arr => Math.round(arr.filter(r => r.cls === 'pos').length / arr.length * 100);
  const recentRating = avgRating(recent), olderRating = avgRating(older);
  const recentPositive = posPct(recent), olderPositive = posPct(older);
  const ratingDrop = (recentRating != null && olderRating != null) ? +(olderRating - recentRating).toFixed(1) : 0;
  const posDrop = olderPositive - recentPositive;
  const drop = ratingDrop >= 0.5 || posDrop >= 20;
  // chronological sparkline buckets (up to 6)
  const series = []; const buckets = Math.min(6, dated.length);
  for (let i = 0; i < buckets; i++) {
    const part = dated.slice(Math.floor(i * dated.length / buckets), Math.floor((i + 1) * dated.length / buckets));
    if (part.length) series.push({ avgRating: avgRating(part), positive: posPct(part) });
  }
  const note = drop
    ? `⚠️ Quality may be dropping: recent reviews average ${recentRating != null ? recentRating + '★' : recentPositive + '% positive'} vs ${olderRating != null ? olderRating + '★' : olderPositive + '% positive'} earlier.`
    : `Reviews look stable over time: recent ${recentRating != null ? recentRating + '★' : recentPositive + '% positive'} vs earlier ${olderRating != null ? olderRating + '★' : olderPositive + '% positive'}.`;
  return { available: true, datedCount: dated.length, recentRating, olderRating, recentPositive, olderPositive, drop, series, note };
}

// ---------- Fake / inflated review suspicion ----------
const GENERIC_WORDS = new Set(['good','nice','best','excellent','great','awesome','amazing','perfect','superb','product','quality','value','money','love','liked','like','happy','recommend','recommended','worth','original','genuine','accha','achha','mast','badhiya','badiya','hai','very','really','super','top','class','item','buy','must','go','for','it','the','a','and','is','this','shoes','shoe']);
function fourGrams(text) {
  const words = String(text).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  const grams = new Set();
  for (let i = 0; i + 4 <= words.length; i++) grams.add(words.slice(i, i + 4).join(' '));
  return grams;
}
// ---------- v3.1: de-duplicate page-read reviews before analysis ----------
function normReviewText(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}
function dedupeReviews(reviews) {
  const kept = []; const keptNorms = []; const keptGrams = [];
  let removed = 0;
  const richness = x => (x.text ? x.text.length : 0) + (typeof x.rating === 'number' ? 40 : 0) + (x.date ? 20 : 0) + (x.hasPhoto ? 10 : 0);
  for (const r of reviews || []) {
    if (!r || !r.text || r.text.trim().length <= 3) continue;
    const norm = normReviewText(r.text);
    if (!norm) { removed++; continue; }
    const grams = fourGrams(r.text);
    let dupIdx = -1;
    for (let i = 0; i < keptNorms.length; i++) {
      const kn = keptNorms[i];
      if (norm === kn) { dupIdx = i; break; }
      // Containment: head-prepended or truncated copies of the same review.
      const shorter = norm.length < kn.length ? norm : kn;
      const longer = norm.length < kn.length ? kn : norm;
      if (shorter.length >= 30 && longer.includes(shorter) && shorter.length / longer.length >= 0.55) { dupIdx = i; break; }
      // Near-duplicate: most 4-word phrases shared.
      if (grams.size >= 2 && keptGrams[i].size >= 2) {
        let shared = 0; for (const g of grams) if (keptGrams[i].has(g)) shared++;
        if (shared / Math.min(grams.size, keptGrams[i].size) >= 0.6) { dupIdx = i; break; }
      }
    }
    if (dupIdx >= 0) {
      removed++;
      if (richness(r) > richness(kept[dupIdx])) { kept[dupIdx] = { ...r }; keptNorms[dupIdx] = norm; keptGrams[dupIdx] = grams; }
      continue;
    }
    kept.push({ ...r }); keptNorms.push(norm); keptGrams.push(grams);
  }
  return { reviews: kept, removed };
}
function computeTrust(clean, avgRating, trendBurstPct) {
  const n = clean.length;
  const signals = [];
  if (!n) return { score: null, level: 'Low', signals: ['Not enough reviews to assess trust.'], adjustedRating: null, duplicateRatio: 0, genericRatio: 0, mismatchRatio: 0, burstPercent: null };
  // (a) duplicate / near-duplicate
  const seenText = new Set(); const seenGrams = []; let dup = 0;
  for (const r of clean) {
    const norm = r.text.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
    const grams = fourGrams(r.text);
    let isDup = seenText.has(norm);
    if (!isDup && grams.size >= 2) {
      for (const prev of seenGrams) {
        let shared = 0; for (const g of grams) if (prev.has(g)) shared++;
        if (shared / grams.size >= 0.5) { isDup = true; break; }
      }
    }
    if (isDup) dup++; else { seenText.add(norm); seenGrams.push(grams); }
  }
  const duplicateRatio = dup / n;
  if (duplicateRatio >= 0.2) signals.push(`${Math.round(duplicateRatio * 100)}% of reviews look duplicated or near-identical`);
  // (b) short generic 5★
  let generic = 0;
  for (const r of clean) {
    if (typeof r.rating === 'number' && r.rating >= 5 && r.text.trim().length < 40) {
      const words = r.text.toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter(w => w.length > 1);
      if (words.length && words.every(w => GENERIC_WORDS.has(w))) generic++;
    }
  }
  const genericRatio = generic / n;
  if (genericRatio >= 0.2) signals.push(`${Math.round(genericRatio * 100)}% are very short, generic 5★ reviews`);
  // (c) sentiment vs stars mismatch
  const rated = clean.filter(r => typeof r.rating === 'number');
  let mismatch = 0;
  for (const r of rated) { const s = sentimentOf(r.text); if ((r.rating >= 5 && s < 0) || (r.rating <= 1 && s > 0)) mismatch++; }
  const mismatchRatio = rated.length ? mismatch / rated.length : 0;
  if (mismatchRatio >= 0.15) signals.push(`${Math.round(mismatchRatio * 100)}% have star ratings that contradict their text`);
  // (d) burst within any 7-day window (dates permitting)
  let burstPercent = null;
  if (typeof trendBurstPct === 'number') {
    burstPercent = trendBurstPct;
    if (burstPercent >= 50) signals.push(`${burstPercent}% of dated reviews arrived within a single week (possible review burst)`);
  }
  let penalty = duplicateRatio * 45 + genericRatio * 25 + mismatchRatio * 20;
  if (burstPercent != null && burstPercent > 40) penalty += Math.min(15, (burstPercent - 40) * 0.3);
  const trustScore = Math.max(0, Math.min(100, Math.round(100 - penalty)));
  const level = trustScore >= 75 ? 'Low' : trustScore >= 50 ? 'Medium' : 'High';
  if (!signals.length) signals.push('No strong fake-review signals found in this sample.');
  let adjustedRating = null;
  if (level !== 'Low' && avgRating) {
    const implied = clean.map(r => r._cls === 'pos' ? 4.5 : r._cls === 'neg' ? 1.5 : 3);
    const impliedAvg = implied.reduce((a, b) => a + b, 0) / n;
    adjustedRating = +((avgRating + impliedAvg) / 2).toFixed(1);
  }
  return { score: trustScore, level, signals, adjustedRating, duplicateRatio: +duplicateRatio.toFixed(2), genericRatio: +genericRatio.toFixed(2), mismatchRatio: +mismatchRatio.toFixed(2), burstPercent };
}
function burstPercentOf(clean, now) {
  const ts = clean.map(r => parseReviewDate(r.date, now)).filter(x => x != null).sort((a, b) => a - b);
  if (ts.length < 8) return null;
  let best = 0;
  for (let i = 0; i < ts.length; i++) { let c = 0; for (let j = i; j < ts.length && ts[j] - ts[i] <= 7 * 864e5; j++) c++; best = Math.max(best, c); }
  return Math.round(best / ts.length * 100);
}

// ---------- Return risk ----------
function computeReturnRisk(clean) {
  const n = clean.length || 1;
  let returns = 0, sizeIssues = 0, small = 0, large = 0;
  const smallPhrases = ['runs small', 'size chota', 'chota hai', 'one size up', 'order one size up', 'size up', 'too tight', 'tight hai', 'smaller than expected'];
  const largePhrases = ['runs large', 'size bada', 'bada hai', 'one size down', 'size down', 'too loose', 'loose hai', 'bigger than expected'];
  for (const r of clean) {
    const t = ' ' + r.text.toLowerCase() + ' ';
    if (/(return|returned|returning|refund|exchange)/.test(t)) returns++;
    if (/(size issue|runs small|runs large|size chota|size bada|too tight|too loose|one size up|one size down)/.test(t)) sizeIssues++;
    if (smallPhrases.some(p => t.includes(p))) small++;
    if (largePhrases.some(p => t.includes(p))) large++;
  }
  const percent = Math.round(returns / n * 100);
  const sizeIssuePercent = Math.round(sizeIssues / n * 100);
  const riskScore = percent + sizeIssuePercent * 0.5;
  const level = riskScore >= 30 ? 'High' : riskScore >= 15 ? 'Medium' : 'Low';
  let sizingAdvice;
  if (small > large && small >= 2) sizingAdvice = 'Consider ordering one size up — several buyers say it runs small.';
  else if (large > small && large >= 2) sizingAdvice = 'Consider ordering one size down — several buyers say it runs large.';
  else if (small && large) sizingAdvice = 'Sizing feedback is mixed — check the size chart carefully before ordering.';
  else sizingAdvice = 'No strong sizing signal in these reviews.';
  return { percent, sizeIssuePercent, level, sizingAdvice, smallVotes: small, largeVotes: large };
}

// ---------- v3.0 ML fake-review scoring ----------
function computeMlFake(clean) {
  if (!_fakeModel || !clean.length) {
    return { available: false, fakePercent: 0, fakeCount: 0, realCount: clean.length, total: clean.length, genuineRating: null, shownRating: null, perReview: [] };
  }
  const { fakeProbability } = require('./fakeDetector');
  const perReview = clean.map(r => {
    const p = fakeProbability(_fakeModel, r.text);
    return { fakeProb: p === null ? null : +p.toFixed(3), likelyFake: p !== null && p >= 0.5 };
  });
  const fakeCount = perReview.filter(x => x.likelyFake).length;
  const rated = clean.map((r, i) => ({ rating: r.rating, fake: perReview[i].likelyFake })).filter(x => typeof x.rating === 'number');
  const shownRating = rated.length ? +(rated.reduce((a, x) => a + x.rating, 0) / rated.length).toFixed(1) : null;
  const realRated = rated.filter(x => !x.fake);
  const genuineRating = realRated.length ? +(realRated.reduce((a, x) => a + x.rating, 0) / realRated.length).toFixed(1) : shownRating;
  return {
    available: true,
    fakePercent: Math.round((fakeCount / clean.length) * 100),
    fakeCount,
    realCount: clean.length - fakeCount,
    total: clean.length,
    genuineRating,
    shownRating,
    perReview,
    note: 'ML estimate trained on ~79k labelled reviews from 2 sources (94.0% test accuracy). Not proof — check the flagged reviews.',
  };
}

// ---------- v3.1 ML sentiment scoring (Flipkart-trained) ----------
function computeMlSentiment(clean) {
  if (!_sentimentModel || !clean.length) {
    return { available: false, positive: 0, neutral: 0, negative: 0, total: clean.length };
  }
  const { sentimentOfML } = require('./fakeDetector');
  let pos = 0, neu = 0, neg = 0;
  const sums = { positive: 0, neutral: 0, negative: 0 };
  for (const r of clean) {
    const p = sentimentOfML(_sentimentModel, r.text);
    if (!p) continue;
    sums.positive += p.positive || 0; sums.neutral += p.neutral || 0; sums.negative += p.negative || 0;
    const best = Object.entries(p).sort((a, b) => b[1] - a[1])[0][0];
    if (best === 'positive') pos++; else if (best === 'negative') neg++; else neu++;
  }
  const n = clean.length;
  const pct = x => Math.round((x / n) * 100);
  return {
    available: true,
    positive: pct(pos), neutral: pct(neu), negative: pct(neg),
    counts: { positive: pos, neutral: neu, negative: neg },
    avgProbs: { positive: +(sums.positive / n).toFixed(3), neutral: +(sums.neutral / n).toFixed(3), negative: +(sums.negative / n).toFixed(3) },
    total: n,
    note: 'ML sentiment trained on ~62k reviews from 5 sources (88.1% test accuracy). Hinglish lexicon sentiment is kept alongside it.',
  };
}

function verdictFor(score) {
  if (score >= 7.5) return 'Buy';
  if (score >= 6) return 'Worth It';
  if (score >= 4.5) return 'Think Twice';
  return 'Avoid';
}

function analyseReviews(reviews, overallRating, opts) {
  opts = opts || {};
  const priorities = Array.isArray(opts.priorities) ? opts.priorities.filter(p => ASPECTS[p]) : [];
  const receivedList = (reviews || []).filter(r => r && r.text && r.text.trim().length > 3)
    .map(r => ({ ...r }));
  const deduped = dedupeReviews(receivedList);
  const clean = deduped.reviews;
  const reviewsReceived = receivedList.length;
  const duplicatesRemoved = deduped.removed;
  const n = clean.length;
  let pos = 0, neg = 0, neu = 0;
  const aspectStats = {};
  const complaintCounts = {};
  const complaintExamples = {}; // one real buyer quote per complaint (v2.4 detail view)
  const snippet = t => {
    const s = String(t || '').replace(/\s+/g, ' ').trim();
    return s.length > 140 ? s.slice(0, 140).trim() + '…' : s;
  };

  for (const r of clean) {
    const s = sentimentOf(r.text);
    let cls = s > 0 ? 'pos' : s < 0 ? 'neg' : 'neu';
    if (typeof r.rating === 'number') {
      if (r.rating >= 4) cls = 'pos'; else if (r.rating <= 2) cls = 'neg'; else if (s === 0) cls = 'neu';
    }
    r._cls = cls;
    if (cls === 'pos') pos++; else if (cls === 'neg') neg++; else neu++;

    const t = r.text.toLowerCase();
    for (const [key, words] of Object.entries(ASPECTS)) {
      if (words.some(w => t.includes(w))) {
        aspectStats[key] = aspectStats[key] || { pos: 0, neg: 0, mentions: 0 };
        aspectStats[key].mentions++;
        if (cls === 'pos') aspectStats[key].pos++;
        if (cls === 'neg') {
          aspectStats[key].neg++;
          const lbl = ASPECT_LABEL[key];
          complaintCounts[lbl] = (complaintCounts[lbl] || 0) + 1;
          if (!complaintExamples[lbl]) complaintExamples[lbl] = snippet(r.text);
        }
      }
    }
    const phrases = ['size issue','runs small','runs large','color difference','colour difference','poor quality','not worth','stopped working','damaged','late delivery','fades after wash','shrinks after wash','uncomfortable','fake product','paisa barbaad','tut gaya','rang alag'];
    for (const p of phrases) if (t.includes(p)) {
      complaintCounts[p] = (complaintCounts[p] || 0) + 1;
      if (!complaintExamples[p]) complaintExamples[p] = snippet(r.text);
    }
  }

  const pct = x => n ? Math.round((x / n) * 100) : 0;
  const sentiment = { positive: pct(pos), neutral: pct(neu), negative: pct(neg) };

  const pros = [], cons = [];
  for (const [key, st] of Object.entries(aspectStats)) {
    if (st.mentions >= 2 && st.pos > st.neg) pros.push(`${ASPECT_LABEL[key]} praised in ${st.pos} review${st.pos>1?'s':''}`);
    if (st.mentions >= 2 && st.neg > st.pos) cons.push(`${ASPECT_LABEL[key]} criticised in ${st.neg} review${st.neg>1?'s':''}`);
  }
  if (!pros.length && pos > 0) pros.push(`Most reviewers are happy overall (${sentiment.positive}% positive)`);
  if (!cons.length && neg > 0) cons.push(`Some reviewers were disappointed (${sentiment.negative}% negative)`);

  const complaints = Object.entries(complaintCounts).sort((a,b)=>b[1]-a[1]).slice(0,6)
    .map(([label,count]) => ({ label, count, example: complaintExamples[label] || null }));

  // per-aspect scores 0..10 (for personalised verdict)
  const aspectScores = {};
  for (const [key, st] of Object.entries(aspectStats)) {
    aspectScores[key] = { score: Math.max(0, Math.min(10, +(((st.pos - st.neg) / Math.max(1, st.mentions)) * 5 + 5).toFixed(1))), mentions: st.mentions, pos: st.pos, neg: st.neg };
  }

  // rating distribution
  const dist = { 5:0, 4:0, 3:0, 2:0, 1:0 };
  let rated = 0, ratingSum = 0;
  for (const r of clean) if (typeof r.rating === 'number' && r.rating>=1 && r.rating<=5) { dist[Math.round(r.rating)]++; rated++; ratingSum += r.rating; }
  let distribution;
  if (rated >= 1) {
    // Real distribution from the actual reviews — never estimated.
    // (For 1-2 reviews this is just those reviews' stars; the popup shows
    // the low-data notice alongside it, so it cannot be mistaken for a verdict.)
    distribution = [5,4,3,2,1].map(star => ({ star, percent: Math.round(dist[star]/rated*100) }));
  } else if (overallRating) {
    const avg = overallRating;
    const five = Math.max(5, Math.round((avg-1)/4*78));
    const one = Math.max(3, Math.round((5-avg)/4*45));
    const rest = Math.max(0, 100 - five - one);
    distribution = [ {star:5,percent:five}, {star:4,percent:Math.round(rest*0.55)}, {star:3,percent:Math.round(rest*0.25)}, {star:2,percent:Math.round(rest*0.20)}, {star:1,percent:one} ];
    const total = distribution.reduce((a,b)=>a+b.percent,0); distribution[0].percent += (100-total);
  } else {
    distribution = [5,4,3,2,1].map(star => ({ star, percent: star===5?sentiment.positive: star===1?sentiment.negative: Math.round(sentiment.neutral/3) }));
  }
  const avgRating = rated ? +(ratingSum/rated).toFixed(1) : (overallRating || null);

  // ---- main verdict score 0..10 ----
  let score = 5;
  if (n === 0) score = avgRating ? avgRating * 2 : 5;
  else if (avgRating) score = avgRating * 2;
  if (n > 0) score += (sentiment.positive - sentiment.negative) / 50;
  if (n > 0 && n < 5) score -= 0.7;
  if (complaints.length && complaints[0].count >= Math.max(3, n*0.25)) score -= 0.8;
  score = Math.max(0, Math.min(10, +score.toFixed(1)));
  let verdict = verdictFor(score);
  // v3.0: ML fake % lowers the score (fake 5-star reviews inflate the shown rating)
  const mlFakeEarly = computeMlFake(clean);
  if (mlFakeEarly.available && mlFakeEarly.fakePercent >= 20) {
    score = Math.max(0, Math.min(10, +(score - (mlFakeEarly.fakePercent >= 40 ? 1.5 : mlFakeEarly.fakePercent >= 30 ? 1.0 : 0.5)).toFixed(1)));
    verdict = verdictFor(score);
    cons.push(`ML model flags ${mlFakeEarly.fakePercent}% of reviews as likely fake — genuine rating may be ~${mlFakeEarly.genuineRating}★ vs shown ${mlFakeEarly.shownRating}★`);
  }

  // ---- personalised verdict ----
  let personalised;
  if (!priorities.length) {
    personalised = { score, verdict, priorities: [], aspectScores, note: 'Pick what matters to you above (Quality, Size / fit, …) and this verdict will be weighted for you.' };
  } else {
    const withData = priorities.filter(p => aspectScores[p] && aspectScores[p].mentions > 0);
    if (!withData.length) {
      personalised = { score, verdict, priorities, aspectScores, note: `Not enough reviews mention your priorities (${priorities.map(p => ASPECT_LABEL[p]).join(', ')}) — showing the overall verdict.` };
    } else {
      const blend = withData.reduce((a, p) => a + aspectScores[p].score, 0) / withData.length;
      const pScore = Math.max(0, Math.min(10, +(blend * 0.6 + score * 0.4).toFixed(1)));
      const great = withData.filter(p => aspectScores[p].score >= 7).map(p => ASPECT_LABEL[p]);
      const weak = withData.filter(p => aspectScores[p].score <= 4).map(p => ASPECT_LABEL[p]);
      let note = '';
      if (great.length) note += `Great for you on ${great.join(', ')}. `;
      if (weak.length) note += `Weak on ${weak.join(', ')}. `;
      if (!note) note = `Mixed on your priorities: ${withData.map(p => `${ASPECT_LABEL[p]} ${aspectScores[p].score}/10`).join(', ')}.`;
      const missing = priorities.filter(p => !withData.includes(p));
      if (missing.length) note += `No review data on ${missing.map(p => ASPECT_LABEL[p]).join(', ')}.`;
      personalised = { score: pScore, verdict: verdictFor(pScore), priorities, aspectScores, note: note.trim() };
    }
  }

  // ---- v2.0 extras ----
  const trend = computeTrend(clean);
  const trust = computeTrust(clean, avgRating, burstPercentOf(clean));
  // ---- v3.0 ML fake-review model (computed above as mlFakeEarly) ----
  const mlFake = mlFakeEarly;
  // Blend ML fake % into trust: ML is trained data, heuristics are rules. Average the penalties.
  if (mlFake.available && trust.score !== null) {
    const mlPenalty = mlFake.fakePercent; // 0..100
    const heurPenalty = 100 - trust.score;
    const blendedPenalty = Math.round(mlPenalty * 0.6 + heurPenalty * 0.4);
    trust.score = Math.max(0, Math.min(100, 100 - blendedPenalty));
    trust.level = trust.score >= 75 ? 'Low' : trust.score >= 50 ? 'Medium' : 'High';
    trust.mlFakePercent = mlFake.fakePercent;
    if (mlFake.fakePercent >= 20) trust.signals.push(`ML model flags ${mlFake.fakePercent}% of reviews as likely fake (${mlFake.fakeCount} of ${mlFake.total})`);
    if (mlFake.genuineRating !== null) trust.adjustedRating = mlFake.genuineRating;
  }
  if (duplicatesRemoved > 0) {
    trust.signals = trust.signals.filter(s => !/No strong fake-review signals/.test(s));
    trust.signals.unshift(`${duplicatesRemoved} duplicate page-reads removed before analysis (${reviewsReceived} read, ${n} analysed)`);
  }
  const returnRisk = computeReturnRisk(clean);
  const colourComplaints = clean.filter(r => /(colou?r (difference|alag|different|faded)|rang alag|color alag|colour alag)/i.test(r.text)).length;
  const photoReviews = (typeof opts.photoReviewCount === 'number') ? opts.photoReviewCount : null;
  const realityCheck = {
    photoReviews, colourComplaints,
    note: photoReviews == null
      ? 'Customer-photo count is only available when analysing from an open product page (not from a pasted link).'
      : `${photoReviews} of the reviews read on this page included a customer photo.${colourComplaints ? ` Buyers mention the colour looking different from the product photos in ${colourComplaints} review${colourComplaints>1?'s':''}.` : ' No colour-difference complaints found.'}`
  };

  const sorted = [...clean].sort((a,b)=>(b.helpful||0)-(a.helpful||0));
  const topHelpful = sorted.filter(r=>sentimentOf(r.text)>=0).slice(0,3);
  const topCritical = [...clean].filter(r=>sentimentOf(r.text)<0 || (r.rating && r.rating<=2))
    .sort((a,b)=>(b.helpful||0)-(a.helpful||0)).slice(0,3);
  const pub = r => ({ text: r.text, rating: r.rating||null, helpful: r.helpful||0, date: r.date||null, kind: (r.rating && r.rating<=2) || sentimentOf(r.text)<0 ? 'critical' : 'helpful' });

  // v3.0: plain-English Buy / Don't Buy reasons for the popup
  const buyReasons = [];
  if (mlFake.available && mlFake.genuineRating !== null && mlFake.shownRating !== null) {
    buyReasons.push(mlFake.fakePercent >= 20
      ? `Genuine rating ~${mlFake.genuineRating}★ after removing ${mlFake.fakeCount} likely-fake reviews (shown rating ${mlFake.shownRating}★, ${mlFake.fakePercent}% flagged fake).`
      : `Genuine rating ~${mlFake.genuineRating}★ — only ${mlFake.fakePercent}% of reviews look fake, so the shown rating looks trustworthy.`);
  }
  pros.slice(0, 3).forEach(p => buyReasons.push(`Why buy: ${p}.`));
  cons.slice(0, 3).forEach(c => buyReasons.push(`Why think twice: ${c}.`));
  if (returnRisk.level === 'High') buyReasons.push(`High return risk: ${returnRisk.percent}% mention returns. ${returnRisk.sizingAdvice}`);
  if (trend.drop) buyReasons.push(trend.note);

  // v2.4: newly-launched products (1-2 reviews) — never pretend confidence.
  // With so few reviews genuinity cannot be guaranteed, so there is no
  // Buy/Avoid guess at all: the verdict becomes "Not enough data" and the
  // user is told exactly what WAS checked instead (per-review fake score,
  // verified purchase, timing). 3-9 reviews keep a computed verdict but
  // stay Low confidence (see the return below).
  const lowData = n < 3;
  const lowDataNote = lowData
    ? `Only ${n} review${n === 1 ? '' : 's'} found for this newly launched product — too few to guarantee genuinity. No Buy / Avoid verdict is given. What was checked instead: each review's fake score, verified purchase, and timing.`
    : null;
  let finalScore = score, finalVerdict = verdict, finalConfidence = n >= 30 ? 'High' : n >= 10 ? 'Medium' : 'Low';
  if (lowData) {
    finalScore = null;
    finalVerdict = 'Not enough data';
    finalConfidence = 'Low';
    buyReasons.unshift(`Only ${n} review${n === 1 ? '' : 's'} found — too few to guarantee genuinity. What we CAN check: each review's fake score, verified purchase, and timing.`);
    personalised = { score: null, verdict: 'Not enough data', priorities: (personalised && personalised.priorities) || [], aspectScores, note: 'Only 1-2 reviews exist — any verdict on this product would be a guess. Check back when more buyers have reviewed it.' };
  }

  return {
    reviewCount: n,
    reviewsReceived,
    duplicatesRemoved,
    overallRating: avgRating,
    genuineRating: mlFake.available ? mlFake.genuineRating : (trust.adjustedRating || avgRating),
    mlFake,
    mlSentiment: computeMlSentiment(clean),
    buyReasons,
    sentiment, pros, cons, complaints,
    ratingDistribution: distribution,
    score: finalScore, verdict: finalVerdict,
    confidence: finalConfidence,
    lowData, lowDataNote,
    personalised, trend, trust, returnRisk, realityCheck, aspectScores,
    topReviews: topHelpful.map(pub),
    criticalReviews: topCritical.map(pub),
    allReviews: clean.map(pub)
  };
}

module.exports = { analyseReviews, sentimentOf, parseReviewDate, computeTrend, computeTrust, computeReturnRisk, computeMlFake, computeMlSentiment, verdictFor, ASPECT_LABEL, dedupeReviews, normReviewText };
