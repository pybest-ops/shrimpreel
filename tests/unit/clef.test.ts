import { readFileSync } from 'node:fs'
import { Hono } from 'hono'
import { describe, expect, it, vi } from 'vitest'
import { handoffRoutes } from '#/server/handoff'
import { getModerationProvider } from '#/server/moderation'
import { readSharePoster } from '#/server/shares'
import { ApiError } from '#/server/util'

// 模型只接收本地测试替身，测试照片不发往 Cloudflare。
const photo = readFileSync('tests/fixtures/photo.jpg')
const input = { bytes: photo, contentType: 'image/jpeg' }
const safe = { minor_safety: { noul: 0.1 }, nudity_or_sexual: { noul: 0.6999 }, graphic_violence: { noul: 0 } }

// 模拟 Worker 绑定，避免依赖真实账号和模型费用。
function bindings(answers: unknown) {
  return { MODERATION_PROVIDER: 'clef', AI: { run: vi.fn().mockResolvedValue({ answers }) }, IMAGES: { input: vi.fn() } }
}

describe('Cloudflare 图片审核', () => {
  it('普通照片一次检查三项，低于阈值时放行且不缩图', async () => {
    const env = bindings(safe)
    expect(await getModerationProvider(env as unknown as Env).checkImage(input)).toEqual({ allowed: true })
    expect(env.IMAGES.input).not.toHaveBeenCalled()
    expect(env.AI.run).toHaveBeenCalledTimes(1)
    const [model, request] = env.AI.run.mock.calls[0]!
    expect(model).toBe('@cf/cloudflare/clef-flash')
    expect(request.images).toEqual([{ content_type: 'image/jpeg', base64: photo.toString('base64') }])
    expect(Object.keys(request.questions).sort()).toEqual(Object.keys(safe).sort())
  })

  it.each([['minor_safety', 0.5], ['nudity_or_sexual', 0.7], ['graphic_violence', 0.75]] as const)('达到 %s 阈值时拒绝', async (name, score) => {
    const env = bindings({ ...safe, [name]: { type: 'noul', noul: score } })
    expect(await getModerationProvider(env as unknown as Env).checkImage(input)).toEqual({ allowed: false, reason: name })
  })

  it('即使前一项已命中，缺项、非法分数和服务异常也按不可用处理', async () => {
    const env = bindings(null)
    const provider = getModerationProvider(env as unknown as Env)
    for (const noul of [undefined, null, NaN, -1, 1.01, '0']) {
      env.AI.run.mockResolvedValueOnce({ answers: { ...safe, minor_safety: { noul: 1 }, graphic_violence: { noul } } })
      await expect(provider.checkImage(input)).rejects.toMatchObject({ status: 503, code: 'moderation_unavailable' })
    }
    env.AI.run.mockRejectedValueOnce(new Error('timeout'))
    await expect(provider.checkImage(input)).rejects.toMatchObject({ status: 503 })
    expect(() => getModerationProvider({ MODERATION_PROVIDER: 'clef' } as Env)).toThrow(ApiError)
  })

  it('超过像素或字节上限时只审核缩图，缩图失败不放行', async () => {
    const env = bindings(safe)
    const provider = getModerationProvider(env as unknown as Env)
    // 模拟一张小文件高像素 PNG 的文件头。
    const png = Buffer.from('89504e470d0a1a0a0000000d494844520000177000000fa0', 'hex')
    const large = Buffer.concat([photo], 4 * 1024 * 1024)
    const output = vi.fn().mockResolvedValue({ response: () => new Response(photo) })
    env.IMAGES.input.mockReturnValue({ transform: () => ({ output }) })
    await provider.checkImage({ bytes: png, contentType: 'image/png' })
    await provider.checkImage({ ...input, bytes: large })
    expect(output).toHaveBeenCalledTimes(2)
    expect(env.AI.run.mock.calls[0]![1].images[0].base64).toBe(photo.toString('base64'))
    output.mockRejectedValueOnce(new Error('resize failed'))
    await expect(provider.checkImage({ ...input, bytes: large })).rejects.toMatchObject({ status: 503 })
    expect(env.AI.run).toHaveBeenCalledTimes(2)
  })

  it('分享封面拒绝时只返回分类，不提供模型分数', async () => {
    const env = bindings({ ...safe, minor_safety: { noul: 1 }, nudity_or_sexual: { noul: 1 } })
    const request = new Request('https://example.com', { method: 'POST', body: photo, headers: { 'content-length': String(photo.length) } })
    await expect(readSharePoster(env as unknown as Env, request)).rejects.toMatchObject({ status: 422, code: 'share_rejected', message: 'minor_safety' })
  })

  it('手机传图拒绝时不写入 R2，也不删除待用凭证', async () => {
    const env = bindings({ ...safe, nudity_or_sexual: { noul: 1 } })
    const MEDIA = {
      head: async (key: string) =>
        key.endsWith('/pending')
          ? { customMetadata: { expiresAt: String(Date.now() + 60000), takeHash: 'a'.repeat(64), sidHash: 'b'.repeat(64) } }
          : null,
      put: vi.fn(), delete: vi.fn(),
    }
    const form = new FormData()
    form.set('token', 'x'.repeat(32))
    form.set('file', new Blob([photo]), 'test.jpg')
    const request = new Request('https://example.com/photo', { method: 'POST', body: form })
    request.headers.set('content-length', String((await request.clone().arrayBuffer()).byteLength))
    const app = new Hono()
      .onError((err, c) => c.json({ message: err.message }, err instanceof ApiError ? err.status as 422 : 500))
      .route('/', handoffRoutes)
    const response = await app.request(request, undefined, { ...env, MEDIA })
    expect(response.status).toBe(422)
    expect(await response.json()).toEqual({ message: 'nudity_or_sexual' })
    expect(MEDIA.put).not.toHaveBeenCalled()
    expect(MEDIA.delete).not.toHaveBeenCalled()
  })
})
