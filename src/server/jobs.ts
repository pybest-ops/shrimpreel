import { defaultStyle, extensionForContentType, findStyle, findStyleDuration, findToolMode, site } from '#/config/site'
import { jobToken, signedUploadUrl, templateSourceUrl } from './media'
import { expireStatements, generationRefundStatements } from './credits'
import { parseInputMeta } from './http'
import { moderateOutput } from './output-moderation'
import { reconcilePendingOrders } from './reconcile'
import type { GenerationRow, StoredOutput, UploadRow, VideoJobMessage } from './types'
import { sweepExpiredMedia, sweepHandoff } from './retention'
import { grantDueSubscriptions } from './subscriptions'
import { nowIso, isProduction } from './util'
import { getVideoProvider } from './video'
import { videoModelName } from './video/model-name'
import { VideoProviderError } from './video/types'
import { muxStyleMusicBytes } from './music'
import { appendXmpToBytes, tagOutputWithXmp } from './xmp'

const JOB_TIMEOUT_MINUTES = 45
// 成片大小上限：带 Content-Length 且超缓冲上限时直接流式写入 R2，不占 Worker 内存；没带时最多读 24 MB（128 MB Isolate 红线）
export const MAX_OUTPUT_BYTES = 100 * 1024 * 1024
export const MAX_BUFFERED_OUTPUT_BYTES = 24 * 1024 * 1024
export const OUTPUT_DOWNLOAD_TIMEOUT_MS = 60_000
const MAX_OUTPUT_REDIRECTS = 5
const VIDEO_CONTENT_TYPE = 'video/mp4'

function isDisallowedDownloadHost(hostname: string) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (host === 'localhost' || host === '::1' || host.endsWith('.local') || host.endsWith('.internal')) return true
  if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) return true
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (!ipv4) return false
  const [a, b] = [Number(ipv4[1]), Number(ipv4[2])]
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
}

// P2-3：下载上游成片和每一跳重定向只允许 https:（仅非生产环境的本机环回测试放行 http://localhost / 127.0.0.1）
export function assertSafeOutputUrl(rawUrl: string, env: Env) {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new Error('unsafe output url: invalid')
  }
  const localHttpOk = !isProduction(env) && parsed.protocol === 'http:' && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
  if (parsed.protocol !== 'https:' && !localHttpOk) {
    throw new Error(`unsafe output url protocol: ${parsed.protocol}`)
  }
  if (isProduction(env) && isDisallowedDownloadHost(parsed.hostname)) {
    throw new Error(`unsafe output url host: ${parsed.hostname}`)
  }
  return parsed.toString()
}

async function fetchSafeOutput(env: Env, url: string): Promise<Response> {
  let currentUrl = assertSafeOutputUrl(url, env)
  for (let hop = 0; hop <= MAX_OUTPUT_REDIRECTS; hop++) {
    const response = await fetch(currentUrl, { redirect: 'manual', signal: AbortSignal.timeout(OUTPUT_DOWNLOAD_TIMEOUT_MS) })
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      await response.body?.cancel()
      if (!location) throw new Error(`download output failed: HTTP ${response.status} without location`)
      if (hop === MAX_OUTPUT_REDIRECTS) throw new Error('download output failed: too many redirects')
      currentUrl = assertSafeOutputUrl(new URL(location, currentUrl).toString(), env)
      continue
    }
    if (!response.ok) throw new Error(`download output failed: HTTP ${response.status}`)
    return response
  }
  throw new Error('download output failed: too many redirects')
}

async function readBoundedBody(response: Response, declared: number, maxBytes: number): Promise<Uint8Array | null> {
  if (!response.body) throw new Error('download output failed: empty body')
  const reader = response.body.getReader()
  const chunks: Array<Uint8Array | null> = []
  let size = 0

  if (Number.isSafeInteger(declared) && declared > 0 && declared <= maxBytes) {
    const bytes = new Uint8Array(declared)
    let offset = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return offset === declared ? bytes : bytes.subarray(0, offset)
      if (offset + value.byteLength > maxBytes) {
        await reader.cancel()
        return null
      }
      if (offset + value.byteLength > bytes.byteLength) {
        // 服务端实际响应略大于声明的 Content-Length：把已读前缀转入通用分块队列继续读到 EOF
        chunks.push(bytes.subarray(0, offset), value)
        size = offset + value.byteLength
        break
      }
      bytes.set(value, offset)
      offset += value.byteLength
    }
  }

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > maxBytes) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]!
    chunks[i] = null
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

// 把服务商给的成片地址存进 R2；超过上限返回 false（调用方判失败、退积分），不把超大文件读进内存
export async function storeOutputFromUrl(
  env: Env,
  url: string,
  key: string,
  limits = { streamed: MAX_OUTPUT_BYTES, buffered: MAX_BUFFERED_OUTPUT_BYTES },
) {
  const response = await fetchSafeOutput(env, url)
  const httpMetadata = { contentType: VIDEO_CONTENT_TYPE }
  const header = response.headers.get('content-length')
  const declared = header === null ? NaN : Number(header)
  if (Number.isSafeInteger(declared) && declared > limits.buffered) {
    if (declared > limits.streamed) {
      await response.body?.cancel()
      return false
    }
    await env.MEDIA.put(key, response.body, { httpMetadata })
    return true
  }
  const bytes = await readBoundedBody(response, declared, limits.buffered)
  if (!bytes) return false
  await env.MEDIA.put(key, bytes, { httpMetadata })
  return true
}
const POLL_DELAY_SECONDS: Record<string, number> = { mock: 2, tool: 5, fal: 20, yir: 20, nanoapi: 30, haomao: 30 }

export async function enqueueJob(env: Env, message: VideoJobMessage, delaySeconds = 0) {
  await env.VIDEO_QUEUE.send(message, delaySeconds > 0 ? { delaySeconds } : undefined)
}

export async function handleQueueBatch(batch: MessageBatch<VideoJobMessage>, env: Env) {
  for (const message of batch.messages) {
    try {
      await handleVideoJob(env, message.body)
      message.ack()
    } catch (error) {
      console.error('video job failed, will retry', message.body, error)
      message.retry({ delaySeconds: Math.min(300, 10 * 2 ** message.attempts) })
    }
  }
}

// 死信：主队列消息重试 max_retries 次仍失败后转入 DLQ（wrangler.jsonc），由同一个 Worker 消费。
// 任务判失败并退积分（已结束的任务不受影响），健康检查按 error_code = dead_letter 告警
export async function handleDeadLetterBatch(batch: MessageBatch<VideoJobMessage>, env: Env) {
  for (const message of batch.messages) {
    console.error('video job dead-lettered', message.body)
    try {
      await handleDeadLetter(env, message.body)
      message.ack()
    } catch (error) {
      console.error('dead letter handling failed', message.body, error)
      message.retry()
    }
  }
}

export async function handleDeadLetter(env: Env, message: VideoJobMessage) {
  const failed = await failGeneration(env, message.generationId, 'dead_letter', `Queue message (${message.kind}) exhausted its retries`)
  // 无论本次还是前次死信重试，只要任务已处于 failed，均确保 R2 上可能已写入的未登记孤儿成片被删除（删除抛错则由 DLQ 重试）
  const row = await env.DB.prepare('SELECT user_id, status FROM generations WHERE id = ?')
    .bind(message.generationId)
    .first<{ user_id: string; status: string }>()
  if (row?.status === 'failed') {
    await env.MEDIA.delete(`outputs/${row.user_id}/${message.generationId}.mp4`)
  }
  return failed
}

export async function handleVideoJob(env: Env, message: VideoJobMessage) {
  const generation = await env.DB.prepare('SELECT * FROM generations WHERE id = ?')
    .bind(message.generationId)
    .first<GenerationRow>()
  if (!generation) return
  if (message.kind === 'submit') await submitGeneration(env, generation)
  else await pollGeneration(env, generation)
}

async function submitGeneration(env: Env, generation: GenerationRow) {
  if (generation.status !== 'queued') return
  // 先抢占：队列至少投递一次，重复消息不能重复向 provider 提交（会重复计费）
  const claimed = await env.DB.prepare(
    `UPDATE generations SET status = 'processing', attempts = attempts + 1, updated_at = ? WHERE id = ? AND status = 'queued'`,
  )
    .bind(nowIso(), generation.id)
    .run()
  if (!claimed.meta.changes) return

  const inputMeta = parseInputMeta(generation.input_meta_json)
  const toolMode = inputMeta?.modeId ? findToolMode(inputMeta.modeId) : undefined
  const style = findStyle(generation.template_id) ?? (toolMode ? defaultStyle : undefined)
  const duration = style ? findStyleDuration(style, generation.duration_id) : undefined
  const sourceFile = duration ? style?.sources[duration.id] : toolMode ? defaultStyle.sources[site.durations[0]!.id] : undefined
  const upload = await env.DB.prepare('SELECT * FROM uploads WHERE id = ?').bind(generation.upload_id).first<UploadRow>()
  // 双人生成还要第二张照片，同样不能缺或过期
  const secondUpload = generation.second_upload_id
    ? await env.DB.prepare('SELECT * FROM uploads WHERE id = ?').bind(generation.second_upload_id).first<UploadRow>()
    : null
  const secondMissing = Boolean(generation.second_upload_id) && (!secondUpload || Boolean(secondUpload.expired_at))
  const invalidVideo = !toolMode && (!duration || !style || !sourceFile)
  if (invalidVideo || !style || !upload || upload.expired_at || secondMissing) {
    await failGeneration(env, generation.id, 'invalid_input', 'Upload, style or duration no longer exists')
    return
  }

  const provider = getVideoProvider(env, generation.provider)
  const baseMeta = parseMeta(generation.provider_meta)
  // 多人风格：可选位置的照片按风格里的位置顺序排列；照片已过期（清理或下架）的位置跳过，由源视频里的人照旧出演
  const seatRows = style.seats?.length
    ? (
        await env.DB.prepare(
          'SELECT s.seat_id, u.r2_key FROM generation_seats s JOIN uploads u ON u.id = s.upload_id WHERE s.generation_id = ? AND u.expired_at IS NULL',
        )
          .bind(generation.id)
          .all<{ seat_id: string; r2_key: string }>()
      ).results
    : []
  const seatImages = (style.seats ?? []).flatMap((seat) => seatRows.filter((row) => row.seat_id === seat.id).map((row) => ({ seatId: seat.id, key: row.r2_key })))

  // 签名在 try 里：生产环境 SESSION_SECRET 配错时会抛错，要和提交失败一样放回 queued，交给队列重试和死信退款
  try {
    const webhookUrl = new URL(`/api/webhooks/${provider.id}`, env.SITE_URL)
    webhookUrl.searchParams.set('gen', generation.id)
    webhookUrl.searchParams.set('token', await jobToken(env, generation.id))
    // 重新提交时请求体要和第一次一致，签名按任务创建时间算（任务 45 分钟超时，2 小时有效期足够）
    const result = await provider.submit({
      generationId: generation.id,
      style,
      toolMode,
      inputMeta,
      uploadContentType: upload.content_type,
      durationSeconds: generation.duration_seconds,
      imageUrl: await signedUploadUrl(env, upload.id, Date.parse(generation.created_at)),
      imageKey: upload.r2_key,
      imageUrls: await Promise.all(
        [upload, ...(secondUpload ? [secondUpload] : [])].map((u) => signedUploadUrl(env, u.id, Date.parse(generation.created_at))),
      ),
      sourceVideoUrl: sourceFile ? templateSourceUrl(env, sourceFile) : '',
      sourceVideoKey: sourceFile ? `templates/${sourceFile}` : '',
      seatImages,
      audioKey: duration && style.audio?.[duration.id] ? `templates/${style.audio[duration.id]}` : undefined,
      webhookUrl: webhookUrl.toString(),
      meta: baseMeta,
      isRetry: generation.attempts > 0,
    })
    const now = nowIso()
    await env.DB.prepare(
      `UPDATE generations SET provider_request_id = ?, provider_meta = ?, started_at = ?, updated_at = ? WHERE id = ?`,
    )
      .bind(result.requestId, JSON.stringify(result.meta), now, now, generation.id)
      .run()
    await enqueueJob(env, { kind: 'poll', generationId: generation.id }, POLL_DELAY_SECONDS[provider.id])
  } catch (error) {
    if (error instanceof VideoProviderError && !error.retryable) {
      await failGeneration(env, generation.id, error.code, error.message)
      return
    }
    // 可重试：放回 queued，让队列重投时重新抢占
    await env.DB.prepare(`UPDATE generations SET status = 'queued', updated_at = ? WHERE id = ? AND status = 'processing'`)
      .bind(nowIso(), generation.id)
      .run()
    throw error
  }
}

async function pollGeneration(env: Env, generation: GenerationRow) {
  if (generation.status !== 'processing' || !generation.provider_request_id) return
  const provider = getVideoProvider(env, generation.provider)
  let status
  try {
    status = await provider.status(generation.provider_request_id, parseMeta(generation.provider_meta))
  } catch (error) {
    if (error instanceof VideoProviderError && !error.retryable) {
      await failGeneration(env, generation.id, error.code, error.message)
      return
    }
    throw error
  }

  if (status.state === 'pending') {
    if (minutesSince(generation.created_at) > JOB_TIMEOUT_MINUTES) {
      if (await failGeneration(env, generation.id, 'timeout', 'Generation timed out')) {
        await cancelUpstreamGeneration(env, generation)
      }
      return
    }
    if (status.next) {
      // webhook 和定时轮询可能同时推进到下一步：服务商端靠幂等键只建一个任务，这里按旧任务 id 抢占，只写一次
      const advanced = await env.DB.prepare(
        `UPDATE generations SET provider_request_id = ?, provider_meta = ?, updated_at = ?
         WHERE id = ? AND status = 'processing' AND provider_request_id = ?`,
      )
        .bind(status.next.requestId, JSON.stringify(status.next.meta), nowIso(), generation.id, generation.provider_request_id)
        .run()
      if (!advanced.meta.changes) return
    } else {
      await env.DB.prepare('UPDATE generations SET updated_at = ? WHERE id = ?').bind(nowIso(), generation.id).run()
    }
    await enqueueJob(env, { kind: 'poll', generationId: generation.id }, POLL_DELAY_SECONDS[provider.id])
    return
  }

  if (status.state === 'failed') {
    await failGeneration(env, generation.id, status.code, status.message)
    return
  }

  const now = nowIso()

  // 多模态单/多输出路径（图片 / 音频 / 多轨分轨 / 非视频结果）：按真实 contentType 逐个转存 R2 并写入 outputs_json
  if (status.outputs && status.outputs.length > 0) {
    const stored: StoredOutput[] = []
    const writtenKeys: string[] = []
    for (const item of status.outputs) {
      const safeKey = item.key.replace(/[^a-zA-Z0-9_-]/g, '_') || 'result'
      const ext = extensionForContentType(item.contentType)
      const destKey = `outputs/${generation.user_id}/${generation.id}-${safeKey}.${ext}`
      let bytesSize: number | undefined
      if (item.url) {
        const response = await fetchSafeOutput(env, item.url)
        const contentType = item.contentType || response.headers.get('content-type') || 'application/octet-stream'
        const header = response.headers.get('content-length')
        const declared = header === null ? NaN : Number(header)
        if (Number.isSafeInteger(declared) && declared > MAX_BUFFERED_OUTPUT_BYTES) {
          if (declared > MAX_OUTPUT_BYTES) {
            await response.body?.cancel()
            if (writtenKeys.length) await env.MEDIA.delete(writtenKeys)
            await failGeneration(env, generation.id, 'output_too_large', 'Provider output exceeds the size limit')
            return
          }
          await env.MEDIA.put(destKey, response.body, { httpMetadata: { contentType } })
          bytesSize = declared
        } else {
          const buf = await readBoundedBody(response, declared, MAX_BUFFERED_OUTPUT_BYTES)
          if (!buf) {
            if (writtenKeys.length) await env.MEDIA.delete(writtenKeys)
            await failGeneration(env, generation.id, 'output_too_large', 'Provider output exceeds the size limit')
            return
          }
          await env.MEDIA.put(destKey, buf, { httpMetadata: { contentType } })
          bytesSize = buf.byteLength
        }
        writtenKeys.push(destKey)
        stored.push({ key: safeKey, label: item.label ?? safeKey, kind: item.kind, contentType, r2Key: destKey, bytes: bytesSize })
      } else if (item.r2Key) {
        const source = await env.MEDIA.get(item.r2Key)
        if (!source) {
          if (writtenKeys.length) await env.MEDIA.delete(writtenKeys)
          await failGeneration(env, generation.id, 'output_missing', `R2 object ${item.r2Key} not found`)
          return
        }
        if (source.size > MAX_OUTPUT_BYTES) {
          await source.body.cancel()
          if (writtenKeys.length) await env.MEDIA.delete(writtenKeys)
          await failGeneration(env, generation.id, 'output_too_large', 'Provider output exceeds the size limit')
          return
        }
        const contentType = item.contentType || source.httpMetadata?.contentType || 'application/octet-stream'
        if (source.size > MAX_BUFFERED_OUTPUT_BYTES) {
          await env.MEDIA.put(destKey, source.body, { httpMetadata: { contentType } })
        } else {
          await env.MEDIA.put(destKey, new Uint8Array(await source.arrayBuffer()), { httpMetadata: { contentType } })
        }
        bytesSize = source.size
        writtenKeys.push(destKey)
        stored.push({ key: safeKey, label: item.label ?? safeKey, kind: item.kind, contentType, r2Key: destKey, bytes: bytesSize })
      }
    }
    if (!stored.length) {
      await failGeneration(env, generation.id, 'output_missing', 'Provider completed without outputs')
      return
    }
    const costCents = status.costCents ?? provider.costCents(generation.duration_seconds, generation.template_id)
    const saved = await env.DB.prepare(
      `UPDATE generations SET status = 'succeeded', output_r2_key = ?, outputs_json = ?, provider_cost_cents = ?, completed_at = ?, updated_at = ?
       WHERE id = ? AND status = 'processing'`,
    )
      .bind(stored[0]!.r2Key, JSON.stringify(stored), costCents, now, now, generation.id)
      .run()
    if (saved.meta.changes) return
    const current = await env.DB.prepare('SELECT status FROM generations WHERE id = ?').bind(generation.id).first<{ status: string }>()
    if (current?.status === 'succeeded') return
    if (writtenKeys.length) await env.MEDIA.delete(writtenKeys)
    await env.DB.prepare('UPDATE generations SET provider_cost_cents = ? WHERE id = ? AND provider_cost_cents IS NULL')
      .bind(costCents, generation.id)
      .run()
    return
  }

  if (!status.output) {
    await failGeneration(env, generation.id, 'output_missing', 'Provider completed without output')
    return
  }

  const outputKey = `outputs/${generation.user_id}/${generation.id}.mp4`
  const musicFile = findStyle(generation.template_id)?.music?.[generation.duration_id]
  const xmpFields = site.aiMetadata.enabled
    ? {
        generationId: generation.id,
        brand: site.brandName,
        model: videoModelName(generation.provider),
        provider: generation.provider,
        createdAt: now,
        verifyUrl: new URL(`/verify?id=${encodeURIComponent(generation.id)}`, env.SITE_URL).toString(),
      }
    : null

  // 合并成片下载/读取、混音与 XMP 写入为单次 R2 put（超大流式视频则直接流到 R2 后再按 Range 流式追加 XMP）
  let needsStreamingXmp = false
  let buffered: Uint8Array | null = null
  if ('url' in status.output) {
    const response = await fetchSafeOutput(env, status.output.url)
    const header = response.headers.get('content-length')
    const declared = header === null ? NaN : Number(header)
    if (Number.isSafeInteger(declared) && declared > MAX_BUFFERED_OUTPUT_BYTES) {
      if (declared > MAX_OUTPUT_BYTES) {
        await response.body?.cancel()
        await failGeneration(env, generation.id, 'output_too_large', 'Provider output exceeds the size limit')
        return
      }
      if (musicFile) console.warn('output music skipped', { generationId: generation.id, reason: 'too_large' })
      await env.MEDIA.put(outputKey, response.body, { httpMetadata: { contentType: VIDEO_CONTENT_TYPE } })
      needsStreamingXmp = xmpFields !== null
    } else {
      buffered = await readBoundedBody(response, declared, MAX_BUFFERED_OUTPUT_BYTES)
      if (!buffered) {
        await failGeneration(env, generation.id, 'output_too_large', 'Provider output exceeds the size limit')
        return
      }
    }
  } else {
    const source = await env.MEDIA.get(status.output.r2Key)
    if (!source) {
      await failGeneration(env, generation.id, 'output_missing', `R2 object ${status.output.r2Key} not found`)
      return
    }
    if (source.size > MAX_BUFFERED_OUTPUT_BYTES) {
      if (source.size > MAX_OUTPUT_BYTES) {
        await source.body.cancel()
        await failGeneration(env, generation.id, 'output_too_large', 'Provider output exceeds the size limit')
        return
      }
      if (musicFile) console.warn('output music skipped', { generationId: generation.id, reason: 'too_large' })
      await env.MEDIA.put(outputKey, source.body, { httpMetadata: { contentType: VIDEO_CONTENT_TYPE } })
      needsStreamingXmp = xmpFields !== null
    } else {
      buffered = new Uint8Array(await source.arrayBuffer())
    }
  }

  if (buffered) {
    if (musicFile) buffered = (await muxStyleMusicBytes(env.MEDIA, buffered, musicFile, generation.id)).bytes
    if (xmpFields) buffered = (await appendXmpToBytes(buffered, xmpFields)).bytes
    await env.MEDIA.put(outputKey, buffered, { httpMetadata: { contentType: VIDEO_CONTENT_TYPE } })
    buffered = null
  }

  // 审核服务不可用时抛错，队列重试（不判失败）；不通过则删掉成片、失败退积分
  const verdict = await moderateOutput(env, generation, outputKey)
  if (!verdict.allowed) {
    console.warn('output moderation rejected', { generationId: generation.id, reason: verdict.reason })
    if (await failGeneration(env, generation.id, 'output_moderation_rejected', verdict.reason)) await env.MEDIA.delete(outputKey)
    return
  }
  if (needsStreamingXmp && xmpFields) {
    await tagOutputWithXmp(env.MEDIA, outputKey, xmpFields)
  }
  const costCents = status.costCents ?? provider.costCents(generation.duration_seconds, generation.template_id)
  const videoOutputs: StoredOutput[] = [{ key: 'result', label: 'Video', kind: 'video', contentType: VIDEO_CONTENT_TYPE, r2Key: outputKey }]
  const saved = await env.DB.prepare(
    `UPDATE generations SET status = 'succeeded', output_r2_key = ?, outputs_json = ?, provider_cost_cents = ?, completed_at = ?, updated_at = ?
     WHERE id = ? AND status = 'processing'`,
  )
    .bind(outputKey, JSON.stringify(videoOutputs), costCents, now, now, generation.id)
    .run()
  if (saved.meta.changes) return
  // webhook 和定时轮询可能同时处理同一任务：另一路已经成功落库时，同一个 outputKey 就是它的成片，不能删
  const current = await env.DB.prepare('SELECT status FROM generations WHERE id = ?').bind(generation.id).first<{ status: string }>()
  if (current?.status === 'succeeded') return
  // 期间已被判失败（超时、管理员失败或下架）：不留下无主的成片，但服务商已经出片计费，成本照记
  await env.MEDIA.delete(outputKey)
  await env.DB.prepare('UPDATE generations SET provider_cost_cents = ? WHERE id = ? AND provider_cost_cents IS NULL')
    .bind(costCents, generation.id)
    .run()
}

// 失败并退积分，在同一事务里：
// 1) 只有 queued/processing 才会被置为 failed
// 2) 只为 failed+refunded 的任务写退款流水；已退过则 idempotency_key 冲突，整个 batch 回滚（不会重复退）
// 3) 只有第 2 步成立时才按扣费明细退回积分（已成功的任务第 1、2 步都不生效，见 credits.ts）
// 返回这次调用是否真的把任务置为失败
export async function failGeneration(env: Env, generationId: string, code: string, message: string) {
  const now = nowIso()
  const db = env.DB
  let results: D1Result[]
  try {
    results = await db.batch([
      db
        .prepare(
          `UPDATE generations SET status = 'failed', refunded = 1, error_code = ?, error_message = ?, completed_at = ?, updated_at = ?
           WHERE id = ? AND status IN ('queued', 'processing')`,
        )
        .bind(code.slice(0, 100), message.slice(0, 1000), now, now, generationId),
      ...generationRefundStatements(db, generationId, code.slice(0, 100), now),
    ])
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) return false
    throw error
  }
  return Boolean(results[0]?.meta.changes)
}

// 每 5 分钟：补投丢失的队列消息、超时任务失败退款、作废到期积分、年付订阅按月补发、pending 订单向支付商查单、清理过期会话和长期未支付订单、按保留期删除媒体。
// 各子任务独立 try/catch 隔离，单步异常不阻断同轮后续维护
export async function runScheduledMaintenance(env: Env) {
  const db = env.DB
  const step = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn()
    } catch (error) {
      console.error(`[cron] maintenance step ${name} failed`, error)
    }
  }

  await step('stuck_generations', async () => {
    const staleBefore = new Date(Date.now() - 5 * 60_000).toISOString()
    const timeoutBefore = new Date(Date.now() - JOB_TIMEOUT_MINUTES * 60_000).toISOString()

    const stuck = await db
      .prepare(
        `SELECT * FROM generations WHERE status IN ('queued', 'processing') AND updated_at < ? ORDER BY updated_at LIMIT 50`,
      )
      .bind(staleBefore)
      .all<GenerationRow>()

    for (const generation of stuck.results) {
      if (generation.created_at < timeoutBefore) {
        if (await failGeneration(env, generation.id, 'timeout', 'Generation timed out')) {
          await cancelUpstreamGeneration(env, generation)
        }
      } else if (generation.status === 'queued') {
        await enqueueJob(env, { kind: 'submit', generationId: generation.id })
      } else if (generation.provider_request_id) {
        await enqueueJob(env, { kind: 'poll', generationId: generation.id })
      } else if (generation.attempts < 3) {
        // 抢占后、拿到 request id 前 Worker 中断：放回队列重新提交
        await db
          .prepare(`UPDATE generations SET status = 'queued', updated_at = ? WHERE id = ? AND status = 'processing'`)
          .bind(nowIso(), generation.id)
          .run()
        await enqueueJob(env, { kind: 'submit', generationId: generation.id })
      } else {
        await failGeneration(env, generation.id, 'submit_failed', 'Provider submission did not complete')
      }
    }
  })

  await step('expire_state', async () => {
    const now = nowIso()
    await db.batch([
      db.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
      // 过期超过一天的登录验证码（留一天是为了让每小时发送上限的计数不被提前清掉）
      db.prepare('DELETE FROM email_login_codes WHERE expires_at < ?').bind(new Date(Date.now() - 24 * 3600_000).toISOString()),
      db
        .prepare(`UPDATE orders SET status = 'canceled', updated_at = ? WHERE status = 'pending' AND created_at < ?`)
        .bind(now, new Date(Date.now() - 24 * 3600_000).toISOString()),
      db
        .prepare(
          `UPDATE subscriptions
           SET status = 'expired', ended_at = COALESCE(ended_at, current_period_end), next_grant_at = NULL, updated_at = ?
           WHERE status IN ('active', 'past_due') AND cancel_at_period_end = 1 AND current_period_end IS NOT NULL AND current_period_end < ?`,
        )
        .bind(now, now),
      ...expireStatements(db, now),
    ])
  })

  // 年付订阅按月补发积分
  await step('subscription_grants', async () => {
    const grants = await grantDueSubscriptions(env)
    if (grants.checked) console.log('subscription grants', grants)
  })

  await step('retention_sweep', async () => {
    const swept = await sweepExpiredMedia(env)
    if (swept.uploads || swept.outputs) console.log('retention sweep', swept)
  })

  // 手机传图的中转对象（handoff/）：没被取走的最长保留 1 小时
  await step('handoff_sweep', async () => {
    const handoff = await sweepHandoff(env)
    if (handoff) console.log('handoff sweep', handoff)
  })

  // 24 小时内的 pending 订单及无支付凭证的 failed 订单向支付商查单，补救丢失的 webhook
  await step('reconcile_orders', async () => {
    const reconciled = await reconcilePendingOrders(env)
    if (reconciled.checked) console.log('order reconcile sweep', reconciled)
  })
}

// 尽力通知上游取消已超时但可能仍在排队的任务，异常吞掉不阻断退款与巡检
async function cancelUpstreamGeneration(env: Env, generation: GenerationRow) {
  if (!generation.provider_request_id) return
  try {
    const provider = getVideoProvider(env, generation.provider)
    await provider.cancel?.(generation.provider_request_id, parseMeta(generation.provider_meta))
  } catch (error) {
    console.warn('upstream cancel skipped', { generationId: generation.id, provider: generation.provider, error: String(error) })
  }
}

function parseMeta(value: string | null): Record<string, unknown> {
  if (!value) return {}
  try {
    const parsed = JSON.parse(value) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function minutesSince(iso: string) {
  return (Date.now() - Date.parse(iso)) / 60_000
}
