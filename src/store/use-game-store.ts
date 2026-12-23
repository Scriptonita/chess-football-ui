import { create } from 'zustand'
import type { BoardState, Position } from '@scriptonita/chess-football-engine'
import { applyMove, applyPass, applyEndTurn, getValidMoves, getValidPasses, hasPassedThisTurn } from '@scriptonita/chess-football-engine'

// The canonical kickoff position lives in the engine (rules-adjacent). Re-exported
// here so app imports from `@scriptonita/chess-football-ui/store` keep working.
export { getInitialBoardState } from '@scriptonita/chess-football-engine'

/**
 * Fallback when a board predates configurable action points. `maxActionPoints`
 * is optional on `BoardState`, and every consumer was inventing its own `?? 5`
 * (one had none and rendered "3/" on an old match).
 */
export const DEFAULT_MAX_AP = 5

const samePos = (a: Position, b: Position) => a.x === b.x && a.y === b.y

/**
 * Who decides the board (AD-5). `local`: the player's own actions are applied here
 * (guest training, the CrazyGames SPA, one's own moves in a duel). Server authority
 * (account training, Story 7.5) is not wired yet. Until a client sets one, the store
 * rejects every action: after `reset()` nothing can be played on a board whose
 * owner has not been declared.
 */
export type GameAuthority = 'local'

/**
 * Where the current board came from. `projection`: set from outside (load, bot
 * replay, realtime, resync). `local`: an action of this player that the store
 * accepted. `reset`: the store was emptied.
 */
export type BoardChangeOrigin = 'local' | 'projection' | 'reset'

/** One accepted action of the local player: the only thing a client should save. */
export interface LocalMoveAccepted {
    action: 'move' | 'pass' | 'endTurn'
    previous: BoardState
    boardState: BoardState
}

const localMoveListeners = new Set<(event: LocalMoveAccepted) => void>()

/**
 * Subscribe to the player's accepted actions. Saving from here instead of from
 * every `boardState` change keeps projected boards (the bot's replay frames, a
 * rival's move) from being stored as the player's own. Returns the unsubscribe.
 */
export function onLocalMoveAccepted(listener: (event: LocalMoveAccepted) => void): () => void {
    localMoveListeners.add(listener)
    return () => { localMoveListeners.delete(listener) }
}

interface GameStore {
    boardState: BoardState | null
    selectedPieceId: string | null
    interactionMode: 'move' | 'pass' | null
    authority: GameAuthority | null
    lastChangeOrigin: BoardChangeOrigin
    /**
     * Grows each time the player tries to pass with a piece that already passed this
     * turn (the panel's Pass, the P key). The board answers by saying why again; the
     * board itself does not change and no AP is spent (Story 8.6).
     */
    passUsedNudge: number
    /** The player tried a pass the engine refuses because the piece already passed. */
    nudgePassUsed: () => void
    /**
     * The square a first-match hint points at (Story 8.11): the board marks it, so the
     * piece is found even when the ball covers its symbol. Set by `GameHints`; it
     * blocks nothing on the board.
     */
    hintAt: Position | null
    setHintAt: (at: Position | null) => void
    /** Install a board from outside: a load, the bot's replay, a rival's move. */
    setBoardState: (state: BoardState) => void
    setSelectedPieceId: (id: string | null) => void
    setInteractionMode: (mode: 'move' | 'pass' | null) => void
    /**
     * Declare who decides this match; actions are rejected until it is set. Null takes it
     * back: while a client shows what happened elsewhere, or once the match is over, no
     * path (board, panel, keyboard) can play.
     */
    setAuthority: (authority: GameAuthority | null) => void
    /** Return the store to its initial state, authority included. */
    reset: () => void
    movePiece: (pieceId: string, to: Position) => void
    passBall: (to: Position) => void
    endTurn: () => void
}

const INITIAL = {
    boardState: null,
    selectedPieceId: null,
    interactionMode: null,
    authority: null,
    lastChangeOrigin: 'reset',
    passUsedNudge: 0,
    hintAt: null,
} satisfies Pick<GameStore, 'boardState' | 'selectedPieceId' | 'interactionMode' | 'authority' | 'lastChangeOrigin' | 'passUsedNudge' | 'hintAt'>

/**
 * Whether two boards are the same moment of play: same side to move, same turn and
 * same score. A selection and a move/pass mode belong to one moment: a new turn, a
 * skipped one (a resync), a goal and its kickoff all drop them (Story 8.4).
 */
function sameMoment(a: BoardState | null, b: BoardState | null): boolean {
    return !!a && !!b && a.turn === b.turn && (a.turnNumber ?? 1) === (b.turnNumber ?? 1)
        && a.score.white === b.score.white && a.score.black === b.score.black
}
const NO_SELECTION = { selectedPieceId: null, interactionMode: null } as const

export const useGameStore = create<GameStore>((set, get) => {
    // Applies an action of the local player and, only if the store accepted it,
    // tells the listeners once the new board is in place.
    const act = (action: LocalMoveAccepted['action'], apply: (state: GameStore) => Partial<GameStore> | null) => {
        const state = get()
        if (state.authority !== 'local' || !state.boardState) return
        const previous = state.boardState
        const patch = apply(state)
        if (!patch?.boardState) return
        // An action that ends the turn (the last AP, an interception, an offside) or
        // scores leaves nothing selected, whatever the action itself kept.
        set({ ...patch, ...(sameMoment(previous, patch.boardState) ? {} : NO_SELECTION), lastChangeOrigin: 'local' })
        const event = { action, previous, boardState: patch.boardState }
        // One failing listener must not keep the others (a save) from hearing the
        // move, nor throw into the board's click handler: report it on its own.
        for (const listener of [...localMoveListeners]) {
            try {
                listener(event)
            } catch (err) {
                queueMicrotask(() => { throw err })
            }
        }
    }

    return {
        ...INITIAL,

        // A selection belongs to the turn it was made in: when the turn passes (the
        // rival's board arrives, a bot plays) nothing stays selected (Story 8.4).
        setBoardState: (state) => set(s => ({
            boardState: state,
            lastChangeOrigin: 'projection',
            ...(sameMoment(s.boardState, state) ? {} : NO_SELECTION),
        })),
        setAuthority: (authority) => set({ authority }),
        // A move/pass filter belongs to the piece it was chosen for: another piece, or
        // none, starts without one, so a pass chosen for the holder never hides the
        // next piece's moves (Story 8.2).
        setSelectedPieceId: (id) => set(s => ({ selectedPieceId: id, interactionMode: id === s.selectedPieceId ? s.interactionMode : null })),
        setInteractionMode: (mode) => set({ interactionMode: mode }),
        nudgePassUsed: () => set(s => ({ passUsedNudge: s.passUsedNudge + 1 })),
        setHintAt: (at) => set(s => (s.hintAt?.x === at?.x && s.hintAt?.y === at?.y ? s : { hintAt: at })),

        /**
         * The store is a module-global singleton, so a new match opens on the
         * previous match's final board — which ended on a goal, and was therefore
         * re-detected as a fresh goal (the bug behind webapp PR #42). Apps were
         * each reaching for `useGameStore.setState({...})` by hand to work around
         * it; this makes the intent explicit and keeps the shape in one place.
         */
        reset: () => set({ ...INITIAL }),

        movePiece: (pieceId, to) => act('move', (state) => {
            const board = state.boardState!
            if (board.actionPoints <= 0) return null
            const piece = board.pieces.find(p => p.id === pieceId)
            if (!piece || piece.hasMovedThisTurn) return null
            // The engine's applyMove does not validate, and this store is the last
            // step before an app persists the board (multiplayer writes it to the
            // DB for the rival). Only the side to move, only to a legal square.
            if (piece.side !== board.turn) return null
            if (!getValidMoves(piece, board).some(m => samePos(m, to))) return null

            const { boardState } = applyMove(board, pieceId, to)
            return { boardState, selectedPieceId: null, interactionMode: null }
        }),

        passBall: (to) => act('pass', (state) => {
            const board = state.boardState!
            if (board.actionPoints <= 0 || !board.ball.holderId) return null
            const holder = board.pieces.find(p => p.id === board.ball.holderId)
            if (!holder) return null
            if (holder.side !== board.turn) return null
            if (!getValidPasses(holder, board).some(m => samePos(m, to))) return null

            const { boardState, forcedTurnEnd } = applyPass(board, to)
            // The receiver stays selected to chain the pass, only if it is still this
            // side's turn and the ball is still this side's (`act` drops it otherwise).
            const receiver = boardState.pieces.find(p => p.id === boardState.ball.holderId)
            const keep = !forcedTurnEnd && receiver && receiver.side === board.turn ? receiver : null
            return {
                boardState,
                selectedPieceId: keep ? keep.id : null,
                // A receiver that already passed this turn can only move: no pass filter.
                interactionMode: keep && !hasPassedThisTurn(keep, boardState) ? 'pass' : null,
            }
        }),

        endTurn: () => act('endTurn', (state) => ({ boardState: applyEndTurn(state.boardState!) })),
    }
})
