import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { Aperture, AudioLines, Film, ArrowRight, ArrowUpRight, ChevronRight, MousePointer2, Upload, Check, LockKeyhole, RotateCcw, Clock, Coins, Layers, ShieldCheck, Sliders, Sparkles, Wand2, X, Zap } from 'lucide-react'
import { Faq, faqJsonLd } from '#/components/Faq'
import { RecentFiles } from '#/components/RecentFiles'
import { Generator } from '#/components/Generator'
import { HolidaySnow } from '#/components/HolidaySnow'
import { Pricing } from '#/components/Pricing'
import { ShowcaseCard, ShowcaseMedia } from '#/components/showcase/ShowcaseCard'
import { VideoCard } from '#/components/VideoCard'
import { LocalLink } from '#/components/ui'
import {
  DISPLAY_STYLES,
  FREE_TOOLS,
  STYLES,
  TOOL_SAMPLES,
  guideEntry,
  featuredStyle,
  findStyle,
  findToolMode,
  TOOL_MODES,
  site,
  styleLandingArticle,
  type ShowcaseSample,
} from '#/config/site'
import { getContent, localeFromParam, pageHead, useContent } from '#/lib/i18n'
import { homeJsonLd, jsonLdScript } from '#/lib/seo'

// 文章入口按 mode 预选图片或音频模式，按 style 预选视频风格。无效参数沿用首页默认值。
export const Route = createFileRoute('/{-$locale}/')({
  validateSearch: (search: Record<string, unknown>): { style?: string; mode?: string } => ({
    mode: typeof search.mode === 'string' ? findToolMode(search.mode)?.id : undefined,
    style: typeof search.style === 'string' && findStyle(search.style) ? search.style : undefined,
  }),
  head: ({ params }) => {
    const locale = localeFromParam(params.locale)
    const c = getContent(locale)
    const head = pageHead(locale, '/', c.meta.homeTitle, c.meta.homeDescription)
    return {
      ...head,
      scripts: [
        jsonLdScript(homeJsonLd(locale, c.meta.homeDescription, { name: `${c.hero.aiVersion} – ${site.keyword}`, description: c.madeWith.body })),
        jsonLdScript(faqJsonLd(c.faq.groups.flatMap((group) => group.items))),
      ],
    }
  },
  component: Home,
})

const FEATURE_ICONS = [Wand2, Zap, Sliders, Clock, ShieldCheck, Coins]
const USE_CASE_ICONS = [Sparkles, Layers, Wand2, Zap, Sliders, ShieldCheck]

function Home() {
  const c = useContent()
  const ex = site.examples
  // 标题上方的标语跟随工具类型，子站可在文案中留空隐藏
  const BadgeIcon = { image: Aperture, audio: AudioLines, video: Film }[site.tool.outputKind]
  // 收尾使用最后一张横幅素材，音视频站沿用主题底色
  const cover = site.tool.outputKind === 'image' ? TOOL_SAMPLES.filter((sample) => sample.kind === 'image').at(-1) : undefined
  const search = Route.useSearch()
  // 显式进入免费工具时，付费草稿不能悄悄改变预选的模式。
  const freeEntry = FREE_TOOLS.some((tool) => tool.id === (site.tool.outputKind === 'video' ? search.style : search.mode))
  // hero 标签和工作台共用同一个风格；SSR 默认显示主推风格（或 URL 指定的）
  const [styleId, setStyleId] = useState<string>(search.style ?? featuredStyle.id)
  const [sampleRequest, setSampleRequest] = useState<{ sample: ShowcaseSample; seq: number } | null>(null)
  const style = findStyle(styleId) ?? featuredStyle
  const styleCopy = (id: string) => c.styles[id as keyof typeof c.styles]
  const sampleCopy = (id: string) => c.tool.samples[id as keyof typeof c.tool.samples] ?? { title: id, caption: '' }
  // 新任务创建或结束时刷新最近文件
  const [revision, setRevision] = useState(0)
  const showSnow = site.features.holidaySnow || site.theme === 'holiday'

  function handleTrySample(sample: ShowcaseSample) {
    setSampleRequest((prev) => ({ sample, seq: (prev?.seq ?? 0) + 1 }))
  }

  return (
    <>
      {/* 首屏的选项与示例共用一个工作台，切换模式不丢失已选文件 */}
      <section className="studio-hero relative" data-hero-layout={site.tool.heroLayout}>
        {showSnow ? <HolidaySnow /> : null}
        <div className="container-page relative">
          <div className="studio-heading">
            {c.hero.badge ? (
              <span className="studio-slogan"><BadgeIcon size={16} aria-hidden />{c.hero.badge}</span>
            ) : null}
            <h1 className="font-display">{c.hero.title}</h1>
            <p>{c.hero.subtitle}</p>
          </div>
          <div id="create">
            <Generator matchDraft={freeEntry} initialModeId={search.mode} styleId={style.id} onStyleChange={setStyleId} sampleRequest={sampleRequest} onTaskChange={() => setRevision((value) => value + 1)} />
          </div>
          <div className="studio-trust">
            {c.hero.chips.map((chip, i) => {
              const Icon = [LockKeyhole, Clock, RotateCcw][i] ?? Check
              return <span key={chip}><Icon size={15} />{chip}</span>
            })}
          </div>
          <RecentFiles revision={revision} />
        </div>
      </section>

      {/* Examples：紧贴首屏的前后效果对比区（按模态自动渲染图片滑块 / 音频切换与多轨 / 视频对比） */}
      <section id="examples" className="home-section bg-card">
        <div className="container-page space-y-10">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl space-y-3">
              <p className="eyebrow text-accent-text">{c.madeWith.eyebrow}</p>
              <h2 className="font-display text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">{c.madeWith.title}</h2>
              <p className="text-base leading-7 text-muted sm:text-lg sm:leading-8">{c.madeWith.body}</p>
            </div>
            {/* 保留风格/功能落地页入口，方便 SEO 权重内链 */}
            <div className="flex flex-wrap gap-3">
              {DISPLAY_STYLES.map((s) => {
                const landing = styleLandingArticle(s.id)
                if (!landing && STYLES.length <= 1) return null
                return (
                  <div key={s.id} data-testid={`made-with-${s.id}`}>
                    {landing ? (
                      <LocalLink
                        to={`/${landing.slug}`}
                        className="btn-ghost px-4 py-2 text-xs"
                        data-testid={`made-with-link-${s.id}`}
                      >
                        <span>{styleCopy(s.id).name}</span>
                        <ArrowRight className="size-3.5" aria-hidden />
                      </LocalLink>
                    ) : (
                      <span className="chip text-xs">{styleCopy(s.id).name}</span>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {TOOL_SAMPLES.length > 0 ? (
            <div className="sample-gallery" data-mosaic={TOOL_SAMPLES.length === 3 && TOOL_SAMPLES.every((sample) => sample.kind === 'image')}>
              {TOOL_SAMPLES.map((sample) => {
                const copy = sampleCopy(sample.id)
                return (
                  <ShowcaseCard
                    key={sample.id}
                    sample={sample}
                    title={copy.title}
                    caption={copy.caption}
                    trackLabels={copy.tracks}
                    onTrySample={handleTrySample}
                  />
                )
              })}
            </div>
          ) : null}
          {c.hero.creditNote ? <p className="text-center text-xs text-muted">{c.hero.creditNote}</p> : null}
        </div>
      </section>

      {/* How to：三步流程 */}
      <section id="how-it-works" className="home-section home-tint">
        <HomeGuide />
      </section>

      <div className="home-section bg-card">
      <div className="studio-info container-page">
      {/* What is：承接 "what is {keyword}" 信息型搜索 */}
      <section id="about">
        <div className="container-page max-w-3xl">
          <p className="eyebrow text-accent-text">{c.whatIs.eyebrow}</p>
          <h2 className="mt-3 font-display text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">{c.whatIs.title}</h2>
          {c.whatIs.paragraphs.map((paragraph) => (
            <p key={paragraph} className="mt-5 text-lg leading-8 text-muted">
              {paragraph}
            </p>
          ))}
          <LocalLink to={guideEntry('trend')} className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold hover:text-accent-text">
            {c.whatIs.guide} <ArrowRight className="size-4" />
          </LocalLink>
        </div>
      </section>

      {/* Specs：一行一个事实，方便搜索和 AI 直接引用 */}
      {c.specs ? (
        <section id="specs">
          <div className="container-page max-w-3xl">
            <p className="eyebrow text-accent-text">{c.specs.eyebrow}</p>
            <h2 className="mt-3 font-display text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">{c.specs.title}</h2>
            <dl className="mt-10 divide-y divide-line border-y border-line">
              {c.specs.rows.map((row) => (
                <div key={row.label} className="grid gap-1 py-4 sm:grid-cols-[12rem_1fr] sm:gap-6">
                  <dt className="font-semibold">{row.label}</dt>
                  <dd className="text-muted">{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      ) : null}

      {/* Features */}
      <section id="features">
        <div className="container-page">
          <p className="eyebrow text-accent-text">{c.features.eyebrow}</p>
          <h2 className="mt-3 max-w-2xl font-display text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">{c.features.title}</h2>
          <div className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {c.features.items.map((item, index) => {
              const Icon = FEATURE_ICONS[index % FEATURE_ICONS.length]!
              return (
                <div key={item.title} className="grid grid-cols-[auto_1fr] content-start gap-x-4">
                  <span className="row-span-2 grid size-10 place-items-center rounded-xl bg-bg-soft text-accent">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <h3 className="text-lg font-semibold">{item.title}</h3>
                  <p className="mt-2 leading-7 text-muted">{item.body}</p>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      </div>
      <div className="container-page mt-12">
        <details className="studio-more">
          <summary>{c.ideas.title}</summary>
      {/* Use Cases（原 Ideas）：支持纯图标卡片（默认，起站最轻）、样例对比或图文交替 */}
      <section className="py-6">
        <div className="container-page">
          <p className="eyebrow text-accent-text">{c.ideas.eyebrow}</p>
          <h2 className="mt-3 font-display text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">{c.ideas.title}</h2>
          {site.tool.useCaseMedia === 'icon' ? (
            <div className="mt-12 grid gap-5 md:grid-cols-3">
              {c.ideas.items.map((idea, index) => {
                const Icon = USE_CASE_ICONS[index % USE_CASE_ICONS.length]!
                return (
                  <div key={idea.title} className="card flex flex-col p-6">
                    <span className="grid size-10 place-items-center rounded-xl bg-bg-soft text-accent">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <h3 className="mt-5 text-lg font-semibold">{idea.title}</h3>
                    <p className="mt-2 flex-1 leading-7 text-muted">{idea.body}</p>
                    <a href="#create" className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-accent-text hover:underline">
                      {c.ideas.cta} <ArrowRight className="size-4" />
                    </a>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="mt-14 space-y-20">
              {c.ideas.items.map((idea, index) => {
                const media = ex.ideas[index % ex.ideas.length]!
                const sample = TOOL_SAMPLES[index % Math.max(1, TOOL_SAMPLES.length)]
                const flip = index % 2 === 1
                return (
                  <div key={idea.title} className="grid items-center gap-10 md:grid-cols-2">
                    <div className={flip ? 'md:order-2' : ''}>
                      {site.tool.useCaseMedia === 'sample' && sample ? (
                        <ShowcaseCard
                          sample={sample}
                          title={sampleCopy(sample.id).title}
                          caption={sampleCopy(sample.id).caption}
                          trackLabels={sampleCopy(sample.id).tracks}
                          onTrySample={handleTrySample}
                        />
                      ) : (
                        <div className="grid grid-cols-[0.8fr_1fr] items-end gap-4">
                          <img src={media.photo} alt={c.alt.inputPhoto} loading="lazy" className="aspect-[3/4] w-full rounded-2xl object-cover ring-1 ring-line" />
                          <VideoCard video={media.video} poster={media.poster} />
                        </div>
                      )}
                    </div>
                    <div className="space-y-4">
                      <span className="font-display text-5xl font-bold text-accent">0{index + 1}</span>
                      <h3 className="font-display text-3xl font-bold">{idea.title}</h3>
                      <p className="max-w-md text-lg leading-8 text-muted">{idea.body}</p>
                      <a href="#create" className="inline-flex items-center gap-1.5 text-sm font-semibold hover:text-accent-text">
                        {c.ideas.cta} <ArrowRight className="size-4" />
                      </a>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </section>

        </details>
      {/* Problem：不用本站时的麻烦，文案设为 null 就不渲染 */}
      {c.problem ? (
        <details className="studio-more"><summary>{c.problem.title}</summary>
        <section id="problem" className="scroll-mt-20 border-t border-line py-20">
          <div className="container-page">
            <p className="eyebrow text-accent-text">{c.problem.eyebrow}</p>
            <h2 className="mt-3 max-w-2xl font-display text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">{c.problem.title}</h2>
            <div className="mt-12 grid gap-5 md:grid-cols-3">
              {c.problem.items.map((item) => (
                <div key={item.title} className="py-3">
                  <h3 className="text-lg font-semibold">{item.title}</h3>
                  <p className="mt-2 leading-7 text-muted">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section></details>
      ) : null}

      {/* With / Without：手动处理和用本站逐行对比，文案设为 null 就不渲染 */}
      {c.withWithout ? (
        <details className="studio-more"><summary>{c.withWithout.title}</summary>
        <section id="compare" className="scroll-mt-20 border-t border-line bg-bg-soft/60 py-20">
          <div className="container-page max-w-4xl">
            <p className="eyebrow text-accent-text">{c.withWithout.eyebrow}</p>
            <h2 className="mt-3 font-display text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">{c.withWithout.title}</h2>
            <table className="mt-10 w-full table-fixed overflow-hidden rounded-2xl bg-card text-left ring-1 ring-line">
              <thead>
                <tr className="border-b border-line text-sm">
                  <th scope="col" className="p-4 font-semibold text-muted">
                    {c.withWithout.without}
                  </th>
                  <th scope="col" className="p-4 font-semibold">
                    {c.withWithout.with}
                  </th>
                </tr>
              </thead>
              <tbody>
                {c.withWithout.rows.map((row) => (
                  <tr key={row.with} className="border-b border-line last:border-0">
                    <td className="p-4 align-top text-muted">
                      <span className="flex items-start gap-2">
                        <X className="mt-1 size-4 shrink-0 text-rose-500" aria-hidden /> {row.without}
                      </span>
                    </td>
                    <td className="p-4 align-top">
                      <span className="flex items-start gap-2">
                        <Check className="mt-1 size-4 shrink-0 text-emerald-600" aria-hidden /> {row.with}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section></details>
      ) : null}

      </div>
      </div>
      {/* Pricing */}
      <section id="pricing" className="home-section home-tint">
        <div className="container-page">
          <div className="mx-auto mb-12 max-w-2xl text-center">
            <p className="eyebrow text-accent-text">{c.pricing.eyebrow}</p>
            <h2 className="mt-3 font-display text-3xl font-bold sm:text-4xl lg:text-5xl">{c.pricing.title}</h2>
            <p className="mt-4 text-muted">{c.pricing.subtitle}</p>
          </div>
          <Pricing sharedBenefits />
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="home-section bg-card">
        <div className="container-page">
          <Faq />
        </div>
      </section>

      {/* Final CTA */}
      <section className="home-section home-finish bg-card">
        <div className="container-page">
          <div className="holiday-cta home-cta relative overflow-hidden">
            {cover ? <img src={cover.after.src} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" /> : null}
            <div className="space-y-3">
              <h2 className="font-display font-bold leading-tight">{c.finalCta.title}</h2>
              <p>{c.finalCta.body}</p>
            </div>
            <a href="#create" className="btn-primary shrink-0">
              {c.finalCta.cta} <ArrowUpRight className="size-4" aria-hidden />
            </a>
          </div>
        </div>
      </section>
    </>
  )
}

// 图解仅切换本地示例，不改动工作台里的文件、模式和费用
function HomeGuide() {
  const c = useContent()
  const [active, setActive] = useState(0)
  // 使用与效果区相同的素材，其他模态及自定义步骤数量保留文字教程
  const images = TOOL_SAMPLES.filter((sample) => sample.kind === 'image')
  const sample = site.tool.outputKind === 'image' && c.howTo.steps.length === 3 ? images[1] ?? images[0] : undefined
  const title = sample ? c.tool.samples[sample.id as keyof typeof c.tool.samples]?.title ?? sample.id : ''
  const mode = TOOL_MODES.find((item) => item.id === sample?.modeId) ?? TOOL_MODES[0]
  return (
    <div className="container-page" data-illustrated={!!sample}>
      <div>
        <p className="eyebrow text-accent-text">{c.howTo.eyebrow}</p>
        <h2 className="mt-3 font-display leading-tight">{c.howTo.title}</h2>
      </div>
      <ol>
        {c.howTo.steps.map((step, index) => (
          <li key={step.title}>
            {sample ? (
              <button type="button" aria-controls="guide-demo" aria-pressed={active === index} onClick={() => setActive(index)}>
                <span className="guide-index">{index + 1}</span>
                <span><strong>{step.title}</strong><span className="block text-muted">{step.body}</span></span>
                <ChevronRight size={18} aria-hidden />
              </button>
            ) : (
              <>
                <span className="font-display">{index + 1}</span>
                <h3 className="text-lg font-semibold">{step.title}</h3>
                <p className="mt-1 leading-7 text-muted">{step.body}</p>
              </>
            )}
          </li>
        ))}
      </ol>
      {sample ? (
        <div className="guide-demo" id="guide-demo" data-step={active}>
          <span>{c.hero.creditNote}</span>
          <div className="guide-photo">
            {active === 2 ? <ShowcaseMedia sample={sample} title={title} /> : (
              <img src={sample.after.src} alt={title} loading="lazy" />
            )}
          </div>
          {active === 0 ? (
            <div className="guide-file">
              <Upload size={18} aria-hidden />{sample.tryFile?.filename ?? title}
              <MousePointer2 aria-hidden />
            </div>
          ) : active === 1 && mode ? (
            <div className="guide-mode">
              <span>{c.generator.stepStyle}</span>
              <strong><Check size={18} aria-hidden />{c.tool.modes[mode.id as keyof typeof c.tool.modes]?.name ?? mode.id}</strong>
              {mode.billing.type === 'fixed' ? <span>{c.generator.creditsLabel(mode.billing.credits)}</span> : null}
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm font-semibold">
        <a href="#create" className="btn-primary">{c.howTo.cta}</a>
        <LocalLink to={guideEntry('howTo')} className="inline-flex items-center gap-1.5 hover:text-accent-text">
          {c.howTo.guide} <ArrowRight className="size-4" />
        </LocalLink>
      </div>
    </div>
  )
}
