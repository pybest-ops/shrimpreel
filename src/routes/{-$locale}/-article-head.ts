import { faqJsonLd } from '#/components/Faq'
import { articleLanding, articleUrlPath, site, type Article, type Locale } from '#/config/site'
import { absoluteUrl, getContent, pageHead } from '#/lib/i18n'
import { articleJsonLd, breadcrumbJsonLd, jsonLdScript } from '#/lib/seo'

// 普通指南和工具落地页共用文章元信息，地址与路由和站点地图保持一致。
export function articleHead(article: Article, locale: Locale) {
  const c = getContent(locale)
  const text = c.articles[article.key]
  const path = articleUrlPath(article)
  // 文章封面可单独登记原图尺寸。
  const size = article.coverSize ?? site.seo.ogImageSize
  const head = pageHead(locale, path, `${text.seoTitle ?? text.title} | ${site.brandName}`, text.description)
  return {
    ...head,
    meta: [
      ...head.meta,
      { property: 'og:type', content: 'article' },
      { property: 'article:published_time', content: article.publishedAt },
      { property: 'article:modified_time', content: article.updatedAt },
      // 覆盖根路由的 og:image（同名 meta 去重后留下这里的）；宽高跟着重写，保证排在 og:image 后面
      ...(article.cover
        ? [
            { property: 'og:image', content: absoluteUrl(article.cover) },
            { property: 'og:image:alt', content: text.coverAlt ?? text.title },
            { property: 'og:image:width', content: String(size.width) },
            { property: 'og:image:height', content: String(size.height) },
            { name: 'twitter:image', content: absoluteUrl(article.cover) },
          ]
        : []),
    ],
    scripts: [
      jsonLdScript(articleJsonLd(locale, path, text, article)),
      jsonLdScript(breadcrumbJsonLd(locale, c.meta.breadcrumbHome, breadcrumbItems(c, text.title, path, !!articleLanding(article), article.section))),
      ...(text.faq?.length ? [jsonLdScript(faqJsonLd(text.faq))] : []),
    ],
  }
}

// 落地页的面包屑只有“首页 → 本页”，其他文章返回各自的目录
export function breadcrumbItems(c: ReturnType<typeof getContent>, title: string, path: string, landing: boolean, section?: Article['section']) {
  const parent = section ? { name: c.catalog[section].title, path: `/${section}` } : { name: c.guides.title, path: '/guides' }
  return [...(landing ? [] : [parent]), { name: title, path }]
}
