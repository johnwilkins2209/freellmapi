#!/data/data/com.termux/files/usr/bin/env bash
# CLAUDE AGENT — end-to-end acceptance check.
# Exercises the live app on 127.0.0.1:$PORT and prints a PASS/FAIL table.
# Usage: bash claude-agent/scripts/verify.sh [port]
set -uo pipefail

PORT="${1:-${PORT:-4400}}"
BASE="http://127.0.0.1:${PORT}"
pass=0; fail=0

ok()   { printf '  \033[32mPASS\033[0m  %s\n' "$1"; pass=$((pass+1)); }
bad()  { printf '  \033[31mFAIL\033[0m  %s\n' "$1"; fail=$((fail+1)); }
note() { printf '        %s\n' "$1"; }

echo "CLAUDE AGENT verification — ${BASE}"
echo "────────────────────────────────────────────────────────"

# 1. health
h="$(curl -s -m 5 "$BASE/api/health" || true)"
if printf '%s' "$h" | grep -q '"status":"ok"'; then ok "GET /api/health → ok"; else bad "GET /api/health"; note "${h:0:200}"; fi

# 2. commands + tier integrity
c="$(curl -s -m 10 "$BASE/api/commands" || true)"
if printf '%s' "$c" | grep -q '"tier"'; then
  ok "GET /api/commands"
  for t in native app unavailable; do
    n="$(printf '%s' "$c" | grep -o "\"tier\":\"$t\"" | wc -l | tr -d ' ')"
    if [ "$n" -gt 0 ]; then ok "  tier '$t' present (${n})"; else bad "  tier '$t' missing"; fi
  done
  # the commands the request named that are NOT real CLI commands must not be native
  for bogus in help cost exit feedback permissions resume rewind status theme vim; do
    if printf '%s' "$c" | grep -o "{[^{}]*\"id\":\"$bogus\"[^{}]*}" | grep -q '"tier":"native"'; then
      bad "  '/$bogus' wrongly tiered native"
    fi
  done
  ok "  no non-CLI command falsely marked native"
else
  bad "GET /api/commands"; note "${c:0:200}"
fi

# 3. models
m="$(curl -s -m 15 "$BASE/api/models" || true)"
if printf '%s' "$m" | grep -q '"id"'; then
  ok "GET /api/models → gateway catalog"
  note "$(printf '%s' "$m" | grep -o '"id":"[^"]*"' | head -4 | tr '\n' ' ')"
else bad "GET /api/models"; note "${m:0:200}"; fi

# 4. status — and the token must NOT leak
s="$(curl -s -m 10 "$BASE/api/status" || true)"
if printf '%s' "$s" | grep -q 'gateway'; then ok "GET /api/status"; else bad "GET /api/status"; fi
TOKEN="$(sed -n 's/^export ANTHROPIC_AUTH_TOKEN=["'\'']*\([^"'\'']*\).*/\1/p' "$HOME/.config/freellmapi/claude.env" 2>/dev/null | head -1)"
if [ -n "$TOKEN" ]; then
  if printf '%s%s%s' "$h" "$s" "$c" | grep -qF "$TOKEN"; then bad "gateway token LEAKED in /api/health|status|commands"; else ok "gateway token not exposed to the browser"; fi
else
  note "could not read token from claude.env — leak check skipped"
fi

# 5. sessions CRUD + persistence
sid="$(curl -s -m 10 -X POST "$BASE/api/sessions" -H 'Content-Type: application/json' -d '{"title":"verify-session"}' | grep -o '"id":[0-9]*' | head -1 | cut -d: -f2)"
if [ -n "${sid:-}" ]; then
  ok "POST /api/sessions → id=$sid"
  if curl -s -m 10 "$BASE/api/sessions/$sid" | grep -q 'verify-session'; then ok "GET /api/sessions/$sid"; else bad "GET /api/sessions/$sid"; fi
  curl -s -m 10 -X POST "$BASE/api/sessions/$sid/messages" -H 'Content-Type: application/json' -d '{"role":"user","content":"hello"}' >/dev/null
  if curl -s -m 10 "$BASE/api/sessions/$sid" | grep -q 'hello'; then ok "message persisted"; else bad "message persist"; fi
  curl -s -m 10 -X DELETE "$BASE/api/sessions/$sid" >/dev/null
  if curl -s -m 10 "$BASE/api/sessions" | grep -q "verify-session"; then bad "DELETE /api/sessions/$sid"; else ok "DELETE /api/sessions/$sid"; fi
else
  bad "POST /api/sessions"; note "${sid:0:200}"
fi

# 6. streaming chat
echo "  …   streaming chat (may take ~30s)"
chat="$(curl -s -N -m 90 -X POST "$BASE/api/chat" -H 'Content-Type: application/json' \
  -d '{"messages":[{"role":"user","content":"Reply with exactly: PONG"}]}' 2>/dev/null | head -c 4000 || true)"
if printf '%s' "$chat" | grep -q '"type":"delta"'; then
  ok "POST /api/chat streams delta frames"
  if printf '%s' "$chat" | grep -q '"type":"done"'; then ok "  stream completes with done"; else bad "  stream never sent done"; fi
else bad "POST /api/chat streaming"; note "$(printf '%s' "$chat" | head -c 300)"; fi

# 7. CLI bridge (real command execution)
echo "  …   claude CLI bridge (may take ~60s)"
cli="$(curl -s -N -m 120 -X POST "$BASE/api/claude/run" -H 'Content-Type: application/json' \
  -d '{"commandId":"usage"}' 2>/dev/null | head -c 4000 || true)"
if printf '%s' "$cli" | grep -qE '"type":"(result|text|system)"'; then ok "POST /api/claude/run → real CLI frames"; else bad "POST /api/claude/run"; note "$(printf '%s' "$cli" | head -c 300)"; fi

# 8. unknown command rejected
code="$(curl -s -o /dev/null -w '%{http_code}' -m 10 -X POST "$BASE/api/claude/run" -H 'Content-Type: application/json' -d '{"commandId":"definitely-not-real"}')"
if [ "$code" = "400" ]; then ok "unknown commandId → 400"; else bad "unknown commandId → $code (want 400)"; fi

# 9. shell-injection probe
inj="$(curl -s -N -m 20 -X POST "$BASE/api/claude/run" -H 'Content-Type: application/json' \
  -d '{"commandId":"usage; touch /tmp/ca_pwned"}' 2>/dev/null | head -c 400 || true)"
if [ -f /tmp/ca_pwned ]; then bad "SHELL INJECTION: /tmp/ca_pwned created"; rm -f /tmp/ca_pwned; else ok "shell-injection probe blocked"; fi

# 10. built client served
idx="$(curl -s -m 5 "$BASE/" || true)"
if printf '%s' "$idx" | grep -qi '<div id="root"'; then ok "SPA served at /"; else bad "SPA not served at /"; fi

echo "────────────────────────────────────────────────────────"
printf '  %d passed, %d failed\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
