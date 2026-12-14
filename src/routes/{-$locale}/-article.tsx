import { useState } from 'react'
import { ArrowRight, Check, Link2, Sparkles } from 'lucide-react'
import { ImageCompare } from '#/components/showcase/ImageCompare'
import { ArticleCards } from '#/components/ArticleCards'
import { FaqList } from '#/components/Faq'
import { HolidaySnow } from '#/components/HolidaySnow'
import { Breadcrumbs, formatDay, LocalLink } from '#/components/ui'
import { VideoCard } from '#/components/VideoCard'
import type { Article } from '#/config/site'
import { ARTICLES, articleLanding, DISPLAY_STYLES, STYLES, articleUrlPath, articleWorkspace, findStyle, relatedArticles, site, styleLandingArticle } from '#/config/site'
import type { ArticleContent } from '#/content/en'
import { sectionIds } from '#/lib/anchor'
import { useContent, useLocale, useLocalePath } from '#/lib/i18n'
import { breadcrumbItems } from './-article-head'

// 普通文章和落地页共用的正文，包括带锚点的段落标题、实测媒体和表格。
function ArticleBody({ text }: { text: ArticleContent }) {
  const c = useContent()
  // 初始 HTML 同时输出目录与锚点，脚本仅用于复制链接。
  const ids = sectionIds(text.sections)
  const [copied, setCopied] = useState('')
  const [manual, setManual] = useState('')
  // 不复制查询参数，剪贴板受限时允许用户直接选中地址。
  async function copySection(id: string) {
    const url = new URL(window.location.pathname, window.location.origin)
    url.hash = id
    setCopied('')
    setManual('')
    try {
      await navigator.clipboard.writeText(url.href)
      setCopied(id)
    } catch {
      setManual(url.href)
    }
  }
  // 长文显示可跳转的目录，短文不占首屏空间。
  const outline = ids.length >= 4 ? (
    <ol className="mt-2 grid gap-x-5 text-sm sm:grid-cols-2">
      {text.sections.map(({ h }, i) => (
        <li key={ids[i]}><a href={`#${ids[i]}`} className="flex min-h-11 items-center break-words py-2 hover:text-accent-text">{h}</a></li>
      ))}
    </ol>
  ) : null
  return (
    <>
      {outline ? <nav aria-label={c.studio.contents} className="mt-8 rounded-xl border border-line bg-card px-5 py-3">
        <div className="hidden sm:block"><strong>{c.studio.contents}</strong>{outline}</div>
        <details className="sm:hidden"><summary className="cursor-pointer py-3 font-semibold">{c.studio.contents}</summary>{outline}</details>
      </nav> : null}
      <div className="prose-article mt-6">
      {text.sections.map((section, index) => (
        <section key={ids[index]}>
          <h2 id={ids[index]} tabIndex={-1} className="scroll-mt-24">
            {section.h}
            <button type="button" className="ml-2 inline-flex size-11 items-center justify-center rounded-lg align-middle text-muted hover:bg-bg-soft hover:text-accent-text"
              aria-label={`${c.guides.copySection} · ${section.h}`} title={c.guides.copySection} onClick={() => copySection(ids[index]!)}>
              {copied === ids[index] ? <Check size={18} aria-hidden /> : <Link2 size={18} aria-hidden />}
            </button>
          </h2>
          <span role="status" className="sr-only">{copied === ids[index] ? c.dashboard.linkCopied : ''}</span>
          {manual.endsWith(`#${encodeURIComponent(ids[index]!)}`) ? (
            <label className="block text-sm">{c.guides.copyManually}
              <input className="mt-1 block w-full rounded-lg border border-line px-3 py-2" readOnly value={manual} onFocus={(e) => e.target.select()} />
            </label>
          ) : null}
          {section.p.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          {section.links?.map((link) => {
            // 旧配置引用已删除的文章时，保留正文，交给自检报告断链。
            const target = ARTICLES.find((item) => item.key === link.article)
            return target ? (
              <LocalLink key={link.article} to={articleUrlPath(target)} data-guide-link={link.article}
                className="inline-flex min-h-11 items-center gap-2 text-accent-text underline underline-offset-4">
                {link.label}
              </LocalLink>
            ) : null
          })}
          {/* 实测原片、合成结果和局部图直接在正文展示，不自动播放视频。 */}
          {section.media?.map((item) => (
            <figure key={item.src} className="my-6">
              {item.type === 'compare' ? (
                <ImageCompare beforeSrc={item.beforeSrc} afterSrc={item.src} beforeAlt={item.beforeAlt} afterAlt={item.alt}
                  beforeLabel={c.showcase.before} afterLabel={c.showcase.after} sliderLabel={c.showcase.sliderLabel}
                  aspectRatio={`${item.width}/${item.height}`} />
              ) : item.type === 'audio' ? (
                <audio controls preload="none" aria-label={item.alt} className="w-full" src={item.src}>
                  <a href={item.src}>{item.alt}</a>
                </audio>
              ) : item.type === 'video' ? (
                <video
                  src={item.src}
                  poster={item.poster}
                  width={item.width}
                  height={item.height}
                  controls
                  playsInline
                  preload="none"
                  aria-label={item.alt}
                  className="mx-auto max-h-[36rem] w-full rounded-xl border border-line object-contain"
                >
                  {item.captions ? <track kind="captions" src={item.captions.src} srcLang={item.captions.lang} label={item.captions.label} default /> : null}
                  <a href={item.src}>{item.alt}</a>
                </video>
              ) : (
                <img src={item.src} alt={item.alt} width={item.width} height={item.height} loading="lazy" decoding="async" className="h-auto w-full rounded-xl border border-line" />
              )}
              <figcaption className="mt-2 text-sm leading-6 text-muted">
                {item.caption}
                {item.summary ? <span className="mt-1 block">{item.summary}</span> : null}
              </figcaption>
            </figure>
          ))}
          {section.table ? (
            <div className="my-6 overflow-x-auto">
              <table>
                <thead>
                  <tr>
                    {section.table.head.map((cell) => (
                      <th key={cell} scope="col">
                        {cell}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {section.table.rows.map((row) => (
                    <tr key={row[0]}>
                      {row.map((cell, i) =>
                        i === 0 ? (
                          <th key={i} scope="row">
                            {cell}
                          </th>
                        ) : (
                          <td key={i}>{cell}</td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ))}
      </div>
    </>
  )
}

// 首屏只展示摘要和轻量入口，上传、预览和生成留在首页。
export function ArticleRoute({ article }: { article: Article }) {
  const c = useContent()
  const locale = useLocale()
  const lp = useLocalePath()
  const text: ArticleContent = c.articles[article.key]
  // 顶部标出当前工具，首尾使用相同的工作台入口。
  const landing = articleLanding(article)
  const workspace = articleWorkspace(article, locale)
  const styleCopy = (id: string) => c.styles[id as keyof typeof c.styles]
  const toolName = workspace.mode ? c.tool.modes[workspace.mode.id as keyof typeof c.tool.modes].name
    : workspace.style ? styleCopy(workspace.style.id).name : c.studio.workspace
  // 落地页可以提供专属步骤和其他视频风格。
  const steps = text.steps ?? c.howTo.steps
  const otherStyles = DISPLAY_STYLES.filter((s) => s.id !== landing?.style?.id)
  // style 填了不存在的 id 就当没填
  const style = !article.landing && article.style ? findStyle(article.style) : undefined
  const related = relatedArticles(article)
  // 未指定尺寸的旧文章沿用默认分享封面比例。
  const size = article.coverSize ?? site.seo.ogImageSize
  return (
    <article className="container-page max-w-3xl py-16">
      <Breadcrumbs items={breadcrumbItems(c, text.title, articleUrlPath(article), !!landing, article.section)} />
      <h1 className="font-display text-5xl leading-tight">{text.title}</h1>
      <p data-guide-answer className="mt-5 text-lg leading-relaxed text-muted sm:text-xl sm:leading-8">{text.intro}</p>
      <p className="mt-4 text-sm text-muted">
        <span className="font-semibold text-ink">{site.brandName}</span> · {c.common.lastUpdated}: <time dateTime={article.updatedAt}>{formatDay(article.updatedAt, locale)}</time>
      </p>
      <div className="relative mt-6 flex items-center justify-between gap-3 overflow-hidden rounded-xl border border-line bg-(--tint) py-2.5 pr-3 pl-4 sm:pl-5">
        {landing && (site.features.holidaySnow || site.theme === 'holiday') ? <HolidaySnow /> : null}
        <span className="flex min-w-0 items-center gap-2 text-sm font-semibold wrap-anywhere">
          <Sparkles className="size-4 shrink-0 text-accent-text" aria-hidden />{toolName}
        </span>
        <a href={workspace.href} data-workspace-link="top" className="btn-primary shrink-0">
          {c.guides.tryNow}<ArrowRight className="size-4" aria-hidden />
        </a>
      </div>
      {!landing && article.cover ? (
        <img
          src={article.cover}
          alt={text.coverAlt ?? text.title}
          width={size.width}
          height={size.height}
          fetchPriority="high"
          className="mt-6 h-auto w-full rounded-2xl border border-line"
        />
      ) : null}
      {style ? (
        <section className="mt-8" aria-labelledby="style-demo" data-testid="article-style-demo">
          <h2 id="style-demo" className="mb-4 font-display text-2xl">
            {c.guides.styleDemo}
          </h2>
          <div className={`mx-auto grid gap-3 sm:gap-4 ${style.examples.aiVersions.length === 1 ? 'max-w-[18.67rem] grid-cols-2' : 'max-w-md grid-cols-3'}`}>
            <VideoCard video={style.examples.original.video} poster={style.examples.original.poster} label={c.hero.original} credit={style.examples.original.credit} />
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
        </section>
      ) : null}
      <ArticleBody key={article.slug} text={text} />
      {landing && article.showSteps !== false ? <section className="mt-12" aria-labelledby="landing-how-to">
        <p className="eyebrow text-accent-text">{c.howTo.eyebrow}</p>
        <h2 id="landing-how-to" className="mt-3 font-display text-3xl leading-tight">
          {c.howTo.title}
        </h2>
        <ol className="mt-8 grid gap-5 md:grid-cols-3">
          {steps.map((step, index) => (
            <li key={step.title} className="card p-6">
              <span className="font-display text-4xl text-accent">{index + 1}</span>
              <h3 className="mt-3 text-lg font-semibold">{step.title}</h3>
              <p className="mt-2 leading-7 text-muted">{step.body}</p>
            </li>
          ))}
        </ol>
      </section> : null}
      {text.faq?.length ? (
        <section className="mt-12" aria-labelledby="article-faq" data-testid="article-faq">
          <h2 id="article-faq" className="mb-4 font-display text-3xl">
            {c.guides.faqTitle}
          </h2>
          <FaqList items={text.faq} />
        </section>
      ) : null}
      {landing?.style && STYLES.length > 1 ? (
        <section className="mt-12" aria-labelledby="landing-other-styles" data-testid="landing-other-styles">
          <h2 id="landing-other-styles" className="mb-5 font-display text-2xl">
            {c.guides.otherStyles}
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2">
            {otherStyles.map((s) => {
              const target = styleLandingArticle(s.id)
              const copy = styleCopy(s.id)
              const inner = (
                <>
                  <img
                    src={s.examples.aiVersions[0]?.poster ?? s.examples.original.poster}
                    alt=""
                    loading="lazy"
                    className="aspect-[9/16] w-20 shrink-0 rounded-xl object-cover ring-1 ring-line"
                  />
                  <span>
                    <span className="block font-semibold">{copy.name}</span>
                    <span className="mt-1 block text-sm text-muted">{copy.tagline}</span>
                  </span>
                </>
              )
              const cls = 'card flex items-center gap-4 p-4 hover:text-accent-text'
              return (
                <li key={s.id}>
                  {target ? (
                    <LocalLink to={articleUrlPath(target)} className={cls} data-testid={`landing-style-${s.id}`}>
                      {inner}
                    </LocalLink>
                  ) : (
                    <a href={`${lp('/')}?style=${s.id}#create`} className={cls} data-testid={`landing-style-${s.id}`}>
                      {inner}
                    </a>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}
      <div className="card mt-12 flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <p className="font-display text-2xl">{c.finalCta.title}</p>
        <a href={workspace.href} data-workspace-link="bottom" className="btn-primary shrink-0">
          {c.guides.tryNow}<ArrowRight className="size-4" aria-hidden />
        </a>
      </div>
      {related.length ? (
        <aside className="mt-14" aria-labelledby="related-guides">
          <h2 id="related-guides" className="mb-5 font-display text-2xl">
            {article.section ? c.catalog.related : c.guides.related}
          </h2>
          <ArticleCards articles={related} headingLevel={3} />
        </aside>
      ) : null}
    </article>
  )
}
