import { ARTICLE_GROUP_KEYS, ARTICLE_GROUPS, TOOLS, articleUrlPath, site, toolHref, type CatalogTool, type Locale } from '#/config/site'
import type { Content } from '#/content/en'

// 目录和工具详情页展示同一份价格。按分钟收费且有较高起步价时，优先展示最低消费。
export function toolEntry(tool: CatalogTool, c: Content, locale: Locale) {
  const { billing, id, free } = tool
  const copy = site.tool.outputKind === 'video' ? c.styles[id as keyof typeof c.styles] : c.tool.modes[id as keyof typeof c.tool.modes]
  const price = free ? c.catalog.free
    : billing.type === 'fixed' ? c.generator.creditsLabel(billing.credits)
    : billing.type === 'tiers' ? c.catalog.from(Math.min(...billing.tiers.map((tier) => tier.credits)))
    : (billing.minCredits ?? 0) > billing.creditsPerMinute ? c.catalog.from(billing.minCredits!) : c.generator.perMinute(billing.creditsPerMinute)
  return { id, href: toolHref(tool, locale), label: copy.name, description: copy.tagline, price, free }
}

// 工具目录完整列出两组，菜单和页脚各自截取推荐项。
export function toolGroups(c: Content, locale: Locale) {
  const entries = TOOLS.map((tool) => toolEntry(tool, c, locale))
  return [
    { title: c.catalog.paid, free: false, links: entries.filter((link) => !link.free) },
    { title: c.catalog.freeTools, free: true, links: entries.filter((link) => link.free) },
  ].filter((group) => group.links.length)
}

// 英文栏目使用无语言前缀的地址，标题可以按导航宽度单独简写。
export function articleMenus(c: Content) {
  return ARTICLE_GROUP_KEYS.map((key) => ({
    key, href: '/' + key,
    title: key === 'guides' ? c.guides.nav : c.catalog[key].title,
    all: key === 'guides' ? c.catalog.allGuides : c.catalog[key].all,
    links: ARTICLE_GROUPS[key].slice(0, 3).map((article) => {
      const copy = c.articles[article.key]
      return { href: articleUrlPath(article), label: copy.navTitle ?? copy.title }
    }),
  }))
}
