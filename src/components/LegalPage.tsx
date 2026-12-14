import type { Content } from '#/content/en'
import { useRouterState } from '@tanstack/react-router'
import { site } from '#/config/site'
import { stripLocale, useContent } from '#/lib/i18n'

type Doc = Content['legal']['privacy']

export function LegalPage({ doc }: { doc: (c: Content) => Doc }) {
  const c = useContent()
  const page = doc(c)
  // 政策的展示日期与站点地图共用页面设置。
  const path = useRouterState({ select: (s) => stripLocale(s.location.pathname) })
  return (
    <article className="container-page grid items-start gap-8 py-16 lg:grid-cols-[15rem_1fr] lg:gap-16">
      <nav aria-label={c.studio.contents} className="card hidden p-5 lg:sticky lg:top-24 lg:grid lg:gap-3">
        <strong>{c.studio.contents}</strong>
        {page.sections.map((section, i) => <a className="text-sm text-muted hover:text-accent-text" key={section.h} href={`#section-${i}`}>{section.h}</a>)}
      </nav>
      <div className="mx-auto max-w-3xl">
      <h1 className="font-display text-5xl">{page.title}</h1>
      <p className="mt-3 text-sm text-muted">
        {c.common.lastUpdated}: {site.seo.pageUpdatedAt?.[path] ?? c.legal.updated}
      </p>
      <div className="prose-article mt-8">
        {page.sections.map((section, i) => (
          <section key={section.h} id={`section-${i}`}>
            <h2>{section.h}</h2>
            {section.p.map((text) => (
              <p key={text}>{text}</p>
            ))}
          </section>
        ))}
      </div>
      </div>
    </article>
  )
}
