import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, errorCode, type ClientConfig, type PublicUser } from './api'
import { CONSENT_REQUIRED } from './consent'
import { captureAttribution, track } from './attribution'
import { clearDraft } from './photo-draft'

export type SignInModalOptions = {
  redirect?: string
  initialError?: string
  title?: string
  body?: string
  onBeforeGoogle?: () => Promise<void> | void
}

export type SignInRequest = SignInModalOptions & {
  redirect: string
}

type SessionState = {
  user: PublicUser | null
  config: ClientConfig | null
  loading: boolean
  refresh: () => Promise<void>
  signOut: () => Promise<void>
  signInRequest: SignInRequest | null
  openSignIn: (options?: SignInModalOptions) => void
  closeSignIn: () => void
}

const SessionContext = createContext<SessionState | null>(null)

// 会话只在浏览器端加载（/api/me），SSR 输出未登录态，保证页面可缓存、SEO 稳定
export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null)
  const [config, setConfig] = useState<ClientConfig | null>(null)
  // 已打开站内弹窗后，本次页面访问不再重复提示 Google 一键登录。
  const [oneTapDismissed, setOneTapDismissed] = useState(false)
  const [oneTapNonce, setOneTapNonce] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [signInRequest, setSignInRequest] = useState<SignInRequest | null>(null)

  const openSignIn = useCallback((options: SignInModalOptions = {}) => {
    const fallback = typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}${window.location.hash}` : '/'
    setOneTapDismissed(true)
    setSignInRequest({ ...options, redirect: options.redirect || fallback })
  }, [])

  const closeSignIn = useCallback(() => {
    setSignInRequest(null)
  }, [])

  const refresh = useCallback(async () => {
    try {
      const data = await api<{ user: PublicUser | null; config: ClientConfig; oneTapNonce?: string | null }>('/api/me')
      setUser(data.user)
      setConfig(data.config)
      setOneTapNonce(data.oneTapNonce ?? null)
    } catch (error) {
      console.error('session load failed', error)
    } finally {
      setLoading(false)
    }
  }, [])

  const signOut = useCallback(async () => {
    await api('/api/auth/logout', { method: 'POST', json: {} })
    setUser(null)
    setOneTapNonce(null)
    // 共用电脑：退出登录时一并清掉还没用的照片草稿（photo-draft.ts）
    await clearDraft()
  }, [])

  useEffect(() => {
    // Google 授权失败时只提示一次，去掉错误标记，保留原页面参数和锚点。
    const failure = location.hash.match(/[#&]signInError=([a-zA-Z0-9_]+)$/)
    if (failure) {
      history.replaceState(history.state, '', location.href.slice(0, -failure[0].length))
      openSignIn({ initialError: failure[1] })
    }
    captureAttribution(CONSENT_REQUIRED)
    void refresh()
  }, [refresh, openSignIn])

  // 新账号（创建 10 分钟内）首次出现时上报 GA4 sign_up；OAuth 跳转和 dev 登录都会走到这里
  useEffect(() => {
    if (!user || Date.now() - Date.parse(user.createdAt) > 10 * 60_000) return
    try {
      if (localStorage.getItem(`signup:${user.id}`)) return
      localStorage.setItem(`signup:${user.id}`, '1')
    } catch {
      return
    }
    // 邮箱验证码登录会在 sessionStorage 里记下方式；其余按配置判断 Google 或本地开发登录
    let method: string | null = null
    try {
      method = sessionStorage.getItem('sign_in_method')
      sessionStorage.removeItem('sign_in_method')
    } catch {
      method = null
    }
    track('sign_up', { method: method ?? (config?.googleClientId ? 'google' : 'dev') })
  }, [user, config])

  useEffect(() => {
    if (user) setSignInRequest(null)
  }, [user])

  const value = useMemo(
    () => ({ user, config, loading, refresh, signOut, signInRequest, openSignIn, closeSignIn }),
    [user, config, loading, refresh, signOut, signInRequest, openSignIn, closeSignIn],
  )
  return (
    <SessionContext.Provider value={value}>
      {children}
      {!loading && !user && !oneTapDismissed && config?.googleClientId ? <GoogleOneTap clientId={config.googleClientId} initialNonce={oneTapNonce} onSignedIn={refresh} /> : null}
    </SessionContext.Provider>
  )
}

export function useSession() {
  const value = useContext(SessionContext)
  if (!value) throw new Error('useSession must be used inside SessionProvider')
  return value
}

type GoogleId = {
  accounts: {
    id: {
      initialize: (options: Record<string, unknown>) => void
      prompt: () => void
      cancel: () => void
    }
  }
}

function GoogleOneTap({ clientId, initialNonce, onSignedIn }: { clientId: string; initialNonce: string | null; onSignedIn: () => Promise<void> }) {
  // 一键登录遇到账号冲突时在当前页提示。
  const { openSignIn } = useSession()
  const initialNonceRef = useRef(initialNonce)
  useEffect(() => {
    if (location.pathname.startsWith('/admin')) return
    let cancelled = false
    let nonce: Promise<string | null> | null = null
    const start = async () => {
      const google = (window as unknown as { google?: GoogleId }).google
      if (cancelled || !google) return
      // 服务端签发的 nonce 同时存在 cookie 里，提交 credential 时核对，防止截获的 id_token 被重放
      const value = await nonce
      if (cancelled || !value) return
      google.accounts.id.initialize({
        client_id: clientId,
        nonce: value,
        auto_select: false,
        cancel_on_tap_outside: true,
        itp_support: true,
        use_fedcm_for_prompt: true,
        callback: async ({ credential }: { credential: string }) => {
          try {
            await api('/api/auth/google/one-tap', { json: { credential } })
            await onSignedIn()
          } catch (error) {
            const code = errorCode(error)
            // 账号问题要让用户看到原因（例如这个邮箱已绑定另一个 Google 账号），其余失败只记日志
            if (code.startsWith('account_')) openSignIn({ initialError: code })
            else console.error('one tap failed', error)
          }
        },
      })
      google.accounts.id.prompt()
    }
    // 优先使用 /api/me 随会话下发的 One Tap nonce，减少一次冷启动网络请求；退出登录后等场景回退单独拉取
    const preissued = initialNonceRef.current
    initialNonceRef.current = null
    nonce = preissued
      ? Promise.resolve(preissued)
      : api<{ nonce: string }>('/api/auth/google/nonce')
          .then((data) => data.nonce)
          .catch((error) => {
            console.error('one tap nonce failed', error)
            return null
          })
    const existing = document.querySelector<HTMLScriptElement>('script[data-gsi]')
    if (existing) {
      void start()
    } else {
      const script = document.createElement('script')
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true
      script.dataset.gsi = '1'
      script.onload = () => void start()
      document.head.appendChild(script)
    }
    return () => {
      cancelled = true
      ;(window as unknown as { google?: GoogleId }).google?.accounts.id.cancel()
    }
  }, [clientId, onSignedIn, openSignIn])
  return null
}
