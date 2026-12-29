import { expect, test } from '@playwright/test'
import { ORIGIN, PHOTO, content, json, post, uniqueEmail } from './helpers'

const en = content.en

// 浏览器把 \ 当 /、丢掉 tab 和换行，/.. 规范化后留下 //：这几种 redirect 都会被解析成 https://evil.example/
const OFFSITE = ['/\\evil.example', '/\t/evil.example', '/\\/evil.example', '/..//evil.example']

test('独立登录页已移除，Google 授权失败后在站内原页弹窗，非法地址回退首页', async ({ page }, testInfo) => {
  const offsite: string[] = []
  await page.route(/^https?:\/\/evil\.example\//, (route) => {
    offsite.push(route.request().url())
    return route.fulfill({ contentType: 'text/html', body: 'offsite' })
  })
  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))

  // 旧登录页不再处理跳转，两个语言版本都应返回 404。
  for (const path of ['/sign-in', '/zh/sign-in']) {
    expect((await page.request.get(path)).status()).toBe(404)
  }

  // 模拟取消授权，浏览器实际跟随 Google 回调的跳转，不向外部服务发请求。
  const cancel = async (redirect: string) => {
    await page.context().addCookies([{
      name: 'oauth_state', value: encodeURIComponent(`state|verifier|nonce|${redirect}`), url: ORIGIN,
    }])
    await page.goto('/api/auth/google/callback?state=state&error=access_denied')
    await expect(page.getByTestId('sign-in-modal')).toBeVisible()
  }
  for (const redirect of OFFSITE) {
    await cancel(redirect)
    await expect(page).toHaveURL(`${ORIGIN}/`)
  }
  await cancel('/zh/pricing?ref=sign-in#faq')
  await expect(page).toHaveURL(`${ORIGIN}/zh/pricing?ref=sign-in#faq`)
  await expect(page.getByRole('alert')).toHaveText(content.zh.errors.oauth_state)
  await page.getByTestId('sign-in-modal-close').click()
  await page.reload()
  await expect(page.getByTestId('nav-sign-in')).toBeVisible()
  await expect(page.getByTestId('sign-in-modal')).toHaveCount(0)

  await testInfo.attach('offsite-and-errors', { body: JSON.stringify({ offsite, pageErrors }, null, 2), contentType: 'application/json' })
  expect(offsite).toEqual([])
  expect(pageErrors).toEqual([])
})

test('登录弹窗只显示已知错误码的文案：__proto__ 等原型属性名显示通用错误，页面不崩溃', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))

  for (const code of ['__proto__', 'constructor', 'toString']) {
    // 仅切换锚点不会重新加载页面，每次都从新的页面地址模拟授权回跳。
    const res = await page.goto(`/pricing?case=${code}#signInError=${code}`)
    expect(res?.status(), code).toBe(200)
    await expect(page.getByRole('alert')).toHaveText(en.errors.internal_error)
  }
  await page.goto('/pricing#signInError=oauth_state')
  await expect(page.getByRole('alert')).toHaveText(en.errors.oauth_state)
  expect(pageErrors).toEqual([])
})

test('手机端 Google 一键登录账号冲突时原页弹窗，关闭后可从导航重试', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 })
  // 本地模拟 Google SDK 和账号冲突，避免请求真实 Google 账号。
  await page.route('**/api/me', async (route) => {
    const response = await route.fetch()
    const data = await response.json()
    data.config.googleClientId = 'test-client'
    data.oneTapNonce = 'test-nonce'
    await route.fulfill({ response, json: data })
  })
  await page.route('**/api/auth/google/nonce', (route) => route.fulfill({ json: { nonce: 'test-nonce' } }))
  await page.route('https://accounts.google.com/gsi/client', (route) => route.fulfill({ contentType: 'application/javascript', body: '' }))
  await page.addInitScript(`window.google = { accounts: { id: {
      initialize(options) { this.callback = options.callback },
      prompt() { this.callback({ credential: 'test' }) },
      cancel() {}
    } } }`)
  await page.route('**/api/auth/google/one-tap', (route) => route.fulfill({ status: 409, json: { error: 'account_conflict' } }))
  await page.goto('/pricing?ref=mobile#faq')
  // 错误只显示在这一次弹窗，重新打开时不残留。
  const modal = page.getByTestId('sign-in-modal')
  await expect(modal.getByRole('alert')).toHaveText(en.errors.account_conflict)
  await expect(page).toHaveURL(`${ORIGIN}/pricing?ref=mobile#faq`)
  await modal.getByTestId('sign-in-modal-close').click()
  await page.getByTestId('nav-sign-in').click()
  await expect(modal.getByTestId('google-sign-in')).toBeVisible()
  await expect(modal.getByRole('alert')).toHaveCount(0)
})

// 邮箱验证码登录：非生产环境发码接口直接返回 devCode
type Start = { ok: boolean; cooldownSeconds: number; devCode?: string }

test('邮箱验证码登录：发码后用验证码登录；错码、重复使用被拒；60 秒内不能重发', async ({ request }) => {
  const email = uniqueEmail('email-code')
  const start = await json<Start>(post(request, '/api/auth/email/start', { email: `  ${email.toUpperCase()} `, locale: 'en' }))
  expect(start.devCode).toMatch(/^\d{6}$/)
  expect(start.cooldownSeconds).toBe(60)
  expect((await json<{ error: string }>(post(request, '/api/auth/email/start', { email, locale: 'en' }), 429)).error).toBe('too_soon')

  const wrong = start.devCode === '000000' ? '000001' : '000000'
  expect((await json<{ error: string }>(post(request, '/api/auth/email/verify', { email, code: wrong }), 400)).error).toBe('invalid_code')
  const { user } = await json<{ user: { email: string } }>(post(request, '/api/auth/email/verify', { email, code: start.devCode }))
  expect(user.email).toBe(email)
  expect((await json<{ user: { email: string } }>(request.get('/api/me'))).user.email).toBe(email)
  // 一个码只能用一次
  expect((await json<{ error: string }>(post(request, '/api/auth/email/verify', { email, code: start.devCode }), 400)).error).toBe('invalid_code')
})

test('邮箱验证码登录：输错 5 次后正确的码也作废；格式不对的邮箱返回 400', async ({ request }) => {
  expect((await json<{ error: string }>(post(request, '/api/auth/email/start', { email: 'not-an-email' }), 400)).error).toBe('invalid_email')
  const email = uniqueEmail('email-lockout')
  const { devCode } = await json<Start>(post(request, '/api/auth/email/start', { email }))
  const wrong = devCode === '000000' ? '000001' : '000000'
  for (let i = 0; i < 5; i += 1) await json(post(request, '/api/auth/email/verify', { email, code: wrong }), 400)
  expect((await json<{ error: string }>(post(request, '/api/auth/email/verify', { email, code: devCode }), 400)).error).toBe('invalid_code')
  expect((await json<{ user: null }>(request.get('/api/me'))).user).toBeNull()
})

test('导航登录弹窗：邮箱验证码登录后关闭弹窗并留在定价页', async ({ page }) => {
  await page.goto('/pricing')
  await page.getByTestId('nav-sign-in').click()
  await page.getByTestId('email-input').fill(uniqueEmail('email-ui'))
  await page.getByTestId('email-send-code').click()
  // 本地开发时验证码随接口返回并自动填上
  await expect(page.getByTestId('email-code')).toHaveValue(/^\d{6}$/)
  await expect(page.getByTestId('email-resend')).toBeDisabled()
  await page.getByTestId('email-verify').click()
  await expect(page.getByTestId('sign-in-modal')).toHaveCount(0)
  await expect(page.getByTestId('nav-credits')).toBeVisible()
  await expect(page).toHaveURL(`${ORIGIN}/pricing`)
})

test('生成器：没照片、没勾选协议时点主按钮只出提示；没登录时弹出登录框，邮箱登录后照片还在', async ({ page }) => {
  const g = en.generator
  await page.goto('/')
  const cta = page.getByTestId('generator-sign-up')
  await cta.click()
  await expect(page.getByTestId('toast')).toHaveText(g.needPhoto)
  await expect(page.getByTestId('sign-in-modal')).toHaveCount(0)

  await page.getByTestId('photo-input').setInputFiles(PHOTO)
  await cta.click()
  await expect(page.getByTestId('toast').filter({ hasText: g.needConsent })).toBeVisible()
  await expect(page.getByTestId('sign-in-modal')).toHaveCount(0)

  await page.getByTestId('consent').check()
  await cta.click()
  const modal = page.getByTestId('sign-in-modal')
  await expect(modal).toBeVisible()
  await modal.getByTestId('email-input').fill(uniqueEmail('modal'))
  await modal.getByTestId('email-send-code').click()
  await expect(modal.getByTestId('email-code')).toHaveValue(/^\d{6}$/)
  await modal.getByTestId('email-verify').click()
  // 登录后弹窗关闭，仍在首页，主角照片还在；新账号没有积分，主按钮变成购买
  await expect(modal).toHaveCount(0)
  await expect(page).toHaveURL(`${ORIGIN}/`)
  // 单照片和多位置两种布局的预览都是 blob: 图片
  await expect(page.getByTestId('generator').locator('.studio-stage img[src^="blob:"]')).toHaveCount(1)
  await expect(page.getByTestId('generator-buy')).toBeVisible()
})
