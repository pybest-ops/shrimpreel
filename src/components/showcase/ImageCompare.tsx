import { ChevronsLeftRight } from 'lucide-react'
import { track } from '#/lib/attribution'
import { useCallback, useEffect, useRef, useState } from 'react'

export interface ImageCompareProps {
  beforeSrc: string
  afterSrc: string
  beforeLabel: string
  afterLabel: string
  beforeAlt: string
  afterAlt: string
  sliderLabel: string
  aspectRatio?: string
  checkerboard?: boolean
  credit?: string
  priority?: boolean
}

// 图片前后拖拽对比滑块：支持鼠标、触控拖拽与键盘左右键，去背景站点可开启透明棋盘格底纹。
// 拖拽期间用 rAF 直接更新 DOM 样式，松手再同步 React state，避免每帧重渲染拉高 INP。
export function ImageCompare({
  beforeSrc,
  afterSrc,
  beforeLabel,
  afterLabel,
  beforeAlt,
  afterAlt,
  sliderLabel,
  aspectRatio = '4/3',
  checkerboard = false,
  credit,
  priority = false,
}: ImageCompareProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const beforeLayerRef = useRef<HTMLDivElement>(null)
  const sliderRef = useRef<HTMLDivElement>(null)
  const draggingRef = useRef(false)
  const percentRef = useRef(50)
  const rafRef = useRef<number | null>(null)
  const [percent, setPercent] = useState(50)

  const applyPercentDom = useCallback((next: number) => {
    percentRef.current = next
    if (beforeLayerRef.current) {
      beforeLayerRef.current.style.clipPath = `var(--compare-clip, inset(0 ${100 - next}% 0 0))`
    }
    if (sliderRef.current) {
      sliderRef.current.style.left = `${next}%`
      sliderRef.current.setAttribute('aria-valuenow', String(next))
    }
  }, [])

  const scheduleFromClientX = useCallback(
    (clientX: number, immediate = false) => {
      const rect = containerRef.current?.getBoundingClientRect()
      if (!rect || rect.width <= 0) return
      const next = Math.round(Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100)))
      if (immediate) {
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current)
          rafRef.current = null
        }
        applyPercentDom(next)
        return
      }
      percentRef.current = next
      if (rafRef.current === null) {
        rafRef.current = requestAnimationFrame(() => {
          rafRef.current = null
          applyPercentDom(percentRef.current)
        })
      }
    },
    [applyPercentDom],
  )

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  return (
    <div
      ref={containerRef}
      style={{ aspectRatio }}
      data-testid="image-compare"
      onPointerDown={(event) => {
        if (event.currentTarget.closest('[data-paired=true]')) return
        event.currentTarget.setPointerCapture(event.pointerId)
        draggingRef.current = true
        track('compare_drag')
        scheduleFromClientX(event.clientX, true)
      }}
      onPointerMove={(event) => {
        if (!draggingRef.current) return
        scheduleFromClientX(event.clientX)
      }}
      onPointerUp={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId)
        }
        if (draggingRef.current) {
          draggingRef.current = false
          setPercent(percentRef.current)
        }
      }}
      onPointerCancel={() => {
        if (draggingRef.current) {
          draggingRef.current = false
          setPercent(percentRef.current)
        }
      }}
      className={`relative w-full select-none overflow-hidden rounded-xl border border-line touch-pan-y ${checkerboard ? 'bg-checkerboard' : 'bg-bg-soft'}`}
    >
      {/* 两层分别裁剪，双栏放大时始终显示同一区域 */}
      <div className="compare-layer compare-after">
        <img src={afterSrc} alt={afterAlt} loading={priority ? 'eager' : 'lazy'}
          decoding="async" draggable={false} className="size-full object-cover" />
      </div>
      <div ref={beforeLayerRef} className="compare-layer" style={{ clipPath: `var(--compare-clip, inset(0 ${100 - percent}% 0 0))` }}>
        <img src={beforeSrc} alt={beforeAlt} loading={priority ? 'eager' : 'lazy'}
          decoding="async" draggable={false} className="size-full object-cover" />
      </div>

      {/* 左右标签 */}
      <span className="pointer-events-none absolute top-3 left-3 rounded-md bg-black/60 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
        {beforeLabel}
      </span>
      <span className="pointer-events-none absolute top-3 right-3 rounded-md bg-black/60 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
        {afterLabel}
      </span>

      {/* 分割线与可聚焦滑块手柄 */}
      <div
        ref={sliderRef}
        role="slider"
        tabIndex={0}
        aria-label={sliderLabel}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        onKeyDown={(event) => {
          if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) track('compare_drag')
          const step = event.shiftKey ? 10 : 5
          if (event.key === 'ArrowLeft') {
            event.preventDefault()
            setPercent((p) => {
              const next = Math.max(0, p - step)
              percentRef.current = next
              return next
            })
          } else if (event.key === 'ArrowRight') {
            event.preventDefault()
            setPercent((p) => {
              const next = Math.min(100, p + step)
              percentRef.current = next
              return next
            })
          } else if (event.key === 'Home') {
            event.preventDefault()
            percentRef.current = 0
            setPercent(0)
          } else if (event.key === 'End') {
            event.preventDefault()
            percentRef.current = 100
            setPercent(100)
          }
        }}
        style={{ left: `${percent}%` }}
        className="absolute inset-y-0 -ml-px w-0.5 cursor-ew-resize bg-white/95 shadow-[0_0_8px_rgba(0,0,0,0.45)] focus-visible:outline-accent"
      >
        <span className="absolute top-1/2 left-1/2 grid size-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-slate-900 shadow-md">
          <ChevronsLeftRight className="size-4" aria-hidden />
        </span>
      </div>

      {credit ? (
        <span className="pointer-events-none absolute right-3 bottom-2.5 rounded-full bg-black/55 px-2 py-0.5 text-[11px] text-white/90">
          {credit}
        </span>
      ) : null}
    </div>
  )
}
