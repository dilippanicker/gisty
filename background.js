// Background service worker — minimal, single purpose: open Settings
// automatically on first install so new users aren't left guessing
// where to add an API key.

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    chrome.runtime.openOptionsPage();
  }
  // 'update' and 'chrome_update' reasons are intentionally ignored —
  // existing users shouldn't have Settings pop open after every update.
});
