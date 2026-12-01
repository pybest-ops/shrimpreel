import { describe, expect, it } from 'vitest'
import { ARTICLES, TOOL_MODES, formatPrice, sellingPlans, site } from '#/config/site'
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
    for (const article of ARTICLES) expect(text).toContain(`(${absoluteUrl(`/${article.slug}`)})`)
    for (const p of site.packages) expect(text).toContain(`${p.credits} credits for ${formatPrice(p.priceCents, p.currency)}`)
    for (const mode of TOOL_MODES) {
      const name = copy.tool.modes[mode.id as keyof typeof copy.tool.modes].name
      expect(text).toContain(name)
    }
    expect(text).toContain(`Output: ${site.tool.outputKind}`)
    for (const p of sellingPlans) expect(text).toContain(`${formatPrice(p.priceCents, p.currency)} per ${p.interval}`)
    expect(text).toContain(`kept for ${site.retention.outputDays} days`)
    expect(text).not.toContain('TODO')
  })

  it('无水印、AI 标记和站点补充的事实句与配置一致', async () => {
    const text = await (await fetchLlms()).text()
    expect(text).toContain('without a visible watermark')
    expect(text.includes('machine-readable AI label')).toBe(site.aiMetadata.enabled)
    for (const fact of site.seo.llmsFacts) expect(text).toContain(`\n- ${fact}\n`)
  })
})
