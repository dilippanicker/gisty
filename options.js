const VENDORS = ['anthropic', 'openai', 'gemini', 'grok'];

const VENDOR_LABELS = {
  anthropic: 'Anthropic',
  openai:    'OpenAI',
  gemini:    'Google Gemini',
  grok:      'xAI Grok',
};

let state = {
  activeVendor: null,
  activeModel:  null,
  keys:   {},      // vendor -> key
  models: {},      // vendor -> [{id, label}]  (cached)
};

/* ── Load everything from storage on open ── */
async function load() {
  const data = await chrome.storage.local.get([
    'activeModel', 'activeVendor',
    'key_anthropic', 'key_openai', 'key_gemini', 'key_grok',
    'modelCache_anthropic', 'modelCache_openai', 'modelCache_gemini', 'modelCache_grok',
  ]);

  state.activeVendor = data.activeVendor || null;
  state.activeModel  = data.activeModel  || null;

  for (const v of VENDORS) {
    state.keys[v]   = data[`key_${v}`] || '';
    state.models[v] = data[`modelCache_${v}`] || [];
  }

  renderAll();
}

function renderAll() {
  for (const v of VENDORS) {
    renderKeyStatus(v);
    renderModelDropdown(v);
    renderUseButton(v);
  }
  renderActiveSummary();
  renderWelcomeBanner();
}

function renderWelcomeBanner() {
  const hasAnyKey = VENDORS.some(v => !!state.keys[v]);
  document.getElementById('welcome-banner').classList.toggle('visible', !hasAnyKey);
}

function renderKeyStatus(vendor) {
  const dot    = document.getElementById(`dot-${vendor}`);
  const status = document.getElementById(`status-${vendor}`);
  const input  = document.getElementById(`key-${vendor}`);
  const key    = state.keys[vendor];

  if (key) {
    dot.classList.add('has-key');
    status.textContent = `Key saved (…${key.slice(-4)})`;
    status.className   = 'key-status ok';
    input.placeholder  = '••••••••' + key.slice(-4);
  } else {
    dot.classList.remove('has-key');
    status.textContent = 'No key saved';
    status.className   = 'key-status';
  }

  document.querySelector(`.refresh-btn[data-vendor="${vendor}"]`).disabled = !key;
  document.getElementById(`model-select-${vendor}`).disabled = !key || state.models[vendor].length === 0;
}

function renderModelDropdown(vendor) {
  const select = document.getElementById(`model-select-${vendor}`);
  const models = state.models[vendor];
  const key    = state.keys[vendor];

  select.innerHTML = '';

  if (!key) {
    select.innerHTML = '<option>Save a key to load models</option>';
    return;
  }
  if (models.length === 0) {
    select.innerHTML = '<option>No models loaded yet — click ↺</option>';
    return;
  }

  for (const m of models) {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = m.label;
    select.appendChild(opt);
  }

  // Pre-select active model for this vendor if set
  if (state.activeVendor === vendor && state.activeModel) {
    select.value = state.activeModel;
  }
}

function renderUseButton(vendor) {
  const btn = document.querySelector(`.use-btn[data-vendor="${vendor}"]`);
  const section = document.getElementById(`vs-${vendor}`);
  const isActive = state.activeVendor === vendor;
  btn.classList.toggle('is-active', isActive);
  btn.textContent = isActive ? '✓ Active provider' : 'Use this provider';
  section.classList.toggle('is-active', isActive);
}

function renderActiveSummary() {
  const el = document.getElementById('active-summary');
  if (!state.activeVendor || !state.activeModel) {
    el.textContent = 'None selected';
    return;
  }
  el.textContent = `${VENDOR_LABELS[state.activeVendor]} — ${state.activeModel}`;
}

/* ── Save API key, then auto-fetch models ── */
document.querySelectorAll('.save-btn').forEach(btn => {
  btn.addEventListener('click', async () => {
    const vendor = btn.dataset.vendor;
    const input  = document.getElementById(`key-${vendor}`);
    const key    = input.value.trim();
    const status = document.getElementById(`status-${vendor}`);

    if (!key) {
      status.textContent = 'Enter a key first';
      status.className   = 'key-status err';
      return;
    }

    await chrome.storage.local.set({ [`key_${vendor}`]: key });
    state.keys[vendor] = key;
    input.value = '';

    btn.textContent = 'Saved ✓';
    btn.classList.add('saved');
    setTimeout(() => { btn.textContent = 'Save'; btn.classList.remove('saved'); }, 2000);

    renderKeyStatus(vendor);
    await fetchModelsFor(vendor);
  });
});

/* ── Refresh button ── */
document.querySelectorAll('.refresh-btn').forEach(btn => {
  btn.addEventListener('click', () => fetchModelsFor(btn.dataset.vendor));
});

async function fetchModelsFor(vendor) {
  const key = state.keys[vendor];
  if (!key) return;

  const status = document.getElementById(`status-${vendor}`);
  const refreshBtn = document.querySelector(`.refresh-btn[data-vendor="${vendor}"]`);
  const prevStatusText = status.textContent;
  const prevStatusClass = status.className;

  status.textContent = 'Fetching available models…';
  status.className = 'key-status';
  refreshBtn.querySelector ? null : null;
  refreshBtn.innerHTML = '<span class="spin">↺</span>';

  try {
    const models = await fetchAvailableModels(vendor, key);
    if (!models.length) throw new Error('No chat models found for this key');

    state.models[vendor] = models;
    await chrome.storage.local.set({ [`modelCache_${vendor}`]: models });

    status.textContent = `${models.length} models loaded`;
    status.className = 'key-status ok';
    renderModelDropdown(vendor);
    renderKeyStatus(vendor);
  } catch (err) {
    status.textContent = `Couldn't fetch models: ${err.message}`;
    status.className = 'key-status err';
  } finally {
    refreshBtn.innerHTML = '↺';
  }
}

/* ── Manual entry toggle ── */
document.querySelectorAll('.manual-toggle').forEach(el => {
  el.addEventListener('click', () => {
    const vendor = el.dataset.vendor;
    const row = document.getElementById(`manual-row-${vendor}`);
    row.classList.toggle('visible');
  });
});

/* ── Use this provider ── */
document.querySelectorAll('.use-btn').forEach(btn => {
  btn.addEventListener('click', async () => {
    const vendor = btn.dataset.vendor;
    const manualInput = document.getElementById(`manual-${vendor}`);
    const select = document.getElementById(`model-select-${vendor}`);

    const manualValue = manualInput.value.trim();
    const model = manualValue || select.value;

    if (!state.keys[vendor]) {
      alert(`Save an API key for ${VENDOR_LABELS[vendor]} first.`);
      return;
    }
    if (!model) {
      alert('Pick a model from the dropdown, or enter one manually.');
      return;
    }

    state.activeVendor = vendor;
    state.activeModel  = model;
    await chrome.storage.local.set({ activeVendor: vendor, activeModel: model });

    renderAll();
  });
});

/* ── Theme ── */
async function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const btn = document.getElementById('theme-toggle');
  if (btn) btn.textContent = theme === 'light' ? '☀️' : '🌙';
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
load();
