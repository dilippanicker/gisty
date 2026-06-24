# Gisty

**One-click AI page summaries with follow-up chat — for Chrome.**

No second click. No tiny locked popup. No ads, ever. Free and open source.

![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

---

## Why

Most AI summariser extensions make you click the icon, wait for a dropdown, click "Summarise," then read the result squeezed into a 300px popup you can't resize or move.

Gisty skips straight to the summary the moment you click — in a real, resizable, movable window — and lets you keep asking questions about the page (or anything else) in the same panel.

## Features

- **Single click → instant summary** — no intermediate screen, no second click
- **Resizable, movable panel** — opens as a real window sized to your screen, not a locked popup
- **Four summary modes** — Brief, Bullets, Detailed, ELI5
- **Built-in chat** — ask follow-ups about the page; Gisty has the full page text as context and can also reason beyond it, clearly noting when it's drawing on general knowledge
- **Text-to-speech** — listen to the summary or any chat reply, using your browser's built-in voice
- **Choice of AI provider** — Claude (Anthropic), GPT (OpenAI), Gemini (Google), or Grok (xAI). Use whichever you already have a key for
- **Live model discovery** — Gisty fetches the current model list directly from each provider's API using your own key, so it's never stuck on a deprecated model string. A manual-entry fallback lets you type any model ID directly if a brand-new release isn't in the list yet
- **Light & dark themes** — follows your system preference by default, toggle anytime
- **Smart tab tracking** — switch tabs while the panel is open and it offers to re-summarise the new page automatically
- **First-run onboarding** — Settings opens automatically on install so there's no guessing where to add a key

## Installation

### From the Chrome Web Store
https://chromewebstore.google.com/detail/gisty/nhadeljcgfbolpdebehpjocdebehpjocdepkcbolg

### From source (for development)

1. Clone this repo:
   ```bash
   git clone https://github.com/dilippanicker/gisty.git
   ```
2. Open `chrome://extensions` in Chrome
3. Enable **Developer mode** (top right toggle)
4. Click **Load unpacked** and select the cloned `gisty` folder
5. Settings opens automatically — save an API key for at least one provider, then click **Use this provider**

## Setup — API keys

Gisty needs an API key from at least one of the following. You only need one to get started:

| Provider | Get a key | Notes |
|---|---|---|
| Anthropic (Claude) | [console.anthropic.com](https://console.anthropic.com/keys) | Paid, usage-based |
| OpenAI (GPT) | [platform.openai.com](https://platform.openai.com/api-keys) | Paid, usage-based |
| Google (Gemini) | [aistudio.google.com](https://aistudio.google.com/app/apikey) | Free tier available |
| xAI (Grok) | [console.x.ai](https://console.x.ai) | Free tier available |

Your key is stored locally in your browser via `chrome.storage.local` — it never touches any server operated by this project, because none exists.

After saving a key, Gisty calls that provider's model-list endpoint (using your key) to populate the model dropdown with whatever's currently live — no hardcoded, potentially-outdated model names baked into the extension.

## How it works

1. Click the Gisty toolbar icon
2. A resizable panel opens and reads the visible text of your current tab
3. That text is sent directly from your browser to the AI provider you've configured, using your own API key
4. The summary renders in the left column; ask follow-ups in the chat on the right

No backend. No accounts. No telemetry.

## Privacy

Full privacy policy: *https://dilippanicker.github.io/gisty/privacy-policy.html*

Short version: Gisty has no server. Page content and chat messages go straight from your browser to your chosen AI provider's API. Nothing is collected, logged, or sent anywhere else.

## Project structure

```
gisty/
├── manifest.json     # Extension manifest (MV3)
├── background.js      # Service worker — opens Settings on first install
├── popup.html/js        # Tiny launcher — opens the resizable panel window
├── panel.html/js          # Main UI: summary + chat
├── options.html/js          # Settings: API keys, live model discovery, theme
├── llm.js                     # Unified adapter for Anthropic/OpenAI/Gemini/Grok
└── icons/                       # Extension icons
```

## Contributing

Issues and pull requests welcome. This is a small, focused tool — keep additions in line with "fast, simple, no bloat."

A few things that would be especially useful:
- Additional provider support (e.g. local models via Ollama)
- Better content extraction for sites with unusual DOM structures
- Translations / localisation

## License

MIT — see [LICENSE](LICENSE).
