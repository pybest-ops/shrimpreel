import { expect, test, type Page } from '@playwright/test'
import { ARTICLE_GROUPS, TOOLS, FREE_TOOLS, toolHref, isEnglishOnlyPath, LOCALES, TOOL_SAMPLES, PUBLIC_PATHS, localePath, articleLanding, findToolMode, ARTICLES, DISPLAY_STYLES, LOCALE_META, STYLES, articlePath, featuredStyle, findStyle, site, styleDurations, styleLandingArticle, stylePhotoCount } from '../../src/config/site'
// 与 npm run seo:check 共用同一套规则
import { runSeoCheck } from '../../scripts/seo-check.mjs'
import type { ArticleContent } from '../../src/content/en'
import { ORIGIN, PHOTO, buyPackage, content, devLogin, json, uniqueEmail } from './helpers'

const { en, zh } = content

async function headSnapshot(page: Page) {
  return page.evaluate(() => ({
    title: document.title,
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href'),
    canonicalCount: document.querySelectorAll('link[rel="canonical"]').length,
    description: document.querySelector('meta[name="description"]')?.getAttribute('content'),
    jsonLd: [...document.querySelectorAll('script[type="application/ld+json"]')].flatMap((s) => {
      const data = JSON.parse(s.textContent ?? '{}')
      return ((data['@graph'] ?? [data]) as Array<{ '@type': string }>).map((n) => n['@type'])
    }),
  }))
}

test('SSR 输出满足 seo-check 全部 error 级规则', async ({}, testInfo) => {
  const result = await runSeoCheck({ base: ORIGIN })
  await testInfo.attach('seo-check.json', { body: JSON.stringify(result, null, 2), contentType: 'application/json' })
  expect(result.findings.filter((f) => f.level === 'error')).toEqual([])
  // 英文内容只检查一次，工具目录和独立工具页逐个语言检查。
  const count = PUBLIC_PATHS.reduce((n, path) => n + (isEnglishOnlyPath(path) ? 1 : LOCALES.length), 0)
  expect(result.pages.length).toBe(count)
})

test('工具菜单和页脚按计费与栏目内容展示，手机端可进入工具目录', async ({ page, request }, testInfo) => {
  await page.goto('/')
  const header = page.getByRole('banner')
  const footer = page.getByRole('contentinfo')
  await expect(page.getByTestId('nav-sign-in')).toBeVisible()
  await expect(footer.locator('.footer-column').filter({ hasText: en.catalog.product }).locator('a[href="/pricing"]')).toBeVisible()
  await expect(footer.locator('a[href="/tools"]')).toBeVisible()
  // 未发布的栏目没有入口或可收录的空目录。
  for (const [path, count] of [['/free-tools', FREE_TOOLS.length], ['/compare', ARTICLE_GROUPS.compare.length], ['/use-cases', ARTICLE_GROUPS['use-cases'].length]] as const) {
    await expect(footer.locator(`a[href="${path}"]`)).toHaveCount(count ? 1 : 0)
    expect((await request.get(path)).status()).toBe(count ? 200 : 404)
  }
  // 即使只有一个工具，也要检查一级入口、各级链接和折叠的手机语言菜单。
  await expect(header.locator('.site-menu a:not(:has(> svg:first-child)), .site-menu button:not(:has(> svg + svg))')).toHaveCount(0)
  if (TOOLS.length > 1) {
    const button = header.getByRole('button', { name: en.catalog.tools, exact: true })
    // 鼠标通过按钮和面板之间的留白时，面板应持续可用。
    const panel = header.locator('#menu-tools')
    await button.hover()
    await expect(panel).toBeVisible()
    await expect(panel.locator('.tool-cost')).toHaveCount(0)
    await testInfo.attach('desktop-tools', { body: await page.screenshot(), contentType: 'image/png' })
    const box = (await button.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height + 8)
    await panel.locator('.nav-group a').first().hover()
    await expect(panel).toBeVisible()
    await header.locator('a[href="/pricing"]').hover()
    await expect(panel).toBeHidden()
    // 仅使用键盘时可以展开，并在关闭后回到一级菜单。
    await button.press('Enter')
    await expect(panel).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(panel.locator('.nav-group a').first()).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(button).toBeFocused()
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    await page.setViewportSize({ width: 375, height: 740 })
    await header.getByRole('button', { name: en.nav.menu, exact: true }).click()
    await button.click()
    await expect(panel).toBeVisible()
    await expect(panel.locator('.tool-cost')).toHaveCount(0)
    await testInfo.attach('mobile-tools', { body: await page.screenshot(), contentType: 'image/png' })
    await header.locator('a[href="/tools"]').click()
  } else await footer.locator('a[href="/tools"]').click()
  await expect(page.locator('h1')).toHaveText(en.catalog.allTools)
  for (const tool of TOOLS) {
    const card = page.locator(`main a[href="${toolHref(tool, 'en')}"]`)
    await expect(card).toBeVisible()
    if (tool.billing.type === 'fixed') {
      await expect(card.locator('.tool-cost')).toHaveText(tool.billing.credits === 0 ? en.catalog.free : en.generator.creditsLabel(tool.billing.credits))
    }
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
})

test('移动端大额积分收进头像菜单，语言切换排在主菜单末尾', async ({ page }, testInfo) => {
  // 模拟已看过注册奖励的用户，避免临时横幅影响手机截图。
  const user = await devLogin(page.request, uniqueEmail('mobile-nav'))
  await page.addInitScript((id) => sessionStorage.setItem(`welcome:${id}`, '1'), user.id)
  // 仅替换本次页面看到的余额，不修改积分流水。
  const balance = 12345678
  await page.route('**/api/me', async (route) => {
    const response = await route.fetch()
    const data = await response.json()
    data.user.credits = balance
    await route.fulfill({ response, json: data })
  })
  const header = page.getByRole('banner')
  const avatar = header.getByTestId('account-menu')
  const menu = header.getByRole('button', { name: en.nav.menu, exact: true })
  const languages = header.getByRole('navigation', { name: en.nav.language })
  await page.setViewportSize({ width: 375, height: 760 })
  await page.goto('/pricing?ref=mobile')
  await expect(avatar).toBeVisible()
  await expect(header.getByTestId('nav-credits')).toBeHidden()
  await expect(header.getByRole('button', { name: en.nav.language })).toHaveCount(0)
  await page.evaluate(() => document.fonts.ready)
  expect(await header.locator('.brand-name').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy()
  await avatar.click()
  await expect(header.getByText(en.generator.balance(balance))).toBeVisible()
  await expect(header.getByRole('link', { name: en.nav.dashboard })).toBeVisible()
  await expect(header.locator('.card a:not(:has(> svg:first-child))')).toHaveCount(0)
  await testInfo.attach('mobile-account', { body: await page.screenshot(), contentType: 'image/png' })
  await menu.click()
  await expect(languages).toBeVisible()
  await expect(header.locator('.site-menu > :last-child nav')).toBeVisible()
  await testInfo.attach('mobile-menu', { body: await page.screenshot(), contentType: 'image/png' })
  // 旧版在 420px 以上会把语言图标移回顶栏。
  await page.setViewportSize({ width: 430, height: 820 })
  await languages.getByRole('link', { name: LOCALE_META.zh.name }).click()
  await expect(page).toHaveURL(ORIGIN + '/zh/pricing?ref=mobile')
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(header.getByTestId('nav-credits')).toBeVisible()
  await expect(header.getByTestId('nav-credits')).toHaveText(zh.nav.credits(balance))
  await expect(header.getByRole('button', { name: zh.nav.language })).toBeVisible()
})

test('指南只保留英文目录和详情，旧地址永久跳转，工具落地页保留原路径', async ({ page, request }) => {
  // 旧链接和当前入口都应直接到达英文正文。
  const guide = ARTICLES.find((article) => article.key === 'trend')!
  // 直接按目录拼出预期地址，避免路由和测试同时使用错误路径。
  const path = `/guides/${guide.slug}`
  const sitemap = await (await request.get('/sitemap.xml')).text()
  expect(sitemap).not.toContain('/zh/guides')
  expect(sitemap).toContain(`<loc>https://${site.domain}${path}</loc>`)
  for (const [from, to] of [['/zh/guides', '/guides'], [`/${guide.slug}`, path], [`/zh/${guide.slug}`, path], [`/zh${path}`, path]]) {
    const res = await request.get(from + '?ref=guide', { maxRedirects: 0 })
    expect(res.status()).toBe(301)
    expect(new URL(res.headers().location!, ORIGIN).href).toBe(ORIGIN + to + '?ref=guide')
  }
  for (const article of ARTICLES.filter((item) => articleLanding(item))) {
    expect((await request.get(`/guides/${article.slug}`, { maxRedirects: 0 })).status()).toBe(404)
  }
  expect((await request.get('/guides/missing-guide')).status()).toBe(404)
  await page.goto('/zh')
  await expect(page.getByTestId('generator-sign-up')).toBeVisible()
  await expect(page.locator('a[href^="/zh/guides"]')).toHaveCount(0)
  await expect(page.getByRole('banner').getByRole('link', { name: zh.guides.nav })).toHaveAttribute('href', '/guides')
  await page.getByRole('link', { name: zh.whatIs.guide }).click()
  await expect(page).toHaveURL(ORIGIN + path)
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.locator('h1')).toHaveText(en.articles.trend.title)
  await expect(page.locator('[hreflang]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: en.nav.language })).toHaveCount(0)
  await page.getByRole('navigation', { name: en.common.breadcrumb }).getByRole('link', { name: en.guides.title }).click()
  await expect(page).toHaveURL(ORIGIN + '/guides')
  await expect(page.locator('[hreflang]')).toHaveCount(0)
})

test('中英文首页水合无报错，H1/标题与 SSR 一致', async ({ page }, testInfo) => {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error' || /hydrat|did not match/i.test(message.text())) problems.push(`${message.type()}: ${message.text()}`)
  })

  for (const [path, content] of [
    ['/', en],
    ['/zh', zh],
  ] as const) {
    await page.goto(path)
    // 生成器里的登录按钮在会话加载后才出现，可作为"已水合"的信号
    await expect(page.getByTestId('generator-sign-up')).toBeVisible()
    await expect(page.locator('h1')).toHaveCount(1)
    if (content.hero.badge) await expect(page.locator('.studio-slogan')).toHaveText(content.hero.badge)
    await expect(page.locator('h1')).toHaveText(content.hero.title)
    await expect(page).toHaveTitle(content.meta.homeTitle)
    await expect(page.getByRole('heading', { level: 2, name: content.howTo.title })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: content.whatIs.title })).toBeVisible()
  }
  await testInfo.attach('home-zh', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' })
  expect(problems).toEqual([])
})

test('首页教程只切换图解，不修改工作台', async ({ page }) => {
  await page.goto('/zh')
  await expect(page.getByTestId('generator-sign-up')).toBeVisible()
  if (site.tool.outputKind === 'image' && TOOL_SAMPLES.some((sample) => sample.kind === 'image') && zh.howTo.steps.length === 3) {
    // 图解的示例不应被装入工作台或切换当前处理模式
    const steps = page.locator('#how-it-works ol button')
    const selected = page.locator('.mode-option[aria-checked=true]')
    const mode = await selected.count() ? await selected.getAttribute('data-testid') : null
    await steps.nth(1).click()
    await expect(steps.nth(1)).toHaveAttribute('aria-pressed', 'true')
    await steps.last().click()
    await expect(page.locator('#guide-demo').getByRole('slider')).toBeVisible()
    await expect(page.getByTestId('generator')).toHaveAttribute('data-selected', 'false')
    if (mode) await expect(selected).toHaveAttribute('data-testid', mode)
  }
})

test('中英文问答无需脚本或点击即可阅读，联系页及其入口已移除', async ({ browser, request }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL: ORIGIN })
  try {
    const sitemap = await (await request.get('/sitemap.xml')).text()
    expect(sitemap).not.toContain('/contact')
    for (const [prefix, c] of [['', en], ['/zh', zh]] as const) {
      const items = c.faq.groups.flatMap((group) => group.items)
      expect((await request.get(`${prefix}/contact`)).status()).toBe(404)
      for (const path of [prefix || '/', `${prefix}/pricing`]) {
        await page.goto(path)
        await expect(page.locator('.faq-layout dt:visible')).toHaveText(items.map((item) => item.q))
        await expect(page.locator('.faq-layout dd p:visible')).toHaveText(items.map((item) => item.a))
        await expect(page.locator('a[href$="/contact"]')).toHaveCount(0)
      }
    }
  } finally {
    await page.close()
  }
})

test('客户端路由切换后 head 同步更新（canonical 不残留上一页）', async ({ page }, testInfo) => {
  const origin = `https://${site.domain}`
  await page.goto('/')
  await expect(page.getByTestId('generator-sign-up')).toBeVisible()

  // 首页 → 文章：走 SPA 导航（不整页刷新）
  await page.evaluate(() => ((window as unknown as { __spaMarker: boolean }).__spaMarker = true))
  await page.getByRole('link', { name: en.whatIs.guide }).click()
  await expect(page).toHaveURL(new RegExp(`${articlePath('trend')}$`))
  await expect(page).toHaveTitle(`${en.articles.trend.title} | ${site.brandName}`)
  const article = await headSnapshot(page)
  expect(await page.evaluate(() => (window as unknown as { __spaMarker?: boolean }).__spaMarker)).toBe(true)
  expect(article.canonicalCount).toBe(1)
  expect(article.canonical).toBe(`${origin}${articlePath('trend')}`)
  expect(article.description).toBe(en.articles.trend.description)
  expect(article.jsonLd).toEqual(expect.arrayContaining(['Article', 'BreadcrumbList']))
  // 首页的 FAQPage 不能带到文章页：文章自己有 faq 时恰好一个，没有时为零
  expect(article.jsonLd.filter((t) => t === 'FAQPage')).toHaveLength((en.articles.trend as ArticleContent).faq?.length ? 1 : 0)

  // 面包屑回首页：首页的结构化数据恢复，文章的消失
  await page.getByRole('navigation', { name: en.common.breadcrumb }).getByRole('link', { name: en.meta.breadcrumbHome }).click()
  await expect(page).toHaveTitle(en.meta.homeTitle)
  const home = await headSnapshot(page)
  expect(home.canonicalCount).toBe(1)
  expect(home.canonical).toBe(origin)
  expect(home.jsonLd).toEqual(expect.arrayContaining(['Organization', 'WebSite', 'SoftwareApplication', 'FAQPage']))
  expect(home.jsonLd).not.toContain('Article')
  await testInfo.attach('head-after-spa', { body: JSON.stringify({ article, home }, null, 2), contentType: 'application/json' })
})

test('语言链接：SSR 中可抓取，点击后保留路径、查询参数和 hash', async ({ page, request }) => {
  const path = articlePath('howTo')
  // 不执行 JS 的 HTML 里就有指向另一语言同一页面的链接
  const html = await (await request.get(`${path}?ref=e2e`)).text()
  // HTML 属性名不区分大小写，React 输出的是 hrefLang
  expect(html).toMatch(new RegExp(`<a href="/zh${path}\\?ref=e2e" hreflang="zh"`, 'i'))

  await page.goto(`${path}?ref=e2e#step-2`)
  await expect(page.getByTestId('nav-sign-in')).toBeVisible()

  // 顶部下拉：Esc 关闭
  const header = page.getByRole('banner')
  await header.getByRole('button', { name: en.nav.language }).click()
  await expect(header.getByRole('link', { name: LOCALE_META.zh.name })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(header.getByRole('link', { name: LOCALE_META.zh.name })).toHaveCount(0)

  await page.getByRole('contentinfo').getByRole('navigation', { name: en.nav.language }).getByRole('link', { name: LOCALE_META.zh.name }).click()
  await expect(page).toHaveURL(new RegExp(`/zh${path}\\?ref=e2e#step-2$`))
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await expect(page.locator('h1')).toHaveText(zh.articles.howTo.title)
})

test('页脚“问问 AI”：SSR 中带 nofollow 链接，中文站用中文提问并附 llms.txt，llms.txt 可访问', async ({ page, request }) => {
  const llms = await request.get('/llms.txt')
  expect(llms.status()).toBe(200)
  expect(await llms.text()).toContain(site.brandName)

  // 不执行 JS 也能看到链接，且不传权重
  const html = await (await request.get('/zh')).text()
  expect(html).toMatch(/<a href="https:\/\/claude\.ai\/new\?q=[^"]+" target="_blank" rel="noopener nofollow"/)

  await page.goto('/zh')
  const links = page.getByTestId('ask-ai').getByRole('link')
  await expect(links).toHaveCount(5)
  const href = await page.getByRole('link', { name: zh.footer.askAiLabel('Claude') }).getAttribute('href')
  const prompt = new URL(href!).searchParams.get('q')!
  // 提问来自中文文案，带首页和 llms.txt 的绝对地址
  const origin = `https://${site.domain}`
  expect(prompt).toBe(zh.footer.askAiPrompt(`${origin}/zh`, `${origin}/llms.txt`))
  expect(prompt).not.toBe(en.footer.askAiPrompt(origin, `${origin}/llms.txt`))
})

test('文章封面：卡片和文章顶部显示，og:image 与 Article.image 用封面，SPA 切换后不残留；没填的用默认图', async ({ page, request }, testInfo) => {
  const origin = `https://${site.domain}`
  const withCover = ARTICLE_GROUPS.guides.filter((a) => a.cover)
  const without = ARTICLE_GROUPS.guides.find((a) => !a.cover)
  test.skip(!withCover.length, '没有文章填 cover')
  // 每个封面文件都存在，路径写错时这里失败
  for (const article of withCover) {
    const response = await request.get(article.cover!)
    expect(response.status(), article.cover).toBe(200)
    expect(response.headers()['content-type'], article.cover).toMatch(/^image\//)
  }

  const ogImages = () => page.locator('meta[property="og:image"]').evaluateAll((els) => els.map((el) => el.getAttribute('content')))
  const articleImage = () =>
    page.locator('script[type="application/ld+json"]').evaluateAll((els) =>
      els.map((el) => JSON.parse(el.textContent ?? '{}')).find((data) => data['@type'] === 'Article')?.image,
    )
  // 优先选普通文章：落地页不显示封面，也没有 Guides 面包屑
  const isLandingArticle = (a: (typeof ARTICLES)[number]) => !!articleLanding(a)
  const covered = withCover.find((a) => !isLandingArticle(a)) ?? withCover[0]!
  const coveredLanding = isLandingArticle(covered)

  // SSR：og:image 只有一个，是封面
  const html = await (await request.get(articlePath(covered.key))).text()
  expect(html.match(/property="og:image"/g)).toHaveLength(1)
  expect(html).toContain(`<meta property="og:image" content="${origin}${covered.cover}"`)
  // 宽高声明跟在 og:image 后面
  expect(html.indexOf('property="og:image:width"')).toBeGreaterThan(html.indexOf('property="og:image"'))

  await page.goto('/guides')
  const cards = page.getByRole('main').getByRole('listitem')
  await expect(cards.filter({ has: page.locator(`a[href$="/${covered.slug}"]`) }).locator('img')).toHaveAttribute('src', covered.cover!)
  if (without) await expect(cards.filter({ has: page.locator(`a[href$="/${without.slug}"]`) }).locator('img')).toHaveCount(0)
  await testInfo.attach('guides', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' })

  // 列表 → 文章走 SPA 导航
  await page.getByRole('link', { name: en.articles[covered.key].title }).first().click()
  await expect(page).toHaveURL(new RegExp(`/${covered.slug}$`))
  if (coveredLanding) await expect(page.locator(`article img[src="${covered.cover}"]`)).toHaveCount(0)
  else await expect(page.locator('article img').first()).toHaveAttribute('src', covered.cover!)
  await expect.poll(ogImages).toEqual([`${origin}${covered.cover}`])
  expect(await articleImage()).toEqual([`${origin}${covered.cover}`])

  // 回到列表：og:image 恢复为站点默认图
  if (coveredLanding) await page.goBack()
  else await page.getByRole('navigation', { name: en.common.breadcrumb }).getByRole('link', { name: en.guides.title }).click()
  await expect(page).toHaveURL(/\/guides$/)
  await expect.poll(ogImages).toEqual([`${origin}${site.ogImage}`])

  if (without) {
    await page.goto(articlePath(without.key))
    expect(await ogImages()).toEqual([`${origin}${site.ogImage}`])
    expect(await articleImage()).toEqual([`${origin}${site.ogImage}`])
    await expect(page.locator('article > img')).toHaveCount(0)
  }
})

test('文章可选能力：绑定风格显示样片并预选风格、带 FAQ 输出 FAQPage、段落表格；没填的文章不变', async ({ page }, testInfo) => {
  // 落地页（landing）布局不同，由下面的“风格落地页”用例覆盖；模板示例的绑定风格文章是落地页，这里只跑对照部分
  const bound = ARTICLES.find((a) => a.style && !a.landing && findStyle(a.style) && (en.articles[a.key] as ArticleContent).faq?.length)
  const plain = ARTICLES.find((a) => !a.landing && !a.modeId && !a.style && !(en.articles[a.key] as ArticleContent).faq)
  test.skip(!plain, '没有对照文章')
  const jsonLdTypes = () =>
    page.locator('script[type="application/ld+json"]').evaluateAll((els) => els.map((el) => JSON.parse(el.textContent ?? '{}') as { '@type': string; mainEntity?: unknown[] }))

  // 绑定风格的普通文章只检查英文。
  if (bound) {
    const style = findStyle(bound.style!)!
    const videos = 1 + style.examples.aiVersions.length
    const faq = (en.articles[bound.key] as ArticleContent).faq!
    await page.goto(articlePath(bound.key))
    const demo = page.getByTestId('article-style-demo')
    await expect(demo.getByRole('heading', { level: 2, name: en.guides.styleDemo })).toBeVisible()
    await expect(demo.locator('video')).toHaveCount(videos)
    // 样片在导语之后、正文之前
    const order = await page.evaluate(() => {
      const intro = [...document.querySelectorAll('article > p')].find((p) => p.classList.contains('text-xl'))
      const demo = document.querySelector('[data-testid="article-style-demo"]')
      const body = document.querySelector('.prose-article')
      return !!intro && !!demo && !!body && !!(intro.compareDocumentPosition(demo) & Node.DOCUMENT_POSITION_FOLLOWING) && !!(demo.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING)
    })
    expect(order).toBe(true)
    // CTA 带 ?style= 预选风格
    const cta = page.locator('[data-workspace-link=bottom]')
    await expect(cta).toHaveAttribute('href', `/?style=${style.id}#create`)
    // FAQ：问答随正文直接可见
    const faqSection = page.getByTestId('article-faq')
    await expect(faqSection.getByRole('heading', { level: 2, name: en.guides.faqTitle })).toBeVisible()
    await expect(faqSection.locator('dt:visible')).toHaveText(faq.map((item) => item.q))
    await expect(faqSection.locator('dd p:visible')).toHaveText(faq.map((item) => item.a))
    const ld = (await jsonLdTypes()).filter((n) => n['@type'] === 'FAQPage')
    expect(ld).toHaveLength(1)
    expect(ld[0]!.mainEntity).toHaveLength(faq.length)
    // 段落表格：表头、行数与 content 一致，首列是行标题
    const tables = (en.articles[bound.key] as ArticleContent).sections.flatMap((sec) => (sec.table ? [sec.table] : []))
    await expect(page.locator('.prose-article table')).toHaveCount(tables.length)
    if (tables[0]) {
      const table = page.locator('.prose-article table').first()
      await expect(table.locator('thead th')).toHaveText(tables[0].head)
      await expect(table.locator('tbody tr')).toHaveCount(tables[0].rows.length)
      await expect(table.locator('tbody th[scope=row]').first()).toHaveText(tables[0].rows[0]![0]!)
    }
    await testInfo.attach('bound-article', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' })
  }

  // 对照：没有 style、faq 的文章（模板示例里也没有表格）
  const plainTables = (en.articles[plain!.key] as ArticleContent).sections.filter((sec) => sec.table).length
  await page.goto(articlePath(plain!.key))
  await expect(page.getByTestId('article-style-demo')).toHaveCount(0)
  await expect(page.getByTestId('article-faq')).toHaveCount(0)
  await expect(page.locator('article video')).toHaveCount(0)
  await expect(page.locator('.prose-article table')).toHaveCount(plainTables)
  expect((await jsonLdTypes()).map((n) => n['@type'])).not.toContain('FAQPage')
  await expect(page.locator('[data-workspace-link=bottom]')).toHaveAttribute('href', '/#create')
  await page.locator('[data-workspace-link=top]').click()
  await expect(page).toHaveURL(ORIGIN + '/#create')
  await expect(page.getByTestId('generator')).toBeInViewport()
})

test('风格落地页：首尾链接到首页工作台，预选对应视频风格并生成', async ({ page, request }, testInfo) => {
  const landings = ARTICLES.filter((a) => articleLanding(a)?.style)
  const solo = (a: (typeof ARTICLES)[number]) => stylePhotoCount(findStyle(a.style!)!) === 1
  // 优先选主推以外的单人风格：首页默认就是主推风格，选它看不出预选有没有生效；双人风格的生成流程由 generation.spec 覆盖
  const article = landings.find((a) => a.style !== featuredStyle.id && solo(a)) ?? landings.find(solo) ?? landings[0]
  test.skip(!article, '没有 landing 文章')
  const style = findStyle(article!.style!)!
  const path = articlePath(article!.key)
  const multi = STYLES.length > 1

  // 详情页只输出文章，样片和上传控件在首页工作台。
  const html = await (await request.get(path)).text()
  expect(html).not.toContain('data-testid="generator"')
  const sample = TOOL_SAMPLES.find((s) => s.kind === 'video' && s.modeId === style.id) ?? TOOL_SAMPLES.find((s) => s.kind === 'video')
  const home = await (await request.get(`/?style=${style.id}`)).text()
  expect(home).toContain(`src="${sample?.before.src ?? style.examples.original.video}"`)

  for (const [prefix, c] of [
    ['', en],
    ['/zh', zh],
  ] as const) {
    const text = c.articles[article!.key] as ArticleContent
    await page.goto(`${prefix}${path}`)
    await page.waitForLoadState('networkidle') // 等水合完成
    await expect(page.locator('h1')).toHaveCount(1)
    await expect(page.locator('h1')).toHaveText(text.title)
    // 两处操作都保留页面语言并预选文章绑定的风格。
    const href = `${prefix || '/'}?style=${style.id}#create`
    for (const position of ['top', 'bottom']) await expect(page.locator(`[data-workspace-link="${position}"]`)).toHaveAttribute('href', href)
    await expect(page.getByTestId('article-style-demo')).toHaveCount(0)
    // 面包屑只有首页 → 本页，可见的和 BreadcrumbList 一致
    const crumbs = page.getByRole('navigation', { name: c.common.breadcrumb })
    await expect(crumbs.getByRole('link', { name: c.guides.title })).toHaveCount(0)
    const breadcrumbLd = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((els) => els.map((el) => JSON.parse(el.textContent ?? '{}')).find((d) => d['@type'] === 'BreadcrumbList')?.itemListElement?.length)
    expect(breadcrumbLd).toBe(2)
    // 三步流程仍优先使用文章自己的步骤。
    if (article!.showSteps !== false) {
      await expect(page.getByRole('heading', { level: 2, name: c.howTo.title })).toBeVisible()
      for (const step of text.steps ?? c.howTo.steps) await expect(page.getByRole('heading', { level: 3, name: step.title, exact: true })).toBeVisible()
    }
    // FAQ 与普通文章同样渲染并只输出一个 FAQPage
    if (text.faq?.length) {
      await expect(page.getByTestId('article-faq').locator('dd:visible')).toHaveCount(text.faq.length)
      const types = await page.locator('script[type="application/ld+json"]').evaluateAll((els) => els.map((el) => JSON.parse(el.textContent ?? '{}')['@type']))
      expect(types.filter((t) => t === 'FAQPage')).toHaveLength(1)
    }
    // 其他风格入口：除本页风格外每个风格一项，有落地页的链到落地页
    if (multi) {
      const others = DISPLAY_STYLES.filter((s) => s.id !== style.id)
      await expect(page.getByTestId('landing-other-styles').getByRole('link')).toHaveCount(others.length)
      for (const s of others) {
        const target = styleLandingArticle(s.id)
        await expect(page.getByTestId(`landing-style-${s.id}`)).toHaveAttribute('href', target ? `${prefix}/${target.slug}` : `${prefix || '/'}?style=${s.id}#create`)
      }
    } else {
      await expect(page.getByTestId('landing-other-styles')).toHaveCount(0)
    }
    if (prefix === '') await testInfo.attach('landing', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' })
    await page.locator('[data-workspace-link=top]').click()
    await expect(page).toHaveURL(ORIGIN + href)
    await page.waitForLoadState('networkidle')
    // 生成器在 #create 里，多风格时预选本页风格
    const create = page.locator('#create')
    await expect(create.getByTestId('photo-input')).toHaveCount(1)
    if (multi) await expect(create.getByTestId(`style-${style.id}`)).toHaveAttribute('aria-checked', 'true')
    // 工具站核对配置的对比组件，旧视频站继续核对原片和样片
    const preview = create
    // 切换语言应保留刚才的文件，清除后才回到演示图
    if (prefix) {
      await expect(create.getByText(c.studio.restore)).toBeVisible()
      await create.getByRole('button', { name: c.studio.clear }).click()
    }
    if (sample) await expect(preview.getByTestId(`${sample.kind}-compare`)).toBeVisible()
    else if (site.tool.outputKind === 'video') {
      await expect(preview.locator('video')).toHaveCount(1 + style.examples.aiVersions.length)
      await expect(preview.locator(`video[src="${style.examples.original.video}"]`)).toHaveCount(1)
    }
    // 访客满足生成条件后，生成器在首页打开登录弹窗
    await create.getByTestId('photo-input').setInputFiles(PHOTO)
    if (!solo(article!)) await create.getByTestId('photo-input-2').setInputFiles(PHOTO)
    if (site.features.consentCheckbox) await create.getByTestId('consent').check()
    await create.getByTestId('generator-sign-up').click()
    const signInModal = page.getByTestId('sign-in-modal')
    await expect(signInModal).toBeVisible()
    await expect(page).toHaveURL(ORIGIN + href)
    await page.keyboard.press('Escape')
    await expect(signInModal).toHaveCount(0)
  }

  // 站内跳到另一篇后，入口要跟着换成新风格。
  const nextStyle = DISPLAY_STYLES.find((s) => s.id !== style.id && styleLandingArticle(s.id))
  if (multi && nextStyle) {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    await page.getByTestId(`landing-style-${nextStyle.id}`).click()
    await expect(page).toHaveURL(new RegExp(`/${styleLandingArticle(nextStyle.id)!.slug}$`))
    await expect(page.locator('[data-workspace-link=bottom]')).toHaveAttribute('href', `/?style=${nextStyle.id}#create`)
    await page.locator('[data-workspace-link=bottom]').click()
    await page.waitForLoadState('networkidle')
    await page.getByRole('button', { name: en.studio.clear }).click()
    await page.reload()
    await expect(page.getByTestId(`style-${nextStyle.id}`)).toHaveAttribute('aria-checked', 'true')
    await expect(page.locator('#create').locator(`video[src="${nextStyle.examples.original.video}"]`)).toHaveCount(1)
  }
  // 首页“Made with”里有落地页的风格名链过去（单风格站也显示）
  await page.goto('/')
  await expect(page.getByTestId(`made-with-link-${style.id}`)).toHaveAttribute('href', `/${styleLandingArticle(style.id)!.slug}`)

  // 登录买积分后，从文末进入首页生成并核对风格。
  if (!solo(article!)) return
  await devLogin(page.request, uniqueEmail('landing'))
  await buyPackage(page.request, 'starter')
  await page.goto(path)
  await page.locator('[data-workspace-link=bottom]').click()
  await page.waitForLoadState('networkidle')
  await page.getByTestId('photo-input').setInputFiles(PHOTO)
  await page.getByTestId(`duration-${styleDurations(style)[0]!.id}`).click()
  if (site.features.consentCheckbox) await page.getByTestId('consent').check()
  await page.getByTestId('generate').click()
  await expect(page.getByTestId('generation-status')).toHaveAttribute('data-status', 'succeeded', { timeout: 60_000 })
  const { generations } = await json<{ generations: Array<{ templateId: string }> }>(page.request.get('/api/generations'))
  expect(generations.map((g) => g.templateId)).toEqual([style.id])
})

test('指南首屏答案与正文内链在关闭脚本后仍可读取', async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL: ORIGIN })
  try {
    for (const [prefix, copy] of [['', en], ['/zh', zh]] as const) {
      for (const article of ARTICLES) {
        if (prefix && !articleLanding(article)) continue
        const text = copy.articles[article.key] as ArticleContent
        await page.goto(`${prefix}${articlePath(article.key)}`)
        const answer = page.locator('h1 + [data-guide-answer]')
        await expect(answer).toHaveText(text.intro)
        await expect(page.getByTestId('generator')).toHaveCount(0)
        await expect(page.locator('article a[href="#create"]')).toHaveCount(0)
        await expect(page.getByRole('link', { name: copy.guides.tryNow, exact: true })).toHaveCount(2)
        for (const viewport of [{ width: 390, height: 844 }, { width: 1366, height: 768 }]) {
          await page.setViewportSize(viewport)
          await expect(answer).toBeInViewport({ ratio: 1 })
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
        }
        const links = text.sections.flatMap((s) => s.links ?? [])
        await expect(page.locator('.prose-article [data-guide-link]')).toHaveCount(links.length)
        for (const link of links) {
          await expect(page.locator(`[data-guide-link="${link.article}"]`)).toHaveAttribute('href', localePath(prefix ? 'zh' : 'en', articlePath(link.article)))
        }
        await expect(page.locator('article [aria-labelledby="related-guides"] a[href="' + prefix + articlePath(article.key) + '"]')).toHaveCount(0)
        await expect(page.locator('article nav').filter({ hasText: copy.studio.contents })).toHaveCount(text.sections.length >= 4 ? 1 : 0)
      }
    }
  } finally {
    await page.close()
  }
})

test('工具模式落地页：首尾跳转首页并预选模式、展示样例和提交相同模式', async ({ page, request }) => {
  // 不依赖任何风格，防止删除文章 style 后和旧风格用例一起跳过。
  const article = ARTICLES.find((a) => a.landing && a.modeId)
  test.skip(site.tool.outputKind === 'video' || !article, '没有工具模式落地页')
  const mode = findToolMode(article!.modeId!)!
  expect(mode).toBeDefined()
  const path = articlePath(article!.key)
  for (const [prefix, copy] of [['', en], ['/zh', zh]] as const) {
    // 从英文页顶部和中文页底部分别进入工作台。
    const href = `${prefix || '/'}?mode=${mode.id}#create`
    const html = await (await request.get(prefix + path)).text()
    expect(html).not.toContain('data-testid="generator"')
    const home = await (await request.get(href)).text()
    const sample = TOOL_SAMPLES.find((s) => s.kind === site.tool.outputKind && s.modeId === mode.id)
    if (sample) expect(home).toContain(`src="${sample.before.src}"`)
    await page.goto(prefix + path)
    await expect(page.locator('#landing-how-to')).toHaveCount(article!.showSteps === false ? 0 : 1)
    await expect(page.getByTestId('landing-other-styles')).toHaveCount(0)
    await expect(page.getByTestId('article-faq').locator('dd:visible')).toHaveCount((copy.articles[article!.key] as ArticleContent).faq?.length ?? 0)
    for (const position of ['top', 'bottom']) await expect(page.locator(`[data-workspace-link="${position}"]`)).toHaveAttribute('href', href)
    await page.locator(prefix ? '[data-workspace-link=bottom]' : '[data-workspace-link=top]').click()
    await expect(page).toHaveURL(ORIGIN + href)
    await page.waitForLoadState('networkidle')
    await expect(page.getByTestId('generator')).toBeInViewport()
    if (site.tool.modes.length > 1) await expect(page.getByTestId(`mode-${mode.id}`)).toHaveAttribute('aria-checked', 'true')
    if (sample) await expect(page.getByTestId(`preview-sample-${sample.id}`)).toHaveAttribute('aria-pressed', 'true')
  }
  if (site.tool.input.kind !== 'image' || site.tool.input.maxFiles !== 1) return
  await page.getByTestId('photo-input').setInputFiles(PHOTO)
  if (site.features.consentCheckbox) await page.getByTestId('consent').check()
  await page.getByTestId('generator-sign-up').click()
  await expect(page.getByTestId('sign-in-modal')).toBeVisible()
  await page.keyboard.press('Escape')
  await devLogin(page.request, uniqueEmail('mode-landing'))
  await buyPackage(page.request, 'starter')
  await page.goto(path)
  await page.locator('[data-workspace-link=bottom]').click()
  await expect(page.getByText(en.studio.restore)).toBeVisible()
  if (site.features.consentCheckbox) await page.getByTestId('consent').check()
  await page.getByTestId('generate').click()
  await expect(page.getByTestId('generation-status')).toHaveAttribute('data-status', 'succeeded', { timeout: 60_000 })
  const { generations } = await json<{ generations: Array<{ templateId: string }> }>(page.request.get('/api/generations'))
  expect(generations.map((g) => g.templateId)).toEqual([mode.id])
})
