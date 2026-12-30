import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'

// framer-motion drives layout animations that jsdom can't run; replace its
// primitives with plain elements so rendering is deterministic. Only DOM-safe
// props are forwarded (motion-only props like `layout`/`animate` are dropped).
vi.mock('framer-motion', () => {
  const make = (Tag: string) =>
    ({ children, animate: _animate, initial: _initial, transition: _transition, layout: _layout, ...domProps }: {
      children?: React.ReactNode
      [key: string]: unknown
    }) => <Tag {...domProps}>{children}</Tag>
  return {
    motion: new Proxy({}, { get: (_t, tag: string) => make(tag) }),
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    MotionConfig: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useReducedMotion: vi.fn(() => false),
  }
})

// Spy on move/pass validity so specific tests can force deterministic
// "no legal destination" scenarios without depending on real board geometry.
vi.mock('@scriptonita/chess-football-engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@scriptonita/chess-football-engine')>()
  return { ...actual, getValidMoves: vi.fn(actual.getValidMoves), getValidPasses: vi.fn(actual.getValidPasses) }
})

import GameBoard from './game-board'
import { useGameStore, getInitialBoardState } from '../../store/use-game-store'
import { getValidMoves, getValidPasses } from '@scriptonita/chess-football-engine'
import { useReducedMotion } from 'framer-motion'
import { GameI18nProvider } from '../../i18n'

// Interpolating translator, so a label assertion checks the composed sentence
// a screen reader would actually read — not just which key was picked.
const withI18n = (ui: React.ReactNode) => (
  <GameI18nProvider t={(key, values) =>
    values ? `${key}(${Object.entries(values).map(([k, v]) => `${k}=${v}`).join(',')})` : key
  }>
    {ui}
  </GameI18nProvider>
)

beforeEach(() => {
  useGameStore.setState({ boardState: null, selectedPieceId: null, interactionMode: null, authority: 'local' })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('GameBoard', () => {
  it('renders nothing without a board state', () => {
    const { container } = render(<GameBoard userSide="white" />)
    expect(container.firstChild).toBeNull()
  })

  it('exposes the board as a labelled 9x12 grid, not an opaque application region', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white') })
    render(<GameBoard userSide="white" />)

    const grid = screen.getByRole('grid', { name: 'boardAriaLabel' })
    expect(grid).toHaveAttribute('aria-rowcount', '12')
    expect(grid).toHaveAttribute('aria-colcount', '9')
    expect(screen.getAllByRole('row')).toHaveLength(12)
    expect(screen.getAllByRole('gridcell')).toHaveLength(108)
    // role="application" muted the screen reader's reading mode for nothing.
    expect(screen.queryByRole('application')).not.toBeInTheDocument()
  })

  it('names every square by coordinate and contents', () => {
    const state = getInitialBoardState('white')
    useGameStore.setState({ boardState: state })
    render(withI18n(<GameBoard userSide="white" />))

    const labels = screen.getAllByRole('gridcell').map(c => c.getAttribute('aria-label'))
    expect(labels).toHaveLength(108)
    // Every square names its own coordinate, so the cursor position is never ambiguous.
    expect(labels.filter(l => /square=A1[,)]/.test(l ?? ''))).toHaveLength(1)
    expect(labels.filter(l => /square=I12[,)]/.test(l ?? ''))).toHaveLength(1)

    // An occupied square announces the piece and its team; an empty one says so.
    const occupied = state.pieces.length
    expect(labels.filter(l => l?.startsWith('square.piece'))).toHaveLength(occupied)
    expect(labels.filter(l => l?.startsWith('square.empty'))).toHaveLength(108 - occupied)
    // Exactly one square carries the ball, whoever holds it.
    expect(labels.filter(l => l?.includes('WithBall'))).toHaveLength(1)
    // A piece square carries the piece name and its team, not just a coordinate.
    const aPiece = labels.find(l => l?.startsWith('square.piece'))!
    expect(aPiece).toMatch(/piece=\w+/)
    expect(aPiece).toMatch(/team=team(White|Black)/)
  })

  it('tracks the keyboard cursor with aria-activedescendant', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white') })
    render(<GameBoard userSide="white" />)

    const grid = screen.getByRole('grid')
    expect(grid).not.toHaveAttribute('aria-activedescendant')

    fireEvent.keyDown(grid, { key: 'ArrowUp' })

    const active = grid.getAttribute('aria-activedescendant')
    expect(active).toBeTruthy()
    expect(document.getElementById(active!)).toHaveAttribute('role', 'gridcell')
  })

  it('is not keyboard-operable when keyboardNav is disabled', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white') })
    render(<GameBoard userSide="white" keyboardNav={false} />)
    // Still a grid for screen readers — just not a tab stop.
    expect(screen.getByRole('grid')).not.toHaveAttribute('tabindex')
  })

  it('renders coordinate guides when showCoordinates is set', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white') })
    render(<GameBoard userSide="white" showCoordinates />)
    // RANK_LABELS run 1..12; the guides render them around the board.
    expect(screen.getAllByText('12').length).toBeGreaterThan(0)
  })

  it('clears the current selection and interaction mode on Escape', () => {
    useGameStore.setState({
      boardState: getInitialBoardState('white'),
      selectedPieceId: 'white_rook_0_1',
      interactionMode: 'move',
    })
    render(<GameBoard userSide="white" />)

    fireEvent.keyDown(screen.getByRole('grid'), { key: 'Escape' })

    const s = useGameStore.getState()
    expect(s.selectedPieceId).toBeNull()
    expect(s.interactionMode).toBeNull()
  })
})

describe('GameBoard — keyboard shortcuts tooltip (§12)', () => {
  it('shows a shortcuts button when keyboardNav is enabled', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white') })
    render(<GameBoard userSide="white" />)
    expect(screen.getByRole('button', { name: 'shortcuts.buttonLabel' })).toBeInTheDocument()
  })

  it('does not show a shortcuts button when keyboardNav is disabled', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white') })
    render(<GameBoard userSide="white" keyboardNav={false} />)
    expect(screen.queryByRole('button', { name: 'shortcuts.buttonLabel' })).not.toBeInTheDocument()
  })

  it('reveals the shortcut list on click and hides it again on a second click', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white') })
    render(<GameBoard userSide="white" />)

    expect(screen.queryByText('shortcuts.title')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'shortcuts.buttonLabel' }))
    expect(screen.getByText('shortcuts.title')).toBeInTheDocument()
    expect(screen.getByText('shortcuts.move')).toBeInTheDocument()
    expect(screen.getByText('shortcuts.pass')).toBeInTheDocument()
    expect(screen.getByText('shortcuts.cancel')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'shortcuts.buttonLabel' }))
    expect(screen.queryByText('shortcuts.title')).not.toBeInTheDocument()
  })

  it('closes on Escape pressed on the shortcuts button itself', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white') })
    render(<GameBoard userSide="white" />)

    const trigger = screen.getByRole('button', { name: 'shortcuts.buttonLabel' })
    fireEvent.click(trigger)
    expect(screen.getByText('shortcuts.title')).toBeInTheDocument()

    // Escape has to be handled where the focus actually is: the wrapper stops
    // propagation, so the board's own handler never receives this event.
    fireEvent.keyDown(trigger, { key: 'Escape' })
    expect(screen.queryByText('shortcuts.title')).not.toBeInTheDocument()
  })

  it('closes on Escape pressed on the board, and that Escape does not also drop the selection', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white'), selectedPieceId: 'white_rook_0_1' })
    render(<GameBoard userSide="white" />)

    fireEvent.click(screen.getByRole('button', { name: 'shortcuts.buttonLabel' }))
    fireEvent.keyDown(screen.getByRole('grid'), { key: 'Escape' })
    expect(screen.queryByText('shortcuts.title')).not.toBeInTheDocument()
    expect(useGameStore.getState().selectedPieceId).toBe('white_rook_0_1')

    fireEvent.keyDown(screen.getByRole('grid'), { key: 'Escape' })
    expect(useGameStore.getState().selectedPieceId).toBeNull()
  })

  it('returns the focus to its button when Escape closes it from inside', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white') })
    render(<GameBoard userSide="white" />)
    const trigger = screen.getByRole('button', { name: 'shortcuts.buttonLabel' })
    fireEvent.click(trigger)
    const legend = screen.getByText('shortcuts.title')
    legend.setAttribute('tabindex', '-1')
    legend.focus()
    fireEvent.keyDown(legend, { key: 'Escape' })
    expect(screen.queryByText('shortcuts.title')).not.toBeInTheDocument()
    expect(document.activeElement).toBe(trigger)
  })

  it('leaves an Escape aimed at a modal dialog to the dialog', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white') })
    render(
      <>
        <GameBoard userSide="white" />
        <div role="dialog" aria-modal="true"><button>Keep playing</button></div>
      </>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'shortcuts.buttonLabel' }))
    const reachedDialog = vi.fn()
    const dialogButton = screen.getByRole('button', { name: 'Keep playing' })
    dialogButton.addEventListener('keydown', reachedDialog)
    fireEvent.keyDown(dialogButton, { key: 'Escape' })
    expect(reachedDialog).toHaveBeenCalled()
    expect(screen.getByText('shortcuts.title')).toBeInTheDocument()
  })

  it('closes on an outside click (e.g. clicking a board square)', () => {
    vi.mocked(getValidMoves).mockReturnValue([])
    vi.mocked(getValidPasses).mockReturnValue([])
    useGameStore.setState({ boardState: getInitialBoardState('white') })
    const { container } = render(<GameBoard userSide="white" />)

    fireEvent.click(screen.getByRole('button', { name: 'shortcuts.buttonLabel' }))
    expect(screen.getByText('shortcuts.title')).toBeInTheDocument()

    const squares = container.querySelectorAll('[role="gridcell"]')
    fireEvent.mouseDown(squares[0])
    expect(screen.queryByText('shortcuts.title')).not.toBeInTheDocument()
  })
})

describe('GameBoard — invalid-action shake (§16)', () => {
  beforeEach(() => {
    vi.mocked(getValidMoves).mockReturnValue([])
    vi.mocked(getValidPasses).mockReturnValue([])
  })

  it('briefly shows shake feedback when clicking an illegal destination with a piece selected', () => {
    vi.useFakeTimers()
    useGameStore.setState({
      boardState: getInitialBoardState('white'),
      selectedPieceId: 'white_rook_0_1',
    })
    const { container } = render(<GameBoard userSide="white" />)

    const squares = container.querySelectorAll('[role="gridcell"]')
    expect(squares.length).toBeGreaterThan(0)
    fireEvent.click(squares[0])

    expect(screen.getByTestId('invalid-action-shake')).toBeInTheDocument()

    act(() => { vi.advanceTimersByTime(200) })
    expect(screen.queryByTestId('invalid-action-shake')).not.toBeInTheDocument()

    vi.useRealTimers()
  })

  it('also shakes when clicking an occupied square that is not a legal target (e.g. an unreachable enemy piece)', () => {
    vi.useFakeTimers()
    const boardState = getInitialBoardState('white')
    const blackPieceIndex = boardState.pieces.findIndex(p => p.side === 'black')
    useGameStore.setState({ boardState, selectedPieceId: 'white_rook_0_1' })
    const { container } = render(<GameBoard userSide="white" />)

    const blackPieceEl = container.querySelectorAll('.z-10')[blackPieceIndex]
    expect(blackPieceEl).toBeTruthy()
    fireEvent.click(blackPieceEl)

    expect(screen.getByTestId('invalid-action-shake')).toBeInTheDocument()
    vi.useRealTimers()
  })

  it('does not shake when clicking a square with no piece selected', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white'), selectedPieceId: null })
    const { container } = render(<GameBoard userSide="white" />)

    const squares = container.querySelectorAll('[role="gridcell"]')
    fireEvent.click(squares[0])

    expect(screen.queryByTestId('invalid-action-shake')).not.toBeInTheDocument()
  })
})

describe('GameBoard — pass trajectory preview (§16)', () => {
  const ROWS = 12
  const COLS = 9
  const squareIndex = (x: number, y: number) => (ROWS - 1 - y) * COLS + x

  function setUpBallCarrierAt(x: number, y: number, extraPieces: ReturnType<typeof getInitialBoardState>['pieces'] = []) {
    const boardState = getInitialBoardState('white')
    const carrier = boardState.pieces[0]
    carrier.pos = { x, y }
    boardState.ball = { pos: { x, y }, holderId: carrier.id }
    boardState.pieces = [...boardState.pieces.filter(p => p.id !== carrier.id), carrier, ...extraPieces]
    useGameStore.setState({ boardState, selectedPieceId: carrier.id })
    return carrier
  }

  beforeEach(() => {
    vi.mocked(getValidMoves).mockReturnValue([])
    vi.mocked(getValidPasses).mockReturnValue([{ x: 3, y: 5 }])
  })

  it('shows a safe-colored dashed line from the carrier to a hovered pass target', () => {
    setUpBallCarrierAt(1, 5)
    const { container } = render(<GameBoard userSide="white" />)

    const squares = container.querySelectorAll('[role="gridcell"]')
    fireEvent.mouseEnter(squares[squareIndex(3, 5)])

    const line = screen.getByTestId('pass-trajectory-line')
    expect(line).toHaveAttribute('stroke', 'var(--pass-highlight)')
  })

  it('shows a danger-colored line when an enemy piece sits on the path', () => {
    const interceptor = { id: 'black_interceptor', type: 'rook' as const, side: 'black' as const, pos: { x: 2, y: 5 }, hasMovedThisTurn: false }
    setUpBallCarrierAt(1, 5, [interceptor])
    const { container } = render(<GameBoard userSide="white" />)

    const squares = container.querySelectorAll('[role="gridcell"]')
    fireEvent.mouseEnter(squares[squareIndex(3, 5)])

    const line = screen.getByTestId('pass-trajectory-line')
    expect(line).toHaveAttribute('stroke', 'var(--danger)')
  })

  it('hides the line on mouse leave', () => {
    setUpBallCarrierAt(1, 5)
    const { container } = render(<GameBoard userSide="white" />)

    const squares = container.querySelectorAll('[role="gridcell"]')
    const target = squares[squareIndex(3, 5)]
    fireEvent.mouseEnter(target)
    expect(screen.getByTestId('pass-trajectory-line')).toBeInTheDocument()

    fireEvent.mouseLeave(target)
    expect(screen.queryByTestId('pass-trajectory-line')).not.toBeInTheDocument()
  })

  it('drops the line once the ball or the selection changes: a finger never leaves the square it touched', () => {
    setUpBallCarrierAt(1, 5)
    const { container } = render(<GameBoard userSide="white" />)
    fireEvent.touchStart(container.querySelectorAll('[role="gridcell"]')[squareIndex(3, 5)])
    expect(screen.getByTestId('pass-trajectory-line')).toBeInTheDocument()

    // The ball reaches another piece, which is now the selected one.
    act(() => { setUpBallCarrierAt(6, 2) })
    expect(screen.queryByTestId('pass-trajectory-line')).not.toBeInTheDocument()
  })

  it('flags danger when the enemy sits exactly on the destination square (applyPass walks the full path, incl. destination)', () => {
    const interceptor = { id: 'black_interceptor', type: 'rook' as const, side: 'black' as const, pos: { x: 3, y: 5 }, hasMovedThisTurn: false }
    setUpBallCarrierAt(1, 5, [interceptor])
    const { container } = render(<GameBoard userSide="white" />)

    const squares = container.querySelectorAll('[role="gridcell"]')
    fireEvent.mouseEnter(squares[squareIndex(3, 5)])

    expect(screen.getByTestId('pass-trajectory-line')).toHaveAttribute('stroke', 'var(--danger)')
  })

  it('ignores pieces on the straight-line path for a knight carrier (applyPass only checks the destination for knights)', () => {
    const enemyOnPath = { id: 'black_on_path', type: 'rook' as const, side: 'black' as const, pos: { x: 2, y: 5 }, hasMovedThisTurn: false }
    const carrier = setUpBallCarrierAt(1, 5, [enemyOnPath])
    carrier.type = 'knight'
    const { container } = render(<GameBoard userSide="white" />)

    const squares = container.querySelectorAll('[role="gridcell"]')
    fireEvent.mouseEnter(squares[squareIndex(3, 5)])

    expect(screen.getByTestId('pass-trajectory-line')).toHaveAttribute('stroke', 'var(--pass-highlight)')
  })
})

describe('GameBoard — sequential replay of a multi-action opponent turn (§4)', () => {
  const ROWS = 12
  const COLS = 9
  const squareIndex = (x: number, y: number) => (ROWS - 1 - y) * COLS + x
  const hasHighlight = (squares: NodeListOf<Element>, x: number, y: number) =>
    squares[squareIndex(x, y)].className.includes('bg-last-move-highlight/20')

  beforeEach(() => {
    vi.mocked(getValidMoves).mockReturnValue([])
    vi.mocked(getValidPasses).mockReturnValue([])
  })

  function opponentTurnBoardState() {
    const boardState = getInitialBoardState('white')
    boardState.turn = 'black'
    boardState.turnNumber = 3
    boardState.moveHistory = []
    return boardState
  }

  function finishedOpponentTurnBoardState(boardState: ReturnType<typeof getInitialBoardState>) {
    return {
      ...boardState,
      turn: 'white' as const,
      lastMove: { type: 'move' as const, from: { x: 4, y: 6 }, to: { x: 5, y: 6 }, playerId: 'black_piece', at: 2 },
      moveHistory: [
        { type: 'move' as const, pieceType: 'rook' as const, pieceSide: 'black' as const, from: { x: 2, y: 6 }, to: { x: 3, y: 6 }, at: 1, turnNumber: 3 },
        { type: 'move' as const, pieceType: 'rook' as const, pieceSide: 'black' as const, from: { x: 4, y: 6 }, to: { x: 5, y: 6 }, at: 2, turnNumber: 3 },
      ],
    }
  }

  it('reveals a multi-action opponent turn step by step before settling on the final move', () => {
    vi.useFakeTimers()
    const boardState = opponentTurnBoardState()
    useGameStore.setState({ boardState, selectedPieceId: null })
    const { container } = render(<GameBoard userSide="white" />)

    act(() => { useGameStore.setState({ boardState: finishedOpponentTurnBoardState(boardState) }) })

    const squares = container.querySelectorAll('[role="gridcell"]')
    expect(hasHighlight(squares, 2, 6)).toBe(true)
    expect(hasHighlight(squares, 3, 6)).toBe(true)
    expect(hasHighlight(squares, 4, 6)).toBe(false)

    act(() => { vi.advanceTimersByTime(400) })

    expect(hasHighlight(squares, 4, 6)).toBe(true)
    expect(hasHighlight(squares, 5, 6)).toBe(true)
    expect(hasHighlight(squares, 2, 6)).toBe(false)

    vi.useRealTimers()
  })

  // Story 8.5: the bot's turn is applied state by state, each action already shown
  // on the board; the turn coming back must not replay them a second time.
  it('does not replay actions the board already showed one by one', () => {
    vi.useFakeTimers()
    const boardState = opponentTurnBoardState()
    useGameStore.setState({ boardState, selectedPieceId: null })
    const { container } = render(<GameBoard userSide="white" />)
    const final = finishedOpponentTurnBoardState(boardState)

    // First action, still black's turn; then the second with the turn handed over.
    act(() => { useGameStore.setState({ boardState: { ...boardState, moveHistory: final.moveHistory.slice(0, 1), lastMove: { type: 'move', from: { x: 2, y: 6 }, to: { x: 3, y: 6 }, playerId: 'black_piece', at: 1 } } }) })
    act(() => { useGameStore.setState({ boardState: final }) })

    const squares = container.querySelectorAll('[role="gridcell"]')
    // Straight to the real last move: the first action's trail is not shown again.
    expect(hasHighlight(squares, 4, 6)).toBe(true)
    expect(hasHighlight(squares, 5, 6)).toBe(true)
    expect(hasHighlight(squares, 2, 6)).toBe(false)
    vi.useRealTimers()
  })

  it('replays what arrived together even when the engine\'s history is full and slides', () => {
    vi.useFakeTimers()
    const filler = Array.from({ length: 60 }, (_, i) => ({ type: 'move' as const, pieceType: 'rook' as const, pieceSide: (i % 2 ? 'black' : 'white') as 'black' | 'white', from: { x: 0, y: 0 }, to: { x: 0, y: 1 }, at: i - 100, turnNumber: 1 }))
    const boardState = { ...opponentTurnBoardState(), moveHistory: filler }
    useGameStore.setState({ boardState, selectedPieceId: null })
    const { container } = render(<GameBoard userSide="white" />)
    const two = finishedOpponentTurnBoardState(boardState).moveHistory
    // Still 60 entries: the two new ones push the two oldest out.
    act(() => { useGameStore.setState({ boardState: { ...finishedOpponentTurnBoardState(boardState), moveHistory: [...filler.slice(2), ...two] } }) })
    const squares = container.querySelectorAll('[role="gridcell"]')
    expect(hasHighlight(squares, 2, 6)).toBe(true)
    expect(hasHighlight(squares, 4, 6)).toBe(false)
    vi.useRealTimers()
  })

  it('does not replay the history of the first board it is given (a match loaded)', () => {
    vi.useFakeTimers()
    useGameStore.setState({ boardState: null, selectedPieceId: null })
    const { container } = render(<GameBoard userSide="white" />)
    act(() => { useGameStore.setState({ boardState: finishedOpponentTurnBoardState(opponentTurnBoardState()) }) })
    const squares = container.querySelectorAll('[role="gridcell"]')
    expect(hasHighlight(squares, 2, 6)).toBe(false)
    expect(hasHighlight(squares, 4, 6)).toBe(true)
    vi.useRealTimers()
  })

  it('ignores clicks while the replay is in progress', () => {
    vi.useFakeTimers()
    const boardState = opponentTurnBoardState()
    useGameStore.setState({ boardState, selectedPieceId: null })
    const { container } = render(<GameBoard userSide="white" />)

    act(() => { useGameStore.setState({ boardState: finishedOpponentTurnBoardState(boardState) }) })

    // A white piece is now selectable (it's white's turn) — but the replay
    // (triggered by the turn flip above) should still be mid-flight, so
    // clicking it must not select it.
    const ownPieceIndex = finishedOpponentTurnBoardState(boardState).pieces.findIndex(p => p.side === 'white')
    fireEvent.click(container.querySelectorAll('.z-10')[ownPieceIndex])

    expect(useGameStore.getState().selectedPieceId).toBeNull()

    // Once the replay finishes, clicks work again. Re-query the piece node
    // after the timer advances — each replay step re-render remounts the
    // (mocked) motion.div tree, so a DOM reference taken before now is stale.
    act(() => { vi.advanceTimersByTime(350) })
    act(() => { vi.advanceTimersByTime(350) })
    fireEvent.click(container.querySelectorAll('.z-10')[ownPieceIndex])
    expect(useGameStore.getState().selectedPieceId).not.toBeNull()

    vi.useRealTimers()
  })

  it('skips straight to the final move when prefers-reduced-motion is set', () => {
    vi.mocked(useReducedMotion).mockReturnValue(true)
    const boardState = opponentTurnBoardState()
    useGameStore.setState({ boardState, selectedPieceId: null })
    const { container } = render(<GameBoard userSide="white" />)

    act(() => { useGameStore.setState({ boardState: finishedOpponentTurnBoardState(boardState) }) })

    const squares = container.querySelectorAll('[role="gridcell"]')
    expect(hasHighlight(squares, 4, 6)).toBe(true)
    expect(hasHighlight(squares, 5, 6)).toBe(true)
    expect(hasHighlight(squares, 2, 6)).toBe(false)

    vi.mocked(useReducedMotion).mockReturnValue(false)
  })
})

describe('GameBoard — pitch surface', () => {
  it('layers the grass grain and chalk markings between the squares and the pieces', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white') })
    render(<GameBoard userSide="white" />)
    const board = screen.getByTestId('board-root')
    const grass = board.querySelector('[data-testid="grass-overlay"]') as HTMLElement
    const markings = board.querySelector('[data-testid="pitch-markings"]') as HTMLElement
    const pieces = board.querySelector('[data-testid="pieces-layer"]') as HTMLElement
    expect(grass).not.toBeNull()
    expect(markings).not.toBeNull()
    expect(pieces).not.toBeNull()
    const order = Array.from(grass.parentElement!.children)
    expect(order.indexOf(grass)).toBeLessThan(order.indexOf(markings))
    expect(order.indexOf(markings)).toBeLessThan(order.indexOf(pieces))
  })

  it('positions pieces with GPU-friendly transforms (no left/top layout animation)', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white') })
    render(<GameBoard userSide="white" />)
    const pieces = screen.getByTestId('board-root').querySelector('[data-testid="pieces-layer"]') as HTMLElement
    const wrappers = pieces.querySelectorAll('[data-piece-id]')
    expect(wrappers.length).toBe(getInitialBoardState('white').pieces.length)
    wrappers.forEach(w => {
      const el = w as HTMLElement
      expect(el.style.willChange).toBe('transform')
      expect(el.style.left).toBe('0px')
      expect(el.style.top).toBe('0px')
    })
  })
})

describe('GameBoard — toolbar placement', () => {
  it('renders the ball-holder chip and shortcuts button above the grid by default', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white') })
    render(<GameBoard userSide="white" />)
    expect(screen.getByTestId('board-root').querySelector('[data-testid="board-toolbar"]')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'shortcuts.buttonLabel' })).toBeInTheDocument()
  })

  it('omits the toolbar when the app places those controls elsewhere (toolbar={false})', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white') })
    render(<GameBoard userSide="white" toolbar={false} />)
    expect(screen.getByTestId('board-root').querySelector('[data-testid="board-toolbar"]')).toBeNull()
    expect(screen.queryByRole('button', { name: 'shortcuts.buttonLabel' })).toBeNull()
    // keyboard operation itself is unaffected
    expect(screen.getByRole('grid')).toHaveAttribute('tabindex', '0')
  })
})

describe('GameBoard — interaction mode (was dead state)', () => {
  const SELECTED = 'white_rook_0_1'
  const targets = [{ x: 4, y: 4 }, { x: 5, y: 4 }]

  const setup = (interactionMode: 'move' | 'pass' | null) => {
    vi.mocked(getValidMoves).mockReturnValue(targets)
    vi.mocked(getValidPasses).mockReturnValue(targets)
    const board = getInitialBoardState('white')
    useGameStore.setState({
      boardState: { ...board, ball: { ...board.ball, holderId: SELECTED } },
      selectedPieceId: SELECTED,
      interactionMode,
    })
    return render(<GameBoard userSide="white" />)
  }

  it('shows both affordances when no mode is chosen', () => {
    setup(null)
    expect(screen.getAllByTestId('move-marker').length).toBeGreaterThan(0)
    expect(screen.getAllByTestId('pass-marker').length).toBeGreaterThan(0)
  })

  it('filters to moves only in move mode', () => {
    // Both apps render a Move/Pass selector that writes this. The board used to
    // ignore it completely and highlight everything either way.
    setup('move')
    expect(screen.getAllByTestId('move-marker').length).toBeGreaterThan(0)
    expect(screen.queryByTestId('pass-marker')).not.toBeInTheDocument()
  })

  it('filters to passes only in pass mode', () => {
    setup('pass')
    expect(screen.getAllByTestId('pass-marker').length).toBeGreaterThan(0)
    expect(screen.queryByTestId('move-marker')).not.toBeInTheDocument()
  })

  it('distinguishes move from pass by shape, not colour alone', () => {
    // A colour-blind player cannot tell yellow from blue; a filled dot from a
    // hollow ring, they can.
    setup(null)
    expect(screen.getAllByTestId('move-marker')[0].className).toMatch(/bg-move-highlight/)
    expect(screen.getAllByTestId('pass-marker')[0].className).toMatch(/border-2 border-pass-highlight/)
  })
})

describe('GameBoard — keyboard shortcut guards', () => {
  it('ignores M and P when a modifier is held (Cmd+P is Print)', () => {
    vi.mocked(getValidMoves).mockReturnValue([{ x: 4, y: 4 }])
    vi.mocked(getValidPasses).mockReturnValue([{ x: 4, y: 4 }])
    const board = getInitialBoardState('white')
    useGameStore.setState({
      boardState: { ...board, ball: { ...board.ball, holderId: 'white_rook_0_1' } },
      selectedPieceId: 'white_rook_0_1',
    })
    render(<GameBoard userSide="white" />)

    // Open the disambiguation popover on the doubly-valid square.
    const cell = screen.getAllByRole('gridcell').find(c => c.id.endsWith('-sq-4-4'))!
    fireEvent.click(cell)
    expect(screen.getByText('move')).toBeInTheDocument()

    const grid = screen.getByRole('grid')
    fireEvent.keyDown(grid, { key: 'p', metaKey: true })
    fireEvent.keyDown(grid, { key: 'm', ctrlKey: true })
    // Still open: neither modified key resolved it behind the user's back.
    expect(screen.getByText('move')).toBeInTheDocument()

    fireEvent.keyDown(grid, { key: 'm' })
    expect(screen.queryByText('move')).not.toBeInTheDocument()
  })
})

describe('GameBoard — forgiving taps on touch (Fitts)', () => {
  const SELECTED = 'white_rook_0_1'
  const board = getInitialBoardState('white')
  const occupied = (x: number, y: number) => board.pieces.some(p => p.pos.x === x && p.pos.y === y)
  // An empty legal target with an empty square right beside it (the near-miss).
  const target = { x: 0, y: 6 }
  const miss = { x: 1, y: 6 }
  const cell = (c: HTMLElement, x: number, y: number) => c.querySelector(`[id$="-sq-${x}-${y}"]`) as HTMLElement
  const rookPos = () => useGameStore.getState().boardState!.pieces.find(p => p.id === SELECTED)!.pos

  const setup = (props: { forgivingTaps?: boolean }, moves = [target]) => {
    expect(occupied(target.x, target.y) || occupied(miss.x, miss.y)).toBe(false)
    vi.mocked(getValidMoves).mockReturnValue(moves)
    vi.mocked(getValidPasses).mockReturnValue([])
    useGameStore.setState({ boardState: board, selectedPieceId: SELECTED })
    return render(<GameBoard userSide="white" {...props} />).container
  }
  const tap = (el: HTMLElement) => { fireEvent.touchStart(el); fireEvent.click(el) }

  it('resolves a touch on a square beside the only legal target to that target', () => {
    const c = setup({ forgivingTaps: true })
    tap(cell(c, miss.x, miss.y))
    expect(rookPos()).toEqual(target)
    expect(screen.queryByTestId('invalid-action-shake')).not.toBeInTheDocument()
  })

  it('does not guess when the tap touches two legal targets', () => {
    const c = setup({ forgivingTaps: true }, [target, { x: 2, y: 6 }])
    tap(cell(c, miss.x, miss.y))
    expect(rookPos()).toEqual({ x: 0, y: 1 })
    expect(screen.getByTestId('invalid-action-shake')).toBeInTheDocument()
  })

  it('never applies to a mouse click', () => {
    const c = setup({ forgivingTaps: true })
    fireEvent.click(cell(c, miss.x, miss.y))
    expect(rookPos()).toEqual({ x: 0, y: 1 })
    expect(screen.getByTestId('invalid-action-shake')).toBeInTheDocument()
  })

  it('is off unless the app opts in', () => {
    const c = setup({})
    tap(cell(c, miss.x, miss.y))
    expect(rookPos()).toEqual({ x: 0, y: 1 })
    expect(screen.getByTestId('invalid-action-shake')).toBeInTheDocument()
  })

  it('leaves a tap far from every target as a plain miss', () => {
    const c = setup({ forgivingTaps: true })
    tap(cell(c, 4, 6))
    expect(rookPos()).toEqual({ x: 0, y: 1 })
  })
})

describe('GameBoard — icon buttons meet the 44px target', () => {
  it('sizes the shortcuts button like the package Button', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white') })
    render(withI18n(<GameBoard userSide="white" />))
    const btn = screen.getByRole('button', { name: 'shortcuts.buttonLabel' })
    expect(btn.className).toContain('w-[44px]')
    expect(btn.className).toContain('h-[44px]')
  })
})

// Story 8.11 (RI-44): the first-match hint points at the piece with the ball by its
// square, and selecting it shows the engine's own destinations; the mark blocks nothing.
describe('GameBoard — the square a hint points at', () => {
  afterEach(async () => {
    // Back to the engine's own answers, the module mock's default.
    const actual = await vi.importActual<typeof import('@scriptonita/chess-football-engine')>('@scriptonita/chess-football-engine')
    vi.mocked(getValidMoves).mockImplementation(actual.getValidMoves)
    vi.mocked(getValidPasses).mockImplementation(actual.getValidPasses)
  })
  it('marks the holder\'s square; a click goes through to the queen and shows her real moves', async () => {
    const { GameHints } = await import('./game-hints')
    const actual = await vi.importActual<typeof import('@scriptonita/chess-football-engine')>('@scriptonita/chess-football-engine')
    const realMoves = actual.getValidMoves
    // Earlier tests in this file pin the engine's answers: the real ones here.
    vi.mocked(getValidMoves).mockImplementation(actual.getValidMoves)
    vi.mocked(getValidPasses).mockImplementation(actual.getValidPasses)
    const board = getInitialBoardState('white')
    useGameStore.setState({ boardState: board, hintAt: null })
    render(withI18n(<><GameBoard userSide="white" toolbar={false} /><GameHints userSide="white" seen={[]} onSeen={() => {}} /></>))
    const markers = screen.getAllByTestId('hint-marker')
    expect(markers).toHaveLength(1)
    expect(markers[0]).toHaveAttribute('aria-hidden', 'true')
    expect(markers[0].className).toContain('pointer-events-none')
    const cell = markers[0].closest('[role="gridcell"]')!
    expect(cell.getAttribute('aria-label')).toContain('square=E6')
    const queen = board.pieces.find(p => p.id === board.ball.holderId)!
    fireEvent.click(document.querySelector(`[data-piece-id="${queen.id}"]`)!.firstElementChild!)
    expect(useGameStore.getState().selectedPieceId).toBe(queen.id)
    // The engine's destinations from the opening position, every one marked.
    const expected = realMoves(queen, board)
    expect(expected.length).toBeGreaterThan(0)
    for (const m of expected) {
      const square = String.fromCharCode(65 + m.x) + (m.y + 1)
      const target = screen.getAllByRole('gridcell').find(c => c.getAttribute('aria-label')?.includes(`square=${square})`) || c.getAttribute('aria-label')?.includes(`square=${square},`))!
      expect(target.getAttribute('aria-label')).toMatch(/square\.(moveTarget|moveOrPassTarget)/)
    }
    // Selected, the hint moves on and the square is no longer marked.
    expect(screen.queryByTestId('hint-marker')).toBeNull()
  })

  it('draws no mark without a hint', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white'), hintAt: null })
    render(withI18n(<GameBoard userSide="white" toolbar={false} />))
    expect(screen.queryByTestId('hint-marker')).toBeNull()
  })
})

describe('GameBoard — seen from the player\'s side (Story 9.7)', () => {
  const squareOf = (cell: Element) => cell.id.match(/-sq-(\d+)-(\d+)$/)!.slice(1).map(Number)
  const rowsInOrder = () => screen.getAllByRole('row').map(r => [...r.querySelectorAll('[role="gridcell"]')].map(squareOf))

  it('playing white, rank 12 is at the top and file A on the left', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white') })
    render(<GameBoard userSide="white" />)
    const rows = rowsInOrder()
    expect(rows[0][0]).toEqual([0, 11])
    expect(rows[11][8]).toEqual([8, 0])
  })

  it('playing black, the board turns half a turn: rank 1 at the top, file I on the left', () => {
    useGameStore.setState({ boardState: getInitialBoardState('black') })
    render(<GameBoard userSide="black" />)
    const rows = rowsInOrder()
    expect(rows[0][0]).toEqual([8, 0])
    expect(rows[0][8]).toEqual([0, 0])
    expect(rows[11][0]).toEqual([8, 11])
    expect(rows).toHaveLength(12)
    expect(rows.every(r => r.length === 9)).toBe(true)
  })

  it('playing black, the arrows move on screen: up goes towards the top of the board as drawn', () => {
    useGameStore.setState({ boardState: getInitialBoardState('black') })
    render(<GameBoard userSide="black" />)
    const grid = screen.getByRole('grid')
    fireEvent.keyDown(grid, { key: 'ArrowRight' })
    const first = squareOf(document.getElementById(grid.getAttribute('aria-activedescendant')!)!)
    fireEvent.keyDown(grid, { key: 'ArrowUp' })
    const up = squareOf(document.getElementById(grid.getAttribute('aria-activedescendant')!)!)
    fireEvent.keyDown(grid, { key: 'ArrowRight' })
    const right = squareOf(document.getElementById(grid.getAttribute('aria-activedescendant')!)!)
    // Rank 1 is drawn at the top: up lowers the rank; file I is on the left: right lowers the file.
    expect(up[1]).toBe(Math.max(0, first[1] - 1))
    expect(right[0]).toBe(Math.max(0, up[0] - 1))
  })

  it('playing black, the coordinate guides read I…A and 1…12 from the top-left', () => {
    useGameStore.setState({ boardState: getInitialBoardState('black') })
    const { container } = render(<GameBoard userSide="black" showCoordinates />)
    const guides = [...container.querySelectorAll('span[aria-hidden="true"]')].map(s => s.textContent).filter(Boolean)
    const files = guides.filter(t => /^[A-I]$/i.test(t!))
    expect(files.slice(0, 9).map(f => f!.toUpperCase())).toEqual(['I', 'H', 'G', 'F', 'E', 'D', 'C', 'B', 'A'])
    const ranks = guides.filter(t => /^\d+$/.test(t!))
    expect(ranks.slice(0, 12)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'])
  })

  /** Where model square (x, y) is drawn, as [column, row] from the top-left, read off the grid. */
  const drawnAt = (x: number, y: number) => {
    const rows = rowsInOrder()
    for (let r = 0; r < rows.length; r++) for (let c = 0; c < rows[r].length; c++) if (rows[r][c][0] === x && rows[r][c][1] === y) return [c, r]
    throw new Error(`square ${x},${y} not drawn`)
  }

  it('playing black, the pass line runs between the squares as drawn', () => {
    vi.mocked(getValidMoves).mockReturnValue([])
    vi.mocked(getValidPasses).mockReturnValue([{ x: 3, y: 5 }])
    const board = getInitialBoardState('black')
    const carrier = board.pieces.find(p => p.side === 'black')!
    carrier.pos = { x: 1, y: 5 }
    board.ball = { pos: { x: 1, y: 5 }, holderId: carrier.id }
    useGameStore.setState({ boardState: board, selectedPieceId: carrier.id })
    const { container } = render(<GameBoard userSide="black" />)
    fireEvent.mouseEnter(container.querySelector('[id$="-sq-3-5"]')!)
    const line = screen.getByTestId('pass-trajectory-line')
    const [c1, r1] = drawnAt(1, 5), [c2, r2] = drawnAt(3, 5)
    expect(['x1', 'y1', 'x2', 'y2'].map(a => Number(line.getAttribute(a)))).toEqual([c1 + 0.5, r1 + 0.5, c2 + 0.5, r2 + 0.5])
  })

  it('playing black, the shake lands on the square tapped', () => {
    vi.mocked(getValidMoves).mockReturnValue([])
    vi.mocked(getValidPasses).mockReturnValue([])
    useGameStore.setState({ boardState: getInitialBoardState('black'), selectedPieceId: 'black_rook_0_10' })
    const { container } = render(<GameBoard userSide="black" />)
    fireEvent.click(container.querySelector('[id$="-sq-1-3"]')!)
    const [c, r] = drawnAt(1, 3)
    const s = screen.getByTestId('invalid-action-shake').style
    expect([parseFloat(s.left), parseFloat(s.top)]).toEqual([(c / 9) * 100, (r / 12) * 100])
  })

  it('playing black, down and left move on screen too', () => {
    useGameStore.setState({ boardState: getInitialBoardState('black') })
    render(<GameBoard userSide="black" />)
    const grid = screen.getByRole('grid')
    const at = () => squareOf(document.getElementById(grid.getAttribute('aria-activedescendant')!)!)
    fireEvent.keyDown(grid, { key: 'ArrowUp' })
    const a = at()
    fireEvent.keyDown(grid, { key: 'ArrowDown' })
    expect(at()).toEqual([a[0], a[1] + 1])
    fireEvent.keyDown(grid, { key: 'ArrowLeft' })
    expect(at()).toEqual([a[0] + 1, a[1] + 1])
  })

  it('playing black, all four coordinate strips are turned', () => {
    useGameStore.setState({ boardState: getInitialBoardState('black') })
    const { container } = render(<GameBoard userSide="black" showCoordinates />)
    const guides = [...container.querySelectorAll('span[aria-hidden="true"]')].map(s => s.textContent).filter(Boolean)
    const ranks = Array.from({ length: 12 }, (_, i) => String(i + 1))
    expect(guides.filter(t => /^[A-I]$/i.test(t!)).map(f => f!.toUpperCase())).toEqual([...'IHGFEDCBA', ...'IHGFEDCBA'])
    expect(guides.filter(t => /^\d+$/.test(t!))).toEqual([...ranks, ...ranks])
  })

  it('playing black, every square keeps its own colour', () => {
    useGameStore.setState({ boardState: getInitialBoardState('black') })
    const { container } = render(<GameBoard userSide="black" />)
    for (const [x, y] of [[0, 0], [1, 0], [0, 11], [8, 11]]) {
      expect(container.querySelector(`[id$="-sq-${x}-${y}"]`)!.className).toContain((x + y) % 2 === 0 ? 'bg-field-green-1' : 'bg-field-green-2')
    }
  })

  it('playing black, the board stays turned while the player waits (rival\'s turn, goal, end)', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white') })
    render(<GameBoard userSide={null} perspective="black" />)
    expect(rowsInOrder()[0][0]).toEqual([8, 0])
  })

  it('perspective wins over userSide, and without it the board follows userSide', () => {
    useGameStore.setState({ boardState: getInitialBoardState('white') })
    const { unmount } = render(<GameBoard userSide="black" perspective="white" />)
    expect(rowsInOrder()[0][0]).toEqual([0, 11])
    unmount()
    render(<GameBoard userSide={null} />)
    expect(rowsInOrder()[0][0]).toEqual([0, 11])
  })
})
