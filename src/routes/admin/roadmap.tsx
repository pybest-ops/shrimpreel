import { createFileRoute } from '@tanstack/react-router'
import { ChevronDown, Circle, CircleCheck } from 'lucide-react'
import { AdminPage, LoadState, useAdminData } from '#/components/admin'
import { formatDay, StatusPill } from '#/components/ui'
import type { DevelopmentPlanItem } from '#/content/development-plan'

export const Route = createFileRoute('/admin/roadmap')({
  component: DevelopmentRoadmap,
})

// 后台可见的待办状态，和任务本身的文案分开维护。
const pendingLabels = {
  planned: '待开发',
  in_progress: '开发中',
  ready: '待上线',
}

// 优先级的展示文案和排序顺序。
const priorities = {
  high: { label: '高优先级', rank: 0 },
  medium: { label: '中优先级', rank: 1 },
  low: { label: '低优先级', rank: 2 },
}

// 未完成按优先级排序，同级保留排期顺序，已完成按日期倒序。
function DevelopmentRoadmap() {
  const { data, error, loading } = useAdminData<{ items: DevelopmentPlanItem[] }>('/api/admin/roadmap')
  const pending = data?.items.filter((item) => item.status !== 'done')
    .sort((a, b) => priorities[a.priority].rank - priorities[b.priority].rank) ?? []
  const completed = data?.items.filter((item) => item.status === 'done')
    .sort((a, b) => b.completedOn.localeCompare(a.completedOn)) ?? []

  return (
    <AdminPage title="开发计划">
      <LoadState loading={loading} error={error} />
      {data && (
        <div className="max-w-3xl space-y-4">
          <section className="card" aria-labelledby="roadmap-pending">
            <div className="flex items-center justify-between gap-3 px-5 py-4">
              <h2 id="roadmap-pending" className="font-semibold">未完成</h2>
              <span className="text-sm tabular-nums text-muted">{pending.length} 项</span>
            </div>
            {pending.length ? (
              <ol className="divide-y divide-line border-t border-line">
                {pending.map((item) => (
                  <li key={item.id} className="flex items-start gap-3 px-5 py-4">
                    <Circle aria-hidden="true" className="mt-1 size-4 shrink-0 text-muted" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <h3 className="font-medium">{item.title}</h3>
                        <StatusPill tone={item.priority === 'high' ? 'warn' : 'muted'}>{priorities[item.priority].label}</StatusPill>
                        <StatusPill tone={item.status === 'planned' ? 'muted' : 'warn'}>{pendingLabels[item.status]}</StatusPill>
                      </div>
                      <p className="mt-1 text-sm leading-6 text-muted">{item.summary}</p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : <p className="border-t border-line px-5 py-4 text-sm text-muted">暂无未完成事项</p>}
          </section>
          <details className="card group">
            <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
              <span className="flex-1 font-semibold">已完成</span>
              <span className="text-sm tabular-nums text-muted">{completed.length} 项</span>
              <ChevronDown aria-hidden="true" className="size-4 text-muted group-open:rotate-180" />
            </summary>
            {completed.length ? (
              <ul className="divide-y divide-line border-t border-line">
                {completed.map((item) => (
                  <li key={item.id} className="flex items-start gap-3 px-5 py-4">
                    <CircleCheck aria-hidden="true" className="mt-1 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <h3 className="font-medium">{item.title}</h3>
                        <time dateTime={item.completedOn} className="text-sm tabular-nums text-muted">{formatDay(item.completedOn, 'zh')}</time>
                      </div>
                      <p className="mt-1 text-sm leading-6 text-muted">{item.summary}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="border-t border-line px-5 py-4 text-sm text-muted">暂无已完成事项</p>}
          </details>
        </div>
      )}
    </AdminPage>
  )
}
