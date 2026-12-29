import { site } from '#/config/site'
import { preparePhoto } from './prepare-photo'

export type MediaProblem =
  | 'photo_too_small'
  | 'photo_bad_ratio'
  | 'heic_unsupported'
  | 'unsupported_file_type'
  | 'file_too_large'
  | 'media_too_long'

export interface PreparedMedia {
  file: File
  durationSeconds: number | null
  problem: MediaProblem | null
}

// 浏览器端读取音视频时长（只读元数据，不解码整条流）
function probeMediaDuration(file: File, kind: 'audio' | 'video'): Promise<number | null> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const el = document.createElement(kind)
    el.preload = 'metadata'
    const finish = (value: number | null) => {
      el.removeAttribute('src')
      URL.revokeObjectURL(url)
      resolve(value)
    }
    const timer = setTimeout(() => finish(null), 8000)
    el.onloadedmetadata = () => {
      clearTimeout(timer)
      const d = el.duration
      finish(Number.isFinite(d) && d > 0 ? Math.round(d) : null)
    }
    el.onerror = () => {
      clearTimeout(timer)
      finish(null)
    }
    el.src = url
  })
}

// 通用浏览器端文件预处理：
// - 图片：复用 preparePhoto（缩放超大手机原图，配置了 imageConstraints 时校验最小边与长宽比）
// - 音频 / 视频：校验类型、大小与最长时长（maxDurationSeconds），并返回探测到的时长用于实时计费
export async function prepareMedia(file: File): Promise<PreparedMedia> {
  const input = site.tool.input
  if (input.kind === 'image') {
    const prepared = await preparePhoto(file, {
      constraints: input.imageConstraints,
      allowedTypes: input.contentTypes,
    })
    if (prepared.problem) return { file: prepared.file, durationSeconds: null, problem: prepared.problem }
    file = prepared.file
    if (!(input.contentTypes as readonly string[]).includes(file.type)) {
      return { file, durationSeconds: null, problem: 'unsupported_file_type' }
    }
    if (file.size > input.maxBytes) {
      return { file, durationSeconds: null, problem: 'file_too_large' }
    }
    return { file, durationSeconds: null, problem: null }
  }

  if (input.kind === 'audio' || input.kind === 'video') {
    if (file.type && !(input.contentTypes as readonly string[]).includes(file.type)) {
      return { file, durationSeconds: null, problem: 'unsupported_file_type' }
    }
    if (file.size > input.maxBytes) {
      return { file, durationSeconds: null, problem: 'file_too_large' }
    }
    const durationSeconds = await probeMediaDuration(file, input.kind)
    if (input.maxDurationSeconds && durationSeconds && durationSeconds > input.maxDurationSeconds) {
      return { file, durationSeconds, problem: 'media_too_long' }
    }
    return { file, durationSeconds, problem: null }
  }

  return { file, durationSeconds: null, problem: null }
}
