from pathlib import Path
import shutil

app = Path("client/src/App.tsx")
css = Path("client/src/App.css")

source = app.read_text()
styles = css.read_text()

def replace_once(text, old, new, label):
    count = text.count(old)
    if count != 1:
        raise SystemExit(f"STOP: {label}: expected 1 match, found {count}. No files changed.")
    return text.replace(old, new, 1)

# Prepare changes in memory first.
s = source

s = replace_once(s, "type Message = {\n", """type ImageResult = {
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
""", "ImageResult type")

s = replace_once(s, "  attachments?: Attachment[]\n  isComplete?: boolean\n",
"""  attachments?: Attachment[]
  images?: ImageResult[]
  isComplete?: boolean
""", "Message image property")

s = replace_once(s, "// ============================================================\n// UTILITIES\n",
"""function shouldSearchImages(prompt: string): boolean {
  const text = prompt.trim().toLowerCase()
  if (!text || text.length > 300) return false
  if (/\\b(code|coding|program|debug|error|math|equation|calculate|formula|terminal|command|install|how to|explain|summarize)\\b/.test(text)) return false
  return /\\b(who is|who was|show me|image of|images of|picture of|pictures of|photos of|what does .+ look like|character|actor|actress|movie|film|landmark|city|country|animal|car)\\b/.test(text)
}

function ImageCarousel({ images }: { images: ImageResult[] }) {
  const [selected, setSelected] = useState<ImageResult | null>(null)
  if (!images.length) return null

  return (
    <div className="web-image-section">
      <div className="web-image-heading">WEB IMAGES</div>
      <div className="web-image-carousel">
        {images.map(image => (
          <div className="web-image-card" key={image.id}>
            <button type="button" className="web-image-open"
              onClick={() => setSelected(image)}
              aria-label={`Enlarge ${image.title}`}>
              <img src={image.imageUrl} alt={image.title} loading="lazy" />
            </button>
            <div className="web-image-meta">
              <div className="web-image-title">{image.title}</div>
              <small>By {image.author}</small>
              <small>Licence: {image.license}</small>
              <a href={image.sourceUrl} target="_blank" rel="noreferrer">Original source ↗</a>
            </div>
          </div>
        ))}
      </div>
      {selected && (
        <div className="web-image-lightbox" role="dialog" aria-modal="true"
          aria-label={selected.title} onClick={() => setSelected(null)}>
          <button type="button" className="web-image-close"
            onClick={() => setSelected(null)} aria-label="Close image viewer">×</button>
          <div className="web-image-lightbox-content" onClick={e => e.stopPropagation()}>
            <img src={selected.imageUrl} alt={selected.title} />
            <div>{selected.title}</div>
            <small>By {selected.author} · Licence: {selected.license}</small>
            <a href={selected.sourceUrl} target="_blank" rel="noreferrer">View original source ↗</a>
          </div>
        </div>
      )}
    </div>
  )
}

// ============================================================
// UTILITIES
""", "Image carousel component")

s = replace_once(s, "    try {\n      const response = await fetch('/api/chat', {",
"""    let completed = false

    try {
      const response = await fetch('/api/chat', {""", "Completion flag")

s = replace_once(s, """      }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') {
""", """      }

      completed = true
    } catch (error) {
      if ((error as Error).name !== 'AbortError') {
""", "Successful stream marker")

s = replace_once(s, """        setRunning(false)
        setActivity('')
      }
    }
  }

  async function handleFileSelection""",
"""        setRunning(false)
        setActivity('')
      }
    }

    if (completed && !controller.signal.aborted &&
        attachmentIds.length === 0 && shouldSearchImages(prompt)) {
      try {
        const query = prompt
          .replace(/^(who is|who was|show me|tell me about)\\s+/i, '')
          .replace(/[?!.]+$/g, '')
          .trim()
          .slice(0, 150)

        if (query) {
          const imageResponse = await fetch(
            `/api/image-search?q=${encodeURIComponent(query)}`
          )
          if (imageResponse.ok) {
            const data = await imageResponse.json()
            const images: ImageResult[] = (data.images || []).slice(0, 10)

            if (images.length && !controller.signal.aborted) {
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
        }
      } catch (error) {
        console.warn('Image search unavailable:', error)
      }
    }
  }

  async function handleFileSelection""", "Post-response image search")

s = replace_once(s, """                    </div>
                    {message.role === 'assistant' && !running && message.content.trim() && (
""",
"""                    </div>
                    {message.role === 'assistant' && message.images?.length ? (
                      <ImageCarousel images={message.images} />
                    ) : null}
                    {message.role === 'assistant' && !running && message.content.trim() && (
""", "Carousel rendering")

new_styles = """

/* Web image search carousel */
.web-image-section { margin-top: 16px; max-width: 100%; min-width: 0; }
.web-image-heading { font-size: 10px; letter-spacing: 2px; color: #91a9c9; margin-bottom: 9px; }
.web-image-carousel { display: flex; gap: 12px; overflow-x: auto; padding: 2px 2px 12px; scrollbar-width: thin; }
.web-image-card { flex: 0 0 178px; min-width: 0; overflow: hidden; border: 1px solid rgba(130,165,210,.2); border-radius: 10px; background: rgba(15,29,49,.72); }
.web-image-open { display: block; width: 100%; height: 132px; padding: 0; border: 0; background: #0b1422; cursor: pointer; }
.web-image-open img { width: 100%; height: 100%; object-fit: cover; display: block; }
.web-image-meta { display: flex; flex-direction: column; gap: 5px; padding: 9px; overflow-wrap: anywhere; }
.web-image-title { font-size: 12px; color: #e1eaf7; line-height: 1.4; }
.web-image-meta small, .web-image-lightbox-content small { font-size: 10px; color: #91a2b9; }
.web-image-meta a, .web-image-lightbox-content a { color: #83baff; font-size: 11px; text-decoration: none; }
.web-image-meta a:hover, .web-image-lightbox-content a:hover { text-decoration: underline; }
.web-image-lightbox { position: fixed; inset: 0; z-index: 9999; display: flex; align-items: center; justify-content: center; padding: 20px; background: rgba(0,0,0,.92); }
.web-image-lightbox-content { display: flex; flex-direction: column; align-items: center; gap: 10px; max-width: 900px; max-height: 90%; color: #e1eaf7; text-align: center; }
.web-image-lightbox-content img { display: block; max-width: 100%; max-height: 72vh; object-fit: contain; }
.web-image-close { position: absolute; top: 12px; right: 18px; width: 44px; height: 44px; border: 0; border-radius: 50%; background: #25364d; color: white; font-size: 28px; cursor: pointer; }
"""

# Only write after every source anchor has been validated.
shutil.copy2(app, str(app) + ".before-image-carousel")
shutil.copy2(css, str(css) + ".before-image-carousel")
app.write_text(s)
css.write_text(styles + new_styles)

print("Image carousel patch applied.")
print("Backups: App.tsx.before-image-carousel and App.css.before-image-carousel")
