import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useGameStore, getInitialBoardState, onLocalMoveAccepted, type LocalMoveAccepted } from './use-game-store'
import { getValidMoves, getValidPasses } from '@scriptonita/chess-football-engine'

// Every test but the authority ones plays as a local client, like the apps do
// once they have installed a match.
const clear = () =>
  useGameStore.setState({ boardState: null, selectedPieceId: null, interactionMode: null, authority: 'local', lastChangeOrigin: 'reset' })

beforeEach(clear)

describe('useGameStore — initial state & setters', () => {
  it('starts empty', () => {
    const s = useGameStore.getState()
    expect(s.boardState).toBeNull()
    expect(s.selectedPieceId).toBeNull()
    expect(s.interactionMode).toBeNull()
  })

  it('plays nothing while the authority is taken back, and plays again once it returns', () => {
    const bs = getInitialBoardState('white')
    const rook = bs.pieces.find(p => p.side === 'white' && p.type === 'rook')!
    const to = getValidMoves(rook, bs)[0]
    useGameStore.setState({ boardState: bs, selectedPieceId: rook.id })
    const s = useGameStore.getState()
    s.setAuthority(null)
    s.movePiece(rook.id, to)
    s.passBall({ x: 5, y: 5 })
    s.endTurn()
    expect(useGameStore.getState().boardState).toBe(bs)
    s.setAuthority('local')
    s.movePiece(rook.id, to)
    expect(useGameStore.getState().boardState).not.toBe(bs)
  })

  it('setBoardState / setSelectedPieceId / setInteractionMode update state', () => {
    const bs = getInitialBoardState('white')
    useGameStore.getState().setBoardState(bs)
    expect(useGameStore.getState().boardState).toBe(bs)

    useGameStore.getState().setSelectedPieceId('white_rook_0_1')
    expect(useGameStore.getState().selectedPieceId).toBe('white_rook_0_1')

    useGameStore.getState().setInteractionMode('pass')
    expect(useGameStore.getState().interactionMode).toBe('pass')
  })

  it('nudgePassUsed only counts the try: the board, the selection and the mode stay (Story 8.6)', () => {
    const bs = getInitialBoardState('white')
    useGameStore.setState({ boardState: bs, selectedPieceId: 'white_queen_4_5', interactionMode: 'move', passUsedNudge: 0 })
    useGameStore.getState().nudgePassUsed()
    useGameStore.getState().nudgePassUsed()
    const s = useGameStore.getState()
    expect(s.passUsedNudge).toBe(2)
    expect(s.boardState).toBe(bs)
    expect(s.selectedPieceId).toBe('white_queen_4_5')
    expect(s.interactionMode).toBe('move')
  })
})

describe('useGameStore — movePiece', () => {
  it('is a no-op when there is no board', () => {
    useGameStore.getState().movePiece('white_rook_0_1', { x: 0, y: 2 })
    expect(useGameStore.getState().boardState).toBeNull()
  })

  it('is a no-op when action points are exhausted', () => {
    const bs = { ...getInitialBoardState('white'), actionPoints: 0 }
    useGameStore.setState({ boardState: bs })
    const rook = bs.pieces.find(p => p.id === 'white_rook_0_1')!
    const target = getValidMoves(rook, bs)[0]!
    useGameStore.getState().movePiece(rook.id, target)
    expect(useGameStore.getState().boardState).toBe(bs)
  })

  it('is a no-op for an unknown piece', () => {
    const bs = getInitialBoardState('white')
    useGameStore.setState({ boardState: bs })
    useGameStore.getState().movePiece('does_not_exist', { x: 0, y: 2 })
    expect(useGameStore.getState().boardState).toBe(bs)
  })

  it('is a no-op when the piece already moved this turn', () => {
    const base = getInitialBoardState('white')
    const rook = base.pieces.find(p => p.id === 'white_rook_0_1')!
    const target = getValidMoves(rook, base)[0]!
    const bs = {
      ...base,
      pieces: base.pieces.map(p => (p.id === rook.id ? { ...p, hasMovedThisTurn: true } : p)),
    }
    useGameStore.setState({ boardState: bs })
    useGameStore.getState().movePiece(rook.id, target)
    expect(useGameStore.getState().boardState).toBe(bs)
  })

  it('applies a legal move, spends an action point and clears selection + mode', () => {
    const bs = getInitialBoardState('white')
    const rook = bs.pieces.find(p => p.id === 'white_rook_0_1')!
    const target = getValidMoves(rook, bs)[0]!
    useGameStore.setState({ boardState: bs, selectedPieceId: rook.id, interactionMode: 'move' })

    useGameStore.getState().movePiece(rook.id, target)

    const s = useGameStore.getState()
    expect(s.boardState).not.toBe(bs)
    expect(s.boardState!.actionPoints).toBeLessThan(bs.actionPoints)
    const moved = s.boardState!.pieces.find(p => p.id === rook.id)!
    expect(moved.pos).toEqual(target)
    expect(s.selectedPieceId).toBeNull()
    expect(s.interactionMode).toBeNull()
  })
})

describe('useGameStore — legality (the engine does not validate)', () => {
  it('ignores a move to a square the piece cannot reach', () => {
    const bs = getInitialBoardState('white')
    const rook = bs.pieces.find(p => p.id === 'white_rook_0_1')!
    useGameStore.setState({ boardState: bs })
    useGameStore.getState().movePiece(rook.id, { x: 5, y: 7 })
    expect(useGameStore.getState().boardState).toBe(bs)
  })

  it("ignores a move of the side that is not on turn", () => {
    const bs = getInitialBoardState('white')
    const blackKnight = bs.pieces.find(p => p.side === 'black' && p.type === 'knight')!
    const target = getValidMoves(blackKnight, bs)[0]!
    useGameStore.setState({ boardState: bs })
    useGameStore.getState().movePiece(blackKnight.id, target)
    expect(useGameStore.getState().boardState).toBe(bs)
  })

  it('ignores a pass to a square off the holder\'s lines', () => {
    const bs = getInitialBoardState('white')
    const holder = bs.pieces.find(p => p.id === bs.ball.holderId)!
    const legal = getValidPasses(holder, bs)
    const off = [{ x: 0, y: 11 }, { x: 8, y: 0 }, { x: 1, y: 8 }].find(p => !legal.some(m => m.x === p.x && m.y === p.y))!
    useGameStore.setState({ boardState: bs })
    useGameStore.getState().passBall(off)
    expect(useGameStore.getState().boardState).toBe(bs)
  })

  it("ignores a pass when the ball holder is not on turn", () => {
    const bs = { ...getInitialBoardState('white'), turn: 'black' as const }
    const holder = bs.pieces.find(p => p.id === bs.ball.holderId)!
    useGameStore.setState({ boardState: bs })
    useGameStore.getState().passBall(getValidPasses(holder, bs)[0]!)
    expect(useGameStore.getState().boardState).toBe(bs)
  })
})

describe('useGameStore — passBall', () => {
  it('is a no-op when there is no board', () => {
    useGameStore.getState().passBall({ x: 4, y: 6 })
    expect(useGameStore.getState().boardState).toBeNull()
  })

  it('is a no-op when nobody holds the ball', () => {
    const base = getInitialBoardState('white')
    const bs = { ...base, ball: { ...base.ball, holderId: null } }
    useGameStore.setState({ boardState: bs })
    useGameStore.getState().passBall({ x: 4, y: 6 })
    expect(useGameStore.getState().boardState).toBe(bs)
  })

  it('is a no-op when action points are exhausted', () => {
    const bs = { ...getInitialBoardState('white'), actionPoints: 0 }
    useGameStore.setState({ boardState: bs })
    const holder = bs.pieces.find(p => p.id === bs.ball.holderId)!
    const target = getValidPasses(holder, bs)[0]!
    useGameStore.getState().passBall(target)
    expect(useGameStore.getState().boardState).toBe(bs)
  })

  it('applies a legal pass, spends an action point and keeps the selection/mode invariant', () => {
    const bs = getInitialBoardState('white')
    const holder = bs.pieces.find(p => p.id === bs.ball.holderId)!
    const target = getValidPasses(holder, bs)[0]!
    useGameStore.setState({ boardState: bs })

    useGameStore.getState().passBall(target)

    const s = useGameStore.getState()
    expect(s.boardState).not.toBe(bs)
    expect(s.boardState!.actionPoints).toBeLessThan(bs.actionPoints)
    // The store only keeps a selection alongside the 'pass' interaction mode.
    if (s.interactionMode === 'pass') {
      expect(s.selectedPieceId).toBe(s.boardState!.ball.holderId)
    } else {
      expect(s.interactionMode).toBeNull()
      expect(s.selectedPieceId).toBeNull()
    }
  })
})

describe('useGameStore — endTurn', () => {
  it('endTurn is a no-op with no board', () => {
    useGameStore.getState().endTurn()
    expect(useGameStore.getState().boardState).toBeNull()
  })

  it('endTurn hands the turn to the opponent', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white') })
    useGameStore.getState().endTurn()
    expect(useGameStore.getState().boardState!.turn).toBe('black')
  })

  it('no longer offers resetTurn: it reset permissions by hand and missed the pass used', () => {
    // The engine owns the turn reset (applyEndTurn); a second copy here drifted.
    expect('resetTurn' in useGameStore.getState()).toBe(false)
  })
})

describe('useGameStore — authority (AD-5)', () => {
  const firstMove = (bs: ReturnType<typeof getInitialBoardState>) => {
    const rook = bs.pieces.find(p => p.id === 'white_rook_0_1')!
    return { rook, target: getValidMoves(rook, bs)[0]! }
  }

  it('starts without authority and rejects every action until the client sets it', () => {
    useGameStore.getState().reset()
    expect(useGameStore.getState().authority).toBeNull()
    const bs = getInitialBoardState('white')
    useGameStore.getState().setBoardState(bs)
    const { rook, target } = firstMove(bs)

    useGameStore.getState().movePiece(rook.id, target)
    useGameStore.getState().endTurn()
    expect(useGameStore.getState().boardState).toBe(bs)

    useGameStore.getState().setAuthority('local')
    useGameStore.getState().movePiece(rook.id, target)
    expect(useGameStore.getState().boardState).not.toBe(bs)
  })

  it('rejects a pass too while there is no authority', () => {
    useGameStore.getState().reset()
    const bs = getInitialBoardState('white')
    useGameStore.getState().setBoardState(bs)
    const holder = bs.pieces.find(p => p.id === bs.ball.holderId)!
    useGameStore.getState().passBall(getValidPasses(holder, bs)[0]!)
    expect(useGameStore.getState().boardState).toBe(bs)
  })

  it('reset() drops the authority set for the previous match', () => {
    useGameStore.getState().setAuthority('local')
    useGameStore.getState().reset()
    expect(useGameStore.getState().authority).toBeNull()
  })
})

describe('useGameStore — origin of each change and the local move event', () => {
  const events: LocalMoveAccepted[] = []
  let stop: () => void = () => {}
  beforeEach(() => {
    events.length = 0
    stop = onLocalMoveAccepted(e => { events.push(e) })
  })
  afterEach(() => stop())

  it('marks a board set from outside (bot replay, realtime, load) as a projection, with no event', () => {
    const bs = getInitialBoardState('white')
    useGameStore.getState().setBoardState(bs)
    expect(useGameStore.getState().lastChangeOrigin).toBe('projection')
    expect(events).toEqual([])
  })

  it('emits one event per accepted local move, pass and end of turn, with the boards around it', () => {
    const bs = getInitialBoardState('white')
    useGameStore.getState().setBoardState(bs)
    const rook = bs.pieces.find(p => p.id === 'white_rook_0_1')!
    useGameStore.getState().movePiece(rook.id, getValidMoves(rook, bs)[0]!)
    const afterMove = useGameStore.getState().boardState!
    expect(useGameStore.getState().lastChangeOrigin).toBe('local')

    const holder = afterMove.pieces.find(p => p.id === afterMove.ball.holderId)!
    useGameStore.getState().passBall(getValidPasses(holder, afterMove)[0]!)
    const afterPass = useGameStore.getState().boardState!
    useGameStore.getState().endTurn()

    expect(events.map(e => e.action)).toEqual(['move', 'pass', 'endTurn'])
    expect(events[0]).toMatchObject({ previous: bs, boardState: afterMove })
    expect(events[1]).toMatchObject({ previous: afterMove, boardState: afterPass })
    expect(events[2]!.boardState).toBe(useGameStore.getState().boardState)
  })

  it('emits nothing for a rejected action', () => {
    const bs = getInitialBoardState('white')
    useGameStore.getState().setBoardState(bs)
    useGameStore.getState().movePiece('does_not_exist', { x: 0, y: 2 })
    useGameStore.getState().passBall({ x: 8, y: 11 })
    expect(events).toEqual([])
    expect(useGameStore.getState().lastChangeOrigin).toBe('projection')
  })

  it('fires the event after the store holds the new board, so a listener reads it', () => {
    const seen: unknown[] = []
    const off = onLocalMoveAccepted(e => seen.push(useGameStore.getState().boardState === e.boardState))
    const bs = getInitialBoardState('white')
    useGameStore.getState().setBoardState(bs)
    useGameStore.getState().endTurn()
    off()
    expect(seen).toEqual([true])
  })

  it('keeps notifying the other listeners when one throws, and reports the error apart', async () => {
    const reported: unknown[] = []
    const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation((cb) => {
      try { cb() } catch (err) { reported.push(err) }
    })
    const boom = new Error('listener failed')
    const offBad = onLocalMoveAccepted(() => { throw boom })
    const later: string[] = []
    const offGood = onLocalMoveAccepted(e => later.push(e.action))
    useGameStore.getState().setBoardState(getInitialBoardState('white'))
    expect(() => useGameStore.getState().endTurn()).not.toThrow()
    offBad(); offGood(); queue.mockRestore()
    expect(later).toEqual(['endTurn'])
    expect(reported).toEqual([boom])
  })

  it('stops notifying a listener once it unsubscribes', () => {
    stop()
    useGameStore.getState().setBoardState(getInitialBoardState('white'))
    useGameStore.getState().endTurn()
    expect(events).toEqual([])
  })

  it('marks reset() as its own origin', () => {
    useGameStore.getState().reset()
    expect(useGameStore.getState().lastChangeOrigin).toBe('reset')
  })
})

describe('useGameStore — reset', () => {
    it('returns the store to its initial state', () => {
        useGameStore.setState({
            boardState: getInitialBoardState('white'),
            selectedPieceId: 'white_rook_0_1',
            interactionMode: 'move',
        })

        useGameStore.getState().reset()

        const s = useGameStore.getState()
        expect(s.boardState).toBeNull()
        expect(s.selectedPieceId).toBeNull()
        expect(s.interactionMode).toBeNull()
    })

    it('clears the previous match so a new one cannot re-detect its final goal', () => {
        // The store is a module-global singleton: without reset, a new match
        // mounts on the last board — which ended on a goal (webapp PR #42).
        useGameStore.setState({ boardState: getInitialBoardState('white') })
        useGameStore.getState().reset()
        expect(useGameStore.getState().boardState).toBeNull()
    })

  it('drops the move/pass filter when another piece, or none, is selected', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white'), selectedPieceId: 'white_queen', interactionMode: 'pass' })
    useGameStore.getState().setSelectedPieceId('white_queen')
    expect(useGameStore.getState().interactionMode).toBe('pass')
    useGameStore.getState().setSelectedPieceId('white_rook_0_1')
    expect(useGameStore.getState().interactionMode).toBeNull()
    useGameStore.setState({ interactionMode: 'move' })
    useGameStore.getState().setSelectedPieceId(null)
    expect(useGameStore.getState().interactionMode).toBeNull()
  })
})

describe('useGameStore — a selection belongs to its turn (Story 8.4)', () => {
  it('drops the selection and the mode when the turn passes, by ending it or by a new board', () => {
    const board = getInitialBoardState('white')
    const holder = board.ball.holderId!
    useGameStore.setState({ boardState: board, selectedPieceId: holder, interactionMode: 'pass' })
    useGameStore.getState().endTurn()
    expect(useGameStore.getState()).toMatchObject({ selectedPieceId: null, interactionMode: null })

    useGameStore.setState({ boardState: board, selectedPieceId: holder, interactionMode: 'move' })
    useGameStore.getState().setBoardState({ ...board, turn: 'black' })
    expect(useGameStore.getState()).toMatchObject({ selectedPieceId: null, interactionMode: null })
  })

  it('keeps them for a board of the same turn', () => {
    const board = getInitialBoardState('white')
    useGameStore.setState({ boardState: board, selectedPieceId: board.ball.holderId, interactionMode: 'move' })
    useGameStore.getState().setBoardState({ ...board })
    expect(useGameStore.getState()).toMatchObject({ selectedPieceId: board.ball.holderId, interactionMode: 'move' })
  })

  it('drops them for the same side on another turn or after a goal (a resync, a kickoff)', () => {
    const board = getInitialBoardState('white')
    const pick = () => useGameStore.setState({ boardState: board, selectedPieceId: board.ball.holderId, interactionMode: 'move' })
    pick()
    useGameStore.getState().setBoardState({ ...board, turnNumber: (board.turnNumber ?? 1) + 2 })
    expect(useGameStore.getState()).toMatchObject({ selectedPieceId: null, interactionMode: null })
    pick()
    useGameStore.getState().setBoardState({ ...board, score: { ...board.score, white: board.score.white + 1 } })
    expect(useGameStore.getState()).toMatchObject({ selectedPieceId: null, interactionMode: null })
  })
})

describe('useGameStore — the pass keeps its receiver only while the turn lasts (Story 8.4)', () => {
  // A pass from the kickoff holder to a teammate, on the real engine.
  const teammatePass = (board: ReturnType<typeof getInitialBoardState>) => {
    const holder = board.pieces.find(p => p.id === board.ball.holderId)!
    for (const to of getValidPasses(holder, board)) {
      const receiver = board.pieces.find(p => p.side === holder.side && p.pos.x === to.x && p.pos.y === to.y)
      if (receiver) return { to, receiver }
    }
    throw new Error('no teammate in reach')
  }

  it('keeps the receiver selected, filtering passes, while AP remain', () => {
    const board = getInitialBoardState('white')
    const { to, receiver } = teammatePass(board)
    useGameStore.setState({ boardState: board, selectedPieceId: board.ball.holderId, interactionMode: 'pass' })
    useGameStore.getState().passBall(to)
    expect(useGameStore.getState()).toMatchObject({ selectedPieceId: receiver.id, interactionMode: 'pass' })
  })

  it('selects nothing when the pass spends the last AP and the turn goes to the rival', () => {
    const board = { ...getInitialBoardState('white'), actionPoints: 1 }
    const { to } = teammatePass(board)
    useGameStore.setState({ boardState: board, selectedPieceId: board.ball.holderId, interactionMode: 'pass' })
    useGameStore.getState().passBall(to)
    const after = useGameStore.getState()
    expect(after.boardState!.turn).toBe('black')
    expect(after).toMatchObject({ selectedPieceId: null, interactionMode: null })
  })

  it('gives a receiver that already passed this turn no pass filter', () => {
    const base = getInitialBoardState('white')
    const { to, receiver } = teammatePass(base)
    const board = { ...base, pieces: base.pieces.map(p => (p.id === receiver.id ? { ...p, passUsedOnTurn: base.turnNumber ?? 1 } : p)) }
    useGameStore.setState({ boardState: board, selectedPieceId: board.ball.holderId, interactionMode: 'pass' })
    useGameStore.getState().passBall(to)
    expect(useGameStore.getState()).toMatchObject({ selectedPieceId: receiver.id, interactionMode: null })
  })
})
