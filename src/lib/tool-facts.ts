import type { BillingRule } from '#/config/site'

// 英文摘要与离线检查共享计费单位和进位规则，不将 20 秒舍入成 0 分钟。
export function describeDuration(seconds: number) {
  if (seconds % 60) return `${seconds} second${seconds === 1 ? '' : 's'}`
  return `${seconds / 60} minute${seconds === 60 ? '' : 's'}`
}

// 每分钟收费按已开始的分钟计，最低按一个单位或配置的最低费用计算。
export function describeBilling(rule: BillingRule) {
  const credits = (n: number) => `${n} credit${n === 1 ? '' : 's'}`
  if (rule.type === 'fixed') return `${credits(rule.credits)} per run`
  if (rule.type === 'per_minute') {
    const minimum = Math.max(rule.creditsPerMinute, rule.minCredits ?? 0)
    return `${credits(rule.creditsPerMinute)} per started minute, rounded up; minimum ${credits(minimum)}`
  }
  return rule.tiers.map((t) => `${t.id}: ${credits(t.credits)}`).join('; ')
}
