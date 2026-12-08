// ReviewLens background service worker (MV3)
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get({ history: [] }, res => {
    if (!Array.isArray(res.history)) chrome.storage.local.set({ history: [] });
  });
  console.log('ReviewLens installed.');
});
// Content scripts stash a product URL here; popup reads + clears it.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'reviewlens-product' && msg.url) {
    chrome.storage.local.set({ pendingUrl: msg.url });
    sendResponse({ ok: true });
  }
  return true;
});
