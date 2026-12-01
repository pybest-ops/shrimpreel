import { ArrowUpRight } from 'lucide-react'
import type { ShowcaseSample } from '#/config/site'
import { useContent } from '#/lib/i18n'
import { AudioCompare } from './AudioCompare'
import { ImageCompare } from './ImageCompare'
import { VideoCompare } from './VideoCompare'

export interface ShowcaseCardProps {
  sample: ShowcaseSample
  title: string
  caption?: string
  trackLabels?: Record<string, string>
  onTrySample?: (sample: ShowcaseSample) => void
}

// 统一的前后对比卡片：按 sample.kind 自动选择图片滑块、音频切换/多轨或视频对比组件
export function ShowcaseCard({ sample, title, caption, trackLabels, onTrySample }: ShowcaseCardProps) {
  const c = useContent()
  const sc = c.showcase

  return (
    <article className="card flex flex-col gap-4 p-4 sm:p-5" data-testid={`showcase-${sample.id}`}>
      {sample.kind === 'image' ? (
        <ImageCompare
          beforeSrc={sample.before.src}
          afterSrc={sample.after.src}
          beforeLabel={sc.before}
          afterLabel={sc.after}
          beforeAlt={`${title} – ${sc.before}`}
          afterAlt={`${title} – ${sc.after}`}
          sliderLabel={sc.sliderLabel}
          aspectRatio={sample.aspectRatio}
          checkerboard={sample.checkerboard}
          credit={sample.credit}
        />
      ) : sample.kind === 'audio' ? (
        <AudioCompare
          beforeSrc={sample.before.src}
          afterTracks={sample.after.map((t) => ({
            key: t.key,
            src: t.src,
            label: trackLabels?.[t.key] ?? t.key,
          }))}
          beforeLabel={sc.before}
          afterLabel={sc.after}
          playLabel={sc.play}
          pauseLabel={sc.pause}
          durationHint={sample.durationSeconds}
          credit={sample.credit}
        />
      ) : (
        <VideoCompare
          before={sample.before}
          after={sample.after}
          beforeLabel={sc.before}
          afterLabel={sc.after}
          beforeAlt={`${title} – ${sc.before}`}
          aspectRatio={sample.aspectRatio}
          credit={sample.credit}
        />
      )}

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h3 className="text-base font-semibold">{title}</h3>
          {caption ? <p className="text-sm leading-6 text-muted">{caption}</p> : null}
        </div>
        {onTrySample && sample.tryFile ? (
          <button
            type="button"
            onClick={() => onTrySample(sample)}
            data-testid={`showcase-try-${sample.id}`}
            className="btn-ghost shrink-0 px-3 py-1.5 text-xs"
          >
            <span>{sc.tryThis}</span>
            <ArrowUpRight className="size-3.5" aria-hidden />
          </button>
        ) : null}
      </div>
    </article>
  )
}
