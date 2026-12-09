'use strict';
/* Test the content-script scroll-until-stable fix (v2.4.1) in Node with a
 * fake DOM + vm. Simulates Flipkart lazy rendering: reviews only appear
 * in the DOM as the page scrolls. The real content.js is loaded via vm so
 * the test exercises the shipped code, not a copy.
 *
 * Run:  node test_content_scroll.js
 * Exit 0 = all pass, non-zero = failure.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const CONTENT = fs.readFileSync(
  path.join(__dirname, '..', 'reviewlens', 'extension', 'content.js'), 'utf8');

/* Distinct-enough synthetic reviews: 28 pseudo-random words from a
 * 300-word vocabulary, so the shipped near-duplicate filter (4-gram
 * overlap >= 0.6) keeps them all — like real distinct Flipkart reviews.
 * (An earlier clause-template generator repeated clause sets every 48
 * reviews and the filter correctly collapsed them; that was test data,
 * not a code bug.) */
const WORDS = ('battery screen camera sound build delivery packaging price fitting comfort fabric buttons charging display night speaker hinge strap soles zip pockets stitching weight setup pairing bluetooth microphone fan heating keyboard trackpad lens cable warranty seller colour size elastic water touch stand remote indicator manual spare grip ventilation folding wheels handle lid foam light quick clear sharp loud solid neat fair soft smooth deep early premium daily regular strong gentle bright vivid natural sturdy adjustable clean loose thick easy fast clear stable durable compact portable silent efficient reliable handy proven trusted superb excellent amazing wonderful fantastic great nice good fine superb').split(' ');
function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function reviewText(i) {
  const rnd = mulberry32(1000 + i * 7919);
  const words = [];
  for (let k = 0; k < 28; k++) words.push(WORDS[Math.floor(rnd() * WORDS.length)]);
  return `Review ${i + 1} about this product: ${words.join(' ')}.`;
}

// ---- Fake DOM ------------------------------------------------------------
function makeHarness({ totalReviews, perScroll, startRendered, allowAutoFetch: allowAutoFetchOpt }) {
  let renderedCount = startRendered;
  let scrollByCalls = 0;
  const scrollToCalls = [];
  let stored = null;
  let autoFetchRuns = 0;
  let allowAutoFetch = allowAutoFetchOpt || 0;
  let onMessageFn = null;
  const timers = [];

  const texts = [];
  for (let i = 0; i < totalReviews; i++) texts.push(reviewText(i));

  function renderedNodes() {
    const nodes = [];
    for (let i = 0; i < renderedCount; i++) {
      const text = texts[i];
      nodes.push({
        textContent: text,
        tagName: 'DIV',
        parentElement: null,
        closest: () => null,
        getAttribute: () => null,
        click: () => {},
        querySelector: (sel) => {
          if (sel.includes('review-body') || sel.includes('t-ZTKy') || sel.includes('[class*="body"]')) return { textContent: text };
          return null;
        },
        querySelectorAll: () => [],
      });
    }
    return nodes;
  }

  const containerStub = {
    parentElement: null,
    get textContent() {
      return '4.3 based on 3,400 ratings and 3,400 reviews. Ratings and reviews section. ' +
        'Read what buyers say about this product. '.repeat(20) +
        texts.slice(0, renderedCount).join(' ');
    },
    querySelector: () => null,
    querySelectorAll: (sel) => {
      if (sel === 'a,button') return [];
      if (sel.includes('_16PBlm')) return renderedNodes();
      return [];
    },
  };
  const headingStub = {
    textContent: 'Ratings & Reviews',
    tagName: 'H2',
    parentElement: containerStub,
    scrollIntoView: () => {},
    closest: () => null,
    click: () => {},
    getAttribute: () => null,
  };

  const documentStub = {
    title: 'Test Product',
    body: { textContent: 'Test product page. ', querySelectorAll: () => [], querySelector: () => null },
    documentElement: { appendChild: () => {} },
    createElement: () => ({
      textContent: '', title: '', id: '',
      classList: { add() {}, remove() {} },
      addEventListener() {}, appendChild() {},
    }),
    querySelector: () => null,
    querySelectorAll: (sel) => {
      if (sel === 'h1,h2,h3,h4,div,span') return [headingStub];
      if (sel === '._16PBlm') return renderedNodes();
      return [];
    },
  };
  const fetchedDocStub = {
    title: 'Reviews',
    body: { textContent: '', querySelectorAll: () => [], querySelector: () => null },
    querySelectorAll: () => [],
    querySelector: () => null,
  };

  const windowStub = {
    scrollY: 0,
    innerHeight: 800,
    scrollBy(dx, dy) {
      this.scrollY += dy;
      scrollByCalls++;
      renderedCount = Math.min(totalReviews, renderedCount + perScroll);
    },
    scrollTo(x, y) { this.scrollY = y; scrollToCalls.push(y); },
    addEventListener() {},
  };

  const sandbox = {
    console,
    window: windowStub,
    document: documentStub,
    location: { href: 'https://www.flipkart.com/test-product-xyz/p/it1234567890?pid=ABCDEF123456', hostname: 'www.flipkart.com' },
    chrome: {
      storage: { local: {
        set: async (obj) => { stored = obj; },
        get: (keys, cb) => { if (cb) cb({}); },
      } },
      runtime: {
        onMessage: { addListener: (fn) => { onMessageFn = fn; } },
        sendMessage: () => {},
      },
    },
    fetch: async () => ({ ok: true, text: async () => '<html><body>No review content</body></html>' }),
    DOMParser: function DOMParser() { this.parseFromString = () => fetchedDocStub; },
    setTimeout: (cb, ms) => {
      if (typeof cb === 'function' && cb.name === 'autoFetchAll') {
        autoFetchRuns++;
        if (autoFetchRuns > allowAutoFetch) return 0;
      }
      timers.push(cb);
      return timers.length;
    },
    clearTimeout: () => {},
    Date, Promise, URL,
  };
  sandbox.globalThis = sandbox;

  vm.createContext(sandbox);
  vm.runInContext(CONTENT, sandbox, { filename: 'content.js' });

  // Drain in rounds: an async continuation can queue a new timer during
  // the settle phase after the queue momentarily empties, so re-check.
  async function drain(maxRounds = 200) {
    for (let round = 0; round < maxRounds; round++) {
      let it = 0;
      while (timers.length && it++ < 20000) {
        const cb = timers.shift();
        try { cb(); } catch (e) { /* surfaced by assertions below */ }
        for (let k = 0; k < 5; k++) await Promise.resolve();
      }
      for (let k = 0; k < 20; k++) await Promise.resolve();
      if (!timers.length) return;
    }
    throw new Error('timers did not drain, ' + timers.length + ' left');
  }

  return {
    sandbox, drain,
    stats: () => ({ renderedCount, scrollByCalls, scrollToCalls: [...scrollToCalls], scrollY: windowStub.scrollY }),
    stored: () => stored,
    autoFetchRuns: () => autoFetchRuns,
    setAllowAutoFetch: (n) => { allowAutoFetch = n; },
    invokeExtractAll: () => new Promise((resolve) => {
      let done = false;
      onMessageFn({ type: 'REVIEWLENS_EXTRACT_ALL' }, {}, (data) => { done = true; resolve(data); });
      // Fallback: resolve anyway after drain if sendResponse never fires.
      setTimeout(() => { if (!done) resolve(null); }, 0);
    }),
  };
}

let failures = 0;
function check(name, cond, detail) {
  if (cond) console.log('PASS  ' + name);
  else { failures++; console.log('FAIL  ' + name + (detail ? ' — ' + detail : '')); }
}

(async () => {
  // Test 1: 400-review product, fetch path returns nothing (the user's case).
  // The scroll loop must load all 400 inline with no manual scrolling.
  {
    const h = makeHarness({ totalReviews: 400, perScroll: 40, startRendered: 10 });
    const p = h.invokeExtractAll();
    await h.drain();
    const data = await p;
    const s = h.stats();
    check('T1 fetch returns ~400 reviews', !!data && data.reviews.length >= 390, 'got ' + (data && data.reviews.length));
    check('T1 product total parsed (3400)', !!data && data.reviewsCount === 3400, 'got ' + (data && data.reviewsCount));
    check('T1 loop actually scrolled', s.scrollByCalls >= 8, 'scrollBy calls: ' + s.scrollByCalls);
    check('T1 scroll position restored', s.scrollY === 0 && s.scrollToCalls[s.scrollToCalls.length - 1] === 0,
      'final scrollY=' + s.scrollY + ' scrollTo=' + JSON.stringify(s.scrollToCalls.slice(-3)));
  }

  // Test 2: small product (15 reviews total) — loop must stop promptly.
  {
    const h = makeHarness({ totalReviews: 15, perScroll: 10, startRendered: 10 });
    const p = h.invokeExtractAll();
    await h.drain();
    const data = await p;
    const s = h.stats();
    check('T2 small product returns all 15', !!data && data.reviews.length === 15, 'got ' + (data && data.reviews.length));
    check('T2 loop stops early on stability', s.scrollByCalls <= 8, 'scrollBy calls: ' + s.scrollByCalls);
    check('T2 scroll position restored', s.scrollY === 0, 'final scrollY=' + s.scrollY);
  }

  // Test 3: auto-fetch on a 400-review product stores ~400 and finishes.
  {
    const h = makeHarness({ totalReviews: 400, perScroll: 40, startRendered: 10, allowAutoFetch: 1 });
    await h.drain();
    const stored = h.stored();
    check('T3 auto-fetch stores ~400', !!stored && stored.pageExtraction && stored.pageExtraction.reviews.length >= 390,
      'got ' + (stored && stored.pageExtraction && stored.pageExtraction.reviews.length));
    check('T3 auto-fetch ran once (done, no retry loop)', h.autoFetchRuns() === 1, 'runs: ' + h.autoFetchRuns());
  }

  // Test 4: auto-fetch on 15-of-3400 must NOT lock in the small number —
  // it must retry instead of marking done.
  {
    const h = makeHarness({ totalReviews: 15, perScroll: 10, startRendered: 10, allowAutoFetch: 3 });
    await h.drain();
    const stored = h.stored();
    check('T4 partial auto-fetch retries instead of locking in', h.autoFetchRuns() >= 2, 'runs: ' + h.autoFetchRuns());
    check('T4 partial result still stored', !!stored && stored.pageExtraction && stored.pageExtraction.reviews.length === 15,
      'got ' + (stored && stored.pageExtraction && stored.pageExtraction.reviews.length));
  }

  console.log(failures === 0 ? '\nALL CONTENT-SCROLL TESTS PASSED' : `\n${failures} TEST(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error('HARNESS ERROR', e); process.exit(2); });
