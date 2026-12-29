import { X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useContent } from '#/lib/i18n'
import { useSession } from '#/lib/session'
import { useDialogFocus } from '#/lib/use-dialog-focus'
import { SignInPanel } from './SignInPanel'
import { BrandIcon } from './ui'

// 全站共用一个登录弹窗。生成器和后台可以指定各自的标题和说明。
export function SignInModal({
  redirect,
  initialError,
  onClose,
  onBeforeGoogle,
  title,
  body,
}: {
  redirect: string
  initialError?: string
  onClose: () => void
  onBeforeGoogle?: () => Promise<void> | void
  title?: string
  body?: string
}) {
  // 默认使用当前语言的通用登录文案。
  const { signIn, generator } = useContent()
  const { user } = useSession()
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (user) onClose()
  }, [user, onClose])

  useDialogFocus(dialogRef, true)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 sm:items-center sm:p-4" onClick={onClose} data-testid="sign-in-modal">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sign-in-modal-title"
        tabIndex={-1}
        className="card relative flex max-h-[calc(100dvh-1.5rem)] w-full max-w-md flex-col overflow-hidden p-0 outline-none sm:max-h-[calc(100dvh-2rem)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line/60 px-5 py-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandIcon className="size-8 shrink-0 text-xs" />
            <h2 id="sign-in-modal-title" className="truncate font-display text-lg sm:text-xl">
              {title ?? signIn.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={generator.close}
            data-testid="sign-in-modal-close"
            className="grid size-11 -mr-2 shrink-0 place-items-center rounded-full text-muted hover:bg-bg-soft hover:text-fg"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 text-center sm:px-7 sm:py-6">
          <p className="text-sm text-muted">{body ?? signIn.body}</p>
          <SignInPanel redirect={redirect} initialError={initialError} onBeforeGoogle={onBeforeGoogle} />
        </div>
      </div>
    </div>,
    document.body,
  )
}
