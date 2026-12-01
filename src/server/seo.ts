import { Hono } from 'hono'
import { ARTICLES, DEFAULT_LOCALE, LOCALES, TOOL_MODES, formatPrice, localePath, sellingPlans, site } from '#/config/site'
import type { BillingRule, ToolMode } from '#/config/site'
import { absoluteUrl, loadContent } from '#/lib/i18n'
import type { AppContext } from './types'
import { isIndexable } from './util'

export const seoRoutes = new Hono<AppContext>()

// IndexNow 验证文件：site.seo.indexNowKey 非空时在 /<key>.txt 返回 key 本身（npm run seo:indexnow 用它提交 URL）
const INDEXNOW_PATH = site.seo.indexNowKey ? `/${site.seo.indexNowKey}.txt` : null

// server.ts 用它决定交给 Hono 还是 TanStack
export function isSeoPath(pathname: string) {
  return pathname === '/sitemap.xml' || pathname === '/robots.txt' || pathname === '/llms.txt' || pathname === INDEXNOW_PATH
}

const ARTICLE_PATHS = ARTICLES.map((article) => `/${article.slug}`)

// 可被索引的公开页面（账户、结账、后台页都带 noindex，不进 sitemap）
export const PUBLIC_PATHS = ['/', '/pricing', '/guides', '/contact', '/report', ...(site.aiMetadata.enabled ? ['/verify'] : []), '/privacy-policy', '/terms-of-service', '/refund-policy', ...ARTICLE_PATHS]

// 落地页统计用的路径：去掉尾斜杠和语言前缀后只认公开页，其余归到 other，避免客户端传来的任意路径撑大统计表
export function landingKey(landing: string | undefined) {
  if (!landing) return 'other'
  const prefix = LOCALES.filter((locale) => locale !== DEFAULT_LOCALE).find((locale) => landing === `/${locale}` || landing.startsWith(`/${locale}/`))
  const path = (prefix ? landing.slice(prefix.length + 1) : landing).replace(/\/+$/, '') || '/'
  return PUBLIC_PATHS.includes(path) ? path : 'other'
}

// lastmod 按页面取：文章用各自的 updatedAt，/guides 随最新文章变化，其余页面用 site.seo.updatedAt
function lastModified(path: string) {
  const article = ARTICLES.find((a) => `/${a.slug}` === path)
  if (article) return article.updatedAt
  if (path === '/guides') return [site.seo.updatedAt, ...ARTICLES.map((a) => a.updatedAt)].sort().at(-1)!
  return site.seo.updatedAt
}

function escapeXml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

// URL 与页面 canonical 同源（site.domain），避免 sitemap 与 canonical 不一致
seoRoutes.get('/sitemap.xml', (c) => {
  const urls = PUBLIC_PATHS.flatMap((path) =>
    LOCALES.map((locale) => {
      const alternates = [
        ...LOCALES.map((alt) => `<xhtml:link rel="alternate" hreflang="${alt}" href="${escapeXml(absoluteUrl(localePath(alt, path)))}"/>`),
        `<xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(absoluteUrl(localePath(DEFAULT_LOCALE, path)))}"/>`,
      ].join('')
      return `<url><loc>${escapeXml(absoluteUrl(localePath(locale, path)))}</loc><lastmod>${lastModified(path)}</lastmod>${alternates}</url>`
    }),
  )
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('\n')}
</urlset>`
  return c.body(xml, 200, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' })
})

if (INDEXNOW_PATH) {
  seoRoutes.get(INDEXNOW_PATH, (c) => c.text(site.seo.indexNowKey, 200, { 'Cache-Control': 'public, max-age=86400' }))
}

// 只有正式站（APP_ENV=production）允许抓取；staging 和本地整体禁止，避免与正式站重复收录
seoRoutes.get('/robots.txt', (c) => {
  const body = isIndexable(c.env)
    ? [
        'User-agent: *',
        'Allow: /',
        'Disallow: /api/',
        'Disallow: /admin',
        ...LOCALES.map((locale) => `Disallow: ${localePath(locale, '/checkout/')}`),
        '',
        `Sitemap: ${absoluteUrl('/sitemap.xml')}`,
      ].join('\n')
    : ['User-agent: *', 'Disallow: /'].join('\n')
  return c.text(`${body}\n`, 200, { 'Cache-Control': 'public, max-age=3600' })
})

// llms.txt（https://llmstxt.org/）：给 AI 搜索引用本站的摘要。内容全部由 site.tool 配置和英文文案生成，
// 事实句只写配置里确实有的字段，避免 AI 把格式、模式、价格说错；配置推不出来的由站点写在 site.seo.llmsFacts
seoRoutes.get('/llms.txt', async (c) => {
  const en = await loadContent('en')
  const link = (title: string, path: string, note?: string) => `- [${title}](${absoluteUrl(path)})${note ? `: ${note}` : ''}`
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
  const { tool, retention } = site

  const mimeShort = (mime: string) => {
    const map: Record<string, string> = {
      'image/jpeg': 'JPG',
      'image/png': 'PNG',
      'image/webp': 'WebP',
      'audio/mpeg': 'MP3',
      'audio/wav': 'WAV',
      'audio/mp4': 'M4A',
      'audio/flac': 'FLAC',
      'audio/ogg': 'OGG',
      'video/mp4': 'MP4',
      'video/quicktime': 'MOV',
      'video/webm': 'WebM',
    }
    return map[mime] ?? mime.split('/')[1]?.toUpperCase() ?? mime
  }

  const billingSummary = (rule: BillingRule) => {
    if (rule.type === 'fixed') return `${plural(rule.credits, 'credit')} per run`
    if (rule.type === 'per_minute') return `${plural(rule.creditsPerMinute, 'credit')} per minute`
    return rule.tiers.map((t) => `${t.id}: ${plural(t.credits, 'credit')}`).join('; ')
  }

  const modeName = (mode: ToolMode) => en.tool.modes[mode.id as keyof typeof en.tool.modes]?.name ?? mode.id
  const modeSummaries = TOOL_MODES.map((m) => `${modeName(m)} (${billingSummary(m.billing)})`)
  const outputFormats = [...new Set(TOOL_MODES.flatMap((m) => m.outputs.map((o) => o.format)))]
  const inputFormats = tool.input.contentTypes.map(mimeShort)
  const maxMb = Math.round(tool.input.maxBytes / 1024 / 1024)
  const packs = site.packages.map((p) => `${plural(p.credits, 'credit')} for ${formatPrice(p.priceCents, p.currency)}`)

  const inputFact =
    tool.input.kind === 'none'
      ? 'Input: text prompt in the browser (no file upload required).'
      : `Input: ${tool.input.maxFiles === 1 ? `one ${tool.input.kind} file` : `up to ${tool.input.maxFiles} ${tool.input.kind} files`} (${inputFormats.join(', ')}, up to ${maxMb} MB${
          tool.input.maxDurationSeconds ? `, up to ${Math.round(tool.input.maxDurationSeconds / 60)} minutes` : ''
        }).`

  const facts = [
    inputFact,
    `Modes & cost: ${modeSummaries.join('; ')}.`,
    `Output: ${tool.outputKind} (${outputFormats.join(', ')}) without a visible watermark${site.aiMetadata.enabled ? '; carries a machine-readable AI label (XMP metadata)' : ''}.`,
    `Credit packs (one-time purchase, credits from packs never expire): ${packs.join('; ')}.`,
    ...(sellingPlans.length > 0
      ? [`Subscriptions: ${sellingPlans.map((p) => `${formatPrice(p.priceCents, p.currency)} per ${p.interval} for ${plural(p.credits, 'credit')} each month`).join('; ')}.`]
      : []),
    'If a job fails, the credits are refunded automatically.',
    retention.outputDays > 0 ? `Processed outputs are kept for ${retention.outputDays} days.` : 'Processed outputs are kept until the user deletes them.',
    'Sign-in: Google account or email verification code.',
    ...site.seo.llmsFacts,
  ]

  const lines = [
    `# ${site.brandName}`,
    '',
    `> ${en.meta.homeDescription}`,
    '',
    '## Key facts',
    '',
    ...facts.map((fact) => `- ${fact}`),
    '',
    '## Pages',
    '',
    link(en.meta.homeTitle, '/', en.meta.homeDescription),
    link(en.meta.pricingTitle, '/pricing', en.meta.pricingDescription),
    link(en.guides.metaTitle, '/guides', en.guides.description),
    '',
    '## Guides',
    '',
    ...ARTICLES.map((article) => link(en.articles[article.key].title, `/${article.slug}`, en.articles[article.key].description)),
    '',
    '## Optional',
    '',
    ...LOCALES.filter((locale) => locale !== DEFAULT_LOCALE).map((locale) => link(`Home (${locale})`, localePath(locale, '/'))),
    link(en.legal.terms.title, '/terms-of-service'),
    link(en.legal.privacy.title, '/privacy-policy'),
    link(en.legal.refund.title, '/refund-policy'),
    `- Contact: ${site.supportEmail}`,
  ]
  return c.body(`${lines.join('\n')}\n`, 200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' })
})
