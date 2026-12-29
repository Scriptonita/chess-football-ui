import { hasPassedThisTurn, type BoardState, type Piece } from '@scriptonita/chess-football-engine'

/** Why a piece cannot pass now, when the reason is that it already did (RI-38). */
export type PassUsedReason = 'passed' | 'passedAndMoved'

/**
 * Whether `piece` already passed (or shot) in the current turn, and whether it moved
 * too: the board and the panel say so next to the selection instead of offering a
 * pass the engine would refuse (Story 8.6). Only the side to play is asked about: the
 * rival's pieces, or a piece between turns, have nothing to explain.
 *
 * The rule is the engine's (`hasPassedThisTurn`, P0 «un pase por pieza y turno»):
 * this only names it.
 */
export function passUsedReason(piece: Piece | null | undefined, boardState: BoardState | null | undefined): PassUsedReason | null {
    if (!piece || !boardState || piece.side !== boardState.turn) return null
    if (!hasPassedThisTurn(piece, boardState)) return null
    return piece.hasMovedThisTurn ? 'passedAndMoved' : 'passed'
}

/**
 * The reason to say out loud: only for the piece that has the ball, with AP left to
 * spend, which is when the player expects to pass. A piece that passed and no longer
 * has the ball could not pass anyway; its square still says «pase ya usado». The
 * board and the panel ask the same question, so every route says the same.
 */
export function passUsedReasonToExplain(piece: Piece | null | undefined, boardState: BoardState | null | undefined): PassUsedReason | null {
    if (!piece || !boardState || boardState.ball.holderId !== piece.id || boardState.actionPoints <= 0) return null
    return passUsedReason(piece, boardState)
}

/** How long the board says why a piece has no pass, before it leaves the squares free. */
export const PASS_USED_REASON_MS = 4000
