import { describe, it, expect } from 'vitest'
import { applyEndTurn, applyMove, applyPass, getValidPasses, resolveGoal, type BoardState } from '@scriptonita/chess-football-engine'
import { getInitialBoardState } from '../store/use-game-store'
import { deriveMatchNotice, hasKickoffPeriod, isKickoffTurn, isNextAction, kickoffSide } from './match-notice'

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

describe('deriveMatchNotice — which piece cut the pass', () => {
    it('names the cutter, not the passer: a knight that cuts a queen\'s pass', () => {
        const s0 = start()
        // The black knight stands on E7 instead of the queen.
        const s: BoardState = {
            ...s0,
            pieces: s0.pieces.map(p => p.id === 'black_queen_4_6' ? { ...p, pos: { x: 2, y: 7 } } : p.id === 'black_knight_2_7' ? { ...p, pos: { x: 4, y: 6 } } : p),
        }
        const next = applyPass(s, { x: 4, y: 7 }).boardState
        expect(next.lastMove?.type).toBe('interception')
        expect(deriveMatchNotice(s, next)).toMatchObject({ kind: 'interception', side: 'black', pieceType: 'knight', square: { x: 4, y: 6 } })
    })

    it('says nothing when the cutter has moved on in the same batch: which piece it was is not known', () => {
        const s = start()
        const cut = applyPass(s, { x: 4, y: 7 }).boardState
        // Black's queen leaves E7 in the same batch.
        const on = applyMove(cut, 'black_queen_4_6', { x: 3, y: 5 }).boardState
        expect(on.pieces.find(p => p.id === 'black_queen_4_6')!.pos).toEqual({ x: 3, y: 5 })
        expect(deriveMatchNotice(s, on)).toBeNull()
    })
})

describe('deriveMatchNotice — a king that passed in time', () => {
    it('is not told as a dropped ball when it passes on its last AP (a one-AP match)', () => {
        const s0 = kingHolds(start())
        const s: BoardState = { ...s0, kingMustRelease: 'white', actionPoints: 1, maxActionPoints: 1 }
        const king = piece(s, 'white_king_4_1')
        const to = getValidPasses(king, s).find(p => !s.pieces.some(q => q.pos.x === p.x && q.pos.y === p.y))!
        expect(to).toBeTruthy()
        const next = applyPass(s, to).boardState
        expect(next.turn).toBe('black')
        expect(next.ball.holderId).toBeNull()
        expect(next.keeperBlockedId).toBe('white_king_4_1')
        expect(deriveMatchNotice(s, next)?.kind).not.toBe('kingReleased')
    })
})

describe('deriveMatchNotice — the kick-off after a goal (Story 8.8)', () => {
    const shot = (scorer: 'white' | 'black'): BoardState => {
        const s0 = getInitialBoardState(scorer)
        const knight = scorer === 'white' ? 'white_knight_2_4' : 'black_knight_2_7'
        const from = scorer === 'white' ? { x: 3, y: 8 } : { x: 3, y: 3 }
        const s: BoardState = { ...s0, pieces: s0.pieces.map(p => (p.id === knight ? { ...p, pos: from } : p)), ball: { pos: from, holderId: knight } }
        return applyPass(s, s.pieces.find(p => p.type === 'king' && p.side !== scorer)!.pos).boardState
    }

    for (const scorer of ['white', 'black'] as const) {
        it(`after a goal by ${scorer}, the side that conceded kicks off with its queen on the ball`, () => {
            const impact = shot(scorer)
            const goal = resolveGoal(impact, 3)!
            const serving = scorer === 'white' ? 'black' : 'white'
            const queen = goal.boardState.pieces.find(p => p.type === 'queen' && p.side === serving)!
            expect(deriveMatchNotice(impact, goal.boardState)).toEqual({ kind: 'kickoff', side: serving, pieceType: 'queen', square: queen.pos })
            // Also from a board before the impact (a duel's broadcast that skips it).
            expect(deriveMatchNotice(start(), goal.boardState)?.kind).toBe('kickoff')
        })
    }

    it('is told once: not again for an echo of the kick-off board, and still with the first actions arriving with it', () => {
        const impact = shot('white')
        const kickoff = resolveGoal(impact, 3)!.boardState
        expect(deriveMatchNotice(kickoff, structuredClone(kickoff))).toBeNull()
        expect(deriveMatchNotice(start(), structuredClone(start()))).toBeNull()
        const queen = kickoff.pieces.find(p => p.type === 'queen' && p.side === 'black')!
        const on = applyMove(kickoff, queen.id, { x: queen.pos.x + 1, y: queen.pos.y }).boardState
        expect(deriveMatchNotice(impact, on)).toMatchObject({ kind: 'kickoff', side: 'black', square: { x: queen.pos.x + 1, y: queen.pos.y } })
    })

    it('is told when the queen has already passed in the same batch, and not once the kick-off turn is over', () => {
        const impact = shot('white')
        const kickoff = resolveGoal(impact, 3)!.boardState
        const queen = kickoff.pieces.find(p => p.type === 'queen' && p.side === 'black')!
        const to = getValidPasses(queen, kickoff).find(p => !kickoff.pieces.some(q => q.pos.x === p.x && q.pos.y === p.y) && p.y > 5)!
        const passed = applyPass(kickoff, to).boardState
        expect(passed.ball.holderId).toBeNull()
        expect(deriveMatchNotice(impact, passed)?.kind).toBe('kickoff')
        // Black ends its kick-off turn: by then the kick-off is no longer news.
        const over = applyEndTurn(kickoff)
        expect(deriveMatchNotice(impact, over)).toBeNull()
    })

    // Story 8.10: a goal scored on the kick-off turn leaves turn 1 too; when it decides
    // the match there is no kick-off to tell, and the board is the result's.
    it('is not told for the goal that decides the match on a kick-off turn', () => {
        // The goal of a kick-off turn: still turn 1 when it lands.
        const impact: BoardState = { ...shot('white'), score: { white: 2, black: 0 }, turnNumber: 1 }
        const final = resolveGoal(impact, 3)!
        expect(final.status).toBe('finished')
        expect(isKickoffTurn(final.boardState)).toBe(false)
        expect(hasKickoffPeriod(final.boardState)).toBe(false)
        expect(deriveMatchNotice(impact, final.boardState)).toBeNull()
        // The control: the same goal short of the target does start a kick-off.
        const kickoff = resolveGoal({ ...impact, score: { white: 0, black: 0 } }, 3)!.boardState
        expect(isKickoffTurn(kickoff)).toBe(true)
        expect(hasKickoffPeriod(kickoff)).toBe(true)
    })

    it('finds the side that kicked off from the turn count, whatever has happened since', () => {
        const kickoff = resolveGoal(shot('white'), 3)!.boardState
        expect(kickoffSide(kickoff)).toBe('black')
        // An End turn with no action: the turn moves on, the kick-off stays black's.
        const empty = applyEndTurn(kickoff)
        expect(empty.turn).toBe('white')
        expect(empty.moveHistory).toEqual([])
        expect(kickoffSide(empty)).toBe('black')
        expect(kickoffSide(applyEndTurn(empty))).toBe('black')
    })

    it('is not told for a goal that ends the match, a match that starts, or a rematch', () => {
        const impact = shot('white')
        expect(deriveMatchNotice(impact, resolveGoal(impact, 1)!.boardState)).toBeNull()
        expect(deriveMatchNotice(null, start())).toBeNull()
        const scored = resolveGoal(impact, 3)!.boardState
        expect(deriveMatchNotice(scored, start())).toBeNull()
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
        // An echo of the same board (a duel's save or a resync, serialised): no action.
        expect(isNextAction(moved, structuredClone(moved))).toBe(false)
        expect(isNextAction(moved, JSON.parse(JSON.stringify(moved)))).toBe(false)
        expect(isNextAction(moved, applyEndTurn(moved))).toBe(true)
        expect(isNextAction(null, s)).toBe(true)
    })
})
