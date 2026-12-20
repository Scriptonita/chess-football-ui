import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { applyMove, getInitialBoardState, getValidMoves, sameBoardState } from '@scriptonita/chess-football-engine'
import type { BoardState } from '@scriptonita/chess-football-engine'
import { useStatePlayer, BOT_TURN_STEP_MS, BOT_TURN_SETTLE_MS } from './use-state-player'

// The turn player on its own (Story 8.5): what a client receiving a rival's moves
// online (Story 12.4) plays, outside any bot.
function sequence(n: number): BoardState[] {
    let s = getInitialBoardState('white')
    const out: BoardState[] = []
    for (const piece of s.pieces.filter(p => p.side === 'white')) {
        if (out.length === n) break
        const to = getValidMoves(piece, s)[0]
        if (!to) continue
        s = applyMove(s, piece.id, to).boardState
        out.push(s)
    }
    return out
}

const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('useStatePlayer', () => {
    it('applies each state once, in order, a step apart, and ends on the last one given', async () => {
        const states = sequence(3)
        const applied: BoardState[] = []
        const { result } = renderHook(() => useStatePlayer(s => applied.push(s)))
        let done: boolean | undefined
        act(() => { void result.current.play(states).then(d => { done = d }) })
        await advance(0)
        expect(applied).toEqual([states[0]])
        expect(result.current.playing).toBe(true)
        await advance(BOT_TURN_STEP_MS)
        expect(applied).toEqual(states.slice(0, 2))
        await advance(BOT_TURN_STEP_MS + BOT_TURN_SETTLE_MS)
        expect(applied).toEqual(states)
        expect(sameBoardState(applied.at(-1)!, states.at(-1)!)).toBe(true)
        expect(done).toBe(true)
        expect(result.current.playing).toBe(false)
    })

    it('stops where it is on cancel, or when a new sequence starts, and says so', async () => {
        const states = sequence(3)
        const applied: BoardState[] = []
        const { result } = renderHook(() => useStatePlayer(s => applied.push(s)))
        let first: boolean | undefined
        act(() => { void result.current.play(states).then(d => { first = d }) })
        await advance(0)
        const next = sequence(1)
        act(() => { void result.current.play(next) })
        await advance(0)
        expect(first).toBe(false)
        await advance(10_000)
        expect(applied).toEqual([states[0], next[0]])

        let cancelled: boolean | undefined
        act(() => { void result.current.play(states).then(d => { cancelled = d }) })
        await advance(0)
        act(() => result.current.cancel())
        await advance(10_000)
        expect(cancelled).toBe(false)
        expect(result.current.playing).toBe(false)
        expect(applied).toHaveLength(3)
    })

    it('applies nothing after unmount', async () => {
        const states = sequence(3)
        const applied: BoardState[] = []
        const { result, unmount } = renderHook(() => useStatePlayer(s => applied.push(s)))
        act(() => { void result.current.play(states) })
        await advance(0)
        unmount()
        await advance(10_000)
        expect(applied).toHaveLength(1)
    })
})
