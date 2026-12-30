import { Crown, Zap } from 'lucide-react'
import type { Side } from '@scriptonita/chess-football-engine'
import { useGameStore, DEFAULT_MAX_AP } from '../../store/use-game-store'
import { cn } from '../../lib/utils'
import { isKickoffTurn } from '../../lib/match-notice'
import { useGameT } from '../../i18n'

interface TurnStatusProps {
    isMyTurn: boolean
    /** Which side the player has: tells a turn that has just come back from the rival's. */
    userSide?: Side | null
    /** Replaces "Turno del rival" (e.g. "El rival está pensando…"). */
    waitingLabel?: string
    /**
     * That what the player last did is not confirmed yet, beside their turn or beside the
     * notice that takes the turn's place. Not announced.
     */
    pendingLabel?: string | null
    /** Off turn, what went wrong (a bot turn that failed): said in the danger colour. */
    error?: string | null
    /** The king holds the ball and must release it this turn: a crown joins the AP. */
    kingMustRelease?: boolean
    /**
     * A match notice shown in the turn's place where the panel has no card (compact).
     * Seen only: the panel says it in its own live region, and the turn keeps its own.
     */
    notice?: string | null
    /** In a narrow place: the action points go under the turn, and words wrap to two lines. */
    stacked?: boolean
    className?: string
}

/**
 * The single turn and action-point indicator (UX-DR-I1): «Tu turno · 3» with
 * «⚡ 4/5 PA», or the rival's turn. It is the live region that announces whose turn
 * it is, so it stays mounted; the action points only show on the player's turn.
 */
export function TurnStatus({ isMyTurn, userSide, waitingLabel, pendingLabel, error, kingMustRelease = false, notice, stacked = false, className }: TurnStatusProps) {
    const t = useGameT()
    const boardState = useGameStore(s => s.boardState)
    if (!boardState) return null

    const { actionPoints, turnNumber } = boardState
    // The rival's last action hands the turn over on the board, and the player gets it once
    // that action has landed. Until then the row is still about the turn that is ending.
    const rivalTurn = boardState.turn === userSide ? Math.max(1, turnNumber - 1) : turnNumber
    const max = boardState.maxActionPoints ?? DEFAULT_MAX_AP
    const failed = !isMyTurn && !!error
    // An error is what the row must show: a notice waits behind it.
    const shown = failed ? null : notice
    // The kick-off after a goal is its own moment: «Tu turno · Saque» (Story 8.8).
    const label = isMyTurn
        ? (isKickoffTurn(boardState) ? t('turnStatus.yoursKickoff') : t('turnStatus.yours', { n: turnNumber }))
        : failed ? error : waitingLabel ?? t('turnStatus.rival', { n: rivalTurn })

    // Stacked, the player's turn, the pending label and the action points add up to the 3rem
    // of the row (1.125 + 1 + 0.875): a third line that comes and goes must not resize the
    // board. The same leading with two lines, so there is nothing to animate.
    return (
        <div data-testid="turn-status" className={cn('flex transition-none', stacked ? 'flex-col justify-center min-h-12' : 'items-center justify-between min-h-6', !stacked && (isMyTurn && pendingLabel ? 'gap-2' : 'gap-3'), className)}>
            <span
                role="status"
                aria-live="polite"
                aria-atomic="true"
                data-tone={failed ? 'danger' : undefined}
                title={failed ? error : undefined}
                className={cn(
                    'font-inter text-sm font-semibold',
                    stacked && !isMyTurn ? 'line-clamp-2 leading-tight' : 'truncate',
                    stacked && isMyTurn && 'leading-[1.125rem]',
                    // Whose turn it is stays whole in a narrow panel: the pending label gives way.
                    isMyTurn && pendingLabel && 'shrink-0',
                    isMyTurn ? 'text-accent-green-light' : failed ? 'text-danger' : 'text-fg-muted',
                    shown && 'sr-only',
                )}
            >
                {label}
            </span>
            {shown && (
                // Two lines at most: the end of the sentence (whose turn it is now) is
                // what matters, and a touch screen shows no title.
                <span aria-hidden="true" data-testid="turn-notice" title={shown} className={cn('font-inter font-semibold min-w-0 text-warning', stacked ? 'text-xs leading-tight' : 'text-sm', stacked && !isMyTurn ? 'line-clamp-3' : 'line-clamp-2')}>
                    {shown}
                </span>
            )}
            {pendingLabel && !(stacked && shown) && (isMyTurn || shown) && (
                <span data-testid="turn-pending" title={pendingLabel} className={cn('font-inter text-xs text-fg-muted', !stacked && 'ml-auto', shown ? 'shrink-0' : 'min-w-0 truncate')}>{pendingLabel}</span>
            )}
            {isMyTurn && (
                <span
                    role="img"
                    aria-label={t('actionPointsAriaLabel', { remaining: actionPoints, total: max })}
                    className={cn('flex items-center gap-1 shrink-0 font-mono text-sm text-move-highlight tabular-nums', stacked && 'leading-[0.875rem]')}
                >
                    {kingMustRelease && <Crown size={14} data-testid="king-must-release" className="fill-current" aria-hidden="true" />}
                    <Zap size={14} aria-hidden="true" />
                    {actionPoints}/{max} {t('actionPointsShort')}
                </span>
            )}
        </div>
    )
}
