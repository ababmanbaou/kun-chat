# Kun Chat (鲲chat)

[中文](README.md) | English

A locally-running Live2D desktop pet for Windows (Electron). The character floats on your desktop, follows the mouse with her eyes/head/body, and has a floating input bar, a transparent chat-history window with replaceable background images, and adjustable font size/color that also syncs to the pet's speech bubble. The UI supports **Chinese / English** (Settings → 00 · Language).

> Local only: the embedded HTTP service listens on `127.0.0.1`; config, token, and chat history live in `.data/` and are never uploaded automatically. The optional Action AI is off by default; only if you fill in an API endpoint/key does action text get sent to your configured provider.

## Features

- **Desktop pet**: transparent, frameless, always-on-top 420×640 window; framing/zoom, 30 or 60 fps, mouse tracking.
- **Floating bar**: input + send; Enter sends, Shift+Enter adds a newline; right-click opens chat history, `⋯` opens the menu (click-through, hide character, reset position, quit).
- **Chat history**: 16:9 default window, freely resizable, transparent frameless window; adjustable font size/color synced to the speech bubble; replaceable semi-transparent background image plus panel/background opacity controls.
- **Action system**: local action dictionary (keywords → keyframes), preset performances, action composer / action studio / action library / mouse-tracking tuning / frame inspector.
- **Local service**: Node HTTP server on `127.0.0.1:61952` by default; `/api/*` and `/v1/*` require the token in `.data/integration-token`; SSE uses `?token=`.
- **Optional AI actions**: configure an OpenAI-compatible endpoint (e.g. DeepSeek) in Settings; disabled by default (`allowAIAction`).

## Quick start

### Requirements

- Windows 10/11
- Node.js 18+ (npm included)

### Run

```powershell
npm install
npm start
```

`npm start` starts Electron with `main.cjs`, which launches the local `server.mjs` service. On first run `.data/config.json`, `.data/integration-token`, etc. are created automatically.

## Not included in this repo

For licensing reasons the repository **does not include** the Live2D model or the Cubism runtime files. Before running, add your own:

### 1. Live2D model (`model/`)

Put a Live2D Cubism 4 model you have the rights to use into `model/`. The code currently loads:

```
model/大肥鱼.model3.json
```

If yours has a different name, edit:

- `MODEL_DIR` in `web/pet.html`
- `MODEL_DIR` in `web/verify.html`

Expression/action names (e.g. `脸红`, `圈圈眼`) are hard-coded in `web/pet.html` for the original model; adapt them if you use a different model.

### 2. Front-end runtime (`web/vendor/`)

These three files are needed (keep the filenames):

| File | Source |
|---|---|
| `pixi.min.js` | PixiJS v6.5.10 (MIT): `pixi.js` `dist/browser/pixi.min.js` |
| `live2dcubismcore.min.js` | Live2D Cubism Core from the Cubism SDK for Web (follow Live2D's license) |
| `cubism4.min.js` | Cubism 4 bundle from `pixi-live2d-display` |

### 3. Optional: `web/performances/`

Preset performance actions (JSON). The app works without this directory; the action composer will just show an empty list.

## Local data and privacy

- `.data/`: runtime data, **ignored by git — do not commit**
  - `config.json` may contain your `actionAI.apiKey` in plain text (the UI only shows a mask)
  - `integration-token`, chat history `chat-history.json`, background image `chat-bg.bin`
- `logs/`: runtime logs, ignored.
- The local server validates Host / Origin / `Sec-Fetch-Site`, accepts only same-origin local requests, and only serves static files from `/web/` and `/model/`.
- Do not publish `.data/`, `logs/`, or exported chat history.

## Repository layout

```
kun-chat/
├─ main.cjs          Electron main process: windows, tray, IPC, drag
├─ preload.cjs       contextBridge API exposed to pages
├─ server.mjs        local HTTP/SSE service, config, chat history
├─ lib/              action dictionary, composer, keyframe utilities
├─ web/              pages and front-end assets (history / pet / orb / index / …)
└─ package.json
```

## License

Code is MIT licensed; see [LICENSE](LICENSE). This repo does not include the Live2D model or Live2D Cubism Core; add those under their respective licenses.
