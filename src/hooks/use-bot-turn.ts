import { useCallback, useEffect, useRef, useState } from 'react'
import { checkGoal } from '@scriptonita/chess-football-engine'
import type { BoardState, Side } from '@scriptonita/chess-football-engine'
import { useStatePlayer, BOT_TURN_STEP_MS, BOT_TURN_SETTLE_MS } from './use-state-player'

export { BOT_TURN_STEP_MS, BOT_TURN_SETTLE_MS }

/**
 * Pause between the turn changing hands and the bot's first action. Long enough
 * for "the rival is playing" to register, short enough to stay under the ~400 ms
 * at which waiting starts to feel like waiting.
 */
export const BOT_TURN_START_DELAY_MS = 400

// A full 5-AP turn is 400 + 4 × 900 (BOT_TURN_STEP_MS) + 500 (BOT_TURN_SETTLE_MS) =
// 4.5 s, which leaves half a second of slack under 5 s for a slow search or network.

// The turn provider is called a beat after the "bot is playing" state is set, so
// a synchronous (local) search cannot block the frame that paints that state.
const PROVIDER_DEFER_MS = 30

/**
 * What a turn provider must hand back. It is the shape of the engine's
 * `playBotTurn` result (engine ≥ 0.7.0), so a local provider returns that as-is;
 * a server-backed one rebuilds it from its response.
 */
export interface BotTurnPlayback {
    /** Board after each applied action, in order. Must not be empty. */
    states: BoardState[]
    /** True when the last state is a bare end-of-turn: it gets no display step. */
    closedByEndTurn?: boolean
    /** Side that scored during the turn, if any. */
    goalScored?: Side | null
}

export interface UseBotTurnOptions {
    /** Current board; the bot plays when `boardState.turn === botSide`. */
    boardState: BoardState | null
    /** The side the bot plays. */
    botSide: Side
    /**
     * Where the turn comes from. Local apps call the engine's `playBotTurn`;
     * server-backed apps fetch it. Rejecting (or throwing) surfaces `error`.
     */
    getTurn: (boardState: BoardState, botSide: Side) => BotTurnPlayback | Promise<BotTurnPlayback>
    /** Apply one board state (usually the store's `setBoardState`). */
    onApplyState: (state: BoardState) => void
    /** Extra gate on top of the turn check (match loaded, board installed…). Default true. */
    enabled?: boolean
    /** True once the match is decided: the bot must not play. */
    matchOver?: boolean
    /** True while a goal celebration is on screen: the bot waits for the kickoff. */
    goalPending?: boolean
    /** Called once the turn has fully played out, if the bot scored in it. */
    onGoal?: (scorer: Side, lastState: BoardState) => void
    /** Notified when the bot starts (true) / stops (false) playing. */
    onProcessingChange?: (processing: boolean) => void
    /**
     * Called once the turn has arrived, before it is played: what it ends on is
     * already known, e.g. to keep it before a long replay a hidden tab pauses.
     */
    onTurnReceived?: (turn: BotTurnPlayback) => void
    /** Override the default pacing (tests, debug). */
    startDelayMs?: number
    stepMs?: number
    settleMs?: number
}

/**
 * Where the bot's turn is: `thinking` while its turn is computed (the board keeps
 * the last position), `playing` while its states are shown one by one.
 */
export type BotTurnPhase = 'idle' | 'thinking' | 'playing'

export interface UseBotTurnResult {
    /** True from the moment the bot's turn starts until its last state is applied. */
    botThinking: boolean
    /** The same span, split: computing the turn, then showing it. */
    phase: BotTurnPhase
    /** Set when the provider failed; the turn is still the bot's, so offer `retry`. */
    error: Error | null
    /** Clear the error and run the bot's turn again. */
    retry: () => void
}

/**
 * Owns a bot's turn end to end: the entry gates, the timed replay of its states,
 * cancellation on unmount, and error + retry. It used to live once per app (and,
 * in one of them, once per route) with different timings in each copy.
 *
 * The turn is played on the board, never skipped (RI-39, Story 8.5): every state
 * the engine returned is shown in order, and the last one is the authority's. A
 * hidden tab pauses the replay instead of hurrying it, so the player comes back to
 * the action they left. A goal is reported once its state is on screen; the
 * kickoff is the host's own, later frame (`resolveGoal`).
 */
export function useBotTurn(opts: UseBotTurnOptions): UseBotTurnResult {
    const [phase, setPhase] = useState<BotTurnPhase>('idle')
    const [error, setError] = useState<Error | null>(null)
    const [retryNonce, setRetryNonce] = useState(0)

    // Read the latest options inside the narrowly-keyed effect so callbacks and
    // board values never go stale.
    const optsRef = useRef(opts)
    optsRef.current = opts

    // `pending` is a ref, not the `botThinking` state: React StrictMode replays
    // mount → unmount → mount while state survives, so gating on state would
    // leave the bot "thinking" forever after the simulated unmount cancelled it.
    const pending = useRef(false)
    const runId = useRef(0)
    const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
    // `play` is stable: listing it in the effect's dependencies never re-runs it.
    const { play } = useStatePlayer(state => optsRef.current.onApplyState(state))

    const clearTimers = () => {
        timers.current.forEach(clearTimeout)
        timers.current.clear()
    }

    // The game store is a module-global singleton: a timer that outlives this
    // screen would write the old match's board into the next one.
    useEffect(() => () => {
        runId.current++
        clearTimers()
        pending.current = false
    }, [])

    const { boardState, enabled = true, matchOver = false, goalPending = false } = opts

    useEffect(() => {
        const o = optsRef.current
        const board = o.boardState
        if (!board || !enabled || board.turn !== o.botSide) return
        if (pending.current || matchOver || goalPending) return
        // A goal is waiting to be celebrated and the board is about to reset:
        // playing over it would overwrite the kickoff.
        if (checkGoal(board)) return

        const run = ++runId.current
        const alive = () => runId.current === run
        const wait = (ms: number) => new Promise<void>((resolve) => {
            const id = setTimeout(() => { timers.current.delete(id); resolve() }, ms)
            timers.current.add(id)
        })
        const settle = () => {
            pending.current = false
            setPhase('idle')
            optsRef.current.onProcessingChange?.(false)
        }

        pending.current = true
        setPhase('thinking')
        setError(null)
        o.onProcessingChange?.(true)

        const startDelay = o.startDelayMs ?? BOT_TURN_START_DELAY_MS
        const stepMs = o.stepMs ?? BOT_TURN_STEP_MS
        const settleMs = o.settleMs ?? BOT_TURN_SETTLE_MS

        ;(async () => {
            try {
                const [turn] = await Promise.all([
                    wait(Math.min(PROVIDER_DEFER_MS, startDelay)).then(() => o.getTurn(board, o.botSide)),
                    wait(startDelay),
                ])
                if (!alive()) return
                if (!turn?.states?.length) throw new Error('Bot turn returned no states')

                optsRef.current.onTurnReceived?.(turn)
                const last = turn.states[turn.states.length - 1]
                setPhase('playing')
                // Each state in order, a step apart, held while the tab is hidden.
                const done = await play(turn.states, { closedByEndTurn: turn.closedByEndTurn, stepMs, settleMs })
                if (!done || !alive()) return
                settle()
                const scorer = turn.goalScored ?? null
                if (scorer) optsRef.current.onGoal?.(scorer, last)
            } catch (err) {
                if (!alive()) return
                // The turn is still the bot's and nothing this effect depends on
                // changed, so it will not re-run by itself: without an error the
                // player can retry, the match would stall on the bot's turn.
                clearTimers()
                settle()
                setError(err instanceof Error ? err : new Error(String(err)))
            }
        })()
    }, [boardState?.turn, enabled, matchOver, goalPending, retryNonce, play])

    const retry = useCallback(() => {
        setError(null)
        setRetryNonce((n) => n + 1)
    }, [])
    return { botThinking: phase !== 'idle', phase, error, retry }
}
