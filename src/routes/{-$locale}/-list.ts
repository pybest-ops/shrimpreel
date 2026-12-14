import type { Locale } from '#/config/site'
import { absoluteUrl, getContent } from '#/lib/i18n'
import { breadcrumbJsonLd, jsonLdScript } from '#/lib/seo'

// 目录中的链接已带语言，包含预选工具所需的查询参数。
export function listScripts(locale: Locale, path: string, title: string, items: { label: string; href: string }[]) {
  return [
    jsonLdScript(breadcrumbJsonLd(locale, getContent(locale).meta.breadcrumbHome, [{ name: title, path }])),
    jsonLdScript({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      itemListElement: items.map((item, index) => ({
        '@type': 'ListItem', position: index + 1, name: item.label, url: absoluteUrl(item.href),
      })),
    }),
  ]
}
