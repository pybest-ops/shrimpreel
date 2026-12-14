import { Hono } from 'hono'
import { ARTICLE_GROUPS, ARTICLE_GROUP_KEYS, TOOLS, FREE_TOOLS, ARTICLES, PUBLIC_PATHS, articleLanding, articleUrlPath, isEnglishOnlyPath, STYLES, styleDurations, DEFAULT_LOCALE, LOCALES, TOOL_MODES, formatPrice, localePath, sellingPlans, site } from '#/config/site'
import type { ToolMode } from '#/config/site'
import { describeBilling, describeDuration } from '#/lib/tool-facts'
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

export { PUBLIC_PATHS }

// 落地页统计用的路径：去掉尾斜杠和语言前缀后只认公开页，其余归到 other，避免客户端传来的任意路径撑大统计表
export function landingKey(landing: string | undefined) {
  if (!landing) return 'other'
  const prefix = LOCALES.filter((locale) => locale !== DEFAULT_LOCALE).find((locale) => landing === `/${locale}` || landing.startsWith(`/${locale}/`))
  const path = (prefix ? landing.slice(prefix.length + 1) : landing).replace(/\/+$/, '') || '/'
  return PUBLIC_PATHS.includes(path) ? path : 'other'
}

// 文章用各自的日期，目录随最新文章变化，其余公开页优先使用独立日期。
function lastModified(path: string) {
  const article = ARTICLES.find((a) => articleUrlPath(a) === path)
  if (article) return article.updatedAt
  // 首页、价格和政策可单独更新，旧站沿用站点日期。
  const updated = site.seo.pageUpdatedAt?.[path] ?? site.seo.updatedAt
  const group = ARTICLE_GROUP_KEYS.find((key) => path === '/' + key)
  if (group) return [updated, ...ARTICLE_GROUPS[group].map((a) => a.updatedAt)].sort().at(-1)!
  return updated
}

function escapeXml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

// URL 与页面 canonical 同源（site.domain），避免 sitemap 与 canonical 不一致
seoRoutes.get('/sitemap.xml', (c) => {
  const urls = PUBLIC_PATHS.flatMap((path) =>
    (isEnglishOnlyPath(path) ? [DEFAULT_LOCALE] : LOCALES).map((locale) => {
      // 单语言页面不声明其他语言版本。
      const alternates = isEnglishOnlyPath(path) ? '' : [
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
        // 独立规则只作用于训练爬虫，搜索继续遵循通用组。
        ...(site.seo.blockGPTBot ? ['User-agent: GPTBot', 'Disallow: /', ''] : []),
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

  const modeName = (mode: ToolMode) => en.tool.modes[mode.id as keyof typeof en.tool.modes]?.name ?? mode.id
  // 视频按风格实际可选的时长收费，图片和音频使用工具模式。
  const modeSummaries = tool.outputKind === 'video'
    ? STYLES.map((style) => `${en.styles[style.id as keyof typeof en.styles]?.name ?? style.id}: ${styleDurations(style).map((d) => `${d.seconds}s = ${plural(d.credits, 'credit')}`).join('; ')}`)
    : TOOL_MODES.map((m) => `${modeName(m)} (${describeBilling(m.billing)})`)
  // 切换工具类型时不能沿用上一种媒体的输出格式。
  const outputFormats = [...new Set(TOOL_MODES.flatMap((m) => m.outputs.filter((o) => o.kind === tool.outputKind).map((o) => o.format)))]
  const inputFormats = tool.input.contentTypes.map(mimeShort)
  const maxMb = tool.input.maxBytes / 1024 / 1024
  const packs = site.packages.map((p) => `${plural(p.credits, 'credit')} for ${formatPrice(p.priceCents, p.currency)}`)

  const inputFact =
    tool.input.kind === 'none'
      ? 'Input: text prompt in the browser (no file upload required).'
      : `Input: ${tool.input.maxFiles === 1 ? `one ${tool.input.kind} file` : `up to ${tool.input.maxFiles} ${tool.input.kind} files`} (${inputFormats.join(', ')}, up to ${maxMb} MB${
          tool.input.maxDurationSeconds ? `, up to ${describeDuration(tool.input.maxDurationSeconds)}` : ''
        }).`

  // 只公布可从配置核实的事实，避免重复维护登录、奖励或水印承诺。
  const facts = [
    'If a job fails, the credits are refunded automatically.',
    ...site.seo.llmsFacts,
  ]
  // 同一篇文章只列一次，按实际渲染的页面类型归类。
  const articleLinks = (section?: 'compare' | 'use-cases' | 'tools') => ARTICLES.filter((a) => (articleLanding(a) ? 'tools' : a.section) === section)
    .map((a) => link(en.articles[a.key].title, articleUrlPath(a), en.articles[a.key].intro))
  // 各语言均指向公开入口，语言名称与导航共享。
  const languages = await Promise.all(LOCALES.map(async (locale) => {
    const copy = await loadContent(locale)
    return [
      link(copy.meta.homeTitle, localePath(locale, '/')),
      link(copy.meta.pricingTitle, localePath(locale, '/pricing')),
      link(copy.catalog.allTools, localePath(locale, '/tools')),
      ...(FREE_TOOLS.length ? [link(copy.catalog.freeTools, localePath(locale, '/free-tools'))] : []),
      ...(locale === DEFAULT_LOCALE ? ARTICLE_GROUP_KEYS.map((key) => link(key === 'guides' ? copy.guides.metaTitle : copy.catalog[key].title, '/' + key)) : []),
    ]
  }))
  // 没有内容的分组不生成空标题。
  const section = (title: string, lines: string[]) => lines.length ? [`## ${title}`, '', ...lines, ''] : []
  const lines = [
    `# ${site.brandName}`, '', `> ${en.meta.homeDescription}`, '',
    ...section('Product Overview', en.whatIs.paragraphs),
    ...section('Key Facts', facts.map((fact) => `- ${fact}`)),
    ...section('Supported Inputs', [inputFact]),
    ...section('Processing Modes', modeSummaries.map((mode) => `- ${mode}`)),
    ...section('Output Formats', [
      `Output: ${tool.outputKind}${outputFormats.length ? ` (${outputFormats.join(', ')})` : ''}${site.aiMetadata.enabled ? '; carries a machine-readable AI label (XMP metadata)' : ''}.`,
    ]),
    ...section('Pricing and Credits', [
      `- Credit packs (one-time purchase, credits from packs never expire): ${packs.join('; ')}.`,
      ...sellingPlans.map((p) => `- ${formatPrice(p.priceCents, p.currency)} per ${p.interval} for ${plural(p.credits, 'credit')} each month.`),
    ]),
    ...section('Privacy and Retention', [
      ...(tool.input.kind === 'none' ? [] : [retention.uploadDays > 0 ? `- Uploaded files are deleted ${plural(retention.uploadDays, 'day')} after upload.` : '- Uploaded files are kept until you delete them.']),
      retention.outputDays > 0 ? `- Processed outputs are kept for ${plural(retention.outputDays, 'day')}.` : '- Processed outputs are kept until you delete them.',
    ]),
    ...section('Tools', [
      ...TOOLS.flatMap((tool) => {
        if (!tool.slug) return []
        const copy = site.tool.outputKind === 'video' ? en.styles[tool.id as keyof typeof en.styles] : en.tool.modes[tool.id as keyof typeof en.tool.modes]
        return [link(copy.name, '/' + tool.slug, copy.tagline)]
      }),
      ...articleLinks('tools'),
    ]),
    ...section('Use Cases', articleLinks('use-cases')),
    ...section('Compare', articleLinks('compare')),
    ...section('Guides', articleLinks()),
    ...section('Frequently Asked Questions', en.faq.groups.flatMap((group) => group.items.map(({ q, a }) => `- **${q}** ${a}`))),
    ...section('Languages', languages.flat()),
    '## Optional',
    '',
    link(en.legal.terms.title, '/terms-of-service'),
    link(en.legal.privacy.title, '/privacy-policy'),
    link(en.legal.refund.title, '/refund-policy'),
    `- Contact: ${site.supportEmail}`,
  ]
  return c.body(`${lines.join('\n')}\n`, 200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' })
})
