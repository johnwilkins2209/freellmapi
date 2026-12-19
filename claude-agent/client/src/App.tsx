import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import './App.css'

// ============================================================
// TYPES
// ============================================================

type ImageResult = {
  id: string
  title: string
  imageUrl: string
  sourceUrl: string
  author: string
  license: string
  width: number
  height: number
}

type Message = {
  id: number
  role: 'user' | 'assistant'
  content: string
  attachments?: Attachment[]
  images?: ImageResult[]
  isComplete?: boolean
}

type Session = {
  id: number
  title: string
  messages: Message[]
}

type Attachment = {
  id: string
  name: string
  size: number
  path: string
  mimeType: string
}

function ImageCarousel({ images }: { images: ImageResult[] }) {
  const [selected, setSelected] = useState<ImageResult | null>(null)
  if (!images.length) return null

  return (
    <div className="web-image-section">
      
      <div className="web-image-carousel">
        {images.map(image => (
          <div className="web-image-card" key={image.id}>
            <button type="button" className="web-image-open"
              onClick={() => setSelected(image)}>
              <img src={image.imageUrl} alt={image.title} loading="lazy" />
            </button>
            <div className="web-image-meta">
              <div className="web-image-title">{image.title}</div>
              <small>By {image.author} · {image.license}</small>
              <a href={image.sourceUrl} target="_blank" rel="noreferrer">Original source ↗</a>
            </div>
          </div>
        ))}
      </div>
      {selected && (
        <div className="web-image-lightbox" onClick={() => setSelected(null)}>
          <button className="web-image-close" onClick={() => setSelected(null)}>×</button>
          <div className="web-image-lightbox-content" onClick={e => e.stopPropagation()}>
            <img src={selected.imageUrl} alt={selected.title} />
            <div>{selected.title}</div>
            <a href={selected.sourceUrl} target="_blank" rel="noreferrer">View original ↗</a>
          </div>
        </div>
      )}
    </div>
  )
}

// ============================================================
// UTILITIES
// ============================================================

// Redact sensitive data from display
function redactSensitive(text: string): string {
  return text
    .replace(/(api[_-]?key|token|secret|password|auth[_-]?token|bearer|apikey)\s*[=:]\s*\S+/gi, '$1: [REDACTED]')
    .replace(/\b(sk-[a-zA-Z0-9]{20,})\b/g, '[REDACTED]')
    .replace(/\b(gh[ps]_[a-zA-Z0-9]{20,})\b/g, '[REDACTED]')
    .replace(/\b(AKIA[0-9A-Z]{16})\b/g, '[REDACTED]')
    .replace(/\b(xoxb-[0-9]{10,}-[0-9]{10,}-[a-zA-Z0-9]{24})\b/g, '[REDACTED]')
    .replace(/['"][a-fA-F0-9]{32,}['"]/g, '"[REDACTED]"')
}

// Parse content into steps, code blocks, and text
function parseContentForSteps(content: string): Array<{ type: 'step' | 'text' | 'code'; content: string; language?: string }> {
  const segments: Array<{ type: 'step' | 'text' | 'code'; content: string; language?: string }> = []

  const codeBlockRegex = /```(\w+)?\n([\s\S]*?)```/g
  let lastIndex = 0
  let match

  while ((match = codeBlockRegex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      const textContent = content.slice(lastIndex, match.index)
      if (textContent.trim()) {
        const stepLines = textContent.split('\n').filter(line => line.trim().match(/^\d+\.\s/))
        if (stepLines.length >= 2) {
          segments.push({ type: 'step', content: textContent })
        } else {
          segments.push({ type: 'text', content: textContent })
        }
      }
    }
    segments.push({ type: 'code', content: match[2], language: match[1] || '' })
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < content.length) {
    const textContent = content.slice(lastIndex)
    if (textContent.trim()) {
      const stepLines = textContent.split('\n').filter(line => line.trim().match(/^\d+\.\s/))
      if (stepLines.length >= 2) {
        segments.push({ type: 'step', content: textContent })
      } else {
        segments.push({ type: 'text', content: textContent })
      }
    }
  }

  if (segments.length === 0) {
    segments.push({ type: 'text', content })
  }

  return segments
}

// ============================================================
// COMPONENTS
// ============================================================

// Toast notification for copy feedback
interface ToastProps {
  message: string
  visible: boolean
  onClose: () => void
}

function Toast({ message, visible, onClose }: ToastProps) {
  if (!visible) return null

  return (
    <div className="toast" role="status" aria-live="polite">
      {message}
    </div>
  )
}

// Glass-style bubble component for step-by-step instructions
interface GlassBubbleProps {
  children: React.ReactNode
  isCommand?: boolean
  copyText?: string
  title?: string
}

function GlassBubble({ children, isCommand = false, copyText, title }: GlassBubbleProps) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    const textToCopy = copyText ?? (typeof children === 'string' ? children : '')
    if (!textToCopy) return

    try {
      await navigator.clipboard.writeText(textToCopy)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch (err) {
      console.warn('Copy failed:', err)
    }
  }

  const content = typeof children === 'string' ? (
    <pre className={isCommand ? 'glass-bubble-command' : 'glass-bubble-text'}>{children}</pre>
  ) : (
    <div className="glass-bubble-rich">{children}</div>
  )

  return (
    <div className={`glass-bubble ${isCommand ? 'glass-bubble-command-container' : ''}`}>
      {title && <div className="glass-bubble-title">{title}</div>}
      <div className="glass-bubble-content">{content}</div>
      {copyText && (
        <button
          className="glass-bubble-copy-btn"
          onClick={handleCopy}
          aria-label={copied ? 'Copied' : 'Copy to clipboard'}
          title={copied ? 'Copied!' : 'Copy'}
        >
          {copied ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
          )}
        </button>
      )}
    </div>
  )
}



function LiveClock() {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Singapore',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).formatToParts(now)

  const get = (type: string) => parts.find(p => p.type === type)?.value || '00'
  const hour = Number(get('hour'))
  const minute = Number(get('minute'))
  const second = Number(get('second'))

  const date = new Intl.DateTimeFormat('en-SG', {
    timeZone: 'Asia/Singapore',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(now)

  return (
    <div className="live-clock-panel">
      <div className="clock-face">
        {[...Array(12)].map((_, i) => (
          <span key={i} className="clock-tick" style={{ transform: `rotate(${i * 30}deg) translateY(-39px)` }} />
        ))}
        <span className="clock-hand clock-hour" style={{ transform: `rotate(${hour * 30 + minute * .5}deg)` }} />
        <span className="clock-hand clock-minute" style={{ transform: `rotate(${minute * 6}deg)` }} />
        <span className="clock-hand clock-second" style={{ transform: `rotate(${second * 6}deg)` }} />
        <span className="clock-center" />
      </div>
      <div className="clock-information">
        <div className="clock-status"><span className="clock-live-dot" /> LIVE SYSTEM TIME</div>
        <div className="clock-digital">
          <span>{get('hour')}:{get('minute')}</span>
          <small>{get('second')}</small>
        </div>
        <div className="clock-date">{date}</div>
        <div className="clock-zone">SINGAPORE <span>·</span> UTC+8</div>
      </div>
    </div>
  )
}

// ============================================================
// FREELLMAPI DASHBOARD
// ============================================================


function FreeLLMAPIWorkspace() {
  const [connected, setConnected] = useState(false)
  const [online, setOnline] = useState(false)
  const [email, setEmail] = useState('')
  const [loginEmail, setLoginEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [section, setSection] = useState('overview')
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [method, setMethod] = useState('GET')
  const [endpoint, setEndpoint] = useState('/api/health')
  const [body, setBody] = useState('{}')
  const [playResult, setPlayResult] = useState<any>(null)
  const [playLoading, setPlayLoading] = useState(false)

  const sections = [
    ['overview', 'Overview', '/api/health'],
    ['models', 'Models', '/api/models'],
    ['providers', 'Profiles', '/api/profiles'],
    ['keys', 'API Keys', '/api/keys'],
    ['analytics', 'Analytics', '/api/analytics/summary'],
    ['activity', 'Activity Logs', '/api/logs'],
    ['settings', 'Settings', '/api/settings/version'],
    ['playground', 'API Playground', '']
  ]

  async function checkStatus() {
    try {
      const r = await fetch('/api/freellmapi/status')
      const d = await r.json()
      setOnline(d.serverOnline === true)
      setConnected(d.connected === true)
      setEmail(d.email || '')
    } catch {
      setOnline(false)
    }
  }

  useEffect(() => {
    checkStatus()
    const timer = setInterval(checkStatus, 10000)
    return () => clearInterval(timer)
  }, [])

  async function login(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const r = await fetch('/api/freellmapi/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail, password })
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Login failed')
      setConnected(true)
      setEmail(d.email || loginEmail)
      setPassword('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed')
    } finally {
      setBusy(false)
      checkStatus()
    }
  }

  async function requestApi(path: string, verb = 'GET', payload?: any) {
    const options: RequestInit = { method: verb, headers: {} }
    if (verb !== 'GET') {
      options.headers = { 'Content-Type': 'application/json' }
      options.body = JSON.stringify(payload ?? {})
    }
    const r = await fetch('/api/freellmapi/proxy' + path, options)
    const text = await r.text()
    let result: any
    try { result = JSON.parse(text) } catch { result = text }
    if (!r.ok) {
      const message = typeof result === 'object'
        ? result.error?.message || result.error || result.message
        : result
      throw new Error(String(message || `HTTP ${r.status}`))
    }
    return result
  }

  async function loadSection(name = section) {
    const item = sections.find(x => x[0] === name)
    if (!connected || !item || !item[2]) return
    setLoading(true)
    setError('')
    try {
      const result = await requestApi(item[2])
      setData(result)
      setEndpoint(item[2])
    } catch (err) {
      setData(null)
      setError(err instanceof Error ? err.message : 'Unable to load data')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (connected && section !== 'playground') loadSection(section)
  }, [connected, section])

  async function logout() {
    await fetch('/api/freellmapi/logout', { method: 'POST' }).catch(() => {})
    setConnected(false)
    setData(null)
    setEmail('')
    setPlayResult(null)
    checkStatus()
  }

  async function runPlayground(e: React.FormEvent) {
    e.preventDefault()
    setPlayLoading(true)
    setPlayResult(null)
    setError('')
    try {
      if (!endpoint.startsWith('/api/')) {
        throw new Error('Endpoint must begin with /api/.')
      }
      let parsed: any = {}
      if (method !== 'GET') {
        try { parsed = JSON.parse(body || '{}') }
        catch { throw new Error('Request body must contain valid JSON.') }
      }
      const result = await requestApi(endpoint, method, parsed)
      setPlayResult({ success: true, response: result })
    } catch (err) {
      setPlayResult({
        success: false,
        error: err instanceof Error ? err.message : 'Request failed'
      })
    } finally {
      setPlayLoading(false)
    }
  }

  const pretty = (value: any) => {
    try { return JSON.stringify(value, null, 2) }
    catch { return String(value) }
  }

  return (
    <section className="flm-dashboard">
      <div className="flm-dashboard-content">
        <header className="flm-heading">
          <div>
            <div className="flm-eyebrow">CONTROL CENTER / FREELLMAPI</div>
            <h1>API Dashboard</h1>
            <p>Manage and monitor your local API gateway.</p>
          </div>
          <div className={`flm-status ${online ? 'is-online' : ''}`}>
            <span />{online ? 'SERVER ONLINE' : 'SERVER OFFLINE'}
          </div>
        </header>

        {!connected ? (
          <form className="flm-login" onSubmit={login}>
            <h2>Connect dashboard</h2>
            <p>Sign in with your existing FreeLLMAPI dashboard account.</p>
            <label>Email</label>
            <input type="email" value={loginEmail}
              onChange={e => setLoginEmail(e.target.value)} required />
            <label>Password</label>
            <input type="password" value={password}
              onChange={e => setPassword(e.target.value)} required />
            {error && <div className="flm-error">{error}</div>}
            <button type="submit" disabled={busy || !online}>
              {busy ? 'CONNECTING…' : 'CONNECT TO FREELLMAPI'}
            </button>
            {!online && <small>Start FreeLLMAPI on port 3001 to connect.</small>}
          </form>
        ) : (
          <>
            <div className="flm-account">
              <span>CONNECTED AS <strong>{email}</strong></span>
              <button type="button" onClick={logout}>Disconnect</button>
            </div>

            <nav className="flm-tabs">
              {sections.map(([id, label]) => (
                <button key={id} type="button"
                  className={section === id ? 'active' : ''}
                  onClick={() => setSection(id)}>{label}</button>
              ))}
            </nav>

            {section === 'overview' && (() => {
              const platforms = Array.isArray(data?.platforms) ? data.platforms : []
              const totalKeys = platforms.reduce((n: number, p: any) => n + (p.totalKeys || 0), 0)
              const healthyKeys = platforms.reduce((n: number, p: any) => n + (p.healthyKeys || 0), 0)
            const enabledKeys = platforms.reduce((n: number, p: any) => n + (p.enabledKeys || 0), 0)
            return (
              <div className="flm-overview">
                <div className="flm-cards">
                  <article><span>GATEWAY</span><strong>{online ? 'Online' : 'Offline'}</strong></article>
                  <article><span>PROVIDERS</span><strong>{platforms.length}</strong></article>
                  <article><span>API KEYS</span><strong>{totalKeys}</strong></article>
                  <article><span>HEALTHY KEYS</span><strong>{healthyKeys}</strong></article>
                  <article><span>ENABLED KEYS</span><strong>{enabledKeys}</strong></article>
                  <article><span>ACCOUNT</span><strong>{email || 'Authenticated'}</strong></article>
                </div>

                <div className="flm-provider-grid">
                  {platforms.map((p: any) => {
                    const healthy = p.healthyKeys || 0
                    const total = p.totalKeys || 0
                    const issues = (p.rateLimitedKeys || 0) + (p.invalidKeys || 0) + (p.errorKeys || 0)
                    const status = total === 0 ? 'Unknown' : healthy === total ? 'Healthy' : healthy > 0 ? 'Partial' : 'Unhealthy'
                    return (
                      <article className="flm-provider-card" key={p.platform}>
                        <div className="flm-provider-top">
                          <strong>{String(p.platform || 'Unknown').toUpperCase()}</strong>
                          <span className={`flm-health-badge ${status.toLowerCase()}`}>{status}</span>
                        </div>
                        <div className="flm-provider-count">{healthy}<small> / {total} healthy keys</small></div>
                        <div className="flm-provider-track">
                          <span style={{ width: `${total ? Math.min(100, healthy / total * 100) : 0}%` }} />
                        </div>
                        <div className="flm-provider-meta">
                          <span>{p.enabledKeys || 0} enabled</span>
                          <span>{issues} issues</span>
                        </div>
                      </article>
                    )
                  })}
                  {platforms.length === 0 && <p>No provider health data available.</p>}
                </div>
              </div>
            )
          })()}

          {section !== 'playground' ? (
            <>
              <div className="flm-panel-heading">
                <div>
                  <h2>{sections.find(x => x[0] === section)?.[1]}</h2>
                  <small>{endpoint}</small>
                </div>
                <button type="button" onClick={() => loadSection()}
                  disabled={loading}>
                  {loading ? 'LOADING…' : '↻ REFRESH'}
                </button>
              </div>
              {error && <div className="flm-error">{error}</div>}
              <div className="flm-data">
                {loading && !data ? 'Loading live data…' : data ? (
                  section === 'settings' && data && typeof data === 'object' ? (
                    <div className="flm-settings-grid">
                      {Object.entries(data).map(([name, value]) => (
                        <article className="flm-setting-card" key={name}>
                          <span>{name.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').replace(/^./, c => c.toUpperCase())}</span>
                          <strong>
                            {typeof value === 'boolean'
                              ? (value ? 'Enabled' : 'Disabled')
                              : value === null
                                ? 'Not configured'
                                : typeof value === 'object'
                                  ? JSON.stringify(value)
                                  : String(value)}
                          </strong>
                        </article>
                      ))}
                    </div>
                  ) : section === 'providers' && Array.isArray(data) ? (
                    <div className="flm-profile-grid">
                      {data.map((profile: any) => (
                        <article className="flm-profile-card" key={profile.id}>
                          <div className="flm-profile-top">
                            <span className="flm-profile-icon">{profile.emoji || '⚙️'}</span>
                            <span className="flm-health-badge healthy">
                              {profile.type || 'Profile'}
                            </span>
                          </div>
                          <h3>{profile.name || `Profile ${profile.id}`}</h3>
                          <div className="flm-profile-meta">
                            <span>{profile.is_favorite ? '★ Favourite' : 'Standard profile'}</span>
                            <span>{profile.auto_include_new_models ? 'Auto-add models enabled' : 'Manual model selection'}</span>
                          </div>
                          <small>Created {profile.created_at ? new Date(profile.created_at.replace(' ', 'T')).toLocaleDateString() : 'Unknown'}</small>
                        </article>
                      ))}
                      {data.length === 0 && <p>No profiles configured.</p>}
                    </div>
                  ) : section === 'activity' && Array.isArray(data?.entries) ? ( 
                    <div className="flm-activity-list">
                      {data.entries.map((entry: any) => (
                        <article className="flm-activity-item" key={entry.id}>
                          <span className={`flm-activity-dot ${(entry.level || 'info').toLowerCase()}`} />
                          <div className="flm-activity-content">
                            <div className="flm-activity-top">
                              <strong>{entry.source || 'System'}</strong>
                              <span className={`flm-health-badge ${(entry.level || 'info').toLowerCase()}`}>
                                {entry.level || 'info'}
                              </span>
                            </div>
                            <p>{entry.message || 'No message provided.'}</p>
                            <time>{entry.ts ? new Date(entry.ts).toLocaleString() : 'Unknown time'}</time>
                          </div>
                        </article>
                      ))}
                      {data.entries.length === 0 && <p>No activity recorded.</p>}
                    </div>
                  ) : section === 'analytics' && data && typeof data === 'object' ? (
                    <div className="flm-analytics">
                      <div className="flm-analytics-grid">
                        <article><span>TOTAL REQUESTS</span><strong>{Number(data.totalRequests || 0).toLocaleString()}</strong></article>
                        <article><span>SUCCESS RATE</span><strong>{Number(data.successRate || 0).toFixed(1)}%</strong></article>
                        <article><span>INPUT TOKENS</span><strong>{Number(data.totalInputTokens || 0).toLocaleString()}</strong></article>
                        <article><span>OUTPUT TOKENS</span><strong>{Number(data.totalOutputTokens || 0).toLocaleString()}</strong></article>
                        <article><span>AVERAGE LATENCY</span><strong>{data.avgLatencyMs != null ? `${(data.avgLatencyMs / 1000).toFixed(2)}s` : '—'}</strong></article>
                        <article><span>P95 LATENCY</span><strong>{data.p95LatencyMs != null ? `${(data.p95LatencyMs / 1000).toFixed(2)}s` : '—'}</strong></article>
                        <article><span>AVERAGE TTFB</span><strong>{data.avgTtfbMs != null ? `${(data.avgTtfbMs / 1000).toFixed(2)}s` : '—'}</strong></article>
                        <article><span>ESTIMATED SAVINGS</span><strong>${Number(data.estimatedCostSavings || 0).toFixed(2)}</strong></article>
                      </div>
                      <div className="flm-analytics-detail">
                        <h3>Request Breakdown</h3>
                        {Object.entries(data.requestTypeCounts || {}).map(([name, count]: any) => (
                          <div className="flm-breakdown-row" key={name}>
                            <span>{name}</span>
                            <strong>{Number(count).toLocaleString()}</strong>
                            <div><i style={{ width: `${data.totalRequests ? Math.min(100, Number(count) / data.totalRequests * 100) : 0}%` }} /></div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : section === 'keys' && Array.isArray(data) ? (
                    <div className="flm-key-grid">
                      {data.map((key: any) => (
                        <article className="flm-key-card" key={key.id}>
                          <div className="flm-key-top">
                            <div>
                              <span className="flm-model-provider">{key.platform || 'Unknown provider'}</span>
                              <h3>{key.label || `Key #${key.id}`}</h3>
                            </div>
                            <span className={`flm-health-badge ${key.status === 'healthy' ? 'healthy' : 'unhealthy'}`}>
                              {key.status || 'Unknown'}
                            </span>
                          </div>
                          <code className="flm-masked-key">{key.maskedKey || 'Masked key unavailable'}</code>
                          <div className="flm-key-stats">
                            <div><span>REQUESTS</span><strong>{Number(key.monthlyUsage?.requests || 0).toLocaleString()}</strong></div>
                            <div><span>TOKENS</span><strong>{Number(key.monthlyUsage?.tokens || 0).toLocaleString()}</strong></div>
                            <div><span>MODELS</span><strong>{Array.isArray(key.models) ? key.models.length : 0}</strong></div>
                          </div>
                          <div className="flm-key-footer">
                            <span>{key.enabled ? '● Enabled' : '○ Disabled'}</span>
                            <span>{key.groupLabel || key.platform || 'Default group'}</span>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : section === 'models' && Array.isArray(data) ? (
                    <div className="flm-model-grid">
                      {data.map((model: any) => (
                        <article className="flm-model-card" key={model.id || model.modelId}>
                          <div className="flm-model-top">
                            <span className="flm-model-provider">{model.platform || 'Unknown provider'}</span>
                            <span className={`flm-health-badge ${model.enabled ? 'healthy' : 'unhealthy'}`}>
                              {model.enabled ? 'Enabled' : 'Disabled'}
                            </span>
                          </div>
                          <h3>{model.displayName || model.modelId}</h3>
                          <p className="flm-model-id">{model.modelId}</p>
                          <div className="flm-model-stats">
                            <div><span>INTELLIGENCE</span><strong>{model.intelligenceRank ?? '—'}</strong></div>
                            <div><span>SPEED RANK</span><strong>{model.speedRank ?? '—'}</strong></div>
                            <div><span>CONTEXT</span><strong>{model.contextWindow ? `${(model.contextWindow / 1000000).toFixed(2)}M` : '—'}</strong></div>
                          </div>
                          <div className="flm-model-tags">
                            {model.supportsVision && <span>Vision</span>}
                            {model.supportsTools && <span>Tools</span>}
                            {model.fallbackEnabled && <span>Fallback</span>}
                            <span>{model.sizeLabel || 'Unclassified'}</span>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <pre>{pretty(data)}</pre>
                  )
                ) : !error ? 'No data loaded.' : null}
              </div>
            </>
          ) : (
            <div className="flm-playground">
              <div className="flm-panel-heading">
                <div>
                  <h2>API Playground</h2>
                  <small>Send authenticated requests to FreeLLMAPI.</small>
                </div>
              </div>
              <form onSubmit={runPlayground}>
                <label>HTTP Method</label>
                <select value={method} onChange={e => setMethod(e.target.value)}>
                  <option>GET</option>
                  <option>POST</option>
                  <option>PUT</option>
                  <option>PATCH</option>
                  <option>DELETE</option>
                </select>
                <label>Endpoint</label>
                <input value={endpoint}
                  onChange={e => setEndpoint(e.target.value)}
                  placeholder="/api/health" required />
                {method !== 'GET' && (
                  <>
                    <label>JSON Request Body</label>
                    <textarea value={body} onChange={e => setBody(e.target.value)}
                      rows={7} spellCheck={false} />
                  </>
                )}
                <button type="submit" disabled={playLoading}>
                  {playLoading ? 'SENDING…' : 'SEND REQUEST'}
                </button>
              </form>
              {playResult && (
                <div className="flm-data">
                  <div className={playResult.success ? 'flm-success' : 'flm-error'}>
                    {playResult.success ? 'REQUEST COMPLETED' : 'REQUEST FAILED'}
                  </div>
                  <pre>{pretty(playResult.success
                    ? playResult.response : playResult.error)}</pre>
                </div>
              )}
            </div>
          )}

          <p className="flm-note">
            Live responses from your FreeLLMAPI server. Data is not simulated.
            Dashboard authentication is held by the Claude Agent backend.
          </p>
        </>
      )}
      </div>
    </section>
  )
}


// ============================================================
// MAIN APP
// ============================================================

const STORAGE_KEY = 'claude-agent-ui-state-v1'

function loadSavedState(): { sessions: Session[]; activeId: number } {
  const fallback = {
    sessions: [] as Session[],
    activeId: 0
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return fallback

    const saved = JSON.parse(raw)
    if (!saved || !Array.isArray(saved.sessions)) return fallback

    const valid = saved.sessions.filter((s: any) =>
      s &&
      Number.isFinite(s.id) &&
      typeof s.title === 'string' &&
      Array.isArray(s.messages) &&
      s.messages.every((m: any) =>
        m &&
        Number.isFinite(m.id) &&
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string'
      )
    ) as Session[]

    if (!valid.length) return fallback

    return {
      sessions: valid,
      activeId: 0
    }
  } catch {
    return fallback
  }
}

export default function App() {
  const [initialState] = useState(loadSavedState)
  const [sessions, setSessions] = useState<Session[]>(initialState.sessions)
  const [activeId, setActiveId] = useState(0)
  const inputValueRef = useRef('')
  const fullscreenInputRef = useRef<HTMLTextAreaElement>(null)
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [fullscreenEditor, setFullscreenEditor] = useState(false)
  const [imageCreatorOpen, setImageCreatorOpen] = useState(false)
  const [composerMenuOpen, setComposerMenuOpen] = useState(false)
  const [imagePrompt, setImagePrompt] = useState('')
  const [imageModel, setImageModel] = useState('auto')
  const [imageLoading, setImageLoading] = useState(false)
  const [generatedImage, setGeneratedImage] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  function updateDraft(value: string) {
    inputValueRef.current = value
    if (textareaRef.current && textareaRef.current.value !== value) {
      textareaRef.current.value = value
    }
    if (fullscreenInputRef.current && fullscreenInputRef.current.value !== value) {
      fullscreenInputRef.current.value = value
    }
    const textarea = textareaRef.current
    if (textarea) {
      textarea.style.height = '0px'
      textarea.style.height = `${value.length === 0 ? 29 : Math.max(29, Math.min(textarea.scrollHeight, 150))}px`
    }
  }

  function clearDraft() {
    updateDraft('')
  }

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [dashboardOpen, setDashboardOpen] = useState(false)



  const toggleDashboard = (event: React.MouseEvent<HTMLButtonElement>) => {
    const next = !dashboardOpen
    const rect = event.currentTarget.getBoundingClientRect()
    const root = document.documentElement

    root.style.setProperty('--dashboard-origin-x', `${rect.left + rect.width / 2}px`)
    root.style.setProperty('--dashboard-origin-y', `${rect.top + rect.height / 2}px`)
    root.dataset.dashboardTransition = next ? 'opening' : 'closing'

    const update = () => setDashboardOpen(next)
    const doc = document as Document & {
      startViewTransition?: (callback: () => void) => { finished: Promise<void> }
    }

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        !doc.startViewTransition) {
      update()
      return
    }

    doc.startViewTransition(update).finished.finally(() => {
      delete root.dataset.dashboardTransition
    })
  }
  const [running, setRunning] = useState(false)
  const [providerOnline, setProviderOnline] = useState(false)
  const [activity, setActivity] = useState('')
  const [activityLog, setActivityLog] = useState<Array<{
    id: number
    name: string
    detail: string
    status: 'active' | 'completed' | 'failed'
  }>>([])
  const [activityExpanded, setActivityExpanded] = useState(true)

  const recordToolActivity = (name: string, input: any = {}) => {
    const details = input && typeof input === 'object' ? input : {}
    const detail =
      details.command ||
      details.file_path ||
      details.path ||
      details.pattern ||
      details.query ||
      details.url ||
      details.prompt ||
      details.description ||
      ''

    setActivityLog(prev => [
      ...prev.map(item => item.status === 'active'
        ? { ...item, status: 'completed' as const }
        : item),
      {
        id: Date.now() + Math.random(),
        name,
        detail: typeof detail === 'string'
          ? detail.slice(0, 500)
          : JSON.stringify(detail).slice(0, 500),
        status: 'active'
      }
    ].slice(-30))
  }

  const [toast, setToast] = useState<{ message: string; visible: boolean }>({ message: '', visible: false })

  const showToast = (message: string) => {
    setToast({ message, visible: true })
    setTimeout(() => setToast(prev => ({ ...prev, visible: false })), 1800)
  }

  async function generateImage() {
    if (!imagePrompt.trim() || imageLoading) return
    setImageLoading(true)
    setGeneratedImage('')

    try {
      const response = await fetch('/api/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: imagePrompt.trim(),
          model: imageModel,
          size: '1024x1024',
          n: 1
        })
      })

      const result = await response.json()
      if (!response.ok) {
        const detail = result.error
        const message = typeof detail === 'string'
          ? detail
          : detail?.message || result.message || JSON.stringify(detail || result)
        throw new Error(message || `Image generation failed (HTTP ${response.status}).`)
      }

      const item = result.data?.[0]
      if (item?.b64_json) {
        setGeneratedImage(`data:image/png;base64,${item.b64_json}`)
      } else if (item?.url) {
        setGeneratedImage(item.url)
      } else {
        throw new Error('The provider returned no image.')
      }
    } catch (error) {
      showToast((error as Error).message || 'Image generation failed.')
    } finally {
      setImageLoading(false)
    }
  }

  const abortController = useRef<AbortController | null>(null)
  const activeRequestSession = useRef<number | null>(null)
  const nextMessageId = useRef(
    Math.max(
      0,
      ...initialState.sessions.flatMap(s => s.messages.map(m => m.id))
    ) + 1
  )
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ sessions, activeId })
      )
    } catch (error) {
      console.warn('Unable to save local sessions:', error)
    }
  }, [sessions, activeId])

  const activeSession = sessions.find(s => s.id === activeId)
  const messages = activeSession?.messages ?? []
  const activeAssistantMessageId = [...messages].reverse().find(
    message => message.role === 'assistant'
  )?.id

  function stopResponse() {
    const sessionId = activeRequestSession.current

    if (sessionId !== null) {
      fetch('/api/stop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: String(sessionId) })
      }).catch(() => {})
    }

    abortController.current?.abort()
    abortController.current = null
    activeRequestSession.current = null
    setRunning(false)
  }

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, running])

  useEffect(() => {
    let mounted = true

    const checkHealth = async () => {
      try {
        const response = await fetch('/api/health')
        if (!response.ok) throw new Error('Offline')
        const data = await response.json()
        if (mounted) setProviderOnline(data.ok === true)
      } catch {
        if (mounted) setProviderOnline(false)
      }
    }

    checkHealth()
    const interval = setInterval(checkHealth, 10000)

    return () => {
      mounted = false
      clearInterval(interval)
      abortController.current?.abort()
    }
  }, [])

  function updateMessages(sessionId: number, next: Message[]) {
    setSessions(prev => prev.map(s =>
      s.id === sessionId ? { ...s, messages: next } : s
    ))
  }

  async function runClaudeResponse(
    sessionId: number,
    current: Message[],
    prompt: string,
    attachmentIds: string[] = []
  ) {
    stopResponse()

    const responseId = nextMessageId.current++
    updateMessages(sessionId, [
      ...current,
      { id: responseId, role: 'assistant', content: '' }
    ])

    const controller = new AbortController()
    abortController.current = controller
    activeRequestSession.current = sessionId
    setRunning(true)
    setActivity('Thinking')
    setActivityLog([])
    setActivityExpanded(true)


    let webSearchUsed = false

  const appendText = (text: string) => {
      setSessions(prev => prev.map(session => {
        if (session.id !== sessionId) return session
        return {
          ...session,
          messages: session.messages.map(message =>
            message.id === responseId
              ? { ...message, content: message.content + text }
              : message
          )
        }
      }))
    }

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: String(sessionId), message: prompt, attachmentIds }),
        signal: controller.signal
      })

      if (!response.ok) {
        const error = await response.json().catch(() => ({}))
        throw new Error(error.error || `Backend error: ${response.status}`)
      }

      if (!response.body) throw new Error('Streaming response unavailable.')

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { value, done } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split(/\r?\n/)
        buffer = lines.pop() || ''

        for (const line of lines) {
          if (!line.trim()) continue

          const payload = line.startsWith('data:') ? line.slice(5).trim() : line
          if (!payload || payload === '[DONE]') continue
          const event = JSON.parse(payload)

          if (event.type === 'text') {
            setActivity('Thinking')
            appendText(event.text || '')
          }
          if (event.type === 'tool') {
            if (
              event.name === 'WebSearch' ||
              (event.name === 'Bash' && JSON.stringify(event.input || {}).includes('/api/web-search'))
            ) webSearchUsed = true
            const names: Record<string, string> = {
              Bash: 'Running Bash',
              Read: 'Reading files',
              Edit: 'Editing files',
              Write: 'Writing files',
              Glob: 'Finding files',
              Grep: 'Searching files',
              WebSearch: 'Searching the web',
              WebFetch: 'Fetching web content',
              Task: 'Running subagent',
              NotebookEdit: 'Editing notebook',
              TodoWrite: 'Updating tasks'
            }
            setActivity(names[event.name] || `Running ${event.name || 'tool'}`)
            recordToolActivity(event.name || 'Tool', event.input)

          }
          if (event.type === 'status') {
            setActivity(event.message || 'Working')
          }
          if (event.type === 'result') setActivity('Finishing up')
          if (event.type === 'result') {
            setActivityLog(prev => prev.map(item => ({
              ...item, status: 'completed'
            })))
          }

          if (event.type === 'error') {
            setActivityLog(prev => prev.map(item =>
              item.status === 'active' ? { ...item, status: 'failed' } : item
            ))
            throw new Error(event.error || event.message || 'Claude Code failed.')
          }
        }
      }

      if (buffer.trim()) {
        const payload = buffer.startsWith('data:') ? buffer.slice(5).trim() : buffer
        if (payload && payload !== '[DONE]') {
          const event = JSON.parse(payload)
          if (event.type === 'text') {
            setActivity('Thinking')
            appendText(event.text || '')
          }
          if (event.type === 'tool') {
            if (
              event.name === 'WebSearch' ||
              (event.name === 'Bash' && JSON.stringify(event.input || {}).includes('/api/web-search'))
            ) webSearchUsed = true
            const names: Record<string, string> = {
              Bash: 'Running Bash',
              Read: 'Reading files',
              Edit: 'Editing files',
              Write: 'Writing files',
              Glob: 'Finding files',
              Grep: 'Searching files',
              WebSearch: 'Searching the web',
              WebFetch: 'Fetching web content',
              Task: 'Running subagent',
              NotebookEdit: 'Editing notebook',
              TodoWrite: 'Updating tasks'
            }
            setActivity(names[event.name] || `Running ${event.name || 'tool'}`)
            recordToolActivity(event.name || 'Tool', event.input)

          }
          if (event.type === 'status') {
            setActivity(event.message || 'Working')
          }
          if (event.type === 'result') setActivity('Finishing up')
          if (event.type === 'result') {
            setActivityLog(prev => prev.map(item => ({
              ...item, status: 'completed'
            })))
          }

          if (event.type === 'error') {
            setActivityLog(prev => prev.map(item =>
              item.status === 'active' ? { ...item, status: 'failed' } : item
            ))
            throw new Error(event.error || event.message || 'Claude Code failed.')
          }
        }
      }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') {
        appendText(
          `\n\n[Connection error: ${(error as Error).message}]`
        )
      }
    } finally {
      const imageExcluded = /```|\b(bash|shell|terminal)\s*(script|command)?\b|\b(run|execute|write|debug|fix)\s+(this\s+)?(bash|shell|terminal|python|javascript|typescript)?\s*(script|command|code)\b|^\s*\/\w+/i.test(prompt)
      if (!imageExcluded && !controller.signal.aborted && attachmentIds.length === 0) {
        try {
          const imageResponse = await fetch(
            `/api/image-search?q=${encodeURIComponent(prompt.slice(0, 150))}`
          )
          if (imageResponse.ok) {
            const data = await imageResponse.json()
            const images: ImageResult[] = (data.images || []).slice(0, 10)
            if (images.length) {
              setSessions(prev => prev.map(session =>
                session.id !== sessionId ? session : {
                  ...session,
                  messages: session.messages.map(message =>
                    message.id === responseId ? { ...message, images } : message
                  )
                }
              ))
            }
          }
        } catch (error) {
          console.warn('Automatic image search unavailable:', error)
        }
      }

      if (abortController.current === controller) {
        abortController.current = null
        activeRequestSession.current = null
        setRunning(false)
        setActivity('')
      }
    }
  }

  async function handleFileSelection(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || [])
    event.target.value = ''

    if (!files.length) return

    if (attachments.length + files.length > 10) {
      alert('Maximum 10 attachments per message.')
      return
    }

    for (const file of files) {
      try {
        const response = await fetch('/api/attachments', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-File-Name': encodeURIComponent(file.name),
            'X-File-Type': file.type || 'application/octet-stream'
          },
          body: file
        })

        const result = await response.json()
        if (!response.ok) {
          throw new Error(result.error || 'Upload failed.')
        }

        setAttachments(previous => [...previous, result])
      } catch (error) {
        alert(`Could not upload ${file.name}: ${(error as Error).message}`)
      }
    }
  }

  function sendMessage() {
    const text = inputValueRef.current.trim()
    if (running || (!text && attachments.length === 0)) return

    const selectedAttachments = [...attachments]
    const attachmentIds = selectedAttachments.map(file => file.id)
    const prompt = text || 'Please inspect the attached files.'
    const displayText = text

    const sessionId = activeId || Math.max(0, ...sessions.map(s => s.id)) + 1

    const next = [
      ...(activeId ? messages : []),
      {
        id: nextMessageId.current++,
        role: 'user' as const,
        content: displayText,
        attachments: selectedAttachments
      }
    ]

    if (!activeId) {
      setSessions(prev => [
        ...prev,
        { id: sessionId, title: `Agent ${sessions.filter(s => /^Agent \d+$/.test(s.title)).length + 1}`, messages: next }
      ])
      setActiveId(sessionId)
    } else {
      updateMessages(sessionId, next)
    }

    clearDraft()
    setAttachments([])
    runClaudeResponse(sessionId, next, prompt, attachmentIds)
  }

  function redoResponse() {
    if (running || messages.length === 0) return

    const previous = [...messages]
    if (previous[previous.length - 1]?.role === 'assistant') {
      previous.pop()
    }

    const lastUser = [...previous].reverse().find(m => m.role === 'user')
    if (!lastUser) return

    updateMessages(activeId, previous)
    runClaudeResponse(activeId, previous, lastUser.content)
  }

  function newSession() {
    stopResponse()

    const id = Math.max(0, ...sessions.map(s => s.id)) + 1

    setSessions(prev => [
      ...prev,
      { id, title: `Agent ${sessions.filter(s => /^Agent \d+$/.test(s.title)).length + 1}`, messages: [] }
    ])

    setActiveId(id)
    clearDraft()
  }

  function renameSession(id: number) {
    const session = sessions.find(s => s.id === id)
    if (!session) return

    const proposed = window.prompt('Rename session:', session.title)
    if (proposed === null) return

    const title = proposed.trim().slice(0, 60)
    if (!title) return

    setSessions(prev => prev.map(s =>
      s.id === id ? { ...s, title } : s
    ))
  }

  function deleteSession(id: number) {
    stopResponse()

    const remaining = sessions.filter(s => s.id !== id)

    if (remaining.length === 0) {
      setSessions([])
      setActiveId(0)
    } else {
      let agentNumber = 0
      const renumbered = remaining.map(session => {
        if (!/^Agent \d+$/.test(session.title)) return session
        agentNumber += 1
        return { ...session, title: `Agent ${agentNumber}` }
      })

      setSessions(renumbered)

      if (activeId === id) {
        setActiveId(remaining[0].id)
      }
    }

    clearDraft()
  }

  function selectSession(id: number) {
    stopResponse()
    setActiveId(id)
    clearDraft()
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  return (
    <div className="claude-shell">

      <aside className={`sidebar ${drawerOpen ? 'drawer-open' : 'drawer-closed'}`}>
        <div className="sidebar-top">
          <div className="sidebar-window-bar">
            <button
              type="button"
              className="traffic-controls"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close sessions sidebar"
              title="Close sessions sidebar"
            >
              <span className="traffic red" />
              <span className="traffic yellow" />
              <span className="traffic green" />
            </button>
          </div>

          <button className="new-session" onClick={newSession}>
            <span>＋</span> New session
          </button>
        </div>

        <div className="sessions-heading">
          <span>SESSIONS</span>
          <span>{String(sessions.length).padStart(2, '0')}</span>
        </div>

        <div className="session-list">
          {sessions.map(session => (
            <div
              key={session.id}
              className={`session-item ${activeId === session.id ? 'active' : ''}`}
            >
              <button
                className="session-select"
                onClick={() => selectSession(session.id)}
              >
                <span className="session-icon">◷</span>
                <span className="session-name">{session.title}</span>
              </button>

              <button
                className="session-rename"
                onClick={() => renameSession(session.id)}
                title={`Rename ${session.title}`}
                aria-label={`Rename ${session.title}`}
              >
                ✎
              </button>

              <button
                className="session-delete"
                onClick={() => deleteSession(session.id)}
                title={`Delete ${session.title}`}
                aria-label={`Delete ${session.title}`}
              >
                ×
              </button>
            </div>
          ))}
        </div>

        <div className="sidebar-bottom">
          <span className="connection-indicator" />
          <span>LOCAL INTERFACE</span>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            {!drawerOpen && (
              <button
                type="button"
                className="drawer-reopen"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open sessions sidebar"
                title="Open sessions sidebar"
              >
                ☰
              </button>
            )}
            <span className="workspace-label">CLAUDE AGENT</span>
            <button type="button" className="dashboard-toggle dashboard-toggle-premium" onClick={toggleDashboard}>
              <span>{dashboardOpen ? '← CHAT' : 'API DASHBOARD'}</span>
            </button>
          </div>
          <span className="system-label">
            {running ? 'CLAUDE CODE · RUNNING' : providerOnline ? 'CLAUDE CODE · ONLINE' : 'PROVIDER OFFLINE'}
          </span>
        </header>

        <div className="workspace-transition">
        {dashboardOpen ? (
          <div className="flm-dashboard-wrapper dashboard-open">
            <FreeLLMAPIWorkspace />
          </div>
        ) : (
          <>
            <section key={activeId} className={`chat-area ${messages.length ? 'has-messages' : ''}`}>
              {messages.length === 0 ? (
            <div className="welcome-content">
              <LiveClock />
              <div className="eyebrow">PERSONAL AI ENVIRONMENT</div>
              <div className="agent-mascot" aria-label="Equinox-inspired yin-yang aura">
                <svg viewBox="0 0 120 100" role="img">
                  <defs>
                    <radialGradient id="equinoxGlow">
                      <stop offset="0%" stopColor="#dce8ff" stopOpacity=".3" />
                      <stop offset="65%" stopColor="#829bc8" stopOpacity=".12" />
                      <stop offset="100%" stopColor="#568eff" stopOpacity="0" />
                    </radialGradient>
                    <linearGradient id="equinoxWhite" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#ffffff" />
                      <stop offset="100%" stopColor="#aebed8" />
                    </linearGradient>
                  </defs>
                  <ellipse cx="60" cy="50" rx="53" ry="46" fill="url(#equinoxGlow)" />
                  <g className="equinox-orbit">
                    <ellipse cx="60" cy="50" rx="43" ry="36" fill="none"
                      stroke="#91addb" strokeOpacity=".45" strokeWidth=".8"
                      strokeDasharray="2 5" />
                    <path d="M18 51 C28 8 91 4 104 48"
                      fill="none" stroke="#dce8ff" strokeOpacity=".65" strokeWidth="1" />
                  </g>
                  <g className="equinox-core">
                    <circle cx="60" cy="50" r="32" className="equinox-dark" />
                    <path d="M60 18 A32 32 0 0 1 60 82 A16 16 0 0 1 60 50 A16 16 0 0 0 60 18Z"
                      className="equinox-light" />
                    <circle cx="60" cy="34" r="5.5" className="equinox-dark-dot" />
                    <circle cx="60" cy="66" r="5.5" className="equinox-light-dot" />
                    <circle cx="60" cy="50" r="32" fill="none"
                      stroke="#dce8ff" strokeOpacity=".65" strokeWidth="1.1" />
                  </g>
                  <path className="equinox-wave" d="M15 50 C30 35 43 65 60 50 S90 35 105 50"
                    fill="none" stroke="#e8f0ff" strokeWidth="1.2"
                    strokeLinecap="round" />
                </svg>
              </div>
              <h1>CLAUDE AGENT</h1>
              <div className="title-line" />
              <p>YOUR WORKSPACE. YOUR INTELLIGENCE.</p>
            </div>
          ) : (
            <div className="message-list">
            <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute', overflow: 'hidden' }}>
              <defs>
                <filter id="bubble-refraction" x="-10%" y="-10%" width="120%" height="120%">
                  <feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="1" seed="8" result="ripple">
                    <animate attributeName="baseFrequency" values="0.012 0.018;0.022 0.028;0.012 0.018" dur="8s" repeatCount="indefinite" />
                  </feTurbulence>
                  <feDisplacementMap in="SourceGraphic" in2="ripple" scale="13" xChannelSelector="R" yChannelSelector="G" />
                </filter>
              </defs>
            </svg>

              {messages.map(message => (
                <article key={message.id} className={`message ${message.role}${message.role === 'assistant' && running && message.id === activeAssistantMessageId && !message.content.trim() ? ' assistant-thinking' : ''}${message.role === 'assistant' && running && message.id === activeAssistantMessageId && message.content.trim() ? ' assistant-streaming' : ''}`}>
                  <div className="message-label">
                    {message.role === 'user' ? 'YOU' : 'AGENT'}
                  </div>
                  <div className="message-content-wrapper">
                    {message.role === 'assistant' && message.images?.length ? (
                      <ImageCarousel images={message.images} />
                    ) : null}
                    <div className="message-content">
                      {message.role === 'user' && message.attachments?.length ? (
                        <div className="message-attachments">
                          {message.attachments.map(file => {
                            const previewUrl = `/api/attachments/${encodeURIComponent(file.id)}`
                            if (file.mimeType.startsWith('image/')) {
                              return (
                                <a className="image-attachment-preview" href={previewUrl} target="_blank" rel="noreferrer" key={file.id}>
                                  <img src={previewUrl} alt={file.name} loading="lazy" />
                                  <span>{file.name}</span>
                                </a>
                              )
                            }
                            if (file.mimeType === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
                              return (
                                <div className="pdf-attachment-preview" key={file.id}>
                                  <div className="attachment-preview-name">{file.name}</div>
                                  <iframe src={previewUrl} title={file.name} />
                                </div>
                              )
                            }
                            return (
                              <a className="file-attachment-preview" href={previewUrl} target="_blank" rel="noreferrer" key={file.id}>
                                <span>FILE</span>
                                <strong>{file.name}</strong>
                                <small>{(file.size / 1024).toFixed(1)} KB</small>
                              </a>
                            )
                          })}
                        </div>
                      ) : null}
                      {message.content}
                      {message.role === 'assistant' &&
                        running &&
                        message.id === activeAssistantMessageId &&
                        activityLog.length > 0 && (
                        <div className="ai-activity-bubble">
                          <button
                            type="button"
                            className="ai-activity-header"
                            onClick={() => setActivityExpanded(value => !value)}
                            aria-expanded={activityExpanded}
                          >
                            <span className="ai-activity-orb" />
                            <span className="ai-activity-heading">
                              TASK ACTIVITY
                              <small>{activityLog.filter(item => item.status === 'completed').length} completed · {activityLog.filter(item => item.status === 'active').length} active</small>
                            </span>
                            <span className="ai-activity-chevron">{activityExpanded ? '−' : '+'}</span>
                          </button>
                          {activityExpanded && (
                            <div className="ai-activity-list">
                              {activityLog.slice().reverse().map(item => (
                                <div className={`ai-activity-item ${item.status}`} key={item.id}>
                                  <span className="ai-activity-status">
                                    {item.status === 'completed' ? '✓' : item.status === 'failed' ? '!' : '•'}
                                  </span>
                                  <div className="ai-activity-description">
                                    <strong>{item.name}</strong>
                                    {item.detail && <code>{item.detail}</code>}
                                    <small>{item.status === 'active' ? 'Running' : item.status === 'failed' ? 'Failed' : 'Completed'}</small>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {message.role === 'assistant' &&
                        running &&
                        message.id === activeAssistantMessageId && (
                        <span className="typing-indicator">
                          <span className="activity-pulse" />
                          <span className="preresponse-wave">
                            {activity || 'Thinking'}
                          </span>
                          <span className="activity-dots"><i /><i /><i /></span>
                        </span>
                      )}
                    </div>
                    {message.role === 'assistant' && !running && message.content.trim() && (
                      <button
                        className="message-copy-btn"
                        onClick={() => {
                          navigator.clipboard.writeText(message.content)
                          showToast('Copied')
                        }}
                        aria-label="Copy response to clipboard"
                        title="Copy response"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                        </svg>
                      </button>
                    )}
                  </div>

                </article>
              ))}
              <div ref={bottomRef} />
            </div>
          )}
        </section>

        <div className="composer-wrap">
          <div className="composer-menu-wrap">
            <button
              type="button"
              className="composer-plus-button"
              onClick={() => setComposerMenuOpen(open => !open)}
              disabled={running}
              title="Add"
              aria-label="Add"
              aria-expanded={composerMenuOpen}
            >+</button>
            {composerMenuOpen && (
              <div className="composer-add-menu">
                <button type="button" onClick={() => {
                  setComposerMenuOpen(false)
                  fileInputRef.current?.click()
                }}>
                  <span>▤</span> File Upload
                </button>
                <button type="button" onClick={() => {
                  setComposerMenuOpen(false)
                  setImageCreatorOpen(true)
                }}>
                  <span>✧</span> Create Image
                </button>
              </div>
            )}
          </div>
          <div className="composer">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              hidden
              onChange={handleFileSelection}
            />

            {attachments.length > 0 && (
              <div className="attachment-list">
                {attachments.map(file => (
                  <div className="attachment-chip" key={file.id}>
                    <span>{file.name}</span>
                    <button
                      type="button"
                      onClick={() => setAttachments(prev => prev.filter(item => item.id !== file.id))}
                      aria-label={`Remove ${file.name}`}
                    >×</button>
                  </div>
                ))}
              </div>
            )}

            <div className="composer-input-area">
              <textarea
                ref={textareaRef}
                defaultValue=""
                onChange={e => updateDraft(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Message Claude Agent..."
                rows={1}
                aria-label="Message"
              />
              <button
                type="button"
                className="composer-expand-button"
                onClick={() => setFullscreenEditor(true)}
                title="Expand editor"
                aria-label="Expand text editor"
              >⛶</button>
            </div>

            <div className="composer-actions">
              <div className="action-left">
                <span className="input-hint">
                  ENTER TO SEND · SHIFT + ENTER FOR NEW LINE
                </span>
              </div>

              <div className="action-right">
                <button
                  className="utility-button"
                  onClick={redoResponse}
                  disabled={running || !messages.some(m => m.role === 'user')}
                  title="Redo last response"
                  aria-label="Redo"
                >↻</button>

                {running ? (
                  <button
                    className="send-button stop-button"
                    onClick={stopResponse}
                    title="Stop response"
                    aria-label="Stop"
                  ><span className="stop-square" /></button>
                ) : (
                  <button
                    className="send-button"
                    onClick={sendMessage}
                    disabled={running}
                    title="Send message"
                    aria-label="Send"
                  >↑</button>
                )}
              </div>
            </div>
          </div>

          {fullscreenEditor && (
            <div className="fullscreen-editor-overlay">
              <div className="fullscreen-editor">
                <div className="fullscreen-editor-header">
                  <span>MESSAGE EDITOR</span>
                  <button
                    type="button"
                    onClick={() => setFullscreenEditor(false)}
                    aria-label="Close fullscreen editor"
                    title="Close editor"
                  >×</button>
                </div>
                <textarea
                  autoFocus
                  ref={fullscreenInputRef}
                  defaultValue={inputValueRef.current}
                  onChange={e => updateDraft(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Escape') setFullscreenEditor(false)
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      setFullscreenEditor(false)
                      sendMessage()
                    }
                  }}
                  placeholder="Write your message..."
                  aria-label="Fullscreen message editor"
                />
                <div className="fullscreen-editor-footer">
                  <span>ESC TO CLOSE · SHIFT + ENTER FOR NEW LINE</span>
                  <button
                    type="button"
                    onClick={() => setFullscreenEditor(false)}
                  >Done</button>
                </div>
              </div>
            </div>
          )}
        </div>

          </>
        )}
        </div>
        {imageCreatorOpen && (
          <div className="image-creator-overlay" onClick={e => {
            if (e.target === e.currentTarget && !imageLoading) setImageCreatorOpen(false)
          }}>
            <section className="image-creator-panel">
              <header className="image-creator-header">
                <div>
                  <span className="image-creator-eyebrow">FREELLMAPI · IMAGE ENGINE</span>
                  <h2>IMAGE CREATOR</h2>
                </div>
                <button type="button" onClick={() => setImageCreatorOpen(false)} disabled={imageLoading}>×</button>
              </header>

              <label className="image-creator-label" htmlFor="image-prompt">DESCRIBE YOUR IMAGE</label>
              <textarea
                id="image-prompt"
                value={imagePrompt}
                onChange={e => setImagePrompt(e.target.value)}
                placeholder="A cinematic futuristic city at night, atmospheric lighting..."
                rows={4}
                disabled={imageLoading}
              />

              <label className="image-creator-label" htmlFor="image-model">IMAGE MODEL</label>
              <select id="image-model" value={imageModel} onChange={e => setImageModel(e.target.value)} disabled={imageLoading}>
                <option value="auto">Automatic · Best available</option>
              </select>

              <button
                type="button"
                className="image-generate-button"
                onClick={generateImage}
                disabled={!imagePrompt.trim() || imageLoading}
              >{imageLoading ? 'GENERATING IMAGE...' : '✧ GENERATE IMAGE'}</button>

              {imageLoading && <div className="image-generation-status">Creating your image. This may take a few minutes.</div>}

              {generatedImage && (
                <div className="generated-image-result">
                  <img src={generatedImage} alt="AI generated result" />
                  <a href={generatedImage} download="claude-agent-generated-image.png">DOWNLOAD IMAGE ↓</a>
                </div>
              )}
            </section>
          </div>
        )}

        <footer className="main-footer">
          <span>CLAUDE AGENT</span>
          <span>INTERFACE 03</span>
        </footer>
        <Toast message={toast.message} visible={toast.visible} onClose={() => setToast(prev => ({ ...prev, visible: false }))} />
      </main>
    </div>
  )
}