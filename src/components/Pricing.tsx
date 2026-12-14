import { Check, CreditCard, LockKeyhole, RotateCcw, ShieldCheck } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { TOOL_MODES, anchorPrice, formatCreditPrice, formatPrice, packageEstimate, packageMakes, sellingPlans, site, type SubscriptionPlan } from '#/config/site'
import { useCheckout } from '#/lib/checkout'
import { useContent } from '#/lib/i18n'
import { useSession } from '#/lib/session'
import { ErrorText, Spinner } from './ui'
import { SignInModal } from './SignInModal'

// 首页合并积分包共用权益，独立定价页保留逐包说明
function PackBenefits() {
  const p = useContent().pricing
  return (
    <ul className="my-6 space-y-2.5 text-sm">
      {p.bullets.map((bullet) => (
        <li key={bullet} className="flex items-start gap-2">
          <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden /> <span>{bullet}</span>
        </li>
      ))}
    </ul>
  )
}

// 积分包与订阅共用收款说明，模拟收银台明确标注预览。
function WaffoCheckout({ preview }: { preview: boolean }) {
  const copy = useContent().pricing.waffo
  return (
    <aside aria-label={copy.title} className="waffo-checkout rounded-2xl border border-line bg-card p-5 text-left sm:p-6" data-testid="waffo-checkout">
      <span className="waffo-shield grid size-11 place-items-center rounded-full text-emerald-600">
        <ShieldCheck className="size-6" aria-hidden />
      </span>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <strong className="text-lg font-semibold">{copy.title}</strong>
        {preview ? <span className="text-xs text-muted">{copy.preview}</span> : null}
      </div>
      <div className="waffo-details">
        <p className="max-w-2xl text-sm leading-6 text-muted">{copy.description}</p>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[13px] font-medium text-emerald-600">
          <li className="flex items-center gap-2"><LockKeyhole size={15} aria-hidden />{copy.encrypted}</li>
          <li className="flex items-center gap-2"><CreditCard size={16} aria-hidden />{copy.cards}</li>
          <li className="flex items-center gap-2"><RotateCcw size={15} aria-hidden />{copy.credits}</li>
        </ul>
      </div>
      <div className="waffo-methods">
        <div className="flex gap-2">
          <span className="font-black italic text-[#192479]">{copy.visa}</span>
          <span>
            <svg width="27" height="18" viewBox="0 0 27 18" role="img" aria-label={copy.mastercard}>
              <circle cx="8.5" cy="9" r="8.5" fill="#eb001b" />
              <circle cx="18.5" cy="9" r="8.5" fill="#f79e1b" />
              <path d="M13.5 2.13a8.5 8.5 0 0 1 0 13.74 8.5 8.5 0 0 1 0-13.74" fill="#ff5f00" />
            </svg>
          </span>
          <span>{copy.applePay}</span>
          <span>{copy.googlePay}</span>
        </div>
        <p className="mt-2 text-xs text-muted">{copy.availability}</p>
      </div>
    </aside>
  )
}

export function Pricing({ headingLevel = 3, sharedBenefits = false }: { headingLevel?: 2 | 3; sharedBenefits?: boolean } = {}) {
  const c = useContent()
  const p = c.pricing
  // 默认先展示一次性消费，订阅独立展示续费条款
  const [subscribe, setSubscribe] = useState(false)
  // 标题层级随所在页面适配：独立 /pricing 页顶层是 h1，分组用 h2、卡片用 h3；首页区块顶层是 h2，分组用 h3、卡片用 h4
  const GroupHeading = headingLevel === 2 ? 'h2' : 'h3'
  const CardHeading = sellingPlans.length ? (headingLevel === 2 ? 'h3' : 'h4') : GroupHeading
  const { buy, pending, error, checkoutPaused, paused, loading } = useCheckout()
  const { user, config } = useSession()
  // 跟随后台当前收款渠道，未加载或暂停收款时不承诺可用的支付方式。
  const provider = config?.paymentProvider
  // 未登录点购买：弹登录窗（不再整页跳 /sign-in），登录成功后自动继续买刚才选的套餐。
  // useCheckout 里未登录跳 /sign-in 的分支保留作兜底（弹窗路径覆盖了定价页这个入口）
  const [signInOpen, setSignInOpen] = useState(false)
  const [pendingPackage, setPendingPackage] = useState<string | null>(null)

  useEffect(() => {
    if (user && pendingPackage) {
      buy(pendingPackage)
      setPendingPackage(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, pendingPackage])

  function handleBuy(id: string) {
    if (!user) {
      setPendingPackage(id)
      setSignInOpen(true)
      return
    }
    buy(id)
  }

  function buyButton(id: string, primary: boolean, label: string) {
    return (
      <button
        type="button"
        onClick={() => handleBuy(id)}
        // 会话还在加载时 user 为空，此时点击会把已登录用户误送去登录页
        disabled={pending !== null || loading || paused}
        className={`${primary ? 'btn-primary' : 'btn-ghost'} mt-auto w-full`}
        data-testid={`buy-${id}`}
      >
        {paused ? (
          <span>{p.paused}</span>
        ) : pending === id ? (
          <>
            <Spinner /> <span>{p.buying}</span>
          </>
        ) : (
          <span>{label}</span>
        )}
      </button>
    )
  }

  // 按包数自适应列数；类名必须是完整字面量，Tailwind 才扫得到
  const packCount: number = site.packages.length
  const gridCols = packCount === 4 ? 'md:grid-cols-2 lg:grid-cols-4' : packCount === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3'

  return (
    <div className="pricing-cards space-y-6">
      {checkoutPaused ? (
        <p role="status" className="mx-auto max-w-2xl rounded-xl bg-amber-100 px-4 py-3 text-center text-sm text-amber-900 dark:bg-amber-900/40 dark:text-amber-200" data-testid="checkout-paused">
          {p.pausedNote}
        </p>
      ) : null}
      {sellingPlans.length ? (
        <>
          <div className="price-switch">
            <button type="button" disabled={loading} aria-pressed={!subscribe} onClick={() => setSubscribe(false)}>{p.packsTitle}</button>
            <button type="button" disabled={loading} aria-pressed={subscribe} onClick={() => setSubscribe(true)} data-testid="show-subscriptions">{p.plansTitle}</button>
          </div>
          <div hidden={!subscribe} className="space-y-6">
          <div className="mx-auto max-w-2xl text-center">
            <GroupHeading className="font-display text-2xl">{p.plansTitle}</GroupHeading>
            <p className="mt-2 text-sm text-muted">{p.plansBody}</p>
          </div>
          <div className="mx-auto grid max-w-3xl gap-5 md:grid-cols-2">
            {sellingPlans.map((plan) => (
              <PlanCard key={plan.id} plan={plan} headingTag={CardHeading} button={buyButton(plan.id, !!plan.highlight, p.subscribe)} />
            ))}
          </div>
          <p className="text-center text-xs text-muted">{p.renewalNote}</p>
          </div>
          <GroupHeading hidden={subscribe} className="sr-only">{p.packsTitle}</GroupHeading>
        </>
      ) : null}
      <div className={subscribe ? 'hidden' : `grid gap-5 ${gridCols}`}>
        {site.packages.map((pack) => {
          const info = p.packages[pack.id] ?? { name: pack.id, tagline: '' }
          const highlight = 'highlight' in pack && pack.highlight
          const anchor = anchorPrice(pack)
          const estimate = packageEstimate(pack.credits)
          const makes = estimate ? [] : packageMakes(pack.credits)
          return (
            <div
              key={pack.id}
              className="card relative flex flex-col p-6" data-highlight={!!highlight}
              data-testid={`package-${pack.id}`}
            >
              {highlight ? (
                <span className="absolute -top-3 left-6 rounded-full bg-ink px-3 py-1 text-xs font-semibold text-ink-fg">{p.popular}</span>
              ) : null}
              <CardHeading className="font-display text-2xl">{info.name}</CardHeading>
              <p className="mt-1 text-sm text-muted">{info.tagline}</p>
              <p className="mt-6 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="font-display text-4xl">{formatPrice(pack.priceCents, pack.currency)}</span>
                {anchor ? (
                  <>
                    <s className="text-lg text-muted" data-testid={`anchor-${pack.id}`}>
                      <span className="sr-only">{p.was} </span>
                      {formatPrice(anchor.cents, pack.currency)}
                    </s>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">{p.save(anchor.percentOff)}</span>
                  </>
                ) : null}
              </p>
              <p className="mt-1 text-sm font-semibold">{p.credits(pack.credits)}</p>
              <p className="text-xs text-muted" data-testid={`package-unit-price-${pack.id}`}>{p.perCredit(formatCreditPrice(pack.priceCents, pack.credits, pack.currency))}</p>
              {site.tool.outputKind === 'image' && TOOL_MODES.every((m) => m.billing.type === 'fixed') ? (
                <div className="pack-capacity mt-4 grid gap-1.5 text-sm" data-testid={`package-estimate-${pack.id}`}>
                  {TOOL_MODES.map((mode, index) => mode.billing.type === 'fixed' ? (
                    <div key={mode.id} className="flex justify-between gap-3">
                      <span>{index ? c.studio.or + ' ' : ''}{c.tool.modes[mode.id as keyof typeof c.tool.modes]?.name ?? mode.id}</span>
                      <strong>{p.imageCount(Math.floor(pack.credits / mode.billing.credits))}</strong>
                    </div>
                  ) : null)}
                </div>
              ) : estimate ? (
                <p className="text-xs text-muted" data-testid={`package-estimate-${pack.id}`}>
                  {p.estimate(estimate)}
                </p>
              ) : makes.length ? (
                <p className="text-xs text-muted">{p.makes(makes)}</p>
              ) : null}
              {!sharedBenefits ? <PackBenefits /> : null}
              {buyButton(pack.id, !!highlight, p.buy)}
            </div>
          )
        })}
      </div>
      {sharedBenefits && !subscribe ? <PackBenefits /> : null}
      <ErrorText code={error} />
      <p className="text-center text-xs text-muted">{p.note}</p>
      {!checkoutPaused && (provider === 'waffo' || provider === 'mock') ? <WaffoCheckout preview={provider === 'mock'} /> : null}

      {signInOpen && !user ? (
        <SignInModal
          redirect="/pricing"
          onClose={() => {
            setSignInOpen(false)
            setPendingPackage(null)
          }}
          title={c.signIn.title}
          body={c.signIn.body}
        />
      ) : null}
    </div>
  )
}

// 年付相对“同积分、同币种月付 × 12”省多少（百分比），没有可比的月付时不显示
function yearlySaving(plan: SubscriptionPlan) {
  if (plan.interval !== 'year') return null
  const monthly = site.plans.find((m) => m.interval === 'month' && m.credits === plan.credits && m.currency === plan.currency)
  if (!monthly) return null
  const percent = Math.round((1 - plan.priceCents / (monthly.priceCents * 12)) * 100)
  return percent > 0 ? percent : null
}

function PlanCard({ plan, headingTag: Heading = 'h3', button }: { plan: SubscriptionPlan; headingTag?: 'h2' | 'h3' | 'h4'; button: ReactNode }) {
  const p = useContent().pricing
  const info = p.plans[plan.id] ?? { name: plan.id, tagline: '' }
  const saving = yearlySaving(plan)
  return (
    <div className="card relative flex flex-col p-6" data-highlight={!!plan.highlight} data-testid={`plan-${plan.id}`}>
      {plan.highlight ? (
        <span className="absolute -top-3 left-6 rounded-full bg-ink px-3 py-1 text-xs font-semibold text-ink-fg">{p.popular}</span>
      ) : null}
      <Heading className="font-display text-2xl">{info.name}</Heading>
      <p className="mt-1 text-sm text-muted">{info.tagline}</p>
      <p className="mt-6 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="font-display text-4xl">{formatPrice(plan.priceCents, plan.currency)}</span>
        <span className="text-sm text-muted">{plan.interval === 'year' ? p.perYear : p.perMonth}</span>
        {saving ? (
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
            {p.save(saving)}
          </span>
        ) : null}
      </p>
      {plan.interval === 'year' ? (
        <p className="mt-1 text-xs text-muted">{p.yearlyMonthly(formatPrice(Math.round(plan.priceCents / 12), plan.currency))}</p>
      ) : null}
      <p className="mt-1 text-sm font-semibold">{p.monthlyCredits(plan.credits)}</p>
      <p className="text-xs text-muted" data-testid={`plan-unit-price-${plan.id}`}>{p.perCredit(formatCreditPrice(plan.priceCents, plan.credits * (plan.interval === 'year' ? 12 : 1), plan.currency))}</p>
      <ul className="my-6 space-y-2.5 text-sm">
        {p.planBullets.map((bullet) => (
          <li key={bullet} className="flex items-start gap-2">
            <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" /> <span>{bullet}</span>
          </li>
        ))}
      </ul>
      {button}
    </div>
  )
}
