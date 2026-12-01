import { Pause, Play, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

export interface AudioCompareProps {
  beforeSrc: string
  afterTracks: readonly { key: string; src: string; label: string }[]
  beforeLabel: string
  afterLabel: string
  playLabel: string
  pauseLabel: string
  durationHint?: number
  credit?: string
}

// 音频波形装饰高度（纯视觉提示，避免引入重型音频解码依赖）
const WAVE_BARS = [28, 48, 64, 42, 82, 95, 58, 72, 40, 88, 76, 52, 92, 66, 46, 84, 62, 74, 38, 68, 90, 56, 44, 78, 60, 48, 86, 52, 40, 64, 34, 50]

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const whole = Math.floor(seconds)
  const mins = Math.floor(whole / 60)
  const secs = whole % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

// 音频前后对比播放器：
// - 单轨模式（如降噪 denoisa）：原声 / 处理后同毫秒无缝切换，不中断播放
// - 多轨模式（如人声分离 separate-vocals）：多条音轨同步播放，支持每轨独立静音切换
export function AudioCompare({
  beforeSrc,
  afterTracks,
  beforeLabel,
  afterLabel,
  playLabel,
  pauseLabel,
  durationHint = 0,
  credit,
}: AudioCompareProps) {
  const isMultiTrack = afterTracks.length > 1
  const audioRefs = useRef<Record<string, HTMLAudioElement | null>>({})
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(durationHint)
  // 单轨模式下切换 'before' | afterTracks[0].key；多轨模式下 'before' = 听原曲，'after' = 按轨道静音状态混播
  const [activeKey, setActiveKey] = useState<string>(isMultiTrack ? 'after' : (afterTracks[0]?.key ?? 'before'))
  const [mutedTracks, setMutedTracks] = useState<Record<string, boolean>>({})

  const allKeys = ['before', ...afterTracks.map((t) => t.key)]

  // 同步每条音轨的静音状态，保证切换时不中断播放
  useEffect(() => {
    for (const key of allKeys) {
      const el = audioRefs.current[key]
      if (!el) continue
      if (isMultiTrack) {
        el.muted = activeKey === 'before' ? key !== 'before' : key === 'before' || !!mutedTracks[key]
      } else {
        el.muted = key !== activeKey
      }
    }
  }, [activeKey, mutedTracks, isMultiTrack, allKeys.join(',')])

  function stopAll() {
    for (const key of allKeys) audioRefs.current[key]?.pause()
    setPlaying(false)
  }

  async function togglePlay() {
    const primary = audioRefs.current.before
    if (!primary) return
    if (playing) {
      stopAll()
      return
    }
    const targetTime = primary.currentTime
    const tasks = allKeys.map((key) => {
      const el = audioRefs.current[key]
      if (!el) return Promise.resolve()
      el.currentTime = targetTime
      return el.play().catch(() => {})
    })
    await Promise.all(tasks)
    setPlaying(true)
  }

  function seekTo(nextSeconds: number) {
    const clamped = Math.max(0, Math.min(duration || nextSeconds, nextSeconds))
    for (const key of allKeys) {
      const el = audioRefs.current[key]
      if (el) el.currentTime = clamped
    }
    setCurrentTime(clamped)
  }

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0

  return (
    <div className="space-y-4 rounded-xl border border-line bg-bg-soft/60 p-4" data-testid="audio-compare">
      {/* 隐藏原生 audio 元素用于精确同步播放 */}
      <audio
        ref={(el) => {
          audioRefs.current.before = el
        }}
        src={beforeSrc}
        preload="metadata"
        onLoadedMetadata={(event) => {
          const d = event.currentTarget.duration
          if (Number.isFinite(d) && d > 0) setDuration(d)
        }}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onEnded={stopAll}
      />
      {afterTracks.map((track) => (
        <audio
          key={track.key}
          ref={(el) => {
            audioRefs.current[track.key] = el
          }}
          src={track.src}
          preload="metadata"
        />
      ))}

      {/* 顶部模式切换：单轨显示 Original / Processed；多轨显示 Original / Stems */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg bg-card p-1 ring-1 ring-line" role="group">
          <button
            type="button"
            onClick={() => setActiveKey('before')}
            aria-pressed={activeKey === 'before'}
            className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
              activeKey === 'before' ? 'bg-(--tab-active-bg,var(--ink)) text-(--tab-active-fg,var(--ink-fg))' : 'text-muted hover:text-fg'
            }`}
          >
            {beforeLabel}
          </button>
          <button
            type="button"
            onClick={() => setActiveKey(isMultiTrack ? 'after' : (afterTracks[0]?.key ?? 'before'))}
            aria-pressed={activeKey !== 'before'}
            className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
              activeKey !== 'before' ? 'bg-(--tab-active-bg,var(--ink)) text-(--tab-active-fg,var(--ink-fg))' : 'text-muted hover:text-fg'
            }`}
          >
            {afterLabel}
          </button>
        </div>
        <span className="font-mono text-xs text-muted">
          {formatTime(currentTime)} / {formatTime(duration)}
        </span>
      </div>

      {/* 播放按钮 + 交互式波形进度条 */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void togglePlay()}
          aria-label={playing ? pauseLabel : playLabel}
          className="grid size-10 shrink-0 place-items-center rounded-full bg-(--btn-primary-bg) text-(--btn-primary-fg) transition hover:opacity-90"
        >
          {playing ? <Pause className="size-4" aria-hidden /> : <Play className="ml-0.5 size-4" aria-hidden />}
        </button>
        <div
          role="slider"
          tabIndex={0}
          aria-label={playLabel}
          aria-valuemin={0}
          aria-valuemax={Math.round(duration || 100)}
          aria-valuenow={Math.round(currentTime)}
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect()
            if (rect.width <= 0 || duration <= 0) return
            seekTo(((event.clientX - rect.left) / rect.width) * duration)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft') {
              event.preventDefault()
              seekTo(currentTime - 2)
            } else if (event.key === 'ArrowRight') {
              event.preventDefault()
              seekTo(currentTime + 2)
            }
          }}
          className="flex h-11 flex-1 cursor-pointer items-center gap-1 rounded-lg bg-card px-3 ring-1 ring-line"
        >
          {WAVE_BARS.map((height, index) => {
            const barPos = ((index + 1) / WAVE_BARS.length) * 100
            const filled = barPos <= progress
            return (
              <span
                key={index}
                style={{ height: `${height}%` }}
                className={`flex-1 rounded-full transition-colors ${filled ? 'bg-accent' : 'bg-line'}`}
              />
            )
          })}
        </div>
      </div>

      {/* 多轨独立开关（如 Vocals / Instrumental / Drums / Bass） */}
      {isMultiTrack && activeKey !== 'before' ? (
        <div className="flex flex-wrap gap-2 pt-1">
          {afterTracks.map((track) => {
            const muted = !!mutedTracks[track.key]
            return (
              <button
                key={track.key}
                type="button"
                onClick={() => setMutedTracks((prev) => ({ ...prev, [track.key]: !prev[track.key] }))}
                aria-pressed={!muted}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ring-1 transition ${
                  muted ? 'bg-bg text-muted ring-line line-through' : 'bg-card text-fg ring-accent/50'
                }`}
              >
                {muted ? <VolumeX className="size-3.5 text-muted" aria-hidden /> : <Volume2 className="size-3.5 text-accent" aria-hidden />}
                <span>{track.label}</span>
              </button>
            )
          })}
        </div>
      ) : null}

      {credit ? <p className="text-right text-[11px] text-muted">{credit}</p> : null}
    </div>
  )
}
