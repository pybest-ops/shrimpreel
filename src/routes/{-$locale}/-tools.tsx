import { ArrowRight } from 'lucide-react'
import { Breadcrumbs } from '#/components/ui'
import { site, type Locale } from '#/config/site'
import { toolGroups } from '#/lib/catalog'
import { getContent, pageHead, useLocale } from '#/lib/i18n'
import { listScripts } from './-list'

// 目录正文和结构化列表共用筛选结果。
function directory(locale: Locale, freeOnly: boolean) {
  const c = getContent(locale)
  return {
    path: freeOnly ? '/free-tools' : '/tools',
    title: freeOnly ? c.catalog.freeTools : c.catalog.allTools,
    intro: freeOnly ? c.catalog.freeIntro : c.catalog.toolsIntro,
    groups: toolGroups(c, locale).filter((group) => !freeOnly || group.free),
  }
}

// 目录地址按语言输出，工具收费变化不影响独立工具的规范网址。
export function directoryHead(locale: Locale, freeOnly: boolean) {
  const { path, title, intro, groups } = directory(locale, freeOnly)
  return {
    ...pageHead(locale, path, `${title} | ${site.brandName}`, intro),
    scripts: listScripts(locale, path, title, groups.flatMap((group) => group.links)),
  }
}

// 完整工具列表不受菜单推荐数量限制。
export function ToolDirectory({ freeOnly = false }: { freeOnly?: boolean }) {
  const { path, title, intro, groups } = directory(useLocale(), freeOnly)
  return (
    <div className="container-page max-w-5xl py-14">
      <Breadcrumbs items={[{ name: title, path }]} />
      <h1 className="font-display text-5xl leading-tight">{title}</h1>
      <p className="mt-4 max-w-2xl leading-7 text-muted">{intro}</p>
      {groups.map((group) => (
        <section className="mt-10" key={group.title}>
          {!freeOnly ? <h2 className="mb-4 font-display text-2xl">{group.title}</h2> : null}
          <div className="grid gap-4 sm:grid-cols-2">
            {group.links.map((entry) => (
              <a key={entry.href} href={entry.href} className="card group p-6 transition hover:border-fg/40">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-lg">{entry.label}</strong>
                  <span className="tool-cost" data-free={entry.free}>{entry.price}</span>
                </div>
                <div className="mt-3 flex items-center justify-between gap-3 text-sm text-muted">
                  {entry.description}<ArrowRight className="size-4 shrink-0 group-hover:text-accent-text" aria-hidden />
                </div>
              </a>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
