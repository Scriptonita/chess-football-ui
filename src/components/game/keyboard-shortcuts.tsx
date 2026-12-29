import { useEffect, useRef, useState } from 'react'
import { HelpCircle } from 'lucide-react'
import { useGameT } from '../../i18n'
import { cn } from '../../lib/utils'
import { isModalOpen } from '../../lib/use-dialog-a11y'

interface KeyboardShortcutsListProps {
    className?: string
}

/**
 * §12: the legend of the board's keyboard shortcuts. GameBoard shows it in a
 * popover behind a "?" button in its toolbar; apps that pass `toolbar={false}`
 * render `KeyboardShortcutsButton` in their panel, or this list inline.
 */
export function KeyboardShortcutsList({ className }: KeyboardShortcutsListProps) {
    const t = useGameT()
    return (
        <ul className={cn('font-mono text-[10px] text-fg-secondary leading-relaxed', className)}>
            <li><kbd className="text-fg-primary">↑↓←→</kbd> {t('shortcuts.arrows')}</li>
            <li><kbd className="text-fg-primary">Enter</kbd> {t('shortcuts.select')}</li>
            <li><kbd className="text-fg-primary">M</kbd> {t('shortcuts.move')}</li>
            <li><kbd className="text-fg-primary">P</kbd> {t('shortcuts.pass')}</li>
            <li><kbd className="text-fg-primary">Esc</kbd> {t('shortcuts.cancel')}</li>
        </ul>
    )
}

/**
 * The "?" button that opens the shortcuts legend in a popover. Escape or a click
 * outside closes it, wherever the focus is: the board's grid is not its ancestor.
 */
export function KeyboardShortcutsButton({ className }: { className?: string }) {
    const t = useGameT()
    const [open, setOpen] = useState(false)
    const ref = useRef<HTMLDivElement>(null)
    const buttonRef = useRef<HTMLButtonElement>(null)
    useEffect(() => {
        if (!open) return
        const onPointerDown = (e: MouseEvent) => {
            if ((e.target as Element | null)?.closest?.('[aria-modal="true"]')) return
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
        }
        // Capture phase, so the board's own Escape (clear the selection) does not run
        // too: the first Escape only closes the legend. An Escape aimed at a modal
        // dialog is the dialog's, and passes through untouched.
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return
            if (isModalOpen()) return
            e.stopPropagation()
            setOpen(false)
            if (ref.current?.contains(document.activeElement)) buttonRef.current?.focus()
        }
        document.addEventListener('mousedown', onPointerDown)
        document.addEventListener('keydown', onKeyDown, true)
        return () => {
            document.removeEventListener('mousedown', onPointerDown)
            document.removeEventListener('keydown', onKeyDown, true)
        }
    }, [open])

    return (
        <div ref={ref} className={cn('relative', className)}>
            <button
                ref={buttonRef}
                type="button"
                onClick={(e) => { e.stopPropagation(); setOpen(o => !o) }}
                aria-label={t('shortcuts.buttonLabel')}
                aria-expanded={open}
                className="w-[44px] h-[44px] flex items-center justify-center rounded-full bg-bg-secondary/80 border border-border-subtle text-fg-muted hover:text-fg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-green"
            >
                <HelpCircle size={16} strokeWidth={2} aria-hidden="true" />
            </button>
            {open && (
                <div
                    className="absolute top-full right-0 mt-1 z-50 w-max max-w-[220px] bg-bg-secondary border border-border-subtle rounded-md shadow-xl p-2.5 pointer-events-auto"
                    onClick={e => e.stopPropagation()}
                >
                    <p className="font-inter text-[11px] font-semibold text-fg-primary mb-1.5">{t('shortcuts.title')}</p>
                    <KeyboardShortcutsList />
                </div>
            )}
        </div>
    )
}
