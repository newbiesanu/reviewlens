'use strict';
/**
 * ReviewLens ML inference in pure JavaScript (no Python needed at runtime).
 * Loads the JSON exported by train_models.py (TF-IDF vocab + Logistic Regression weights)
 * and scores a review text: P(fake) and sentiment probabilities.
 *
 * Use in backend/server.js:
 *   const { loadModel, fakeProbability, sentimentOfML, genuineRating } = require('./fakeDetector');
 *   const fakeModel = loadModel(require('./fake_detector.json'));
 *   const p = fakeProbability(fakeModel, "Love this! Well made..."); // 0..1
 *
 * Tokenisation MUST match train_models.py clean_text + TfidfVectorizer:
 *   lowercase -> keep [a-z0-9\s'] -> WORD tokens = /[a-z0-9]{2,}/g (sklearn
 *   token_pattern: 2+ chars, contractions split) -> 1-grams + 2-grams;
 *   CHAR grams use whitespace words incl. single letters/apostrophes.
 *   tf = 1 + log(count) (sublinear), value = tf * idf, then L2-normalise.
 */
const fs = require('fs');
const path = require('path');

function loadModel(jsonOrPath) {
  const data = typeof jsonOrPath === 'string'
    ? JSON.parse(fs.readFileSync(jsonOrPath, 'utf8'))
    : jsonOrPath;
  const index = new Map();
  data.vocabulary.forEach((word, i) => index.set(word, i));
  return { ...data, index };
}

function loadModelIfExists(fileName) {
  const p = path.join(__dirname, fileName);
  try {
    if (fs.existsSync(p)) return loadModel(p);
  } catch (e) { /* fall back to rule-based engine */ }
  return null;
}

function tokenize(text) {
  const clean = String(text || '').toLowerCase().replace(/[^a-z0-9\s']/g, ' ');
  return clean.match(/[a-z0-9']+/g) || [];
}

// Word features MUST match sklearn TfidfVectorizer's default token_pattern
// (?u)\b\w\w+\b: only runs of 2+ word chars count, so single-letter words
// ("I", "a") are dropped and contractions split ("don't" -> "don").
// This matters for bigrams: dropping "I" makes its neighbours adjacent
// ("comfortable love" from "comfortable. I love"). The old JS kept "I" as a
// token, so its bigrams did not match Python (found by v4 verification).
function wordTokens(text) {
  const clean = String(text || '').toLowerCase().replace(/[^a-z0-9\s']/g, ' ');
  return clean.match(/[a-z0-9]{2,}/g) || [];
}

function tfidfVector(model, text) {
  // Word unigrams/bigrams use sklearn's token rules (see wordTokens);
  // char_wb grams use the raw whitespace words (single letters and
  // apostrophes included), exactly as sklearn's char_wb does.
  const tokens = tokenize(text);
  const wtokens = wordTokens(text);
  const counts = new Map();
  const add = (gram) => {
    const idx = model.index.get(gram);
    if (idx !== undefined) counts.set(idx, (counts.get(idx) || 0) + 1);
  };
  for (let i = 0; i < wtokens.length; i++) {
    add(wtokens[i]);
    if (i + 1 < wtokens.length) add(wtokens[i] + ' ' + wtokens[i + 1]);
  }
  // v2 fake model: char_wb 3-5 grams (sklearn pads each token with spaces).
  // Stored in vocab with a 'c:' prefix; block starts at model.word_count.
  if (model.char_ngram_range) {
    const [lo, hi] = model.char_ngram_range;
    for (const w of tokens) {
      const p = ' ' + w + ' ';
      for (let n = lo; n <= hi; n++) {
        for (let i = 0; i + n <= p.length; i++) add('c:' + p.substr(i, n));
      }
    }
  }
  // sparse vector: Map idx -> tfidf value.
  // sklearn hstack L2-normalises each TF-IDF block separately, so do the same:
  // word block = idx < word_count, char block = idx >= word_count.
  const wc = model.word_count || Infinity;
  const blocks = [new Map(), new Map()];
  for (const [idx, c] of counts) {
    blocks[idx < wc ? 0 : 1].set(idx, (1 + Math.log(c)) * model.idf[idx]);
  }
  const vec = new Map();
  for (const block of blocks) {
    let norm = 0;
    for (const v of block.values()) norm += v * v;
    norm = Math.sqrt(norm) || 1;
    for (const [idx, v] of block) vec.set(idx, v / norm);
  }
  return vec;
}

function predictProba(model, text) {
  const vec = tfidfVector(model, text);
  const scores = model.coef.map((row, k) => {
    let s = model.intercept[k] || 0;
    for (const [idx, v] of vec) s += row[idx] * v;
    return s;
  });
  // Binary logistic: sklearn stores ONE coef row for 2 classes; P(class1) = sigmoid(score)
  if (model.label_names.length === 2 && model.coef.length === 1) {
    const p1 = 1 / (1 + Math.exp(-scores[0]));
    return { [model.label_names[0]]: 1 - p1, [model.label_names[1]]: p1 };
  }
  // Multiclass softmax
  const max = Math.max(...scores);
  const exps = scores.map(s => Math.exp(s - max));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  const out = {};
  model.label_names.forEach((label, i) => { out[label] = exps[i] / sum; });
  return out;
}

/** P(review is fake). Model labels are ["real","fake"]. Returns null if no model. */
function fakeProbability(model, text) {
  if (!model) return null;
  const p = predictProba(model, text);
  return typeof p.fake === 'number' ? p.fake : null;
}

/** ML sentiment: {positive, neutral, negative} probabilities. */
function sentimentOfML(model, text) {
  if (!model) return null;
  return predictProba(model, text);
}

/**
 * Genuine rating: average rating using only likely-real reviews.
 * reviews: [{text, rating}]  threshold: drop reviews with P(fake) >= 0.5
 * Returns { shownRating, genuineRating, fakeCount, realCount, fakePercent }
 */
function genuineRating(model, reviews, threshold = 0.5) {
  const rated = (reviews || []).filter(r => typeof r.rating === 'number');
  if (!rated.length) return { shownRating: null, genuineRating: null, fakeCount: 0, realCount: 0, fakePercent: 0 };
  const shownRating = +(rated.reduce((a, r) => a + r.rating, 0) / rated.length).toFixed(1);
  if (!model) return { shownRating, genuineRating: shownRating, fakeCount: 0, realCount: rated.length, fakePercent: 0 };
  let fakeCount = 0;
  const realRatings = [];
  for (const r of rated) {
    const p = fakeProbability(model, r.text);
    if (p !== null && p >= threshold) fakeCount++;
    else realRatings.push(r.rating);
  }
  const genuine = realRatings.length ? +(realRatings.reduce((a, b) => a + b, 0) / realRatings.length).toFixed(1) : shownRating;
  return {
    shownRating,
    genuineRating: genuine,
    fakeCount,
    realCount: realRatings.length,
    fakePercent: Math.round((fakeCount / rated.length) * 100),
  };
}

module.exports = { loadModel, loadModelIfExists, fakeProbability, sentimentOfML, genuineRating, predictProba };
