import type { VideoProvider } from '#/server/video/types'

/**
 * 子站专属 AI 工具服务商扩展点（位于站点差异层 `src/tool/`，与母模板同步零冲突）。
 *
 * 用法：
 * 1. 在 `wrangler.jsonc` 里设 `"VIDEO_PROVIDER": "tool"`（本地开发仍默认 `mock`）
 * 2. 在这里对接你的真实推理接口（Replicate / fal.ai 音频或图片模型 / 自建 GPU 容器等）：
 *    - `submit(input)` 可读 `input.imageUrl`（签名后的用户上传文件 URL，音频/图片/视频通用）、`input.toolMode`、`input.inputMeta`
 *    - `status(requestId, meta)` 完成后返回 `outputs`:
 *      - 单输出（如 denoisa 降噪、图片放大）：`[{ key: 'result', label: 'Enhanced', kind: 'audio', contentType: 'audio/wav', url }]`
 *      - 多输出（如 separate-vocals 分轨）：`[{ key: 'vocals', label: 'Vocals', kind: 'audio', contentType: 'audio/wav', url: vocalsUrl }, { key: 'instrumental', label: 'Instrumental', kind: 'audio', contentType: 'audio/wav', url: instUrl }]`
 * 3. 如需额外密钥（例如 `REPLICATE_API_TOKEN` 或 `TOOL_API_KEY`），在 `.dev.vars` 和 `wrangler secret put` 写入即可。
 */
export function createToolProvider(_env: Env): VideoProvider | null {
  return null
}
