import { expect, test } from '@playwright/test'
import { TOOL_MODES, calculateModeCredits, cheapestPackageCovering, defaultToolMode, formatPrice, site } from '../../src/config/site'
import { ORIGIN, json, PHOTO, SHORTEST, SOLO_HOME, content, credits, devLogin, ledger, pkg, uniqueEmail } from './helpers'

const IS_TOOL_MODE = site.tool.outputKind !== 'video'
// 默认赠送与购买流水分别核对
const WELCOME = site.signupBonusCredits
const STARTER = pkg('starter').credits
const DEFAULT_COST = IS_TOOL_MODE ? calculateModeCredits(defaultToolMode)!.credits : SHORTEST.credits
const HIGHEST_MODE = TOOL_MODES[TOOL_MODES.length - 1]!
const HIGHEST_COST = IS_TOOL_MODE ? calculateModeCredits(HIGHEST_MODE)!.credits : site.durations[site.durations.length - 1]!.credits

// 最小主路径：真实 UI 操作，mock 支付 + mock 生成，验证积分、视频、账单三处数据一致
// 未登录点购买：弹登录窗（不整页跳 /sign-in），URL 停在定价页
test('定价页未登录点购买：弹登录窗不跳转', async ({ page }) => {
  await page.goto('/pricing')
  await expect(page.getByTestId('nav-sign-in').or(page.getByTestId('account-menu'))).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('waffo-checkout')).toContainText(content.en.pricing.waffo.preview)
  await page.getByTestId('buy-starter').click()
  await expect(page.getByTestId('sign-in-modal')).toBeVisible()
  await expect(page).toHaveURL(/\/pricing$/)
})

test('新用户：登录 → 购买 → 生成 → 个人中心看到视频与账单', async ({ page }, testInfo) => {
  const shot = async (name: string) => testInfo.attach(name, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' })

  await page.goto('/')
  // 截图会给输入框留下空的 style 属性，水合前截图会触发 React 的属性不一致警告；等会话加载出登录按钮（已水合）再截
  await expect(page.getByTestId('generator-sign-up')).toBeVisible()
  await shot('01-landing')

  // 导航栏登录是弹窗：在弹窗里登录后弹窗关闭，仍停在首页
  await page.getByTestId('nav-sign-in').click()
  const modal = page.getByTestId('sign-in-modal')
  await expect(modal).toBeVisible()
  await modal.getByTestId('dev-email').fill(uniqueEmail('smoke'))
  await modal.getByTestId('dev-login').click()
  await expect(modal).toHaveCount(0)
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByTestId('nav-credits')).toHaveText(`${WELCOME} credits`)
  await page.goto('/dashboard')
  await expect(page.getByTestId('dashboard-credits')).toHaveText(`${WELCOME} credits`)

  await page.goto('/pricing')
  await page.getByTestId('buy-starter').click()
  await expect(page.getByTestId('mock-checkout')).toBeVisible()
  await shot('02-mock-checkout')
  await page.getByTestId('mock-pay').click()
  await expect(page.getByTestId('checkout-result')).toHaveAttribute('data-status', 'paid')
  await expect(page.getByTestId('nav-credits')).toHaveText(`${WELCOME + STARTER} credits`)
  await shot('03-checkout-paid')

  await page.goto(SOLO_HOME)
  // 按钮出现 = 已水合且会话加载完；之前的输入事件 React 接收不到
  await expect(page.getByTestId('generate')).toBeVisible()
  await page.getByTestId('photo-input').setInputFiles(PHOTO)
  if (IS_TOOL_MODE) {
    if (TOOL_MODES.length > 1) await page.getByTestId(`mode-${defaultToolMode.id}`).click()
  } else {
    await page.getByTestId(`duration-${SHORTEST.id}`).click()
  }
  if (site.features.consentCheckbox) await page.getByTestId('consent').check()
  await expect(page.getByTestId('generate')).toBeEnabled()
  await page.getByTestId('generate').click()
  await expect(page.getByTestId('generation-status')).toHaveAttribute('data-status', 'succeeded', { timeout: 60_000 })
  await expect(page.getByTestId('generation-output')).toBeVisible()
  // 结果带 AI 生成标识与保存期限提示
  await expect(page.getByTestId('generator').getByTestId('ai-badge')).toBeVisible()
  await expect(page.getByTestId('ai-notice')).toContainText('AI-generated')
  await expect(page.getByTestId('nav-credits')).toHaveText(`${WELCOME + STARTER - DEFAULT_COST} credits`)
  await shot('04-generation-succeeded')
  await expect(page.getByRole('heading', { name: content.en.studio.recent })).toBeVisible()
  await page.getByRole('button', { name: content.en.generator.makeAnother }).click()
  await expect(page.getByTestId('generation-output')).toHaveCount(0)
  await expect(page.getByTestId('consent')).not.toBeChecked()
  await expect(page.getByTestId('generator').locator('img[src^="blob:"]')).toHaveCount(0)

  await page.goto('/dashboard')
  const item = page.getByTestId('video-item')
  await expect(item).toHaveCount(1)
  await expect(item).toHaveAttribute('data-status', 'succeeded')
  await expect(item).toHaveAttribute('data-media', 'available')
  await expect(item.getByTestId('ai-badge')).toBeVisible()
  const mediaSelector = site.tool.outputKind === 'image' ? '[data-testid="output-image"]' : site.tool.outputKind === 'audio' ? 'audio' : 'video'
  const src = await item.locator(mediaSelector).first().getAttribute('src')
  const outputRes = await page.request.get(src!)
  expect(outputRes.status()).toBe(200)
  if (site.tool.outputKind === 'image') expect(outputRes.headers()['content-type']).toMatch(/^image\//)
  else if (site.tool.outputKind === 'audio') expect(outputRes.headers()['content-type']).toMatch(/^audio\//)
  else expect(outputRes.headers()['content-type']).toBe('video/mp4')
  await shot('05-dashboard')

  await page.goto('/dashboard/billing')
  await expect(page.getByTestId('orders-table').locator('tbody tr')).toHaveCount(1)
  await expect(page.getByTestId('ledger-table').locator('tbody tr')).toHaveCount(WELCOME ? 3 : 2)
  await shot('06-billing')
  const entries = await ledger(page.request)
  expect(entries.map((e) => [e.reason, e.delta]).sort()).toEqual([
    ['generation', -DEFAULT_COST],
    ['purchase', STARTER],
    ...(WELCOME ? [['signup_bonus', WELCOME]] : []),
  ])
})

test('中文站：购买流程全程保持 /zh 前缀', async ({ page }) => {
  await page.goto('/zh/dashboard')
  await page.getByTestId('dashboard-sign-in').click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await page.getByTestId('dev-email').fill(uniqueEmail('zh'))
  await page.getByTestId('dev-login').click()
  await expect(page.getByTestId('dashboard-credits')).toBeVisible()
  await expect(page).toHaveURL(/\/zh\/dashboard$/)

  await page.goto('/zh/pricing')
  await page.getByTestId('buy-party').click()
  await expect(page).toHaveURL(/\/zh\/checkout\/mock\?order=/)
  await page.getByTestId('mock-pay').click()
  await expect(page).toHaveURL(/\/zh\/checkout\/success\?order=/)
  await expect(page.getByTestId('checkout-result')).toHaveAttribute('data-status', 'paid')
})

// 付费墙在想生成的那一刻：余额不足时生成器直接下单够用的最便宜的包，不用先跳价格页
test('生成器就地购买：余额不足时按钮是够用的最便宜的包，点击进收银台，付款后积分到账', async ({ page }) => {
  await devLogin(page.request, uniqueEmail('inline-buy'))
  const balance = await credits(page.request)
  const shortfall = HIGHEST_COST - balance
  expect(shortfall, '注册赠送已够用时本用例没有意义').toBeGreaterThan(0)
  const pack = cheapestPackageCovering(shortfall)!

  await page.goto(SOLO_HOME)
  await expect(page.getByTestId('generator-balance')).toBeVisible()
  if (IS_TOOL_MODE) {
    if (TOOL_MODES.length > 1) await page.getByTestId(`mode-${HIGHEST_MODE.id}`).click()
  } else {
    const longest = site.durations[site.durations.length - 1]!
    await page.getByTestId(`duration-${longest.id}`).click()
  }
  const buy = page.getByTestId('generator-buy')
  await expect(buy).toHaveText(content.en.generator.ctaBuyPack(pack.credits, formatPrice(pack.priceCents, pack.currency)))
  await expect(page.getByTestId('generator-see-packs')).toHaveAttribute('href', '/pricing')
  await buy.click()
  await expect(page.getByTestId('mock-checkout')).toBeVisible()
  await page.getByTestId('mock-pay').click()
  await expect(page.getByTestId('checkout-result')).toHaveAttribute('data-status', 'paid')
  await expect(page.getByTestId('nav-credits')).toHaveText(`${balance + pack.credits} credits`)
})


// 只使用新建的测试账号验证默认奖励，不能通过注销刷积分
test('注册赠送：重复登录不叠加，注销后同邮箱重新注册不再赠送', async ({ request }) => {
  const email = uniqueEmail('signup-once')
  const first = await devLogin(request, email)
  expect(first.credits).toBe(WELCOME)
  expect((await devLogin(request, email)).credits).toBe(WELCOME)
  expect((await ledger(request)).filter((e) => e.reason === 'signup_bonus')).toHaveLength(WELCOME ? 1 : 0)
  await json(request.delete('/api/account', { headers: { origin: ORIGIN } }))
  const next = await devLogin(request, email)
  expect(next.id).not.toBe(first.id)
  expect(next.credits).toBe(0)
  expect(await ledger(request)).toEqual([])
})
