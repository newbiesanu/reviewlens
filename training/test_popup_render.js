/* Fake-DOM render tests for ReviewLens popup.js v2.4.
 * Loads the real popup.js in a vm context with stubbed DOM/chrome/storage,
 * renders Demo A (117 reviews), Demo B (2 reviews, low-data), Pro on/off,
 * watch/ask/filters/report, and a real 0-review backend response.
 * Any throw or failed assertion exits non-zero.
 */
'use strict';
const fs = require('fs');
const vm = require('vm');

const FAILS = [];
function check(name, cond, detail) {
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' — ' + JSON.stringify(detail)));
  if (!cond) FAILS.push(name);
}

// ---------- stubs ----------
let fakeNow = 0;
function makeClassList(el) {
  return {
    add: (...cs) => { for (const c of cs) { const t = el.className.split(/\s+/).filter(Boolean); if (!t.includes(c)) t.push(c); el.className = t.join(' '); } },
    remove: (...cs) => { el.className = el.className.split(/\s+/).filter(t => t && !cs.includes(t)).join(' '); },
    toggle: (c, force) => {
      const has = el.className.split(/\s+/).includes(c);
      const on = force === undefined ? !has : !!force;
      if (on && !has) el.className = (el.className + ' ' + c).trim();
      if (!on && has) el.className = el.className.split(/\s+/).filter(t => t !== c).join(' ');
      return on;
    },
    contains: c => el.className.split(/\s+/).includes(c),
  };
}
const allElements = [];
function makeElement(id) {
  const listeners = {};
  const el = {
    id: id || '', tagName: 'DIV', className: '', style: {}, textContent: '',
    value: '', checked: false, disabled: false, dataset: {}, title: '',
    offsetWidth: 100, _chips: null,
    classList: null,
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener() {},
    dispatch(type, ev) { (listeners[type] || []).forEach(fn => fn(ev || { currentTarget: el, target: el, preventDefault() {}, clientX: 0, clientY: 0 })); },
    click() { el.dispatch('click'); },
    appendChild(c) { return c; },
    remove() {},
    scrollIntoView() {},
    getBoundingClientRect() { return { width: 100, height: 40, left: 0, top: 0 }; },
    querySelectorAll(sel) {
      if (sel === '.filterChip') return el._chips || [];
      return [];
    },
    querySelector() { return null; },
    getContext() { // canvas stub for the verdict-card download
      return {
        createLinearGradient: () => ({ addColorStop() {} }),
        fillRect() {}, beginPath() {}, arc() {}, stroke() {}, fill() {},
        fillText() {}, roundRect() {}, set fillStyle(v) {}, set strokeStyle(v) {},
        set lineWidth(v) {}, set font(v) {}, set textAlign(v) {},
      };
    },
    toBlob(cb) { cb(null); },
    select() {}, focus() {},
  };
  el.classList = makeClassList(el);
  Object.defineProperty(el, 'innerHTML', {
    get() { return el._html || ''; },
    set(v) {
      el._html = String(v);
      // keep textContent in sync the way a real browser does
      el.textContent = el._html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      // rebuild filter chips from the HTML so clicks can be tested
      el._chips = [];
      const re = /data-filter="([^"]+)"/g;
      let m;
      while ((m = re.exec(el._html))) {
        const chip = makeElement('');
        chip.dataset.filter = m[1];
        chip.className = 'chip filterChip';
        el._chips.push(chip);
      }
    },
  });
  allElements.push(el);
  return el;
}
const byId = {};
const btnLabel = makeElement(''); btnLabel.className = 'btnLabel';
const spinner = makeElement(''); spinner.className = 'spinner';
const documentStub = {
  getElementById(id) { if (!byId[id]) byId[id] = makeElement(id); return byId[id]; },
  querySelectorAll(sel) {
    if (sel === '.proOnly') return allElements.filter(e => e.className.split(/\s+/).includes('proOnly'));
    return [];
  },
  querySelector(sel) {
    if (sel === '.btnLabel') return btnLabel;
    if (sel === '.spinner') return spinner;
    return null;
  },
  createElement(tag) { const e = makeElement(''); e.tagName = String(tag).toUpperCase(); return e; },
  body: makeElement('body'),
};
const lsData = new Map();
const localStorageStub = {
  getItem: k => (lsData.has(k) ? lsData.get(k) : null),
  setItem: (k, v) => lsData.set(k, String(v)),
  removeItem: k => lsData.delete(k),
};
const ctx = {
  console, setTimeout, clearTimeout, setInterval, clearInterval,
  document: documentStub,
  localStorage: localStorageStub,
  performance: { now: () => fakeNow },
  requestAnimationFrame(cb) { fakeNow += 200; cb(fakeNow); return 1; },
  URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
  Blob,
  navigator: { clipboard: { writeText: async () => {} } },
  window: { open() {} },
  fetch: async () => { throw new Error('no network in render test'); },
};
vm.createContext(ctx);
const code = fs.readFileSync('/home/hatch/workspace/reviewlens_complete/reviewlens/extension/popup.js', 'utf8');
vm.runInContext(code, ctx, { filename: 'popup.js' });
// initial classes from popup.html that render() relies on (the stub DOM has no HTML parser)
run(`document.getElementById('reportBtn').className = 'shareBtn proOnly hidden';`);

function run(snippet) { return vm.runInContext(snippet, ctx); }
function get(expr) { run(`globalThis.__t = (${expr});`); return ctx.__t; }
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  await sleep(10); // let store.get().then() settle

  // ---------- Demo A: full detail ----------
  run('render(DEMO_FALLBACK, true)');
  await sleep(10);
  check('Demo A renders without throw', true);
  check('Demo A verdict Buy', get(`document.getElementById('verdictBadge').textContent`) === 'Buy');
  check('Demo A score 8.3', get(`document.getElementById('scoreNum').textContent`) === '8.3');
  check('Demo A aspect card visible', get(`!document.getElementById('aspectCard').classList.contains('hidden')`));
  check('Demo A why card visible', get(`!document.getElementById('whyCard').classList.contains('hidden')`));
  check('Demo A complaint card visible', get(`!document.getElementById('complaintCard').classList.contains('hidden')`));
  check('Demo A fit card visible', get(`!document.getElementById('fitCard').classList.contains('hidden')`));
  check('Demo A low-data notice hidden', get(`document.getElementById('lowDataNotice').classList.contains('hidden')`));
  check('Demo A ML sentiment line visible', get(`!document.getElementById('mlSentimentLine').classList.contains('hidden')`));
  check('Demo A fact strip visible', get(`!document.getElementById('factStrip').classList.contains('hidden')`));
  check('Demo A fact strip mentions 117', get(`document.getElementById('factStrip').textContent`).includes('117'));
  check('Demo A reviews shown', get(`document.getElementById('reviewCards').innerHTML`).length > 200);
  check('Demo A complaint quote present', get(`document.getElementById('complaintRows').innerHTML`).includes('“'));

  // ---------- Demo B: newly launched, 2 reviews ----------
  run('render(DEMO_NEW_LAUNCH, true)');
  await sleep(10);
  check('Demo B score is dash', get(`document.getElementById('scoreNum').textContent`) === '—');
  check('Demo B verdict "Not enough data"', get(`document.getElementById('verdictBadge').textContent`) === 'Not enough data');
  check('Demo B low-data notice visible', get(`!document.getElementById('lowDataNotice').classList.contains('hidden')`));
  check('Demo B notice says cannot guarantee', get(`document.getElementById('lowDataNotice').textContent`).includes('guarantee'));
  check('Demo B aspect card hidden', get(`document.getElementById('aspectCard').classList.contains('hidden')`));
  check('Demo B fit card hidden', get(`document.getElementById('fitCard').classList.contains('hidden')`));
  check('Demo B complaint card hidden', get(`document.getElementById('complaintCard').classList.contains('hidden')`));
  check('Demo B why card visible (explains)', get(`!document.getElementById('whyCard').classList.contains('hidden')`));
  check('Demo B confidence says no verdict', get(`document.getElementById('confidenceWhy').textContent`).includes('No verdict'));
  check('Demo B shows the 2 reviews', get(`document.getElementById('reviewCards').innerHTML`).includes('Amazing sound quality'));

  // ---------- Pro mode ON ----------
  run(`document.getElementById('proToggle').checked = true; document.getElementById('proToggle').dispatch('change');`);
  run('render(DEMO_FALLBACK, true)');
  await sleep(30);
  check('Pro ON: watch card visible', get(`!document.getElementById('watchCard').classList.contains('hidden')`));
  check('Pro ON: ask card visible', get(`!document.getElementById('askCard').classList.contains('hidden')`));
  check('Pro ON: review filters visible', get(`!document.getElementById('reviewFilters').classList.contains('hidden')`));
  check('Pro ON: report button visible', get(`!document.getElementById('reportBtn').classList.contains('hidden')`));
  check('Pro ON: sparkline visible (trend series)', get(`!document.getElementById('sparkWrap').classList.contains('hidden')`));
  check('Pro ON: price history hidden on first check', get(`document.getElementById('priceHistory').classList.contains('hidden')`));
  check('Pro ON: all 117 reviews listed', get(`(document.getElementById('reviewCards').innerHTML.match(/reviewCard/g) || []).length`) >= 100);

  // filters: critical only
  const allCount = get(`(document.getElementById('reviewCards').innerHTML.match(/reviewCard/g) || []).length`);
  run(`document.getElementById('reviewFilters').querySelectorAll('.filterChip').find(c => c.dataset.filter === 'crit').click();`);
  const critCount = get(`(document.getElementById('reviewCards').innerHTML.match(/reviewCard/g) || []).length`);
  check('Pro filter Critical shrinks list', critCount > 0 && critCount < allCount, { allCount, critCount });
  check('Pro filter Critical shows Critical labels', get(`document.getElementById('reviewCards').innerHTML`).includes('Critical'));

  // ask: evidence search
  run(`document.getElementById('askInput').value = 'does it run small?'; document.getElementById('askBtn').click();`);
  check('Pro Ask returns matching quotes', get(`document.getElementById('askResults').innerHTML`).includes('size'));
  check('Pro Ask says not an AI guess', get(`document.getElementById('askResults').innerHTML`).includes('not an AI guess'));

  // watch: save a price target above current price -> alert fires on render
  run(`document.getElementById('watchPrice').value = '3000'; document.getElementById('watchReviews').checked = false; document.getElementById('watchSaveBtn').click();`);
  await sleep(30);
  check('Watch saved', get(`document.getElementById('watchStatus').textContent`).includes('Watching this product'));
  run('render(DEMO_FALLBACK, true)');
  await sleep(30);
  check('Watch alert fires (price 2499 <= target 3000)', get(`!document.getElementById('watchAlert').classList.contains('hidden')`));
  check('Watch alert mentions price', get(`document.getElementById('watchAlert').textContent`).includes('Price alert'));
  run(`document.getElementById('watchClearBtn').click();`);
  await sleep(30);
  check('Watch removed', get(`document.getElementById('watchStatus').textContent`).includes('No watch set'));

  // report download does not throw
  run(`try { downloadReport(); globalThis.__reportErr = null; } catch (e) { globalThis.__reportErr = String(e); }`);
  check('Full report download runs', ctx.__reportErr === null, ctx.__reportErr);

  // ---------- Pro mode OFF ----------
  run(`document.getElementById('proToggle').checked = false; document.getElementById('proToggle').dispatch('change');`);
  run('render(DEMO_FALLBACK, true)');
  await sleep(30);
  check('Pro OFF: watch card hidden', get(`document.getElementById('watchCard').classList.contains('hidden')`));
  check('Pro OFF: ask card hidden', get(`document.getElementById('askCard').classList.contains('hidden')`));
  check('Pro OFF: review filters hidden', get(`document.getElementById('reviewFilters').classList.contains('hidden')`));
  check('Pro OFF: report button hidden', get(`document.getElementById('reportBtn').classList.contains('hidden')`));
  check('Pro OFF: only top+critical reviews', get(`(document.getElementById('reviewCards').innerHTML.match(/reviewCard/g) || []).length`) <= 6);

  // ---------- real 0-review backend response renders without throw ----------
  const empty = JSON.parse(fs.readFileSync('/tmp/empty_response.json', 'utf8'));
  run(`globalThis.__empty = ${JSON.stringify(empty)}; try { render(globalThis.__empty, false); globalThis.__emptyErr = null; } catch (e) { globalThis.__emptyErr = String(e && e.message || e); }`);
  check('0-review response renders', ctx.__emptyErr === null, ctx.__emptyErr);
  check('0-review shows Not enough data', get(`document.getElementById('verdictBadge').textContent`) === 'Not enough data');

  console.log();
  console.log('FAILURES:', FAILS.length ? FAILS : 'none — all popup render tests pass');
  process.exit(FAILS.length ? 1 : 0);
})().catch(e => { console.error('TEST HARNESS ERROR:', e); process.exit(1); });
