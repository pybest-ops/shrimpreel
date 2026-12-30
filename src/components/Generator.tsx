import { ArrowRight, CircleAlert, CircleCheck, Coins, Download, FileUp, ImagePlus, Upload, Music2, Smartphone, Sparkles, Expand, AudioLines, Check, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  DISPLAY_STYLES,
  DISPLAY_TOOL_MODES,
  STYLES,
  TOOL_MODES,
  TOOL_SAMPLES,
  calculateModeCredits,
  cheapestPackageCovering,
  featuredStyle,
  featuredToolMode,
  findStyle,
  findToolMode,
  formatPrice,
  site,
  styleDurations,
  stylePhotoCount,
  type ShowcaseSample,
  type StyleSeat,
} from '#/config/site'
import { api, errorCode, isActiveGeneration, type Generation, type GenerationOutput } from '#/lib/api'
import { track } from '#/lib/attribution'
import { useCheckout } from '#/lib/checkout'
import { useContent, useLocale } from '#/lib/i18n'
import { clearDraft, loadDraft, saveDraft } from '#/lib/photo-draft'
import { prepareMedia } from '#/lib/prepare-media'
import { preparePhoto } from '#/lib/prepare-photo'
import { useSession } from '#/lib/session'
import { Preview, ZoomView } from './Preview'
import { PhoneUploadPanel } from './PhoneUploadPanel'
import { AudioCompare } from './showcase/AudioCompare'
import { ImageCompare } from './showcase/ImageCompare'
import { toast } from './Toast'
import { AiBadge, ErrorText, LocalLink, Spinner, formatDate } from './ui'

type Photo = { file: File; previewUrl: string; uploadId: string | null; durationSeconds?: number | null }
type Slot = 0 | 1
type Photos = [Photo | null, Photo | null]
// 多人风格可选位置的照片：seat id → 照片；主角照片在 photos[0]
type SeatPhotos = Record<string, Photo>
// 多人风格共享的文件选择框这次要点开的格子：'main' 或座位 id
type PickTarget = 'main' | string

const POLL_MS = 3000

// styleId / onStyleChange：首页把风格状态提到外面，让 hero 标签和生成器同步；不传时生成器自己管
// sampleRequest：外部（如 Examples 对比区）点击“试这个示例”时，传入递增 seq 触发把示例文件装入工作台走真实生成流程
function newClientRequestId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`
}

export function Generator({
  locked = false,
  matchDraft = locked,
  initialModeId,
  styleId: controlledStyleId,
  onStyleChange,
  sampleRequest,
  onTaskChange,
}: {
  // 独立工具页不允许草稿、示例或模式选择改变工具和收费类别。
  locked?: boolean
  // 首页从免费入口进入时可以手动换工具，但不自动恢复其他工具的草稿。
  matchDraft?: boolean
  initialModeId?: string
  styleId?: string
  onStyleChange?: (id: string) => void
  onTaskChange?: (generation: Generation) => void
  sampleRequest?: { sample: ShowcaseSample; seq: number } | null
} = {}) {
  const c = useContent()
  const g = c.generator
  const locale = useLocale()
  const { user, loading, refresh, openSignIn, signInRequest } = useSession()
  // 两个照片槽：第 1 槽 = 源视频左边的人（单人风格只用它），第 2 槽 = 右边的人；切回单人风格时第 2 槽保留在状态里但被忽略
  const [photos, setPhotos] = useState<Photos>([null, null])
  // 多人风格（styles[].seats）可选位置的照片；主角占第 1 个位置，存在 photos[0]
  const [seatPhotos, setSeatPhotos] = useState<SeatPhotos>({})
  const [uploading, setUploading] = useState(0)
  const isToolMode = site.tool.outputKind !== 'video'
  const [ownStyleId, setOwnStyleId] = useState<string>(featuredStyle.id)
  const styleId = controlledStyleId ?? ownStyleId
  const selectStyle = onStyleChange ?? setOwnStyleId
  const currentStyle = findStyle(styleId) ?? featuredStyle
  const need = isToolMode ? (site.tool.input.kind === 'none' ? 0 : Math.min(2, Math.max(1, site.tool.input.maxFiles))) : stylePhotoCount(currentStyle)
  // 多人风格：第一个位置是主角，其余可选（仅视频模板使用）
  const seatList = !isToolMode && currentStyle.seats?.length ? currentStyle.seats : null
  const styleDurationList = styleDurations(currentStyle)
  const [durationId, setDurationId] = useState<string>(styleDurationList[styleDurationList.length - 1]!.id)
  const [modeId, setModeId] = useState<string>(() => findToolMode(initialModeId ?? '')?.id ?? featuredToolMode.id)
  const currentMode = findToolMode(modeId) ?? featuredToolMode
  const [tierId, setTierId] = useState<string | null>(
    currentMode.billing.type === 'tiers' ? (currentMode.billing.tiers.find((t) => t.default)?.id ?? currentMode.billing.tiers[0]?.id ?? null) : null,
  )
  const [consent, setConsent] = useState(false)
  // 点按钮时没勾选协议：把协议那一行滚到可见并短暂高亮
  const consentRef = useRef<HTMLLabelElement>(null)
  const [consentFlash, setConsentFlash] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [generation, setGeneration] = useState<Generation | null>(null)
  // 恢复草稿时告知用户，也允许直接清除
  const [restored, setRestored] = useState(false)
  const [phoneOpen, setPhoneOpen] = useState(false)
  const rootRef = useRef<HTMLElement>(null)
  const photosRef = useRef<Photos>([null, null])
  photosRef.current = photos
  const seatPhotosRef = useRef(seatPhotos)
  seatPhotosRef.current = seatPhotos
  // 多人格式的共享文件选择框：记下这次要点开的格子
  const seatInputRef = useRef<HTMLInputElement>(null)
  const pickTarget = useRef<PickTarget>('main')
  // 每张照片只上传一次：登录后自动上传和点生成时补传共用同一个请求
  const inflight = useRef(new Map<File, Promise<string>>())
  // 同一组生成请求的客户端幂等键：网络丢包后重试复用，改变输入/模式/规格或成功后重置
  const clientRequestIdRef = useRef<string | null>(null)
  const photo = photos[0]
  // 当前风格需要的照片都已选好
  const photosReady = photos.slice(0, need).every((p) => p !== null)
  // 最近一次写进草稿的内容：恢复草稿后不重复写（否则每次访问都会把 24 小时重新计时），生成成功后不再写
  const draftRef = useRef<{ file: File; file2: File | null; seats: Readonly<Record<string, File>>; styleId: string; durationId: string; tierId?: string | null; consent: boolean } | null>(null)
  const draftClearedRef = useRef<File | null>(null)

  // 退出后清除内存里的文件与结果，避免共用设备时被下一个账号看到
  const previousOwner = useRef(user?.id)
  useEffect(() => {
    if (previousOwner.current && !user) clearFiles()
    previousOwner.current = user?.id
  }, [user?.id])

  const checkout = useCheckout()
  const duration = styleDurationList.find((d) => d.id === durationId) ?? styleDurationList[styleDurationList.length - 1]!
  const modeBilling = isToolMode ? calculateModeCredits(currentMode, { durationSeconds: photo?.durationSeconds, tierId }) : null
  const activeCredits = isToolMode ? (modeBilling?.credits ?? 0) : duration.credits
  // 时长未知时先展示每分钟单价和最低消费，选好文件后才显示实际费用
  const rateOnly = isToolMode && !photo && currentMode.billing.type === 'per_minute'
    ? g.minuteRate(currentMode.billing.creditsPerMinute, Math.max(currentMode.billing.creditsPerMinute, currentMode.billing.minCredits ?? 0))
    : null
  const shortfall = user && !rateOnly ? Math.max(0, activeCredits - user.credits) : 0
  // 余额不足时直接在这里下单够用的最便宜积分包；没有够用的包就退回去价格页
  const coverPack = shortfall > 0 ? cheapestPackageCovering(shortfall) : undefined
  // 访客也先看到本次要多少积分、最便宜的够用的包多少钱
  const guestPack = !user && activeCredits > 0 ? cheapestPackageCovering(activeCredits) : undefined

  useEffect(() => () => {
    if (photos[0]) URL.revokeObjectURL(photos[0].previewUrl)
  }, [photos[0]?.previewUrl])
  useEffect(() => () => {
    if (photos[1]) URL.revokeObjectURL(photos[1].previewUrl)
  }, [photos[1]?.previewUrl])
  // 卸载时释放多人风格可选位置的预览图；换照片或移除时在 setSeatPhoto 里释放
  useEffect(() => () => {
    for (const item of Object.values(seatPhotosRef.current)) URL.revokeObjectURL(item.previewUrl)
  }, [])

  // 切换风格后，当前时长不在新风格的档位里就选它最长的档位
  useEffect(() => {
    if (!styleDurationList.some((d) => d.id === durationId)) setDurationId(styleDurationList[styleDurationList.length - 1]!.id)
  }, [styleId])

  // 切换工具模式时同步默认档位（若该模式按档位计费）
  useEffect(() => {
    if (currentMode.billing.type === 'tiers') {
      const tiers = currentMode.billing.tiers
      if (!tiers.some((t) => t.id === tierId)) {
        setTierId(tiers.find((t) => t.default)?.id ?? tiers[0]?.id ?? null)
      }
    } else {
      setTierId(null)
    }
  }, [modeId, tierId])

  // 挂载时（只在客户端）恢复登录或付款跳转前保存的草稿：文件、风格/模式、时长、授权勾选
  useEffect(() => {
    let cancelled = false
    void loadDraft().then((draft) => {
      if (cancelled || !draft || photosRef.current[0]) return
      // 其他工具的草稿留在本地，下次返回原工作台时再恢复。
      if (matchDraft && (isToolMode ? draft.durationId !== modeId : draft.styleId !== styleId)) return
      const file = new File([draft.file], draft.name, { type: draft.type })
      const file2 = draft.file2 ? new File([draft.file2], draft.name2 ?? 'photo-2', { type: draft.type2 ?? draft.file2.type }) : null
      const nextStyle = STYLES.some((s) => s.id === draft.styleId) ? draft.styleId : styleId
      const nextStyleDurations = styleDurations(findStyle(nextStyle) ?? featuredStyle)
      const nextDuration = isToolMode
        ? TOOL_MODES.some((m) => m.id === draft.durationId)
          ? draft.durationId
          : modeId
        : nextStyleDurations.some((d) => d.id === draft.durationId)
          ? draft.durationId
          : nextStyleDurations.some((d) => d.id === durationId)
            ? durationId
            : nextStyleDurations[nextStyleDurations.length - 1]!.id
      const seatEntries = Object.entries(draft.seats ?? {}).filter((entry): entry is [string, { file: Blob; name: string; type: string }] => Boolean(entry[1]?.file))
      const seatFiles = Object.fromEntries(seatEntries.map(([id, s]) => [id, new File([s.file], s.name, { type: s.type })]))
      draftRef.current = { file, file2, seats: seatFiles, styleId: nextStyle, durationId: nextDuration, tierId: draft.tierId, consent: draft.consent === true }
      setPhotos([
        { file, previewUrl: URL.createObjectURL(file), uploadId: null, durationSeconds: draft.durationSeconds },
        file2 ? { file: file2, previewUrl: URL.createObjectURL(file2), uploadId: null } : null,
      ])
      if (Object.keys(seatFiles).length) {
        setSeatPhotos(Object.fromEntries(Object.entries(seatFiles).map(([id, seatFile]) => [id, { file: seatFile, previewUrl: URL.createObjectURL(seatFile), uploadId: null }])))
      }
      if (isToolMode) {
        setModeId(nextDuration)
        setTierId(draft.tierId ?? null)
      } else {
        if (nextStyle !== styleId) selectStyle(nextStyle)
        setDurationId(nextDuration)
      }
      setRestored(true)
      track('draft_restore')
      setConsent(draft.consent === true)
      rootRef.current?.scrollIntoView({ block: 'start' })
    })
    return () => {
      cancelled = true
    }
    // 只在挂载时恢复一次
  }, [])

  // 有主文件时，文件、模式/风格、时长、授权勾选的变化都写进草稿（多人风格的可选位置一起存）
  const photoFile = photos[0]?.file
  const photoFile2 = photos[1]?.file ?? null
  const seatFiles = Object.fromEntries(Object.entries(seatPhotos).map(([id, item]) => [id, item.file]))
  const draftDurationKey = isToolMode ? modeId : durationId
  useEffect(() => {
    if (!photoFile || draftClearedRef.current === photoFile) return
    const last = draftRef.current
    const seatsSame =
      last && Object.keys(last.seats).length === Object.keys(seatFiles).length && Object.entries(seatFiles).every(([id, f]) => last.seats[id] === f)
    if (last && last.file === photoFile && last.file2 === photoFile2 && seatsSame && last.styleId === styleId && last.durationId === draftDurationKey && last.consent === consent && (last.tierId ?? null) === tierId) return
    draftRef.current = { file: photoFile, file2: photoFile2, seats: seatFiles, styleId, durationId: draftDurationKey, tierId, consent }
    void saveDraft({
      file: photoFile,
      name: photoFile.name,
      type: photoFile.type,
      ...(photoFile2 ? { file2: photoFile2, name2: photoFile2.name, type2: photoFile2.type } : {}),
      ...(Object.keys(seatFiles).length ? { seats: Object.fromEntries(Object.entries(seatFiles).map(([id, f]) => [id, { file: f, name: f.name, type: f.type }])) } : {}),
      styleId,
      durationId: draftDurationKey,
      tierId,
      durationSeconds: photo?.durationSeconds,
      consent,
    })
    // seatFiles 的内容随 seatPhotos 变化，这里只比较引用
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photoFile, photoFile2, seatPhotos, styleId, draftDurationKey, tierId, consent])

  // 已登录时，把还没上传的照片传上去：登录前选的、登录弹窗里登录后的、暂存恢复的都走这里
  useEffect(() => {
    if (!user) return
    for (const item of [...photos, ...Object.values(seatPhotos)]) {
      if (item && !item.uploadId) uploadOnce(item.file).catch((err) => setError(errorCode(err)))
    }
    // uploadOnce 内部按文件去重，这里只关心登录状态和照片变化
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, photos, seatPhotos])

  // 轮询当前任务直到结束；结束后刷新余额（失败时积分已退回）
  useEffect(() => {
    if (!generation || !isActiveGeneration(generation)) return
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const data = await api<{ generation: Generation }>(`/api/generations/${generation.id}`)
        if (cancelled) return
        setGeneration(data.generation)
        if (!isActiveGeneration(data.generation)) {
          onTaskChange?.(data.generation)
          track('task_finish', { status: data.generation.status })
          await refresh()
        }
      } catch (err) {
        if (cancelled) return
        setError(errorCode(err))
        setGeneration({ ...generation })
      }
    }, POLL_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [generation, refresh])

  async function upload(file: File) {
    setUploading((n) => n + 1)
    try {
      const form = new FormData()
      form.append('file', file)
      const data = await api<{ upload: { id: string } }>('/api/uploads', { form })
      return data.upload.id
    } finally {
      setUploading((n) => n - 1)
    }
  }

  // 同一个文件只发一次上传请求，并发调用拿到同一个结果
  function uploadOnce(file: File) {
    let pending = inflight.current.get(file)
    if (!pending) {
      pending = upload(file)
        .then((uploadId) => {
          rememberUpload(file, uploadId)
          return uploadId
        })
        .finally(() => inflight.current.delete(file))
      inflight.current.set(file, pending)
    }
    return pending
  }

  // 上传完成后只有照片还是同一个文件时才写回 uploadId（期间可能已经换了照片）
  function rememberUpload(file: File, uploadId: string) {
    setPhotos((current) => {
      const updated: Photos = [current[0], current[1]]
      for (const slot of [0, 1] as const) {
        if (updated[slot]?.file === file) updated[slot] = { ...updated[slot]!, uploadId }
      }
      return updated
    })
    setSeatPhotos((current) => {
      const hit = Object.entries(current).find(([, item]) => item.file === file)
      return hit ? { ...current, [hit[0]]: { ...hit[1], uploadId } } : current
    })
  }

  // 换掉或移除多人风格一个可选位置的照片，同时释放旧的预览图
  function setSeatPhoto(seat: string, next: Photo | null) {
    setSeatPhotos((current) => {
      const old = current[seat]
      if (old && old !== next) URL.revokeObjectURL(old.previewUrl)
      const { [seat]: _, ...rest } = current
      return next ? { ...rest, [seat]: next } : rest
    })
  }

  // 客户端文件预处理：工具模式走多模态 prepareMedia（图片压缩/音视频探测时长）；视频模板走 preparePhoto
  async function prepare(file: File): Promise<Photo | null> {
    if (isToolMode) {
      const prepared = await prepareMedia(file)
      if (prepared.problem) {
        setError(prepared.problem)
        return null
      }
      setError(null)
      return { file: prepared.file, previewUrl: URL.createObjectURL(prepared.file), uploadId: null, durationSeconds: prepared.durationSeconds }
    }
    const prepared = await preparePhoto(file)
    if (prepared.problem) {
      setError(prepared.problem)
      return null
    }
    const next = prepared.file
    if (!(site.upload.contentTypes as readonly string[]).includes(next.type)) {
      setError('unsupported_file_type')
      return null
    }
    if (next.size > site.upload.maxBytes) {
      setError('file_too_large')
      return null
    }
    setError(null)
    return { file: next, previewUrl: URL.createObjectURL(next), uploadId: null }
  }

  // 没登录时先只在本地预览，登录后由上面的 effect 自动上传
  async function selectFile(file: File | undefined, slot: Slot = 0) {
    if (!file) return
    const next = await prepare(file)
    if (!next) return
    setRestored(false)
    track('file_select', { kind: site.tool.input.kind })
    setPhotos((current) => (slot === 0 ? [next, current[1]] : [current[0], next]))
    setGeneration(null)
  }

  async function selectSeatFile(file: File | undefined, seat: string) {
    if (!file) return
    const next = await prepare(file)
    if (!next) return
    setSeatPhoto(seat, next)
    setGeneration(null)
  }

  // 点“试试示例”：拉取真实示例文件装进上传槽，走完整的上传 → 队列 → 生成链路
  async function loadSampleFile(sample: ShowcaseSample) {
    if (!sample.tryFile) return
    track('sample_try', { kind: sample.kind })
    setLoadingSampleId(sample.id)
    setError(null)
    try {
      const response = await fetch(sample.tryFile.src)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const blob = await response.blob()
      const file = new File([blob], sample.tryFile.filename, { type: sample.tryFile.mimeType || blob.type || 'image/jpeg' })
      if (!locked && isToolMode && sample.modeId && findToolMode(sample.modeId)) setModeId(sample.modeId)
      await selectFile(file, 0)
    } catch {
      setError('upload_failed')
    } finally {
      setLoadingSampleId(null)
    }
  }

  // 外部区块（如 Examples 对比区）点击“试这个示例”时滚回工作台并装入示例文件
  const lastSampleSeq = useRef(0)
  useEffect(() => {
    if (!sampleRequest || sampleRequest.seq === lastSampleSeq.current) return
    lastSampleSeq.current = sampleRequest.seq
    if (busy) return
    rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    void loadSampleFile(sampleRequest.sample)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sampleRequest])

  // 拿到一张照片的 uploadId：还没传完的等它传完
  async function ensureUpload(item: Photo) {
    return item.uploadId ?? (await uploadOnce(item.file))
  }

  // 主按钮前的检查：先要有文件，再按站点开关检查授权勾选；不满足时顶部提示
  function checkReady() {
    if (!photosReady || !photo) {
      toast.warning(g.needPhoto)
      return false
    }
    if (site.features.consentCheckbox && !consent) {
      toast.warning(g.needConsent)
      consentRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setConsentFlash(true)
      setTimeout(() => setConsentFlash(false), 1600)
      return false
    }
    return true
  }

  async function generate() {
    const required = photos.slice(0, need)
    if (!photo || required.some((p) => p === null)) return setError('invalid_upload')
    setError(null)
    setSubmitting(true)
    const requestId = clientRequestIdRef.current ?? newClientRequestId()
    clientRequestIdRef.current = requestId
    try {
      // 还没上传的槽先传；uploadIds 的顺序 = 左、右
      const uploadIds: string[] = []
      for (const item of required) {
        uploadIds.push(await ensureUpload(item!))
      }
      // 多人风格：只提交当前风格里填了照片的可选位置（仅视频模板）
      const filled = (seatList ?? []).slice(1).filter((seat) => seatPhotos[seat.id])
      const seatUploads = Object.fromEntries(await Promise.all(filled.map(async (seat) => [seat.id, await ensureUpload(seatPhotos[seat.id]!)] as const)))
      const payload = isToolMode
        ? {
            uploadIds,
            modeId: currentMode.id,
            tierId: modeBilling?.tierId ?? undefined,
            inputDurationSeconds: photo.durationSeconds ?? undefined,
            fileName: photo.file.name,
            locale,
            consent: site.features.consentCheckbox ? consent : true,
            clientRequestId: requestId,
          }
        : {
            uploadIds,
            seats: seatUploads,
            durationId: duration.id,
            styleId,
            locale,
            consent: site.features.consentCheckbox ? consent : true,
            clientRequestId: requestId,
          }
      const data = await api<{ generation: Generation }>('/api/generations', { json: payload })
      clientRequestIdRef.current = null
      track('generate_video', {
        style_id: isToolMode ? currentMode.id : styleId,
        duration_id: isToolMode ? (modeBilling?.tierId ?? currentMode.id) : duration.id,
        credits: data.generation.creditsCost,
        seats: filled.length + 1,
      })
      onTaskChange?.(data.generation)
      setRestored(false)
      draftClearedRef.current = photo.file
      await clearDraft()
      setGeneration(data.generation)
      await refresh()
    } catch (err) {
      setError(errorCode(err))
      await refresh()
    } finally {
      setSubmitting(false)
    }
  }

  function reset() {
    clientRequestIdRef.current = null
    setGeneration(null)
    setError(null)
  }

  const busy = uploading > 0 || submitting || loadingSampleId !== null || (generation !== null && isActiveGeneration(generation))
  // 手机提交后让任务状态和下载操作进入视口
  useEffect(() => {
    clientRequestIdRef.current = null
  }, [photos[0]?.file, photos[1]?.file, modeId, tierId, styleId, durationId])

  useEffect(() => {
    if (generation && matchMedia('(max-width: 900px)').matches) {
      rootRef.current?.querySelector('.studio-stage')?.scrollIntoView({ block: 'start' })
    }
  }, [generation?.status])

  // 只在用户没有编辑文字时接收剪贴板的图片
  useEffect(() => {
    if (busy || site.tool.input.kind !== 'image' || signInRequest) return
    function paste(event: ClipboardEvent) {
      if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable], [role=dialog]')) return
      const file = event.clipboardData?.files[0]
      if (!file?.type.startsWith('image/')) return
      event.preventDefault()
      void selectFile(file, need === 2 && photo && !photos[1] ? 1 : 0)
    }
    document.addEventListener('paste', paste)
    return () => document.removeEventListener('paste', paste)
  }, [busy, signInRequest, photos, need])

  // 仅清空当前任务的文件和授权，保留处理模式
  function clearFiles() {
    if (generation && user) track('process_another')
    reset()
    setPhotos([null, null])
    for (const item of Object.values(seatPhotos)) URL.revokeObjectURL(item.previewUrl)
    setSeatPhotos({})
    setConsent(false)
    setRestored(false)
    draftRef.current = null
    draftClearedRef.current = null
    void clearDraft()
    rootRef.current?.scrollIntoView({ block: 'start' })
  }


  return (
    <section
      ref={rootRef}
      className="studio"
      data-layout={site.tool.heroLayout}
      data-selected={!!photo}
      aria-labelledby="generator-title"
      data-testid="generator"
    >
      {/* 标题只给读屏和大纲用：页面 H1 之后接 H2，步骤标题是 H3 */}
      <h2 id="generator-title" className="sr-only">
        {g.title}
      </h2>
      <div className="studio-options">
      {/* 1. 文件 */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <StepTitle n={1}>{g.stepPhoto}</StepTitle>
          <div className="flex items-center gap-3">
            {site.features.phoneUpload && site.tool.input.kind === 'image' && !phoneOpen ? (
              <button type="button" disabled={busy} onClick={() => setPhoneOpen(true)}
                className="hidden items-center gap-1.5 text-xs font-semibold text-muted hover:text-accent-text md:inline-flex"
                data-testid="phone-upload-open">
                <Smartphone size={15} />{g.phoneOpen}
              </button>
            ) : null}
            {photo ? <button className="text-xs text-muted hover:text-accent-text" type="button" disabled={busy} onClick={clearFiles}>{c.studio.clear}</button> : null}
          </div>
        </div>
        {restored ? <p role="status" className="text-xs text-accent-text">{c.studio.restore}</p> : null}
        {/* 多人风格的共享文件选择框：键盘与读屏从格子按钮进入，隐藏的 input 不占 Tab 位 */}
        {seatList ? (
          <input
            ref={seatInputRef}
            type="file"
            accept={site.upload.contentTypes.join(',')}
            className="sr-only"
            tabIndex={-1}
            aria-label={g.dropTitle}
            data-testid="seat-file-input"
            onChange={(event) => {
              const file = event.target.files?.[0]
              const target = pickTarget.current
              if (target === 'main') void selectFile(file, 0)
              else void selectSeatFile(file, target)
              event.target.value = ''
            }}
          />
        ) : null}
        {seatList ? (
          <SeatGrid
            seats={seatList}
            mainPhoto={photo}
            seatPhotos={seatPhotos}
            copy={c.styles[currentStyle.id as keyof typeof c.styles]}
            busy={busy}
            onPick={(target) => {
              pickTarget.current = target
              seatInputRef.current?.click()
            }}
            onDrop={(target, file) => {
              if (target === 'main') void selectFile(file, 0)
              else void selectSeatFile(file, target)
            }}
            onRemove={(seat) => setSeatPhoto(seat, null)}
          />
        ) : need === 2 ? (
          <div className="grid grid-cols-2 gap-3">
            <PhotoDrop photo={photos[0]} uploading={uploading > 0 && photos[0]?.uploadId === null} busy={busy} testId="photo-input" label={g.photoLeft} onFile={(file) => void selectFile(file, 0)} />
            <PhotoDrop photo={photos[1]} uploading={uploading > 0 && photos[1]?.uploadId === null} busy={busy} testId="photo-input-2" label={g.photoRight} onFile={(file) => void selectFile(file, 1)} />
          </div>
        ) : (
          <PhotoDrop photo={photo} uploading={uploading > 0} busy={busy} testId="photo-input" onFile={(file) => void selectFile(file, 0)} />
        )}
        {!seatList && need === 2 ? <p className="text-xs text-muted">{g.duoGuidance}</p> : null}
        <ErrorText code={error} />
        {phoneOpen ? (
          <PhoneUploadPanel
            onPhoto={(file) => void selectFile(file, need === 2 && photos[0] && !photos[1] ? 1 : 0)}
            onClose={() => setPhoneOpen(false)}
          />
        ) : null}
      </section>

      {/* 2. 工具模式（图片 / 音频工具站）或 风格 + 时长（视频模板） */}
      {isToolMode ? (
        <>
          {!locked && TOOL_MODES.length > 1 ? (
            <section className="space-y-2.5">
              <StepTitle n={2}>{g.stepStyle}</StepTitle>
              <div className="mode-list" role="radiogroup" aria-label={g.stepStyle}>
                {DISPLAY_TOOL_MODES.map((mode) => {
                  const active = mode.id === currentMode.id
                  const copy = c.tool.modes[mode.id as keyof typeof c.tool.modes]
                  const cost = calculateModeCredits(mode, { durationSeconds: photo?.durationSeconds })?.credits ?? 0
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={busy}
                      data-testid={`mode-${mode.id}`}
                      onClick={() => { if (!active) { reset(); setModeId(mode.id) } }}
                      className="mode-option"
                    >
                      <span className="mode-symbol" aria-hidden>
                        {site.tool.outputKind === 'audio' ? <AudioLines /> : mode.icon === 'expand' ? <Expand /> : <Sparkles />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold">{copy?.name ?? mode.id}</span>
                        {copy?.tagline ? <span className="block text-xs text-muted">{copy.tagline}</span> : null}
                      </span>
                      <span className="mode-price"><Coins size={14} />{mode.billing.type === 'per_minute' && !photo ? g.perMinute(mode.billing.creditsPerMinute) : g.creditsLabel(active ? activeCredits : cost)}</span>
                      <span className="mode-check" aria-hidden>{active ? <Check size={12} strokeWidth={3} /> : null}</span>
                    </button>
                  )
                })}
              </div>
            </section>
          ) : null}
          {currentMode.billing.type === 'tiers' ? (
            <section className="space-y-3">
              <StepTitle n={!locked && TOOL_MODES.length > 1 ? 3 : 2}>{g.stepLength}</StepTitle>
              <div
                className={`grid gap-1 rounded-xl bg-bg-soft p-1 ${currentMode.billing.tiers.length === 1 ? 'grid-cols-1' : currentMode.billing.tiers.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}
                role="radiogroup"
                aria-label={g.stepLength}
              >
                {currentMode.billing.tiers.map((tier) => {
                  const active = tier.id === (modeBilling?.tierId ?? tierId)
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={busy}
                      data-testid={`tier-${tier.id}`}
                      onClick={() => { if (!active) { reset(); setTierId(tier.id) } }}
                      className={`rounded-lg px-2 py-2 text-center transition ${active ? 'bg-card shadow-sm ring-1 ring-line' : 'text-muted hover:text-fg'}`}
                    >
                      <span className="block text-sm font-semibold">{tier.id}</span>
                      <span className="block text-xs text-muted">{g.creditsLabel(tier.credits)}</span>
                    </button>
                  )
                })}
              </div>
            </section>
          ) : null}
        </>
      ) : (
        <>
          {!locked && STYLES.length > 1 ? (
            <section className="space-y-2.5">
              <StepTitle n={2}>{g.stepStyle}</StepTitle>
              {DISPLAY_STYLES.length > 4 ? (
                <>
                  <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={g.stepStyle}>
                    {DISPLAY_STYLES.map((style) => {
                      const active = style.id === styleId
                      const copy = c.styles[style.id as keyof typeof c.styles]
                      const thumb = style.examples.aiVersions[0] ?? style.examples.original
                      return (
                        <button
                          key={style.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          disabled={busy}
                          title={`${copy.name} · ${copy.tagline}`}
                          data-testid={`style-${style.id}`}
                          onClick={() => { if (!active) { reset(); selectStyle(style.id) } }}
                          className={`flex flex-col items-center gap-1.5 rounded-xl p-1.5 text-center transition ${
                            active
                              ? 'bg-card shadow-sm ring-2 ring-(--style-ring,var(--ink))'
                              : 'bg-bg-soft text-muted ring-1 ring-line hover:text-fg'
                          }`}
                        >
                          {thumb ? (
                            <img
                              src={thumb.poster}
                              alt=""
                              loading="lazy"
                              className="aspect-[4/3] w-full rounded-lg object-cover object-[center_18%]"
                            />
                          ) : null}
                          <span className="line-clamp-1 w-full text-xs font-semibold text-fg">{copy.name}</span>
                        </button>
                      )
                    })}
                  </div>
                  <p className="text-xs leading-5 text-muted">
                    <span className="font-semibold text-fg">{c.styles[currentStyle.id as keyof typeof c.styles].name}</span>
                    {' · '}
                    {c.styles[currentStyle.id as keyof typeof c.styles].tagline}
                  </p>
                </>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={g.stepStyle}>
                  {DISPLAY_STYLES.map((style) => {
                    const active = style.id === styleId
                    const copy = c.styles[style.id as keyof typeof c.styles]
                    const thumb = style.examples.aiVersions[0]
                    return (
                      <button
                        key={style.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={busy}
                        data-testid={`style-${style.id}`}
                        onClick={() => { if (!active) { reset(); selectStyle(style.id) } }}
                        className={`flex items-center gap-3 rounded-xl p-2 text-left transition ${
                          active
                            ? 'bg-card shadow-sm ring-2 ring-(--style-ring,var(--ink))'
                            : 'bg-bg-soft text-muted ring-1 ring-line hover:text-fg'
                        }`}
                      >
                        {thumb ? <img src={thumb.poster} alt="" loading="lazy" className="aspect-[3/4] w-10 shrink-0 rounded-md object-cover" /> : null}
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-fg">{copy.name}</span>
                          <span className="block text-xs text-muted">{copy.tagline}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </section>
          ) : null}

          {/* 时长 */}
          <section className="space-y-3">
            <StepTitle n={!locked && STYLES.length > 1 ? 3 : 2}>{g.stepLength}</StepTitle>
            <div
              className={`grid gap-1 rounded-xl bg-bg-soft p-1 ${styleDurationList.length === 1 ? 'grid-cols-1' : styleDurationList.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}
              role="radiogroup"
              aria-label={g.stepLength}
            >
              {styleDurationList.map((d) => {
                const active = d.id === duration.id
                return (
                  <button
                    key={d.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={busy}
                    data-testid={`duration-${d.id}`}
                    onClick={() => { if (!active) { reset(); setDurationId(d.id) } }}
                    className={`rounded-lg px-2 py-2 text-center transition ${active ? 'bg-card shadow-sm ring-1 ring-line' : 'text-muted hover:text-fg'}`}
                  >
                    <span className="block text-sm font-semibold">
                      {`${g.seconds(d.seconds)}${'isFull' in d && d.isFull ? ` · ${g.full}` : ''}`}
                    </span>
                    <span className="block text-xs text-muted">{g.creditsLabel(d.credits)}</span>
                  </button>
                )
              })}
            </div>
          </section>
        </>
      )}

      {site.features.consentCheckbox ? (
        <label
          ref={consentRef}
          className={`flex items-start gap-3 rounded-lg text-xs leading-5 text-muted transition ${consentFlash ? 'bg-amber-50 ring-2 ring-amber-400 dark:bg-amber-950' : ''}`}
        >
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-[var(--ink)]"
            data-testid="consent"
          />
          <span>{seatList ? g.consentSeats : g.consent}</span>
        </label>
      ) : null}

      {/* CTA */}
      <div className="studio-action space-y-2">
        {generation ? (
          <button type="button" className="btn-ghost w-full" disabled={busy} onClick={reset}>
            {busy ? g.processing : generation.status === 'failed' ? c.studio.retry : c.studio.reuse}
          </button>
        ) : loading ? (
          <div className="btn-primary w-full py-3.5 opacity-60">
            <Spinner />
          </div>
        ) : !user ? (
          <button
            type="button"
            className="btn-primary w-full py-3.5"
            onClick={() => {
              if (checkReady()) openSignIn({ title: g.signInTitle, body: g.signInBody })
            }}
            data-testid="generator-sign-up"
          >
            {g.ctaSignUp} <ArrowRight size={17} />
          </button>
        ) : shortfall > 0 && coverPack ? (
          <>
            <button
              type="button"
              className="btn-primary w-full py-3.5"
              disabled={checkout.pending !== null || checkout.paused}
              onClick={() => checkout.buy(coverPack.id)}
              data-testid="generator-buy"
            >
              {checkout.paused ? (
                <span>{c.pricing.paused}</span>
              ) : checkout.pending === coverPack.id ? (
                <>
                  <Spinner /> <span>{c.pricing.buying}</span>
                </>
              ) : (
                <span>{g.ctaBuyPack(coverPack.credits, formatPrice(coverPack.priceCents, coverPack.currency))}</span>
              )}
            </button>
            <p className="text-center text-xs">
              <LocalLink to="/pricing" className="text-muted underline" data-testid="generator-see-packs">
                {g.seePacks}
              </LocalLink>
            </p>
            <ErrorText code={checkout.error} />
          </>
        ) : shortfall > 0 ? (
          <LocalLink to="/pricing" className="btn-primary w-full py-3.5" data-testid="generator-buy">
            {g.ctaBuy}
          </LocalLink>
        ) : (
          <button
            type="button"
            className="btn-primary w-full py-3.5"
            disabled={busy}
            onClick={() => {
              if (rateOnly) rootRef.current?.querySelector<HTMLInputElement>('input[type=file]')?.click()
              else if (checkReady()) void generate()
            }}
            data-testid="generate"
          >
            {submitting ? <Spinner /> : null}
            <span>{rateOnly ? g.dropTitle : g.ctaGenerate(activeCredits)}</span>
          </button>
        )}
        {!loading && !user && photo ? (
          <p className="text-center text-xs text-muted" data-testid="generator-draft-kept">
            {g.draftKept}
          </p>
        ) : null}
        {guestPack && !loading ? (
          <p className="text-center text-xs text-muted" data-testid="generator-guest-price">
            {rateOnly ?? g.guestPrice(activeCredits, formatPrice(guestPack.priceCents, guestPack.currency))}
          </p>
        ) : null}
        {user ? (
          <p className="text-center text-xs text-muted" data-testid="generator-balance">
            {g.balance(user.credits)}{rateOnly ? ` · ${rateOnly}` : !generation && shortfall > 0 ? ` · ${g.needMore(shortfall)}` : ''}
          </p>
        ) : null}
      </div>

      </div>
      <div className="studio-stage" role="region" aria-label={c.studio.preview}>
        {generation ? (
          <GenerationResult generation={generation} inputPreviewUrl={photo?.previewUrl ?? null} onReset={clearFiles} />
        ) : photo ? (
          photo.file.type.startsWith('image/') ? (
            <ZoomView><img src={photo.previewUrl} alt={photo.file.name} /></ZoomView>
          ) : photo.file.type.startsWith('audio/') ? (
            <audio src={photo.previewUrl} controls className="w-full" />
          ) : <video src={photo.previewUrl} controls playsInline className="max-h-[420px] w-full" />
        ) : (
          <Preview locked={locked} key={isToolMode ? modeId : styleId} modeId={isToolMode ? modeId : styleId} style={currentStyle}
            busy={busy} onTry={need === 1 && !seatList ? loadSampleFile : undefined} onMode={(id) => {
            if (isToolMode && findToolMode(id)) setModeId(id)
            if (!isToolMode && findStyle(id)) selectStyle(id)
          }} />
        )}
      </div>
    </section>
  )
}

// 多人风格的照片格子：第一个是必填的主角（大格），其余可选；填了的可选格可以移除
function SeatGrid({
  seats,
  mainPhoto,
  seatPhotos,
  copy,
  busy,
  onPick,
  onDrop,
  onRemove,
}: {
  seats: readonly StyleSeat[]
  mainPhoto: Photo | null
  seatPhotos: Record<string, Photo>
  copy: { seats?: Record<string, { name: string; hint: string }>; seatsNote?: string }
  busy: boolean
  onPick: (target: 'main' | string) => void
  onDrop: (target: 'main' | string, file: File | undefined) => void
  onRemove: (seat: string) => void
}) {
  const g = useContent().generator
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="seat-grid">
        {seats.map((seat, index) => {
          const target = index === 0 ? ('main' as const) : seat.id
          const item = index === 0 ? mainPhoto : seatPhotos[seat.id]
          const label = copy.seats?.[seat.id]
          return (
            <div key={seat.id} className={`relative ${index === 0 ? 'col-span-2 row-span-2 sm:col-span-1' : ''}`}>
              <button
                type="button"
                disabled={busy}
                onClick={() => onPick(target)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault()
                  onDrop(target, event.dataTransfer.files?.[0])
                }}
                data-testid={`seat-${seat.id}`}
                className={`relative flex h-full min-h-32 w-full flex-col gap-1.5 overflow-hidden rounded-xl border-2 p-2.5 pt-9 text-left transition ${
                  index === 0 ? 'border-solid border-ink/60' : 'border-dashed border-line hover:border-fg/40'
                }`}
              >
                {item ? <img src={item.previewUrl} alt="" className="absolute inset-0 size-full rounded-[10px] object-cover" /> : null}
                {/* 空格子：和单张上传框同样的上传图标，占据文字上方的剩余空间；有照片时只留占位 */}
                <span className="grid flex-1 place-items-center">
                  {item ? null : (
                    <span className={`grid place-items-center rounded-full bg-ink text-ink-fg ${index === 0 ? 'size-11' : 'size-8'}`}>
                      <Upload className={index === 0 ? 'size-5' : 'size-4'} />
                    </span>
                  )}
                </span>
                {/* 左上角序号：主角是 1，可选位置按顺序往后排。用标题字体、强调色，不加底色；有照片时垫一层浅底保证看得清 */}
                <span
                  className={`absolute top-1.5 left-2.5 font-display font-semibold leading-none text-accent-text ${index === 0 ? 'text-3xl' : 'text-xl'} ${item ? 'rounded-md bg-bg/85 px-1.5 py-1' : ''}`}
                >
                  {index + 1}
                </span>
                <span className={`relative rounded-md px-1.5 py-0.5 ${item ? 'bg-bg/85' : ''}`}>
                  <span className="block text-sm font-semibold">{label?.name ?? seat.id}</span>
                  <span className="block text-xs text-muted">{item ? g.change : index === 0 ? (label?.hint ?? g.addPhoto) : `${g.optional} · ${label?.hint ?? g.addPhoto}`}</span>
                </span>
              </button>
              {item && index > 0 ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onRemove(seat.id)}
                  aria-label={g.removePhoto}
                  className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-bg/90 text-fg shadow"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>
          )
        })}
      </div>
      {copy.seatsNote ? <p className="text-xs leading-5 text-muted">{copy.seatsNote}</p> : null}
    </div>
  )
}

// 一个照片槽：隐藏的 input + 拖放/点击区。单人风格用完整版；双人风格并排两个，带左右标签（compact）
function PhotoDrop({
  photo,
  uploading,
  busy,
  testId,
  label,
  onFile,
}: {
  photo: Photo | null
  uploading: boolean
  busy: boolean
  testId: string
  label?: string
  onFile: (file: File | undefined) => void
}) {
  const { generator: g, studio } = useContent()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const compact = label !== undefined
  // 将所选站点的图片示例叠成上传提示。没有示例的站点仍用通用图标
  const covers = !compact && site.tool.input.kind === 'image'
    ? TOOL_SAMPLES.flatMap((sample) => sample.kind === 'image' ? [sample.thumb ?? sample.after.src] : []).slice(0, 3)
    : []
  return (
    <div className={compact ? 'space-y-1.5' : undefined}>
      {label ? <p className="text-xs font-semibold">{label}</p> : null}
      {/* 键盘与读屏从下面的按钮进入，隐藏的 input 不占 Tab 位 */}
      <input
        ref={inputRef}
        type="file"
        accept={site.tool.input.contentTypes.join(',')}
        className="sr-only"
        tabIndex={-1}
        aria-label={label ?? g.dropTitle}
        data-testid={testId}
        onChange={(event) => {
          onFile(event.target.files?.[0])
          event.target.value = ''
        }}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        data-drag={dragging}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          onFile(event.dataTransfer.files?.[0])
        }}
        className={`drop-zone flex w-full items-center justify-center rounded-xl border-2 border-dashed text-center transition ${compact ? 'px-2 py-4' : 'px-4 py-6'} ${
          dragging ? 'border-accent bg-accent/5' : 'border-line hover:border-fg/40'
        }`}
      >
        {photo ? (
          <span className={`flex max-w-full items-center gap-4 text-left ${compact ? 'flex-col gap-2 text-center' : ''}`}>
            {photo.file.type.startsWith('image/') ? (
              <img src={photo.previewUrl} alt="" className={`rounded-lg object-cover ${compact ? 'size-16' : 'size-20'}`} />
            ) : (
              <span className={`grid shrink-0 place-items-center rounded-lg bg-bg-soft text-accent ${compact ? 'size-14' : 'size-16'}`}>
                <Music2 className="size-7" aria-hidden />
              </span>
            )}
            <span className="min-w-0 space-y-1">
              <span className="flex items-center gap-1.5 text-sm font-semibold">
                {uploading ? <Spinner /> : <CircleCheck className="size-4 text-emerald-600" />}
                <span>{uploading ? g.uploading : g.uploaded}</span>
              </span>
              <span className="block truncate text-xs text-muted">
                {photo.file.name} · {(photo.file.size / 1024 / 1024).toFixed(2)} MB
                {photo.durationSeconds ? ` · ${g.seconds(photo.durationSeconds)}` : ''}
              </span>
              <span className="block text-xs text-muted underline">{g.change}</span>
            </span>
          </span>
        ) : (
          <span className="drop-content pointer-events-none flex flex-col items-center gap-2">
            {covers.length ? (
              <span className="upload-photos" aria-hidden>
                {covers.map((src, i) => <img key={i} src={src} alt="" />)}
              </span>
            ) : (
              <span className="upload-icon">{site.tool.input.kind === 'image' ? <ImagePlus /> : <FileUp />}</span>
            )}
            <span className="choose-file"><Upload size={16} />{dragging ? studio.drop : g.dropTitle}</span>
            {!compact && site.tool.input.kind === 'image' ? <span className="text-xs">{studio.paste}</span> : null}
            {!compact ? <span className="text-xs text-muted">{g.dropHint}</span> : null}
          </span>
        )}
      </button>
    </div>
  )
}

function StepTitle({ n, children }: { n: number; children: string }) {
  return (
    <h3 className="flex items-center gap-2 text-sm font-semibold">
      <span className="grid size-5 place-items-center rounded-full bg-(--step-bg,var(--ink)) text-[11px] text-(--step-fg,var(--ink-fg))">{n}</span>
      <span>{children}</span>
    </h3>
  )
}

function GenerationResult({
  generation,
  inputPreviewUrl,
  onReset,
}: {
  generation: Generation
  inputPreviewUrl: string | null
  onReset: () => void
}) {
  const c = useContent()
  const g = c.generator
  const sc = c.showcase
  const locale = useLocale()
  const outputs: GenerationOutput[] =
    generation.outputs?.length
      ? generation.outputs
      : generation.videoUrl
        ? [{ key: 'result', label: 'result', kind: 'video', contentType: 'video/mp4', url: generation.videoUrl }]
        : []
  const primary = outputs[0] ?? null

  return (
    <div className="generation-result space-y-3" aria-live="polite" data-testid="generation-status" data-status={generation.status}>
      {isActiveGeneration(generation) ? (
        <div className="grid min-h-56 place-content-center justify-items-center gap-4 text-center">
          <Spinner className="size-8 text-accent" />
          <strong>{generation.status === 'queued' ? g.queued : g.processing}</strong>
          <p className="text-sm text-muted">{c.studio.leave}</p>
          <LocalLink to="/dashboard" className="btn-ghost">{g.viewAll}</LocalLink>
        </div>
      ) : generation.status === 'succeeded' && primary ? (
        <>
          <p className="flex items-center gap-2 text-sm font-semibold">
            <CircleCheck className="size-4 text-emerald-600" /> <span>{g.succeeded}</span>
          </p>
          {primary.kind === 'image' ? (
            <div className="relative" data-testid="generation-output">
              <AiBadge />
              {outputs.length === 1 && inputPreviewUrl ? (
                <ZoomView compare><ImageCompare
                  beforeSrc={inputPreviewUrl}
                  afterSrc={primary.url}
                  beforeLabel={sc.before}
                  afterLabel={sc.after}
                  beforeAlt={sc.before}
                  afterAlt={sc.after}
                  sliderLabel={sc.sliderLabel}
                  aspectRatio="3/2"
                /></ZoomView>
              ) : (
                <div className={`grid gap-3 ${outputs.length > 1 ? 'sm:grid-cols-2' : ''}`}>
                  {outputs.map((out) => (
                    <img key={out.key} src={out.url} alt={out.label} className="max-h-[420px] w-full rounded-lg border border-line object-contain" />
                  ))}
                </div>
              )}
            </div>
          ) : primary.kind === 'audio' ? (
            <div className="relative space-y-2" data-testid="generation-output">
              <AiBadge />
              {inputPreviewUrl ? (
                <AudioCompare
                  beforeSrc={inputPreviewUrl}
                  afterTracks={outputs.map((o) => ({ key: o.key, src: o.url, label: o.label }))}
                  beforeLabel={sc.before}
                  afterLabel={sc.after}
                  playLabel={sc.play}
                  pauseLabel={sc.pause}
                />
              ) : (
                <div className="space-y-2 pt-4">
                  {outputs.map((out) => (
                    <div key={out.key} className="space-y-1">
                      {outputs.length > 1 ? <p className="text-xs font-medium text-muted">{out.label}</p> : null}
                      <audio src={out.url} controls preload="metadata" className="h-9 w-full" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="relative mx-auto w-fit" data-testid="generation-output">
              <AiBadge />
              <video src={primary.url} controls playsInline className="max-h-[420px] rounded-lg bg-black" data-testid="generation-video" />
            </div>
          )}
          <p className="text-xs text-muted" data-testid="ai-notice">
            {`${g.aiNotice}${generation.expiresAt ? ` ${g.expiresOn(formatDate(generation.expiresAt, locale))}` : ''}`}
          </p>
          <div className="result-actions flex flex-wrap gap-2">
            {outputs.map((out) => (
              <a key={out.key} href={`${out.url}?download=1`} className="btn-primary px-4 py-2" onClick={() => track('result_download', { kind: out.kind })} download>
                <Download className="size-4" /> <span>{outputs.length > 1 ? `${g.download} · ${out.label}` : g.download}</span>
              </a>
            ))}
            <LocalLink to="/dashboard" className="btn-ghost px-4 py-2">
              {g.viewAll}
            </LocalLink>
            <button type="button" className="btn-ghost px-4 py-2" onClick={onReset}>
              {g.makeAnother}
            </button>
          </div>
        </>
      ) : (
        <div className="space-y-2 text-sm">
          <p className="flex items-center gap-2 font-semibold text-red-600 dark:text-red-400">
            <CircleAlert className="size-4" /> <span>{g.failed}</span>
          </p>
          {generation.errorCode && Object.hasOwn(c.errors, generation.errorCode) ? <ErrorText code={generation.errorCode} /> : <p>{c.studio.check}</p>}
          {generation.refunded ? <p className="text-muted">{g.refunded}</p> : null}
          <button type="button" className="btn-ghost px-4 py-2" onClick={onReset}>
            {g.makeAnother}
          </button>
        </div>
      )}
    </div>
  )
}
