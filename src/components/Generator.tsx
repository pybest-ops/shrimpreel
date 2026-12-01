import { useRouterState } from '@tanstack/react-router'
import { CircleAlert, CircleCheck, Download, Music2, Smartphone, Sparkles, Upload, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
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
import { PhoneUploadPanel } from './PhoneUploadPanel'
import { AudioCompare } from './showcase/AudioCompare'
import { ImageCompare } from './showcase/ImageCompare'
import { SignInModal } from './SignInModal'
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
export function Generator({
  styleId: controlledStyleId,
  onStyleChange,
  sampleRequest,
}: {
  styleId?: string
  onStyleChange?: (id: string) => void
  sampleRequest?: { sample: ShowcaseSample; seq: number } | null
} = {}) {
  const c = useContent()
  const g = c.generator
  const locale = useLocale()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const { user, loading, refresh } = useSession()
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
  const [modeId, setModeId] = useState<string>(featuredToolMode.id)
  const currentMode = findToolMode(modeId) ?? featuredToolMode
  const [tierId, setTierId] = useState<string | null>(
    currentMode.billing.type === 'tiers' ? (currentMode.billing.tiers.find((t) => t.default)?.id ?? currentMode.billing.tiers[0]?.id ?? null) : null,
  )
  const [consent, setConsent] = useState(false)
  // 点按钮时没勾选协议：把协议那一行滚到可见并短暂高亮
  const consentRef = useRef<HTMLLabelElement>(null)
  const [consentFlash, setConsentFlash] = useState(false)
  // 没登录时点主按钮打开登录弹窗，不离开页面
  const [signInOpen, setSignInOpen] = useState(false)
  const closeSignIn = useCallback(() => setSignInOpen(false), [])
  const [submitting, setSubmitting] = useState(false)
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [generation, setGeneration] = useState<Generation | null>(null)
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
  const photo = photos[0]
  // 当前风格需要的照片都已选好
  const photosReady = photos.slice(0, need).every((p) => p !== null)
  // 最近一次写进草稿的内容：恢复草稿后不重复写（否则每次访问都会把 24 小时重新计时），生成成功后不再写
  const draftRef = useRef<{ file: File; file2: File | null; seats: Readonly<Record<string, File>>; styleId: string; durationId: string; consent: boolean } | null>(null)
  const draftClearedRef = useRef<File | null>(null)

  const checkout = useCheckout()
  const duration = styleDurationList.find((d) => d.id === durationId) ?? styleDurationList[styleDurationList.length - 1]!
  const modeBilling = isToolMode ? calculateModeCredits(currentMode, { durationSeconds: photo?.durationSeconds, tierId }) : null
  const activeCredits = isToolMode ? (modeBilling?.credits ?? 0) : duration.credits
  const shortfall = user ? Math.max(0, activeCredits - user.credits) : 0
  // 余额不足时直接在这里下单够用的最便宜积分包；没有够用的包就退回去价格页
  const coverPack = shortfall > 0 ? cheapestPackageCovering(shortfall) : undefined
  // 访客也先看到本次要多少积分、最便宜的够用的包多少钱
  const guestPack = !user ? cheapestPackageCovering(activeCredits) : undefined

  useEffect(() => () => {
    if (photos[0]) URL.revokeObjectURL(photos[0].previewUrl)
  }, [photos[0]])
  useEffect(() => () => {
    if (photos[1]) URL.revokeObjectURL(photos[1].previewUrl)
  }, [photos[1]])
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
  }, [modeId])

  // 挂载时（只在客户端）恢复登录或付款跳转前保存的草稿：文件、风格/模式、时长、授权勾选
  useEffect(() => {
    let cancelled = false
    void loadDraft().then((draft) => {
      if (cancelled || !draft || photosRef.current[0]) return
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
      draftRef.current = { file, file2, seats: seatFiles, styleId: nextStyle, durationId: nextDuration, consent: draft.consent === true }
      setPhotos([
        { file, previewUrl: URL.createObjectURL(file), uploadId: null },
        file2 ? { file: file2, previewUrl: URL.createObjectURL(file2), uploadId: null } : null,
      ])
      if (Object.keys(seatFiles).length) {
        setSeatPhotos(Object.fromEntries(Object.entries(seatFiles).map(([id, seatFile]) => [id, { file: seatFile, previewUrl: URL.createObjectURL(seatFile), uploadId: null }])))
      }
      if (isToolMode) {
        setModeId(nextDuration)
      } else {
        if (nextStyle !== styleId) selectStyle(nextStyle)
        setDurationId(nextDuration)
      }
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
    if (last && last.file === photoFile && last.file2 === photoFile2 && seatsSame && last.styleId === styleId && last.durationId === draftDurationKey && last.consent === consent) return
    draftRef.current = { file: photoFile, file2: photoFile2, seats: seatFiles, styleId, durationId: draftDurationKey, consent }
    void saveDraft({
      file: photoFile,
      name: photoFile.name,
      type: photoFile.type,
      ...(photoFile2 ? { file2: photoFile2, name2: photoFile2.name, type2: photoFile2.type } : {}),
      ...(Object.keys(seatFiles).length ? { seats: Object.fromEntries(Object.entries(seatFiles).map(([id, f]) => [id, { file: f, name: f.name, type: f.type }])) } : {}),
      styleId,
      durationId: draftDurationKey,
      consent,
    })
    // seatFiles 的内容随 seatPhotos 变化，这里只比较引用
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photoFile, photoFile2, seatPhotos, styleId, draftDurationKey, consent])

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
    const timer = setTimeout(async () => {
      try {
        const data = await api<{ generation: Generation }>(`/api/generations/${generation.id}`)
        setGeneration(data.generation)
        if (!isActiveGeneration(data.generation)) await refresh()
      } catch (err) {
        setError(errorCode(err))
        setGeneration({ ...generation })
      }
    }, POLL_MS)
    return () => clearTimeout(timer)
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
    setLoadingSampleId(sample.id)
    setError(null)
    try {
      const response = await fetch(sample.tryFile.src)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const blob = await response.blob()
      const file = new File([blob], sample.tryFile.filename, { type: sample.tryFile.mimeType || blob.type || 'image/jpeg' })
      if (isToolMode && sample.modeId && findToolMode(sample.modeId)) setModeId(sample.modeId)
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
          }
        : {
            uploadIds,
            seats: seatUploads,
            durationId: duration.id,
            styleId,
            locale,
            consent: site.features.consentCheckbox ? consent : true,
          }
      const data = await api<{ generation: Generation }>('/api/generations', { json: payload })
      track('generate_video', {
        style_id: isToolMode ? currentMode.id : styleId,
        duration_id: isToolMode ? (modeBilling?.tierId ?? currentMode.id) : duration.id,
        credits: data.generation.creditsCost,
        seats: filled.length + 1,
      })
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
    setGeneration(null)
    setError(null)
  }

  const busy = uploading > 0 || submitting || loadingSampleId !== null || (generation !== null && isActiveGeneration(generation))
  const tryableSamples = TOOL_SAMPLES.filter((s) => Boolean(s.tryFile))

  return (
    <section
      ref={rootRef}
      className="card space-y-5 p-5 shadow-[0_1px_0_var(--line),0_20px_40px_-24px_rgba(0,0,0,0.25)] sm:p-6"
      aria-labelledby="generator-title"
      data-testid="generator"
    >
      {/* 标题只给读屏和大纲用：页面 H1 之后接 H2，步骤标题是 H3 */}
      <h2 id="generator-title" className="sr-only">
        {g.title}
      </h2>
      {/* 1. 照片 */}
      <section className="space-y-3">
        <StepTitle n={1}>{g.stepPhoto}</StepTitle>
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
        <p className="text-xs leading-5 text-muted">{!seatList && need === 2 ? g.duoGuidance : g.guidance}</p>
        {/* 免准备素材一键试跑：装入真实示例文件，走完整的上传与队列生成流程 */}
        {tryableSamples.length > 0 && !seatList && need === 1 ? (
          <div className="flex flex-wrap items-center gap-2 pt-0.5" data-testid="sample-picker">
            <span className="inline-flex items-center gap-1 text-xs text-muted">
              <Sparkles className="size-3.5 text-accent" aria-hidden />
              <span>{g.trySampleLabel}</span>
            </span>
            {tryableSamples.map((sample) => {
              const label = c.tool.samples[sample.id as keyof typeof c.tool.samples]?.title ?? sample.id
              const thumb = sample.kind === 'image' ? sample.before.src : sample.kind === 'video' ? sample.before.poster ?? sample.before.src : null
              const isLoading = loadingSampleId === sample.id
              return (
                <button
                  key={sample.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void loadSampleFile(sample)}
                  data-testid={`try-sample-${sample.id}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-bg-soft px-2.5 py-1 text-xs font-medium text-fg transition hover:border-accent/60 hover:bg-card disabled:opacity-50"
                >
                  {isLoading ? (
                    <Spinner className="size-3.5" />
                  ) : thumb ? (
                    <img src={thumb} alt="" className="size-4 rounded-full object-cover" />
                  ) : null}
                  <span>{label}</span>
                </button>
              )
            })}
          </div>
        ) : null}
        {/* 桌面访客的照片可能在手机上：按站点开关决定是否显示扫码传图 */}
        {site.features.phoneUpload ? (
          phoneOpen ? (
            <PhoneUploadPanel
              onPhoto={(file) => void selectFile(file, need === 2 && photos[0] && !photos[1] ? 1 : 0)}
              onClose={() => setPhoneOpen(false)}
            />
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => setPhoneOpen(true)}
              className="btn-ghost hidden px-3 py-1.5 text-xs md:inline-flex"
              data-testid="phone-upload-open"
            >
              <Smartphone className="size-4" /> <span>{g.phoneOpen}</span>
            </button>
          )
        ) : null}
      </section>

      {/* 2. 工具模式（图片 / 音频工具站）或 风格 + 时长（视频模板） */}
      {isToolMode ? (
        <>
          {TOOL_MODES.length > 1 ? (
            <section className="space-y-2.5">
              <StepTitle n={2}>{g.stepStyle}</StepTitle>
              <div className={`grid gap-2 ${DISPLAY_TOOL_MODES.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`} role="radiogroup" aria-label={g.stepStyle}>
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
                      onClick={() => setModeId(mode.id)}
                      className={`flex flex-col gap-1 rounded-xl p-3 text-left transition ${
                        active
                          ? 'bg-card shadow-sm ring-2 ring-(--style-ring,var(--ink))'
                          : 'bg-bg-soft text-muted ring-1 ring-line hover:text-fg'
                      }`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-fg">{copy?.name ?? mode.id}</span>
                        <span className="rounded-full bg-bg-soft px-2 py-0.5 text-[11px] font-semibold text-accent-text">
                          {g.creditsLabel(cost)}
                        </span>
                      </span>
                      {copy?.tagline ? <span className="text-xs leading-5 text-muted">{copy.tagline}</span> : null}
                    </button>
                  )
                })}
              </div>
            </section>
          ) : null}
          {currentMode.billing.type === 'tiers' ? (
            <section className="space-y-3">
              <StepTitle n={TOOL_MODES.length > 1 ? 3 : 2}>{g.stepLength}</StepTitle>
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
                      onClick={() => setTierId(tier.id)}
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
          {STYLES.length > 1 ? (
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
                          onClick={() => selectStyle(style.id)}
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
                        onClick={() => selectStyle(style.id)}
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
            <StepTitle n={STYLES.length > 1 ? 3 : 2}>{g.stepLength}</StepTitle>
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
                    onClick={() => setDurationId(d.id)}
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
      <div className="space-y-2">
        {loading ? (
          <div className="btn-primary w-full py-3.5 opacity-60">
            <Spinner />
          </div>
        ) : !user ? (
          <button
            type="button"
            className="btn-primary w-full py-3.5"
            onClick={() => {
              if (checkReady()) setSignInOpen(true)
            }}
            data-testid="generator-sign-up"
          >
            {g.ctaSignUp}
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
              if (checkReady()) void generate()
            }}
            data-testid="generate"
          >
            {submitting ? <Spinner /> : null}
            <span>{g.ctaGenerate(activeCredits)}</span>
          </button>
        )}
        {!loading && !user && photo ? (
          <p className="text-center text-xs text-muted" data-testid="generator-draft-kept">
            {g.draftKept}
          </p>
        ) : null}
        {guestPack && !loading ? (
          <p className="text-center text-xs text-muted" data-testid="generator-guest-price">
            {g.guestPrice(activeCredits, formatPrice(guestPack.priceCents, guestPack.currency))}
          </p>
        ) : null}
        {user ? (
          <p className="text-center text-xs text-muted" data-testid="generator-balance">
            {`${g.balance(user.credits)}${shortfall > 0 ? ` · ${g.needMore(shortfall)}` : ''}`}
          </p>
        ) : null}
        <ErrorText code={error} />
      </div>

      {generation ? <GenerationResult generation={generation} inputPreviewUrl={photo?.previewUrl ?? null} onReset={reset} /> : null}
      {signInOpen && !user ? <SignInModal redirect={pathname} onClose={closeSignIn} /> : null}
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
  const g = useContent().generator
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const compact = label !== undefined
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
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          onFile(event.dataTransfer.files?.[0])
        }}
        className={`flex w-full items-center justify-center rounded-xl border-2 border-dashed text-center transition ${compact ? 'px-2 py-4' : 'px-4 py-6'} ${
          dragging ? 'border-accent bg-accent/5' : 'border-line hover:border-fg/40'
        }`}
      >
        {photo ? (
          <span className={`flex items-center gap-4 text-left ${compact ? 'flex-col gap-2 text-center' : ''}`}>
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
              <span className="block max-w-xs truncate text-xs text-muted">
                {photo.file.name}
                {photo.durationSeconds ? ` · ${g.seconds(photo.durationSeconds)}` : ''}
              </span>
              <span className="block text-xs text-muted underline">{g.change}</span>
            </span>
          </span>
        ) : (
          <span className="flex flex-col items-center gap-2.5">
            <span className="grid size-11 place-items-center rounded-full bg-ink text-ink-fg">
              <Upload className="size-5" />
            </span>
            <span className="text-sm font-semibold">{g.dropTitle}</span>
            {compact ? null : <span className="text-xs text-muted">{g.dropHint}</span>}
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
    <div className="space-y-3 rounded-xl border border-line bg-bg-soft p-4" data-testid="generation-status" data-status={generation.status}>
      {isActiveGeneration(generation) ? (
        <p className="flex items-start gap-2 text-sm">
          <Spinner className="mt-0.5 size-4 shrink-0" />
          <span>{generation.status === 'queued' ? g.queued : g.processing}</span>
        </p>
      ) : generation.status === 'succeeded' && primary ? (
        <>
          <p className="flex items-center gap-2 text-sm font-semibold">
            <CircleCheck className="size-4 text-emerald-600" /> <span>{g.succeeded}</span>
          </p>
          {primary.kind === 'image' ? (
            <div className="relative" data-testid="generation-output">
              <AiBadge />
              {outputs.length === 1 && inputPreviewUrl ? (
                <ImageCompare
                  beforeSrc={inputPreviewUrl}
                  afterSrc={primary.url}
                  beforeLabel={sc.before}
                  afterLabel={sc.after}
                  beforeAlt={sc.before}
                  afterAlt={sc.after}
                  sliderLabel={sc.sliderLabel}
                  aspectRatio="4/3"
                />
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
          <div className="flex flex-wrap gap-2">
            {outputs.map((out) => (
              <a key={out.key} href={`${out.url}?download=1`} className="btn-primary px-4 py-2" download>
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
          {generation.refunded ? <p className="text-muted">{g.refunded}</p> : null}
          <button type="button" className="btn-ghost px-4 py-2" onClick={onReset}>
            {g.makeAnother}
          </button>
        </div>
      )}
    </div>
  )
}
