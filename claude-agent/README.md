# CLAUDE AGENT

**Your Next AI.**

A premium localhost AI workstation: a midnight-navy, GPU-animated chat UI with a
real Claude Code CLI bridge behind it. Runs on its own dedicated port (`4400`),
talks to your existing FreeLLMAPI gateway, and exposes the commands your
installed Claude Code genuinely supports — labelled honestly.

```
bash claude-agent/run.sh      →  http://127.0.0.1:4400
```

---

## What this is

| Layer | What it does |
|---|---|
| **Boot sequence** | ~1.2s canvas animation: layered blue/purple/indigo sine waveforms converge and reveal **CLAUDE AGENT** / *Your Next AI.* Replayable from Settings. |
| **Chat** | Streaming SSE chat through your FreeLLMAPI gateway. Persistent sessions, search, rename, delete, edit-and-resend, regenerate, stop, retry, branch, export/import. |
| **CLI bridge** | Real execution of your installed Claude Code via `claude-musl -p --output-format stream-json`, streamed to the browser. |
| **Commands** | A three-tier system that tells the truth about what exists (see below). |
| **Design system** | Five themes, glassmorphism, thin luminous borders, motion settings, reduced-motion support. |

## The three command tiers — read this part

The request that produced this app listed a set of Claude Code slash commands.
Inspecting the **actual installed CLI** (its `init` event publishes the
authoritative `slash_commands` array) showed that many of them **do not exist**
as commands. Rather than render buttons that pretend otherwise, every command is
tiered and labelled in the UI:

- **`native` — badge "Claude Code".** Genuinely exists in your CLI and is invoked
  for real through `claude-musl`. E.g. `/usage`, `/compact`, `/clear`, `/config`,
  `/doctor`, `/init`, `/mcp`, `/model`, `/context`, `/agents`, and ~40 more
  (skills such as `/security-review`, `/simplify`, `/code-review`), plus native
  subcommands (`doctor`, `install`, `update`, `mcp`, `plugin`, `agents`, `auth`, …).
- **`app` — badge "App".** Not a CLI command; **this app implements it**. E.g.
  `/help`, `/status`, `/theme`, `/cost`, `/memory`, `/plan`, `/permissions`,
  `/export`, `/import`, `/settings`, `/replay-intro`.
- **`unavailable` — greyed out, non-selectable.** Does not exist and has no
  sensible equivalent, with a plain explanation and the nearest real alternative.
  E.g. `/vim` (a terminal keybinding mode), `/exit` (ends a TUI process that
  isn't running here), `/rewind` and `/resume` (interactive-TUI-only, no `-p`
  equivalent — use edit/regenerate/branch and the sidebar instead).

`/compact` appears in both worlds: the CLI form is real, and the app additionally
offers a local compaction that **never deletes stored history**.

Tier membership is served by `GET /api/commands`, so the UI can never drift from
what the server can actually run.

## Security model

- **The gateway token never reaches the browser.** `claude-agent/server` reads
  `~/.config/freellmapi/claude.env` and attaches the credential upstream.
  `/api/status` reports only `gatewayTokenLoaded: true|false`. No endpoint echoes it.
- **There is no shell.** Every CLI invocation is `spawn(bin, argvArray, {shell:false})`.
  The browser sends a `commandId`; the server looks it up in a frozen table and
  builds the argv itself. Unknown id → `400`. Argument values are regex-validated.
- **Loopback only.** Binds `127.0.0.1:4400`, never `0.0.0.0`.
- Rate-limited inference routes; at most two concurrent CLI child processes.
- Path arguments are confined; `..` is rejected.

This is a single-user local tool. It is not designed to be exposed to a network.

## Installation

Nothing to install. `claude-agent/` lives inside the FreeLLMAPI repo, so Node
resolves every dependency from the existing `node_modules` by upward lookup.
No new packages were added.

## Requirements

- The FreeLLMAPI gateway running (default `http://127.0.0.1:3001`).
- Claude Code installed as `claude-musl` on `PATH`.
- Node ≥ 20 (verified on v24.23.0).

## Layout

```
claude-agent/
  run.sh              build-if-needed + serve
  ARCHITECTURE.md     the binding build contract
  scripts/verify.sh   end-to-end acceptance check
  server/             Express API: sessions, chat SSE, CLI bridge, settings
  client/             Vite + React 19 + Tailwind v4 UI
  data/agent.db       SQLite (created on first boot; gitignored)
```

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | liveness, CLI availability, token-loaded flag |
| GET | `/api/status` | gateway, CLI, model, session and usage summary |
| GET | `/api/models` | live gateway model catalog |
| GET | `/api/commands` | the tiered command table (drives autocomplete) |
| GET | `/api/memory` | read-only CLAUDE.md / memory index / agents / commands |
| — | `/api/sessions…` | full CRUD, messages, search, branch, export/import |
| POST | `/api/chat` | streaming chat (SSE) |
| POST | `/api/claude/run` | streaming Claude Code CLI execution (SSE) |

## Verifying

```
bash claude-agent/scripts/verify.sh
```
Checks the command tiers, that no non-CLI command is falsely marked native, that
the gateway token never leaks to the browser, session persistence, live chat
streaming, real CLI execution, unknown-command rejection, and a shell-injection
probe.

## Notes & limitations

- **LaTeX** renders as a styled serif fallback, not typeset math. KaTeX was
  deliberately not installed (no new dependencies rule). Real typesetting would
  need `katex` + `rehype-katex`.
- `/resume` and `/rewind` cannot be exposed: they are interactive-TUI-only and
  have no non-interactive equivalent.
- Export/import uses a versioned JSON envelope (`{version:1,…}`) so a future
  format change can migrate rather than break.
- The intro follows `prefers-reduced-motion`; with reduced motion it short-circuits
  straight to the title card.
