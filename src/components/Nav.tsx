import { useNavigate, useRouterState } from '@tanstack/react-router'
import { ArrowRight, AudioLines, BookOpen, BriefcaseBusiness, ChevronDown, Columns2, CreditCard, Expand, FileText, FolderOpen, Gift, Images, Languages, LayoutGrid, LogIn, LogOut, Menu, Moon, Settings, Shield, Sparkles, Sun, Tag, Video, Wrench, X, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode, type MouseEvent as ReactMouseEvent } from 'react'
import { LOCALE_META, LOCALES, TOOLS, FREE_TOOLS, findToolMode, isEnglishOnlyPath, site } from '#/config/site'
import { htmlLang, switchLocalePath, useContent, useLocale, useLocalePath } from '#/lib/i18n'
import { articleMenus, toolGroups } from '#/lib/catalog'
import { useSession } from '#/lib/session'
import { LocalLink, Logo } from './ui'

// 仅宽屏鼠标使用悬停。混合设备上的触摸操作仍按点击处理。
function usesHover(pointerType: unknown) {
  return pointerType === 'mouse' && window.matchMedia('(min-width: 64rem)').matches
}

export function Nav() {
  const c = useContent()
  const lp = useLocalePath()
  // 工具链接沿用当前语言。
  const locale = useLocale()
  // 桌面和手机共用一份菜单。展开新栏目时收起上一个。
  const [open, setOpen] = useState(false)
  const [panel, setPanel] = useState('')
  const menu = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  // 鼠标斜向移入浮层时，允许短暂离开按钮的边界。
  const leaveTimer = useRef<number | undefined>(undefined)
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const close = useCallback(() => { window.clearTimeout(leaveTimer.current); setOpen(false); setPanel('') }, [])
  useEffect(close, [pathname, close])
  useEffect(() => {
    if (!open && !panel) return
    // 鼠标点到其他区域、键盘移出菜单时关闭。
    const outside = (event: Event) => {
      if (!menu.current?.contains(event.target as Node) && !toggle.current?.contains(event.target as Node)) close()
    }
    // 悬停展开时焦点可能仍在正文，Escape 也要能关闭，不抢走正文焦点。
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (panel) {
        if (menu.current?.contains(document.activeElement)) {
          menu.current.querySelector<HTMLButtonElement>('button[aria-expanded=true]')?.focus()
        }
        setPanel('')
      } else { close(); toggle.current?.focus() }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      window.clearTimeout(leaveTimer.current)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open, panel, close])

  // 有独立场景或对比栏目时，示例入口收进工具下拉框。
  const groups = toolGroups(c, locale)
  const sections = articleMenus(c)
  const guides = sections.find((item) => item.key === 'guides')
  const topics = sections.filter((item) => item.key !== 'guides')
  const workspace = lp('/') + '#create'
  const examples = lp('/') + '#examples'
  // 工具子菜单沿用工作台的模式图标。
  const toolIcon = (id: string) => {
    if (site.tool.outputKind === 'video') return Video
    if (site.tool.outputKind === 'audio') return AudioLines
    return findToolMode(id)?.icon === 'expand' ? Expand : Sparkles
  }
  // 一级入口和下拉链接都必须提供图标。
  const link = (href: string, label: string, Icon: LucideIcon) => (
    <a key={href} href={href} aria-current={pathname === href ? 'page' : undefined}>
      <Icon size={16} aria-hidden />{label}
    </a>
  )
  // 桌面鼠标悬停展开。触屏、折叠菜单和键盘仍可主动切换。
  const dropdown = (key: string, label: string, Icon: LucideIcon, content: ReactNode) => (
    <div key={key} className="relative"
      onPointerEnter={(event) => {
        if (!usesHover(event.pointerType)) return
        window.clearTimeout(leaveTimer.current)
        setPanel(key)
      }}
      onPointerLeave={(event) => {
        if (!usesHover(event.pointerType) || panel !== key) return
        leaveTimer.current = window.setTimeout(() => setPanel(''), 150)
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget) && panel === key) setPanel('')
      }}>
      <button type="button" aria-expanded={panel === key} aria-controls={'menu-' + key}
        onClick={(event) => {
          // 较旧浏览器的 click 事件不提供 pointerType。
          const pointer = 'pointerType' in event.nativeEvent ? event.nativeEvent.pointerType : window.matchMedia('(hover: hover)').matches ? 'mouse' : 'touch'
          if (event.detail && usesHover(pointer)) return
          setPanel(panel === key ? '' : key)
        }}>
        <Icon size={16} aria-hidden />{label}<ChevronDown size={14} aria-hidden />
      </button>
      <div className="nav-panel" id={'menu-' + key} hidden={panel !== key}>{content}</div>
    </div>
  )

  return (
    <header className="site-header sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur">
      <nav className="container-page flex h-16 items-center justify-between gap-4">
        <Logo />
        <div ref={menu} className={`site-menu ${open ? 'flex' : 'hidden'} lg:flex`}
          onClick={(event) => { if ((event.target as Element).closest('a')) close() }}>
          {TOOLS.length === 1 ? link(workspace, c.studio.workspace, LayoutGrid) : dropdown('tools', c.catalog.tools, LayoutGrid, <>
            <div className={groups.length === 2 ? 'nav-tools lg:grid lg:grid-cols-2' : ''}>
              {groups.map((group) => (
                <div className="nav-group" key={group.title}>
                  {groups.length > 1 ? <p>{group.title}</p> : null}
                  {group.links.slice(0, 4).map((item) => link(item.href, item.label, toolIcon(item.id)))}
                </div>
              ))}
            </div>
            <div className="nav-more">{link(lp('/tools'), c.catalog.allTools, Wrench)}{link(workspace, c.studio.workspace, LayoutGrid)}{topics.length ? link(examples, c.nav.examples, Images) : null}</div>
          </>)}
          {FREE_TOOLS.length ? link(lp('/free-tools'), c.catalog.freeTools, Gift) : null}
          {!topics.length || TOOLS.length === 1 ? link(examples, c.nav.examples, Images) : null}
          {topics.map((item) => dropdown(item.key, item.title, item.key === 'compare' ? Columns2 : BriefcaseBusiness, <>
            {item.links.map((entry) => link(entry.href, entry.label, item.key === 'compare' ? Columns2 : FileText))}
            <div className="nav-more">{link(item.href, item.all, ArrowRight)}</div>
          </>))}
          {guides ? link(guides.href, guides.title, BookOpen) : null}
          {link(lp('/pricing'), c.nav.pricing, Tag)}
          <div className="mt-2 border-t border-line pt-2 empty:hidden lg:hidden"><LanguageLinks inHeader /></div>
        </div>
        <div className="flex items-center gap-1.5">
          <LanguageSwitcher />
          <ThemeToggle />
          <AccountButton />
          <button
            type="button"
            className="grid size-11 place-items-center rounded-full hover:bg-bg-soft lg:hidden"
            ref={toggle}
            aria-label={c.nav.menu}
            aria-expanded={open}
            data-testid="mobile-nav-toggle"
            onClick={() => open ? close() : setOpen(true)}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </nav>
    </header>
  )
}

function AccountButton() {
  const c = useContent()
  const lp = useLocalePath()
  const { user, loading, signOut, openSignIn } = useSession()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  if (loading) return <span className="inline-block h-9 w-20" aria-hidden />
  if (!user) {
    return (
      <button
        type="button"
        onClick={() => openSignIn()}
        className="btn-ghost ml-2 px-5 py-2"
        data-testid="nav-sign-in"
      >
        <LogIn size={16} aria-hidden />{c.nav.signIn}
      </button>
    )
  }
  const initial = (user.name ?? user.email).slice(0, 1).toUpperCase()
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="nav-account flex items-center justify-center gap-2 rounded-full text-sm max-lg:size-11 lg:border lg:border-line lg:bg-card lg:py-1 lg:pr-3 lg:pl-1"
        aria-label={`${c.dashboard.title} · ${c.nav.credits(user.credits)}`}
        aria-expanded={open}
        data-testid="account-menu"
      >
        {user.avatarUrl ? (
          <img src={user.avatarUrl} alt="" className="size-8 rounded-full lg:size-7" referrerPolicy="no-referrer" />
        ) : (
          <span className="grid size-8 place-items-center rounded-full bg-ink text-xs font-semibold text-ink-fg lg:size-7">{initial}</span>
        )}
        <span className="hidden font-medium lg:inline" data-testid="nav-credits">
          {c.nav.credits(user.credits)}
        </span>
        <ChevronDown className="hidden size-4 text-muted lg:block" />
      </button>
      {open ? (
        <div className="card absolute right-0 z-50 mt-2 w-56 overflow-hidden p-1.5 shadow-lg">
          <p className="truncate px-3 py-2 text-xs text-muted">{user.email}</p>
          {/* 手机顶栏只显示头像，完整余额放在账户信息下方。 */}
          <p className="nav-balance mb-1 border-b border-line px-3 pb-3 text-sm font-semibold lg:hidden">{c.generator.balance(user.credits)}</p>
          {[
            { to: '/dashboard', label: c.nav.dashboard, Icon: FolderOpen },
            { to: '/dashboard/billing', label: c.nav.billing, Icon: CreditCard },
            { to: '/dashboard/settings', label: c.nav.settings, Icon: Settings },
          ].map((item) => (
            <LocalLink key={item.to} to={item.to} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-bg-soft" onClick={() => setOpen(false)}>
              <item.Icon size={16} aria-hidden />{item.label}
            </LocalLink>
          ))}
          {user.role === 'admin' ? (
            <a href="/admin" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-bg-soft">
              <Shield size={16} aria-hidden />{c.nav.admin}
            </a>
          ) : null}
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-bg-soft"
            onClick={async () => {
              setOpen(false)
              await signOut()
              await navigate({ href: lp('/') })
            }}
          >
            <LogOut className="size-4" /> {c.nav.signOut}
          </button>
        </div>
      ) : null}
    </div>
  )
}

export function ThemeToggle() {
  const c = useContent()
  const [theme, setTheme] = useState<'light' | 'dark' | null>(null)
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')
  }, [])
  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    localStorage.setItem('theme', next)
    setTheme(next)
  }
  return (
    <button type="button" onClick={toggle} aria-label={c.nav.toggleTheme} className="grid size-11 place-items-center rounded-full hover:bg-bg-soft sm:size-9">
      {theme === 'dark' ? <Moon className="size-4.5" /> : <Sun className="size-4.5" />}
    </button>
  )
}

// 各语言版本的同一页面：普通 <a href hreflang>（整页跳转，爬虫可跟随），hreflang 与 head 里的 alternate 一致。
// hash 只在浏览器里有，点击时再拼上，避免 SSR 与水合的 href 不一致
export function useLocaleLinks() {
  const current = useLocale()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const search = useRouterState({ select: (s) => s.location.searchStr })
  if (isEnglishOnlyPath(pathname)) return []
  return LOCALES.map((locale) => ({
    locale,
    current: locale === current,
    href: switchLocalePath(pathname, locale) + (search ?? ''),
    tag: htmlLang(locale),
    name: LOCALE_META[locale].name,
  }))
}

function withHash(event: ReactMouseEvent<HTMLAnchorElement>) {
  if (location.hash) event.currentTarget.href = event.currentTarget.href.split('#')[0] + location.hash
}

export function LanguageSwitcher() {
  const c = useContent()
  const links = useLocaleLinks()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (event: Event) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('focusin', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('focusin', close)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  if (!links.length) return null
  return (
    <div className="relative hidden lg:block" ref={ref}>
      <button
        type="button"
        aria-label={c.nav.language}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="grid size-9 place-items-center rounded-full hover:bg-bg-soft"
      >
        <Languages className="size-4.5" />
      </button>
      {open ? (
        <ul className="card absolute right-0 z-50 mt-2 w-40 p-1.5 shadow-lg">
          {links.map((link) => (
            <li key={link.locale}>
              <a
                href={link.href}
                hrefLang={link.locale}
                lang={link.tag}
                aria-current={link.current ? 'page' : undefined}
                onClick={withHash}
                className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-bg-soft ${link.current ? 'font-semibold' : ''}`}
              >
                <Languages size={16} aria-hidden />{link.name}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

// 页脚：始终渲染全部语言链接，SSR HTML 里就有，给爬虫和不用 JS 的访客
export function LanguageLinks({ inHeader = false }: { inHeader?: boolean }) {
  const c = useContent()
  const links = useLocaleLinks()
  if (!links.length) return null
  return (
    <nav aria-label={c.nav.language} className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      {!inHeader && <Languages className="size-4" aria-hidden />}
      {links.map((link) => (
        <a
          key={link.locale}
          href={link.href}
          hrefLang={link.locale}
          lang={link.tag}
          aria-current={link.current ? 'page' : undefined}
          onClick={withHash}
          className={inHeader ? 'gap-2' : link.current ? 'font-semibold text-footer-fg' : 'text-footer-fg/75 hover:text-footer-fg'}
        >
          {inHeader && <Languages size={16} aria-hidden />}{link.name}
        </a>
      ))}
    </nav>
  )
}
