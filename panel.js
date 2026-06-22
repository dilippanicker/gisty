/* ── Theme ── */
async function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const btn = document.getElementById('theme-toggle');
  btn.textContent = theme === 'light' ? '☀️' : '🌙';
}

async function initTheme() {
  const { theme } = await chrome.storage.local.get('theme');
  const systemPrefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;
  const resolved = theme || (systemPrefersLight ? 'light' : 'dark');
  await applyTheme(resolved);
}

document.getElementById('theme-toggle').addEventListener('click', async () => {
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  const next = current === 'dark' ? 'light' : 'dark';
  await chrome.storage.local.set({ theme: next });
  await applyTheme(next);
});

initTheme();

/* ── Tab identity (mutable) ── */
const initParams = new URL(location.href).searchParams;
let srcTabId  = parseInt(initParams.get('tabId') || '0');
let tabUrl    = decodeURIComponent(initParams.get('tabUrl')   || '');
let tabTitle  = decodeURIComponent(initParams.get('tabTitle') || '');

document.getElementById('page-title-el').textContent = tabTitle;
document.getElementById('page-url-el').textContent   = tabUrl;
document.title = `Gisty — ${tabTitle}`;

/* ── State ── */
let currentMode     = 'brief';
let lastSummaryText = '';
let pageText        = '';
let chatHistory     = [];

const MODES = {
  brief:    'Give a 2-3 sentence TL;DR summary of the page, then list 3-5 key points as short bullets.',
  bullets:  'Extract the 6-8 most important facts or takeaways as concise bullet points. No intro sentence.',
  detailed: 'Provide a comprehensive summary: a paragraph overview, then 6-8 detailed bullet points.',
  eli5:     'Explain this page as if to a curious 12-year-old. 2-3 sentences then 3-4 fun bullets.'
};

/* ── Chat panel open/close ── */
let chatOpen = false;
const DEFAULT_SPLIT = 55; // summary % when chat is open

async function openChat() {
  if (chatOpen) return;
  chatOpen = true;
  const body = document.getElementById('body');
  body.classList.add('chat-open');

  // Restore persisted split ratio
  const { splitRatio } = await chrome.storage.local.get('splitRatio');
  applySplit(splitRatio || DEFAULT_SPLIT);
}

function closeChat() {
  chatOpen = false;
  const body = document.getElementById('body');
  body.classList.remove('chat-open');
  document.getElementById('summary-col').style.width = '';
  document.getElementById('chat-col').style.width = '';
}

function applySplit(summaryPct) {
  const summaryCol = document.getElementById('summary-col');
  const chatCol    = document.getElementById('chat-col');
  summaryCol.style.width = `${summaryPct}%`;
  chatCol.style.width    = `${100 - summaryPct}%`;
}

/* ── Drag-to-resize ── */
(function initResizeDivider() {
  const divider   = document.getElementById('resize-divider');
  const body      = document.getElementById('body');
  let dragging    = false;
  let startX      = 0;
  let startSumPct = DEFAULT_SPLIT;

  divider.addEventListener('mousedown', e => {
    dragging    = true;
    startX      = e.clientX;
    startSumPct = (document.getElementById('summary-col').offsetWidth / body.offsetWidth) * 100;
    divider.classList.add('dragging');
    body.classList.add('dragging');
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
  });

  document.addEventListener('mousemove', e => {
    if (!dragging) return;
    const dx      = e.clientX - startX;
    const totalW  = body.offsetWidth;
    const newPct  = Math.min(80, Math.max(20, startSumPct + (dx / totalW) * 100));
    applySplit(newPct);
  });

  document.addEventListener('mouseup', async () => {
    if (!dragging) return;
    dragging = false;
    divider.classList.remove('dragging');
    body.classList.remove('dragging');
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
    // Persist the ratio
    const totalW  = body.offsetWidth;
    const sumW    = document.getElementById('summary-col').offsetWidth;
    const pct     = (sumW / totalW) * 100;
    await chrome.storage.local.set({ splitRatio: pct });
  });
})();

/* ── Close chat button ── */
document.getElementById('close-chat-btn').addEventListener('click', closeChat);

// No hardcoded model labels — they're looked up from the live-fetched
// model cache (populated by the Settings page) so labels never go stale.

/* ── Text-to-speech ── */
let speaking = false;
let currentUtterance = null;

function stripForSpeech(text) {
  // Remove bullet markers, markdown-ish symbols, excess whitespace
  return text
    .replace(/^[•\-–—]\s*/gm, '')
    .replace(/\*\*/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function speak(text, onEnd) {
  if (!('speechSynthesis' in window)) {
    alert('Speech synthesis is not supported in this browser.');
    return;
  }
  stopSpeaking();
  const utter = new SpeechSynthesisUtterance(stripForSpeech(text));
  utter.rate = 1.0;
  utter.pitch = 1.0;
  utter.onend = () => {
    speaking = false;
    currentUtterance = null;
    if (onEnd) onEnd();
  };
  utter.onerror = () => {
    speaking = false;
    currentUtterance = null;
    if (onEnd) onEnd();
  };
  currentUtterance = utter;
  speaking = true;
  window.speechSynthesis.speak(utter);
}

function stopSpeaking() {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  speaking = false;
  currentUtterance = null;
}

/* ── Speak button (summary) ── */
const speakBtn = document.getElementById('speak-btn');
speakBtn.addEventListener('click', () => {
  if (speaking) {
    stopSpeaking();
    setSpeakBtnIdle();
    return;
  }
  if (!lastSummaryText) return;
  setSpeakBtnActive();
  speak(lastSummaryText, () => setSpeakBtnIdle());
});

function setSpeakBtnActive() {
  speakBtn.classList.add('speaking');
  speakBtn.innerHTML = '<span class="speak-bars"><span></span><span></span><span></span></span>Stop';
}
function setSpeakBtnIdle() {
  speakBtn.classList.remove('speaking');
  speakBtn.innerHTML = '🔊 Speak';
}

// Stop speech if user navigates away / closes panel
window.addEventListener('beforeunload', stopSpeaking);

/* ── Update model badge ── */
async function refreshModelBadge() {
  const { activeModel, activeVendor } = await chrome.storage.local.get(['activeModel', 'activeVendor']);
  const badge = document.getElementById('active-model-badge');

  if (!activeModel || !activeVendor) {
    badge.textContent = 'No model — click ⚙';
    return;
  }

  // Look up the friendly label from the cached model list for this vendor
  const cacheData = await chrome.storage.local.get([`modelCache_${activeVendor}`]);
  const cached = cacheData[`modelCache_${activeVendor}`] || [];
  const match = cached.find(m => m.id === activeModel);

  badge.textContent = match ? match.label : activeModel;
}

/* ── Overlays ── */
function showOverlay(id) {
  ['loading-overlay','error-overlay','no-key-overlay'].forEach(oid =>
    document.getElementById(oid).style.display = 'none'
  );
  if (id) {
    const el = document.getElementById(id);
    el.style.display = 'flex';
    el.style.flexDirection = 'column';
  }
}

/* ── Settings ── */
function openSettings() {
  chrome.runtime.openOptionsPage
    ? chrome.runtime.openOptionsPage()
    : window.open(chrome.runtime.getURL('options.html'));
}
document.getElementById('settings-btn').addEventListener('click', openSettings);
document.getElementById('open-settings')?.addEventListener('click', openSettings);

/* ── Mode buttons ── */
document.querySelectorAll('.mode-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentMode = btn.dataset.mode;
  });
});

/* ── Re-summarise ── */
document.getElementById('rescan-btn').addEventListener('click', () => {
  stopSpeaking();
  setSpeakBtnIdle();
  resetChat();
  summarise();
});
document.getElementById('retry-btn').addEventListener('click', summarise);

/* ── Copy summary ── */
document.getElementById('copy-btn').addEventListener('click', () => {
  navigator.clipboard.writeText(lastSummaryText).then(() => {
    const btn = document.getElementById('copy-btn');
    btn.textContent = '✓ Copied';
    btn.classList.add('copied');
    setTimeout(() => { btn.textContent = 'Copy'; btn.classList.remove('copied'); }, 1800);
  });
});

/* ── Reset chat ── */
function resetChat() {
  chatHistory = [];
  document.getElementById('chat-messages').innerHTML = `<div class="chat-hint">
    <strong>Ask anything</strong>
    Questions about this article, related context,<br>background info — Claude knows the page and more.
  </div>`;
}

/* ── Extract page text ── */
async function extractPageText(tabId) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      const clone = document.cloneNode(true);
      ['script','style','nav','footer','header','aside','noscript','iframe','form','svg']
        .forEach(tag => clone.querySelectorAll(tag).forEach(el => el.remove()));
      const main = clone.querySelector('main, article, [role="main"], .content, #content, #main');
      const root = main || clone.body;
      return (root?.innerText || root?.textContent || '').trim()
        .replace(/\s{3,}/g, '\n\n').slice(0, 15000);
    }
  });
  return result?.result || '';
}

/* ── Loading label cycle ── */
let loadingInterval = null;
function startLoadingCycle() {
  const phrases = ['Reading page…','Parsing content…','Thinking…','Almost done…'];
  let i = 0;
  const lbl = document.getElementById('loading-label');
  lbl.textContent = phrases[0];
  clearInterval(loadingInterval);
  loadingInterval = setInterval(() => { lbl.textContent = phrases[++i % phrases.length]; }, 1400);
}
function stopLoadingCycle() { clearInterval(loadingInterval); }

/* ── Summarise ── */
async function summarise() {
  stopSpeaking();
  setSpeakBtnIdle();
  showOverlay('loading-overlay');
  startLoadingCycle();
  await refreshModelBadge();

  try {
    pageText = await extractPageText(srcTabId);
    if (!pageText || pageText.length < 50)
      throw new Error('Could not extract readable text from this page. It may be a PDF, image, or dynamic app.');

    const prompt =
`You are summarising a web page.
Title: "${tabTitle}"
URL: ${tabUrl}

CONTENT:
${pageText}

TASK: ${MODES[currentMode]}

Respond ONLY with a valid JSON object — no markdown, no code fences:
{"tldr":"1-3 sentence overview (empty string for bullets mode)","points":["point 1","point 2"]}`;

    const result = await callLLM([{ role: 'user', content: prompt }], 600);
    const raw    = result.text;

    let parsed;
    try { parsed = JSON.parse(raw.replace(/```json|```/g,'').trim()); }
    catch { parsed = { tldr: raw, points: [] }; }

    lastSummaryText = [parsed.tldr, ...(parsed.points||[]).map(p=>`• ${p}`)].filter(Boolean).join('\n');
    renderSummary(parsed, result);
    stopLoadingCycle();
    showOverlay(null);

  } catch(err) {
    stopLoadingCycle();
    if (err.message.includes('No API key') || err.message.includes('No model selected')) {
      document.getElementById('no-key-msg-text').textContent = err.message;
      showOverlay('no-key-overlay');
    } else {
      document.getElementById('error-msg').textContent = err.message;
      showOverlay('error-overlay');
    }
  }
}

function renderSummary(parsed, usage) {
  const scroll = document.getElementById('summary-scroll');
  scroll.innerHTML = '';

  if (parsed.tldr) {
    const p = document.createElement('p');
    p.className = 'summary-tldr';
    p.textContent = parsed.tldr;
    scroll.appendChild(p);
  }
  if (parsed.points?.length) {
    const ul = document.createElement('ul');
    ul.className = 'summary-points';
    parsed.points.forEach(pt => {
      const li = document.createElement('li');
      li.textContent = pt;
      ul.appendChild(li);
    });
    scroll.appendChild(ul);
  }

  document.getElementById('token-info').textContent =
    (usage?.inputTokens && usage?.outputTokens)
      ? `${usage.inputTokens} in · ${usage.outputTokens} out`
      : '';
}

/* ── Chat ── */
async function sendChat() {
  const input    = document.getElementById('chat-input');
  const question = input.value.trim();
  if (!question) return;

  document.querySelector('.chat-hint')?.remove();
  appendMsg('user', question);
  input.value = '';
  input.style.height = 'auto';

  // Open chat panel on first message
  await openChat();

  const thinkingEl = appendThinking();
  chatHistory.push({ role: 'user', content: question });

  try {
    const result = await callLLM(buildApiMessages(), 800);
    thinkingEl.remove();
    appendMsg('ai', result.text);
    chatHistory.push({ role: 'assistant', content: result.text });
  } catch(err) {
    thinkingEl.remove();
    appendMsg('ai', '⚠ ' + err.message);
  }
}

function buildApiMessages() {
  const context =
`You are a helpful assistant. The user is reading a web page.

Page title: "${tabTitle}"
URL: ${tabUrl}

Page content:
${pageText.slice(0, 8000)}

Summary shown to user:
${lastSummaryText}

Answer based on the page when relevant. For questions beyond the page, use your general knowledge and briefly note when you're doing so.`;

  if (chatHistory.length === 1) {
    return [{ role: 'user', content: context + '\n\nQuestion: ' + chatHistory[0].content }];
  }
  const msgs = [
    { role: 'user',      content: context + '\n\nFirst question: ' + chatHistory[0].content },
    { role: 'assistant', content: chatHistory[1]?.content || '' }
  ];
  for (let i = 2; i < chatHistory.length; i++) msgs.push(chatHistory[i]);
  return msgs;
}

function appendMsg(role, text) {
  const box  = document.getElementById('chat-messages');
  const wrap = document.createElement('div');
  wrap.className = `msg ${role}`;

  const roleRow = document.createElement('div');
  roleRow.style.display = 'flex';
  roleRow.style.alignItems = 'center';
  roleRow.style.gap = '6px';

  const roleEl = document.createElement('div');
  roleEl.className = 'msg-role';
  roleEl.textContent = role === 'user' ? 'You' : 'AI';
  roleRow.appendChild(roleEl);

  if (role === 'ai') {
    const speakIcon = document.createElement('button');
    speakIcon.className = 'msg-speak-btn';
    speakIcon.textContent = '🔊';
    speakIcon.title = 'Speak this response';
    speakIcon.addEventListener('click', () => {
      if (speaking) {
        stopSpeaking();
        speakIcon.classList.remove('active');
        return;
      }
      document.querySelectorAll('.msg-speak-btn.active').forEach(b => b.classList.remove('active'));
      speakIcon.classList.add('active');
      speak(text, () => speakIcon.classList.remove('active'));
    });
    roleRow.appendChild(speakIcon);
  }

  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';
  bubble.textContent = text;

  wrap.appendChild(roleRow);
  wrap.appendChild(bubble);
  box.appendChild(wrap);
  box.scrollTop = box.scrollHeight;
  return wrap;
}

function appendThinking() {
  const box  = document.getElementById('chat-messages');
  const wrap = document.createElement('div');
  wrap.className = 'msg ai';
  const roleEl = document.createElement('div');
  roleEl.className = 'msg-role';
  roleEl.textContent = 'AI';
  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';
  bubble.innerHTML = '<div class="msg-thinking"><div class="dot"></div><div class="dot"></div><div class="dot"></div></div>';
  wrap.appendChild(roleEl);
  wrap.appendChild(bubble);
  box.appendChild(wrap);
  box.scrollTop = box.scrollHeight;
  return wrap;
}

/* ── Input events ── */
document.getElementById('send-btn').addEventListener('click', sendChat);
document.getElementById('chat-input').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); }
});
document.getElementById('chat-input').addEventListener('input', function() {
  this.style.height = 'auto';
  this.style.height = Math.min(this.scrollHeight, 120) + 'px';
});

/* ── Tab-change message from popup launcher ── */
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type !== 'RESCAN_TAB') return;
  srcTabId = msg.tabId;
  tabUrl   = msg.tabUrl;
  tabTitle = msg.tabTitle;
  document.getElementById('page-title-el').textContent = tabTitle;
  document.getElementById('page-url-el').textContent   = tabUrl;
  document.title = `Gisty — ${tabTitle}`;
  resetChat();
  summarise();
});

/* ── Clean up on close ── */
window.addEventListener('unload', () => {
  chrome.storage.local.remove(['panelWindowId', 'panelTabId', 'panelTabUrl']);
});

/* ── Boot ── */
summarise();
