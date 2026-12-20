import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ChevronDown, Flag, Move } from 'lucide-react'
import { squareName, SHORT_KEY } from '@scriptonita/chess-football-engine'
import type { MoveHistoryEntry, Side } from '@scriptonita/chess-football-engine'
import { useGameStore } from '../../store/use-game-store'
import { useGameT, type GameTranslator } from '../../i18n'
import { cn } from '../../lib/utils'
import { Button } from '../ui/button'
import { BallHolderChip } from './ball-holder-chip'
import { Football } from './football'
import { useGameLayout } from './game-layout'
import { KeyboardShortcutsButton } from './keyboard-shortcuts'
import { MoveHistory } from './move-history'
import { SelectedPieceDetail } from './selected-piece-detail'
import { TurnStatus } from './turn-status'

export interface MatchPanelAction {
    label: string
    onClick: () => void
    icon?: ReactNode
}

export interface MatchPanelProps {
    /**
     * Where leaving goes, named by its destination: «Menú» in practice, «Cuadro» in a
     * championship, «Partidas» in a duel. The visible text is the accessible name.
     */
    back: MatchPanelAction
    isMyTurn: boolean
    /** The turn row while it is not the player's turn, e.g. the bot playing. */
    waitingLabel?: string
    kingMustRelease?: boolean
    /** The host confirms first when action points would be lost. */
    onEndTurn: () => void
    /** Off turn, takes End turn's place, e.g. skipping the bot's replay. */
    offTurnAction?: MatchPanelAction | null
    /** Whose moves the history calls «yours». Null: the teams are named instead. */
    userSide: Side | null
    /** How the history names the rival. Defaults to «Rival». */
    rivalName?: string
    className?: string
}

/**
 * The control panel beside or under the board (Story 8.2, UX-DR-I3, UX-DR-I6).
 *
 * - The first row gathers the way back, named by its destination, the history and
 *   the shortcuts: the access to leave, to look back and to get help, in every size.
 * - Move and pass are one group, always there, disabled until they apply, so
 *   selecting or deselecting a piece moves nothing.
 * - End turn sits last, apart from the way back by position and space.
 * - The history shows its last event folded. Open, it covers the panel under the
 *   first row, never the board, and pushes nothing; Escape closes it and returns
 *   the focus to its button.
 *
 * Every row keeps its height whoever plays, so the layout never resizes the board
 * in the middle of a turn.
 */
export function MatchPanel({
    back, isMyTurn, waitingLabel, kingMustRelease = false, onEndTurn, offTurnAction, userSide, rivalName, className,
}: MatchPanelProps) {
    const t = useGameT()
    const compact = useGameLayout()?.layout.compact ?? false
    const [historyOpen, setHistoryOpen] = useState(false)
    const historyButtonRef = useRef<HTMLButtonElement>(null)
    const historyPanelRef = useRef<HTMLDivElement>(null)
    const historyId = `${useId()}-history`

    useEffect(() => {
        if (!historyOpen) return
        const onPointerDown = (e: PointerEvent | MouseEvent) => {
            const target = e.target as Node
            if (historyPanelRef.current?.contains(target) || historyButtonRef.current?.contains(target)) return
            setHistoryOpen(false)
        }
        document.addEventListener('mousedown', onPointerDown)
        return () => document.removeEventListener('mousedown', onPointerDown)
    }, [historyOpen])

    const closeHistory = (e: React.KeyboardEvent) => {
        if (e.key !== 'Escape' || !historyOpen) return
        e.stopPropagation()
        setHistoryOpen(false)
        historyButtonRef.current?.focus()
    }

    return (
        <div
            data-testid="match-panel"
            className={cn('flex flex-col gap-3 rounded-xl bg-bg-secondary border border-border-subtle p-3', className)}
            onKeyDown={closeHistory}
        >
            <div className="flex items-center gap-2 min-w-0">
                <button
                    type="button"
                    onClick={back.onClick}
                    className="h-11 px-2.5 -ml-1 shrink-0 flex items-center gap-1.5 rounded-md font-inter text-sm font-semibold text-fg-secondary hover:text-fg-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-green"
                >
                    {back.icon ?? <ArrowLeft size={18} aria-hidden="true" />}
                    {back.label}
                </button>
                <HistoryButton
                    ref={historyButtonRef}
                    open={historyOpen}
                    controls={historyId}
                    userSide={userSide}
                    rivalName={rivalName}
                    onClick={() => setHistoryOpen(o => !o)}
                />
                <KeyboardShortcutsButton className="shrink-0" />
            </div>

            <div className="relative flex flex-col gap-3">
                <TurnStatus isMyTurn={isMyTurn} kingMustRelease={kingMustRelease} waitingLabel={waitingLabel} />
                {/* The board's toolbar is off in a match: its ball-holder chip lives here. */}
                {!compact && <div className="h-7 flex items-center"><BallHolderChip /></div>}
                {!compact && <SelectedPieceDetail isMyTurn={isMyTurn} />}
                <ModeGroup isMyTurn={isMyTurn} />
                <div className="pt-2">
                    {!isMyTurn && offTurnAction
                        ? (
                            <Button variant="secondary" className="w-full h-12 gap-2" onClick={offTurnAction.onClick}>
                                {offTurnAction.icon}
                                {offTurnAction.label}
                            </Button>
                        )
                        : (
                            // Off turn it stays, disabled: the turn row says whose turn it is.
                            <Button variant="primary" className="w-full h-12 gap-2 tracking-[1.5px]" onClick={onEndTurn} disabled={!isMyTurn}>
                                <Flag size={16} strokeWidth={2} aria-hidden="true" />
                                {t('endTurn')}
                            </Button>
                        )}
                </div>

                {historyOpen && (
                    <div
                        ref={historyPanelRef}
                        id={historyId}
                        role="region"
                        aria-label={t('history.title')}
                        data-testid="match-history-list"
                        className="absolute inset-0 z-20 overflow-y-auto rounded-md bg-bg-secondary border border-border-subtle p-2 shadow-xl"
                    >
                        <MoveHistory scrollable={false} />
                    </div>
                )}
            </div>
        </div>
    )
}

interface HistoryButtonProps {
    open: boolean
    controls: string
    userSide: Side | null
    rivalName?: string
    onClick: () => void
    ref: React.Ref<HTMLButtonElement>
}

function HistoryButton({ open, controls, userSide, rivalName, onClick, ref }: HistoryButtonProps) {
    const t = useGameT()
    const last = useGameStore(s => s.boardState?.moveHistory?.at(-1))
    const label = last ? describeHistoryEntry(last, t, userSide, rivalName) : t('history.start')
    return (
        <button
            ref={ref}
            type="button"
            onClick={onClick}
            aria-expanded={open}
            aria-controls={open ? controls : undefined}
            title={label}
            data-testid="match-history-button"
            className="h-11 flex-1 min-w-0 flex items-center justify-end gap-1 px-2 rounded-md font-inter text-xs text-fg-secondary hover:text-fg-primary hover:bg-bg-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-green"
        >
            <span className="truncate">{label}</span>
            <span className="sr-only">{`, ${t('history.viewAll')}`}</span>
            <ChevronDown size={14} aria-hidden="true" className={cn('shrink-0 transition-transform motion-reduce:transition-none', open && 'rotate-180')} />
        </button>
    )
}

/**
 * Move and pass, always shown and grouped. They filter what the board offers for
 * the selected piece; without one, or when an action does not apply, they stay in
 * place, disabled.
 */
function ModeGroup({ isMyTurn }: { isMyTurn: boolean }) {
    const t = useGameT()
    const boardState = useGameStore(s => s.boardState)
    const selectedPieceId = useGameStore(s => s.selectedPieceId)
    const mode = useGameStore(s => s.interactionMode)
    const setMode = useGameStore(s => s.setInteractionMode)

    const piece = boardState?.pieces.find(p => p.id === selectedPieceId)
    const ap = boardState?.actionPoints ?? 0
    const canMove = isMyTurn && !!piece && ap > 0 && !piece.hasMovedThisTurn
    const canPass = isMyTurn && !!piece && ap > 0 && boardState?.ball.holderId === piece.id

    const toggle = (next: 'move' | 'pass') => setMode(mode === next ? null : next)
    const base = 'flex items-center justify-center gap-2 h-11 rounded-md border font-inter text-sm font-semibold transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 disabled:opacity-40'

    return (
        <div role="group" aria-label={`${t('move')} · ${t('pass')}`} className="grid grid-cols-2 gap-2">
            <button
                type="button"
                onClick={() => toggle('move')}
                disabled={!canMove}
                aria-pressed={canMove && mode === 'move'}
                className={cn(base, 'focus-visible:ring-move-highlight text-move-highlight', canMove && mode === 'move'
                    ? 'bg-move-highlight/10 border-move-highlight'
                    : 'bg-bg-surface border-border-subtle hover:bg-move-highlight/5')}
            >
                <Move size={16} aria-hidden="true" />{t('move')}
            </button>
            <button
                type="button"
                onClick={() => toggle('pass')}
                disabled={!canPass}
                aria-pressed={canPass && mode === 'pass'}
                className={cn(base, 'focus-visible:ring-pass-highlight text-pass-highlight', canPass && mode === 'pass'
                    ? 'bg-pass-highlight/10 border-pass-highlight'
                    : 'bg-bg-surface border-border-subtle hover:bg-pass-highlight/5')}
            >
                <span className="w-4 h-4 inline-flex" aria-hidden="true"><Football /></span>{t('pass')}
            </button>
        </div>
    )
}

const otherSide = (side: Side): Side => (side === 'white' ? 'black' : 'white')

/**
 * One history entry as a sentence that says who did it: «Rookie interceptó en E6»,
 * «Pasaste a E4». An interception is told by the side that cut the pass; the
 * engine records it under the passer.
 */
export function describeHistoryEntry(entry: MoveHistoryEntry, t: GameTranslator, userSide: Side | null, rivalName?: string): string {
    const actor = entry.type === 'interception' ? otherSide(entry.pieceSide) : entry.pieceSide
    const values = {
        name: userSide ? (rivalName ?? t('scoreboard.rival')) : t(actor === 'white' ? 'teamWhite' : 'teamBlack'),
        piece: t(`pieces.${SHORT_KEY[entry.pieceType]}`),
        from: entry.from ? squareName(entry.from) : '',
        to: squareName(entry.to),
    }
    const who = userSide === actor ? 'mine' : 'rival'
    return t(`history.last.${who}.${entry.type}`, values)
}
