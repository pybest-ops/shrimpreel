import { MoveHorizontal } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'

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
}

// 图片前后拖拽对比滑块：支持鼠标、触控拖拽与键盘左右键，去背景站点可开启透明棋盘格底纹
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
}: ImageCompareProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [percent, setPercent] = useState(50)
  const [dragging, setDragging] = useState(false)

  const updateFromClientX = useCallback((clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return
    const next = Math.round(Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100)))
    setPercent(next)
  }, [])

  return (
    <div
      ref={containerRef}
      style={{ aspectRatio }}
      data-testid="image-compare"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        setDragging(true)
        updateFromClientX(event.clientX)
      }}
      onPointerMove={(event) => {
        if (!dragging) return
        updateFromClientX(event.clientX)
      }}
      onPointerUp={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId)
        }
        setDragging(false)
      }}
      onPointerCancel={() => setDragging(false)}
      className={`relative w-full select-none overflow-hidden rounded-xl border border-line touch-none ${checkerboard ? 'bg-checkerboard' : 'bg-bg-soft'}`}
    >
      {/* 底层：处理后结果（右侧可见） */}
      <img
        src={afterSrc}
        alt={afterAlt}
        loading="lazy"
        decoding="async"
        draggable={false}
        className="pointer-events-none absolute inset-0 size-full object-cover"
      />
      {/* 上层：原图（按滑块百分比裁剪，左侧可见） */}
      <img
        src={beforeSrc}
        alt={beforeAlt}
        loading="lazy"
        decoding="async"
        draggable={false}
        style={{ clipPath: `inset(0 ${100 - percent}% 0 0)` }}
        className="pointer-events-none absolute inset-0 size-full object-cover"
      />

      {/* 左右标签 */}
      <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-black/65 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
        {beforeLabel}
      </span>
      <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-black/65 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
        {afterLabel}
      </span>

      {/* 分割线与可聚焦滑块手柄 */}
      <div
        role="slider"
        tabIndex={0}
        aria-label={sliderLabel}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        onKeyDown={(event) => {
          const step = event.shiftKey ? 10 : 5
          if (event.key === 'ArrowLeft') {
            event.preventDefault()
            setPercent((p) => Math.max(0, p - step))
          } else if (event.key === 'ArrowRight') {
            event.preventDefault()
            setPercent((p) => Math.min(100, p + step))
          } else if (event.key === 'Home') {
            event.preventDefault()
            setPercent(0)
          } else if (event.key === 'End') {
            event.preventDefault()
            setPercent(100)
          }
        }}
        style={{ left: `${percent}%` }}
        className="absolute inset-y-0 -ml-px w-0.5 cursor-ew-resize bg-white/95 shadow-[0_0_8px_rgba(0,0,0,0.45)] focus-visible:outline-none"
      >
        <span className="absolute top-1/2 left-1/2 grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-white/80 bg-ink text-ink-fg shadow-md">
          <MoveHorizontal className="size-4" aria-hidden />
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
