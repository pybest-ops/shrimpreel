import { ArrowRight, Sparkles } from 'lucide-react'
import { VideoCard } from '#/components/VideoCard'

export interface VideoCompareProps {
  before: { kind: 'image' | 'video'; src: string; poster?: string }
  after: { src: string; poster: string }
  beforeLabel: string
  afterLabel: string
  beforeAlt: string
  aspectRatio?: '9:16' | '16:9' | '1:1'
  credit?: string
}

const ASPECT_CLASS: Record<'9:16' | '16:9' | '1:1', string> = {
  '9:16': 'aspect-[9/16]',
  '16:9': 'aspect-video',
  '1:1': 'aspect-square',
}

// 视频前后对比卡：支持「图片 → 视频」或「视频 → 视频」，并按比例自适应横/竖/方屏
export function VideoCompare({
  before,
  after,
  beforeLabel,
  afterLabel,
  beforeAlt,
  aspectRatio = '9:16',
  credit,
}: VideoCompareProps) {
  const aspectClass = ASPECT_CLASS[aspectRatio]
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-4" data-testid="video-compare">
      {before.kind === 'image' ? (
        <figure className="relative overflow-hidden rounded-2xl border border-line bg-bg-soft">
          <img src={before.src} alt={beforeAlt} loading="lazy" className={`w-full object-cover ${aspectClass}`} />
          <figcaption className="absolute top-2.5 left-2.5 rounded-full bg-black/65 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
            {beforeLabel}
          </figcaption>
        </figure>
      ) : (
        <VideoCard video={before.src} poster={before.poster ?? ''} label={beforeLabel} credit={credit} />
      )}
      <ArrowRight className="size-5 shrink-0 text-muted" aria-hidden />
      <VideoCard
        video={after.src}
        poster={after.poster}
        credit={credit}
        label={
          <>
            <Sparkles className="size-3" /> {afterLabel}
          </>
        }
      />
    </div>
  )
}
