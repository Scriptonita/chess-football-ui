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
    /** Identity of the event, so the same notice is not said twice. */
    key: string
}

const other = (side: Side): Side => (side === 'white' ? 'black' : 'white')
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

    // The king that kept the ball past its warning drops it as its turn ends.
    if (prev.kingMustRelease === prev.turn && next.turn !== prev.turn) {
        const king = prev.pieces.find(p => p.type === 'king' && p.side === prev.turn)
        if (king && prev.ball.holderId === king.id && next.ball.holderId === null && next.keeperBlockedId === king.id) {
            return { kind: 'kingReleased', side: prev.turn, pieceType: 'king', square: next.ball.pos, key: `kingReleased:${prev.turnNumber ?? 1}:${at(next.ball.pos)}` }
        }
    }

    const fresh = newHistoryEntries(prev.moveHistory, next.moveHistory)
    for (let i = fresh.length - 1; i >= 0; i--) {
        const entry = fresh[i]
        if (entry.type === 'interception') {
            const cutter = next.pieces.find(p => p.pos.x === entry.to.x && p.pos.y === entry.to.y && p.side !== entry.pieceSide)
            return {
                kind: 'interception',
                side: other(entry.pieceSide),
                pieceType: cutter?.type ?? entry.pieceType,
                square: entry.to,
                key: `interception:${entry.at}:${at(entry.to)}`,
            }
        }
        if (entry.type === 'offside') {
            return {
                kind: 'offside',
                side: entry.pieceSide,
                pieceType: 'king',
                square: entry.to,
                from: entry.from,
                key: `offside:${entry.at}:${entry.from ? at(entry.from) : ''}`,
            }
        }
    }

    // The duty, said as that side's turn begins, while its king still has the ball.
    if (next.kingMustRelease === next.turn && prev.turn !== next.turn) {
        const king = next.pieces.find(p => p.type === 'king' && p.side === next.turn)
        if (king && next.ball.holderId === king.id) {
            return { kind: 'kingMustPass', side: next.turn, pieceType: 'king', square: king.pos, key: `kingMustPass:${next.turnNumber ?? 1}` }
        }
    }
    return null
}

/**
 * Whether a board change is an action (or a new turn): a notice lasts until the
 * next one. A selection or a move/pass mode changes no board, so it never ends one.
 */
export function isNextAction(prev: BoardState | null | undefined, next: BoardState | null | undefined): boolean {
    if (!prev || !next) return prev !== next
    if (prev === next) return false
    if (prev.turn !== next.turn || (prev.turnNumber ?? 1) !== (next.turnNumber ?? 1)) return true
    const a = prev.moveHistory.at(-1)
    const b = next.moveHistory.at(-1)
    if (!a || !b) return a !== b
    return a.at !== b.at || a.type !== b.type || at(a.to) !== at(b.to)
}
