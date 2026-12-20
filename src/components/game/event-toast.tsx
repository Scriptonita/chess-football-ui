import { useEffect, useState } from 'react'
import { useGameStore } from '../../store/use-game-store'
import { cn } from '../../lib/utils'
import { AnimatePresence, motion } from 'framer-motion'
import { useGameT } from '../../i18n'

interface EventToastProps {
    className?: string
}

// Interceptions and offsides are told by the match panel's notice, until the next
// action (Story 8.7): a toast that leaves after 2.5 s would say them twice.
type ToastEvent = 'goal' | 'tackle'

const TOASTABLE: ReadonlySet<string> = new Set<ToastEvent>(['goal', 'tackle'])

const TOAST_CONFIG: Record<ToastEvent, string> = {
    goal:         'bg-accent-green/20 border-accent-green/60 text-accent-green-light',
    tackle:       'bg-warning/20 border-warning/50 text-warning',
}

export function EventToast({ className }: EventToastProps) {
    const t = useGameT()
    const lastMove = useGameStore(s => s.boardState?.lastMove)
    const [toast, setToast] = useState<{ type: ToastEvent; key: string } | null>(null)
    const type = lastMove?.type
    const eventKey = lastMove && JSON.stringify([
        lastMove.type, lastMove.at, lastMove.playerId,
        lastMove.from?.x, lastMove.from?.y, lastMove.to?.x, lastMove.to?.y,
    ])
    const toastKey = toast?.key

    useEffect(() => {
        if (!eventKey || !type || !TOASTABLE.has(type)) return
        setToast({ type: type as ToastEvent, key: eventKey })
    }, [eventKey, type])

    useEffect(() => {
        if (!toastKey) return
        const timer = setTimeout(() => setToast(null), 2500)
        return () => clearTimeout(timer)
    }, [toastKey])

    return (
        <div
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className={cn('pointer-events-none flex justify-center', className)}
        >
            <AnimatePresence mode="wait">
                {toast && (
                    <motion.div
                        key={toast.key}
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.15 }}
                        className={cn(
                            'px-4 py-2 rounded-full border font-inter text-sm font-semibold shadow-lg backdrop-blur-sm text-center',
                            TOAST_CONFIG[toast.type],
                        )}
                    >
                        {t(`eventToast.${toast.type}`)}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
