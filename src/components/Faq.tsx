import { ArrowDownRight, ArrowRight } from 'lucide-react'
import { ARTICLES, articlePath, type ArticleKey } from '#/config/site'
import { useContent } from '#/lib/i18n'
import { LocalLink } from './ui'

// 目录只负责跳转。所有分类和答案随首份 HTML 一起显示，无需脚本或点击加载
export function Faq() {
  const f = useContent().faq
  return (
    <div className="faq-layout">
      <div className="faq-index">
        <h2 className="font-display text-4xl leading-tight">{f.title}</h2>
        <nav aria-label={f.title}>
          {f.groups.map((group, index) => (
            <a key={group.title} href={`#faq-group-${index}`}>
              {group.title}<ArrowDownRight size={16} aria-hidden />
            </a>
          ))}
        </nav>
      </div>
      <div className="space-y-10">
        {f.groups.map((group, index) => (
          <section key={group.title} id={`faq-group-${index}`}>
            <h3 className="mb-3 text-lg font-semibold text-accent-text">{group.title}</h3>
            <FaqList items={group.items} />
          </section>
        ))}
      </div>
    </div>
  )
}

// 首页、价格页和文章均直接显示问题与答案，保留问答下方的指南内链
export function FaqList({ items }: { items: Array<{ q: string; a: string; guide?: { article: ArticleKey; label: string } }> }) {
  return (
    <dl className="divide-y divide-line border-t border-line">
      {items.map((item) => (
        <div key={item.q} className="py-5 last:pb-0">
          <dt className="font-semibold">{item.q}</dt>
          <dd className="mt-2">
            <p className="leading-7 text-muted">{item.a}</p>
            {item.guide && ARTICLES.some((article) => article.key === item.guide?.article) ? (
              <LocalLink to={articlePath(item.guide.article)} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold hover:text-accent-text">
                {item.guide.label} <ArrowRight className="size-4" />
              </LocalLink>
            ) : null}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function faqJsonLd(items: { q: string; a: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.a },
    })),
  }
}
