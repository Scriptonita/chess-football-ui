import { useId, type RefObject } from 'react'
import { cn } from '../../lib/utils'
import { useDialogA11y } from '../../lib/use-dialog-a11y'
import { Button } from './button'

interface ConfirmDialogProps {
  open: boolean
  /** A short line above the title, naming the situation (e.g. «Turno en curso»). */
  eyebrow?: string
  title: string
  description?: string
  confirmLabel: string
  cancelLabel: string
  onConfirm: () => void
  onCancel: () => void
  /**
   * Escape and the backdrop, when they only close the question while the cancel button
   * does something more (like going back to what was saved). Without it, they cancel.
   */
  onDismiss?: () => void
  /**
   * Cancelling is the default: the cancel button is the primary one (it already
   * takes the focus on open, being first). For questions where going on loses
   * something, like ending a turn with action points left.
   */
  safeDefault?: boolean
  /** What gets the focus back on closing, when it is not what had it on opening. */
  returnFocus?: RefObject<HTMLElement | null>
}

export function ConfirmDialog({ open, eyebrow, title, description, confirmLabel, cancelLabel, onConfirm, onCancel, onDismiss = onCancel, safeDefault = false, returnFocus }: ConfirmDialogProps) {
  const baseId = useId()
  const titleId = `${baseId}-title`
  const descId = `${baseId}-desc`
  // Escape and the backdrop never confirm: the dialog is a question, and dismissing it
  // is answering "no".
  const panelRef = useDialogA11y({ open, onClose: onDismiss, returnFocus })

  if (!open) return null
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      // The second press of a double click lands on the backdrop the first one just
      // opened: it would close the question before it is read.
      onClick={e => { if (e.detail <= 1) onDismiss() }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        onClick={e => e.stopPropagation()}
        // Nor is it an answer when it lands on a button that has just appeared under it.
        onClickCapture={e => { if (e.detail > 1) e.stopPropagation() }}
        // A held Enter or Space would press the focused answer again and again: the
        // dialog would close, reopen from its trigger, and flicker.
        onKeyDown={e => { if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault() }}
        className={cn(
          'bg-bg-surface border border-border-subtle rounded-xl p-6 mx-4 max-w-sm w-full',
          'flex flex-col gap-4 shadow-2xl',
          'focus:outline-none',
        )}
      >
        {eyebrow && <p className="font-inter text-xs font-semibold uppercase tracking-wider text-fg-muted -mb-3">{eyebrow}</p>}
        <h2 id={titleId} className="font-anton text-lg text-fg-primary uppercase tracking-wide">{title}</h2>
        {description && <p id={descId} className="font-inter text-sm text-fg-secondary">{description}</p>}
        {/* One under the other when their words do not fit side by side. */}
        <div className="flex flex-wrap gap-2 pt-1">
          <Button variant={safeDefault ? 'primary' : 'secondary'} className="flex-1" onClick={onCancel}>{cancelLabel}</Button>
          <Button variant={safeDefault ? 'secondary' : 'primary'} className="flex-1" onClick={onConfirm}>{confirmLabel}</Button>
        </div>
      </div>
    </div>
  )
}
