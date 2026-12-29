import { describe, it, expect } from 'vitest'
import type { MoveHistoryEntry } from '@scriptonita/chess-football-engine'
import { newHistoryEntries } from './history-diff'

const e = (at: number, over: Partial<MoveHistoryEntry> = {}): MoveHistoryEntry => ({
    type: 'move', pieceType: 'rook', pieceSide: 'black', from: { x: 0, y: 0 }, to: { x: 0, y: at % 12 }, at, turnNumber: 1, ...over,
})
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => e(from + i))

describe('newHistoryEntries', () => {
    it('gives what was appended', () => {
        expect(newHistoryEntries(range(0, 3), range(0, 5))).toEqual(range(3, 5))
        expect(newHistoryEntries(range(0, 3), range(0, 3))).toEqual([])
    })

    it('follows a full, sliding history whose length no longer changes', () => {
        // The engine's window: 60 entries, the oldest dropped for each new one.
        expect(newHistoryEntries(range(0, 60), range(3, 63))).toEqual(range(60, 63))
        expect(newHistoryEntries(range(58, 118), range(61, 121))).toEqual(range(118, 121))
    })

    it('gives the whole history after an empty one (the kickoff\'s first actions)', () => {
        expect(newHistoryEntries([], range(0, 2))).toEqual(range(0, 2))
    })

    it('gives nothing for a history that is not the continuation (a kickoff, another match)', () => {
        expect(newHistoryEntries(range(0, 10), [])).toEqual([])
        expect(newHistoryEntries(range(0, 10), range(100, 115))).toEqual([])
        expect(newHistoryEntries(undefined, range(0, 3))).toEqual([])
    })

    it('tells apart two entries at the same moment', () => {
        const a = e(5, { to: { x: 1, y: 1 } })
        const b = e(5, { to: { x: 2, y: 2 } })
        expect(newHistoryEntries([a], [a, b])).toEqual([b])
    })
})
