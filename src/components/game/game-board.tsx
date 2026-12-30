import { useGameStore } from '../../store/use-game-store'
import { useShallow } from 'zustand/react/shallow'
import { getValidMoves, getValidPasses, getPath, isInEnemyArea } from '@scriptonita/chess-football-engine'
import { cn } from '../../lib/utils'
import { newHistoryEntries } from '../../lib/history-diff'
import { passUsedReason, passUsedReasonToExplain, PASS_USED_REASON_MS } from '../../lib/pass-used'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import type { Target, Transition } from 'framer-motion'
import GamePiece from './game-piece'
import { BallHolderChip } from './ball-holder-chip'
import { KeyboardShortcutsButton } from './keyboard-shortcuts'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Side, Position, MoveHistoryEntry, Piece, LONG_KEY, squareName } from '@scriptonita/chess-football-engine'
import { BallOnSquare, Football } from './football'
import { GrassOverlay, PitchMarkings, pitchSquareClass } from './pitch'
import { FILE_LABELS, RANK_LABELS } from '@scriptonita/chess-football-engine'
import { Move } from 'lucide-react'
import { useGameT } from '../../i18n'
import { useGameLayout, useIsomorphicLayoutEffect } from './game-layout'
import { boardSize } from '../../lib/board-layout'

interface GameBoardProps {
    /** The side the player may move right now; `null` while they wait or watch. */
    userSide: Side | null
    /**
     * The side the board is seen from (Story 9.7). Keep it set for the whole match:
     * unlike `userSide`, it must not drop to `null` on the rival's turn, after a goal or
     * at the end, or the board turns back half a turn. Defaults to `userSide`.
     */
    perspective?: Side
    /** When true, render A-I / 1-12 coordinate guides around the board (tablet+ only). */
    showCoordinates?: boolean
    /** When true, the board is keyboard-operable (arrows move a cursor, Enter acts). */
    keyboardNav?: boolean
    /**
     * Row above the grid with the ball-holder chip and the keyboard shortcuts button.
     * Inside a GameLayout it is left out when the container is compact (a phone), where
     * its 52 px are better spent on squares. Pass `false` when the app renders
     * `BallHolderChip` and `KeyboardShortcutsList` itself so nothing is shown twice.
     */
    toolbar?: boolean
    /**
     * Forgive a near-miss on touch: with a piece selected, a tap on an empty,
     * non-target square that touches exactly ONE legal target resolves to that
     * target. A phone square is ~35–40 px — under the 44 px a fingertip needs — and
     * cannot be made bigger (9 files across the screen), so the miss is absorbed
     * instead. Never applies to mouse or keyboard, nor when the tap is ambiguous.
     * Opt-in: an app that sees unwanted plays turns it off without a release.
     */
    forgivingTaps?: boolean
    className?: string
}

// Board dimensions
const COLS = 9
const ROWS = 12

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

// Pieces and the ball are positioned with translate transforms instead of
// animating `left`/`top`: each wrapper is exactly one cell wide/tall, so a
// percentage translate of N×100% lands on cell N, and the animation runs on the
// compositor (no layout/paint per frame) — that is what makes the slide smooth.
//
// The board is seen from the player's side: playing black, it turns half a turn
// (black's back rank at the bottom, file I on the left), like turning a real board
// round. Model coordinates never change; only where a square is drawn does.
const screenCol = (x: number, flipped: boolean) => (flipped ? COLS - 1 - x : x)
const screenRow = (y: number, flipped: boolean) => (flipped ? y : ROWS - 1 - y)
const cellX = (x: number, flipped: boolean) => `${screenCol(x, flipped) * 100}%`
const cellY = (y: number, flipped: boolean) => `${screenRow(y, flipped) * 100}%`

// A click this soon after a touchstart is that touch's own synthesized click.
const TOUCH_CLICK_WINDOW_MS = 800

// Critically-damped springs (ratio ≈ 1.0): a firm push-off, a long glide and
// a soft landing with no bounce — a chip sliding across turf, not a rubber
// ball. Settles in roughly half a second regardless of distance, so a long
// rook run still reads as one motion. A carried ball uses the piece's curve
// so it never drifts ahead of or behind its holder; a free ball (pass) is
// lighter and snappier.
const PIECE_SLIDE = { type: 'spring' as const, stiffness: 190, damping: 28, mass: 1 }
const BALL_SLIDE  = { type: 'spring' as const, stiffness: 300, damping: 26, mass: 0.6 }

export default function GameBoard({ userSide, perspective, showCoordinates = false, keyboardNav = true, toolbar = true, forgivingTaps = false, className }: GameBoardProps) {
    // Seen from the player's side (Story 9.7): black plays from the bottom too.
    const flipped = (perspective ?? userSide) === 'black'
    /** The rank drawn at the top of the board. */
    const topY = flipped ? 0 : ROWS - 1
    const t = useGameT()
    const boardId = useId()

    // Inside a GameLayout the board is sized from the container: it tells the layout
    // what it draws around its squares and takes the square size back. No viewport
    // breakpoints (Story 8.1).
    const gameLayout = useGameLayout()
    const showToolbar = toolbar && !gameLayout?.layout.compact
    const setChrome = gameLayout?.setChrome
    useIsomorphicLayoutEffect(() => {
        if (!setChrome) return
        setChrome({ toolbar: showToolbar, coordinates: showCoordinates })
        // A board that leaves the layout stops reserving room for its extras.
        return () => setChrome({ toolbar: false, coordinates: false })
    }, [setChrome, showToolbar, showCoordinates])
    const cell = gameLayout?.layout.cell
    const frameWidth = cell === undefined ? undefined : boardSize(cell, { toolbar: showToolbar, coordinates: false }).width
    const outerWidth = cell === undefined ? undefined : boardSize(cell, { toolbar: showToolbar, coordinates: showCoordinates }).width
    const prefersReducedMotion = useReducedMotion()
    // Selector + useShallow: without it every `set` on the store re-renders all
    // 108 squares, including sets this component does not care about.
    const {
        boardState,
        selectedPieceId,
        interactionMode,
        setSelectedPieceId,
        setInteractionMode,
        movePiece,
        passBall,
        passUsedNudge,
        nudgePassUsed,
        hintAt,
    } = useGameStore(
        useShallow(s => ({
            boardState: s.boardState,
            selectedPieceId: s.selectedPieceId,
            interactionMode: s.interactionMode,
            setSelectedPieceId: s.setSelectedPieceId,
            setInteractionMode: s.setInteractionMode,
            movePiece: s.movePiece,
            passBall: s.passBall,
            hintAt: s.hintAt,
            passUsedNudge: s.passUsedNudge,
            nudgePassUsed: s.nudgePassUsed,
        })),
    )

    const [cursor, setCursor] = useState<Position | null>(null)
    const [disambiguateAt, setDisambiguateAt] = useState<Position | null>(null)
    const [invalidClickAt, setInvalidClickAt] = useState<(Position & { nonce: number }) | null>(null)
    const invalidClickNonceRef = useRef(0)
    const triggerInvalidClickShake = (x: number, y: number) => {
        invalidClickNonceRef.current += 1
        setInvalidClickAt({ x, y, nonce: invalidClickNonceRef.current })
    }
    const [hoveredPassAt, setHoveredPassAt] = useState<Position | null>(null)

    // The move-or-pass choice is placed by measure: a phone's board (268 px at 360 ×
    // 740) is narrower than two 44 px buttons with their labels centred on an inner
    // square allow. Centred on its square, slid sideways inside the pitch, above the
    // square or below it when only there is room. Measured again whenever the board
    // resizes (rotation, layout switch) while it is open.
    const intentRef = useRef<HTMLDivElement>(null)
    const layoutCell = gameLayout?.layout.cell
    const intentPlace = useInsidePitch(intentRef, disambiguateAt, layoutCell)
    const lastTouchAtRef = useRef(0)
    const gridRef = useRef<HTMLDivElement>(null)

    // The choice belongs to the board, the selection and the mode it was asked on: any
    // change (the turn passes, the rival plays, a mode is chosen) closes it. So does the
    // pass preview, which a touch never leaves: it was drawn from whoever got the ball next.
    useEffect(() => {
        setDisambiguateAt(null)
        setHoveredPassAt(null)
    }, [boardState, selectedPieceId, interactionMode])

    // Pieces currently travelling between squares (framer-motion drives the
    // slide; this only toggles the lift/shadow cue on GamePiece).
    const [movingIds, setMovingIds] = useState<ReadonlySet<string>>(() => new Set())
    const setMoving = (id: string, moving: boolean) =>
        setMovingIds(prev => {
            if (prev.has(id) === moving) return prev
            const next = new Set(prev)
            if (moving) next.add(id); else next.delete(id)
            return next
        })

    useEffect(() => {
        if (!invalidClickAt) return
        const id = setTimeout(() => setInvalidClickAt(null), 100)
        return () => clearTimeout(id)
    }, [invalidClickAt])

    const prevBallRef = useRef(boardState?.ball)
    const prevBall = prevBallRef.current
    useEffect(() => {
        prevBallRef.current = boardState?.ball
    })

    // §4: the rival's actions that reached the board together (an online turn after
    // a resync, a slow connection) are stepped through, origin and destination, so
    // they never read as a single jump. Actions already shown one by one (the bot's
    // turn, played state by state; a duel's moves, each broadcast on its own) are
    // not replayed again: only what arrived with this board counts (Story 8.5).
    const prevTurnRef = useRef(boardState?.turn)
    const prevHistoryRef = useRef(boardState?.moveHistory)
    const [replay, setReplay] = useState<{ steps: MoveHistoryEntry[]; index: number } | null>(null)
    useEffect(() => {
        const prevTurn = prevTurnRef.current
        const seen = prevHistoryRef.current
        prevTurnRef.current = boardState?.turn
        prevHistoryRef.current = boardState?.moveHistory
        // The first board (a match loaded) is not a turn that just arrived.
        if (!boardState || prevTurn === undefined || prevTurn === boardState.turn) return

        // Turn moved on again before a replay finished (e.g. a very fast
        // opponent turn) — the in-flight replay is now stale, drop it.
        if (boardState.turn !== userSide) {
            setReplay(null)
            return
        }
        if (prefersReducedMotion || userSide === null) return

        const lastEntry = boardState.moveHistory.at(-1)
        if (!lastEntry) return
        // Found by the identity of the last entry seen: the engine's history is a
        // sliding window, so its length says nothing once full.
        const steps = newHistoryEntries(seen, boardState.moveHistory).filter(
            m => m.turnNumber === lastEntry.turnNumber && m.pieceSide !== userSide,
        )
        if (steps.length > 1) setReplay({ steps, index: 0 })
    }, [boardState, userSide, prefersReducedMotion])

    useEffect(() => {
        if (!replay) return
        if (replay.index >= replay.steps.length - 1) {
            const id = setTimeout(() => setReplay(null), 350)
            return () => clearTimeout(id)
        }
        const id = setTimeout(() => setReplay(r => (r ? { ...r, index: r.index + 1 } : null)), 350)
        return () => clearTimeout(id)
    }, [replay])

    // `interactionMode` was written by both apps (their Move/Pass selector) and
    // read by nobody: the board highlighted every target regardless and still
    // popped the disambiguation popover. Honouring it turns that selector into
    // a real filter — and on touch, into a way to act without the popover.
    const validMoves = useMemo(() => {
        if (!boardState || interactionMode === 'pass') return []
        const sp = boardState.pieces.find(p => p.id === selectedPieceId)
        // Only the side to move has destinations: a selection the turn left behind
        // offers nothing to act on (Story 8.4).
        if (sp && sp.side === boardState.turn && (userSide === null || sp.side === userSide) && !sp.hasMovedThisTurn) {
            return getValidMoves(sp, boardState)
        }
        return []
    }, [boardState, selectedPieceId, interactionMode, userSide])

    const validPasses = useMemo(() => {
        if (!boardState || interactionMode === 'move') return []
        const sp = boardState.pieces.find(p => p.id === selectedPieceId)
        if (sp && sp.side === boardState.turn && (userSide === null || sp.side === userSide) && boardState.ball.holderId === sp.id) {
            return getValidPasses(sp, boardState)
        }
        return []
    }, [boardState, selectedPieceId, interactionMode, userSide])

    // RI-38 (Story 8.6): the player's piece that has the ball but already passed this
    // turn is offered no pass, and the board says why, next to it. Said when it is
    // selected and again at each try to pass with it (the panel's Pass, by pointer,
    // touch or keyboard; the P key): the same words whatever the way, and the board
    // does not change. The bubble stays a few seconds, then leaves the squares under
    // it to the moves the piece may still have.
    const selectedPiece = boardState?.pieces.find(p => p.id === selectedPieceId)
    const passReason = !replay && selectedPiece && (userSide === null || selectedPiece.side === userSide)
        ? passUsedReasonToExplain(selectedPiece, boardState)
        : null
    const [reasonOpen, setReasonOpen] = useState(false)
    // Each showing is news for a screen reader, even with the same words as the last.
    const [reasonShown, setReasonShown] = useState(0)
    useEffect(() => {
        if (!passReason) {
            setReasonOpen(false)
            return
        }
        setReasonOpen(true)
        setReasonShown(n => n + 1)
        const id = setTimeout(() => setReasonOpen(false), PASS_USED_REASON_MS)
        return () => clearTimeout(id)
    }, [passReason, selectedPieceId, passUsedNudge])
    const reasonAt = reasonOpen && passReason && selectedPiece ? selectedPiece.pos : null
    const reasonRef = useRef<HTMLDivElement>(null)
    const reasonPlace = useInsidePitch(reasonRef, reasonAt, layoutCell)
    const reasonText = passReason ? t(`passUsed.${passReason}`) : ''

    if (!boardState) return null

    const lastMove = boardState.lastMove
    const ball = boardState.ball
    const ballMoved =
        !!prevBall &&
        (prevBall.pos.x !== ball.pos.x || prevBall.pos.y !== ball.pos.y)
    const isPickupOnMove =
        !!prevBall &&
        !prevBall.holderId &&
        !!ball.holderId &&
        lastMove?.type === 'move' &&
        lastMove?.playerId === ball.holderId &&
        ballMoved

    const PICKUP_DURATION = 0.5
    const pickupCarrierId = isPickupOnMove ? ball.holderId : null
    let pickupProportion = 0.5
    if (isPickupOnMove && prevBall && lastMove?.from) {
        const totalSteps = Math.max(
            Math.abs(lastMove.to.x - lastMove.from.x),
            Math.abs(lastMove.to.y - lastMove.from.y),
        )
        const stepsToBall = Math.max(
            Math.abs(prevBall.pos.x - lastMove.from.x),
            Math.abs(prevBall.pos.y - lastMove.from.y),
        )
        pickupProportion = totalSteps > 0
            ? Math.min(0.85, Math.max(0.15, stepsToBall / totalSteps))
            : 0.5
    }

    // §8: Offside risk — ball carrier (non-king) in enemy area during user's turn
    const ballCarrier = ball.holderId
        ? boardState.pieces.find(p => p.id === ball.holderId) ?? null
        : null
    const isOffsideRisk =
        !!ballCarrier &&
        ballCarrier.type !== 'king' &&
        userSide !== null &&
        ballCarrier.side === userSide &&
        boardState.turn === userSide &&
        isInEnemyArea(ballCarrier.pos, ballCarrier.side)

    // §16: pass-trajectory preview — dashed line from the ball carrier to the
    // hovered valid-pass square, red if an opposing piece would intercept it.
    // Mirrors applyPass's own rules (game-engine.ts): the path INCLUDES the
    // destination (an enemy sitting there still intercepts/scores), and a
    // knight's pass only ever checks the destination — no traversal, since a
    // knight throw doesn't travel the straight/diagonal line getPath assumes.
    const passCarrier = boardState.pieces.find(p => p.id === selectedPieceId && boardState.ball.holderId === p.id) ?? null
    const trajectoryPath = (hoveredPassAt && passCarrier)
        ? (passCarrier.type === 'knight' ? [hoveredPassAt] : getPath(passCarrier.pos, hoveredPassAt))
        : null
    const trajectoryIntercepted = !!(trajectoryPath && passCarrier && trajectoryPath
        .some(sq => boardState.pieces.some(p => p.pos.x === sq.x && p.pos.y === sq.y && p.side !== passCarrier.side)))

    // The one legal target touching (x, y), or null when there is none or several:
    // a tap between two targets says nothing about which one was meant.
    const soleAdjacentTarget = (x: number, y: number): Position | null => {
        const near = [...validMoves, ...validPasses].filter(
            (t, i, all) =>
                Math.max(Math.abs(t.x - x), Math.abs(t.y - y)) === 1 &&
                all.findIndex(o => o.x === t.x && o.y === t.y) === i,
        )
        return near.length === 1 ? near[0] : null
    }

    const handleSquareClick = (x: number, y: number, fromTouch = false) => {
        if (replay) return // §4: don't act while the opponent-turn replay is playing
        setCursor(null)
        const isValidMove = validMoves.some(m => m.x === x && m.y === y)
        const isValidPass = validPasses.some(p => p.x === x && p.y === y)

        if (!isValidMove && !isValidPass && fromTouch && forgivingTaps && selectedPieceId) {
            const target = soleAdjacentTarget(x, y)
            if (target) {
                handleSquareClick(target.x, target.y)
                return
            }
        }

        if (isValidMove && isValidPass) {
            setDisambiguateAt({ x, y })
            return
        }
        if (isValidMove && selectedPieceId) {
            movePiece(selectedPieceId, { x, y })
            setDisambiguateAt(null)
            setInvalidClickAt(null)
        } else if (isValidPass) {
            passBall({ x, y })
            setDisambiguateAt(null)
            setInvalidClickAt(null)
        } else {
            // §16: subtle shake when a piece is selected but the target square
            // isn't a legal move/pass — no-op clicks on empty board stay silent.
            if (selectedPieceId) {
                triggerInvalidClickShake(x, y)
            }
            setDisambiguateAt(null)
        }
    }

    const handlePieceClick = (pieceId: string, x: number, y: number, e: React.MouseEvent) => {
        e.stopPropagation()
        if (replay) return // §4: don't act while the opponent-turn replay is playing
        const pieceAt = boardState.pieces.find(p => p.id === pieceId)
        if (!pieceAt) return

        const isValidMove = validMoves.some(m => m.x === x && m.y === y)
        const isValidPass = validPasses.some(p => p.x === x && p.y === y)

        if (isValidMove || isValidPass) {
            handleSquareClick(x, y)
        } else if (boardState.turn === pieceAt.side && userSide === pieceAt.side) {
            if (selectedPieceId === pieceAt.id) {
                setSelectedPieceId(null)
            } else {
                setSelectedPieceId(pieceAt.id)
            }
            setDisambiguateAt(null)
            setInvalidClickAt(null)
        } else if (selectedPieceId) {
            // §16: clicking an occupied square (own non-selectable or opponent
            // piece) that isn't a legal target is just as "invalid" as clicking
            // an illegal empty square — keep the feedback consistent.
            triggerInvalidClickShake(x, y)
            setDisambiguateAt(null)
        }
    }

    const defaultCursor = (): Position => {
        const sel = boardState.pieces.find(p => p.id === selectedPieceId)
        return sel ? { ...sel.pos } : { ...boardState.ball.pos }
    }

    const activate = (x: number, y: number) => {
        const pieceAt = boardState.pieces.find(p => p.pos.x === x && p.pos.y === y)
        if (pieceAt) {
            handlePieceClick(pieceAt.id, x, y, { stopPropagation() {} } as React.MouseEvent)
        } else {
            handleSquareClick(x, y)
        }
    }

    // The open choice, while its square still allows both for the selected piece.
    const choiceOpen = !!disambiguateAt && !!selectedPieceId
        && validMoves.some(m => m.x === disambiguateAt.x && m.y === disambiguateAt.y)
        && validPasses.some(p => p.x === disambiguateAt.x && p.y === disambiguateAt.y)

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (!keyboardNav || replay) return
        // A key on a control inside the grid (the move-or-pass buttons) is the
        // control's: Enter or Space presses it. Only M, P and Escape reach the board.
        if (e.target !== e.currentTarget && !['Escape', 'm', 'M', 'p', 'P'].includes(e.key)) return
        const step = (dx: number, dy: number) => {
            e.preventDefault()
            setCursor(c => {
                const base = c ?? defaultCursor()
                return { x: clamp(base.x + dx, 0, COLS - 1), y: clamp(base.y + dy, 0, ROWS - 1) }
            })
        }
        // Arrows move on screen: up is up for the player, whichever side they see from.
        const turn = flipped ? -1 : 1
        switch (e.key) {
            case 'ArrowUp':    step(0, turn); break
            case 'ArrowDown':  step(0, -turn); break
            case 'ArrowLeft':  step(-turn, 0); break
            case 'ArrowRight': step(turn, 0); break
            case 'Enter':
            case ' ': {
                e.preventDefault()
                const c = cursor ?? defaultCursor()
                activate(c.x, c.y)
                // A click drops the cursor; a key keeps it where the player acted, so the
                // next arrow starts from there and not from the selected piece.
                setCursor(c)
                break
            }
            // Bare M / P only: Cmd+P is Print and Ctrl+M is a browser shortcut,
            // and both used to resolve the popover behind the user's back.
            case 'm': case 'M':
                if (e.ctrlKey || e.metaKey || e.altKey) break
                if (choiceOpen && disambiguateAt && selectedPieceId) {
                    movePiece(selectedPieceId, disambiguateAt)
                    setDisambiguateAt(null)
                    gridRef.current?.focus()
                }
                break
            case 'p': case 'P':
                if (e.ctrlKey || e.metaKey || e.altKey) break
                if (choiceOpen && disambiguateAt) {
                    passBall(disambiguateAt)
                    setDisambiguateAt(null)
                    gridRef.current?.focus()
                } else if (passReason && !e.repeat) {
                    // A pass the piece no longer has: said again, nothing spent. A key
                    // held down says it once.
                    nudgePassUsed()
                }
                break
            case 'Escape':
                if (disambiguateAt) {
                    setDisambiguateAt(null)
                    // From one of its buttons, the focus goes back to the board.
                    if (e.target !== e.currentTarget) gridRef.current?.focus()
                } else {
                    setSelectedPieceId(null)
                    setInteractionMode(null)
                }
                break
        }
    }

    const cellId = (x: number, y: number) => `${boardId}-sq-${x}-${y}`

    /**
     * The square's accessible name: coordinate first (so a screen reader user
     * always knows where the cursor is), then what is on it, then why it is
     * highlighted. Fragments are joined with ", " rather than composed into one
     * template so every part stays independently translatable.
     */
    const squareLabel = (
        x: number,
        y: number,
        pieceAt: Piece | undefined,
        isValidMove: boolean,
        isValidPass: boolean,
    ) => {
        const square = squareName({ x, y })
        const ballHere = ball.pos.x === x && ball.pos.y === y
        const parts: string[] = []

        if (pieceAt) {
            const piece = t(`pieces.${LONG_KEY[pieceAt.type]}`)
            const team = pieceAt.side === 'white' ? t('teamWhite') : t('teamBlack')
            parts.push(t(ballHere ? 'square.pieceWithBall' : 'square.piece', { square, piece, team }))
        } else {
            parts.push(t(ballHere ? 'square.emptyWithBall' : 'square.empty', { square }))
        }

        if (isValidMove && isValidPass) parts.push(t('square.moveOrPassTarget'))
        else if (isValidMove) parts.push(t('square.moveTarget'))
        else if (isValidPass) parts.push(t('square.passTarget'))

        if (pieceAt && (userSide === null || pieceAt.side === userSide) && passUsedReason(pieceAt, boardState)) {
            parts.push(t('square.passUsed'))
        }
        if (pieceAt && pieceAt.id === selectedPieceId) parts.push(t('square.selected'))

        return parts.join(', ')
    }

    // One `role="row"` per rank. `display: contents` keeps the rows out of the
    // layout so the 9x12 CSS grid is unchanged — only the accessibility tree
    // gains the row structure `role="grid"` requires.
    const renderRows = () => {
        const rows = []
        // Screen order, top to bottom and left to right: the CSS grid places squares
        // in DOM order, so the rows and files come in the order the player sees them.
        for (let r = 0; r < ROWS; r++) {
            const y = flipped ? r : ROWS - 1 - r
            const squares = []
            for (let c = 0; c < COLS; c++) {
                const x = flipped ? COLS - 1 - c : c
                const isValidMove = validMoves.some(m => m.x === x && m.y === y)
                const isValidPass = validPasses.some(p => p.x === x && p.y === y)
                const isAmbiguous = isValidMove && isValidPass

                // §4: while a sequential replay is in progress, the highlighted
                // origin/destination trail follows the current replay step
                // instead of the real last move.
                const displayedLastMove = replay ? replay.steps[replay.index] : lastMove
                const isLastMoveOrigin = displayedLastMove?.from && displayedLastMove.from.x === x && displayedLastMove.from.y === y
                const isLastMoveDest   = displayedLastMove?.to   && displayedLastMove.to.x   === x && displayedLastMove.to.y   === y
                const isLastMove = isLastMoveOrigin || isLastMoveDest

                // §8: enemy goal area for offside warning
                const isEnemyGoalArea = userSide !== null
                    && (x >= 2 && x <= 6)
                    && (userSide === 'white' ? (y >= 10 && y <= 11) : (y >= 0 && y <= 1))

                const pieceAt = boardState.pieces.find(p => p.pos.x === x && p.pos.y === y)
                const isCursor = keyboardNav && cursor?.x === x && cursor?.y === y
                const isDisambiguateTarget = disambiguateAt?.x === x && disambiguateAt?.y === y
                const placed = intentPlace.at === disambiguateAt
                const shift = placed ? intentPlace.x : 0
                const below = placed ? intentPlace.below : y === topY

                squares.push(
                    <div
                        key={`${x}-${y}`}
                        id={cellId(x, y)}
                        role="gridcell"
                        aria-label={squareLabel(x, y, pieceAt, isValidMove, isValidPass)}
                        aria-selected={!!pieceAt && pieceAt.id === selectedPieceId}
                        // What the player can act on here, for an overlay to keep clear of
                        // (the first-match hint, Story 8.11): their pieces and the destinations.
                        data-playable={isValidMove || isValidPass ? 'target' : userSide !== null && pieceAt?.side === userSide ? 'piece' : undefined}
                        onClick={() => handleSquareClick(x, y, Date.now() - lastTouchAtRef.current < TOUCH_CLICK_WINDOW_MS)}
                        onMouseEnter={() => { if (isValidPass) setHoveredPassAt({ x, y }) }}
                        onMouseLeave={() => setHoveredPassAt(null)}
                        // The preview hung off onMouseEnter alone, so it never
                        // appeared on the touch devices that are most of the
                        // CrazyGames audience. A first touch previews the
                        // trajectory; handleSquareClick then confirms it.
                        onTouchStart={() => {
                            lastTouchAtRef.current = Date.now()
                            if (isValidPass) setHoveredPassAt({ x, y })
                        }}
                        className={cn(
                            pitchSquareClass(x, y),
                            "flex items-center justify-center cursor-pointer",
                            !isValidMove && !isValidPass && isLastMove && "bg-last-move-highlight/20",
                            // §8: pulsing warning ring on enemy goal area
                            isOffsideRisk && isEnemyGoalArea && !isValidMove && !isValidPass && "ring-2 ring-inset ring-warning/60",
                            // Move and pass used raw yellow-400/sky-400 here while
                            // the popover a few lines below used the
                            // move-highlight/pass-highlight tokens — two palettes
                            // for the same two concepts. One palette now: tokens.
                            isAmbiguous && "ring-[3px] ring-inset ring-move-highlight/90 bg-move-highlight/20",
                            !isAmbiguous && isValidMove && "ring-[3px] ring-inset ring-move-highlight/80 bg-move-highlight/15",
                            !isAmbiguous && isValidPass && "ring-[3px] ring-inset ring-pass-highlight/80 bg-pass-highlight/15",
                        )}
                    >
                        {/* Colour alone does not distinguish move from pass for a
                            colour-blind player, so the marks differ in shape too:
                            a filled dot moves, a hollow ring passes. */}
                        {!isAmbiguous && isValidMove && !pieceAt && (
                            <div data-testid="move-marker" className="w-3 h-3 rounded-full bg-move-highlight/65" />
                        )}
                        {!isAmbiguous && isValidPass && !pieceAt && (
                            <div data-testid="pass-marker" className="w-3.5 h-3.5 rounded-full border-2 border-pass-highlight/80" />
                        )}
                        {isAmbiguous && !pieceAt && (
                            <div className="flex items-center gap-0.5">
                                <div data-testid="move-marker" className="w-2.5 h-2.5 rounded-full bg-move-highlight/80" />
                                <div data-testid="pass-marker" className="w-2.5 h-2.5 rounded-full border-2 border-pass-highlight/90" />
                            </div>
                        )}

                        {isCursor && (
                            <div className="absolute inset-0 ring-2 ring-inset ring-white pointer-events-none z-20" aria-hidden="true" />
                        )}

                        {/* The square a first-match hint names (Story 8.11): the ball covers
                            the piece's symbol, so the square itself is pointed at. Drawn over
                            the piece, it takes no click: the piece stays playable. */}
                        {hintAt?.x === x && hintAt?.y === y && (
                            <div
                                data-testid="hint-marker"
                                aria-hidden="true"
                                // White with a dark halo: it reads on every pitch green, and is not the
                                // green selection ring nor the square keyboard cursor.
                                className="absolute inset-0.5 rounded-full ring-[3px] ring-white shadow-[0_0_0_6px_rgb(0_0_0/0.45)] motion-safe:animate-pulse pointer-events-none z-20"
                            />
                        )}

                        {isDisambiguateTarget && choiceOpen && selectedPieceId && (
                            // The square allows both: the player says which (RI-37). The same
                            // two choices by touch, click or keyboard (M / P), and the letters
                            // are on the buttons so the keyboard route is visible.
                            <div
                                role="group"
                                aria-label={t('square.chooseIntent', { square: squareName({ x, y }) })}
                                data-testid="intent-popover"
                                className={cn(
                                    "absolute z-[60] flex gap-1 bg-bg-secondary border border-border-subtle rounded-md p-1 shadow-xl pointer-events-auto whitespace-nowrap",
                                    // Centred on the square, above it (below on the top row); the
                                    // layout effect then slides it inside the board, which clips
                                    // (`overflow-hidden`, for its rounded corners).
                                    "left-1/2 -translate-x-1/2",
                                    below ? "top-full mt-1" : "bottom-full mb-1",
                                )}
                                style={{ marginLeft: shift, maxWidth: placed ? intentPlace.maxWidth : undefined }}
                                ref={intentRef}
                                onClick={e => e.stopPropagation()}
                            >
                                <button
                                    type="button"
                                    aria-keyshortcuts="M"
                                    className="min-h-11 min-w-11 flex items-center gap-1.5 px-3 rounded text-xs font-semibold font-inter text-move-highlight bg-move-highlight/10 hover:bg-move-highlight/20 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-green"
                                    onClick={() => { movePiece(selectedPieceId, { x, y }); setDisambiguateAt(null) }}
                                >
                                    <Move size={12} strokeWidth={2} aria-hidden="true" />
                                    {t('move')}
                                    <kbd aria-hidden="true" className="font-mono text-[10px] leading-none rounded border border-border-subtle px-1 py-0.5">M</kbd>
                                </button>
                                <button
                                    type="button"
                                    aria-keyshortcuts="P"
                                    className="min-h-11 min-w-11 flex items-center gap-1.5 px-3 rounded text-xs font-semibold font-inter text-pass-highlight bg-pass-highlight/10 hover:bg-pass-highlight/20 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-green"
                                    onClick={() => { passBall({ x, y }); setDisambiguateAt(null) }}
                                >
                                    <span className="w-3 h-3 inline-flex" aria-hidden="true"><Football /></span>
                                    {t('pass')}
                                    <kbd aria-hidden="true" className="font-mono text-[10px] leading-none rounded border border-border-subtle px-1 py-0.5">P</kbd>
                                </button>
                            </div>
                        )}

                        {reasonAt && reasonAt.x === x && reasonAt.y === y && (
                            // Why this piece offers no pass, next to it (RI-38). Seen, not
                            // read twice: the live region below says it. Clicks go through
                            // to the squares under it.
                            <div
                                ref={reasonRef}
                                aria-hidden="true"
                                data-testid="pass-used-reason"
                                className={cn(
                                    "absolute z-[60] w-max max-w-[15rem] pointer-events-none rounded-md border border-pass-highlight/60 bg-bg-secondary px-2 py-1 shadow-xl",
                                    "font-inter text-xs leading-snug text-text-primary text-center whitespace-normal",
                                    "left-1/2 -translate-x-1/2",
                                    (reasonPlace.at === reasonAt ? reasonPlace.below : y === topY) ? "top-full mt-1" : "bottom-full mb-1",
                                )}
                                style={{
                                    marginLeft: reasonPlace.at === reasonAt ? reasonPlace.x : 0,
                                    // The pitch's width, measured, never wider than its 15rem.
                                    maxWidth: reasonPlace.at === reasonAt && reasonPlace.maxWidth !== undefined ? `min(15rem, ${reasonPlace.maxWidth}px)` : undefined,
                                }}
                            >
                                {reasonText}
                            </div>
                        )}
                    </div>
                )
            }
            rows.push(
                <div key={`row-${y}`} role="row" className="contents">
                    {squares}
                </div>,
            )
        }
        return rows
    }

    const board = (
        <div
            data-testid="board-root"
            className={cn(
                // The frame was hardcoded #1a3317 in three files, hand-tuned for
                // the webapp's darker grass and visibly wrong against the
                // CrazyGames pitch. It is a token now (see README). Same frame at
                // every size: its 4 px are part of the layout's arithmetic. Padding, not a border:
                // what clips the rounded corners must not cut the touchline, half over it.
                // `transition-none`, like the slot it is in: were it a frame late, what is laid over
                // the board would measure it at its old size.
                "mx-auto bg-field-frame overflow-hidden rounded-xl shadow-2xl p-[4px] transition-none",
                frameWidth === undefined && "w-full",
                !showCoordinates && className,
            )}
            style={showCoordinates || frameWidth === undefined ? undefined : { width: frameWidth }}
        >
            {/* §12: board toolbar, in its own row above the grid so nothing here ever
                overlaps a playable square. Left: persistent ball-holder chip. Right:
                keyboard-shortcuts legend, when the board is keyboard-operable. Apps with
                a panel can opt out (toolbar={false}) and place both components there. */}
            {showToolbar && (
                <div className="flex items-center justify-between gap-2 px-2.5 py-1" data-testid="board-toolbar">
                    <BallHolderChip />

                    {keyboardNav && <KeyboardShortcutsButton />}
                </div>
            )}

            <div className="relative" data-board-pitch style={{ containerType: 'inline-size' }}>
                {/* `role="grid"` sits on the grid element itself, not on the
                    wrapper: the wrapper also holds the toolbar, and a button is
                    not a valid child of a grid. It replaces the previous
                    `role="application"`, which suppressed the screen reader's
                    reading mode without offering any structure in exchange. */}
                <div
                    ref={gridRef}
                    role="grid"
                    aria-label={t('boardAriaLabel')}
                    aria-rowcount={ROWS}
                    aria-colcount={COLS}
                    className={cn(
                        "grid grid-cols-9 gap-[1px]",
                        keyboardNav && "focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-green",
                    )}
                    {...(keyboardNav
                        ? {
                            tabIndex: 0,
                            onKeyDown: handleKeyDown,
                            'aria-activedescendant': cursor ? cellId(cursor.x, cursor.y) : undefined,
                        }
                        : {})}
                >
                    {renderRows()}
                </div>

                {/* The choice is asked where the focus is not (the grid keeps it): say it. */}
                <p className="sr-only" role="status" aria-live="polite">
                    {choiceOpen && disambiguateAt ? t('square.chooseIntent', { square: squareName(disambiguateAt) }) : ''}
                </p>
                {/* Why the selected piece has no pass, said on selection and at each try.
                    A no-break space on every other showing makes the same words news again. */}
                <p className="sr-only" role="status" aria-live="polite" data-testid="pass-used-status">
                    {reasonAt ? `${reasonText}${reasonShown % 2 ? '' : '\u00a0'}` : ''}
                </p>

                {/* Turf grain + stadium light: decorative, click-through. */}
                <GrassOverlay />

                {/* Chalk pitch lines — static, so the browser caches the filter as its own layer. */}
                <PitchMarkings />

                {/* Dynamic board-space overlays live in their own <svg> so hover
                    repaints never re-run the chalk filter above. */}
                <svg
                    viewBox="0 0 9 12"
                    preserveAspectRatio="none"
                    className="absolute inset-0 w-full h-full pointer-events-none"
                    aria-hidden="true"
                >
                    {hoveredPassAt && passCarrier && (
                        <line
                            data-testid="pass-trajectory-line"
                            x1={screenCol(passCarrier.pos.x, flipped) + 0.5}
                            y1={screenRow(passCarrier.pos.y, flipped) + 0.5}
                            x2={screenCol(hoveredPassAt.x, flipped) + 0.5}
                            y2={screenRow(hoveredPassAt.y, flipped) + 0.5}
                            stroke={trajectoryIntercepted ? 'var(--danger)' : 'var(--pass-highlight)'}
                            strokeWidth="0.08"
                            strokeDasharray="0.15 0.1"
                            strokeLinecap="round"
                        />
                    )}
                </svg>

                {/* Visual layer only: every piece is already announced by its
                    grid cell, so exposing it twice would double the board. */}
                <div className="absolute inset-0 pointer-events-none" data-testid="pieces-layer" aria-hidden="true">
                    <AnimatePresence mode="sync">
                        {boardState.pieces.map(piece => {
                            const isPickupCarrier = pickupCarrierId === piece.id
                            const pieceTransition = isPickupCarrier
                                ? { duration: PICKUP_DURATION, ease: 'linear' as const }
                                : PIECE_SLIDE
                            return (
                                <motion.div
                                    key={piece.id}
                                    data-piece-id={piece.id}
                                    initial={false}
                                    animate={{ x: cellX(piece.pos.x, flipped), y: cellY(piece.pos.y, flipped) }}
                                    transition={pieceTransition}
                                    onAnimationStart={() => setMoving(piece.id, true)}
                                    onAnimationComplete={() => setMoving(piece.id, false)}
                                    style={{
                                        position: 'absolute',
                                        left: 0,
                                        top: 0,
                                        width: `${100 / COLS}%`,
                                        height: `${100 / ROWS}%`,
                                        willChange: 'transform',
                                    }}
                                    className="flex items-center justify-center pointer-events-auto"
                                >
                                    <GamePiece
                                        piece={piece}
                                        isSelected={selectedPieceId === piece.id}
                                        hasBall={boardState.ball.holderId === piece.id}
                                        isMoving={movingIds.has(piece.id)}
                                        onClick={(e: React.MouseEvent) => handlePieceClick(piece.id, piece.pos.x, piece.pos.y, e)}
                                    />
                                </motion.div>
                            )
                        })}
                    </AnimatePresence>

                    {(() => {
                        const targetX = cellX(ball.pos.x, flipped)
                        const targetY = cellY(ball.pos.y, flipped)
                        let animate: Target
                        let transition: Transition
                        if (isPickupOnMove && prevBall) {
                            const prevX = cellX(prevBall.pos.x, flipped)
                            const prevY = cellY(prevBall.pos.y, flipped)
                            const pulseStart = Math.max(0.05, pickupProportion - 0.06)
                            animate = {
                                x: [prevX, prevX, prevX, targetX],
                                y: [prevY, prevY, prevY, targetY],
                                scale: [1, 1, 1.35, 1],
                            }
                            transition = { duration: PICKUP_DURATION, times: [0, pulseStart, pickupProportion, 1], ease: 'linear' }
                        } else {
                            animate = { x: targetX, y: targetY, scale: 1 }
                            transition = ball.holderId ? PIECE_SLIDE : BALL_SLIDE
                        }
                        return (
                            <motion.div
                                key="ball"
                                initial={false}
                                animate={animate}
                                transition={transition}
                                style={{
                                    position: 'absolute',
                                    left: 0,
                                    top: 0,
                                    width: `${100 / COLS}%`,
                                    height: `${100 / ROWS}%`,
                                    // Under the move-or-pass choice and the reason a pass is
                                    // used (z-[60]): a ball beside them must not cover them.
                                    zIndex: 50,
                                    willChange: 'transform',
                                }}
                                className="pointer-events-none"
                            >
                                <BallOnSquare held={!!ball.holderId} />
                            </motion.div>
                        )
                    })()}

                    {/* §16: subtle shake feedback on an illegal move/pass target */}
                    {invalidClickAt && (
                        <motion.div
                            key={invalidClickAt.nonce}
                            data-testid="invalid-action-shake"
                            aria-hidden="true"
                            initial={false}
                            animate={prefersReducedMotion ? { opacity: [0.9, 0] } : { x: [0, -3, 3, -3, 3, 0] }}
                            transition={{ duration: 0.08 }}
                            style={{
                                position: 'absolute',
                                left: `${(screenCol(invalidClickAt.x, flipped) / COLS) * 100}%`,
                                top: `${(screenRow(invalidClickAt.y, flipped) / ROWS) * 100}%`,
                                width: `${100 / COLS}%`,
                                height: `${100 / ROWS}%`,
                            }}
                            className="ring-2 ring-inset ring-danger/70 rounded-sm"
                        />
                    )}
                </div>

                {/* §8: Offside warning chip overlaid on board bottom */}
                {isOffsideRisk && (
                    <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 px-3 py-1.5 bg-warning/20 border border-warning/50 rounded-full font-inter text-xs font-semibold text-warning pointer-events-none whitespace-nowrap backdrop-blur-sm">
                        ⚠ {t('offsideWarning')}
                    </div>
                )}

            </div>
        </div>
    )

    if (!showCoordinates) return board

    const ranksTopToBottom = flipped ? [...RANK_LABELS] : [...RANK_LABELS].reverse()
    const filesLeftToRight = flipped ? [...FILE_LABELS].reverse() : [...FILE_LABELS]
    return (
        <div className={cn('mx-auto transition-none', outerWidth === undefined && 'w-full', className)} style={outerWidth === undefined ? undefined : { width: outerWidth }}>
            <div
                className="grid gap-1 select-none"
                style={{
                    gridTemplateColumns: '20px 1fr 20px',
                    gridTemplateRows: '14px 1fr 14px',
                }}
            >
                <span aria-hidden="true" />
                <FileRow files={filesLeftToRight} />
                <span aria-hidden="true" />

                <RankColumn ranks={ranksTopToBottom} />
                <div>{board}</div>
                <RankColumn ranks={ranksTopToBottom} />

                <span aria-hidden="true" />
                <FileRow files={filesLeftToRight} />
                <span aria-hidden="true" />
            </div>
        </div>
    )
}

function FileRow({ files }: { files: readonly string[] }) {
    return (
        <div className="grid grid-cols-9 gap-[1px] px-[2px]">
            {files.map(f => (
                <span key={f} aria-hidden="true" className="flex items-center justify-center font-mono text-[9px] text-fg-muted/80 uppercase tracking-[0.5px]">
                    {f}
                </span>
            ))}
        </div>
    )
}

function RankColumn({ ranks }: { ranks: readonly number[] }) {
    return (
        <div className="grid grid-rows-12 gap-[1px] py-[2px]">
            {ranks.map(r => (
                <span key={r} aria-hidden="true" className="flex items-center justify-center font-mono text-[9px] text-fg-muted/80 tabular-nums">
                    {r}
                </span>
            ))}
        </div>
    )
}

type InsidePitch = { at: Position | null, x: number, below: boolean, maxWidth?: number }

/**
 * Places a bubble anchored to a square inside the pitch, by measure: a phone's board
 * (268 px at 360 × 740) is narrower than the bubbles centred on an inner square allow.
 * Centred on its square, slid sideways inside the pitch, above the square or below it
 * when only there is room. Measured again whenever the board resizes (rotation, layout
 * switch) while it shows. `at` is null while nothing is shown.
 */
function useInsidePitch(ref: React.RefObject<HTMLDivElement | null>, at: Position | null, layoutCell: unknown): InsidePitch {
    const [place, setPlace] = useState<InsidePitch>({ at: null, x: 0, below: false })
    useIsomorphicLayoutEffect(() => {
        const el = ref.current
        const square = el?.parentElement
        const pitch = el?.closest<HTMLElement>('[data-board-pitch]')
        if (!el || !square || !pitch || !at) return
        const measure = () => {
            // Screen px per CSS px: an ancestor's transform scales the rects, not the margin.
            const scale = el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1
            const c = square.getBoundingClientRect()
            const f = pitch.getBoundingClientRect()
            const margin = 4 * scale
            const maxWidth = Math.max(0, f.width / scale - 8)
            const w = Math.min(el.offsetWidth, maxWidth) * scale
            const h = el.offsetHeight * scale
            const centred = c.left + c.width / 2 - w / 2
            const left = Math.max(f.left + margin, Math.min(centred, f.right - margin - w))
            const roomAbove = c.top - margin - h >= f.top + margin
            const roomBelow = c.bottom + margin + h <= f.bottom - margin
            const next = { at, x: Math.round((left - centred) / scale), below: !roomAbove && roomBelow, maxWidth }
            setPlace(prev => (prev.at === at && prev.x === next.x && prev.below === next.below && prev.maxWidth === next.maxWidth ? prev : next))
        }
        measure()
        if (typeof ResizeObserver === 'undefined') return
        const ro = new ResizeObserver(measure)
        ro.observe(pitch)
        // The bubble too: once capped to the pitch it may wrap onto more lines, and
        // the side it opens on must be chosen with its final height.
        ro.observe(el)
        return () => ro.disconnect()
    }, [at, layoutCell])
    return place
}
