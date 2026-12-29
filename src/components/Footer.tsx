import { useRouterState } from '@tanstack/react-router'
import { PUBLIC_PATHS, site } from '#/config/site'
import { articleMenus, toolGroups } from '#/lib/catalog'
import { ASK_AI, askAiUrl } from '#/lib/ask-ai'
import { CONSENT_OPEN_EVENT, CONSENT_REQUIRED } from '#/lib/consent'
import { absoluteUrl, stripLocale, useContent, useLocale, useLocalePath } from '#/lib/i18n'
import { LanguageLinks } from './Nav'
import { LocalLink, BrandIcon } from './ui'

export function Footer() {
  const c = useContent()
  const lp = useLocalePath()
  // 产品列保留工作区和价格。空栏目不显示，完整列表从每列末尾进入。
  const free = toolGroups(c, useLocale()).find((group) => group.free)
  const menus = articleMenus(c)
  const columns = [
    ...(free ? [{ title: free.title, links: free.links.slice(0, 3), href: lp('/free-tools'), all: c.catalog.allFree }] : []),
    ...menus,
  ]
  return (
    <footer className="site-footer bg-footer text-footer-fg">
      <div className="container-page footer-menu">
        <div className="space-y-4">
          <div className="flex items-center gap-2.5"><BrandIcon /><span className="brand-name">{site.brandName}</span></div>
          <p className="max-w-xs leading-relaxed text-footer-fg/80">{c.footer.statement}</p>
          <LanguageLinks />
        </div>
        <div className="footer-column">
          <h2>{c.catalog.product}</h2>
          <a href={lp('/') + '#create'}>{c.studio.workspace}</a>
          <LocalLink to="/tools">{c.catalog.allTools}</LocalLink>
          <a href={lp('/') + '#examples'}>{c.nav.examples}</a>
          <LocalLink to="/pricing">{c.nav.pricing}</LocalLink>
        </div>
        {columns.map((column) => (
          <div className="footer-column" key={column.href}>
            <h2>{column.title}</h2>
            {column.links.map((item) => <a key={item.href} href={item.href}>{item.label}</a>)}
            <a href={column.href}>{column.all} →</a>
          </div>
        ))}
        <div className="footer-column footer-column-legal">
          <h2>{c.footer.legal}</h2>
          <LocalLink to="/privacy-policy">{c.footer.privacy}</LocalLink>
          <LocalLink to="/terms-of-service">{c.footer.terms}</LocalLink>
          <LocalLink to="/refund-policy">{c.footer.refund}</LocalLink>
          <LocalLink to="/report">{c.footer.report}</LocalLink>
          {site.aiMetadata.enabled ? <LocalLink to="/verify">{c.footer.verify}</LocalLink> : null}
          {CONSENT_REQUIRED ? <button type="button" onClick={() => window.dispatchEvent(new Event(CONSENT_OPEN_EVENT))}>{c.consent.settings}</button> : null}
          <a href={`mailto:${site.supportEmail}`}>{site.supportEmail}</a>
        </div>
      </div>
      <AskAi />
      <div className="border-t border-line">
        <div className="container-page flex flex-wrap items-center gap-x-5 gap-y-3 py-6 footer-legal text-xs text-footer-fg/75">
          <span className="mr-auto">{c.footer.rights}</span>
          <a href={`mailto:${site.supportEmail}`}>{site.supportEmail}</a>
        </div>
      </div>
    </footer>
  )
}

// “问问 AI”：llms.txt 给 agent 读，几个按钮带预填提问打开各家 AI，看它们怎么介绍本站
function AskAi() {
  const c = useContent()
  // 仅传入当前语言的公开路径，账户、分享和支付页面回退到首页，不传查询参数。
  const lp = useLocalePath()
  const path = useRouterState({ select: (s) => stripLocale(s.location.pathname) })
  const prompt = c.footer.askAiPrompt(absoluteUrl(lp(PUBLIC_PATHS.includes(path) ? path : '/')), absoluteUrl('/llms.txt'))
  return (
    <div className="border-t border-line">
      <div className="container-page flex flex-col gap-4 py-8 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5 text-sm">
          <a href="/llms.txt" className="font-mono text-xs tracking-wide text-footer-fg/60 uppercase hover:text-footer-fg">
            {c.footer.agentDocs} · llms.txt
          </a>
          <p className="text-footer-fg/80">{c.footer.askAi}</p>
        </div>
        <ul className="flex gap-2" data-testid="ask-ai">
          {ASK_AI.map((ai) => (
            <li key={ai.id}>
              <a
                href={askAiUrl(ai, prompt)}
                target="_blank"
                rel="noopener nofollow"
                aria-label={c.footer.askAiLabel(ai.name)}
                title={c.footer.askAiLabel(ai.name)}
                className="grid size-9 place-items-center rounded-lg border border-white/15 text-footer-fg transition hover:border-white/40 hover:bg-white/5"
              >
                <svg viewBox="0 0 24 24" aria-hidden className="size-4" fill={ai.color}>
                  <path d={ai.path} fillRule={'evenOdd' in ai ? 'evenodd' : undefined} />
                </svg>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
