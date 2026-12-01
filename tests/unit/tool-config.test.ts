import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DISPLAY_TOOL_MODES, LOCALES, TOOL_MODES, TOOL_SAMPLES, defaultToolMode, featuredToolMode, findToolMode, findToolSample, site } from '#/config/site'
import { loadContent } from '#/lib/i18n'

// 通用 AI 工具站配置一致性：模式、对比样例、本地试玩文件、多语言文案
describe('site.tool', () => {
  it('至少一个模式，id 不重复，主推模式存在', () => {
    expect(TOOL_MODES.length).toBeGreaterThan(0)
    expect(defaultToolMode).toBe(TOOL_MODES[0])
    const ids = TOOL_MODES.map((m) => m.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(findToolMode(id)?.id).toBe(id)
    if (site.tool.featuredModeId !== null) expect(findToolMode(site.tool.featuredModeId)).toBeDefined()
    expect(DISPLAY_TOOL_MODES[0]).toBe(featuredToolMode)
  })

  it('样例 id 不重复，关联模式有效，试玩文件存在于 public/', () => {
    const ids = TOOL_SAMPLES.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const sample of TOOL_SAMPLES) {
      expect(findToolSample(sample.id)).toBe(sample)
      if (sample.modeId) expect(findToolMode(sample.modeId), `sample ${sample.id} 指向不存在的 modeId ${sample.modeId}`).toBeDefined()
      if (sample.tryFile) {
        const localPath = `public${sample.tryFile.src}`
        expect(existsSync(localPath), `试玩文件 ${localPath} 不存在`).toBe(true)
      }
      if (sample.kind === 'image') {
        expect(existsSync(`public${sample.before.src}`), sample.before.src).toBe(true)
        expect(existsSync(`public${sample.after.src}`), sample.after.src).toBe(true)
      }
    }
  })

  it('每个模式和样例在每种语言都有文案', async () => {
    for (const locale of LOCALES) {
      const content = await loadContent(locale)
      for (const mode of TOOL_MODES) {
        const copy = (content.tool.modes as Record<string, { name: string; tagline: string } | undefined>)[mode.id]
        expect(copy?.name, `${locale}/tool.modes.${mode.id}.name`).toBeTruthy()
        expect(copy?.tagline, `${locale}/tool.modes.${mode.id}.tagline`).toBeTruthy()
      }
      for (const sample of TOOL_SAMPLES) {
        const copy = (content.tool.samples as Record<string, { title: string; caption: string } | undefined>)[sample.id]
        expect(copy?.title, `${locale}/tool.samples.${sample.id}.title`).toBeTruthy()
      }
    }
  })
})
