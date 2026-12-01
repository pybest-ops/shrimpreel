import { contentTypeForFormat, type Style } from '#/config/site'
import { createToolProvider } from '#/tool/provider'
import { ApiError, isProduction } from '../util'
import { createFalProvider } from './fal'
import { createHaomaoProvider } from './haomao'
import { createNanoapiProvider } from './nanoapi'
import { createYirProvider } from './yir'
import type { ProviderOutputSource, VideoProvider } from './types'

// mock：本地与 e2e 用。几秒后“完成”：
// - 工具模式（带 toolMode 且非视频输出）：按 mode.outputs 声明产出对应模态的真实文件（图片/音频/多轨），本地开发直接看到对应格式结果
// - 视频/旧风格模式：沿用模板源视频（支持 XMP、音乐混流与既有视频 e2e）
// 生成请求带 mockOutcome（仅非生产）：'fail' 模拟失败，'hang' 一直处理中。
function createMockProvider(): VideoProvider {
  return {
    id: 'mock',
    async submit(input) {
      const toolOutputs: ProviderOutputSource[] | null =
        input.toolMode && input.imageKey && input.toolMode.outputs.some((o) => o.kind !== 'video')
          ? input.toolMode.outputs.map((o) => ({
              key: o.key,
              label: o.key,
              kind: o.kind,
              // 复制用户上传文件作为本地模拟输出时保留真实 MIME，避免浏览器按错误扩展名解码失败
              contentType: input.uploadContentType ?? contentTypeForFormat(o.format),
              r2Key: input.imageKey!,
            }))
          : null
      return {
        requestId: `mock_${input.generationId}`,
        meta: {
          ...input.meta,
          readyAt: Date.now() + 3000,
          sourceKey: input.sourceVideoKey,
          ...(toolOutputs ? { mockOutputs: toolOutputs } : {}),
        },
      }
    },
    async status(_requestId, meta) {
      if (meta.mockOutcome === 'hang' || Date.now() < Number(meta.readyAt ?? 0)) return { state: 'pending' }
      if (meta.mockOutcome === 'fail') return { state: 'failed', code: 'mock_failure', message: 'Simulated provider failure' }
      if (Array.isArray(meta.mockOutputs) && meta.mockOutputs.length > 0) {
        return { state: 'completed', outputs: meta.mockOutputs as ProviderOutputSource[] }
      }
      return { state: 'completed', output: { r2Key: String(meta.sourceKey) } }
    },
    costCents: () => 0,
  }
}

// 支持多人风格（多张参考图）的服务商；mock 只走流程，不看照片
export const SEAT_PROVIDERS: readonly string[] = ['haomao', 'mock']

export function activeVideoProviderId(env: Env): VideoProvider['id'] {
  if (env.VIDEO_PROVIDER === 'fal') return 'fal'
  if (env.VIDEO_PROVIDER === 'yir') return 'yir'
  if (env.VIDEO_PROVIDER === 'nanoapi') return 'nanoapi'
  if (env.VIDEO_PROVIDER === 'haomao') return 'haomao'
  if (env.VIDEO_PROVIDER === 'tool') return 'tool'
  if (env.VIDEO_PROVIDER === 'mock' && !isProduction(env)) return 'mock'
  throw new ApiError(503, 'video_not_configured', `Unsupported VIDEO_PROVIDER: ${env.VIDEO_PROVIDER}`)
}

// 生成任务用哪个服务商：风格固定了就用风格的；mock（本地与 e2e）压过一切，这样双人风格也能在 mock 下跑通
export function videoProviderIdForStyle(env: Env, style: Style): VideoProvider['id'] {
  const active = activeVideoProviderId(env)
  if (active === 'mock' || active === 'tool') return active
  return style.provider ?? active
}

export function getVideoProvider(env: Env, id: string = activeVideoProviderId(env)): VideoProvider {
  if (id === 'fal') return createFalProvider(env)
  if (id === 'yir') return createYirProvider(env)
  if (id === 'nanoapi') return createNanoapiProvider(env)
  if (id === 'haomao') return createHaomaoProvider(env)
  if (id === 'tool') {
    const custom = createToolProvider(env)
    if (!custom) throw new ApiError(503, 'video_not_configured', 'VIDEO_PROVIDER=tool requires implementing src/tool/provider.ts')
    return custom
  }
  if (id === 'mock' && !isProduction(env)) return createMockProvider()
  throw new ApiError(503, 'video_not_configured', `Unsupported video provider: ${id}`)
}
