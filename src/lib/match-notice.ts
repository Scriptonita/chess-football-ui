import type { BoardState, PieceType, Position, Side } from '@scriptonita/chess-football-engine'
import { newHistoryEntries } from './history-diff'

/** What changed the possession or the turn, as the panel says it (RI-40, UX-DR-I5). */
export type MatchNoticeKind = 'interception' | 'offside' | 'kingMustPass' | 'kingReleased'

export interface MatchNotice {
    kind: MatchNoticeKind
    /**
     * Whose deed or duty it is: the side that cut the pass, the side that was
     * offside, the side whose king must pass or dropped the ball.
     */
    side: Side
    /** The piece the notice is about, for its «Caballo · C5» line. */
    pieceType: PieceType
    /** Where: the square of that piece, or where a dropped ball lies. */
    square: Position
    /** Offside only: where the offending piece ended its turn with the ball. */
    from?: Position
}

const at = (p: Position) => `${p.x},${p.y}`

/**
 * The notice a board change brings, if any (Story 8.7). Only the engine's own
 * outcomes are told, read from the boards before and after:
 *
 * - an interception (a history entry: the passer's side, `to` where it was cut);
 * - an offside (a history entry: the offender, `from` where it ended its turn,
 *   `to` the rival king that gets the ball);
 * - a king that must pass, when its side's turn begins with the duty and the
 *   ball, never before;
 * - a king that dropped the ball because it did not pass in time (the engine's
 *   release at the end of that turn).
 *
 * New entries are found by identity (`newHistoryEntries`), so a full, sliding
 * history and several actions arriving together (a resync) still count.
 */
export function deriveMatchNotice(prev: BoardState | null | undefined, next: BoardState): MatchNotice | null {
    if (!prev || prev === next) return null
    const fresh = newHistoryEntries(prev.moveHistory, next.moveHistory)

    // The king that kept the ball past its warning drops it as its turn ends. A king
    // that passed on its last AP leaves the same board behind (a loose ball, the king
    // blocked): its pass in the history tells the two apart.
    if (prev.kingMustRelease === prev.turn && next.turn !== prev.turn) {
        const king = prev.pieces.find(p => p.type === 'king' && p.side === prev.turn)
        const passed = fresh.some(e => e.pieceType === 'king' && e.pieceSide === prev.turn && (e.type === 'pass' || e.type === 'goal'))
        if (king && !passed && prev.ball.holderId === king.id && next.ball.holderId === null && next.keeperBlockedId === king.id) {
            return { kind: 'kingReleased', side: prev.turn, pieceType: 'king', square: next.ball.pos }
        }
    }

    for (let i = fresh.length - 1; i >= 0; i--) {
        const entry = fresh[i]
        if (entry.type === 'interception') {
            // The cutter still stands where it cut the pass, unless later actions arrived
            // with it (a resync): then which piece it was is not known, and nothing is said.
            const cutter = next.pieces.find(p => p.pos.x === entry.to.x && p.pos.y === entry.to.y && p.side !== entry.pieceSide)
            if (!cutter) return null
            return { kind: 'interception', side: cutter.side, pieceType: cutter.type, square: entry.to }
        }
        if (entry.type === 'offside') {
            return {
                kind: 'offside',
                side: entry.pieceSide,
                pieceType: 'king',
                square: entry.to,
                from: entry.from,
            }
        }
    }

    // The duty, said as that side's turn begins, while its king still has the ball.
    if (next.kingMustRelease === next.turn && prev.turn !== next.turn) {
        const king = next.pieces.find(p => p.type === 'king' && p.side === next.turn)
        if (king && next.ball.holderId === king.id) {
            return { kind: 'kingMustPass', side: next.turn, pieceType: 'king', square: king.pos }
        }
    }
    return null
}

/** Whether the turn changed hands (or a new turn began) between two boards. */
export function isTurnChange(prev: BoardState | null | undefined, next: BoardState | null | undefined): boolean {
    if (!prev || !next) return prev !== next
    return prev.turn !== next.turn || (prev.turnNumber ?? 1) !== (next.turnNumber ?? 1)
}

/**
 * Whether a board change is an action (or a new turn). A selection or a move/pass
 * mode changes no board, so it never is one; an echo of the same board (a resync,
 * a duel's save coming back) is not one either.
 */
export function isNextAction(prev: BoardState | null | undefined, next: BoardState | null | undefined): boolean {
    if (!prev || !next) return prev !== next
    if (prev === next) return false
    if (isTurnChange(prev, next)) return true
    const a = prev.moveHistory?.at(-1)
    const b = next.moveHistory?.at(-1)
    if (!a || !b) return a !== b
    return a.at !== b.at || a.type !== b.type || at(a.to) !== at(b.to)
}
