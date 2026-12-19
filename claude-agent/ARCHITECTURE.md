# CLAUDE AGENT — Architecture Contract

**Tagline:** Your Next AI.
**Location:** `/data/data/com.termux/files/home/freellmapi/claude-agent/`
**Port:** `4400` (dedicated; bind **loopback only**)
**Rule:** additive only. Never modify or delete anything outside `claude-agent/`.

This file is the single source of truth for BOTH builders (server + client).
Do not deviate from names, ports, or payload shapes without updating this file.

---

## 0. Verified environment facts (already tested — do not re-litigate)

- Node `v24.23.0`, npm `12.2.3`. `node:sqlite` (`DatabaseSync`) works.
- Deps resolve from the repo's existing `node_modules` by Node's upward lookup —
  `claude-agent/` sits inside `/freellmapi/`, so **`npm install` is NOT needed**.
  Available and pre-verified: `express@5.2.1`, `vite@8.2.2`, `react@19.2.6`,
  `react-dom@19.2.6`, `tailwindcss@4.3.0`, `@tailwindcss/vite@4.3.0`,
  `react-markdown@10.1.0`, `remark-gfm@4.0.1`, `highlight.js@11.12.0`,
  `lucide-react@1.16.0`, fonts `@fontsource-variable/geist` + `geist-mono`.
  **Install nothing new.** If something is genuinely missing, report it instead.
- The real CLI binary is **`claude-musl`** (a shell alias `claude` exists but is
  unusable from scripts — it prepends `clear && exec`).
- Non-interactive streaming **works**:
  `claude-musl -p --output-format stream-json --verbose "<prompt>"` → JSONL on stdout.
- Credentials live in **`~/.config/freellmapi/claude.env`**:
  `ANTHROPIC_AUTH_TOKEN` + `ANTHROPIC_BASE_URL="http://127.0.0.1:3001"`.
  Verified: `curl $ANTHROPIC_BASE_URL/v1/models -H "Authorization: Bearer $ANTHROPIC_AUTH_TOKEN"` returns the model list.
- The gateway `GET /v1/models` is OpenAI-shaped: `{object:"list",data:[{id,name,context_window,available,...}]}`.
  Includes pseudo-models `auto` and `fusion`.
- **Authoritative** CLI `slash_commands` (from the `init` event) — the ONLY real ones:
  `copy fts goodsearch tv compact clear goal usage code-review context loop reload-skills
  deep-research design design-sync dataviz update-config verify debug simplify batch
  fewer-permission-prompts doctor claude-api workflow-authoring run run-skill-generator
  plugin-authoring agents auto-mode-setup autocompact color config output-style effort
  fast focus heapdump init mcp model __remote-workflow workflow-launch-exec reload-plugins
  rename security-review insights recap design-consent design-revoke list-agents team-onboarding`
  Native CLI **subcommands**: `doctor install update mcp plugin agents auth auto-mode
  import logs purge rm stop respawn setup-token ultrareview gateway accept-program`.

### Commands the request named that DO NOT EXIST as CLI commands
`/help /cost /exit /feedback /memory /permissions /plan /resume /rewind /status
/terminal-setup /theme /vim`
These MUST be surfaced as tier `app` (we implement them ourselves) or
tier `unavailable` (we say so plainly). **Never render a button that pretends
to run a CLI command that does not exist.** This is a hard requirement.

---

## 1. File ownership (prevents parallel-write collisions)

| Owner | Paths |
|---|---|
| **Server builder** | `claude-agent/server/**`, `claude-agent/package.json` |
| **Client builder** | `claude-agent/client/**` |
| **Architect (me)** | `claude-agent/ARCHITECTURE.md`, `claude-agent/run.sh`, final integration |

NEVER write outside your own column.

---

## 2. Security architecture (non-negotiable)

1. **The gateway token never reaches the browser.** The server reads it and
   attaches it to upstream calls. No endpoint may echo it. `/api/status` reports
   only a boolean `gatewayTokenLoaded`.
2. **No shell, ever.** `child_process.spawn` / `execFile` with an **argv array**
   and `shell: false`. No string interpolation into a command line. No
   user-controlled string may become an argv element except as a *value* of a
   known flag, and only for the allowlisted commands in §5.
3. **Command allowlist.** The client sends `{ commandId, ... }`. The server looks
   `commandId` up in its own frozen table and builds argv itself. Unknown id →
   `400`.
4. **Bind `127.0.0.1` only.** Never `0.0.0.0`.
5. **Prompt text** is passed to the CLI as a single argv element (never via shell),
   with `--` style separation where applicable.
6. Rate-limit `/api/claude/run` and `/api/chat` (simple in-memory token bucket),
   and cap concurrent CLI child processes (max 2, else `429`).
7. `cwd` for spawned CLI is pinned to the project root constant, not user input.
8. Reject `..` in any path/arg. Confine file reads (`/api/memory`) to known roots.

---

## 3. Server

### 3.1 Layout
```
claude-agent/
  package.json          { "name":"claude-agent","private":true,"type":"module",
                          "scripts":{"start":"node server/index.js","dev":"node server/index.js"} }
  run.sh                (architect owns)
  server/
    index.js            express app, listens 127.0.0.1:4400, mounts routes,
                        serves client/dist when present (static + SPA fallback)
    config.js           port, paths, credential loading, constants
    db.js               node:sqlite schema + query helpers
    commands.js         THE allowlist table (tier/argv builders/descriptions)
    routes/
      sessions.js  chat.js  claude.js  system.js  files.js
  data/                 agent.db lives here (gitignored)
  client/               (client builder)
```

### 3.2 `config.js`
- `PORT` from `process.env.PORT ?? 4400`.
- `PROJECT_ROOT` = `/data/data/com.termux/files/home/freellmapi`.
- `CLAUDE_BIN` = `claude-musl` (resolve via PATH; fall back to
  `/data/data/com.termux/files/usr/bin/claude-musl`).
- `loadGateway()`: read `~/.config/freellmapi/claude.env`, parse `export K=V`
  lines (`ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL`). Env vars win over the
  file. Also accept `FREELLMAPI_API_KEY`. Cache result. Export
  `gatewayToken()`, `gatewayBase()` (default `http://127.0.0.1:3001`),
  `gatewayTokenLoaded()`. **Never log the token.**
- `CLAUDE_ENV` = the parsed gateway vars, handed to spawned children so the CLI
  talks to the local gateway.

### 3.3 `db.js` — `node:sqlite` `DatabaseSync` at `data/agent.db`
```sql
CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL DEFAULT 'New chat',
  model TEXT, system_prompt TEXT,
  parent_id INTEGER,           -- conversation branching
  branched_from_message INTEGER,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL,          -- user | assistant | system
  content TEXT NOT NULL DEFAULT '',
  reasoning TEXT,
  meta TEXT,                   -- JSON: {platform,model,latencyMs,tokens,...}
  is_error INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings ( key TEXT PRIMARY KEY, value TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS command_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, session_id INTEGER,
  command_id TEXT NOT NULL, tier TEXT NOT NULL,
  status TEXT NOT NULL, output TEXT, cost_usd REAL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id, id);
```
Enable `PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;`.
Exports: `db`, `listSessions()`, `createSession()`, `getSession(id)`,
`updateSession(id,patch)`, `deleteSession(id)`, `branchSession(id,messageId)`,
`listMessages(sessionId)`, `addMessage(...)`, `setMessages(...)`,
`searchMessages(q)`, `getSetting(k)`, `setSetting(k,v)`, `recordCommandRun(...)`.

### 3.4 Endpoints

All JSON unless noted. Errors: `{ error: { message, type } }` + correct status.

**System**
- `GET /api/health` → `{status:"ok",version,uptimeS,cliAvailable:boolean,gatewayTokenLoaded:boolean}`
- `GET /api/status` → `{ gateway:{baseUrl,reachable,tokenLoaded}, cli:{available,version,path},
  model:{current}, session:{count}, usage:{totalInputTokens,totalOutputTokens,totalCostUsd,requests},
  context:{contextWindow,maxOutputTokens,estimatedTokensUsed} }`
  - `usage` summed from `command_runs` + message meta. `contextWindow` from the
    model catalog for the selected model. `estimatedTokensUsed` = chars/4 of the
    active session. Reachability = `GET /v1/models` with a 2s timeout.
- `GET /api/models` → passthrough-normalized `{ data:[{id,name,contextWindow,available}] }`
- `GET /api/commands` → the §5 table, **including tier and description** (drives
  autocomplete + the three-way UI distinction).
- `GET /api/memory` → `{ claudeMd:string|null, memoryIndex:string|null, agents:[{name}],
  commands:[{name}] }` — reads `PROJECT_ROOT/CLAUDE.md`, `~/.claude/CLAUDE.md`,
  `~/.claude/projects/.../memory/MEMORY.md`, `~/.claude/agents/*.md` (names only),
  `~/.claude/commands/*.md` (names only). Read-only, path-confined, size-capped.

**Sessions** (CRUD + org)
- `GET /api/sessions` → `[{id,title,model,createdAt,updatedAt,messageCount,preview}]`
- `POST /api/sessions` `{title?,model?,systemPrompt?}` → session
- `GET /api/sessions/:id` → `{...session, messages:[...]}`
- `PUT /api/sessions/:id` `{title?,model?,systemPrompt?,archived?}` → session
- `DELETE /api/sessions/:id` → `{ok:true}`
- `POST /api/sessions/:id/messages` `{role,content,reasoning?,meta?,isError?}` → message
- `PUT /api/sessions/:id/messages` `{messages:[...]}` → replace (used on edit/regenerate)
- `DELETE /api/sessions/:id/messages/:messageId` → truncate from there (edit/regenerate)
- `POST /api/sessions/:id/branch` `{messageId}` → new session copy up to messageId
- `GET /api/search?q=` → `[{sessionId,title,messageId,snippet,createdAt}]`
- `GET /api/sessions/:id/export` → `{version:1,exportedAt,session:{...},messages:[...]}`
- `POST /api/sessions/import` (body = that shape) → new session

**Chat (streaming, SSE)**
- `POST /api/chat`
  `{ sessionId?, messages:[{role,content,images?}], model?, systemPrompt?,
     temperature?, topP?, maxTokens?, webSearch? }`
  → `Content-Type: text/event-stream`. Frames (each `data: <json>\n\n`):
  - `{"type":"meta","model":"...","platform":"..."}` (from `X-Routed-Via`)
  - `{"type":"reasoning","text":"..."}`
  - `{"type":"delta","text":"..."}`
  - `{"type":"error","message":"..."}`
  - `{"type":"done","latencyMs":N,"usage":{...}}`
  Implementation: `fetch(gatewayBase + "/v1/chat/completions")` with
  `Authorization: Bearer <token>`, `stream:true`, parse SSE lines, re-emit
  normalized frames. Handle client disconnect → abort upstream.
  Non-2xx upstream → single `error` frame + `done`. Never leak the token.

**Claude CLI bridge (streaming, SSE)**
- `POST /api/claude/run` `{ commandId, sessionId?, args?:{...}, prompt? }`
  → SSE frames:
  - `{"type":"system","data":{model,permissionMode,slashCommands,tools,version}}` (from `init`)
  - `{"type":"text","text":"..."}` (assistant text deltas — see §3.5)
  - `{"type":"thinking","text":"..."}`
  - `{"type":"tool","name":"...","input":{...}}`
  - `{"type":"result","text":"...","costUsd":N,"usage":{...},"isError":bool}`
  - `{"type":"error","message":"..."}` / `{"type":"done"}`
  Spawn with `shell:false`, argv from `commands.js`, `env:{...process.env,...CLAUDE_ENV}`,
  `cwd: PROJECT_ROOT`. Kill child on client disconnect (`SIGTERM`, then `SIGKILL` after 3s).
  Record a `command_runs` row.
- `GET /api/claude/native?cmd=doctor` → runs a read-only native subcommand,
  returns buffered `{stdout,stderr,code}` (safe subset only: `doctor`, `--version`).

### 3.5 `-p` stream-json event → SSE mapping  ✅ VERIFIED
`claude-musl -p --output-format stream-json --verbose --include-partial-messages "<prompt>"`
emits JSONL. Real 23-line run produced: `system`(3), `stream_event/message_start`,
`stream_event/content_block_start`, `stream_event/content_block_delta`(10),
`assistant`(2), `stream_event/content_block_stop`, `stream_event/message_delta`,
`stream_event/message_stop`, `result`. Exact shapes:

- **Incremental text** (this is the real token stream):
  `{"type":"stream_event","event":{"type":"content_block_delta","index":0,
   "delta":{"type":"text_delta","text":"1\n2"}}}`
  → `{"type":"text"}` from `event.delta.text` when `delta.type==="text_delta"`.
  `delta.type==="thinking_delta"` → `{"type":"thinking"}`.
- **`{"type":"assistant","message":{content:[...],usage,model}}`** — a *snapshot*
  of the same content the deltas already delivered.
- **`{"type":"system","subtype":"init",…}`** → `system` frame `{model,
  permissionMode,slashCommands,tools,claudeCodeVersion}` (authoritative command list).
- **Usage**: `stream_event/message_delta` → `event.usage.{input_tokens,output_tokens}`;
  final `{"type":"result"}` → `{result,total_cost_usd,usage,is_error,num_turns,duration_ms}`
  → `result` frame, then `done`.

**DEDUPE RULE (critical):** with partial messages on you get *both* the deltas and
the complete `assistant` snapshot. Take text ONLY from `stream_event/content_block_delta`
and use the `assistant` frame purely as a fallback when no `stream_event` arrived
at all (so a CLI build that ignores the flag still works). Track per-run
`sawStreamEvents`. Emitting from both duplicates the whole answer.

### 3.5b Gateway `/v1/chat/completions` streaming  ✅ VERIFIED
Headers: `200`, `Content-Type: text/event-stream`, `X-Routed-Via: custom/deepseek-v4.1-flash:free`
(platform = text before FIRST `/`; the model id itself may contain `/` and `:`).
Body is OpenAI SSE `data: {json}`. **Reasoning arrives in a non-OpenAI field and
must not leak into the answer:**
```
{"choices":[{"delta":{"role":"assistant","content":""}}]}
{"choices":[{"delta":{"reasoning_content":"We"}}]}   → {"type":"reasoning"}
{"choices":[{"delta":{"content":"PON"}}]}            → {"type":"delta"}
```
Skip empty-string `content`. Accept `delta.reasoning` as an alias. `finish_reason`
non-null then `data: [DONE]` ends it. Omit `model` entirely when auto-routing
(never send `"model":undefined`). Abort the upstream fetch on client disconnect.

---

## 4. Client

### 4.1 Stack & layout
Vite + React 19 + TypeScript + Tailwind v4, `base:'./'`, dev proxy `/api`→`127.0.0.1:4400`.
```
client/
  index.html            (intro anti-flash: sets data-theme from localStorage pre-paint)
  vite.config.ts        (react(), tailwindcss(), proxy, base)
  tsconfig.json
  src/
    main.tsx  App.tsx  styles.css
    lib/  api.ts sse.ts themes.ts storage.ts commands.ts format.ts
    state/ sessions.tsx settings.tsx toast.tsx
    components/
      intro/BootSequence.tsx
      layout/Sidebar.tsx TopBar.tsx Composer.tsx
      chat/MessageList.tsx Message.tsx Markdown.tsx CodeBlock.tsx CopyBubble.tsx
           ThinkingIndicator.tsx StreamingText.tsx
      commands/CommandPalette.tsx SlashMenu.tsx CommandResult.tsx
      panels/ThemeSelector.tsx SettingsPanel.tsx StatusPanel.tsx HelpPanel.tsx
              ModelPicker.tsx MemoryPanel.tsx
      ui/  (Button, Dialog, Tooltip, Switch, Select, ScrollArea, Toast…)
      Toaster.tsx
```

### 4.2 Design system — `styles.css`
Tailwind v4 `@theme inline` + CSS custom properties on `[data-theme]`.
Dark-first. Tokens (each theme sets ALL of them):

```
--bg-deep      page background        (midnight navy)
--bg-panel     sidebar/panel
--bg-elevated  cards, composer
--glass        rgba tint for glassmorphism
--border-hair  thin luminous border
--border-glow  brighter border on hover/focus
--fg  --fg-muted  --fg-subtle
--accent       electric purple
--accent-2     indigo
--accent-3     deep blue
--grad-1/2/3   the three wave/gradient stops
--ring         focus ring
--success --warning --danger
```

Themes (`data-theme`, persisted to `localStorage['ca.theme']`):
| id | accent family |
|---|---|
| `midnight` (default) | electric purple + indigo |
| `deepblue` | cyan-blue + deep indigo |
| `crimson` | rose/crimson + magenta |
| `emerald` | emerald + teal |
| `mono` | pure grayscale |

Rules: glass = `backdrop-filter: blur(12px)` **sprite/panel level only, never on
scrolling text** (perf). Every animation uses only `transform`/`opacity`/`filter`
on GPU-friendly layers. Thin luminous borders via `1px` + `box-shadow: inset 0 0
0 1px`. Radius scale 8/12/16/24px. Fonts: Geist Variable (UI), Geist Mono (code).

### 4.3 Motion (`--motion-scale`, `prefers-reduced-motion`)
- `lib/motion.ts` exposes `motionEnabled()` + a `useReducedMotion()` hook reading
  BOTH the OS media query and an app setting (`ca.motion`: `full|reduced|off`).
  Reduced/off ⇒ all durations → 0 and the intro short-circuits to the title card.
- Nothing appears abruptly: messages enter with `translateY(8px)+opacity` 220ms
  cubic-bezier(.22,1,.36,1); panels slide 260ms; popovers scale `.96→1`+fade
  160ms; buttons have hover lift (`translateY(-1px)`) and press (`scale .98`).
- **Animation intensity slider** in Settings (50–150%) scales a
  `--motion-duration-scale` CSS var.

### 4.4 Boot sequence (`BootSequence.tsx`) — canvas, ~1.2s, 60fps
1. `0–900ms` — layered sine waveforms: ≥3 polylines with different octaves,
   amplitudes and phases scrolling horizontally + gently vertically, stroked with
   `--grad-1/2/3` (blue→purple→indigo), additive blending, soft glow. Uses
   `requestAnimationFrame`, one canvas, `devicePixelRatio` capped at 2, and
   **stops the RAF loop when done**.
2. `900–1200ms` — waves converge toward the centre line while simultaneously
   fading; "CLAUDE AGENT" fades+scales in with a luminous text-shadow bloom.
3. "Your Next AI." fades in beneath with a slow shimmer.
4. Cross-fade to the app (opacity, 300ms), then unmount the canvas entirely.
- Skippable: any click / key / tap → jump to end. Persist `ca.introSeen`
  (skip intro on later loads) with a **Settings → "Replay introduction"** action
  that clears it and replays. Show only once per session by default.

### 4.5 Chat
- Collapsible sidebar: session list, **search**, new/rename/delete/switch,
  relative timestamps, active highlight, archive.
- Transcript: user bubbles right (accent gradient), assistant full-width plain.
  Markdown via `react-markdown` + `remark-gfm`: headings, lists, tables,
  blockquotes, links, inline code, **syntax-highlighted code blocks**, and LaTeX
  rendered as styled fallback when no KaTeX dep is present (do NOT install KaTeX —
  detect `$…$`/`$$…$$` and render with a serif math style; note it in the README).
- **Streaming**: `lib/sse.ts` parses `text/event-stream` robustly (buffers partial
  lines). Text appends via `requestAnimationFrame` batching — never one React
  render per token.
- **StreamingText wave**: as the answer appears, run ONE sweep of a blue→purple
  gradient across the newly-arrived text (background-clip:text with an animated
  gradient position) that settles into the normal colour. Must not hurt
  legibility or run during long streams beyond the sweep — implement as a
  one-shot overlay mask that ends; respect reduced motion.
- **ThinkingIndicator**: while waiting for the first token, cycle phrases with a
  cross-fade + shimmer: "Cognitating…", "Thinking deeply…", "Analyzing context…",
  "Formulating response…", "Preparing output…". Rotate every ~1.6s, animate a
  small waveform/equaliser glyph. It must dissolve smoothly into the first token.
- Actions per message: copy, copy code block, edit-and-resend (user),
  regenerate (assistant), branch, stop generation, retry failed.
- Auto-scroll follows the stream only while parked at the bottom.

### 4.6 Copy affordances (`CopyBubble.tsx`, `CodeBlock.tsx`)
- Floating glass bubble with thin luminous border, `backdrop-filter`, hover lift,
  `navigator.clipboard.writeText` with a `document.execCommand` fallback,
  checkmark + "Copied" success state for 1.4s, toast confirmation.
- Code blocks: rounded container, **language label**, syntax highlighting via
  `highlight.js` (already a dep — register a small language subset to keep the
  bundle lean), line-wrap toggle, and a copy button.

### 4.7 Commands UI
- Typing `/` at the start of the composer opens `SlashMenu`: filtered list,
  **arrow-key navigation** (Up/Down), **Enter/Tab to select**, Esc to dismiss,
  mouse hover, grouped by tier with a tier badge.
- Tier badges are visually distinct and honest:
  - `native` — "Claude Code" (runs the real CLI)
  - `app` — "App" (implemented locally by this app)
  - `unavailable` — greyed, non-selectable, tooltip explains it isn't a real CLI
    command; selecting it shows an explanatory card rather than pretending.
- `CommandPalette` (⌘K/Ctrl-K): fuzzy search over commands + sessions + actions.
- `CommandResult.tsx` renders `result`/`text`/`tool` frames in a styled result card.

### 4.8 Command tiers — the table the client renders (`GET /api/commands`)
**native (real CLI, invoked through `claude-musl`)**
`compact clear config doctor init mcp model usage context agents rename output-style
effort fast autocompact color goal recap insights security-review code-review debug
verify simplify batch loop deep-research run update-config plugin-authoring
fewer-permission-prompts reload-skills reload-plugins workflow-authoring
run-skill-generator list-agents design dataviz design-sync fts copy goodsearch tv`
+ native subcommands: `doctor install update mcp plugin agents auth import logs
purge respawn setup-token ultrareview gateway accept-program`
argv rules (server builds these; `$(prompt)` = raw prompt as ONE argv element):
- bare slash command → `["-p","--output-format","stream-json","--verbose","/<name>"]`
- `compact` → `["-p","--output-format","stream-json","--verbose","/compact"]`
- `doctor` → subcommand `["doctor"]` (buffered, read-only)
- `model` → `["-p","--output-format","stream-json","--verbose","--model",<value>,"/model"]`
  where `<value>` is validated against `^[A-Za-z0-9._:/-]{1,80}$`
- `init` → `["-p","--output-format","stream-json","--verbose","/init"]` (cwd pinned)
- anything else → the bare-slash form.

**app (implemented by THIS app, clearly labelled)**
| id | behaviour |
|---|---|
| `help` | searchable command reference panel (all tiers, honest labels) |
| `status` | `StatusPanel` from `GET /api/status` — provider, model, connection, tokens, session |
| `theme` | `ThemeSelector` — 5 themes, persisted, instant live preview |
| `clear` | visually clear the active chat **without deleting** the stored session; astersk: offers "clear view" vs "new chat" |
| `compact`* | local context compaction: summarize older turns via the gateway, keep full history stored, note what was folded |
| `memory` | `MemoryPanel` from `GET /api/memory` (CLAUDE.md, memory index, agents, commands) — read-only |
| `cost` | local usage/cost summary from `GET /api/status` |
| `model` | `ModelPicker` from `GET /api/models` (gateway model ids) |
| `plan` | planning mode: toggles a read-only planning system prompt + a distinct "PLAN" badge; execution requires an explicit toggle off |
| `permissions` | read-only view of the CLI's configured permission mode + the app's own safety rules |
| `export` / `import` | conversation export/import via §3.4 |
| `settings` | opens the settings panel |
| `replay-intro` | replays the boot sequence |
> `compact` is listed `native`; the app nudges to its own implementation when the
> CLI form is unavailable, and **never deletes stored history**.

**unavailable (honest "not a real CLI command")**
`exit feedback resume rewind terminal-setup vim`
Each shows why (e.g. `/resume` and `/rewind` are interactive-TUI-only and have no
`-p` equivalent; `/vim` is a terminal keybinding mode; `/exit` ends a TUI process
that doesn't exist here) and points at the nearest real alternative
(`/resume` → sidebar session list; `/rewind` → edit/regenerate + branch).

### 4.9 Settings
Theme, font family & text size, animation intensity, reduced-motion,
rate the intro replay, API base URL override, temperature/top-p/max-tokens
defaults, streaming toggle, keyboard-shortcut reference, export/import all data.
All persisted in `localStorage` (`ca.*`) and mirrored server-side via
`PUT /api/settings` where it matters.

### 4.10 Keyboard shortcuts
`⌘/Ctrl-K` palette · `⌘/Ctrl-B` sidebar · `⌘/Ctrl-N` new chat · `⌘/Ctrl-/` shortcut
sheet · `Enter` send · `Shift+Enter` newline · `Esc` stop/dismiss · `↑/↓`+`Enter`
slash menu · `⌘/Ctrl-Shift-C` copy last answer.

### 4.11 Responsive
≥1280: sidebar + chat + rail. 768–1280: sidebar collapsible. <768: sidebar is an
overlay drawer, rail becomes a sheet, composer stays pinned above the keyboard,
`dvh` units, safe-area insets, ≥44px touch targets.

### 4.12 Performance
Lazy-load panels (`React.lazy`), memoize message rows (`React.memo` keyed by id),
rAF-batched streaming, no per-token state churn, cancel RAF/intervals/listeners on
unmount, cap canvas DPR at 2, code-split highlight.js languages, no blur on
scrolling text. Target 60fps.

---

## 5. `run.sh` (architect owns)
Builds the client (`vite build`) if `client/dist` is missing/stale, then starts
the server on `127.0.0.1:4400`. Prints the URL. Trap SIGINT for a clean exit.

## 6. Definition of done
Server boots; `/api/health` ok; gateway reachable and token loaded; `/api/models`
lists gateway models; chat streams token-by-token; sessions persist across restart;
the CLI bridge streams a real `/usage`-style result; every command row is correctly
tiered; the intro plays and replays; themes persist; `pnpm`-free (no new installs);
loopback-only bind; token never exposed to the browser.
