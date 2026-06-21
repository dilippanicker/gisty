/* ── Unified LLM adapter for Anthropic, OpenAI, Gemini, Grok ── */

async function getActiveConfig() {
  const data = await chrome.storage.local.get([
    'activeModel', 'activeVendor',
    'key_anthropic', 'key_openai', 'key_gemini', 'key_grok',
    // legacy single-key support
    'anthropicKey'
  ]);

  const vendor = data.activeVendor;
  const model  = data.activeModel;

  // Legacy key migration (from early single-vendor version of Gisty)
  const legacyKey = data.anthropicKey;
  if (legacyKey && !data.key_anthropic) {
    await chrome.storage.local.set({ key_anthropic: legacyKey });
    data.key_anthropic = legacyKey;
  }

  if (!vendor || !model) {
    throw new Error('No model selected. Open ⚙ Settings, save an API key, and click "Use this provider".');
  }

  const keys = {
    anthropic: data.key_anthropic || '',
    openai:    data.key_openai    || '',
    gemini:    data.key_gemini    || '',
    grok:      data.key_grok      || '',
  };

  const key = keys[vendor];
  if (!key) throw new Error(`No API key for ${vendor}. Open ⚙ Settings to add one.`);

  return { vendor, model, key };
}

// messages: [{role:'user'|'assistant', content: string}]
async function callLLM(messages, maxTokens = 600) {
  const { vendor, model, key } = await getActiveConfig();

  switch (vendor) {
    case 'anthropic': return callAnthropic(key, model, messages, maxTokens);
    case 'openai':    return callOpenAI(key, model, messages, maxTokens);
    case 'gemini':    return callGemini(key, model, messages, maxTokens);
    case 'grok':      return callGrok(key, model, messages, maxTokens);
    default: throw new Error(`Unknown vendor: ${vendor}`);
  }
}

// Returns { text, inputTokens, outputTokens }
async function callAnthropic(key, model, messages, maxTokens) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({ model, max_tokens: maxTokens, messages })
  });
  await assertOk(res, 'Anthropic');
  const data = await res.json();
  return {
    text:         data.content?.[0]?.text || '',
    inputTokens:  data.usage?.input_tokens  || 0,
    outputTokens: data.usage?.output_tokens || 0,
  };
}

async function callOpenAI(key, model, messages, maxTokens) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${key}`,
    },
    body: JSON.stringify({ model, max_tokens: maxTokens, messages })
  });
  await assertOk(res, 'OpenAI');
  const data = await res.json();
  return {
    text:         data.choices?.[0]?.message?.content || '',
    inputTokens:  data.usage?.prompt_tokens     || 0,
    outputTokens: data.usage?.completion_tokens || 0,
  };
}

async function callGemini(key, model, messages, maxTokens) {
  // Convert to Gemini format: system prompt becomes first user turn
  const contents = messages.map(m => ({
    role:  m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }]
  }));

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents,
        generationConfig: { maxOutputTokens: maxTokens }
      })
    }
  );
  await assertOk(res, 'Gemini');
  const data = await res.json();
  return {
    text:         data.candidates?.[0]?.content?.parts?.[0]?.text || '',
    inputTokens:  data.usageMetadata?.promptTokenCount     || 0,
    outputTokens: data.usageMetadata?.candidatesTokenCount || 0,
  };
}

async function callGrok(key, modelWithEffort, messages, maxTokens) {
  // xAI uses OpenAI-compatible API. Our model id encodes reasoning effort
  // as a suffix, e.g. "grok-4.3:low" or "grok-4.3:high", since Grok 4.3
  // is a single model string with effort controlled via reasoning_effort.
  const [model, effort] = modelWithEffort.split(':');

  const body = { model, max_tokens: maxTokens, messages };
  if (effort) body.reasoning_effort = effort;

  const res = await fetch('https://api.x.ai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${key}`,
    },
    body: JSON.stringify(body)
  });
  await assertOk(res, 'Grok');
  const data = await res.json();
  return {
    text:         data.choices?.[0]?.message?.content || '',
    inputTokens:  data.usage?.prompt_tokens     || 0,
    outputTokens: data.usage?.completion_tokens || 0,
  };
}

/* ── Live model discovery ── */
// Returns [{id, label}] for the given vendor, using the user's own key.
// Filters out non-chat models (embeddings, image, audio, tts, moderation)
// using name-based heuristics since each vendor's list endpoint returns
// every model type they host, not just chat-capable ones.

async function fetchAvailableModels(vendor, key) {
  switch (vendor) {
    case 'anthropic': return fetchAnthropicModels(key);
    case 'openai':    return fetchOpenAIModels(key);
    case 'gemini':    return fetchGeminiModels(key);
    case 'grok':      return fetchGrokModels(key);
    default: throw new Error(`Unknown vendor: ${vendor}`);
  }
}

const EXCLUDE_PATTERN = /embed|whisper|tts|audio|image|vision-only|moderation|dall-e|davinci|babbage|realtime|transcribe|guard|safety|search|rerank/i;

async function fetchAnthropicModels(key) {
  const res = await fetch('https://api.anthropic.com/v1/models?limit=100', {
    headers: {
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    }
  });
  await assertOk(res, 'Anthropic');
  const data = await res.json();
  return (data.data || [])
    .filter(m => !EXCLUDE_PATTERN.test(m.id))
    .map(m => ({ id: m.id, label: m.display_name || m.id }))
    .sort((a, b) => b.id.localeCompare(a.id)); // newest-ish first
}

async function fetchOpenAIModels(key) {
  const res = await fetch('https://api.openai.com/v1/models', {
    headers: { 'Authorization': `Bearer ${key}` }
  });
  await assertOk(res, 'OpenAI');
  const data = await res.json();
  return (data.data || [])
    .filter(m => /^gpt-|^o[0-9]/.test(m.id) && !EXCLUDE_PATTERN.test(m.id))
    .map(m => ({ id: m.id, label: m.id }))
    .sort((a, b) => b.id.localeCompare(a.id));
}

async function fetchGeminiModels(key) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${key}&pageSize=200`);
  await assertOk(res, 'Gemini');
  const data = await res.json();
  return (data.models || [])
    .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
    .filter(m => !EXCLUDE_PATTERN.test(m.name))
    .map(m => {
      const id = m.name.replace(/^models\//, '');
      return { id, label: m.displayName || id };
    })
    .sort((a, b) => b.id.localeCompare(a.id));
}

async function fetchGrokModels(key) {
  const res = await fetch('https://api.x.ai/v1/models', {
    headers: { 'Authorization': `Bearer ${key}` }
  });
  await assertOk(res, 'Grok');
  const data = await res.json();
  // Grok's chat models support reasoning_effort; offer both a fast and
  // reasoning entry per base model since effort isn't itself listed.
  const base = (data.data || [])
    .filter(m => !EXCLUDE_PATTERN.test(m.id))
    .map(m => m.id);

  const out = [];
  for (const id of base) {
    out.push({ id: `${id}:low`,  label: `${id} (fast)` });
    out.push({ id: `${id}:high`, label: `${id} (reasoning)` });
  }
  return out.sort((a, b) => b.id.localeCompare(a.id));
}

async function assertOk(res, vendor) {
  if (!res.ok) {
    let msg = `${vendor} API error ${res.status}`;
    try {
      const err = await res.json();
      msg = err?.error?.message || err?.message || msg;
    } catch {}
    throw new Error(msg);
  }
}
