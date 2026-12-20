import { describe, it, expect } from 'vitest'
import { applyEndTurn, applyMove, applyPass, getValidPasses, type BoardState } from '@scriptonita/chess-football-engine'
import { getInitialBoardState } from '../store/use-game-store'
import { deriveMatchNotice, isNextAction } from './match-notice'

const start = () => getInitialBoardState('white')
const piece = (b: BoardState, id: string) => b.pieces.find(p => p.id === id)!
// The white king on E2 holds the ball.
const kingHolds = (b: BoardState): BoardState => ({ ...b, ball: { pos: { x: 4, y: 1 }, holderId: 'white_king_4_1' } })

describe('deriveMatchNotice — interception', () => {
    it('tells which piece cut the pass, and where, for the side that cut it', () => {
        const s = start()
        // E6 → E8 runs through E7, where the black queen stands.
        const to = getValidPasses(piece(s, 'white_queen_4_5'), s).find(p => p.x === 4 && p.y === 7)!
        expect(to).toBeTruthy()
        const next = applyPass(s, to).boardState
        expect(next.turn).toBe('black')
        const notice = deriveMatchNotice(s, next)!
        expect(notice).toMatchObject({ kind: 'interception', side: 'black', pieceType: 'queen', square: { x: 4, y: 6 } })
    })

    it('is found among several actions arriving together, and with a full, sliding history', () => {
        const s = start()
        const moved = applyMove(s, 'white_knight_2_4', { x: 1, y: 6 }).boardState
        const to = getValidPasses(piece(moved, 'white_queen_4_5'), moved).find(p => p.x === 4 && p.y === 7)!
        const next = applyPass(moved, to).boardState
        expect(deriveMatchNotice(s, next)?.kind).toBe('interception')
    })
})

describe('deriveMatchNotice — offside', () => {
    it('tells who was offside, where, and which king gets the ball', () => {
        // A white knight with the ball in the black area, on the last AP: it moves and the turn ends.
        const s0 = start()
        const s: BoardState = {
            ...s0,
            actionPoints: 1,
            pieces: s0.pieces.map(p => (p.id === 'white_knight_2_4' ? { ...p, pos: { x: 3, y: 8 } } : p)),
            ball: { pos: { x: 3, y: 8 }, holderId: 'white_knight_2_4' },
        }
        const next = applyMove(s, 'white_knight_2_4', { x: 2, y: 10 }).boardState
        expect(next.lastMove?.type).toBe('offside')
        const notice = deriveMatchNotice(s, next)!
        expect(notice).toMatchObject({ kind: 'offside', side: 'white', pieceType: 'king', square: piece(next, 'black_king_4_10').pos, from: { x: 2, y: 10 } })
    })
})

describe('deriveMatchNotice — the king that must pass', () => {
    // White ends its turn with the king holding the ball: warned for its next turn.
    const warned = () => {
        const s = { ...kingHolds(start()), actionPoints: 1 }
        const afterWhite = applyMove(s, 'white_rook_0_1', { x: 0, y: 2 }).boardState
        expect(afterWhite.kingMustRelease).toBe('white')
        return { s, afterWhite }
    }

    it('says nothing when the duty is set, nor during the rival\'s turn: only as that side\'s turn begins', () => {
        const { s, afterWhite } = warned()
        expect(deriveMatchNotice(s, afterWhite)).toBeNull()
        const blackTurnOn = applyMove(afterWhite, 'black_rook_0_10', { x: 0, y: 9 }).boardState
        expect(deriveMatchNotice(afterWhite, blackTurnOn)).toBeNull()
        const whiteAgain = applyEndTurn(blackTurnOn)
        expect(whiteAgain.turn).toBe('white')
        expect(deriveMatchNotice(blackTurnOn, whiteAgain)).toMatchObject({ kind: 'kingMustPass', side: 'white', pieceType: 'king', square: { x: 4, y: 1 } })
    })

    it('tells the king dropped the ball when it did not pass in time', () => {
        const { afterWhite } = warned()
        const whiteAgain = applyEndTurn(afterWhite)
        expect(whiteAgain.turn).toBe('white')
        // White ends this turn with the king still holding the ball: the engine drops it.
        const dropped = applyEndTurn(whiteAgain)
        expect(dropped.ball.holderId).toBeNull()
        const notice = deriveMatchNotice(whiteAgain, dropped)!
        expect(notice).toMatchObject({ kind: 'kingReleased', side: 'white', pieceType: 'king', square: dropped.ball.pos })
    })
})

describe('deriveMatchNotice — nothing to say', () => {
    it('for a plain move, a plain pass, the first board, or the same board', () => {
        const s = start()
        expect(deriveMatchNotice(null, s)).toBeNull()
        expect(deriveMatchNotice(s, s)).toBeNull()
        expect(deriveMatchNotice(s, applyMove(s, 'white_knight_2_4', { x: 1, y: 6 }).boardState)).toBeNull()
        expect(deriveMatchNotice(s, applyPass(s, { x: 5, y: 5 }).boardState)).toBeNull()
    })
})

describe('isNextAction', () => {
    it('is an action when the history or the turn moves on, not for the same board', () => {
        const s = start()
        const moved = applyMove(s, 'white_knight_2_4', { x: 1, y: 6 }).boardState
        expect(isNextAction(s, moved)).toBe(true)
        expect(isNextAction(s, s)).toBe(false)
        expect(isNextAction(s, { ...s })).toBe(false)
        expect(isNextAction(moved, applyEndTurn(moved))).toBe(true)
        expect(isNextAction(null, s)).toBe(true)
    })
})
