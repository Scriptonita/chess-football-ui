import { describe, it, expect } from 'vitest'
import { applyPass, getValidPasses, type BoardState, type Piece } from '@scriptonita/chess-football-engine'
import { getInitialBoardState } from '../store/use-game-store'
import { passUsedReason, passUsedReasonToExplain } from './pass-used'

const withPiece = (board: BoardState, id: string, over: Partial<Piece>): BoardState => ({
    ...board,
    pieces: board.pieces.map(p => (p.id === id ? { ...p, ...over } : p)),
})
const piece = (board: BoardState, id: string) => board.pieces.find(p => p.id === id)!

describe('passUsedReason', () => {
    const start = getInitialBoardState('white')
    const queen = start.ball.holderId!

    it('is nothing for a piece that has not passed', () => {
        expect(passUsedReason(piece(start, queen), start)).toBeNull()
    })

    it('names a pass already used, and a pass and a move', () => {
        const passed = withPiece(start, queen, { passUsedOnTurn: start.turnNumber ?? 1 })
        expect(passUsedReason(piece(passed, queen), passed)).toBe('passed')
        const both = withPiece(passed, queen, { hasMovedThisTurn: true })
        expect(passUsedReason(piece(both, queen), both)).toBe('passedAndMoved')
        // Only moved: the pass is still there to use.
        const moved = withPiece(start, queen, { hasMovedThisTurn: true })
        expect(passUsedReason(piece(moved, queen), moved)).toBeNull()
    })

    it('follows the engine: the pass of the queen that passed, on the real board', () => {
        const to = getValidPasses(piece(start, queen), start)[0]
        const after = applyPass(start, to).boardState
        expect(passUsedReason(piece(after, queen), after)).toBe('passed')
    })

    it('says nothing of a pass used in an earlier turn, or of the side not to play', () => {
        const earlier = withPiece(start, queen, { passUsedOnTurn: (start.turnNumber ?? 1) - 1 })
        expect(passUsedReason(piece(earlier, queen), earlier)).toBeNull()
        const rivals = { ...withPiece(start, queen, { passUsedOnTurn: start.turnNumber ?? 1 }), turn: 'black' as const }
        expect(passUsedReason(piece(rivals, queen), rivals)).toBeNull()
        expect(passUsedReason(undefined, start)).toBeNull()
        expect(passUsedReason(piece(start, queen), null)).toBeNull()
    })
})

describe('passUsedReasonToExplain', () => {
    const start = getInitialBoardState('white')
    const queen = start.ball.holderId!
    const passed = withPiece(start, queen, { passUsedOnTurn: start.turnNumber ?? 1 })

    it('explains only for the piece with the ball, with AP left', () => {
        expect(passUsedReasonToExplain(piece(passed, queen), passed)).toBe('passed')
        const noBall = { ...passed, ball: { ...passed.ball, holderId: null } }
        expect(passUsedReasonToExplain(piece(noBall, queen), noBall)).toBeNull()
        const noAp = { ...passed, actionPoints: 0 }
        expect(passUsedReasonToExplain(piece(noAp, queen), noAp)).toBeNull()
        expect(passUsedReasonToExplain(piece(start, queen), start)).toBeNull()
        expect(passUsedReasonToExplain(undefined, passed)).toBeNull()
    })
})
