import { Crown, Zap } from 'lucide-react'
import { useGameStore, DEFAULT_MAX_AP } from '../../store/use-game-store'
import { cn } from '../../lib/utils'
import { useGameT } from '../../i18n'

interface TurnStatusProps {
    isMyTurn: boolean
    /** Replaces "Turno del rival" (e.g. "El bot está jugando"). */
    waitingLabel?: string
    /** The king holds the ball and must release it this turn: a crown joins the AP. */
    kingMustRelease?: boolean
    className?: string
}

/**
 * The single turn and action-point indicator (UX-DR-I1): «Tu turno · 3» with
 * «⚡ 4/5 PA», or the rival's turn. It is the live region that announces whose turn
 * it is, so it stays mounted; the action points only show on the player's turn.
 */
export function TurnStatus({ isMyTurn, waitingLabel, kingMustRelease = false, className }: TurnStatusProps) {
    const t = useGameT()
    const boardState = useGameStore(s => s.boardState)
    if (!boardState) return null

    const { actionPoints, turnNumber } = boardState
    const max = boardState.maxActionPoints ?? DEFAULT_MAX_AP
    const label = isMyTurn
        ? t('turnStatus.yours', { n: turnNumber })
        : waitingLabel ?? t('turnStatus.rival', { n: turnNumber })

    return (
        <div data-testid="turn-status" className={cn('flex items-center justify-between gap-3 min-h-6', className)}>
            <span
                role="status"
                aria-live="polite"
                aria-atomic="true"
                className={cn('font-inter text-sm font-semibold truncate', isMyTurn ? 'text-accent-green' : 'text-fg-muted')}
            >
                {label}
            </span>
            {isMyTurn && (
                <span
                    role="img"
                    aria-label={t('actionPointsAriaLabel', { remaining: actionPoints, total: max })}
                    className="flex items-center gap-1 shrink-0 font-mono text-sm text-move-highlight tabular-nums"
                >
                    {kingMustRelease && <Crown size={14} data-testid="king-must-release" className="fill-current" aria-hidden="true" />}
                    <Zap size={14} aria-hidden="true" />
                    {actionPoints}/{max} {t('actionPointsShort')}
                </span>
            )}
        </div>
    )
}
