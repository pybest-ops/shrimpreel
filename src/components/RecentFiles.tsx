import { useEffect, useState } from 'react'
import { ArrowRight, Download, FileAudio, Film, FileImage } from 'lucide-react'
import { api, isActiveGeneration, type Generation } from '#/lib/api'
import { track } from '#/lib/attribution'
import { useContent, useLocale } from '#/lib/i18n'
import { useSession } from '#/lib/session'
import { formatDate, LocalLink } from './ui'

// 首页只展示当前账号最近三项，有未完成任务时才继续刷新
export function RecentFiles({ revision }: { revision: number }) {
  const { user } = useSession()
  const c = useContent()
  const locale = useLocale()
  const [recent, setRecent] = useState<{ owner: string; items: Generation[] }>()
  const owner = user?.id
  useEffect(() => {
    if (!owner) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    async function load(id: string) {
      const data = await api<{ generations: Generation[] }>('/api/generations').catch(() => null)
      if (stopped || !data) return
      const items = data.generations.slice(0, 3)
      setRecent({ owner: id, items })
      if (items.some(isActiveGeneration)) timer = setTimeout(() => void load(id), 5000)
    }
    void load(owner)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [owner, revision])
  if (!recent || recent.owner !== owner || !recent.items.length) return null
  return (
    <section className="mt-8">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-display text-xl">{c.studio.recent}</h2>
        <LocalLink to="/dashboard" className="flex items-center gap-2 text-sm text-accent-text">{c.studio.all} <ArrowRight size={16} /></LocalLink>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {recent.items.map((task) => {
          const state = task.expired ? 'expired' : task.removed ? 'removed' : task.status
          // 优先显示处理模式，临近到期时提醒下载
          const mode = task.modeId ? c.tool.modes[task.modeId as keyof typeof c.tool.modes]?.name : null
          const soon = state === 'succeeded' && task.expiresAt && Date.parse(task.expiresAt) - Date.now() <= 3 * 86400_000
          const output = task.outputs?.[0]
          const url = state === 'succeeded' ? output?.url ?? task.videoUrl : null
          const Icon = output?.kind === 'audio' ? FileAudio : task.videoUrl ? Film : FileImage
          return (
            <div className="card flex min-w-0 items-center gap-3 p-3" key={task.id}>
              <LocalLink to="/dashboard" className="flex min-w-0 flex-1 items-center gap-3">
                {url && output?.kind === 'image' ? <img src={url} loading="lazy" alt="" className="size-14 rounded-lg object-cover" /> : <Icon className="shrink-0 text-muted" />}
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{task.fileName || formatDate(task.createdAt, locale)}</span>
                  <span className="text-xs text-muted">{mode ? `${mode} · ` : ''}{soon ? c.studio.soon : c.dashboard.status[state]}</span>
                </span>
              </LocalLink>
              {url && !task.outputs?.[1] ? <a className="grid size-11 place-items-center text-accent-text" href={url + '?download=1'} download aria-label={c.dashboard.download} onClick={() => track('result_download', { source: 'recent' })}><Download size={18} /></a> : null}
            </div>
          )
        })}
      </div>
    </section>
  )
}
