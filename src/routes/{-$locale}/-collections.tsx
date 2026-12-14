import { notFound, redirect } from '@tanstack/react-router'
import { ArticleCards } from '#/components/ArticleCards'
import { Breadcrumbs } from '#/components/ui'
import { ARTICLE_GROUPS, articleLanding, articleUrlPath, site, type ArticleGroup } from '#/config/site'
import { getContent, pageHead } from '#/lib/i18n'
import { listScripts } from './-list'

// 目录和详情只保留英文。先核对栏目和地址，再处理旧语言前缀。
export function checkCollection(key: ArticleGroup, locale: string | undefined, search: string) {
  if (!ARTICLE_GROUPS[key].length) throw notFound()
  if (locale) throw redirect({ href: '/' + key + search, statusCode: 301 })
}

// 详情页不能经其他栏目或错误的语言地址重复收录。
export function loadEntry(key: ArticleGroup, params: { slug: string; locale?: string }, search: string) {
  const article = ARTICLE_GROUPS[key].find((a) => a.slug === params.slug)
  if (!article || articleLanding(article)) throw notFound()
  if (params.locale) throw redirect({ href: articleUrlPath(article) + search, statusCode: 301 })
  return { article }
}

// 页面和搜索结果共用栏目标题。
function collectionText(key: ArticleGroup) {
  const c = getContent('en')
  if (key === 'guides') return c.guides
  const copy = c.catalog[key]
  return { ...copy, description: copy.intro, metaTitle: `${site.brandName} | ${copy.title}` }
}

// 结构化列表与文章卡片使用相同的顺序和地址。
export function collectionHead(key: ArticleGroup) {
  const c = getContent('en')
  const copy = collectionText(key)
  const items = ARTICLE_GROUPS[key].map((a) => ({ label: c.articles[a.key].title, href: articleUrlPath(a) }))
  return {
    ...pageHead('en', '/' + key, copy.metaTitle, copy.description),
    scripts: listScripts('en', '/' + key, copy.title, items),
  }
}

// 阅读型目录复用指南卡片。
export function CollectionPage({ group }: { group: ArticleGroup }) {
  const copy = collectionText(group)
  return (
    <div className="container-page max-w-4xl py-16">
      <Breadcrumbs items={[{ name: copy.title, path: '/' + group }]} />
      <h1 className="font-display text-5xl leading-tight">{copy.title}</h1>
      <p className="mt-4 max-w-2xl text-lg leading-8 text-muted">{copy.intro}</p>
      <div className="mt-10">
        <ArticleCards articles={ARTICLE_GROUPS[group]} headingLevel={2} />
      </div>
    </div>
  )
}
