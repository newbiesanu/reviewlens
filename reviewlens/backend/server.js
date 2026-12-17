'use strict';
// ReviewLens backend — Node built-in modules only (http + global fetch). No npm install needed.
// Run: node server.js   (port 8787, or $PORT)
const http = require('http');
const { analyseReviews } = require('./analysis');
const demoData = require('./demoData');

const PORT = process.env.PORT || 8787;
const cache = new Map(); // url -> {at, data}
const TTL = 10 * 60 * 1000;

function detectPlatform(url) {
  const u = String(url || '').toLowerCase();
  if (u.includes('amazon.')) return 'Amazon';
  if (u.includes('flipkart.')) return 'Flipkart';
  if (u.includes('myntra.')) return 'Myntra';
  return 'Other';
}
function stripTags(html) {
  return String(html).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}
function extractTitle(html) {
  const og = html.match(/property=["']og:title["'][^>]*content=["']([^"']+)["']/i) || html.match(/content=["']([^"']+)["'][^>]*property=["']og:title["']/i);
  if (og) return og[1].trim();
  const t = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  return t ? t[1].replace(/\s*[:|].*?(Amazon|Flipkart|Myntra).*$/i, '').trim() : 'Unknown product';
}
function extractRating(html) {
  // v1.2: AGGREGATE rating ONLY. The v1.0/v1.1 version took the FIRST
  // "X out of 5" / "ratingValue" match in the whole page — on Flipkart that
  // was an individual review's 1★, so a 4.4★ product scored as 1★ ("Avoid").
  // An individual review's rating must NEVER be used as the overall rating.
  const raw = String(html || '');
  const text = stripTags(raw);
  const ok = v => (v > 0 && v <= 5) ? v : null;
  // (i) Aggregate phrasing near "Ratings and reviews": "4.4★ based on 792 ratings and 52 reviews"
  let m = text.match(/([0-5](?:\.\d)?)\s*★?\s*based on\s+[\d,]+\s*ratings?/i)
       || text.match(/ratings?\s*(?:and|&)\s*reviews?[^0-9]{0,40}?([0-5](?:\.\d)?)\s*★/i);
  if (m) { const v = ok(parseFloat(m[1])); if (v) return v; }
  // (ii) JSON-LD "aggregateRating" object's ratingValue specifically —
  // parse the aggregateRating block, not any ratingValue on the page.
  const agg = raw.match(/"aggregateRating"\s*:\s*\{([\s\S]{0,500}?)\}/i);
  if (agg) {
    const rv = agg[1].match(/"ratingValue"\s*:\s*"?([0-5](?:\.\d+)?)"?/i);
    if (rv) { const v = ok(parseFloat(rv[1])); if (v) return v; }
  }
  // (iii) Flipkart-style "4.4★" immediately followed by a large ratings count,
  // e.g. "4.4★ 792 Ratings & 52 Reviews".
  m = text.match(/([0-5]\.\d)\s*★\s*\(?\s*[\d,]{2,}\s*ratings?/i);
  if (m) { const v = ok(parseFloat(m[1])); if (v) return v; }
  // (iv) Explicit average-rating fields only (never a bare review rating).
  m = raw.match(/averageRating[^0-9]{0,12}([0-5](?:\.\d)?)/i);
  if (m) { const v = ok(parseFloat(m[1])); if (v) return v; }
  return null;
}
function extractPrice(html) {
  // v2.0: price from price-SPECIFIC markup only — never a wild ₹ guess.
  const raw = String(html || '');
  let m = raw.match(/property=["']product:price:amount["'][^>]*content=["']([\d,]+(?:\.\d+)?)["']/i)
        || raw.match(/content=["']([\d,]+(?:\.\d+)?)["'][^>]*property=["']product:price:amount["']/i)
        || raw.match(/"(?:finalPrice|sellingPrice|priceAmount)"\s*:\s*"?([\d,]{3,})"?/i)
        || raw.match(/class=["'][^"']*(?:price|Price)[^"']*["'][^>]*>\s*(?:₹|Rs\.?)?\s*([\d,]{3,})/i);
  if (m) { const v = parseFloat(m[1].replace(/,/g, '')); if (v >= 50 && v <= 10000000) return Math.round(v); }
  return null;
}
function extractReviews(html, platform) {
  const reviews = [];
  const text = stripTags(html);
  // JSON-LD / embedded review bodies
  const bodyRe = /"reviewBody"\s*:\s*"((?:[^"\\]|\\.){20,600})"/g;
  let m;
  while ((m = bodyRe.exec(html)) && reviews.length < 60) {
    try { reviews.push({ text: JSON.parse('"' + m[1] + '"') }); } catch { reviews.push({ text: m[1] }); }
  }
  if (reviews.length < 3) {
    // Heuristic sentence mining: sentences near review-ish keywords on the visible page text
    const sentences = text.split(/(?<=[.!?])\s+/).filter(s => s.length > 40 && s.length < 400);
    const cues = /(quality|comfortable|delivery|size|fit|price|worth|durable|packaging|product|shoes|fabric|material)/i;
    for (const s of sentences) {
      if (reviews.length >= 40) break;
      if (cues.test(s) && /(good|great|bad|poor|excellent|worst|love|happy|disappoint|amazing|comfortable|value)/i.test(s)) reviews.push({ text: s });
    }
  }
  // de-dupe
  const seen = new Set();
  return reviews.filter(r => { const k = r.text.slice(0, 80); if (seen.has(k)) return false; seen.add(k); return true; });
}

async function analyseUrl(url, priorities) {
  const platform = detectPlatform(url);
  let title = 'Unknown product', rating = null, reviews = [], note = null, fetched = false, price = null;
  try {
    const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 9000);
    const res = await fetch(url, { signal: ctrl.signal, redirect: 'follow', headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
      'Accept-Language': 'en-IN,en;q=0.9', 'Accept': 'text/html,application/xhtml+xml' } });
    clearTimeout(to);
    if (!res.ok) note = `${platform} returned HTTP ${res.status} — the site may be blocking automated fetching. Showing partial data only.`;
    const html = await res.text(); fetched = true;
    title = extractTitle(html); rating = extractRating(html); reviews = extractReviews(html, platform); price = extractPrice(html);
  } catch (e) {
    note = `Could not fetch the product page (${e.name === 'AbortError' ? 'timed out' : e.message}). ${platform} may block automated requests — try the demo, or open the product page and use the extension's "Use current tab" button.`;
  }
  if (fetched && reviews.length < 3 && !note) note = `Only ${reviews.length} review(s) could be extracted — ${platform} loads most reviews behind scripts/login, so this verdict is based on a small sample.`;
  else if (fetched && reviews.length < 3 && note) note += ` Only ${reviews.length} review(s) extracted.`;
  const analysis = analyseReviews(reviews, rating, { priorities });
  return { ok: true, demo: false, platform, url, title, fetched, note, price, ...analysis, sampleReviews: reviews.slice(0, 5) };
}

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' });
  res.end(body);
}

// ---- Gemini AI (Pro) ----
// SECURITY: the API key lives ONLY in the GEMINI_API_KEY env var on the
// server (Railway Variables). It is never in extension code or the repo.
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
function geminiKey() { return String(process.env.GEMINI_API_KEY || '').trim().replace(/^["']|["']$/g, ''); }
function aiConfigured() { return !!geminiKey(); }
const clip = (v, n) => String(v == null ? '' : v).slice(0, n);

async function handleAiAsk(req, res) {
  let body = '';
  req.on('data', c => { body += c; if (body.length > 2e5) req.destroy(); });
  req.on('end', async () => {
    let p;
    try { p = JSON.parse(body || '{}'); } catch { return send(res, 400, { ok: false, error: 'Invalid JSON.' }); }
    const question = clip(p.question, 500).trim();
    if (!question) return send(res, 400, { ok: false, error: 'Question is required.' });
    if (!aiConfigured()) {
      return send(res, 503, { ok: false, configured: false, error: 'AI not configured yet' });
    }
    // Cap everything to protect the free Gemini quota.
    const prod = p.product || {};
    const complaints = (Array.isArray(p.complaints) ? p.complaints : []).slice(0, 8)
      .map(c => ({ label: clip(c && c.label, 60), count: Number(c && c.count) || 0, example: clip(c && c.example, 300) }));
    const pros = (Array.isArray(p.pros) ? p.pros : []).slice(0, 8).map(s => clip(s, 200));
    const cons = (Array.isArray(p.cons) ? p.cons : []).slice(0, 8).map(s => clip(s, 200));
    const reviews = (Array.isArray(p.reviews) ? p.reviews : []).slice(0, 30)
      .map(r => ({ text: clip(r && r.text, 400), rating: (r && typeof r.rating === 'number') ? r.rating : null }))
      .filter(r => r.text.trim().length > 3);

    const context = {
      product: {
        title: clip(prod.title, 200), platform: clip(prod.platform, 30),
        price: (typeof prod.price === 'number') ? prod.price : null,
        score: (typeof prod.score === 'number') ? prod.score : null,
        verdict: clip(prod.verdict, 40),
        genuineRating: (typeof prod.genuineRating === 'number') ? prod.genuineRating : null,
        shownRating: (typeof prod.shownRating === 'number') ? prod.shownRating : null,
        fakePercent: (typeof prod.fakePercent === 'number') ? prod.fakePercent : null
      },
      complaints, pros, cons, reviews
    };
    const prompt =
      'You are ReviewLens AI Sarthi, a friendly buying guide for Indian shoppers.\n' +
      'Answer the user question using ONLY the product data and reviews below. ' +
      'Cite evidence from reviews (short quotes or counts) when possible. ' +
      'Reply in the same language as the question (Hindi, Hinglish, or English). ' +
      'Keep it short and helpful (max ~120 words). If the reviews do not cover the question, say so honestly. ' +
      'Never invent prices, specs, or reviews.\n\n' +
      'PRODUCT DATA:\n' + JSON.stringify(context) + '\n\nQUESTION: ' + question;

    try {
      const ctrl = new AbortController();
      const to = setTimeout(() => ctrl.abort(), 25000);
      const modelsToTry = [GEMINI_MODEL, 'gemini-2.5-flash-lite', 'gemini-2.0-flash', 'gemini-flash-latest']
        .filter((m, i, a) => a.indexOf(m) === i);
      let resp = null, usedModel = GEMINI_MODEL;
      for (const model of modelsToTry) {
        usedModel = model;
        resp = await fetch(
          'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent',
          { method: 'POST', signal: ctrl.signal,
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey() },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.4, maxOutputTokens: 1500 }
            }) });
        if (resp.status !== 404) break;
        console.error('Gemini model not available for this key:', model);
      }
      clearTimeout(to);
      if (resp.status === 429) {
        return send(res, 429, { ok: false, configured: true, error: 'AI free quota reached for now — please try again in a little while.' });
      }
      if (!resp.ok) {
        let detail = '';
        try { const e = await resp.json(); detail = (e && e.error && (e.error.status || e.error.message)) || ''; } catch {}
        console.error('Gemini upstream error', resp.status, String(detail).slice(0, 200));
        return send(res, 502, { ok: false, configured: true, upstream: resp.status, error: 'AI service is unavailable right now. Please try again later.' });
      }
      const data = await resp.json();
      const parts = data && data.candidates && data.candidates[0] && data.candidates[0].content
        ? data.candidates[0].content.parts || [] : [];
      const answer = parts.map(x => x.text || '').join('').trim();
      if (!answer) return send(res, 502, { ok: false, configured: true, error: 'AI gave an empty answer. Please try again.' });
      return send(res, 200, { ok: true, configured: true, answer, model: usedModel });
    } catch (e) {
      const msg = e && e.name === 'AbortError'
        ? 'AI took too long to answer. Please try again.'
        : 'AI service is unavailable right now. Please try again later.';
      return send(res, 502, { ok: false, configured: true, error: msg });
    }
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  const path = new URL(req.url, 'http://x').pathname;
  if (req.method === 'GET' && path === '/health') return send(res, 200, { ok: true, service: 'reviewlens-backend', time: new Date().toISOString() });
  if (req.method === 'GET' && path === '/ai/status') return send(res, 200, { ok: true, configured: aiConfigured() });
  if (req.method === 'POST' && path === '/ai/ask') return handleAiAsk(req, res);
  if (req.method === 'POST' && (path === '/analyse' || path === '/analyse/demo' || path === '/analyse/reviews')) {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 1e6) req.destroy(); });
    req.on('end', async () => {
      try {
        if (path === '/analyse/reviews') {
          // Reviews extracted by the content script from the rendered page
          // (Flipkart etc. render reviews with JS, so server fetch sees ~1).
          const p = JSON.parse(body || '{}');
          const rawReviews = Array.isArray(p.reviews) ? p.reviews : [];
          const reviews = rawReviews.slice(0, 400).map(r => { // up to 400 reviews per product
            if (typeof r === 'string') return { text: r };
            const rating = (r && typeof r.rating === 'number' && r.rating >= 1 && r.rating <= 5) ? r.rating : undefined;
            return { text: String((r && r.text) || ''), ...(rating ? { rating } : {}), ...(r && r.helpful ? { helpful: r.helpful } : {}), ...(r && r.date ? { date: String(r.date) } : {}) };
          }).filter(r => r.text.trim().length > 3);
          const priorities = Array.isArray(p.priorities) ? p.priorities : [];
          const photoReviewCount = (typeof p.photoReviewCount === 'number') ? p.photoReviewCount
            : rawReviews.filter(r => r && r.hasPhoto).length;
          const pagePrice = (typeof p.price === 'number' && p.price > 0) ? Math.round(p.price) : null;
          const overall = (typeof p.rating === 'number' && p.rating > 0 && p.rating <= 5) ? p.rating : null;
          // v1.2 trust rule: the client-supplied AGGREGATE rating (read from the
          // page's "Ratings and reviews" header) is authoritative. Scraped
          // per-review badges are unreliable — if their average disagrees
          // wildly (>1.5) with the aggregate, drop them so the aggregate
          // drives overallRating/score instead of sabotaging it.
          let trustedReviews = reviews;
          if (overall) {
            const rated = reviews.filter(r => typeof r.rating === 'number');
            if (rated.length >= 3) {
              const avg = rated.reduce((a, r) => a + r.rating, 0) / rated.length;
              if (Math.abs(avg - overall) > 1.5) trustedReviews = reviews.map(({ rating, ...rest }) => rest);
            }
          }
          const analysis = analyseReviews(trustedReviews, overall, { priorities, photoReviewCount });
          const n = analysis.reviewCount;
          const platform = p.platform || 'Other';
          const note = n >= 3
            ? `Analysed ${n} reviews read from the page you have open${p.reviewsCount ? ` (${p.reviewsCount} reviews in total on ${platform})` : ''}. Source: from this page.`
            : `Only ${n} review(s) could be read from the open page — expand the "Ratings and reviews" section, let the reviews load, then try again. This verdict is based on a very small sample.`;
          return send(res, 200, { ok: true, demo: false, source: 'page', platform, url: p.url || '', title: p.title || 'Unknown product',
            fetched: true, note, price: pagePrice, ratingsCount: p.ratingsCount ?? null, reviewsCount: p.reviewsCount ?? null,
            ...analysis, reviewsAnalysed: n, sampleReviews: trustedReviews.slice(0, 5) });
        }
        if (path === '/analyse/demo') {
          const dp = JSON.parse(body || '{}');
          const analysis = analyseReviews(demoData.reviews, demoData.overallRating, { priorities: Array.isArray(dp.priorities) ? dp.priorities : [], photoReviewCount: demoData.photoReviewCount });
          return send(res, 200, { ok: true, demo: true, platform: demoData.platform, url: demoData.url, title: demoData.title, fetched: true, price: demoData.price, note: 'Demo data — realistic sample reviews, analysed with the real engine.', ...analysis });
        }
        const { url, nocache, priorities } = JSON.parse(body || '{}');
        if (!url || !/^https?:\/\//i.test(url)) return send(res, 400, { ok: false, error: 'Provide a valid http(s) product URL in {url}.' });
        // v1.2: {nocache:true} bypasses the cache, and low-quality results
        // (<10 reviews, or page not fetched) are NEVER cached — in v1.1 a
        // 1-review, wrong-rating result was cached for 10 min and the popup
        // kept re-rendering it ("cached result") instead of the page data.
        const hit = nocache ? null : cache.get(url);
        if (hit && Date.now() - hit.at < TTL) return send(res, 200, { ...hit.data, cached: true });
        const data = await analyseUrl(url, Array.isArray(priorities) ? priorities : []);
        if (data.fetched && data.reviewCount >= 10) cache.set(url, { at: Date.now(), data });
        return send(res, 200, data);
      } catch (e) { return send(res, 500, { ok: false, error: String(e.message || e) }); }
    });
    return;
  }
  return send(res, 404, { ok: false, error: 'Not found. Try GET /health, POST /analyse {url}, POST /analyse/demo, POST /analyse/reviews {platform,title,rating,reviews}' });
});
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { extractRating, extractTitle, extractReviews, extractPrice, detectPlatform, analyseUrl, server };
}
if (typeof require !== 'undefined' && require.main === module) {
  server.listen(PORT, () => console.log(`ReviewLens backend listening on http://localhost:${PORT}`));
}
