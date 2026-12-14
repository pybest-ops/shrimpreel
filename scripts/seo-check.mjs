#!/usr/bin/env node
// SEO 自检：抓取正在运行的站点（默认本地 dev），检查 SSR 输出的基础 SEO 是否齐全。
// 用法：
//   npm run seo:check                                   # 检查 http://127.0.0.1:3000
//   npm run seo:check -- --base https://your-domain.com --production   # 上线后检查正式站
// 页面列表取自 /sitemap.xml，规则取自 src/config/site.ts。有 error 时退出码为 1。
// 报告写入 .tmp/seo-check/report.md 与 report.json（--out 可改目录）。
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { en } from '../src/content/en.ts'
import { zh } from '../src/content/zh.ts'
import { describeBilling } from '../src/lib/tool-facts.ts'
import { ARTICLE_GROUPS, ARTICLE_GROUP_KEYS, TOOLS, FREE_TOOLS, toolHref, ARTICLES, DEFAULT_LOCALE, LOCALES, PUBLIC_PATHS, STYLES, TOOL_MODES, articleLanding, articleUrlPath, articleWorkspace, isEnglishOnlyPath, formatPrice, localePath, sellingPlans, site, styleDurations } from '../src/config/site.ts'

const REQUIRED_JSONLD = {
  home: ['Organization', 'WebSite', 'SoftwareApplication', 'FAQPage'],
  article: ['Article', 'BreadcrumbList'],
  guides: ['BreadcrumbList', 'ItemList'],
  tools: ['BreadcrumbList', 'ItemList'],
  tool: ['BreadcrumbList'],
  pricing: ['BreadcrumbList', 'SoftwareApplication'],
}
// Google 结果页标题约 600px、描述约 920px；按"半角=1、全角=2"估算宽度
const TITLE_MAX = 60
const TITLE_MIN = 15
const DESC_MAX = 160
const DESC_MIN = 70

function displayWidth(text) {
  let width = 0
  for (const ch of text) width += /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/.test(ch) ? 2 : 1
  return width
}

function decode(text) {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
}

function attr(tag, name) {
  const match = tag.match(new RegExp(`\\s${name}="([^"]*)"`, 'i'))
  return match ? decode(match[1]) : null
}

function metaContent(html, key, value) {
  for (const [tag] of html.matchAll(/<meta\s[^>]*>/gi)) {
    if (attr(tag, key) === value) return attr(tag, 'content')
  }
  return null
}

function visibleText(html) {
  return decode(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim()
}

function innerText(fragment) {
  return decode(fragment.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()
}

function jsonLdTypes(html, report) {
  const types = []
  // 页面上的 script 都带 CSP nonce 等属性，不能按固定写法匹配
  for (const [, body] of html.matchAll(/<script\b[^>]*\btype="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(body)
      for (const node of data['@graph'] ?? [data]) types.push(node['@type'])
    } catch (error) {
      report('error', 'JSON-LD 无法解析', String(error))
    }
  }
  return types
}

// 用站点配置枚举真正的公开目标，检查语言前缀及返回链接。
const publicPages = new Map(PUBLIC_PATHS.flatMap((path) =>
  (isEnglishOnlyPath(path) ? [DEFAULT_LOCALE] : LOCALES).map((locale) => [localePath(locale, path), { locale, path }]),
))
const copies = { en: en(site), zh: zh(site) }

// 同一个检查项只进入一个报告分组。
const groups = ['技术 SEO', '文章质量', '内链关系', '结构化数据', 'GEO', '上线配置']

// 每个分享图只请求一次。只读取本次检查站点的媒体，不跟随外域或重定向。
async function coverSize(base, path) {
  const url = new URL(path, base)
  if (url.origin !== new URL(base).origin) return null
  const response = await fetch(url, { redirect: 'manual' })
  if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) return null
  const { default: sharp } = await import('sharp')
  return sharp(Buffer.from(await response.arrayBuffer())).metadata()
}

// 检查页面真实输出和配置引用，避免页脚链接掩盖正文或目录断链。
function checkArticle(article, locale, html, anchors, report) {
  const text = copies[locale].articles[article.key]
  const answer = innerText(html.match(/<p\b[^>]*data-guide-answer[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? '')
  if (!text?.intro?.trim() || !answer) report('error', '文章缺少核心引言', '', '文章质量')
  else report('info', '人工复核首段是否直接回答标题', answer, '文章质量')
  // 即使不执行脚本，读者也能从文章首尾直接打开对应语言的首页工作台。
  const workspace = articleWorkspace(article, locale).href
  if (html.includes('data-testid="generator"')) report('error', '文章不应内嵌工作台', article.key, '文章质量')
  for (const position of ['top', 'bottom']) {
    if (!anchors.some((a) => attr(a, 'data-workspace-link') === position && attr(a, 'href') === workspace)) {
      report('error', '文章缺少正确的工具入口', `${position} → ${workspace}`, '内链关系')
    }
  }
  const targets = text?.sections.flatMap((section) => section.links ?? []) ?? []
  if (!targets.length && ARTICLES.length > 1) report('info', '可在正文补充相关指南链接', '', '内链关系')
  const seen = new Set()
  for (const link of targets) {
    const target = ARTICLES.find((a) => a.key === link.article)
    if (!target || target === article || !link.label.trim() || seen.has(link.article)) {
      report('error', '正文链接不存在、自链、重复或没有文字', link.article, '内链关系')
    } else if (!anchors.some((a) => attr(a, 'data-guide-link') === target.key && attr(a, 'href') === localePath(locale, articleUrlPath(target)))) {
      report('error', '正文链接缺失或语言错误', link.article, '内链关系')
    }
    seen.add(link.article)
  }
}

// 核对部署返回的机器可读摘要，避免本地配置已更新而远端仍在输出旧费率。
function checkFacts(text, production, report) {
  if (text.split('\n')[0] !== `# ${site.brandName}`) report('error', 'llms.txt 品牌与配置不一致')
  if (production && /example\.com\b|TODO\(site\)|\{\{[^}]+\}\}/i.test(text)) report('error', 'llms.txt 仍有模板占位内容')
  const modes = site.tool.outputKind === 'video'
    ? STYLES.map((style) => `${copies.en.styles[style.id]?.name ?? style.id}: ${styleDurations(style).map((d) => `${d.seconds}s = ${d.credits} credit${d.credits === 1 ? '' : 's'}`).join('; ')}`)
    : TOOL_MODES.map((m) => `${copies.en.tool.modes[m.id]?.name ?? m.id} (${describeBilling(m.billing)})`)
  const body = text.split('## Processing Modes\n')[1]?.split('\n## ')[0]?.trim()
  if (body !== modes.map((m) => `- ${m}`).join('\n')) report('error', 'llms.txt 模式或计费与配置不一致')
  const pricing = text.split('## Pricing and Credits\n')[1]?.split('\n## ')[0] ?? ''
  // 对比整个清单，避免把 120 积分误判为 20 积分或漏掉已经下架的套餐。
  const packs = site.packages.map((p) => `${p.credits} credit${p.credits === 1 ? '' : 's'} for ${formatPrice(p.priceCents, p.currency)}`)
  if (pricing.trim().split('\n')[0].split(': ').at(-1) !== `${packs.join('; ')}.`) report('error', 'llms.txt 积分包与配置不一致')
  const plans = sellingPlans.map((p) => `- ${formatPrice(p.priceCents, p.currency)} per ${p.interval} for ${p.credits} credit${p.credits === 1 ? '' : 's'} each month.`)
  if (pricing.trim().split('\n').slice(1).join('\n') !== plans.join('\n')) report('error', 'llms.txt 订阅与配置不一致')
  // 各语言首页、套餐和目录都要有可直接访问的链接。
  const languages = text.split('## Languages\n')[1]?.split('\n## ')[0] ?? ''
  for (const locale of LOCALES) {
    for (const path of ['/', '/pricing', '/tools', ...(FREE_TOOLS.length ? ['/free-tools'] : []), ...ARTICLE_GROUP_KEYS.map((key) => '/' + key)]) {
      if (isEnglishOnlyPath(path) && locale !== DEFAULT_LOCALE) continue
      const target = localePath(locale, path)
      const url = `https://${site.domain}${target === '/' ? '' : target}`
      if (!languages.includes(`(${url})`)) report('error', 'llms.txt 缺少语言入口', url)
    }
  }
  for (const article of ARTICLES) {
    const block = articleLanding(article) ? 'Tools' : article.section === 'compare' ? 'Compare' : article.section === 'use-cases' ? 'Use Cases' : 'Guides'
    if (!text.split(`## ${block}\n`)[1]?.split('\n## ')[0].includes(`(https://${site.domain}${articleUrlPath(article)})`)) {
      report('error', 'llms.txt 指南缺少链接或分组错误', article.slug)
    }
  }
}

// 核对模板输出的整站禁抓规则。具体路径及 CDN 拦截仍需在正式站复核。
function checkRobots(text, origin, production, report) {
  // 专属组优先于通用组，单独限制训练不应误报为禁止搜索。
  const blocked = new Map()
  // 一个规则组可以连续声明多个爬虫，组间也可能没有空行。
  const agents = []
  let hasRules = false
  for (const line of text.split('\n')) {
    const directive = line.split('#')[0].trim().toLowerCase().match(/^(user-agent|allow|disallow):\s*(.*)$/)
    if (!directive) continue
    const [, key, value] = directive
    if (key === 'user-agent') {
      if (hasRules) agents.length = 0
      agents.push(value)
      hasRules = false
    } else {
      hasRules = true
      for (const agent of agents) blocked.set(agent, blocked.get(agent) || (key === 'disallow' && value === '/'))
    }
  }
  if (!production && blocked.get('*')) {
    report('info', 'robots.txt 禁止全部抓取', '非生产环境的预期行为')
    return
  }
  for (const bot of ['Googlebot', 'Bingbot', 'OAI-SearchBot']) {
    if (blocked.get(bot.toLowerCase()) ?? blocked.get('*')) report('error', `robots.txt 禁止 ${bot} 抓取公开页`)
  }
  if (production && Boolean(blocked.get('gptbot')) !== Boolean(site.seo.blockGPTBot)) {
    report('warn', 'GPTBot 训练抓取规则与配置不一致')
  }
  if (!text.includes(`${origin}/sitemap.xml`)) report('warn', 'robots.txt 未声明 sitemap')
}

async function fetchText(url, init) {
  const response = await fetch(url, { redirect: 'manual', ...init })
  return { response, text: await response.text() }
}

export async function runSeoCheck({ base = 'http://127.0.0.1:3000', production = false } = {}) {
  base = base.replace(/\/+$/, '')
  const findings = []
  const pages = []
  // 记录非自身入链和已读图片，避免重复检查。
  const incoming = new Set()
  const covers = new Map()
  const add = (where, category = groups[0]) => (level, check, detail = '', group = category) => findings.push({ level, group, where, check, detail })

  // 1. 配置
  const cfg = add('config', '上线配置')
  if (!site.domain || site.domain === 'example.com' || site.domain.includes('localhost')) {
    cfg(production ? 'error' : 'warn', 'site.domain 仍是占位域名', `当前为 "${site.domain}"，canonical/sitemap/hreflang 都会指向它`)
  }
  const today = new Date().toISOString().slice(0, 10)
  const checkDates = (label, dates) => {
    for (const key of ['publishedAt', 'updatedAt']) {
      const value = dates[key]
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) cfg('error', `${label}.${key} 不是 YYYY-MM-DD`, value)
      else if (value > today) cfg('warn', `${label}.${key} 晚于今天`, value)
    }
    if (dates.updatedAt < dates.publishedAt) cfg('error', `${label}.updatedAt 早于 publishedAt`)
  }
  checkDates('site.seo', site.seo)
  const reservedSlugs = new Set(['tools', 'free-tools', 'use-cases', 'compare', 'phone-upload', 'guides', 'pricing', 'report', 'verify', 'privacy-policy', 'terms-of-service', 'refund-policy', 'sign-in', 'dashboard', 'checkout', 'admin', 'api', ...LOCALES])
  const seenSlugs = new Set()
  // 工具页、教程和旧指南重定向共享一级地址，必须排除重名。
  for (const tool of TOOLS) {
    if (tool.slug === undefined) continue
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(tool.slug) || reservedSlugs.has(tool.slug) || seenSlugs.has(tool.slug)) cfg('error', '工具 slug 无效或与站内路由冲突', tool.id)
    seenSlugs.add(tool.slug)
  }
  for (const article of ARTICLES) {
    const label = `site.articles[${article.key}]`
    checkDates(label, article)
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(article.slug)) cfg('error', `${label}.slug 只能用小写字母、数字和连字符`, article.slug)
    if (reservedSlugs.has(article.slug)) cfg('error', `${label}.slug 与站内路由冲突`, article.slug)
    if (seenSlugs.has(article.slug)) cfg('error', `${label}.slug 重复`, article.slug)
    seenSlugs.add(article.slug)
    if (article.landing && !articleLanding(article)) cfg('error', '落地页缺少有效模式或风格', label)
    if (article.section && !TOOLS.some((tool) => tool.id === (site.tool.outputKind === 'video' ? article.style : article.modeId))) cfg('error', '场景或对比页需关联有效工具', label)
    const related = article.related ?? []
    for (const [index, key] of related.entries()) {
      if (key === article.key || !ARTICLES.some((a) => a.key === key) || related.indexOf(key) !== index) {
        cfg('error', '相关推荐不存在、自链或重复', `${label} → ${key}`, '内链关系')
      }
    }
  }
  if (production && !site.seo.googleVerification) cfg('warn', '未配置 site.seo.googleVerification', '也可以用 DNS 方式在 Search Console 验证')

  // 2. sitemap → 页面列表
  const sm = add('/sitemap.xml')
  const sitemap = await fetchText(`${base}/sitemap.xml`)
  const origin = `https://${site.domain}`
  let paths = []
  if (sitemap.response.status !== 200) {
    sm('error', 'sitemap.xml 不可访问', `HTTP ${sitemap.response.status}`)
  } else {
    const urls = [...sitemap.text.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => m[1])
    for (const url of urls) {
      const loc = decode(url.match(/<loc>([^<]*)<\/loc>/)?.[1] ?? '')
      const path = loc.slice(origin.length) || '/'
      const page = publicPages.get(path)
      if (!loc.startsWith(origin) || !page) {
        sm('error', '站点地图地址不是本站公开页', loc)
        continue
      }
      const date = url.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1]
      const article = ARTICLES.find((a) => articleUrlPath(a) === page.path)
      const expected = ARTICLE_GROUP_KEYS.some((key) => page.path === '/' + key) ? null : article?.updatedAt ?? site.seo.pageUpdatedAt?.[page.path]
      if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today || (expected && date !== expected)) {
        sm('warn', '站点地图更新时间缺失、异常或与配置不同', loc)
      }
      const alternates = [...url.matchAll(/<xhtml:link\b[^>]+>/g)].map(([tag]) => tag)
      if (isEnglishOnlyPath(page.path) && alternates.length) sm('error', '纯英文页面不应声明多语言链接', path)
      for (const lang of isEnglishOnlyPath(page.path) ? [] : [...LOCALES, 'x-default']) {
        const target = localePath(lang === 'x-default' ? DEFAULT_LOCALE : lang, page.path)
        if (!alternates.some((a) => attr(a, 'hreflang') === lang && attr(a, 'href') === origin + (target === '/' ? '' : target))) {
          sm('error', '站点地图多语言链接错误', `${path} → ${lang}`, '内链关系')
        }
      }
      paths.push(path)
    }
    for (const path of publicPages.keys()) {
      if (!paths.includes(path)) sm('error', 'sitemap 缺少公开页', path)
    }
  }

  // 3. 逐页检查 SSR 输出（不执行 JS，等同搜索引擎首次抓取看到的 HTML）
  for (const path of paths) {
    const report = add(path)
    const { response, text: html } = await fetchText(`${base}${path}`)
    if (response.status !== 200) {
      report('error', '页面状态码不是 200', `HTTP ${response.status}`)
      continue
    }
    const { locale, path: bare } = publicPages.get(path)
    const article = ARTICLES.find((a) => bare === articleUrlPath(a))
    const group = ARTICLE_GROUP_KEYS.find((key) => bare === '/' + key)
    const kind = article ? 'article' : bare === '/' ? 'home' : group ? 'guides' : bare === '/pricing' ? 'pricing'
      : ['/tools', '/free-tools'].includes(bare) ? 'tools' : TOOLS.some((tool) => tool.slug && bare === '/' + tool.slug) ? 'tool' : 'page'
    const anchors = [...html.replace(/<script\b[\s\S]*?<\/script>/gi, '').matchAll(/<a\s[^>]*>/gi)].map(([tag]) => tag)
    const hrefs = new Set(anchors.map((a) => attr(a, 'href')?.split(/[?#]/)[0]))
    for (const href of hrefs) if (href && href !== path) incoming.add(href)
    if (article) checkArticle(article, locale, html, anchors, report)
    const expectedCanonical = `${origin}${path === '/' ? '' : path}`
    const title = decode(html.match(/<title>([^<]*)<\/title>/i)?.[1] ?? '')
    const description = metaContent(html, 'name', 'description') ?? ''
    const h1s = [...html.matchAll(/<h1[\s>][\s\S]*?<\/h1>/gi)].map((m) => innerText(m[0]))
    const h2s = [...html.matchAll(/<h2[\s>][\s\S]*?<\/h2>/gi)].map((m) => innerText(m[0]))
    const linkTags = [...html.matchAll(/<link\s[^>]*>/gi)].map((m) => m[0])
    const canonical = linkTags.filter((tag) => attr(tag, 'rel') === 'canonical').map((tag) => attr(tag, 'href'))
    const hreflangs = linkTags.filter((tag) => attr(tag, 'rel') === 'alternate' && attr(tag, 'hreflang')).map((tag) => attr(tag, 'hreflang'))
    const robots = metaContent(html, 'name', 'robots') ?? ''
    const types = jsonLdTypes(html, add(path, '结构化数据'))
    const text = visibleText(html)
    const keyword = site.keyword.toLowerCase()

    pages.push({ path, kind, title, titleWidth: displayWidth(title), descriptionWidth: displayWidth(description), h1: h1s, h2: h2s, canonical: canonical[0] ?? null, hreflang: hreflangs, jsonLd: types })

    if (!/<html[^>]*\slang="[^"]+"/i.test(html)) report('error', '<html> 缺少 lang')
    if (!title) report('error', '缺少 <title>')
    else if (displayWidth(title) > TITLE_MAX) report('info', `标题较长（>${TITLE_MAX}），建议检查展示效果`, `${displayWidth(title)}: ${title}`)
    else if (displayWidth(title) < TITLE_MIN) report('info', '标题过短', title)
    if (kind === 'home' && !title.toLowerCase().includes(keyword)) report('error', '首页标题不含主关键词', title)
    if (kind === 'article' && !title.toLowerCase().includes(keyword)) report('info', '文章标题不含主关键词', title)
    if (!description) report('error', '缺少 meta description')
    else if (displayWidth(description) > DESC_MAX) report('info', `描述过长（>${DESC_MAX}）`, `${displayWidth(description)}`)
    else if (displayWidth(description) < DESC_MIN) report('info', `描述过短（<${DESC_MIN}）`, `${displayWidth(description)}: ${description}`)
    if (kind === 'home' && !description.toLowerCase().includes(keyword)) report('warn', '首页描述不含主关键词')
    if (h1s.length !== 1) report('error', `H1 数量应为 1，实际 ${h1s.length}`, h1s.join(' | '))
    if (kind === 'home' && h1s[0] && !h1s[0].toLowerCase().includes(keyword)) report('error', '首页 H1 不含主关键词', h1s[0])
    if (canonical.length !== 1) report('error', `canonical 数量应为 1，实际 ${canonical.length}`)
    else if (canonical[0] !== expectedCanonical) report('error', 'canonical 与页面 URL 不一致', `${canonical[0]} ≠ ${expectedCanonical}`)
    if (isEnglishOnlyPath(bare) && hreflangs.length) report('error', '纯英文页面不应声明多语言链接')
    for (const lang of isEnglishOnlyPath(bare) ? [] : [...LOCALES, 'x-default']) {
      const target = localePath(lang === 'x-default' ? DEFAULT_LOCALE : lang, bare)
      const links = linkTags.filter((tag) => attr(tag, 'rel') === 'alternate' && attr(tag, 'hreflang') === lang)
      if (links.length !== 1 || attr(links[0], 'href') !== origin + (target === '/' ? '' : target)) {
        report('error', `hreflang=${lang} 目标错误或缺失`, target, '内链关系')
      }
    }
    for (const [key, value] of [
      ['property', 'og:title'],
      ['property', 'og:description'],
      ['property', 'og:image'],
      ['property', 'og:url'],
      ['name', 'twitter:card'],
    ]) {
      if (!metaContent(html, key, value)) report('error', `缺少 ${value}`)
    }
    const image = metaContent(html, 'property', 'og:image')
    if (image?.startsWith(`${origin}/`)) {
      const file = image.slice(origin.length)
      if (!covers.has(file)) covers.set(file, await coverSize(base, file).catch(() => null))
      const size = covers.get(file)
      if (!size || size.width !== Number(metaContent(html, 'property', 'og:image:width')) || size.height !== Number(metaContent(html, 'property', 'og:image:height'))) {
        report('warn', '分享图尺寸不符或无法读取', file)
      }
    }
    const ogUrl = metaContent(html, 'property', 'og:url')
    if (ogUrl && canonical[0] && ogUrl !== canonical[0]) report('warn', 'og:url 与 canonical 不一致', `${ogUrl} ≠ ${canonical[0]}`)
    if (/noindex/i.test(robots)) report('error', '公开页面带 noindex', robots)
    for (const type of REQUIRED_JSONLD[kind] ?? []) {
      if (!types.includes(type)) report('error', `缺少 JSON-LD ${type}`, '', '结构化数据')
    }
    const imgs = [...html.matchAll(/<img\s[^>]*>/gi)].map((m) => m[0])
    // alt="" 是装饰图的正确写法（旁边已有同样的文字），只报完全没写 alt 的
    const noAlt = imgs.filter((tag) => attr(tag, 'alt') === null)
    if (noAlt.length) report('warn', `${noAlt.length} 张图片缺少 alt`)
    // 只检查目录正文，防止通用页脚的链接掩盖漏项。
    if (group || kind === 'tools') {
      const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? ''
      const links = new Set([...main.matchAll(/<a\s[^>]*>/gi)].map(([a]) => attr(a, 'href')))
      const targets = group ? ARTICLE_GROUPS[group].map(articleUrlPath)
        : (bare === '/free-tools' ? FREE_TOOLS : TOOLS).map((tool) => toolHref(tool, locale))
      for (const target of targets) {
        if (!links.has(target)) report('error', '目录正文缺少链接', target, '内链关系')
      }
    }
    if (kind === 'home') {
      for (const target of ['/tools', '/free-tools', '/guides', '/compare', '/use-cases']) {
        if (PUBLIC_PATHS.includes(target) && !hrefs.has(localePath(locale, target))) report('warn', '首页缺少目录链接', target, '内链关系')
      }
      // 长尾词只在默认语言首页检查（其他语言的写法不同）
      if (path === '/') {
        for (const phrase of site.seo.secondaryKeywords) {
          if (!text.toLowerCase().includes(phrase.toLowerCase())) report('info', '首页正文未覆盖长尾词', phrase)
        }
      }
    }
  }

  for (const page of pages) {
    if (page.kind === 'article' && !incoming.has(page.path)) add(page.path, '内链关系')('warn', '孤立文章，没有其他页面链接到此处')
  }

  // 4. 站点级行为
  const sitewide = add('site')
  const sample = paths.find((p) => p !== '/') ?? '/pricing'
  const slash = await fetch(`${base}${sample}/?utm_source=seo-check`, { redirect: 'manual' })
  const location = slash.headers.get('location') ?? ''
  if (slash.status !== 301) sitewide('error', '尾斜杠 URL 应 301 到无斜杠版本', `${sample}/ → HTTP ${slash.status}`)
  else if (!location.includes(`${sample}?utm_source=seo-check`)) sitewide('error', '尾斜杠 301 目标不对或丢失查询参数', location)
  const missing = await fetch(`${base}/seo-check-missing-page-${Date.now()}`, { redirect: 'manual' })
  if (missing.status !== 404) sitewide('warn', '不存在的页面没有返回 404（soft 404）', `HTTP ${missing.status}`)
  const robotsTxt = await fetchText(`${base}/robots.txt`)
  if (robotsTxt.response.status !== 200) sitewide('error', 'robots.txt 不可访问', `HTTP ${robotsTxt.response.status}`)
  else checkRobots(robotsTxt.text, origin, production, sitewide)
  const llmsTxt = await fetchText(`${base}/llms.txt`)
  const geo = add('/llms.txt', 'GEO')
  if (llmsTxt.response.status !== 200) geo('error', 'llms.txt 不可访问', `HTTP ${llmsTxt.response.status}`)
  else checkFacts(llmsTxt.text, production, geo)
  if (production) {
    const hsts = (await fetch(`${base}/`, { redirect: 'manual' })).headers.get('strict-transport-security')
    if (!hsts) sitewide('warn', '正式站缺少 Strict-Transport-Security')
  }
  if (site.seo.indexNowKey) {
    const key = await fetchText(`${base}/${site.seo.indexNowKey}.txt`)
    if (key.response.status !== 200 || key.text.trim() !== site.seo.indexNowKey) sitewide('error', 'IndexNow key 文件不可访问或内容不符')
  }

  return { base, production, checkedAt: new Date().toISOString(), pages, findings, errors: findings.filter((f) => f.level === 'error').length, warnings: findings.filter((f) => f.level === 'warn').length }
}

function toMarkdown(result) {
  const lines = [
    `# SEO check`,
    '',
    `- 时间：${result.checkedAt}`,
    `- 目标：${result.base}${result.production ? '（production）' : ''}`,
    `- 命令：node scripts/seo-check.mjs --base ${result.base}${result.production ? ' --production' : ''}`,
    `- 结果：${result.errors} error / ${result.warnings} warn / ${result.pages.length} 页`,
    '',
    '## 问题',
    '',
    ...groups.flatMap((group) => {
      const rows = result.findings.filter((f) => f.group === group)
      return [`### ${group}`, '', ...(rows.length ? ['| 级别 | 位置 | 检查 | 详情 |', '| --- | --- | --- | --- |',
        ...rows.map((f) => `| ${f.level} | ${f.where} | ${f.check} | ${String(f.detail).replace(/\|/g, '\\|')} |`)] : ['未发现问题']), '']
    }),
    '## 页面',
    '',
    '| 路径 | 标题宽度 | 描述宽度 | H1 | JSON-LD |',
    '| --- | --- | --- | --- | --- |',
    ...result.pages.map((p) => `| ${p.path} | ${p.titleWidth} | ${p.descriptionWidth} | ${p.h1.join(' / ').replace(/\|/g, '\\|')} | ${p.jsonLd.join(', ')} |`),
    '',
  ]
  return lines.join('\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const value = (name, fallback) => {
    const index = args.indexOf(name)
    return index >= 0 && args[index + 1] ? args[index + 1] : fallback
  }
  const result = await runSeoCheck({ base: value('--base', 'http://127.0.0.1:3000'), production: args.includes('--production') })
  const out = value('--out', join('.tmp', 'seo-check'))
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'report.json'), `${JSON.stringify(result, null, 2)}\n`)
  writeFileSync(join(out, 'report.md'), toMarkdown(result))
  for (const f of result.findings) console.log(`${f.level.padEnd(5)} ${f.where.padEnd(28)} ${f.check}${f.detail ? ` — ${f.detail}` : ''}`)
  console.log(`\n${result.errors} error, ${result.warnings} warn, ${result.pages.length} pages → ${join(out, 'report.md')}`)
  process.exit(result.errors ? 1 : 0)
}
