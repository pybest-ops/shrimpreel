import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { ArrowRight, Check, Clock, Coins, Layers, ShieldCheck, Sliders, Sparkles, Wand2, X, Zap } from 'lucide-react'
import { Faq, faqJsonLd } from '#/components/Faq'
import { Generator } from '#/components/Generator'
import { HolidaySnow } from '#/components/HolidaySnow'
import { Pricing } from '#/components/Pricing'
import { ShowcaseCard } from '#/components/showcase/ShowcaseCard'
import { VideoCard } from '#/components/VideoCard'
import { LocalLink } from '#/components/ui'
import {
  DISPLAY_STYLES,
  STYLES,
  TOOL_SAMPLES,
  articlePath,
  featuredStyle,
  findStyle,
  formatPrice,
  site,
  styleLandingArticle,
  type ShowcaseSample,
} from '#/config/site'
import { getContent, localeFromParam, pageHead, useContent } from '#/lib/i18n'
import { homeJsonLd, jsonLdScript } from '#/lib/seo'

// ?style=<id> 预选风格/模式（不存在的 id 忽略）
export const Route = createFileRoute('/{-$locale}/')({
  validateSearch: (search: Record<string, unknown>): { style?: string } => ({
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
        jsonLdScript(faqJsonLd(c.faq.items)),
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
  const search = Route.useSearch()
  // hero 标签和工作台共用同一个风格；SSR 默认显示主推风格（或 URL 指定的）
  const [styleId, setStyleId] = useState<string>(search.style ?? featuredStyle.id)
  const [sampleRequest, setSampleRequest] = useState<{ sample: ShowcaseSample; seq: number } | null>(null)
  const style = findStyle(styleId) ?? featuredStyle
  const styleCopy = (id: string) => c.styles[id as keyof typeof c.styles]
  const sampleCopy = (id: string) => c.tool.samples[id as keyof typeof c.tool.samples] ?? { title: id, caption: '' }
  const isCentered = site.tool.heroLayout === 'centered'
  const showSnow = site.features.holidaySnow || site.theme === 'holiday'

  function handleTrySample(sample: ShowcaseSample) {
    setSampleRequest((prev) => ({ sample, seq: (prev?.seq ?? 0) + 1 }))
  }

  return (
    <>
      {/* Hero：AI 工具站默认 centered（居中大工作台 + 内置试玩示例）；竖屏视频/滤镜站可切 split 双栏 */}
      <section className="relative overflow-x-clip" data-hero-layout={site.tool.heroLayout}>
        <div className="hero-glow pointer-events-none absolute inset-0" aria-hidden />
        {showSnow ? <HolidaySnow /> : null}
        {isCentered ? (
          <div className="container-page relative py-12 lg:py-16">
            <div className="mx-auto max-w-3xl text-center">
              <span className="chip mx-auto w-fit">
                <Sparkles className="size-3.5 text-accent" aria-hidden /> {c.hero.badge}
              </span>
              <h1 className="mt-5 font-display text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">{c.hero.title}</h1>
              <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-muted sm:text-lg sm:leading-8">{c.hero.subtitle}</p>
            </div>
            <div className="mx-auto mt-8 max-w-2xl" id="create">
              <Generator styleId={style.id} onStyleChange={setStyleId} sampleRequest={sampleRequest} />
            </div>
            <div className="mx-auto mt-6 flex max-w-2xl flex-wrap justify-center gap-2">
              {c.hero.chips.map((chip) => (
                <span key={chip} className="chip">
                  {chip}
                </span>
              ))}
            </div>
            <div className="mt-5 flex flex-wrap justify-center gap-x-8 gap-y-2 text-sm font-medium">
              <LocalLink to={articlePath('trend')} className="inline-flex items-center gap-1.5 hover:text-accent-text">
                {c.articles.trend.title} <ArrowRight className="size-4" />
              </LocalLink>
              <LocalLink to={articlePath('howTo')} className="inline-flex items-center gap-1.5 hover:text-accent-text">
                {c.articles.howTo.title} <ArrowRight className="size-4" />
              </LocalLink>
            </div>
          </div>
        ) : (
          <div className="container-page relative grid items-start gap-10 py-10 lg:grid-cols-[minmax(0,440px)_1fr] lg:gap-14 lg:py-12">
            <div className="space-y-5" id="create">
              <h1 className="font-display text-5xl leading-[1.04] tracking-tight sm:text-6xl">{c.hero.title}</h1>
              <p className="text-lg leading-8 text-muted">{c.hero.subtitle}</p>
              <Generator styleId={style.id} onStyleChange={setStyleId} sampleRequest={sampleRequest} />
            </div>
            <div className="flex flex-col gap-5 lg:sticky lg:top-24">
              <span className="chip w-fit">
                <Sparkles className="size-4 text-accent" aria-hidden /> {c.hero.badge}
              </span>
              {STYLES.length > 1 ? (
                <div role="tablist" aria-label={c.generator.stepStyle} className="flex flex-wrap gap-2">
                  {DISPLAY_STYLES.map((s) => {
                    const active = s.id === style.id
                    return (
                      <button
                        key={s.id}
                        type="button"
                        role="tab"
                        id={`hero-tab-${s.id}`}
                        aria-selected={active}
                        aria-controls="hero-panel"
                        tabIndex={active ? 0 : -1}
                        data-testid={`hero-tab-${s.id}`}
                        onClick={() => setStyleId(s.id)}
                        onKeyDown={(event) => {
                          const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
                          if (!step) return
                          event.preventDefault()
                          const next = DISPLAY_STYLES[(DISPLAY_STYLES.indexOf(s) + step + DISPLAY_STYLES.length) % DISPLAY_STYLES.length]!
                          setStyleId(next.id)
                          document.getElementById(`hero-tab-${next.id}`)?.focus()
                        }}
                        className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${
                          active
                            ? 'bg-(--tab-active-bg,var(--ink)) text-(--tab-active-fg,var(--ink-fg)) shadow-sm'
                            : 'bg-bg-soft text-muted ring-1 ring-line hover:text-fg'
                        }`}
                      >
                        {styleCopy(s.id).name}
                      </button>
                    )
                  })}
                </div>
              ) : null}
              {TOOL_SAMPLES.length > 0 && site.tool.outputKind !== 'video' ? (
                <ShowcaseCard
                  sample={TOOL_SAMPLES[0]!}
                  title={sampleCopy(TOOL_SAMPLES[0]!.id).title}
                  caption={sampleCopy(TOOL_SAMPLES[0]!.id).caption}
                  trackLabels={sampleCopy(TOOL_SAMPLES[0]!.id).tracks}
                  onTrySample={handleTrySample}
                />
              ) : (
                <div
                  className={`grid gap-3 sm:gap-4 ${style.examples.aiVersions.length === 1 ? 'mx-auto w-full max-w-[500px] grid-cols-2' : 'grid-cols-3'}`}
                  {...(STYLES.length > 1 ? { id: 'hero-panel', role: 'tabpanel', 'aria-labelledby': `hero-tab-${style.id}` } : {})}
                >
                  <VideoCard key={`${style.id}-original`} video={style.examples.original.video} poster={style.examples.original.poster} label={c.hero.original} credit={style.examples.original.credit} />
                  {style.examples.aiVersions.map((v) => (
                    <VideoCard
                      key={v.video}
                      video={v.video}
                      poster={v.poster}
                      credit={v.credit}
                      label={
                        <>
                          <Sparkles className="size-3" /> {c.hero.aiVersion}
                        </>
                      }
                    />
                  ))}
                </div>
              )}
              <div className="flex flex-wrap justify-center gap-2">
                {c.hero.chips.map((chip) => (
                  <span key={chip} className="chip">
                    {chip}
                  </span>
                ))}
              </div>
              <p className="text-center text-xs text-muted">{c.hero.creditNote}</p>
              <div className="flex flex-wrap justify-center gap-x-8 gap-y-2 text-sm font-medium">
                <LocalLink to={articlePath('trend')} className="inline-flex items-center gap-1.5 hover:text-accent-text">
                  {c.articles.trend.title} <ArrowRight className="size-4" />
                </LocalLink>
                <LocalLink to={articlePath('howTo')} className="inline-flex items-center gap-1.5 hover:text-accent-text">
                  {c.articles.howTo.title} <ArrowRight className="size-4" />
                </LocalLink>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Examples：紧贴首屏的前后效果对比区（按模态自动渲染图片滑块 / 音频切换与多轨 / 视频对比） */}
      <section id="examples" className="scroll-mt-20 border-t border-line bg-bg-soft/60 py-20">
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
            <div className={`grid gap-6 ${TOOL_SAMPLES.length === 1 ? 'mx-auto max-w-2xl' : 'md:grid-cols-2'}`}>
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
          {isCentered && c.hero.creditNote ? <p className="text-center text-xs text-muted">{c.hero.creditNote}</p> : null}
        </div>
      </section>

      {/* How to：三步流程 */}
      <section id="how-it-works" className="scroll-mt-20 border-t border-line py-20">
        <div className="container-page">
          <p className="eyebrow text-accent-text">{c.howTo.eyebrow}</p>
          <h2 className="mt-3 max-w-2xl font-display text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">{c.howTo.title}</h2>
          <ol className="mt-12 grid gap-5 md:grid-cols-3">
            {c.howTo.steps.map((step, index) => (
              <li key={step.title} className="card p-6">
                <span className="font-display text-4xl font-bold text-accent">{index + 1}</span>
                <h3 className="mt-3 text-lg font-semibold">{step.title}</h3>
                <p className="mt-2 leading-7 text-muted">{step.body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-3 text-sm font-semibold">
            <a href="#create" className="btn-primary">
              {c.howTo.cta}
            </a>
            <LocalLink to={articlePath('howTo')} className="inline-flex items-center gap-1.5 hover:text-accent-text">
              {c.howTo.guide} <ArrowRight className="size-4" />
            </LocalLink>
          </div>
        </div>
      </section>

      {/* Use Cases（原 Ideas）：支持纯图标卡片（默认，起站最轻）、样例对比或图文交替 */}
      <section className="border-t border-line bg-bg-soft/60 py-20">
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

      {/* Problem：不用本站时的麻烦，文案设为 null 就不渲染 */}
      {c.problem ? (
        <section id="problem" className="scroll-mt-20 border-t border-line py-20">
          <div className="container-page">
            <p className="eyebrow text-accent-text">{c.problem.eyebrow}</p>
            <h2 className="mt-3 max-w-2xl font-display text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">{c.problem.title}</h2>
            <div className="mt-12 grid gap-5 md:grid-cols-3">
              {c.problem.items.map((item) => (
                <div key={item.title} className="card p-6">
                  <h3 className="text-lg font-semibold">{item.title}</h3>
                  <p className="mt-2 leading-7 text-muted">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* With / Without：手动处理和用本站逐行对比，文案设为 null 就不渲染 */}
      {c.withWithout ? (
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
        </section>
      ) : null}

      {/* What is：承接 "what is {keyword}" 信息型搜索 */}
      <section id="about" className="scroll-mt-20 border-t border-line py-20">
        <div className="container-page max-w-3xl">
          <p className="eyebrow text-accent-text">{c.whatIs.eyebrow}</p>
          <h2 className="mt-3 font-display text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">{c.whatIs.title}</h2>
          {c.whatIs.paragraphs.map((paragraph) => (
            <p key={paragraph} className="mt-5 text-lg leading-8 text-muted">
              {paragraph}
            </p>
          ))}
          <LocalLink to={articlePath('trend')} className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold hover:text-accent-text">
            {c.whatIs.guide} <ArrowRight className="size-4" />
          </LocalLink>
        </div>
      </section>

      {/* Specs：一行一个事实，方便搜索和 AI 直接引用 */}
      {c.specs ? (
        <section id="specs" className="scroll-mt-20 border-t border-line bg-bg-soft/60 py-20">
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
      <section id="features" className="scroll-mt-20 border-t border-line py-20">
        <div className="container-page">
          <p className="eyebrow text-accent-text">{c.features.eyebrow}</p>
          <h2 className="mt-3 max-w-2xl font-display text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">{c.features.title}</h2>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {c.features.items.map((item, index) => {
              const Icon = FEATURE_ICONS[index % FEATURE_ICONS.length]!
              return (
                <div key={item.title} className="card p-6">
                  <span className="grid size-10 place-items-center rounded-xl bg-bg-soft text-accent">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <h3 className="mt-5 text-lg font-semibold">{item.title}</h3>
                  <p className="mt-2 leading-7 text-muted">{item.body}</p>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="scroll-mt-20 border-t border-line bg-bg-soft/60 py-20">
        <div className="container-page">
          <div className="mx-auto mb-12 max-w-2xl text-center">
            <p className="eyebrow text-accent-text">{c.pricing.eyebrow}</p>
            <h2 className="mt-3 font-display text-3xl font-bold sm:text-4xl lg:text-5xl">{c.pricing.title}</h2>
            <p className="mt-4 text-muted">{c.pricing.subtitle}</p>
          </div>
          <Pricing />
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-20 py-20">
        <div className="container-page">
          <Faq />
        </div>
      </section>

      {/* Final CTA */}
      <section className="pb-24">
        <div className="container-page">
          <div className="holiday-cta relative overflow-hidden rounded-3xl bg-ink px-6 py-16 text-center text-ink-fg sm:px-12">
            <div
              className="pointer-events-none absolute inset-0 opacity-40 [background:radial-gradient(50%_60%_at_20%_0%,var(--accent),transparent_70%),radial-gradient(40%_50%_at_90%_100%,var(--accent-2),transparent_70%)]"
              aria-hidden
            />
            <div className="relative space-y-5">
              <h2 className="font-display text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">{c.finalCta.title}</h2>
              <p className="mx-auto max-w-xl opacity-80">{c.finalCta.body}</p>
              <a href="#create" className="btn mt-2 bg-ink-fg text-ink hover:opacity-90">
                {c.finalCta.cta} · {formatPrice(site.packages[0]!.priceCents, site.packages[0]!.currency)}+
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
