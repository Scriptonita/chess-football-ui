import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ChevronDown, Flag, Maximize2, Menu, Move } from 'lucide-react'
import { getValidMoves, getValidPasses, squareName, SHORT_KEY } from '@scriptonita/chess-football-engine'
import type { BoardState, MoveHistoryEntry, Side } from '@scriptonita/chess-football-engine'
import { useGameStore } from '../../store/use-game-store'
import { useGameT, type GameTranslator } from '../../i18n'
import { cn } from '../../lib/utils'
import { isSecondPress } from '../../lib/last-press'
import { isModalOpen } from '../../lib/use-dialog-a11y'
import { newHistoryEntries } from '../../lib/history-diff'
import { hasKickoffPeriod, kickoffSide } from '../../lib/match-notice'
import { passUsedReasonToExplain } from '../../lib/pass-used'
import { Button } from '../ui/button'
import { ConfirmDialog } from '../ui/confirm-dialog'
import { Football } from './football'
import { useGameLayout, useIsomorphicLayoutEffect } from './game-layout'
import { KeyboardShortcutsButton } from './keyboard-shortcuts'
import { MoveHistory } from './move-history'
import { MatchNoticeCard, SelectedPieceDetail } from './selected-piece-detail'
import { describeMatchNotice, useMatchNotice } from '../../hooks/use-match-notice'
import { TurnStatus } from './turn-status'
import { RivalCard, type RivalView } from './rival'

export interface MatchPanelAction {
    label: string
    onClick: () => void
    icon?: ReactNode
    /** Already pressed and still on its way: it stays in place, and a press does nothing. */
    busy?: boolean
}

export interface MatchPanelProps {
    /**
     * Where leaving goes, named by its destination: «Menú» in practice, «Cuadro» in a
     * championship, «Partidas» in a duel. The visible text is the accessible name.
     */
    back: MatchPanelAction
    isMyTurn: boolean
    /** The turn row while it is not the player's turn, e.g. the bot thinking. */
    waitingLabel?: string
    /**
     * Said beside the player's turn while what they last did is not confirmed yet
     * («Guardando…»). Seen, not announced: it comes and goes with every action. Off turn
     * `waitingLabel` says it, and this only joins a notice that covers it (compact).
     */
    pendingLabel?: string | null
    /**
     * Off turn, what went wrong (a bot turn the service failed), said in the turn row
     * in the danger colour; `offTurnAction` then offers to retry in End turn's place.
     */
    turnError?: string | null
    kingMustRelease?: boolean
    /**
     * Ends the turn now. With action points left the panel asks first (Story 8.9),
     * with keeping on as the default; at none, the turn has already changed.
     */
    onEndTurn: () => void
    /** Off turn, takes End turn's place, e.g. retrying a bot turn that failed. */
    offTurnAction?: MatchPanelAction | null
    /**
     * Off turn, what the player can do meanwhile, for a wait that may be long (a duel).
     * Move and pass leave, `offTurnAction` takes their place with this under it, and
     * nothing here asks for a piece.
     */
    offTurnNote?: string | null
    /** Whose moves the history calls «yours». Null: the teams are named instead. */
    userSide: Side | null
    /** How the history names the rival. Defaults to the rival card's name, then «Rival». */
    rivalName?: string
    /**
     * The rival card, above the panel: between the scoreboard and the actions beside
     * the board, or under the board when stacked. Left out where the layout has no
     * room for it (a phone, a short column), and the scoreboard's «Rival ⓘ» opens the
     * same data instead (Story 8.3).
     */
    rival?: RivalView | null
    /**
     * What kind of match this is and its state, in one line under the first row
     * (Story 8.12): e.g. a saved training, its settings and whether the last action
     * is stored. One line whatever it says, so the panel keeps its height.
     */
    context?: ReactNode
    className?: string
}

/**
 * The control panel beside or under the board (Story 8.2, UX-DR-I3, UX-DR-I6).
 *
 * - The first row gathers the way back, named by its destination, the history and
 *   the shortcuts: the access to leave, to look back and to get help, in every size.
 * - Move and pass are one group, disabled until they apply, so selecting or
 *   deselecting a piece moves nothing. Only a wait with its own note (`offTurnNote`)
 *   takes them away.
 * - End turn sits last, apart from the way back by position and space.
 * - The history shows its last event folded. Open, it covers the panel under the
 *   turn row, never the board, and pushes nothing; what it covers is inert. Escape,
 *   wherever the focus is, a press outside or a new turn close it.
 *
 * Every row keeps its height whoever plays, so the layout never resizes the board
 * in the middle of a turn.
 *
 * Under the board on a phone it starts folded to one row (the options, the turn with
 * its action points, and End turn), and the board takes the rest: open, it left squares
 * of 23 px on a 375 × 640 screen. The options button opens it, and another folds it.
 * No play is lost: a square that allows both a move and a pass asks on the board.
 */
export function MatchPanel({
    back, isMyTurn, waitingLabel, pendingLabel, turnError, kingMustRelease = false, onEndTurn, offTurnAction, offTurnNote, userSide, rivalName: rivalNameProp, rival, context, className,
}: MatchPanelProps) {
    const rivalName = rivalNameProp ?? rival?.name
    const t = useGameT()
    const gameLayout = useGameLayout()
    const compact = gameLayout?.layout.compact ?? false
    // Beside the board the panel takes nothing from it: only stacked does it fold.
    const foldable = compact && gameLayout?.layout.mode === 'top'
    const folded = foldable && !gameLayout?.panelUnfolded
    // What changed the possession or the turn (Story 8.7), until the next action.
    const notice = useMatchNotice()
    const noticeView = notice ? describeMatchNotice(notice, t, userSide, rivalName) : null
    const selectedPieceId = useGameStore(s => s.selectedPieceId)
    // After a goal, the open history starts its period with the kick-off.
    const board = useGameStore(s => s.boardState)
    // Not on the board of a goal: its kick-off (if any) is still to come, and its score
    // already counts the new goal.
    const kickoffLabel = board && hasKickoffPeriod(board)
        ? describeKickoff(board, t, userSide, rivalName)
        : undefined
    // The layout decides whether the card fits; it only needs to know there is one.
    const setRivalCard = gameLayout?.setRivalCard
    const hasRival = !!rival
    useIsomorphicLayoutEffect(() => { setRivalCard?.(hasRival) }, [setRivalCard, hasRival])
    const showCard = !!rival && (gameLayout?.layout.rivalCard ?? true)
    const [historyOpen, setHistoryOpen] = useState(false)
    const historyButtonRef = useRef<HTMLButtonElement>(null)
    const historyPanelRef = useRef<HTMLDivElement>(null)
    const rootRef = useRef<HTMLDivElement>(null)
    const historyId = `${useId()}-history`
    const offTurn = !isMyTurn && !!offTurnAction
    const endTurnInert = !isMyTurn && (!offTurnAction || !!offTurnAction.busy)
    const waitingNote = isMyTurn ? null : offTurnNote
    // Folded, a notice needs the width of the row to be read whole: End turn lends it its
    // words and stays as its icon. What stands in for End turn keeps them.
    const iconOnly = folded && !!noticeView && !offTurn
    // Ending with action points left loses them: asked, with keeping on first. The
    // question belongs to its moment (side, turn, score): a board that jumps to a later
    // turn of the player's (a resync after the other device played) drops it unanswered.
    const moment = board ? `${board.turn}|${board.turnNumber ?? 1}|${board.score.white}-${board.score.black}` : ''
    const [askedAt, setAskedAt] = useState<string | null>(null)
    const confirmingEnd = isMyTurn && askedAt === moment
    const endTurnRef = useRef<HTMLButtonElement>(null)
    const pointsLeft = board?.actionPoints ?? 0

    // A new turn closes the history: what it covers (End turn, a retry) changed.
    const [turnSeen, setTurnSeen] = useState(isMyTurn)
    if (turnSeen !== isMyTurn) {
        setTurnSeen(isMyTurn)
        setHistoryOpen(false)
        // The question was about a turn that is no longer the player's.
        setAskedAt(null)
    }

    useEffect(() => {
        if (!historyOpen) return
        // pointerdown, not mousedown: a touch the board cancels fires no mouse event.
        const onPointerDown = (e: PointerEvent) => {
            const target = e.target as Node
            if (historyPanelRef.current?.contains(target) || historyButtonRef.current?.contains(target)) return
            // A press inside a dialog over the panel is the dialog's.
            if ((e.target as Element | null)?.closest?.('[aria-modal="true"]')) return
            setHistoryOpen(false)
        }
        // Escape wherever the focus is (a click does not focus a button in Safari, and
        // the player may be back on the board). Capture phase, so the board does not
        // also clear its selection; an Escape aimed at a modal dialog is the dialog's.
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return
            // With a dialog open, Escape is the dialog's, even when a click in it left
            // the focus on the page.
            if (isModalOpen()) return
            e.stopPropagation()
            const active = document.activeElement
            const focusWasHere = !active || active === document.body || !!rootRef.current?.contains(active)
            setHistoryOpen(false)
            if (focusWasHere) historyButtonRef.current?.focus()
        }
        document.addEventListener('pointerdown', onPointerDown)
        document.addEventListener('keydown', onKeyDown, true)
        return () => {
            document.removeEventListener('pointerdown', onPointerDown)
            document.removeEventListener('keydown', onKeyDown, true)
        }
    }, [historyOpen])

    const panel = (
        <div
            ref={rootRef}
            data-testid="match-panel"
            data-folded={folded ? 'true' : undefined}
            // `transition-none` here and on the slots: a client that cuts every transition to an
            // instant (reduced motion) would apply the new sizes a frame late.
            className={cn('flex rounded-xl bg-bg-secondary border border-border-subtle transition-none', folded ? 'items-center gap-[8px] p-[6px]' : 'flex-col gap-3 p-[12px]', className)}
        >
            {/* Padding and gaps in px: with the text enlarged the words need that room. */}
            <div className="flex items-center gap-[8px] min-w-0">
                <button
                    type="button"
                    onClick={back.onClick}
                    // «Volver · Menú»: says it leaves, and holds the visible text (WCAG 2.5.3).
                    aria-label={`${t('back.verb')} · ${back.label}`}
                    className={cn('h-11 px-[10px] -ml-1 shrink-0 flex items-center gap-1.5 rounded-md font-inter text-sm font-semibold text-fg-secondary hover:text-fg-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-green', folded && 'hidden')}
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
                    className={folded ? 'hidden' : undefined}
                />
                <KeyboardShortcutsButton className={cn('shrink-0', folded && 'hidden')} />
                {foldable && (
                    // One button for both, so the focus stays on it when it is pressed.
                    <button
                        type="button"
                        data-testid="panel-fold"
                        onClick={() => { gameLayout?.setPanelUnfolded(folded); setHistoryOpen(false) }}
                        aria-label={t(folded ? 'panel.open' : 'panel.fold')}
                        className="w-11 h-11 shrink-0 flex items-center justify-center rounded-md text-fg-secondary hover:text-fg-primary hover:bg-bg-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-green"
                    >
                        {folded ? <Menu size={20} aria-hidden="true" /> : <Maximize2 size={18} aria-hidden="true" />}
                    </button>
                )}
            </div>

            {/* Truthy only: a host's `cond && <X/>` that is false draws no empty row. */}
            {context && !folded ? (
                <div data-testid="match-context" className="h-5 -mt-1 flex items-center gap-1 min-w-0 overflow-hidden whitespace-nowrap font-inter text-xs text-fg-muted">
                    {context}
                </div>
            ) : null}

            {/* The turn row stays in sight while the history is open: it is the live region
                that says whose turn it is. */}
            <TurnStatus
                isMyTurn={isMyTurn}
                userSide={userSide}
                kingMustRelease={kingMustRelease}
                waitingLabel={waitingLabel}
                pendingLabel={pendingLabel}
                error={turnError}
                // Where the card does not show it (compact, or a piece selected), the
                // notice is seen in the turn's place.
                notice={compact || selectedPieceId ? noticeView?.text : null}
                stacked={folded}
                // Off turn it changes places with the button: whoever presses End turn by habit,
                // when the turn has already passed, presses nothing.
                className={folded ? cn('flex-1 min-w-0', offTurn && 'order-1') : undefined}
            />
            <RivalActions userSide={userSide} rivalName={rivalName} />
            {/* The notice, said once as it comes, without moving the focus or asking
                anything; a selection or a mode does not end it, the next action does. */}
            <span className="sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="match-notice-status">
                {noticeView?.text ?? ''}
            </span>

            <div className={cn('relative transition-none', folded && (iconOnly ? 'shrink-0 w-[48px]' : 'shrink-0 w-[128px]'))}>
                {/* Under the open history these controls are out of reach of the keyboard
                    and the screen reader too: inert, not just covered. */}
                <div className="flex flex-col gap-3" inert={historyOpen}>
                    {/* The selection and the ball in one message (Story 8.4): the board's
                        toolbar is off in a match, and its ball-holder chip said it twice. */}
                    {!compact && (noticeView && notice && !selectedPieceId
                        // In the selection's place while nothing is selected: a piece
                        // selected shows itself, and the notice comes back after.
                        ? <MatchNoticeCard line={noticeView.line} text={noticeView.text} pieceType={notice.pieceType} side={noticeView.pieceSide} />
                        : <SelectedPieceDetail isMyTurn={isMyTurn} hint={!waitingNote} />)}
                    {/* The room before End turn comes and goes with the group. As padding of what
                        stays, a client that animates everything (or cuts every animation to
                        an instant) would apply it a frame late, and the board would jump. */}
                    {!waitingNote && !folded && <div className="pb-2"><ModeGroup isMyTurn={isMyTurn} /></div>}
                    {/* With the note, the button goes where move and pass were, and the note where
                        End turn was: whoever presses End turn by habit, when the turn has
                        already passed, presses nothing. */}
                    <div>
                        {/* One button whatever it offers, and aria-disabled rather than
                            disabled: pressing End turn by keyboard keeps the focus here
                            instead of dropping it to the page when the turn passes. Off
                            turn it stays, inert: the turn row says whose turn it is. */}
                        <Button
                            ref={endTurnRef}
                            data-testid="end-turn"
                            variant={offTurn ? 'secondary' : 'primary'}
                            // Only its colours are animated: with the spacing of the letters going
                            // from one label to the other, the new one took two lines on the way in
                            // a narrow panel, and the panel jumped.
                            className={cn(folded && 'px-[8px] text-sm leading-tight', 'w-full h-auto min-h-12 py-1 whitespace-normal gap-2 transition-[color,background-color,border-color,opacity]', !offTurn && !folded && 'tracking-[1.5px]', endTurnInert && 'opacity-40 cursor-default')}
                            aria-disabled={endTurnInert || undefined}
                            // Enter held on the question's answer goes on repeating here, where
                            // the focus comes back: it is not a second answer.
                            onKeyDown={e => { if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault() }}
                            onClick={(e) => {
                                // The answer of the question may have been right over this
                                // button: the second press of a double one is not for it.
                                if (offTurn && (offTurnAction.busy || isSecondPress(e))) return
                                if (offTurn) offTurnAction.onClick()
                                else if (isMyTurn && pointsLeft > 0) setAskedAt(moment)
                                else if (isMyTurn) onEndTurn()
                            }}
                        >
                            {offTurn ? offTurnAction.icon : <Flag size={16} strokeWidth={2} aria-hidden="true" />}
                            {/* Not animated either: it inherits the spacing of the letters, and would
                                take it a frame late on its own. */}
                            <span className={cn('transition-none', iconOnly && 'sr-only')}>{offTurn ? offTurnAction.label : t('endTurn')}</span>
                        </Button>
                    </div>
                    {/* With the button, as tall as the rows they stand for: the turn changes,
                        the board stays. Only an enlarged text makes it taller, never cut. */}
                    {waitingNote && !folded && (
                        <p data-testid="off-turn-note" className="min-h-13 flex items-center font-inter text-sm leading-snug text-fg-secondary">{waitingNote}</p>
                    )}
                </div>

                {historyOpen && (
                    // Focusable so a long history scrolls from the keyboard.
                    <div
                        ref={historyPanelRef}
                        id={historyId}
                        role="region"
                        tabIndex={0}
                        aria-label={t('history.title')}
                        data-testid="match-history-list"
                        className="absolute inset-0 z-20 overflow-y-auto rounded-md bg-bg-secondary border border-border-subtle p-2 shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-green"
                    >
                        <MoveHistory scrollable={false} periodLabel={kickoffLabel} />
                    </div>
                )}
            </div>
        </div>
    )
    // The same wrapper with or without the card: a resize or a rotation only adds or
    // drops the card, and never remounts the panel (its focus, its open history).
    return (
        <div className="flex flex-col gap-3 min-w-0">
            {showCard && <RivalCard rival={rival} />}
            {panel}
            {/* On the page itself: an ancestor's transform would clip a fixed overlay
                to the panel. Escape keeps playing and gives End turn the focus back. */}
            {confirmingEnd && typeof document !== 'undefined' && createPortal(
                <ConfirmDialog
                    open
                    safeDefault
                    returnFocus={endTurnRef}
                    eyebrow={t('endTurnDialog.eyebrow')}
                    title={t('endTurnDialog.title')}
                    description={t(pointsLeft === 1 ? 'endTurnDialog.remaining.one' : 'endTurnDialog.remaining.other', { n: pointsLeft })}
                    cancelLabel={t('endTurnDialog.keepPlaying')}
                    confirmLabel={t('endTurnDialog.confirm')}
                    onCancel={() => setAskedAt(null)}
                    // Drawn only on the player's turn it asked about (`confirmingEnd`).
                    onConfirm={() => { setAskedAt(null); onEndTurn() }}
                />,
                document.body,
            )}
        </div>
    )
}

/**
 * Says each rival action that reaches the board from outside as it lands (Story 8.5,
 * RI-39): the bot's turn, played state by state, and the rival's moves in a duel.
 * Only boards set from outside count (`lastChangeOrigin` projection), and only the
 * rival's entries: the player's own, echoed back by a duel or a resync, are not said
 * back to them. What is new is found by the identity of the last entry seen
 * (`newHistoryEntries`), so a full, sliding history keeps being said and a new one
 * (a kickoff, a match loaded) says nothing.
 */
function RivalActions({ userSide, rivalName }: { userSide: Side | null, rivalName?: string }) {
    const t = useGameT()
    const history = useGameStore(s => s.boardState?.moveHistory)
    const projected = useGameStore(s => s.lastChangeOrigin === 'projection')
    const [seen, setSeen] = useState(history)
    const [said, setSaid] = useState({ text: '', n: 0 })
    if (seen !== history) {
        setSeen(history)
        const fresh = projected
            // An interception or an offside is the match notice's to say (Story 8.7):
            // said here too, it would be heard twice.
            ? newHistoryEntries(seen, history).filter(e => (userSide === null || e.pieceSide !== userSide) && e.type !== 'interception' && e.type !== 'offside')
            : []
        if (fresh.length) {
            setSaid(prev => ({ text: fresh.map(e => describeHistoryEntry(e, t, userSide, rivalName)).join('. '), n: prev.n + 1 }))
        }
    }
    // The same words twice in a row (the rival repeats a move) are still said: a
    // trailing no-break space alternates, so the region's text changes.
    return (
        <span role="status" aria-live="polite" aria-atomic="true" data-testid="rival-actions" className="sr-only">
            {said.text ? `${said.text}${said.n % 2 ? '\u00a0' : ''}` : ''}
        </span>
    )
}

interface HistoryButtonProps {
    open: boolean
    controls: string
    userSide: Side | null
    rivalName?: string
    onClick: () => void
    className?: string
    ref: React.Ref<HTMLButtonElement>
}

function HistoryButton({ open, controls, userSide, rivalName, onClick, className, ref }: HistoryButtonProps) {
    const t = useGameT()
    const last = useGameStore(s => s.boardState?.moveHistory?.at(-1))
    // A goal starts the history again from the kick-off: the score says the match is
    // under way, so this is not its start, and the kick-off says who scored and who
    // kicks off (Story 8.8).
    const board = useGameStore(s => s.boardState)
    const label = last
        ? describeHistoryEntry(last, t, userSide, rivalName)
        : board && hasKickoffPeriod(board) ? describeKickoff(board, t, userSide, rivalName) : t('history.start')
    return (
        <button
            ref={ref}
            type="button"
            onClick={onClick}
            aria-expanded={open}
            aria-controls={open ? controls : undefined}
            title={label}
            data-testid="match-history-button"
            className={cn('h-11 flex-1 min-w-0 flex items-center justify-end gap-1 px-[8px] rounded-md font-inter text-xs text-fg-secondary hover:text-fg-primary hover:bg-bg-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-green', className)}
        >
            <span className="truncate">{label}</span>
            <span className="sr-only">{`, ${t('history.viewAll')}`}</span>
            <ChevronDown size={14} aria-hidden="true" className={cn('shrink-0 transition-transform motion-reduce:transition-none', open && 'rotate-180')} />
        </button>
    )
}

/**
 * Move and pass, grouped, shown except in a wait with its own note. They filter what
 * the board offers for the selected piece; without one, or when an action does not
 * apply, they stay in place, disabled.
 */
function ModeGroup({ isMyTurn }: { isMyTurn: boolean }) {
    const t = useGameT()
    const boardState = useGameStore(s => s.boardState)
    const selectedPieceId = useGameStore(s => s.selectedPieceId)
    const mode = useGameStore(s => s.interactionMode)
    const setMode = useGameStore(s => s.setInteractionMode)
    const nudgePassUsed = useGameStore(s => s.nudgePassUsed)

    const piece = boardState?.pieces.find(p => p.id === selectedPieceId)
    const ap = boardState?.actionPoints ?? 0
    // What the board would offer: a piece that already passed, or has nowhere to go,
    // gets no button to press.
    const playable = isMyTurn && !!piece && !!boardState && ap > 0 && piece.side === boardState.turn
    const canMove = playable && !piece.hasMovedThisTurn && getValidMoves(piece, boardState).length > 0
    const canPass = playable && boardState.ball.holderId === piece.id && getValidPasses(piece, boardState).length > 0
    // A pass already used by the piece with the ball (RI-38): the button stays
    // reachable, by pointer, touch and keyboard, and pressing it says why on the board
    // instead of doing nothing. The board asks the same question.
    const passUsed = playable && !canPass && !!passUsedReasonToExplain(piece, boardState)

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
                onClick={() => (passUsed ? nudgePassUsed() : toggle('pass'))}
                disabled={!canPass && !passUsed}
                aria-disabled={passUsed || undefined}
                data-pass-used={passUsed || undefined}
                aria-pressed={canPass && mode === 'pass'}
                className={cn(base, 'focus-visible:ring-pass-highlight text-pass-highlight', canPass && mode === 'pass'
                    ? 'bg-pass-highlight/10 border-pass-highlight'
                    : passUsed
                        // Looks as off as a disabled button: it explains, it does not act.
                        ? 'opacity-40 cursor-not-allowed bg-bg-surface border-border-subtle'
                        : 'bg-bg-surface border-border-subtle hover:bg-pass-highlight/5')}
            >
                <span className="w-4 h-4 inline-flex" aria-hidden="true"><Football /></span>{t('pass')}
            </button>
        </div>
    )
}

const otherSide = (side: Side): Side => (side === 'white' ? 'black' : 'white')

/**
 * The kick-off after a goal, as the history keeps it at the start of the period: who
 * scored, the score, who kicked off. The side that kicks off is the one that conceded
 * (`resolveGoal`), found from the turn count (`kickoffSide`), not from whose turn it is.
 */
export function describeKickoff(board: BoardState, t: GameTranslator, userSide: Side | null, rivalName?: string): string {
    const serving = kickoffSide(board)
    const mine = userSide !== null && serving === userSide
    const me = userSide ?? 'white'
    const them = otherSide(me)
    const name = userSide ? (rivalName?.trim() || t('scoreboard.rival')) : t(serving === 'white' ? 'teamWhite' : 'teamBlack')
    return t(`history.kickoff.${mine ? 'mine' : 'rival'}`, {
        name: `\u2068${name}\u2069`,
        score: `${board.score[me]} \u2212 ${board.score[them]}`,
    })
}

/**
 * One history entry as a sentence that says who did it: «Rookie interceptó en E6»,
 * «Pasaste a E4». An interception is told by the side that cut the pass; the
 * engine records it under the passer.
 */
export function describeHistoryEntry(entry: MoveHistoryEntry, t: GameTranslator, userSide: Side | null, rivalName?: string): string {
    const actor = entry.type === 'interception' ? otherSide(entry.pieceSide) : entry.pieceSide
    const values = {
        // Isolated (FSI … PDI): a right-to-left name does not reorder the squares around it.
        name: `\u2068${userSide ? (rivalName?.trim() || t('scoreboard.rival')) : t(actor === 'white' ? 'teamWhite' : 'teamBlack')}\u2069`,
        piece: t(`pieces.${SHORT_KEY[entry.pieceType]}`),
        from: entry.from ? squareName(entry.from) : '—',
        to: squareName(entry.to),
    }
    const who = userSide === actor ? 'mine' : 'rival'
    return t(`history.last.${who}.${entry.type}`, values)
}
