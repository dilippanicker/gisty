chrome.tabs.query({ active: true, currentWindow: true }, async ([tab]) => {
  const win = await chrome.windows.getCurrent();

  const margin = 40;
  const width  = Math.min(820, (win.width  || 1200) - margin * 2);
  const height = (win.height || 900) - margin * 2;
  const left   = (win.left  || 0) + Math.round(((win.width  || 1200) - width)  / 2);
  const top    = (win.top   || 0) + margin;

  const { panelWindowId, panelTabId } = await chrome.storage.local.get(['panelWindowId', 'panelTabId']);

  // Check if the panel window is still open
  let panelStillOpen = false;
  if (panelWindowId) {
    try {
      await chrome.windows.get(panelWindowId);
      panelStillOpen = true;
    } catch {
      // Window was closed
      await chrome.storage.local.remove(['panelWindowId', 'panelTabId']);
    }
  }

  if (panelStillOpen) {
    // Bring panel to front
    await chrome.windows.update(panelWindowId, { focused: true });

    // If the tab has changed, tell the panel to re-summarise the new tab
    if (panelTabId !== tab.id || tab.url !== (await chrome.storage.local.get('panelTabUrl')).panelTabUrl) {
      await chrome.storage.local.set({ panelTabId: tab.id, panelTabUrl: tab.url });
      // Send message to panel to reload with new tab
      chrome.runtime.sendMessage({
        type: 'RESCAN_TAB',
        tabId: tab.id,
        tabUrl: tab.url,
        tabTitle: tab.title
      });
    }
    return;
  }

  // No panel open — create one
  await chrome.storage.local.set({ panelTabId: tab.id, panelTabUrl: tab.url });

  const panelWin = await chrome.windows.create({
    url: chrome.runtime.getURL(
      `panel.html?tabId=${tab.id}&tabUrl=${encodeURIComponent(tab.url)}&tabTitle=${encodeURIComponent(tab.title)}`
    ),
    type: 'popup',
    width, height, left, top
  });

  await chrome.storage.local.set({ panelWindowId: panelWin.id });
});
