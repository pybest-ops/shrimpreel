import { ZoomIn, Scan, ImageIcon, Columns2, SquareSplitHorizontal, Maximize, Minimize, ScanEye, ArrowUpLeft } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { DISPLAY_STYLES, site, TOOL_SAMPLES, type Style } from '#/config/site'
import { useContent } from '#/lib/i18n'
import { track } from '#/lib/attribution'
import { VideoCard } from './VideoCard'
import { ShowcaseMedia } from './showcase/ShowcaseCard'

// 示例、用户上传和结果共用画布。全屏用原生对话框，保留键盘退出和焦点管理
export function ZoomView({ children, compare, note }: { children: ReactNode; compare?: boolean; note?: string }) {
  const t = useContent().studio
  const [zoomed, setZoomed] = useState(false)
  const [paired, setPaired] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const viewport = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const expandButton = useRef<HTMLButtonElement>(null)

  // 从画面中央放大，恢复时回到完整画面
  function toggleZoom() {
    setZoomed(!zoomed)
    requestAnimationFrame(() => {
      const el = viewport.current
      if (el) el.scrollTo((el.scrollWidth - el.clientWidth) / 2, (el.scrollHeight - el.clientHeight) / 2)
    })
  }

  // 同一张照片的两种查看方式，切换时回到适应窗口的比例
  const panel = (
    <div className="canvas-panel" data-zoom={zoomed} data-paired={paired}>
      <div className="canvas-toolbar">
        <div className="canvas-title">
          <ScanEye size={18} aria-hidden /><span>{t.preview}</span>
          {note ? <small>{note}</small> : null}
        </div>
        {compare ? (
          <div className="canvas-layout">
            <button type="button" title={t.split} aria-label={t.split} aria-pressed={!paired}
              onClick={() => { setPaired(false); setZoomed(false) }}>
              <SquareSplitHorizontal /><span>{t.split}</span>
            </button>
            <button type="button" title={t.paired} aria-label={t.paired} aria-pressed={paired}
              onClick={() => { setPaired(true); setZoomed(false) }}>
              <Columns2 /><span>{t.paired}</span>
            </button>
          </div>
        ) : null}
        <button type="button" className="zoom-control" onClick={toggleZoom} aria-label={zoomed ? t.fit : t.zoom} title={zoomed ? t.fit : t.zoom}>
          {zoomed ? <Scan /> : <ZoomIn />}
        </button>
        <button type="button" ref={expandButton} aria-label={expanded ? t.closeView : t.expand} title={expanded ? t.closeView : t.expand}
          onClick={() => {
            if (expanded) dialog.current?.close()
            else {
              dialog.current?.showModal()
              setExpanded(true)
              setZoomed(false)
            }
          }}>
          {expanded ? <Minimize /> : <Maximize />}
        </button>
      </div>
      <div ref={viewport} className="zoom-window" tabIndex={zoomed ? 0 : undefined}>
        <div className="zoom-surface" title={compare && !paired ? t.drag : undefined}>{children}</div>
      </div>
    </div>
  )

  return (
    <div className="zoom-view">
      {!expanded ? panel : null}
      <dialog ref={dialog} className="canvas-dialog" aria-label={t.preview} onClose={() => {
        setExpanded(false)
        setZoomed(false)
        requestAnimationFrame(() => expandButton.current?.focus({ preventScroll: true }))
      }}>
        {expanded ? panel : null}
      </dialog>
    </div>
  )
}

// 工作台仅预览示例。只有明确点击“试用示例”才把文件装入上传区
export function Preview({ modeId, style, onMode, onTry, busy, locked }: {
  // 独立页只展示这个工具可用的示例。
  locked?: boolean
  modeId: string
  style: Style
  onMode: (id: string) => void
  onTry?: (item: (typeof TOOL_SAMPLES)[number]) => void
  busy: boolean
}) {
  const c = useContent()
  const [selection, setSelection] = useState('')
  const samples = TOOL_SAMPLES.filter((item) => item.kind === site.tool.outputKind && (!locked || !item.modeId || item.modeId === modeId))
  const current = samples.find((item) => item.id === selection)
    ?? samples.find((item) => item.modeId === modeId) ?? samples[0]
  if (!current) {
    if (site.tool.outputKind !== 'video') {
      return <div className="grid min-h-44 place-content-center justify-items-center gap-4 text-muted"><ImageIcon />{c.generator.guidance}</div>
    }
    return (
      <>
        {!locked && DISPLAY_STYLES.length > 1 ? (
          <div role="tablist" aria-label={c.generator.stepStyle} className="sample-strip">
            {DISPLAY_STYLES.map((item, i) => (
              <button key={item.id} role="tab" id={`hero-tab-${item.id}`} data-testid={`hero-tab-${item.id}`}
                aria-selected={item.id === style.id} aria-controls="hero-panel" tabIndex={item.id === style.id ? 0 : -1}
                onClick={() => onMode(item.id)} onKeyDown={(event) => {
                  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
                  if (!step) return
                  event.preventDefault()
                  const next = DISPLAY_STYLES[(i + step + DISPLAY_STYLES.length) % DISPLAY_STYLES.length]!
                  onMode(next.id)
                  document.getElementById(`hero-tab-${next.id}`)?.focus()
                }}>
                {c.styles[item.id as keyof typeof c.styles].name}
              </button>
            ))}
          </div>
        ) : null}
        <div id="hero-panel" role={!locked && DISPLAY_STYLES.length > 1 ? 'tabpanel' : undefined} className="flex w-full items-center gap-3">
          <VideoCard {...style.examples.original} label={c.hero.original} className="min-w-0 flex-1" />
          {style.examples.aiVersions.map((clip) => <VideoCard key={clip.video} {...clip} label={c.hero.aiVersion} className="min-w-0 flex-1" />)}
        </div>
      </>
    )
  }
  const copy = c.tool.samples[current.id as keyof typeof c.tool.samples]
  const media = <ShowcaseMedia key={current.id} sample={current} title={copy?.title ?? current.id} trackLabels={copy?.tracks} priority />
  return (
    <>
      {current.kind === 'image' ? <ZoomView key={current.id} compare note={c.hero.creditNote}>{media}</ZoomView> : media}
      <div className="sample-strip">
        {samples.map((sample) => (
          <button key={sample.id} type="button" aria-pressed={current.id === sample.id} data-testid={`preview-sample-${sample.id}`}
            aria-label={c.tool.samples[sample.id as keyof typeof c.tool.samples]?.title ?? sample.id}
            onClick={() => {
              setSelection(sample.id)
              track('sample_select', { kind: sample.kind })
            }}>
            {sample.kind === 'image' ? <img src={sample.thumb ?? sample.after.src} alt="" /> : null}
            <span>{c.tool.samples[sample.id as keyof typeof c.tool.samples]?.title ?? sample.id}</span>
          </button>
        ))}
        {current.kind !== 'image' && c.hero.creditNote ? <span>{c.hero.creditNote}</span> : null}
        {current.tryFile && onTry ? (
          <button type="button" className="sample-apply" disabled={busy} data-testid={`try-sample-${current.id}`}
            onClick={() => onTry(current)}>
            <ArrowUpLeft size={16} />{c.studio.useSample}
          </button>
        ) : null}
      </div>
    </>
  )
}
