import { createFileRoute } from '@tanstack/react-router'
import { Files, Download, Music2, Share2, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { AiBadge, ErrorText, Spinner, StatusPill, formatDate } from '#/components/ui'
import { track } from '#/lib/attribution'
import { site } from '#/config/site'
import { api, errorCode, isActiveGeneration, type Generation, type GenerationOutput } from '#/lib/api'
import { useContent, useLocale, useLocalePath } from '#/lib/i18n'
import { captureSharePoster } from '#/lib/share-poster'
import { useSession } from '#/lib/session'

export const Route = createFileRoute('/{-$locale}/dashboard/')({
  component: FilesPage,
})

const TONES = { queued: 'muted', processing: 'warn', succeeded: 'ok', failed: 'bad', expired: 'muted', removed: 'bad' } as const

function resolvedOutputs(g: Generation): GenerationOutput[] {
  if (g.outputs?.length) return g.outputs
  if (g.status === 'succeeded' && g.videoUrl) {
    return [{ key: 'result', label: 'result', kind: 'video', contentType: 'video/mp4', url: g.videoUrl }]
  }
  return []
}

function FilesPage() {
  const c = useContent()
  const d = c.dashboard
  const locale = useLocale()
  const lp = useLocalePath()
  const { refresh } = useSession()
  const [items, setItems] = useState<Generation[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sharing, setSharing] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const data = await api<{ generations: Generation[] }>('/api/generations')
      setItems(data.generations)
      setError(null)
      return data.generations
    } catch (err) {
      setError(errorCode(err))
      return null
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // 有进行中的任务时每 5 秒刷新；结束后同步余额（失败退款）
  const hasActive = items?.some(isActiveGeneration) ?? false
  useEffect(() => {
    if (!hasActive) return
    const timer = setInterval(async () => {
      const next = await load()
      if (next && !next.some(isActiveGeneration)) await refresh()
    }, 5000)
    return () => clearInterval(timer)
  }, [hasActive, load, refresh])

  async function remove(id: string) {
    if (!confirm(d.confirmDelete)) return
    try {
      await api(`/api/generations/${id}`, { method: 'DELETE' })
      setItems((list) => list?.filter((g) => g.id !== id) ?? null)
    } catch (err) {
      setError(errorCode(err))
    }
  }

  function setShareId(id: string, shareId: string | null) {
    setItems((list) => list?.map((g) => (g.id === id ? { ...g, shareId } : g)) ?? null)
  }

  // 视频公开分享：先在浏览器里截一帧做链接预览图（失败就不带，分享页用站点默认图），再生成公开链接
  async function share(g: Generation) {
    if (!g.videoUrl || !confirm(d.confirmShare)) return
    setSharing(g.id)
    try {
      const poster = await captureSharePoster(g.videoUrl, c.common.aiGenerated)
      const { shareId } = await api<{ shareId: string }>(`/api/generations/${g.id}/share`, { method: 'POST', blob: poster ?? undefined })
      setShareId(g.id, shareId)
      setError(null)
    } catch (err) {
      setError(errorCode(err))
    } finally {
      setSharing(null)
    }
  }

  async function unshare(g: Generation) {
    if (!confirm(d.confirmStopSharing)) return
    try {
      await api(`/api/generations/${g.id}/share`, { method: 'DELETE' })
      setShareId(g.id, null)
      setCopied(null)
    } catch (err) {
      setError(errorCode(err))
    }
  }

  async function copyLink(shareId: string, id: string) {
    const url = `${window.location.origin}${lp(`/v/${shareId}`)}`
    try {
      await navigator.clipboard.writeText(url)
      setCopied(id)
    } catch {
      prompt(d.copyPrompt, url)
    }
  }

  if (!items) return error ? <ErrorText code={error} /> : <Spinner className="size-5" />
  if (!items.length) return (
    <div className="card grid justify-items-center gap-5 px-6 py-16 text-center">
      <Files className="size-10 text-accent" />
      <p className="max-w-md text-muted">{d.empty}</p>
      <a href={`${lp('/')}#create`} className="btn-primary">{d.newVideo}</a>
    </div>
  )

  const isVideoGrid = site.tool.outputKind === 'video'

  return (
    <div className="space-y-4">
      <ErrorText code={error} />
      <div
        className={`grid gap-5 ${isVideoGrid ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-2 lg:grid-cols-3'}`}
        data-testid="video-list"
      >
        {items.map((g) => {
          // 到期或下架后不保留失效的下载入口
          const outputs = g.expired || g.removed ? [] : resolvedOutputs(g)
          const soon = g.expiresAt && !g.expired && !g.removed && Date.parse(g.expiresAt) - Date.now() <= 3 * 86400_000
          const primary = outputs[0] ?? null
          const isVideo = primary?.kind === 'video'
          const isImage = primary?.kind === 'image'
          const isAudio = primary?.kind === 'audio'
          const modeLabel =
            (g.modeId ? c.tool.modes[g.modeId as keyof typeof c.tool.modes]?.name : null) ??
            (g.durationSeconds > 0 ? d.seconds(g.durationSeconds) : null)

          return (
            <div
              key={g.id}
              className="card flex flex-col overflow-hidden"
              data-testid="video-item"
              data-status={g.status}
              data-media={g.removed ? 'removed' : g.expired ? 'expired' : primary ? 'available' : 'none'}
            >
              {/* 预览区：按实际输出模态自动适配图片 / 音频（含多轨）/ 视频 */}
              {isAudio ? (
                <div className="relative space-y-2.5 bg-bg-soft p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                      <Music2 className="size-4 text-accent" aria-hidden />
                      <span className="truncate">{g.fileName ?? modeLabel ?? g.id}</span>
                    </span>
                    <AiBadge />
                  </div>
                  <div className="space-y-2">
                    {outputs.map((out) => (
                      <div key={out.key} className="space-y-1">
                        {outputs.length > 1 ? <p className="text-xs font-medium text-muted">{out.label}</p> : null}
                        <audio src={out.url} controls preload="metadata" className="h-9 w-full" data-testid={`output-audio-${out.key}`} />
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className={`relative grid place-items-center bg-bg-soft ${isVideo ? 'aspect-[9/16]' : 'aspect-[4/3]'}`}>
                  {g.status === 'succeeded' && isImage && primary ? (
                    <>
                      <AiBadge />
                      <img
                        src={primary.url}
                        alt={g.fileName ?? modeLabel ?? ''}
                        loading="lazy"
                        className="size-full object-cover"
                        data-testid="output-image"
                      />
                    </>
                  ) : g.status === 'succeeded' && isVideo && primary ? (
                    <>
                      <AiBadge />
                      <video src={primary.url} controls playsInline preload="metadata" className="size-full bg-black object-contain" />
                    </>
                  ) : isActiveGeneration(g) ? (
                    <Spinner className="size-6 text-muted" />
                  ) : g.removed || g.expired ? (
                    <span className="px-4 text-center text-sm text-muted">{g.removed ? d.removed : d.expired}</span>
                  ) : (
                    <span className="px-4 text-center text-sm text-muted">{g.refunded ? d.refundedNote : d.status.failed}</span>
                  )}
                </div>
              )}

              <div className="flex flex-1 flex-col space-y-2 p-4">
                <div className="flex items-center justify-between gap-2">
                  {(() => {
                    const shown = g.removed ? 'removed' : g.expired ? 'expired' : g.status
                    return <StatusPill tone={TONES[shown]}>{d.status[shown] ?? shown}</StatusPill>
                  })()}
                  <span className="text-xs text-muted">
                    {modeLabel ? `${modeLabel} · ` : ''}
                    {c.nav.credits(g.creditsCost)}
                  </span>
                </div>
                {g.fileName && !isAudio ? <p className="truncate text-xs font-medium text-fg">{g.fileName}</p> : null}
                <p className="text-xs text-muted">{formatDate(g.createdAt, locale)}</p>
                {soon ? <p className="text-sm font-semibold text-amber-700 dark:text-amber-300">{c.studio.soon}</p> : null}
                {g.expiresAt && !g.expired && !g.removed ? <p className="text-xs text-muted">{d.expiresOn(formatDate(g.expiresAt, locale))}</p> : null}
                {g.status === 'failed' && g.refunded ? <p className="text-xs text-emerald-700 dark:text-emerald-400">{d.refundedNote}</p> : null}
                {!isActiveGeneration(g) ? (
                  <div className="mt-auto flex flex-wrap gap-2 pt-2">
                    {!g.removed && (g.expired || g.status === 'failed') ? (
                      <a href={`${lp('/')}#create`} className="btn-primary px-3 py-1.5 text-xs">{d.newVideo}</a>
                    ) : null}
                    {outputs.map((out) => (
                      <a
                        key={out.key}
                        href={`${out.url}?download=1`}
                        className="btn-primary px-3 py-1.5 text-xs"
                        download
                        onClick={() => track('result_download', { kind: out.kind })}
                        data-testid={outputs.length === 1 ? 'output-download' : `output-download-${out.key}`}
                      >
                        <Download className="size-3.5" /> {outputs.length > 1 ? out.label : d.download}
                      </a>
                    ))}
                    {isVideo && g.videoUrl && site.share.enabled && !g.shareId ? (
                      <button
                        type="button"
                        className="btn-ghost px-3 py-1.5 text-xs"
                        onClick={() => share(g)}
                        disabled={sharing === g.id}
                        data-testid="share-button"
                      >
                        {sharing === g.id ? <Spinner className="size-3.5" /> : <Share2 className="size-3.5" />} {d.share}
                      </button>
                    ) : null}
                    <button type="button" className="btn-ghost px-3 py-1.5 text-xs" onClick={() => remove(g.id)}>
                      <Trash2 className="size-3.5" /> {d.delete}
                    </button>
                  </div>
                ) : null}
                {isVideo && g.videoUrl && g.shareId ? (
                  <div className="space-y-1.5 rounded-lg bg-bg-soft p-2.5 text-xs" data-testid="share-controls">
                    <p className="text-muted">{d.sharedNote}</p>
                    <div className="flex flex-wrap gap-x-3 gap-y-1">
                      <a href={lp(`/v/${g.shareId}`)} target="_blank" rel="noopener" className="underline underline-offset-2" data-testid="share-link">
                        {d.openSharePage}
                      </a>
                      <button type="button" className="underline underline-offset-2" onClick={() => copyLink(g.shareId!, g.id)}>
                        {copied === g.id ? d.linkCopied : d.copyLink}
                      </button>
                      <button type="button" className="underline underline-offset-2" onClick={() => unshare(g)} data-testid="stop-sharing">
                        {d.stopSharing}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
