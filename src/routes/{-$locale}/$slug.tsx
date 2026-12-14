import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { Generator } from '#/components/Generator'
import { Breadcrumbs } from '#/components/ui'
import { TOOLS, articleLanding, articleUrlPath, findArticle, site, type CatalogTool, type Locale } from '#/config/site'
import { toolEntry } from '#/lib/catalog'
import { getContent, localeFromParam, pageHead, useLocale } from '#/lib/i18n'
import { breadcrumbJsonLd, jsonLdScript } from '#/lib/seo'
import { ArticleRoute } from './-article'
import { articleHead } from './-article-head'

// 独立工具和已有的工具教程保留一级地址，普通文章的旧地址永久跳转。
export const Route = createFileRoute('/{-$locale}/$slug')({
  params: {
    parse: (raw) => (TOOLS.some((tool) => tool.slug === raw.slug) || findArticle(raw.slug) ? raw : false),
  },
  loader: ({ params, location }) => {
    const tool = TOOLS.find((item) => item.slug === params.slug)
    if (tool) return { tool }
    const article = findArticle(params.slug)
    if (!article || article.section) throw notFound()
    if (!articleLanding(article)) throw redirect({ href: articleUrlPath(article) + location.searchStr, statusCode: 301 })
    return { article }
  },
  head: ({ params, loaderData }) => {
    if (!loaderData) return {}
    const locale = localeFromParam(params.locale)
    if (loaderData.article) return articleHead(loaderData.article, locale)
    const { label, description, crumbs } = toolPage(loaderData.tool, locale)
    return {
      ...pageHead(locale, '/' + params.slug, `${label} | ${site.brandName}`, description),
      scripts: [jsonLdScript(breadcrumbJsonLd(locale, getContent(locale).meta.breadcrumbHome, crumbs))],
    }
  },
  component: SlugPage,
})

// 独立工具页与菜单共用名称、描述和费用。
function toolPage(tool: CatalogTool, locale: Locale) {
  const c = getContent(locale)
  const entry = toolEntry(tool, c, locale)
  const crumbs = [{ name: c.catalog.allTools, path: '/tools' }, { name: entry.label, path: '/' + tool.slug }]
  return { ...entry, crumbs }
}

// 同一个一级路由按内容显示工作台或教程。
function SlugPage() {
  const { tool, article } = Route.useLoaderData()
  const locale = useLocale()
  if (article) return <ArticleRoute article={article} />
  const entry = toolPage(tool, locale)
  const video = site.tool.outputKind === 'video'
  return (
    <section className="studio-hero" data-hero-layout={site.tool.heroLayout}>
      <div className="container-page">
        <Breadcrumbs items={entry.crumbs} />
        <div className="studio-heading">
          <h1 className="font-display">{entry.label}</h1>
          <p>{entry.description} <span className="tool-cost" data-free={tool.free}>{entry.price}</span></p>
        </div>
        <div id="create">
          <Generator key={tool.id} locked initialModeId={video ? undefined : tool.id} styleId={video ? tool.id : undefined} />
        </div>
      </div>
    </section>
  )
}
