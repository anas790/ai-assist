# Desktop AI Assistant Starter (Electron + Vue 3 + Django)

Production-ready starter template for a local-first AI assistant targeting macOS.
The stack combines Electron for the desktop shell, Vue 3 (Tailwind) for the UI,
Python/Django for backend logic plus SQLite storage, and placeholder automation
hooks for future macOS controls.

## Folder Structure

```
project-root/
├─ README.md
├─ .gitignore
├─ electron/
│  ├─ package.json
│  ├─ main.js
│  ├─ preload.js
│  ├─ index.html
│  ├─ vite.config.js
│  ├─ tailwind.config.js
│  ├─ postcss.config.js
│  ├─ electron-builder.yml
│  ├─ .eslintrc.cjs
│  ├─ assets/
│  │  └─ trayTemplate.png
│  ├─ scripts/
│  │  └─ run-backend.js
│  └─ src/
│     ├─ main.js
│     ├─ App.vue
│     ├─ components/ChatBox.vue
│     ├─ services/apiClient.js
│     └─ assets/styles/tailwind.css
├─ backend/
│  ├─ manage.py
│  ├─ requirements.txt
│  ├─ db.sqlite3
│  ├─ server/
│  │  ├─ __init__.py
│  │  ├─ settings.py
│  │  ├─ urls.py
│  │  ├─ wsgi.py
│  │  └─ asgi.py
│  ├─ api/
│  │  ├─ __init__.py
│  │  ├─ admin.py
│  │  ├─ apps.py
│  │  ├─ models.py
│  │  ├─ views.py
│  │  ├─ urls.py
│  │  ├─ tests.py
│  │  └─ migrations/0001_initial.py
│  └─ automation/
│     ├─ mouse.py
│     ├─ keyboard.py
│     └─ browser_fill.py
└─ python/
   └─ README.md
```

## Prerequisites

- macOS with Homebrew (recommended)
- Node.js 18+
- Python 3.10+
- `pip` for backend dependencies
- Xcode Command Line Tools for packaging/signing

## Quick Start

1. **Backend deps**
   ```bash
   cd /Users/anas/Personal/APP-Project/iter-3
   python3 -m venv python/venv
   source python/venv/bin/activate
   pip install -r backend/requirements.txt
   deactivate
   ```

2. **Frontend/Electron deps**
   ```bash
   cd /Users/anas/Personal/APP-Project/iter-3/electron
   npm install
   ```

3. **Initial migrate**
   ```bash
   cd /Users/anas/Personal/APP-Project/iter-3/backend
   ../python/venv/bin/python manage.py migrate
   ```

4. **Configure OpenAI (optional but recommended)**
   ```bash
   export OPENAI_API_KEY="sk-your-key"
   # optional overrides
   export OPENAI_MODEL="gpt-4o-mini"
   export CHAT_HISTORY_LIMIT=8
   ```
   Without a key the backend stays in echo mode so the UI keeps working.

## Development Workflow

- `npm run dev` (run from `electron/`)
  - `scripts/run-backend.js` launches **Daphne** (ASGI server) on `127.0.0.1:8765`
    for WebSocket support
  - Vite serves Vue at `http://127.0.0.1:5173`
  - `wait-on` ensures both are live before Electron bootstraps
- Electron automatically spawns/closes the backend child process and registers
  the global shortcut `Cmd + '` to toggle the floating chat.
- Tray menu entries: **Open Chat**, **Restart Assistant**, **Quit**

**Note**: The backend now runs via **Daphne** instead of Django's `runserver` to
support WebSocket connections. The helper script `backend/run_daphne.py` handles
this automatically.

## Production Build

```bash
cd /Users/anas/Personal/APP-Project/iter-3/electron
npm run build
```

This runs `vite build` followed by `electron-builder --mac`, bundling:
- Compiled Vue UI (`electron/dist`)
- Django backend (`backend/`)
- SQLite database (`backend/db.sqlite3`)
- Embedded Python runtime (contents of `python/`)

Outputs land in `electron/dist/` + `electron/release/` for the `.app/.dmg`.

## Electron ↔ Django Startup Flow

1. `main.js` resolves the Python interpreter (system `python3` in dev or
   `python/bin/python3` in production).
2. Daphne ASGI server is spawned via `python backend/run_daphne.py` listening on
   `127.0.0.1:8765` (supports both HTTP and WebSocket).
3. Electron polls `http://127.0.0.1:8765/api/ping/` every 500 ms until healthy.
4. BrowserWindow loads Vite dev server or the built `dist/index.html`.
5. Tray + global shortcut and auto-launch on login are initialized.
6. On quit or crash, child processes are cleaned up and restarted if needed.

## WebSocket Streaming Architecture

The chat interface uses **Django Channels + WebSockets** for real-time streaming
responses from OpenAI:

1. **Vue (`electron/src/components/ChatBox.vue`)** establishes a WebSocket
   connection to `ws://127.0.0.1:8765/ws/chat/` on mount via
   `services/websocketClient.js`.
2. When the user sends a message, it's transmitted over the WebSocket to
   **Django Consumer (`backend/api/consumers.py`)**.
3. The consumer saves the user message, retrieves conversation history, and:
   - **With `OPENAI_API_KEY`**: Streams chunks from OpenAI Chat Completions API
     in real-time, emitting `stream_start`, `stream_chunk`, and `stream_end`
     events.
   - **Without API key**: Sends a single `assistant_message` event (echo mode).
4. **Vue** receives each chunk and appends it character-by-character to the
   assistant's message bubble, creating a typewriter effect.
5. On completion, the full response is saved to the database.

### Message Flow

```
User types → WebSocket send({message})
  ↓
Django Consumer receives
  ↓
Save to DB + load history
  ↓
Stream from OpenAI (or echo)
  ↓
WebSocket emit: stream_start → stream_chunk × N → stream_end
  ↓
Vue updates UI in real-time
```

## Django Backend Notes

- **Django Channels** enabled for WebSocket support with in-memory channel layer
  (upgrade to Redis for production multi-worker setups).
- SQLite DB stored at `backend/db.sqlite3` with `Message` model for history.
- `GET /api/ping/` health check (HTTP).
- `POST /api/chat/` legacy HTTP endpoint (kept for compatibility).
- **`ws://127.0.0.1:8765/ws/chat/`** WebSocket endpoint for streaming chat:
  - Streams OpenAI responses chunk-by-chunk when `OPENAI_API_KEY` is set
    (default model: `gpt-4o-mini`).
  - Falls back to echo mode when no API key is present.
- `CHAT_HISTORY_LIMIT` (default 6) controls how many previous turns get forwarded
  to OpenAI along with a concise system prompt tailored for macOS automation.
- Logging limited to `ERROR` to keep Electron console clean.

## Automation Utilities

Placeholder modules live in `backend/automation/` (`mouse.py`, `keyboard.py`,
`browser_fill.py`). Each exposes deterministic return objects so you can stub
logic today and wire real packages (`pyautogui`, `pynput`, `osascript`, etc.)
without changing call sites. Import them from future Django views or Celery
workers to orchestrate desktop actions.

## Bundling Python

Populate `python/` with a relocatable interpreter (see `python/README.md`).
`electron-builder.yml` copies this directory into the packaged app so the Django
server can run offline on end-user machines.

## Modifying the Global Shortcut

Edit the accelerator string inside `electron/main.js` → `registerGlobalShortcuts`:
```js
const success = globalShortcut.register("CommandOrControl+'", toggleWindow);
```
Replace with any Electron-supported accelerator and rebuild/restart.

## Packaging Tips

- Sign/notarize the app when distributing externally.
- Update `appId`, `productName`, and icon assets in `electron-builder.yml`.
- Customize login item behavior inside `setAutoLaunch()`.

## Adding New Automation Tasks

1. Implement helper in `backend/automation/` (mouse/keyboard/browser modules or
   new files).
2. Create corresponding Django view or management command that imports the
   helper and exposes an API endpoint.
3. Call the endpoint from the Vue UI via `services/apiClient`.
4. Optionally persist metadata in the `Message` model or a new model.

## Environment Variables

Set these before running `npm run dev`:

- `OPENAI_API_KEY` — Your OpenAI API key for streaming responses (optional; falls
  back to echo mode if unset).
- `OPENAI_MODEL` — Model to use (default: `gpt-4o-mini`).
- `CHAT_HISTORY_LIMIT` — Number of previous messages to include in context
  (default: `6`).
- `PYTHON_PATH` — Path to Python interpreter (auto-set by `package.json` to
  `../python/venv/bin/python` in dev).

Example:
```bash
export OPENAI_API_KEY="sk-..."
export OPENAI_MODEL="gpt-4o"
cd electron && npm run dev
```

## Troubleshooting

- **WebSocket connection fails**: Ensure Django Channels is installed
  (`pip install channels channels-redis`) and `ASGI_APPLICATION` is set in
  `settings.py`. The dev server must run via `python manage.py runserver` (not
  `gunicorn` without ASGI worker).
- **Streaming doesn't work**: Verify `OPENAI_API_KEY` is exported and the
  `openai` + `httpx==0.27.2` packages are installed.
- **Port busy**: Kill stale Django processes (`lsof -ti:8765 | xargs kill -9`)
  or change the port in `main.js`, `run-backend.js`, and `websocketClient.js`.
- Ensure the Python path used in dev (`PYTHON_PATH`) matches your virtualenv.
- Use `npm run dev -- --inspect` to debug Electron.
- Tailwind styles missing? Confirm `postcss.config.js` + `tailwind.config.js` and
  restart Vite.
