// 结构化数据（JSON-LD）。全部由 site 配置与文案生成，上新词无需改这里。
// 注意：不要编造 aggregateRating / review，SoftwareApplication 没有评分时拿不到星级富结果，但实体信息仍会被理解。
import type { ArticleContent } from '#/content/en'
import { articleLanding, type Article, TOOL_SAMPLES, defaultStyle, localePath, sellingPlans, site, type Locale } from '#/config/site'
import { absoluteUrl, htmlLang } from './i18n'

const ORG_ID = absoluteUrl('/#organization')
const SITE_ID = absoluteUrl('/#website')

// 防止文案中的 "</script>" 提前闭合标签
export function jsonLdScript(data: unknown) {
  return { type: 'application/ld+json', children: JSON.stringify(data).replace(/</g, '\\u003c') }
}

function organization() {
  return {
    '@type': 'Organization',
    '@id': ORG_ID,
    name: site.brandName,
    url: absoluteUrl('/'),
    logo: absoluteUrl(site.logoImage ?? '/favicon.svg'),
    email: site.supportEmail,
    ...(site.seo.sameAs.length ? { sameAs: site.seo.sameAs } : {}),
  }
}

const publisherRef = { '@type': 'Organization', '@id': ORG_ID, name: site.brandName, url: absoluteUrl('/') }

function priceOf(cents: number) {
  return (cents / 100).toFixed(2)
}

// 应用本身的描述：首页和价格页共用，价格信息由各页的 offers 补充
function softwareApplication(locale: Locale, description: string) {
  return {
    '@type': 'SoftwareApplication',
    '@id': absoluteUrl('/#application'),
    name: site.brandName,
    url: absoluteUrl(localePath(locale, '/')),
    applicationCategory: 'MultimediaApplication',
    operatingSystem: 'Web',
    description,
    inLanguage: htmlLang(locale),
    publisher: { '@id': ORG_ID },
  }
}

// 首页：组织 + 网站 + 应用（免费档、积分包和在售订阅汇总成 AggregateOffer）+ 仅视频工具站时附带 VideoObject
export function homeJsonLd(locale: Locale, description: string, video: { name: string; description: string }) {
  const prices = [...(site.seo.hasFreeTier ? [0] : []), ...[...site.packages, ...sellingPlans].map((p) => p.priceCents)]
  const videoSample = TOOL_SAMPLES.find((item) => item.kind === 'video')
  const legacySample = site.tool.outputKind === 'video' ? defaultStyle.examples.aiVersions[0] : undefined
  const videoObj = videoSample
    ? { poster: videoSample.after.poster, video: videoSample.after.src }
    : legacySample
      ? { poster: legacySample.poster, video: legacySample.video }
      : undefined
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization(),
      { '@type': 'WebSite', '@id': SITE_ID, url: absoluteUrl('/'), name: site.brandName, inLanguage: htmlLang(locale), publisher: { '@id': ORG_ID } },
      {
        ...softwareApplication(locale, description),
        offers: {
          '@type': 'AggregateOffer',
          priceCurrency: site.packages[0]!.currency,
          lowPrice: priceOf(Math.min(...prices)),
          highPrice: priceOf(Math.max(...prices)),
          offerCount: prices.length,
        },
      },
      ...(videoObj
        ? [
            {
              '@type': 'VideoObject',
              name: video.name,
              description: video.description,
              thumbnailUrl: absoluteUrl(videoObj.poster),
              contentUrl: absoluteUrl(videoObj.video),
              uploadDate: `${site.seo.publishedAt}T00:00:00+00:00`,
              inLanguage: htmlLang(locale),
            },
          ]
        : []),
    ],
  }
}

// 价格页：逐项列出页面上可见的免费档、积分包和在售订阅，名称用页面文案
export function pricingJsonLd(
  locale: Locale,
  description: string,
  packNames: Record<string, { name: string }>,
  planNames: Record<string, { name: string }>,
) {
  const url = absoluteUrl(localePath(locale, '/pricing'))
  const offer = (name: string, cents: number, priceCurrency: string) => ({ '@type': 'Offer', name, price: priceOf(cents), priceCurrency, url })
  return {
    '@context': 'https://schema.org',
    ...softwareApplication(locale, description),
    offers: [
      ...(site.seo.hasFreeTier ? [offer('Free', 0, site.packages[0]!.currency)] : []),
      ...site.packages.map((p) => offer(packNames[p.id]!.name, p.priceCents, p.currency)),
      ...sellingPlans.map((p) => offer(planNames[p.id]!.name, p.priceCents, p.currency)),
    ],
  }
}

export function breadcrumbJsonLd(locale: Locale, homeName: string, items: Array<{ name: string; path: string }>) {
  const trail = [{ name: homeName, path: '/' }, ...items]
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: absoluteUrl(localePath(locale, item.path)),
    })),
  }
}

export function articleJsonLd(
  locale: Locale,
  path: string,
  text: ArticleContent,
  article: Article,
) {
  // 仅为正文中有封面和真实上传日期的视频生成媒体标记。
  const video = text.sections.flatMap((section) => section.media ?? []).flatMap((item) =>
    item.type === 'video' && item.poster && item.uploadedAt && item.src ? [{
      '@type': 'VideoObject',
      name: item.alt,
      description: item.summary ?? item.caption,
      thumbnailUrl: new URL(item.poster, absoluteUrl('/')).href,
      contentUrl: new URL(item.src, absoluteUrl('/')).href,
      uploadDate: item.uploadedAt,
    }] : [],
  )
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: text.title,
    ...(articleLanding(article) ? { about: softwareApplication(locale, text.description) } : {}),
    ...(video.length ? { video } : {}),
    description: text.description,
    inLanguage: htmlLang(locale),
    datePublished: article.publishedAt,
    dateModified: article.updatedAt,
    image: [absoluteUrl(article.cover ?? site.ogImage)],
    author: publisherRef,
    publisher: { ...publisherRef, logo: { '@type': 'ImageObject', url: absoluteUrl(site.logoImage ?? '/favicon.svg') } },
    mainEntityOfPage: absoluteUrl(localePath(locale, path)),
  }
}
