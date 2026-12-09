'use strict';
/* ReviewLens content script — runs on Amazon / Flipkart / Myntra product pages.
 *
 * v1.1: reviews are extracted from the RENDERED page (this DOM), not from
 * raw HTML fetched by the backend. Flipkart/Amazon render most reviews with
 * JavaScript, so the server-side fetch only ever saw ~1 review (JSON-LD),
 * while the user's browser already has the real reviews on screen.
 *
 * Responds to chrome.runtime messages:
 *   {type:'REVIEWLENS_EXTRACT'}  -> async extraction (expand + scroll first)
 *   {type:'REVIEWLENS_EXTRACT_ALL'} -> v1.2: also fetch Flipkart's
 *        /product-reviews/ pages (with pagination) for ALL reviews
 *   {type:'reviewlens-get-product'} -> basic product info (legacy)
 */

// ---------- Pure helpers (also unit-testable in Node) ----------
function rlCleanText(s) {
  return String(s == null ? '' : s)
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^(read more|read less)$/i, '')
    .trim();
}
function rlNormText(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}
function rlFourGrams(text) {
  const words = rlNormText(text).split(' ').filter(Boolean);
  const grams = new Set();
  for (let i = 0; i + 4 <= words.length; i++) grams.add(words.slice(i, i + 4).join(' '));
  return grams;
}
// v3.1: stronger de-duplication. The old key (first 120 chars) missed copies
// where a headline was prepended or the text was truncated, so the same
// review could be counted 2-3 times (62 read vs 25 shown on Flipkart).
// Now: exact match, containment (truncated / head-prepended copies), and
// near-duplicate (most 4-word phrases shared) all count as one review,
// keeping the richer copy (longer text / with rating / date / photo).
function rlDedupeReviews(reviews, cap) {
  const out = []; const norms = []; const gramSets = [];
  const limit = cap || 400; // max reviews per product — user wants 300-400, not 100
  const richness = x => x.text.length + (x.rating ? 40 : 0) + (x.date ? 20 : 0) + (x.hasPhoto ? 10 : 0);
  for (const r of reviews || []) {
    const text = rlCleanText(typeof r === 'string' ? r : r && r.text);
    if (text.length <= 30) continue;
    const norm = rlNormText(text);
    if (!norm) continue;
    const grams = rlFourGrams(text);
    let dupIdx = -1;
    for (let i = 0; i < norms.length; i++) {
      const kn = norms[i];
      if (norm === kn) { dupIdx = i; break; }
      const shorter = norm.length < kn.length ? norm : kn;
      const longer = norm.length < kn.length ? kn : norm;
      if (shorter.length >= 30 && longer.includes(shorter) && shorter.length / longer.length >= 0.55) { dupIdx = i; break; }
      if (grams.size >= 2 && gramSets[i].size >= 2) {
        let shared = 0; for (const g of grams) if (gramSets[i].has(g)) shared++;
        if (shared / Math.min(grams.size, gramSets[i].size) >= 0.6) { dupIdx = i; break; }
      }
    }
    const rating = (r && typeof r.rating === 'number' && r.rating >= 1 && r.rating <= 5) ? r.rating : null;
    const item = { rating, text: text.slice(0, 1200) };
    if (r && r.date) item.date = String(r.date).slice(0, 40);
    if (r && r.hasPhoto) item.hasPhoto = true;
    if (r && r.helpful) item.helpful = r.helpful;
    if (dupIdx >= 0) {
      if (richness(item) > richness(out[dupIdx])) { out[dupIdx] = item; norms[dupIdx] = norm; gramSets[dupIdx] = grams; }
      continue;
    }
    out.push(item); norms.push(norm); gramSets.push(grams);
    if (out.length >= limit) break;
  }
  return out;
}
function rlParseCounts(text) {
  const t = String(text || '');
  let ratingsCount = null, reviewsCount = null;
  let m = t.match(/([\d,]+)\s*ratings?\s*(?:&|and)\s*([\d,]+)\s*reviews?/i);
  if (m) { ratingsCount = parseInt(m[1].replace(/,/g, ''), 10); reviewsCount = parseInt(m[2].replace(/,/g, ''), 10); }
  if (reviewsCount == null) { const r = t.match(/based on\s+[\d,]+\s+ratings?\s+and\s+([\d,]+)\s+reviews?/i); if (r) reviewsCount = parseInt(r[1].replace(/,/g, ''), 10); }
  if (ratingsCount == null) { const r = t.match(/([\d,]+)\s*ratings?\b/i); if (r) ratingsCount = parseInt(r[1].replace(/,/g, ''), 10); }
  if (reviewsCount == null) { const r = t.match(/([\d,]+)\s*reviews?\b/i); if (r) reviewsCount = parseInt(r[1].replace(/,/g, ''), 10); }
  return { ratingsCount, reviewsCount };
}
function rlAllReviewsUrl(urlString) {
  // Derive Flipkart's all-reviews URL from a product URL:
  //   /titan-na-.../p/itmad68bc7489946?pid=WAT...  ->
  //   /titan-na-.../product-reviews/itmad68bc7489946?pid=WAT...
  try {
    const u = new URL(String(urlString || ''));
    if (!/flipkart\./i.test(u.hostname)) return null;
    if (/\/product-reviews\//i.test(u.pathname)) return u.toString();
    if (!/\/p\//i.test(u.pathname)) return null;
    u.pathname = u.pathname.replace(/\/p\//i, '/product-reviews/');
    const pid = u.searchParams.get('pid');
    u.search = pid ? ('?pid=' + encodeURIComponent(pid)) : '';
    return u.toString();
  } catch (e) { return null; }
}
function rlAggregateRating(text) {
  // AGGREGATE rating only, from aggregate phrasing — never a lone review badge.
  const t = String(text || '');
  let m = t.match(/([0-5](?:\.\d)?)\s*★?\s*based on\s+[\d,]+\s*ratings?/i)
       || t.match(/([0-5]\.\d)\s*★\s*\(?\s*[\d,]{2,}\s*ratings?/i)
       || t.match(/ratings?\s*(?:and|&)\s*reviews?[^0-9]{0,40}?([0-5](?:\.\d)?)\s*★/i);
  if (m) { const v = parseFloat(m[1]); if (v > 0 && v <= 5) return v; }
  return null;
}
function rlFindDate(text) {
  // Best-effort review date near a review: "Jan, 2025", "12 Jan 2025",
  // "2025-01-12", "2 months ago", "3 days ago".
  const t = String(text || '');
  let m = t.match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?,?\s+20\d\d/i)
       || t.match(/\d{1,2}\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?,?\s+20\d\d/i)
       || t.match(/20\d\d-\d\d-\d\d/)
       || t.match(/\b\d+\s+(?:days?|weeks?|months?|years?)\s+ago\b/i)
       || t.match(/\b(?:a|an)\s+(?:day|week|month|year)\s+ago\b/i);
  return m ? m[0] : null;
}
function rlExtractPriceFromDoc(doc) {
  // Price from price-specific markup only (meta product price, then elements
  // whose class/id says "price") — never a random ₹ amount on the page.
  try {
    const meta = doc.querySelector('meta[property="product:price:amount"]');
    if (meta) { const v = parseFloat(String(meta.getAttribute('content') || '').replace(/,/g, '')); if (v >= 50 && v <= 10000000) return Math.round(v); }
    const els = doc.querySelectorAll('[class*="price" i], [id*="price" i], [class*="Price"], [data-testid*="price" i]');
    for (const el of els) {
      const m = String(el.textContent || '').match(/₹\s*([\d,]{2,})/);
      if (m) { const v = parseFloat(m[1].replace(/,/g, '')); if (v >= 50 && v <= 10000000) return Math.round(v); }
    }
  } catch (e) { /* best effort */ }
  return null;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { rlCleanText, rlDedupeReviews, rlNormText, rlFourGrams, rlParseCounts, rlAllReviewsUrl, rlAggregateRating, rlFindDate, rlExtractPriceFromDoc };
}

// ---------- Browser-only code ----------
(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.__reviewlensLoaded) return; window.__reviewlensLoaded = true;
  const host = location.hostname;
  const platform = /amazon\./.test(host) ? 'Amazon' : /flipkart\./.test(host) ? 'Flipkart' : /myntra\./.test(host) ? 'Myntra' : 'Other';
  const isProduct = /\/(dp|gp\/product|p)\//.test(location.pathname) || (/myntra\./.test(host) && /\/\d{5,}/.test(location.pathname)) || /flipkart\./.test(host);
  if (!isProduct && platform === 'Other') return;

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const txt = el => (el ? rlCleanText(el.textContent) : '');

  function getTitle() {
    const el = document.querySelector('#productTitle, .pdp-name, h1 span, h1');
    return (txt(el) || document.title).slice(0, 160);
  }
  function findReviewsHeading(rootDoc) {
    const els = (rootDoc || document).querySelectorAll('h1,h2,h3,h4,div,span');
    for (const el of els) {
      const t = txt(el);
      if (t.length <= 40 && /ratings?\s*(and|&)\s*reviews?/i.test(t)) return el;
      if (t.length <= 40 && /^all reviews$/i.test(t)) return el;
    }
    return null;
  }
  function sectionContainer(heading, rootDoc) {
    let node = heading;
    for (let i = 0; i < 6 && node && node.parentElement; i++) {
      node = node.parentElement;
      if (node.textContent && node.textContent.length > 400) return node;
    }
    return (rootDoc || document).body;
  }

  async function expandSection(heading) {
    if (!heading) return;
    try {
      heading.scrollIntoView({ block: 'center' });
      await sleep(300);
      // Click the heading row / its chevron if the section looks collapsed
      // (aria-expanded=false, or the section contains almost no review text).
      const container = sectionContainer(heading);
      const collapsed = heading.closest('[aria-expanded="false"]') ||
        container.querySelector('[aria-expanded="false"]');
      const clickable = collapsed || heading.closest('button,[role="button"],a') || heading.parentElement;
      if (collapsed || container.textContent.length < 600) {
        if (clickable && typeof clickable.click === 'function') clickable.click();
        heading.click();
        await sleep(700);
      }
      // Same-page "view all reviews" expansion only — never navigate away.
      const links = container.querySelectorAll('a,button');
      for (const a of links) {
        const lt = txt(a).toLowerCase();
        if (/^(view all|read all|all reviews|see all reviews)/.test(lt)) {
          const href = a.getAttribute && a.getAttribute('href');
          if (a.tagName === 'BUTTON' || !href || href.startsWith('#') || href.startsWith('javascript:')) { a.click(); await sleep(800); }
          break;
        }
      }
      // Lazy-load: Flipkart/Amazon render only ~10-15 reviews at first and
      // load more as you scroll — that is why a first fetch used to return
      // only ~15 reviews on a product with thousands. Keep scrolling until
      // the review count stops growing (or we hit the 400 cap / ~45s), so
      // the user never has to scroll by hand. Scroll position is restored.
      const startY = window.scrollY || 0;
      const countNodes = () => {
        try {
          const c = sectionContainer(heading);
          const hits = c.querySelectorAll('[data-hook="review"], .review, ._16PBlm, .col.EPCmJX, ._27a2W1, .t-ZTKy, [class*="reviewCard"], [class*="ReviewCard"]');
          if (hits && hits.length > 0) return hits.length;
          return Math.floor(((c.textContent || '').length) / 300);
        } catch (e) { return 0; }
      };
      const scrollStart = Date.now();
      let lastCount = countNodes(), stableRounds = 0, steps = 0;
      while (Date.now() - scrollStart < 45000 && steps < 60) {
        if (lastCount >= 400) break;
        window.scrollBy(0, Math.round(window.innerHeight * 0.9));
        await sleep(700);
        steps++;
        const n = countNodes();
        if (n > lastCount) { lastCount = n; stableRounds = 0; }
        else stableRounds++;
        if (steps >= 4 && stableRounds >= 2) break;
      }
      try { window.scrollTo(0, startY); } catch (e) {}
      await sleep(300);
    } catch (e) { /* best effort */ }
  }

  function ratingNear(el) {
    // Walk up a few ancestors looking for a small star badge like "4★" / "5".
    let node = el;
    for (let depth = 0; depth < 5 && node; depth++) {
      const scope = node.parentElement || node;
      const kids = scope.querySelectorAll ? scope.querySelectorAll('div,span') : [];
      for (const k of kids) {
        const t = txt(k);
        const m = t.match(/^([1-5])(?:\.\d)?\s*★?$/) || t.match(/^([1-5](?:\.\d)?)\s*out of 5/);
        if (m && t.length <= 12) { const v = parseFloat(m[1]); if (v >= 1 && v <= 5) return v; }
      }
      node = node.parentElement;
    }
    return null;
  }

  function collectReviews(container, rootDoc) {
    const doc = rootDoc || document;
    const raw = [];
    const boiler = /(add to cart|buy now|ratings and reviews|questions and answers|certified buyer|helpful \(|report abuse|read more$|delivery|exchange|seller)/i;
    // Strategy A: known review containers (Amazon + historical Flipkart classes).
    const selectors = [
      '[data-hook="review"]', '.review', '.a-section.review',
      '._16PBlm', '.col.EPCmJX', '._27a2W1', '.t-ZTKy',
      '[class*="reviewCard"]', '[class*="ReviewCard"]', '[id*="customer_review"]'
    ];
    for (const sel of selectors) {
      let nodes = [];
      try { nodes = doc.querySelectorAll(sel); } catch (e) { nodes = []; }
      nodes.forEach(n => {
        const bodyEl = n.querySelector('[data-hook="review-body"] span, .t-ZTKy, p, [class*="body"]') || n;
        const headEl = n.querySelector('[data-hook="review-title"] span, h3, [class*="head"]');
        let body = txt(bodyEl); const head = headEl && headEl !== bodyEl ? txt(headEl) : '';
        if (head && body && !body.toLowerCase().startsWith(head.toLowerCase().slice(0, 30))) body = head + ' ' + body;
        // v2.0: date string + customer-photo presence from the same container
        if (body.length > 30) raw.push({ rating: ratingNear(n), text: body, date: rlFindDate(n.textContent), hasPhoto: !!n.querySelector('img') });
      });
      if (rlDedupeReviews(raw, 100).length >= 8) break; // v3.1: count UNIQUE reviews, not raw nodes
    }
    // Strategy B: generic fallback — text blocks inside the reviews section.
    if (raw.length < 3 && container) {
      const blocks = container.querySelectorAll('p, div, li');
      blocks.forEach(el => {
        if (el.children.length > 4) return; // leaf-ish blocks only
        const t = txt(el);
        if (t.length < 40 || t.length > 1000) return;
        if (boiler.test(t) && t.length < 90) return;
        if (!/[.!?]/.test(t) && t.split(' ').length < 8) return;
        let holder = el; for (let d = 0; d < 3 && holder && holder.parentElement; d++) holder = holder.parentElement;
        raw.push({ rating: ratingNear(el), text: t, date: rlFindDate(holder ? holder.textContent : t), hasPhoto: !!(holder && holder.querySelector && holder.querySelector('img')) });
      });
    }
    return rlDedupeReviews(raw, 400);
  }

  // Extract from any Document (live page or a DOMParser-parsed reviews page).
  function extractFromDocument(doc) {
    const heading = findReviewsHeading(doc);
    const container = heading ? sectionContainer(heading, doc) : doc.body;
    const reviews = collectReviews(container, doc);
    const sectionText = container && container.textContent ? container.textContent : '';
    // v1.2: overall rating FIRST from the "Ratings and reviews" section's
    // aggregate phrasing ("4.4★ based on 792 ratings and 52 reviews").
    // A lone review badge must never become the overall rating.
    let rating = rlAggregateRating(sectionText);
    if (!rating) rating = rlAggregateRating(doc.body ? doc.body.textContent : '');
    if (!rating) { const pop = doc.querySelector('#acrPopover, [data-hook="rating-out-of-text"]'); const pt = txt(pop); const pm = pt.match(/([0-5](?:\.\d)?)\s*out of 5/i); if (pm) rating = parseFloat(pm[1]); }
    const counts = rlParseCounts(sectionText.length > 60 ? sectionText : (doc.body ? doc.body.textContent : ''));
    const titleEl = doc.querySelector('#productTitle, .pdp-name, h1 span, h1');
    return {
      title: (txt(titleEl) || doc.title || '').slice(0, 160),
      rating: (rating && rating > 0 && rating <= 5) ? rating : null,
      ratingsCount: counts.ratingsCount, reviewsCount: counts.reviewsCount,
      price: rlExtractPriceFromDoc(doc),
      photoReviewCount: reviews.filter(r => r.hasPhoto).length,
      reviews
    };
  }

  async function extract() {
    const heading = findReviewsHeading();
    await expandSection(heading);
    const data = extractFromDocument(document);
    return { platform, url: location.href, title: data.title || getTitle(), rating: data.rating, ratingsCount: data.ratingsCount, reviewsCount: data.reviewsCount, price: data.price, photoReviewCount: data.photoReviewCount, reviews: data.reviews };
  }

  function findNextPageUrl(doc, currentUrl) {
    try {
      const links = doc.querySelectorAll('a[href]');
      for (const a of links) {
        const t = txt(a).toLowerCase();
        if (t === 'next' || /^next\b/.test(t)) {
          const u = new URL(a.getAttribute('href'), currentUrl);
          if (u.hostname === new URL(currentUrl).hostname) return u.toString();
        }
      }
    } catch (e) { /* ignore */ }
    return null;
  }

  // v1.2 headline fix: Flipkart inlines only ~3 reviews on the product page;
  // ALL reviews live on /product-reviews/. Fetch that page (same-origin,
  // with the user's cookies), parse it, and follow pagination (max 6 pages).
  async function extractAllReviews() {
    const inline = await extract();
    const startUrl = rlAllReviewsUrl(location.href);
    const base = { ...inline, pagesFetched: 0, totalReviewsFound: inline.reviews.length, allReviewsAttempted: !!startUrl, allReviewsUrl: startUrl };
    if (!startUrl) return base;
    let combined = [...inline.reviews];
    let pagesFetched = 0;
    let url = startUrl;
    const visited = new Set();
    // Up to 40 pages (~10 reviews each) so a product with 300-400 reviews
    // is fully fetched. Stops early when a page adds nothing new.
    for (let page = 0; page < 40 && url && !visited.has(url); page++) {
      visited.add(url);
      let doc, pageReviews = [];
      try {
        const res = await fetch(url, { credentials: 'include' });
        if (!res.ok) break;
        const html = await res.text();
        doc = new DOMParser().parseFromString(html, 'text/html');
        pageReviews = extractFromDocument(doc).reviews;
      } catch (e) { break; }
      pagesFetched++;
      const before = combined.length;
      combined = rlDedupeReviews([...combined, ...pageReviews], 400);
      const added = combined.length - before;
      // Next page: explicit Next link, else try ?page=N+1 while a full page arrived.
      let next = findNextPageUrl(doc, url);
      if (!next && added > 0 && pageReviews.length >= 5) {
        try { const u = new URL(url); u.searchParams.set('page', String(page + 2)); next = u.toString(); } catch (e) { next = null; }
      }
      if (added === 0 || !next) break;
      url = next;
      await sleep(400);
    }
    if (pagesFetched === 0 || combined.length === inline.reviews.length) {
      // Fetch-parse yielded nothing new (reviews page may need JS) — graceful fallback to inline.
      return { ...base, pagesFetched, totalReviewsFound: inline.reviews.length, allReviewsNote: 'All-reviews page could not be read (it may need JavaScript) — showing the reviews on this product page.' };
    }
    return { ...inline, reviews: combined, photoReviewCount: combined.filter(r => r.hasPhoto).length, pagesFetched, totalReviewsFound: combined.length, allReviewsAttempted: true, allReviewsUrl: startUrl };
  }

  const titleEl = document.querySelector('#productTitle, h1 span, .pdp-name, h1');
  const info = { platform, url: location.href, title: titleEl ? titleEl.textContent.trim().slice(0, 160) : document.title };

  const badge = document.createElement('button');
  badge.id = 'reviewlens-badge';
  badge.textContent = '🔍 ReviewLens: analyse reviews';
  badge.title = 'ReviewLens reads all the reviews on this page automatically — open the extension popup to see the verdict';
  badge.addEventListener('click', async () => {
    badge.textContent = '⏳ ReviewLens: reading all reviews on this page…';
    try {
      const data = await extractAllReviews();
      try { await chrome.storage.local.set({ pendingUrl: info.url, pageExtraction: { ...data, at: Date.now() } }); } catch (e) {}
      try { chrome.runtime.sendMessage({ type: 'reviewlens-product', url: info.url, title: info.title }); } catch (e) {}
      badge.textContent = `✓ Saved ${data.reviews.length} reviews — open ReviewLens popup`;
    } catch (e) {
      try { chrome.storage.local.set({ pendingUrl: info.url }); } catch (err) {}
      badge.textContent = '✓ Saved — open ReviewLens popup';
    }
    badge.classList.add('saved');
    setTimeout(() => { badge.textContent = '🔍 ReviewLens: analyse reviews'; badge.classList.remove('saved'); }, 3200);
  });
  document.documentElement.appendChild(badge);

  // AUTO-FETCH (no clicks needed): shortly after the product page loads,
  // read ALL review pages in the background (up to 400 reviews) and stash
  // them, so the popup already has everything when you open it. The page
  // scroll position is restored afterwards so your browsing is not disturbed.
  //
  // v3.4.1 fix — WHY the user still had to scroll: Flipkart renders the
  // "Ratings & Reviews" section lazily, so at 2.5s after load the heading
  // often is not in the DOM yet. The old code ran ONCE, found no heading
  // and gave up forever, so only a manual scroll (which renders the
  // section) followed by a manual click could fetch anything.
  // Now the extension keeps waiting: it re-checks every 2s for up to ~60s
  // until the section appears AND yields reviews, and a scroll is only a
  // backup trigger — the user never has to scroll for fetching.
  let autoFetchDone = false;
  let autoFetchRunning = false;
  let autoFetchTries = 0;
  const AUTO_FETCH_MAX_TRIES = 30; // 30 x 2s = ~60s of waiting
  async function autoFetchAll() {
    if (autoFetchDone || autoFetchRunning) return;
    autoFetchTries++;
    const outOfTries = autoFetchTries >= AUTO_FETCH_MAX_TRIES;
    try {
      if (!findReviewsHeading()) {
        // Reviews section not rendered yet (Flipkart lazy-loads it) — wait.
        if (!outOfTries) setTimeout(autoFetchAll, 2000);
        else autoFetchDone = true;
        return;
      }
      autoFetchRunning = true;
      const savedY = window.scrollY;
      badge.textContent = '⏳ ReviewLens: reading all reviews…';
      const data = await extractAllReviews();
      try { window.scrollTo(0, savedY); } catch (e) {}
      autoFetchRunning = false;
      const target = Math.min(400, data.reviewsCount || 400);
      if (data.reviews && data.reviews.length >= Math.max(3, target)) {
        try { await chrome.storage.local.set({ pendingUrl: info.url, pageExtraction: { ...data, at: Date.now(), auto: true } }); } catch (e) {}
        badge.textContent = `✓ ${data.reviews.length} reviews ready — open ReviewLens`;
        badge.classList.add('saved');
        autoFetchDone = true;
      } else if (data.reviews && data.reviews.length >= 3) {
        // Got some reviews but far fewer than the product total (e.g. 15 of
        // 3,400): the page is still rendering more. Store what we have and
        // try again shortly instead of locking in the small number.
        try { await chrome.storage.local.set({ pendingUrl: info.url, pageExtraction: { ...data, at: Date.now(), auto: true } }); } catch (e) {}
        badge.textContent = `✓ ${data.reviews.length} reviews ready — loading more…`;
        if (!outOfTries) setTimeout(autoFetchAll, 5000);
        else { badge.textContent = `✓ ${data.reviews.length} reviews ready — open ReviewLens`; autoFetchDone = true; }
      } else if (!outOfTries) {
        // Heading is there but reviews are still loading — keep waiting.
        badge.textContent = '🔍 ReviewLens: analyse reviews';
        setTimeout(autoFetchAll, 2000);
      } else {
        badge.textContent = '🔍 ReviewLens: analyse reviews';
        autoFetchDone = true;
      }
    } catch (e) {
      autoFetchRunning = false;
      badge.textContent = '🔍 ReviewLens: analyse reviews';
      if (!outOfTries) setTimeout(autoFetchAll, 2000);
      else autoFetchDone = true;
    }
  }
  setTimeout(autoFetchAll, 2500);
  // Backup trigger: if the user does scroll and the reviews section renders
  // (Flipkart only builds it when it comes into view), fetch then too.
  let lastScrollCheck = 0;
  window.addEventListener('scroll', () => {
    const now = Date.now();
    if (now - lastScrollCheck < 2000) return;
    lastScrollCheck = now;
    if (!autoFetchDone && findReviewsHeading()) autoFetchAll();
  }, { passive: true });

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg && msg.type === 'reviewlens-get-product') { sendResponse(info); return true; }
    if (msg && (msg.type === 'REVIEWLENS_EXTRACT' || msg.type === 'reviewlens-extract')) {
      extract().then(sendResponse).catch(() => sendResponse({ platform, url: location.href, title: getTitle(), rating: null, ratingsCount: null, reviewsCount: null, reviews: [] }));
      return true; // async response
    }
    if (msg && msg.type === 'REVIEWLENS_EXTRACT_ALL') {
      extractAllReviews().then(sendResponse).catch(() => sendResponse({ platform, url: location.href, title: getTitle(), rating: null, ratingsCount: null, reviewsCount: null, reviews: [], pagesFetched: 0, totalReviewsFound: 0 }));
      return true; // async response
    }
    return true;
  });
})();
