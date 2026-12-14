import { useEffect, useState } from 'react'
import { Gift } from 'lucide-react'
import { api, type LedgerEntry } from '#/lib/api'
import { useContent, useLocale } from '#/lib/i18n'
import { useSession } from '#/lib/session'

// 维护提示与全站公告：来自后台运营参数（/api/me 下发），只在浏览器端出现，不影响 SSR 和 SEO
export function SiteNotice() {
  const { config, user } = useSession()
  const c = useContent()
  const locale = useLocale()
  const notice = config?.notice
  const announcement = notice?.announcement[locale]
  // 以实际到账流水为准。注销后重注册或运营关闭赠送时不提示
  const [bonus, setBonus] = useState<{ owner: string; credits: number; balance: number }>()
  useEffect(() => {
    if (!user || Date.now() - Date.parse(user.createdAt) > 600_000) return
    const key = `welcome:${user.id}`
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    async function showReward(owner: string) {
      try {
        if (sessionStorage.getItem(key)) return
        const { entries, balance } = await api<{ entries: LedgerEntry[]; balance: number }>('/api/credits/ledger')
        const gift = entries.find((entry) => entry.reason === 'signup_bonus')
        if (stopped || !gift) return
        sessionStorage.setItem(key, '1')
        setBonus({ owner, credits: gift.delta, balance })
        timer = setTimeout(() => setBonus(undefined), 5000)
      } catch {
        // 读取奖励失败不阻塞工作台，余额仍以账户为准
      }
    }
    void showReward(user.id)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [user?.id])
  const showBonus = bonus && bonus.owner === user?.id
  if (!notice?.maintenance && !announcement && !showBonus) return null
  return (
    <div className="border-b border-line text-sm">
      {showBonus ? (
        <p role="status" className="flex items-center justify-center gap-2 bg-card p-3 font-semibold text-accent-text">
          <Gift size={18} /> {c.studio.reward(bonus.credits, bonus.balance)}
        </p>
      ) : null}
      {notice?.maintenance ? (
        <p role="status" data-testid="maintenance-notice" className="bg-amber-100 px-4 py-2 text-center text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
          {c.common.maintenance}
        </p>
      ) : null}
      {announcement ? (
        <p data-testid="site-announcement" className="bg-bg-soft px-4 py-2 text-center text-fg">
          {announcement}
        </p>
      ) : null}
    </div>
  )
}
