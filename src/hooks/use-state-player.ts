import { useCallback, useEffect, useRef, useState } from 'react'
import type { BoardState } from '@scriptonita/chess-football-engine'

/**
 * How long each action stays on screen before the next one. The piece/ball
 * springs settle in 300–500 ms, so 900 ms leaves a clear beat between actions.
 */
export const BOT_TURN_STEP_MS = 900

/**
 * How long the LAST action stays before the turn is handed over. Nothing follows
 * it, so it only needs its animation to land — the board then stays as it is,
 * under the player's control. A closing end-of-turn state is applied at that
 * same moment, without a step of its own (nothing moves in it).
 */
export const BOT_TURN_SETTLE_MS = 500

export interface PlayStatesOptions {
    /** True when the last state is a bare end-of-turn: it gets no step of its own. */
    closedByEndTurn?: boolean
    stepMs?: number
    settleMs?: number
}

export interface StatePlayer {
    /**
     * Applies `states` one by one, a step apart. Resolves true once the last one is
     * applied, false if it was cancelled (another `play`, `cancel`, unmount).
     */
    play: (states: readonly BoardState[], options?: PlayStatesOptions) => Promise<boolean>
    /** Stops the sequence where it is: nothing more is applied. */
    cancel: () => void
    /** True while a sequence is being played. */
    playing: boolean
}

/**
 * The turn player (UX-DR-I7, Story 8.5): a sequence of engine states shown in order,
 * each long enough to be seen, never skipped. `useBotTurn` plays the bot's turn with
 * it; a client receiving a rival's moves online plays them with it too (Story 12.4).
 *
 * - It only applies the states it is given, as given: the host passes engine states
 *   and applies them by projection (the store's `setBoardState`). The last state
 *   applied is the last one given, the authority's.
 * - A step lasts its time on screen. A hidden tab holds the sequence before the next
 *   state, and a step that ends while hidden starts again once the tab shows, so the
 *   player comes back to the action they left, never to the result.
 * - Under reduced motion every state is still applied, a step apart: the board shows
 *   each position without interpolating (`MotionConfig reducedMotion="user"`).
 */
export function useStatePlayer(onApplyState: (state: BoardState) => void): StatePlayer {
    const [playing, setPlaying] = useState(false)
    const apply = useRef(onApplyState)
    apply.current = onApplyState
    const run = useRef(0)
    // Every pending wait, as the function that ends it as cancelled.
    const pending = useRef(new Set<() => void>())

    const stopAll = () => {
        pending.current.forEach(stop => stop())
        pending.current.clear()
    }

    // The game store is a module-global singleton: a step that outlives its screen
    // would write the old match's board into the next one.
    useEffect(() => () => {
        run.current++
        stopAll()
    }, [])

    const play = useCallback(async (states: readonly BoardState[], options: PlayStatesOptions = {}) => {
        const id = ++run.current
        stopAll()
        const alive = () => run.current === id

        const sleep = (ms: number) => new Promise<boolean>((resolve) => {
            const stop = () => { clearTimeout(timer); resolve(false) }
            const timer = setTimeout(() => { pending.current.delete(stop); resolve(true) }, ms)
            pending.current.add(stop)
        })
        const hidden = () => typeof document !== 'undefined' && document.hidden
        const visible = () => new Promise<boolean>((resolve) => {
            if (!hidden()) return resolve(true)
            const onChange = () => {
                if (hidden()) return
                done()
                resolve(true)
            }
            const done = () => {
                document.removeEventListener('visibilitychange', onChange)
                pending.current.delete(stop)
            }
            const stop = () => { done(); resolve(false) }
            document.addEventListener('visibilitychange', onChange)
            pending.current.add(stop)
        })
        // A step's time only counts on screen: hidden when it ends, it starts again.
        const shown = async (ms: number) => {
            for (;;) {
                if (!(await visible())) return false
                if (!(await sleep(ms))) return false
                if (!hidden()) return true
            }
        }

        const stepMs = options.stepMs ?? BOT_TURN_STEP_MS
        const settleMs = options.settleMs ?? BOT_TURN_SETTLE_MS
        const steps = options.closedByEndTurn ? states.length - 1 : states.length

        setPlaying(true)
        for (let i = 0; i < steps; i++) {
            if (!(await visible()) || !alive()) return false
            apply.current(states[i])
            if (!(await shown(i === steps - 1 ? settleMs : stepMs)) || !alive()) return false
        }
        // The closing end-of-turn, applied without a step of its own. Every other
        // state was applied once, in its step.
        if (steps < states.length) {
            if (!(await visible()) || !alive()) return false
            apply.current(states[states.length - 1])
        }
        if (alive()) setPlaying(false)
        return true
    }, [])

    const cancel = useCallback(() => {
        run.current++
        stopAll()
        setPlaying(false)
    }, [])

    return { play, cancel, playing }
}
