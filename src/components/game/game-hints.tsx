import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { LONG_KEY, hasPassedThisTurn, squareName, type Side } from '@scriptonita/chess-football-engine'
import { useGameStore } from '../../store/use-game-store'
import { useGameT } from '../../i18n'
import { cn } from '../../lib/utils'

/**
 * The situations a first-time player gets one sentence about, the first time
 * each one happens. Ordered from most to least specific: when several apply at
 * once, the first one not yet seen wins.
 *
 * Story 8.11 (RI-44): the first one is `ballHolder`, which names the piece with the
 * ball and its square and marks that square on the board (the ball covers the
 * piece's symbol); `actionPoints` explains what an action costs after the first one,
 * while nothing is selected (a selection's own hint goes first).
 */
export const GAME_HINT_IDS = ['lastActionPoint', 'hasBall', 'selectPiece', 'actionPoints', 'ballHolder', 'start'] as const

export type GameHintId = (typeof GAME_HINT_IDS)[number]

interface GameHintsProps {
    /** The side the player controls; hints only show on that side's turn. */
    userSide: Side | null
    /** Hints the player has already been shown — the app owns where this lives. */
    seen: readonly GameHintId[]
    /** Called once per hint, when it is dismissed or its situation has passed. */
    onSeen: (id: GameHintId) => void
    /**
     * `auto` (Story 8.11): the hint sits on the board's top or bottom edge, whichever
     * covers fewer of the player's playable squares (their pieces and the current
     * destinations); the host then positions only the sides (e.g. `absolute inset-x-2`).
     * Without it the host's `className` places the hint, as before.
     */
    placement?: 'auto'
    className?: string
}

/**
 * Contextual, dismissible one-liners that teach the game while it is being
 * played, instead of asking a new player to read the rules first. Reads the
 * game store to recognise each situation; the host app decides when to mount
 * it (e.g. only during the first match) and where to persist `seen`.
 */
export function GameHints({ userSide, seen, onSeen, placement, className }: GameHintsProps) {
    const t = useGameT()
    const boardState = useGameStore(s => s.boardState)
    const selectedPieceId = useGameStore(s => s.selectedPieceId)
    const setHintAt = useGameStore(s => s.setHintAt)
    // Closed or outlived during this mount. Kept locally as well as reported, so a
    // hint never flickers back while the app persists `seen` asynchronously.
    const [done, setDone] = useState<readonly GameHintId[]>([])

    const myTurn = !!boardState && userSide !== null && boardState.turn === userSide
    const selected = myTurn ? boardState.pieces.find(p => p.id === selectedPieceId) : undefined
    const holder = myTurn ? boardState.pieces.find(p => p.id === boardState.ball.holderId) : undefined
    const ownHolder = holder && boardState && holder.side === userSide && !hasPassedThisTurn(holder, boardState) ? holder : undefined
    const applies: Record<GameHintId, boolean> = {
        // Not on every turn of a match played at 1 point: there, nothing was spent.
        lastActionPoint: myTurn && boardState.actionPoints === 1 && (boardState.maxActionPoints ?? 2) > 1,
        // After the first action of a turn: what it cost, and what is left.
        // A board without its maximum (an old save) cannot tell a spent point: no hint.
        actionPoints: myTurn && boardState.maxActionPoints !== undefined && boardState.actionPoints > 1 && boardState.actionPoints < boardState.maxActionPoints,
        // «Blue rings: possible passes» is not said of a holder that already passed:
        // it has no rings, and the board says why (Story 8.6).
        hasBall: !!selected && boardState?.ball.holderId === selected.id && !hasPassedThisTurn(selected, boardState),
        selectPiece: !!selected,
        // The player's own piece has the ball and nothing is selected: find it.
        ballHolder: !selected && !!ownHolder,
        // The objective, while the player has no ball to be pointed at: with it,
        // `ballHolder` says the same, and dismissing it would only bring this back.
        start: myTurn && !selected && !ownHolder,
    }
    const current = GAME_HINT_IDS.find(id => applies[id] && !seen.includes(id) && !done.includes(id)) ?? null
    const values: Record<string, string | number> = {}
    if (current === 'ballHolder' && ownHolder) {
        // In the middle of a sentence: lower case, as in the notices (Story 8.7).
        values.piece = t(`pieces.${LONG_KEY[ownHolder.type]}`).toLocaleLowerCase()
        values.square = squareName(ownHolder.pos)
    }
    if (current === 'actionPoints' && boardState) values.count = boardState.actionPoints

    // The board marks the square the hint names; nothing else on the board changes.
    const hintAt = current === 'ballHolder' && ownHolder ? ownHolder.pos : null
    // After every render, not only when the square changes: a reset() from outside (a
    // new match on the same square) clears the store's mark, and this puts it back.
    // `setHintAt` changes nothing when the value is the same.
    useEffect(() => { setHintAt(hintAt) })
    useEffect(() => () => setHintAt(null), [setHintAt])

    // The live region exists one render before its first words, so they are announced
    // (a region added together with its text is often not read).
    const [ready, setReady] = useState(false)
    useEffect(() => { setReady(true) }, [])
    const shown = ready ? current : null

    // `auto`: the edge that covers fewer of the player's playable squares.
    const regionRef = useRef<HTMLDivElement>(null)
    const [edge, setEdge] = useState<'top' | 'bottom'>('bottom')
    // On the edge it still covers some of them (both edges hold something the player
    // can act on): the box lets taps through to the board and lets it show through.
    const [covering, setCovering] = useState(false)
    const measureRef = useRef(() => {})
    measureRef.current = () => {
        const region = regionRef.current
        const box = region?.firstElementChild?.getBoundingClientRect()
        const host = region?.parentElement
        const area = host?.getBoundingClientRect()
        if (!box || !area || !host || !box.height) return
        const reach = box.height + 8
        // A destination counts double: it is what the player is about to choose.
        const weight = (from: number, to: number) => [...host.querySelectorAll<HTMLElement>('[data-playable]')]
            .filter(c => { const r = c.getBoundingClientRect(); return r.bottom > from && r.top < to && r.right > box.left && r.left < box.right })
            .reduce((n, c) => n + (c.dataset.playable === 'target' ? 2 : 1), 0)
        const top = weight(area.top, area.top + reach)
        const bottom = weight(area.bottom - reach, area.bottom)
        setEdge(top < bottom ? 'top' : 'bottom')
        setCovering(Math.min(top, bottom) > 0)
    }
    // Again on every board, selection or text, and whenever the board or the box
    // changes size (a rotation, a wrapped line).
    useLayoutEffect(() => {
        if (placement === 'auto' && shown) measureRef.current()
    }, [placement, shown, boardState, selectedPieceId])
    useEffect(() => {
        const region = regionRef.current
        if (placement !== 'auto' || !shown || !region?.parentElement || typeof ResizeObserver === 'undefined') return
        const observer = new ResizeObserver(() => measureRef.current())
        observer.observe(region.parentElement)
        if (region.firstElementChild) observer.observe(region.firstElementChild)
        return () => observer.disconnect()
    }, [placement, shown])

    const onSeenRef = useRef(onSeen)
    onSeenRef.current = onSeen
    const markSeen = (id: GameHintId) => {
        setDone(d => (d.includes(id) ? d : [...d, id]))
        onSeenRef.current(id)
    }

    // A hint whose situation has passed did its job: the player has now seen
    // what it described, so it must not come back the next time.
    const shownRef = useRef<GameHintId | null>(null)
    useEffect(() => {
        const prev = shownRef.current
        shownRef.current = current
        if (prev && prev !== current && !done.includes(prev)) markSeen(prev)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [current])

    return (
        <div
            ref={regionRef}
            role="status"
            aria-live="polite"
            aria-atomic="true"
            data-edge={placement === 'auto' ? edge : undefined}
            data-covering={placement === 'auto' && covering ? '' : undefined}
            className={cn('pointer-events-none flex justify-center', placement === 'auto' && (edge === 'top' ? 'top-2' : 'bottom-2'), className)}
        >
            {shown && (
                <div
                    data-testid="game-hint"
                    data-hint={shown}
                    className={cn(
                        'flex items-center gap-1 max-w-sm pl-4 pr-0.5 rounded-xl border border-border-subtle shadow-lg',
                        // Over a square the player can act on: taps go through (only the
                        // close button takes them) and the square shows through.
                        placement === 'auto' && covering ? 'pointer-events-none bg-bg-secondary/70' : 'pointer-events-auto bg-bg-secondary/95 backdrop-blur-sm',
                    )}
                >
                    <p className="py-2 font-inter text-sm leading-snug text-fg-primary">{t(`hints.${shown}`, values)}</p>
                    <button
                        type="button"
                        onClick={() => markSeen(shown)}
                        aria-label={t('hints.dismiss')}
                        className="pointer-events-auto shrink-0 w-11 h-11 flex items-center justify-center rounded-full text-fg-muted hover:text-fg-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-green"
                    >
                        <X size={16} aria-hidden="true" />
                    </button>
                </div>
            )}
        </div>
    )
}
