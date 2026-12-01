import { DatabaseSync } from 'node:sqlite'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { calculateModeCredits, contentTypeForFormat, extensionForContentType, type ToolMode } from '#/config/site'
import { publicGeneration } from '#/server/http'
import { handleVideoJob } from '#/server/jobs'
import { sniffMediaType } from '#/server/media'
import { sweepExpiredMedia } from '#/server/retention'
import type { GenerationRow } from '#/server/types'
import { getVideoProvider } from '#/server/video'
import type { VideoStatus } from '#/server/video/types'
import { d1Shim, migrate } from './d1-sqlite'

const status = vi.fn<(requestId: string, meta: Record<string, unknown>) => Promise<VideoStatus>>()
vi.mock('#/server/video', () => ({ getVideoProvider: vi.fn(() => ({ id: 'mock', status, costCents: () => 0 })) }))
vi.mock('#/server/notifications', () => ({ notifyGenerationFinished: async () => {} }))

describe('calculateModeCredits：固定 / 按分钟 / 按档位计费', () => {
  it('fixed 模式返回固定积分', () => {
    const mode: ToolMode = { id: 'rmbg', billing: { type: 'fixed', credits: 2 }, outputs: [{ key: 'result', kind: 'image', format: 'PNG' }] }
    expect(calculateModeCredits(mode)).toEqual({ credits: 2, tierId: null })
  })

  it('per_minute 模式按上传时长向上取整，并遵守最低消费', () => {
    const mode: ToolMode = {
      id: 'denoise',
      billing: { type: 'per_minute', creditsPerMinute: 2, minCredits: 3 },
      outputs: [{ key: 'clean', kind: 'audio', format: 'WAV' }],
    }
    expect(calculateModeCredits(mode, { durationSeconds: 20 })).toEqual({ credits: 3, tierId: null })
    expect(calculateModeCredits(mode, { durationSeconds: 61 })).toEqual({ credits: 4, tierId: null })
    expect(calculateModeCredits(mode, { durationSeconds: 180 })).toEqual({ credits: 6, tierId: null })
  })

  it('tiers 模式按指定档位或默认档位计费，未知档位返回 null', () => {
    const mode: ToolMode = {
      id: 'upscale',
      billing: {
        type: 'tiers',
        tiers: [
          { id: '2x', credits: 4, default: true },
          { id: '4x', credits: 10 },
        ],
      },
      outputs: [{ key: 'result', kind: 'image', format: 'PNG' }],
    }
    expect(calculateModeCredits(mode)).toEqual({ credits: 4, tierId: '2x' })
    expect(calculateModeCredits(mode, { tierId: '4x' })).toEqual({ credits: 10, tierId: '4x' })
    expect(calculateModeCredits(mode, { tierId: '8x' })).toBeNull()
  })

  it('格式与扩展名映射覆盖图片、音频、视频常见类型', () => {
    expect(contentTypeForFormat('WAV')).toBe('audio/wav')
    expect(contentTypeForFormat('PNG')).toBe('image/png')
    expect(extensionForContentType('audio/mpeg; charset=binary')).toBe('mp3')
    expect(extensionForContentType('audio/flac')).toBe('flac')
    expect(extensionForContentType('image/jpeg')).toBe('jpg')
  })
})

describe('sniffMediaType：多模态文件头魔数嗅探', () => {
  const bytesOf = (...vals: (number | string)[]) => {
    const out: number[] = []
    for (const v of vals) {
      if (typeof v === 'number') out.push(v)
      else for (let i = 0; i < v.length; i++) out.push(v.charCodeAt(i))
    }
    return new Uint8Array(out)
  }

  it('识别图片、音频（WAV / MP3 / FLAC / OGG / M4A）和视频（MP4 / MOV / WebM）', () => {
    expect(sniffMediaType(bytesOf(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg')
    expect(sniffMediaType(bytesOf(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('image/png')
    expect(sniffMediaType(bytesOf('RIFF', 0, 0, 0, 0, 'WAVE'))).toBe('audio/wav')
    expect(sniffMediaType(bytesOf('fLaC', 0, 0, 0, 0))).toBe('audio/flac')
    expect(sniffMediaType(bytesOf('OggS', 0, 0, 0, 0))).toBe('audio/ogg')
    expect(sniffMediaType(bytesOf('ID3', 3, 0, 0))).toBe('audio/mpeg')
    expect(sniffMediaType(bytesOf(0xff, 0xfb, 0x90, 0x00))).toBe('audio/mpeg')
    expect(sniffMediaType(bytesOf(0, 0, 0, 20, 'ftyp', 'M4A '))).toBe('audio/mp4')
    expect(sniffMediaType(bytesOf(0, 0, 0, 20, 'ftyp', 'isom'), ['audio/mp4', 'audio/mpeg'])).toBe('audio/mp4')
    expect(sniffMediaType(bytesOf(0, 0, 0, 20, 'ftyp', 'isom'))).toBe('video/mp4')
    expect(sniffMediaType(bytesOf(0, 0, 0, 20, 'ftyp', 'qt  '))).toBe('video/quicktime')
    expect(sniffMediaType(bytesOf(0x1a, 0x45, 0xdf, 0xa3, 0x01))).toBe('video/webm')
  })

  it('拒绝伪装文本或未知文件头', () => {
    expect(sniffMediaType(bytesOf('<html>fake</html>'))).toBeNull()
    expect(sniffMediaType(bytesOf(0x00, 0x01, 0x02))).toBeNull()
  })
})

describe('多轨/多文件输出：入库、公开结构与到期清理', () => {
  let sqlite: DatabaseSync
  let store: Map<string, { bytes: Uint8Array; contentType: string }>
  let deleted: string[]
  let env: Env

  beforeEach(() => {
    sqlite = new DatabaseSync(':memory:')
    migrate(sqlite)
    store = new Map()
    deleted = []
    const media = {
      async get(key: string) {
        const hit = store.get(key)
        if (!hit) return null
        return {
          size: hit.bytes.byteLength,
          httpMetadata: { contentType: hit.contentType },
          body: new ReadableStream({
            start(c) {
              c.enqueue(hit.bytes)
              c.close()
            },
          }),
          async arrayBuffer() {
            return hit.bytes.buffer.slice(hit.bytes.byteOffset, hit.bytes.byteOffset + hit.bytes.byteLength)
          },
        }
      },
      async put(key: string, value: Uint8Array, opts?: { httpMetadata?: { contentType?: string } }) {
        store.set(key, { bytes: value, contentType: opts?.httpMetadata?.contentType ?? 'application/octet-stream' })
      },
      async delete(keys: string | string[]) {
        const list = Array.isArray(keys) ? keys : [keys]
        for (const k of list) {
          deleted.push(k)
          store.delete(k)
        }
      },
    }
    env = {
      DB: d1Shim(sqlite),
      MEDIA: media,
      VIDEO_QUEUE: { send: async () => {} },
      SITE_URL: 'https://example.com',
    } as unknown as Env
    const now = '2026-01-01T00:00:00.000Z'
    sqlite.prepare('INSERT INTO users (id, email, credits, created_at) VALUES (?, ?, 0, ?)').run('usr_1', 'u@example.com', now)
    sqlite
      .prepare(
        `INSERT INTO generations (id, user_id, template_id, duration_id, duration_seconds, credits_cost, upload_id, status, provider,
         provider_request_id, input_meta_json, created_at, updated_at)
         VALUES ('gen_stems', 'usr_1', 'stems-2', 'stems-2', 120, 2, 'upl_1', 'processing', 'mock', 'req_1', ?, ?, ?)`,
      )
      .run(JSON.stringify({ modeId: 'stems-2', fileName: 'song.mp3', inputDurationSeconds: 120 }), now, now)
    store.set('src/vocals.wav', { bytes: new Uint8Array([1, 2, 3]), contentType: 'audio/wav' })
    store.set('src/inst.wav', { bytes: new Uint8Array([4, 5, 6, 7]), contentType: 'audio/wav' })
    status.mockReset()
    vi.mocked(getVideoProvider).mockReturnValue({ id: 'mock', submit: vi.fn(), status, costCents: () => 0 })
  })

  it('双轨音频（vocals + instrumental）写入 outputs_json，publicGeneration 暴露两条下载地址，到期清理删掉全部 R2 对象', async () => {
    status.mockResolvedValue({
      state: 'completed',
      outputs: [
        { key: 'vocals', label: 'Vocals', kind: 'audio', contentType: 'audio/wav', r2Key: 'src/vocals.wav' },
        { key: 'instrumental', label: 'Instrumental', kind: 'audio', contentType: 'audio/wav', r2Key: 'src/inst.wav' },
      ],
    })

    await handleVideoJob(env, { kind: 'poll', generationId: 'gen_stems' })

    const row = sqlite.prepare('SELECT * FROM generations WHERE id = ?').get('gen_stems') as unknown as GenerationRow
    expect(row.status).toBe('succeeded')
    expect(row.output_r2_key).toBe('outputs/usr_1/gen_stems-vocals.wav')

    const pub = publicGeneration(row)
    expect(pub.modeId).toBe('stems-2')
    expect(pub.fileName).toBe('song.mp3')
    expect(pub.outputs).toEqual([
      { key: 'vocals', label: 'Vocals', kind: 'audio', contentType: 'audio/wav', url: '/api/generations/gen_stems/outputs/vocals', bytes: 3 },
      {
        key: 'instrumental',
        label: 'Instrumental',
        kind: 'audio',
        contentType: 'audio/wav',
        url: '/api/generations/gen_stems/outputs/instrumental',
        bytes: 4,
      },
    ])
    expect(store.get('outputs/usr_1/gen_stems-vocals.wav')?.contentType).toBe('audio/wav')
    expect(store.get('outputs/usr_1/gen_stems-instrumental.wav')?.contentType).toBe('audio/wav')

    // 模拟 40 天后过期清理：两条音轨都被删除，outputs_json 与 output_r2_key 一并清空
    const future = Date.now() + 40 * 86400_000
    const swept = await sweepExpiredMedia(env, { now: future })
    expect(swept.outputs).toBe(1)
    expect(deleted).toContain('outputs/usr_1/gen_stems-vocals.wav')
    expect(deleted).toContain('outputs/usr_1/gen_stems-instrumental.wav')
    const after = sqlite.prepare('SELECT output_r2_key, outputs_json, expired_at FROM generations WHERE id = ?').get('gen_stems') as Record<string, unknown>
    expect(after.output_r2_key).toBeNull()
    expect(after.outputs_json).toBeNull()
    expect(after.expired_at).toBeTruthy()
  })
})
