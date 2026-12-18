import { X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useContent } from '#/lib/i18n'
import { useSession } from '#/lib/session'
import { useDialogFocus } from '#/lib/use-dialog-focus'
import { SignInPanel } from './SignInPanel'
import { BrandIcon } from './ui'

// 生成器的登录弹窗：不离开页面，已选的照片留在内存里。登录方式和登录页共用 SignInPanel；
// 登录成功（会话里出现用户）后自动关闭。Esc、点遮罩或右上角关闭；打开期间禁止背景滚动
// title、body：弹窗标题和说明，不传用生成器的文案（导航栏登录传登录页的文案）
export function SignInModal({
  redirect,
  onClose,
  onBeforeGoogle,
  title,
  body,
}: {
  redirect: string
  onClose: () => void
  onBeforeGoogle?: () => Promise<void> | void
  title?: string
  body?: string
}) {
  const g = useContent().generator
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
              {title ?? g.signInTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={g.close}
            data-testid="sign-in-modal-close"
            className="grid size-11 -mr-2 shrink-0 place-items-center rounded-full text-muted hover:bg-bg-soft hover:text-fg"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 text-center sm:px-7 sm:py-6">
          <p className="text-sm text-muted">{body ?? g.signInBody}</p>
          <SignInPanel redirect={redirect} onBeforeGoogle={onBeforeGoogle} />
        </div>
      </div>
    </div>,
    document.body,
  )
}
