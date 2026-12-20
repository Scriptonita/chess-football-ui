import { useState } from 'react'
import { LONG_KEY, squareName, type BoardState, type Side } from '@scriptonita/chess-football-engine'
import { useGameStore } from '../store/use-game-store'
import { deriveMatchNotice, isNextAction, isTurnChange, type MatchNotice } from '../lib/match-notice'
import type { GameTranslator } from '../i18n'

/**
 * The current match notice (Story 8.7): set by the board change that brings one
 * (an interception, an offside, a king that must pass or dropped the ball) and kept
 * until the next action: the player's own (or a board set from scratch), or the turn
 * changing hands. The rival's actions within its turn, played from outside (the
 * bot's turn step by step, a duel's moves), do not end it: the notice says why it is
 * the rival's turn while the rival plays it. A selection or a move/pass mode changes
 * no board, so neither ends it.
 */
export function useMatchNotice(): MatchNotice | null {
    const board = useGameStore(s => s.boardState)
    const projected = useGameStore(s => s.lastChangeOrigin === 'projection')
    const [state, setState] = useState<{ board: BoardState | null, notice: MatchNotice | null }>({ board, notice: null })
    if (state.board !== board) {
        const derived = board ? deriveMatchNotice(state.board, board) : null
        const ends = isNextAction(state.board, board) && (!projected || isTurnChange(state.board, board))
        const notice = derived ?? (ends ? null : state.notice)
        setState({ board, notice })
        return notice
    }
    return state.notice
}

/**
 * A notice in words: the line about its piece («Caballo · C5», or «Balón suelto ·
 * F3» for a dropped ball) and what happened. Told to the player («Interceptaste…»)
 * or about the rival, by name; with no side of one's own, about each team.
 */
export function describeMatchNotice(notice: MatchNotice, t: GameTranslator, userSide: Side | null, rivalName?: string): { line: string, text: string, pieceSide: Side } {
    const mine = userSide !== null && notice.side === userSide
    const name = userSide
        ? (rivalName?.trim() || t('scoreboard.rival'))
        : t(notice.side === 'white' ? 'teamWhite' : 'teamBlack')
    const who = mine ? 'mine' : 'rival'
    // Isolated (FSI … PDI): a right-to-left name does not reorder the squares around it.
    const values: Record<string, string> = { name: `\u2068${name}\u2069`, square: squareName(notice.kind === 'offside' && notice.from ? notice.from : notice.square) }
    // The piece that cut the pass, in the sentence too: the live region and the compact
    // row say only the sentence.
    if (notice.kind === 'interception') values.piece = t(`pieces.${LONG_KEY[notice.pieceType]}`).toLocaleLowerCase()
    const line = notice.kind === 'kingReleased'
        ? t('selectedPiece.ballLoose', { square: squareName(notice.square) })
        : `${t(`pieces.${LONG_KEY[notice.pieceType]}`)} · ${squareName(notice.square)}`
    // The king that gets the ball after an offside is the offender's rival.
    const pieceSide: Side = notice.kind === 'offside' ? (notice.side === 'white' ? 'black' : 'white') : notice.side
    return { line, text: t(`notice.${notice.kind}.${who}`, values), pieceSide }
}
