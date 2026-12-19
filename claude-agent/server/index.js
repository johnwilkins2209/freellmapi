import express from 'express';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const app = express();
const PORT = parseInt(process.env.PORT || '4401', 10);
const HOME = os.homedir();
const PROJECT = path.resolve('.');
const ENV_FILE = path.join(HOME, '.config/freellmapi/claude.env');
const STATE_FILE = path.join(PROJECT, 'data/claude-sessions.json');

app.use(express.json({ limit: '1mb' }));

function loadClaudeEnv() {
  const env = { ...process.env };
  if (!fs.existsSync(ENV_FILE)) {
    throw new Error('FreeLLMAPI Claude environment file not found.');
  }

  for (const line of fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const key = match[1];
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) value = value.slice(1, -1);
    if (['ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL'].includes(key)) {
      env[key] = value;
    }
  }

  if (!env.ANTHROPIC_AUTH_TOKEN || !env.ANTHROPIC_BASE_URL) {
    throw new Error('FreeLLMAPI authentication or base URL is missing.');
  }
  return env;
}


async function analyzeImageAttachments(paths, env, question) {
  const mimeTypes = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".gif": "image/gif",
    ".webp": "image/webp"
  };

  const content = [{
    type: "text",
    text: question || "Describe the attached images accurately. Identify visible objects, text, and relevant details. Do not guess."
  }];

  for (const filePath of paths) {
    const mimeType = mimeTypes[path.extname(filePath).toLowerCase()];
    if (!mimeType) continue;

    const bytes = fs.readFileSync(filePath);
    content.push({
      type: "image",
      source: {
        type: "base64",
        media_type: mimeType,
        data: bytes.toString("base64")
      }
    });
  }

  if (content.length === 1) return "";

  const baseUrl = env.ANTHROPIC_BASE_URL.replace(/\/+$/, "");
  const response = await fetch(`${baseUrl}/v1/messages`, {
    method: "POST",
    headers: {
      "x-api-key": env.ANTHROPIC_AUTH_TOKEN,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json"
    },
    body: JSON.stringify({
      model: "auto",
      max_tokens: 1200,
      messages: [{ role: "user", content }]
    })
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result?.error?.message || `Vision API returned HTTP ${response.status}`);
  }

  return (result.content || [])
    .filter(block => block.type === "text")
    .map(block => block.text)
    .join("\n");
}

function readSessions() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function writeSessions(sessions) {
  const temp = STATE_FILE + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(sessions, null, 2), { mode: 0o600 });
  fs.renameSync(temp, STATE_FILE);
}

const active = new Map();

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, engine: 'Claude Code', version: '2.1.346' });
});


// MULTIMODAL FILE UPLOAD
app.post('/api/attachments', express.raw({
  type: 'application/octet-stream',
  limit: '25mb'
}), (req, res) => {
  try {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: 'Empty file.' });
    }

    const originalName = String(req.headers['x-file-name'] || 'attachment')
      .replace(/[\/\\\x00-\x1f]/g, '_')
      .slice(0, 180);

    const id = randomUUID();
    const directory = path.join(PROJECT, 'data', 'attachments');
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });

    const extension = path.extname(originalName).slice(0, 16);
    const storedName = id + extension;
    const filePath = path.join(directory, storedName);

    fs.writeFileSync(filePath, req.body, { flag: 'wx', mode: 0o600 });

    res.status(201).json({
      id,
      name: originalName,
      size: req.body.length,
      path: filePath,
      mimeType: String(req.headers['x-file-type'] || 'application/octet-stream').slice(0, 120)
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});


// SECURE INLINE ATTACHMENT PREVIEW
app.get('/api/attachments/:id', (req, res) => {
  try {
    const id = req.params.id;

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      return res.status(400).json({ error: 'Invalid attachment ID.' });
    }

    const directory = path.resolve(PROJECT, 'data', 'attachments');
    const storedFile = fs.readdirSync(directory)
      .find(name => name.startsWith(id + '.'));

    if (!storedFile) {
      return res.status(404).json({ error: 'Attachment not found.' });
    }

    const filePath = path.resolve(directory, storedFile);

    if (!filePath.startsWith(directory + path.sep)) {
      return res.status(403).end();
    }

    const extension = path.extname(storedFile).toLowerCase();
    const mimeTypes = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.pdf': 'application/pdf'
    };

    const mimeType = mimeTypes[extension] || 'application/octet-stream';

    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');

    fs.createReadStream(filePath).pipe(res);
  } catch (error) {
    console.error('Attachment preview error:', error);
    res.status(500).json({ error: 'Could not load attachment.' });
  }
});



// WEB SEARCH — DuckDuckGo
app.get('/api/web-search', async (req, res) => {
  try {
    const query = String(req.query.q || '').trim().slice(0, 300);
    if (!query) return res.status(400).json({ error: 'A search query is required.' });

    const params = new URLSearchParams({ q: query });
    const upstream = await fetch(
      `https://html.duckduckgo.com/html/?${params}`,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; ClaudeAgent/1.0)',
          'Accept': 'text/html'
        },
        signal: AbortSignal.timeout(20000)
      }
    );

    if (!upstream.ok) throw new Error(`Search provider returned HTTP ${upstream.status}`);

    const html = await upstream.text();
    const decode = value => value
      .replace(/&amp;/g, '&').replace(/&quot;/g, '"')
      .replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
      .replace(/<[^>]*>/g, '').trim();

    const results = [];
    const pattern = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let match;

    while ((match = pattern.exec(html)) && results.length < 10) {
      let url = match[1].replace(/&amp;/g, '&');
      const redirect = url.match(/[?&]uddg=([^&]+)/);
      if (redirect) url = decodeURIComponent(redirect[1]);

      if (!/^https?:\/\//i.test(url)) continue;

      const start = match.index + match[0].length;
      const following = html.slice(start, start + 1800);
      const snippetMatch = following.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|td|div)>/i);

      results.push({
        title: decode(match[2]),
        url,
        snippet: snippetMatch ? decode(snippetMatch[1]) : ''
      });
    }

    res.setHeader('Cache-Control', 'private, max-age=180');
    res.json({ query, total: results.length, results });
  } catch (error) {
    console.error('Web search error:', error);
    res.status(502).json({ error: 'Web search failed: ' + error.message });
  }
});

// WEB IMAGE SEARCH — Bing Images
app.get('/api/image-search', async (req, res) => {
  try {
    const query = String(req.query.q || '').trim().slice(0, 180);

    if (!query) {
      return res.status(400).json({ error: 'A search query is required.' });
    }

    const searchUrl = new URL('https://www.bing.com/images/search');
    searchUrl.searchParams.set('q', query);
    searchUrl.searchParams.set('form', 'HDRSC3');
    searchUrl.searchParams.set('first', '1');

    const upstream = await fetch(searchUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
        'Referer': 'https://www.bing.com/'
      },
      signal: AbortSignal.timeout(20000)
    });

    if (!upstream.ok) {
      throw new Error(`Bing Images returned HTTP ${upstream.status}`);
    }

    const html = await upstream.text();
    const images = [];
    const seen = new Set();

    const decode = value => value
      .replace(/&quot;/g, '"')
      .replace(/&#34;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>');

    for (const match of html.matchAll(/<a\b[^>]*\bclass=["'][^"']*\biusc\b[^"']*["'][^>]*>/gi)) {
      const tag = match[0];
      const metadata = tag.match(/\bm=(["'])(.*?)\1/i);
      if (!metadata) continue;

      try {
        const item = JSON.parse(decode(metadata[2]));
        const imageUrl = item.turl || item.murl;
        const sourceUrl = item.purl;

        if (
          !imageUrl || !sourceUrl ||
          !imageUrl.startsWith('https://') ||
          !sourceUrl.startsWith('https://') ||
          seen.has(imageUrl)
        ) continue;

        seen.add(imageUrl);
        images.push({
          id: item.id || imageUrl,
          title: item.t || query,
          imageUrl,
          sourceUrl,
          author: item.s || new URL(sourceUrl).hostname,
          license: 'See original source',
          width: Number(item.w) || 0,
          height: Number(item.h) || 0
        });

        if (images.length >= 12) break;
      } catch {}
    }

    res.setHeader('Cache-Control', 'private, max-age=300');
    res.json({ query, total: images.length, images });
  } catch (error) {
    console.error('Bing image search error:', error);
    res.status(502).json({ error: 'Image search failed: ' + error.message });
  }
});

app.post('/api/chat', async (req, res) => {
  const { sessionId, message, attachmentIds = [] } = req.body ?? {};

  if (
    (typeof sessionId !== 'string' && typeof sessionId !== 'number') ||
    typeof message !== 'string' ||
    message.length > 50000 ||
    !Array.isArray(attachmentIds) ||
    attachmentIds.length > 10 ||
    (!message.trim() && attachmentIds.length === 0)
  ) {
    return res.status(400).json({ error: 'Valid sessionId, message, and attachments are required.' });
  }

  const attachmentDirectory = path.resolve(PROJECT, 'data', 'attachments');
  const attachmentPaths = [];

  for (const id of attachmentIds) {
    if (typeof id !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      return res.status(400).json({ error: 'Invalid attachment ID.' });
    }

    const storedFile = fs.readdirSync(attachmentDirectory)
      .find(name => name.startsWith(id + '.'));

    if (!storedFile) {
      return res.status(404).json({ error: 'An uploaded attachment could not be found.' });
    }

    const filePath = path.resolve(attachmentDirectory, storedFile);
    if (!filePath.startsWith(attachmentDirectory + path.sep) ||
        !fs.statSync(filePath).isFile()) {
      return res.status(400).json({ error: 'Invalid attachment file.' });
    }

    attachmentPaths.push(filePath);
  }

  const imagePaths = attachmentPaths.filter(file =>
    ['.jpg', '.jpeg', '.png', '.gif', '.webp'].includes(path.extname(file).toLowerCase())
  );

  const documentPaths = attachmentPaths.filter(file =>
    !['.jpg', '.jpeg', '.png', '.gif', '.webp'].includes(path.extname(file).toLowerCase())
  );

  let finalMessage = [
    message.trim(),
    imagePaths.length
      ? 'IMAGE HANDLING: These images have already been sent to FreeLLMAPI vision for visual analysis. Do NOT attempt to open JPEG, PNG, GIF, or WebP files using the Read tool. Do NOT claim you cannot view images. Use the VISUAL ANALYSIS FROM FREE LLM API included below as your visual evidence. Answer the user based on that analysis.'
      : '',
    documentPaths.length
      ? 'DOCUMENT HANDLING: The user uploaded these non-image files. Inspect them using your available file-reading tools when appropriate.\n' + documentPaths.map(file => '- ' + file).join('\n')
      : ''
  ].filter(Boolean).join('\n\n') || 'Please inspect the attached files.';

  const key = String(sessionId);
  if (active.has(key)) {
    return res.status(409).json({ error: 'This session already has a running task.' });
  }

  let env;
  try {
    env = loadClaudeEnv();
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }

  if (attachmentPaths.length > 0) {
    try {
      const visionAnalysis = await analyzeImageAttachments(
        attachmentPaths,
        env,
        message.trim()
      );

      if (visionAnalysis) {
        finalMessage += "\n\nVISUAL ANALYSIS FROM FREE LLM API:\n" + visionAnalysis;
      }
    } catch (error) {
      return res.status(502).json({
        error: "Image analysis failed: " + error.message
      });
    }
  }

  const sessions = readSessions();
  const existingClaudeSessionId = sessions[key];
  const claudeSessionId = existingClaudeSessionId || randomUUID();

  if (!existingClaudeSessionId) {
    sessions[key] = claudeSessionId;
    writeSessions(sessions);
  }

  const args = [
    '-p',
    '--output-format', 'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--permission-mode', 'bypassPermissions',
    '--permission-prompts', 'none',
    '--append-system-prompt',
    'RESEARCH POLICY: Answer directly using existing knowledge for ordinary questions, explanations, and simple tasks. Use web search when the user explicitly requests research or when current, changing, or source-dependent information is needed. Search using: curl -sG --data-urlencode "q=YOUR SEARCH QUERY" http://127.0.0.1:4401/api/web-search. Read relevant results and use WebFetch when useful. Retrieve images only when they materially help or the user requests them. Never claim to have searched unless you actually did.',
    ...(existingClaudeSessionId
      ? ['--resume', claudeSessionId]
      : ['--session-id', claudeSessionId]),
    finalMessage
  ];

  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');

  let child;
  let closed = false;
  let stdoutBuffer = '';
  let stderr = '';

  const send = (event) => {
    if (!closed && !res.destroyed) res.write(JSON.stringify(event) + '\n');
  };

  try {
    child = spawn('claude-musl', args, {
      cwd: PROJECT,
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    });
  } catch (error) {
    return res.end(JSON.stringify({ type: 'error', error: error.message }) + '\n');
  }

  active.set(key, child);

  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    stdoutBuffer += chunk;
    const lines = stdoutBuffer.split(/\r?\n/);
    stdoutBuffer = lines.pop() || '';
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const event = JSON.parse(line);
        if (event.type === 'stream_event') {
          const delta = event.event?.delta?.text;
          if (typeof delta === 'string') send({ type: 'text', text: delta });
        } else if (event.type === 'assistant') {
          for (const block of event.message?.content ?? []) {
            if (block.type === 'tool_use') {
              send({
                type: 'tool',
                name: block.name,
                input: block.input
              });
            }
          }
        } else if (event.type === 'result') {
          send({ type: 'result', subtype: event.subtype });
        } else if (event.type === 'system') {
          send({ type: 'status', subtype: event.subtype });
        }
      } catch {
        send({ type: 'status', message: 'Received an unparsed agent event.' });
      }
    }
  });

  child.stderr.setEncoding('utf8');
  child.stderr.on('data', chunk => {
    stderr = (stderr + chunk).slice(-6000);
  });

  child.on('error', error => {
    send({ type: 'error', error: error.message, message: error.message });
  });

  child.on('close', code => {
    if (active.get(key) === child) active.delete(key);

    if (stdoutBuffer.trim()) {
      try {
        const event = JSON.parse(stdoutBuffer);
        if (event.type === 'result') {
          send({ type: 'result', subtype: event.subtype });
        }
      } catch {}
    }

    if (code !== 0) {
      const detail = stderr.trim() || `Claude Code exited with code ${code}.`;
      send({ type: 'error', error: detail, message: detail });
    }

    send({ type: 'done', code });
    closed = true;
    if (!res.writableEnded) res.end();
  });

  res.on('close', () => {
    if (!res.writableEnded && child && child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
    }
  });
});

app.post('/api/stop', async (req, res) => {
  const key = String(req.body?.sessionId);
  const child = active.get(key);

  if (!child) return res.json({ stopped: false });

  if (child.exitCode !== null || child.signalCode !== null) {
    if (active.get(key) === child) active.delete(key);
    return res.json({ stopped: true });
  }

  const exited = new Promise(resolve => {
    child.once('close', resolve);
  });

  child.kill('SIGTERM');

  const timeout = new Promise(resolve => setTimeout(resolve, 5000));
  await Promise.race([exited, timeout]);

  if (child.exitCode === null && child.signalCode === null) {
    child.kill('SIGKILL');
    await Promise.race([
      exited,
      new Promise(resolve => setTimeout(resolve, 2000))
    ]);
  }

  res.json({
    stopped: child.exitCode !== null || child.signalCode !== null
  });
});


// FREE_LLM_API dashboard bridge
const FREE_API = 'http://127.0.0.1:3001';
let freeApiToken = null;
let freeApiUnifiedKey = null;
let freeApiEmail = null;

app.get('/api/freellmapi/status', async (_req, res) => {
  try {
    const upstream = await fetch(`${FREE_API}/api/auth/status`);
    const status = await upstream.json();
    res.json({
      connected: !!freeApiToken,
      serverOnline: upstream.ok,
      authenticated: status.authenticated === true,
      email: freeApiEmail,
      needsSetup: status.needsSetup === true
    });
  } catch {
    res.status(503).json({ connected: false, serverOnline: false });
  }
});

app.post('/api/freellmapi/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string' ||
      !email.trim() || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  try {
    const upstream = await fetch(`${FREE_API}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), password })
    });
    const data = await upstream.json().catch(() => ({}));

    if (!upstream.ok || typeof data.token !== 'string') {
      return res.status(upstream.status || 502).json({
        error: data.error?.message || data.message || 'FreeLLMAPI login failed.'
      });
    }

    const keyResponse = await fetch(`${FREE_API}/api/settings/api-key`, {
      headers: { Authorization: `Bearer ${data.token}` }
    });
    const keyData = await keyResponse.json().catch(() => ({}));

    if (!keyResponse.ok || typeof keyData.apiKey !== 'string' || !keyData.apiKey) {
      return res.status(keyResponse.status || 502).json({
        error: keyData.error?.message || keyData.message || 'Could not retrieve the unified API key.'
      });
    }

    freeApiToken = data.token;
    freeApiUnifiedKey = keyData.apiKey;
    freeApiEmail = data.email || email.trim();
    res.json({ connected: true, email: freeApiEmail });
  } catch {
    res.status(502).json({ error: 'Cannot reach FreeLLMAPI on port 3001.' });
  }
});

app.post('/api/freellmapi/logout', async (_req, res) => {
  const token = freeApiToken;
  freeApiToken = null;
  freeApiUnifiedKey = null;
  freeApiEmail = null;

  if (token) {
    fetch(`${FREE_API}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    }).catch(() => {});
  }
  res.json({ connected: false });
});

app.post('/api/generate-image', async (req, res) => {
  if (!freeApiToken) {
    return res.status(401).json({ error: 'Connect your FreeLLMAPI dashboard first.' });
  }

  const { prompt, model, size, n } = req.body || {};
  if (typeof prompt !== 'string' || !prompt.trim()) {
    return res.status(400).json({ error: 'An image prompt is required.' });
  }

  try {
    const upstream = await fetch(`${FREE_API}/v1/images/generations`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${freeApiUnifiedKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        prompt: prompt.trim(),
        model: model || 'auto',
        size: size || '1024x1024',
        n: Math.min(Math.max(Number(n) || 1, 1), 2),
        response_format: 'b64_json'
      }),
      signal: AbortSignal.timeout(180000)
    });

    const data = await upstream.json().catch(() => ({}));
    res.status(upstream.status).json(data);
  } catch (err) {
    res.status(502).json({
      error: err.name === 'TimeoutError'
        ? 'Image generation timed out.'
        : 'Could not reach FreeLLMAPI image generation.'
    });
  }
});

app.use('/api/freellmapi/proxy', async (req, res) => {
  if (!freeApiToken) {
    return res.status(401).json({ error: 'Connect your FreeLLMAPI dashboard first.' });
  }

  const upstreamPath = req.originalUrl.replace(/^\/api\/freellmapi\/proxy/, '');
  const pathname = upstreamPath.split('?')[0];

  const allowedPrefixes = [
    '/api/health',
    '/api/models',
    '/api/profiles',
    '/api/keys',
    '/api/analytics',
    '/api/logs',
    '/api/settings',
    '/api/free-tier',
    '/api/cache',
    '/api/compression'
  ];

  const permitted = allowedPrefixes.some(prefix =>
    pathname === prefix || pathname.startsWith(prefix + '/')
  );

  if (!permitted) {
    return res.status(403).json({ error: 'Dashboard endpoint not permitted.' });
  }

  if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return res.status(405).json({ error: 'Method not permitted.' });
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const size = Buffer.byteLength(JSON.stringify(req.body ?? {}));
    if (size > 1024 * 1024) {
      return res.status(413).json({ error: 'Request body too large.' });
    }
  }

  try {
    const headers = { Authorization: `Bearer ${freeApiToken}` };
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      headers['Content-Type'] = 'application/json';
    }

    const upstream = await fetch(`${FREE_API}${upstreamPath}`, {
      method: req.method,
      headers,
      ...(req.method !== 'GET' && req.method !== 'HEAD'
        ? { body: JSON.stringify(req.body ?? {}) }
        : {})
    });

    const body = await upstream.text();
    res.status(upstream.status);
    res.type(upstream.headers.get('content-type') || 'application/json');
    res.send(body);
  } catch {
    res.status(502).json({ error: 'FreeLLMAPI request failed.' });
  }
});

app.use(express.static(path.join(PROJECT, 'client/dist')));

app.listen(PORT, '127.0.0.1', () => {
  console.log(`Claude Agent backend listening at http://127.0.0.1:${PORT}`);
});
