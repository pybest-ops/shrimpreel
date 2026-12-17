import { useEffect, useRef, type RefObject } from 'react'

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"]):not([tabindex="-1"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

// 弹窗统一焦点管理：打开时记住外部触发元素并锁住 Tab 焦点在弹窗内，关闭时把焦点还给原触发按钮。
// 兼容 React StrictMode 开发模式下的双挂载（重挂载时取消上一次的归还 rAF，且不把弹窗自身覆写为 previous）。
export function useDialogFocus(dialogRef: RefObject<HTMLElement | null>, active = true) {
  const previousRef = useRef<HTMLElement | null>(null)
  const restoreRafRef = useRef<number | null>(null)

  useEffect(() => {
    if (!active) return
    if (restoreRafRef.current !== null) {
      window.cancelAnimationFrame(restoreRafRef.current)
      restoreRafRef.current = null
    }
    const container = dialogRef.current
    const currentActive = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (!previousRef.current && currentActive && (!container || !container.contains(currentActive))) {
      previousRef.current = currentActive
    }
    container?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !container) return
      const focusables = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      )
      if (!focusables.length) {
        event.preventDefault()
        container.focus()
        return
      }
      const first = focusables[0]!
      const last = focusables[focusables.length - 1]!
      const current = document.activeElement as HTMLElement | null
      if (event.shiftKey) {
        if (!current || current === first || !container.contains(current)) {
          event.preventDefault()
          last.focus()
        }
      } else if (!current || current === last || !container.contains(current)) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      const target = previousRef.current
      if (target && typeof target.focus === 'function') {
        restoreRafRef.current = window.requestAnimationFrame(() => {
          restoreRafRef.current = null
          previousRef.current = null
          if (target.isConnected) target.focus({ preventScroll: true })
        })
      }
    }
  }, [dialogRef, active])
}
