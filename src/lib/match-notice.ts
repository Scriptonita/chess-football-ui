import type { BoardState, PieceType, Position, Side } from '@scriptonita/chess-football-engine'
import { newHistoryEntries } from './history-diff'

/** What changed the possession or the turn, as the panel says it (RI-40, UX-DR-I5). */
export type MatchNoticeKind = 'interception' | 'offside' | 'kingMustPass' | 'kingReleased' | 'kickoff'

export interface MatchNotice {
    kind: MatchNoticeKind
    /**
     * Whose deed or duty it is: the side that cut the pass, the side that was
     * offside, the side whose king must pass or dropped the ball, the side that
     * kicks off after conceding a goal.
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
const goals = (b: BoardState) => (b.score?.white ?? 0) + (b.score?.black ?? 0)

/** The board a goal leaves: its celebration, or the result when it decides the match. */
export function isGoalBoard(b: BoardState): boolean {
    return b.lastMove?.type === 'goal'
}

/**
 * The first turn after a goal (`resolveGoal` starts the count again at 1). Not the
 * board of a goal itself: a goal scored on the kick-off turn leaves turn 1 too, and
 * when it decides the match there is no kick-off to come.
 */
export function isKickoffTurn(b: BoardState): boolean {
    return goals(b) > 0 && (b.turnNumber ?? 1) === 1 && !isGoalBoard(b)
}

/** Since the last goal, and while no goal is on the board: the period has a kick-off to tell. */
export function hasKickoffPeriod(b: BoardState): boolean {
    return goals(b) > 0 && !isGoalBoard(b)
}

/**
 * The side that kicked off the current period, after a goal: the one that conceded.
 * Turns alternate from the kick-off (turn 1), so it holds whatever has happened since,
 * an End turn with no action included.
 */
export function kickoffSide(b: BoardState): Side {
    return (b.turnNumber ?? 1) % 2 === 1 ? b.turn : (b.turn === 'white' ? 'black' : 'white')
}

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
 *   release at the end of that turn);
 * - the kick-off after a goal that does not end the match (`resolveGoal`): the
 *   score went up and the formation is back, with the queen of the side that
 *   conceded on the ball and its turn.
 *
 * New entries are found by identity (`newHistoryEntries`), so a full, sliding
 * history and several actions arriving together (a resync) still count.
 */
export function deriveMatchNotice(prev: BoardState | null | undefined, next: BoardState): MatchNotice | null {
    if (!prev || prev === next) return null

    // A goal that does not end the match: the formation again, and who kicks off. Told
    // while the kick-off turn lasts, even when the kicking side's first actions arrive
    // with it (a duel's broadcast); later on, the kick-off is no longer news.
    if (goals(next) > goals(prev) && isKickoffTurn(next)) {
        const queen = next.pieces.find(p => p.type === 'queen' && p.side === next.turn)
        if (queen) return { kind: 'kickoff', side: next.turn, pieceType: 'queen', square: queen.pos }
    }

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
