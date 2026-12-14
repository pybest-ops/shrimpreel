import { describe, expect, it } from 'vitest'
import { ARTICLE_GROUP_KEYS, FREE_TOOLS, ARTICLES, LOCALES, STYLES, TOOL_MODES, articleUrlPath, formatPrice, localePath, sellingPlans, site, styleDurations } from '#/config/site'
import { describeBilling, describeDuration } from '#/lib/tool-facts'
import { en } from '#/content/en'
import { absoluteUrl } from '#/lib/i18n'
import { isSeoPath, seoRoutes } from '#/server/seo'

describe('llms.txt', () => {
  const fetchLlms = () => seoRoutes.request('/llms.txt', {}, {} as unknown as Env)

  it('是 text/plain，H1 是品牌名，被 server.ts 识别为 SEO 路径', async () => {
    const res = await fetchLlms()
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/plain')
    expect((await res.text()).split('\n')[0]).toBe(`# ${site.brandName}`)
    expect(isSeoPath('/llms.txt')).toBe(true)
  })

  it('每篇文章的绝对 URL、工具模式、价格和留存期都与 site.tool 配置一致，没有 TODO', async () => {
    const text = await (await fetchLlms()).text()
    const copy = en(site)
    for (const article of ARTICLES) expect(text).toContain(`(${absoluteUrl(articleUrlPath(article))})`)
    for (const p of site.packages) expect(text).toContain(`${p.credits} credit${Number(p.credits) === 1 ? '' : 's'} for ${formatPrice(p.priceCents, p.currency)}`)
    for (const mode of site.tool.outputKind === 'video' ? [] : TOOL_MODES) {
      const name = copy.tool.modes[mode.id as keyof typeof copy.tool.modes].name
      expect(text).toContain(`${name} (${describeBilling(mode.billing)})`)
    }
    if (site.tool.outputKind === 'video') {
      for (const style of STYLES) {
        for (const d of styleDurations(style)) expect(text).toContain(`${d.seconds}s = ${d.credits} credit`)
      }
    }
    expect(text).toContain(`Output: ${site.tool.outputKind}`)
    for (const p of sellingPlans) expect(text).toContain(`${formatPrice(p.priceCents, p.currency)} per ${p.interval}`)
    if (site.retention.outputDays) expect(text).toContain(`kept for ${site.retention.outputDays} day`)
    if (site.tool.input.kind !== 'none' && site.retention.uploadDays) expect(text).toContain(`deleted ${site.retention.uploadDays} day`)
    for (const group of copy.faq.groups) for (const item of group.items) expect(text).toContain(item.a)
    for (const locale of LOCALES) {
      for (const path of ['/', '/pricing', '/tools', ...(FREE_TOOLS.length ? ['/free-tools'] : []), ...ARTICLE_GROUP_KEYS.map((key) => '/' + key)]) expect(text).toContain(`(${absoluteUrl(localePath(locale, path))})`)
    }
    expect(text).not.toContain('/zh/guides')
    expect(text).not.toContain('TODO')
  })

  it('不推断水印和登录方式，AI 标记和站点补充事实来自配置', async () => {
    const text = await (await fetchLlms()).text()
    expect(text).not.toContain('without a visible watermark')
    expect(text).not.toContain('Sign-in: Google account or email verification code.')
    expect(text.includes('machine-readable AI label')).toBe(site.aiMetadata.enabled)
    for (const fact of site.seo.llmsFacts) expect(text).toContain(`\n- ${fact}\n`)
  })
})

it('短音视频时长不舍入，分钟计费保留最低消费和档位', () => {
  expect(describeDuration(20)).toBe('20 seconds')
  expect(describeDuration(61)).toBe('61 seconds')
  expect(describeDuration(120)).toBe('2 minutes')
  expect(describeBilling({ type: 'per_minute', creditsPerMinute: 2, minCredits: 3 })).toBe('2 credits per started minute, rounded up; minimum 3 credits')
  expect(describeBilling({ type: 'tiers', tiers: [{ id: 'HD', credits: 6 }] })).toBe('HD: 6 credits')
})
