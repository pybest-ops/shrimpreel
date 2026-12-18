import { useHydrated, useRouterState } from '@tanstack/react-router'
import { CircleCheck, MessageCircle, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { api, errorCode } from '#/lib/api'
import { useContent } from '#/lib/i18n'
import { useSession } from '#/lib/session'
import { useDialogFocus } from '#/lib/use-dialog-focus'
import { Turnstile } from './Turnstile'
import { ErrorText, Spinner } from './ui'

const TYPES = ['idea', 'bug', 'praise', 'other'] as const
type FeedbackType = (typeof TYPES)[number]
const MAX_MESSAGE = 2000
const DRAFT_KEY = 'ship-site.feedback_draft'

type FeedbackDraft = {
  type: FeedbackType
  message: string
  email: string
}

const EMPTY_DRAFT: FeedbackDraft = { type: 'idea', message: '', email: '' }

function readDraft(): FeedbackDraft {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY)
    if (!raw) return EMPTY_DRAFT
    const parsed = JSON.parse(raw) as Partial<FeedbackDraft>
    const type = TYPES.includes(parsed.type as FeedbackType) ? (parsed.type as FeedbackType) : 'idea'
    const message = typeof parsed.message === 'string' ? parsed.message.slice(0, MAX_MESSAGE) : ''
    const email = typeof parsed.email === 'string' ? parsed.email.slice(0, 200) : ''
    return { type, message, email }
  } catch {
    return EMPTY_DRAFT
  }
}

function writeDraft(draft: FeedbackDraft) {
  try {
    if (draft.type === 'idea' && !draft.message && !draft.email) {
      sessionStorage.removeItem(DRAFT_KEY)
    } else {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
    }
  } catch {
    // 无痕模式或受限存储下仅保留内存草稿
  }
}

// 右下角“反馈”浮窗，挂在语言布局里，每个公开页面都有；提交到 POST /api/feedback。
// 同页面与会话内暂存未发送草稿（按 Esc 或点遮罩关闭不丢内容），仅在用户主动点“放弃草稿”或提交成功后清空。
// 只在水合后渲染，避免点了没反应的按钮
export function FeedbackWidget() {
  const t = useContent().feedback
  const hydrated = useHydrated()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<FeedbackDraft>(EMPTY_DRAFT)
  const loadedRef = useRef(false)

  useEffect(() => {
    if (!hydrated || loadedRef.current) return
    loadedRef.current = true
    setDraft(readDraft())
  }, [hydrated])

  function updateDraft(patch: Partial<FeedbackDraft>) {
    setDraft((prev) => {
      const next = { ...prev, ...patch }
      writeDraft(next)
      return next
    })
  }

  function clearDraft() {
    setDraft(EMPTY_DRAFT)
    writeDraft(EMPTY_DRAFT)
  }

  if (!hydrated) return null
  const hasDraft = draft.message.trim().length > 0 || draft.type !== 'idea'
  return (
    <>
      <button
        type="button"
        data-testid="feedback-button"
        aria-label={hasDraft ? `${t.button} (${t.draftSaved})` : t.button}
        title={t.button}
        onClick={() => setOpen(true)}
        className="fixed right-5 bottom-5 z-30 inline-flex items-center justify-center gap-2 rounded-full bg-ink px-5 py-3 text-sm font-semibold text-ink-fg shadow-lg transition hover:scale-105 max-sm:right-3 max-sm:bottom-3 max-sm:size-11 max-sm:gap-0 max-sm:p-0"
      >
        <span className="relative">
          <MessageCircle className="size-5 shrink-0" aria-hidden />
          {hasDraft ? (
            <span
              data-testid="feedback-draft-dot"
              aria-hidden
              className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-accent ring-2 ring-ink"
            />
          ) : null}
        </span>
        <span className="max-[901px]:hidden">{t.desktopButton}</span>
        <span className="max-sm:sr-only min-[901px]:hidden">{t.button}</span>
      </button>
      {open ? (
        <FeedbackDialog
          draft={draft}
          hasDraft={hasDraft}
          onUpdateDraft={updateDraft}
          onDiscardDraft={clearDraft}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  )
}

function FeedbackDialog({
  draft,
  hasDraft,
  onUpdateDraft,
  onDiscardDraft,
  onClose,
}: {
  draft: FeedbackDraft
  hasDraft: boolean
  onUpdateDraft: (patch: Partial<FeedbackDraft>) => void
  onDiscardDraft: () => void
  onClose: () => void
}) {
  const t = useContent().feedback
  const { user, config } = useSession()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const search = useRouterState({ select: (s) => s.location.searchStr })
  const { type, message } = draft
  const email = draft.email || user?.email || ''
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const siteKey = config?.turnstileSiteKey ?? null
  const dialogRef = useRef<HTMLDivElement>(null)

  useDialogFocus(dialogRef, true)

  // Esc 关闭、打开期间禁止背景滚动，关闭时恢复
  useEffect(() => {
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (state === 'sending') return
    setError(null)
    setState('sending')
    try {
      await api('/api/feedback', { json: { type, message, email, page: `${pathname}${search}`, turnstileToken: token } })
      onDiscardDraft()
      setState('sent')
    } catch (err) {
      setError(errorCode(err))
      setState('idle')
      setResetKey((n) => n + 1)
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 sm:items-center sm:p-4" onClick={onClose} data-testid="feedback-dialog">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="feedback-title"
        tabIndex={-1}
        className="card relative flex max-h-[calc(100dvh-1.5rem)] w-full max-w-xl flex-col overflow-hidden p-0 outline-none sm:max-h-[calc(100dvh-2rem)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line/60 px-5 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <p className="eyebrow text-muted">{t.eyebrow}</p>
            {state === 'sent' ? null : (
              <h2 id="feedback-title" className="mt-0.5 font-display text-xl sm:text-2xl">
                {t.title}
              </h2>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            data-testid="feedback-close"
            className="grid size-11 -mt-1.5 -mr-2 shrink-0 place-items-center rounded-full text-muted hover:bg-bg-soft hover:text-fg"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5" data-testid="feedback-body">
          {state === 'sent' ? (
            <div className="py-4 text-center" data-testid="feedback-sent">
              <CircleCheck className="mx-auto size-10 text-emerald-600" />
              <h2 id="feedback-title" className="mt-4 font-display text-2xl">
                {t.sentTitle}
              </h2>
              <p className="mt-2 text-sm text-muted">{t.sentBody}</p>
              <button type="button" className="btn-primary mt-6 w-full" onClick={onClose}>
                {t.done}
              </button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4 sm:space-y-5">
              <p className="text-sm text-muted">{t.body}</p>
              <fieldset>
                <legend className="sr-only">{t.typeLegend}</legend>
                <div className="grid grid-cols-4 gap-2 max-sm:grid-cols-2">
                  {TYPES.map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={type === value}
                      data-testid={`feedback-type-${value}`}
                      onClick={() => onUpdateDraft({ type: value })}
                      className={`min-h-11 rounded-(--field-radius) border px-2 py-2.5 text-sm font-semibold transition ${type === value ? 'border-fg bg-bg-soft text-fg' : 'border-line bg-card text-muted hover:border-fg'}`}
                    >
                      {t.types[value]}
                    </button>
                  ))}
                </div>
              </fieldset>
              <label className="block space-y-1.5 text-sm font-medium">
                <span>{t.message}</span>
                <textarea
                  className="input min-h-28 text-base sm:min-h-32 sm:text-sm"
                  data-testid="feedback-message"
                  required
                  minLength={3}
                  maxLength={MAX_MESSAGE}
                  value={message}
                  placeholder={t.placeholder}
                  onChange={(e) => onUpdateDraft({ message: e.target.value })}
                />
                <span className="flex items-center justify-between text-xs font-normal text-muted tabular-nums">
                  <span>
                    {hasDraft ? (
                      <button
                        type="button"
                        onClick={onDiscardDraft}
                        data-testid="feedback-discard"
                        className="inline-flex items-center gap-1 font-medium text-muted transition hover:text-fg"
                      >
                        <Trash2 className="size-3.5" aria-hidden /> {t.discardDraft}
                      </button>
                    ) : null}
                  </span>
                  <span>
                    {message.length}/{MAX_MESSAGE}
                  </span>
                </span>
              </label>
              <label className="block space-y-1.5 text-sm font-medium">
                <span>
                  {t.email} <span className="font-normal text-muted">{t.optional}</span>
                </span>
                <input
                  className="input text-base sm:text-sm"
                  type="text"
                  maxLength={200}
                  autoComplete="email"
                  value={email}
                  placeholder={t.emailPlaceholder}
                  onChange={(e) => onUpdateDraft({ email: e.target.value })}
                />
              </label>
              {siteKey ? <Turnstile siteKey={siteKey} onToken={setToken} resetKey={resetKey} /> : null}
              <ErrorText code={error} />
              <button type="submit" className="btn-primary w-full" data-testid="feedback-send" disabled={state === 'sending' || message.trim().length < 3 || Boolean(siteKey && !token)}>
                {state === 'sending' ? <Spinner /> : null} {t.send}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
