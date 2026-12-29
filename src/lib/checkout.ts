import { useEffect, useState } from 'react'
import { site } from '#/config/site'
import { api, errorCode } from '#/lib/api'
import { track } from '#/lib/attribution'
import { useLocale } from '#/lib/i18n'
import { useSession } from '#/lib/session'

// 价格页和生成器共用的下单逻辑：未登录直接弹登录窗（登录后自动继续下单），已登录 POST /api/checkout 后跳收银台
export function useCheckout() {
  const locale = useLocale()
  const { user, config, loading, openSignIn, signInRequest } = useSession()
  const [pending, setPending] = useState<string | null>(null)
  const [pendingPackage, setPendingPackage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // 从收银台按返回键回来时页面走 bfcache 恢复，pending 会被原样还原导致按钮一直 disabled；
  // 成功路径靠跳转离开页面清不掉它，只能在 pageshow(persisted) 时重置
  useEffect(() => {
    const onPageshow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setPending(null)
        setError(null)
      }
    }
    window.addEventListener('pageshow', onPageshow)
    return () => window.removeEventListener('pageshow', onPageshow)
  }, [])

  // 登录弹窗里完成登录后，自动继续刚才点击的套餐下单
  useEffect(() => {
    if (user && pendingPackage) {
      const next = pendingPackage
      setPendingPackage(null)
      void buy(next)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, pendingPackage])

  // 用户主动关闭登录弹窗且仍未登录时，清掉待下单套餐，避免之后在其他地方登录时意外跳转收银台
  useEffect(() => {
    if (!user && pendingPackage && !signInRequest) {
      setPendingPackage(null)
    }
  }, [user, pendingPackage, signInRequest])

  // 后台暂停收款时所有人都看到说明；按钮只对管理员保持可点，便于验证
  const checkoutPaused = !!config?.notice.checkoutPaused
  const paused = checkoutPaused && user?.role !== 'admin'

  async function buy(packageId: string) {
    if (!user) {
      setPendingPackage(packageId)
      openSignIn()
      return
    }
    setError(null)
    setPending(packageId)
    const pack = site.packages.find((p) => p.id === packageId) ?? site.plans.find((p) => p.id === packageId)
    if (pack) {
      track('begin_checkout', {
        value: pack.priceCents / 100,
        currency: pack.currency,
        items: [{ item_id: pack.id, item_name: pack.id, quantity: 1 }],
      })
    }
    try {
      const data = await api<{ orderId: string; url: string }>('/api/checkout', { json: { packageId, locale } })
      location.href = data.url
    } catch (err) {
      setError(errorCode(err))
      setPending(null)
    }
  }

  return { buy, pending, error, checkoutPaused, paused, loading }
}
