import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, within, act } from '@testing-library/react'
import { getValidMoves, getValidPasses, squareName, type BoardState, type Position } from '@scriptonita/chess-football-engine'

// Story 8.4, and the follow-up in deferred-work.md: the board's deep interaction
// (destinations, the move-or-pass choice) on real engine positions, with no double of
// the engine. framer-motion is replaced by plain elements, as in game-board.test.tsx.
vi.mock('framer-motion', () => {
  const make = (Tag: string) =>
    ({ children, animate: _a, initial: _i, transition: _t, layout: _l, onAnimationStart: _s, onAnimationComplete: _c, ...domProps }: {
      children?: React.ReactNode
      [key: string]: unknown
    }) => <Tag {...domProps}>{children}</Tag>
  return {
    motion: new Proxy({}, { get: (_t, tag: string) => make(tag) }),
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    MotionConfig: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useReducedMotion: () => false,
  }
})

import GameBoard from './game-board'
import { useGameStore, getInitialBoardState } from '../../store/use-game-store'
import { GameI18nProvider } from '../../i18n'

const t = (key: string, values?: Record<string, unknown>) =>
  values ? `${key}(${Object.entries(values).map(([k, v]) => `${k}=${v}`).join(',')})` : key
const renderBoard = (userSide: 'white' | 'black' = 'white') => render(<GameI18nProvider t={t}><GameBoard userSide={userSide} /></GameI18nProvider>)

const key = (p: Position) => `${p.x},${p.y}`
const cellAt = (p: Position) => screen.getAllByRole('gridcell').find(c => c.id.endsWith(`-sq-${p.x}-${p.y}`))!
const board = () => useGameStore.getState().boardState!

// The kickoff: the white queen on E6 holds the ball.
let start: BoardState
let holderId: string
let moves: Position[]
let passes: Position[]
const both = () => moves.filter(m => passes.some(p => key(p) === key(m)))
const moveOnly = () => moves.filter(m => !passes.some(p => key(p) === key(m)))
const passOnly = () => passes.filter(p => !moves.some(m => key(m) === key(p)))

beforeEach(() => {
  start = getInitialBoardState('white')
  holderId = start.ball.holderId!
  const holder = start.pieces.find(p => p.id === holderId)!
  moves = getValidMoves(holder, start)
  passes = getValidPasses(holder, start)
  useGameStore.setState({ boardState: start, selectedPieceId: null, interactionMode: null, authority: 'local' })
})

// A press on the piece itself, as a player taps it.
const selectHolder = () => {
  fireEvent.click(document.querySelector(`[data-piece-id="${holderId}"]`)!.firstElementChild!)
  expect(useGameStore.getState().selectedPieceId).toBe(holderId)
}

describe('GameBoard on a real position — destinations come from the engine', () => {
  it('marks exactly the engine\'s moves and passes, each by its own shape', () => {
    expect(both().length).toBeGreaterThan(0)
    expect(moveOnly().length + passOnly().length).toBeGreaterThan(0)
    useGameStore.setState({ selectedPieceId: holderId })
    renderBoard()
    for (const cell of screen.getAllByRole('gridcell')) {
      const [x, y] = cell.id.split('-sq-')[1].split('-').map(Number)
      const k = key({ x, y })
      const isMove = moves.some(m => key(m) === k)
      const isPass = passes.some(p => key(p) === k)
      const label = cell.getAttribute('aria-label')!
      expect(label.includes('square.moveOrPassTarget'), k).toBe(isMove && isPass)
      expect(label.includes('square.moveTarget'), k).toBe(isMove && !isPass)
      expect(label.includes('square.passTarget'), k).toBe(isPass && !isMove)
    }
  })

  it('does nothing on a square the engine does not offer', () => {
    useGameStore.setState({ selectedPieceId: holderId })
    renderBoard()
    const offered = new Set([...moves, ...passes].map(key))
    const invalid = screen.getAllByRole('gridcell').find(c => {
      const [x, y] = c.id.split('-sq-')[1].split('-').map(Number)
      return !offered.has(key({ x, y })) && !start.pieces.some(p => p.pos.x === x && p.pos.y === y)
    })!
    fireEvent.click(invalid)
    expect(board()).toBe(start)
    expect(screen.getByTestId('invalid-action-shake')).toBeInTheDocument()
  })

  it('offers nothing for a selection the turn left behind', () => {
    useGameStore.setState({ boardState: { ...start, turn: 'black' }, selectedPieceId: holderId })
    renderBoard()
    expect(screen.queryByTestId('move-marker')).toBeNull()
    expect(screen.queryByTestId('pass-marker')).toBeNull()
  })
})

describe('GameBoard on a real position — a square that allows both asks, the same by every route', () => {
  it('asks by click, and Desplazar moves the piece there', () => {
    renderBoard()
    selectHolder()
    const target = both()[0]
    fireEvent.click(cellAt(target))
    const choice = screen.getByRole('group', { name: `square.chooseIntent(square=${squareName(target)})` })
    expect(board()).toBe(start)
    fireEvent.click(within(choice).getByRole('button', { name: /move/ }))
    expect(board().pieces.find(p => p.id === holderId)!.pos).toEqual(target)
    expect(screen.queryByTestId('intent-popover')).toBeNull()
  })

  it('asks by touch, and Pasar sends the ball there', () => {
    renderBoard()
    selectHolder()
    const target = both()[0]
    fireEvent.touchStart(cellAt(target))
    fireEvent.click(cellAt(target))
    fireEvent.click(within(screen.getByTestId('intent-popover')).getByRole('button', { name: /pass/ }))
    expect(board().ball.pos).toEqual(target)
    expect(board().pieces.find(p => p.id === holderId)!.pos).toEqual(start.pieces.find(p => p.id === holderId)!.pos)
  })

  it('asks by keyboard, says so, and M or P answers', () => {
    for (const [answer, check] of [
      ['p', () => expect(board().ball.pos).toEqual(both()[0])],
      ['m', () => expect(board().pieces.find(p => p.id === holderId)!.pos).toEqual(both()[0])],
    ] as const) {
      useGameStore.setState({ boardState: start, selectedPieceId: holderId, interactionMode: null })
      const { unmount } = renderBoard()
      const grid = screen.getByRole('grid')
      const from = start.pieces.find(p => p.id === holderId)!.pos
      const target = both()[0]
      // The cursor starts on the selected piece; walk it to the target.
      fireEvent.keyDown(grid, { key: 'ArrowRight' })
      for (let i = 1; i < target.x - from.x; i++) fireEvent.keyDown(grid, { key: 'ArrowRight' })
      for (let i = 0; i < target.y - from.y; i++) fireEvent.keyDown(grid, { key: 'ArrowUp' })
      fireEvent.keyDown(grid, { key: 'Enter' })
      expect(screen.getByTestId('intent-popover')).toBeInTheDocument()
      expect(screen.getAllByRole('status').some(s => s.textContent === `square.chooseIntent(square=${squareName(target)})`)).toBe(true)
      fireEvent.keyDown(grid, { key: answer })
      check()
      unmount()
    }
  })

  it('applies the explicitly chosen mode without asking', () => {
    for (const mode of ['move', 'pass'] as const) {
      useGameStore.setState({ boardState: start, selectedPieceId: holderId, interactionMode: mode })
      const { unmount } = renderBoard()
      const target = both()[0]
      fireEvent.click(cellAt(target))
      expect(screen.queryByTestId('intent-popover')).toBeNull()
      if (mode === 'move') expect(board().pieces.find(p => p.id === holderId)!.pos).toEqual(target)
      else expect(board().ball.pos).toEqual(target)
      unmount()
    }
  })

  it('gives each choice a 44 px target with its key on it', () => {
    renderBoard()
    selectHolder()
    fireEvent.click(cellAt(both()[0]))
    const choice = within(screen.getByTestId('intent-popover'))
    for (const [button, letter] of [[choice.getByRole('button', { name: /move/ }), 'M'], [choice.getByRole('button', { name: /pass/ }), 'P']] as const) {
      expect(button.className).toMatch(/\bmin-w-11\b/)
      expect(button.className).toMatch(/\bmin-h-11\b/)
      expect(button).toHaveAttribute('aria-keyshortcuts', letter)
      expect(button.querySelector('kbd')!.textContent).toBe(letter)
      // Its letter at the button's own colour: faded, the P fell to 3.5:1 (AA asks 4.5).
      expect(button.querySelector('kbd')!.className).not.toMatch(/opacity-/)
    }
  })

  it('keeps the keyboard cursor where the player acted', () => {
    useGameStore.setState({ selectedPieceId: holderId })
    renderBoard()
    const grid = screen.getByRole('grid')
    const target = both()[0]
    fireEvent.keyDown(grid, { key: 'ArrowRight' })
    fireEvent.keyDown(grid, { key: 'Enter' })
    expect(screen.getByTestId('intent-popover')).toBeInTheDocument()
    expect(grid).toHaveAttribute('aria-activedescendant', cellAt(target).id)
    fireEvent.keyDown(grid, { key: 'Escape' })
    expect(screen.queryByTestId('intent-popover')).toBeNull()
    expect(grid).toHaveAttribute('aria-activedescendant', cellAt(target).id)
    fireEvent.keyDown(grid, { key: 'ArrowRight' })
    expect(grid).toHaveAttribute('aria-activedescendant', cellAt({ x: target.x + 1, y: target.y }).id)
  })
})

describe('GameBoard on a real position — the choice belongs to its moment', () => {
  const openChoice = () => {
    renderBoard()
    selectHolder()
    fireEvent.click(cellAt(both()[0]))
    return screen.getByTestId('intent-popover')
  }

  it('leaves Enter and Space on its buttons to the buttons', () => {
    const choice = openChoice()
    const button = within(choice).getByRole('button', { name: /pass/ })
    button.focus()
    fireEvent.keyDown(button, { key: 'Enter' })
    fireEvent.keyDown(button, { key: ' ' })
    expect(board()).toBe(start)
    expect(useGameStore.getState().selectedPieceId).toBe(holderId)
    expect(screen.getByTestId('intent-popover')).toBeInTheDocument()
  })

  it('closes on Escape from a button and gives the focus back to the board', () => {
    const choice = openChoice()
    const button = within(choice).getByRole('button', { name: /move/ })
    button.focus()
    fireEvent.keyDown(button, { key: 'Escape' })
    expect(screen.queryByTestId('intent-popover')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('grid'))
    expect(useGameStore.getState().selectedPieceId).toBe(holderId)
  })

  it('closes when the selection goes, and M or P then does nothing', () => {
    openChoice()
    act(() => useGameStore.setState({ selectedPieceId: null }))
    expect(screen.queryByTestId('intent-popover')).toBeNull()
    fireEvent.keyDown(screen.getByRole('grid'), { key: 'p' })
    fireEvent.keyDown(screen.getByRole('grid'), { key: 'm' })
    expect(board()).toBe(start)
  })

  it('closes when the board changes under it, and P does not pass on the new board', () => {
    openChoice()
    const next = { ...start }
    act(() => useGameStore.setState({ boardState: next }))
    expect(screen.queryByTestId('intent-popover')).toBeNull()
    fireEvent.keyDown(screen.getByRole('grid'), { key: 'p' })
    expect(board()).toBe(next)
  })

  it('closes when a mode is chosen while it is open', () => {
    openChoice()
    act(() => useGameStore.getState().setInteractionMode('move'))
    expect(screen.queryByTestId('intent-popover')).toBeNull()
  })

  it('closes when the player\'s side changes under it, and P then does nothing', () => {
    const { rerender } = render(<GameI18nProvider t={t}><GameBoard userSide="white" /></GameI18nProvider>)
    selectHolder()
    fireEvent.click(cellAt(both()[0]))
    expect(screen.getByTestId('intent-popover')).toBeInTheDocument()
    rerender(<GameI18nProvider t={t}><GameBoard userSide="black" /></GameI18nProvider>)
    expect(screen.queryByTestId('intent-popover')).toBeNull()
    fireEvent.keyDown(screen.getByRole('grid'), { key: 'p' })
    expect(board()).toBe(start)
  })

  it('offers no destinations for a piece of the other side', () => {
    useGameStore.setState({ selectedPieceId: holderId })
    renderBoard('black')
    expect(screen.queryByTestId('move-marker')).toBeNull()
    expect(screen.queryByTestId('pass-marker')).toBeNull()
  })
})

// Placed by measure inside the pitch (Story 8.4): jsdom has no layout, so the rects
// are stubbed: a 300 px pitch, a 30 px square, a 120 × 50 choice.
describe('GameBoard — the choice stays inside the pitch', () => {
  let square = { left: 0, top: 0, width: 30, height: 30 }
  const rect = (r: { left: number, top: number, width: number, height: number }) =>
    ({ ...r, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top, toJSON: () => r }) as DOMRect
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.hasAttribute('data-board-pitch')) return rect({ left: 0, top: 0, width: 300, height: 300 })
      if (this.dataset.testid === 'intent-popover') return rect({ left: 0, top: 0, width: 120, height: 50 })
      if (this.querySelector(':scope > [data-testid="intent-popover"]')) return rect(square)
      return rect({ left: 0, top: 0, width: 0, height: 0 })
    })
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.dataset.testid === 'intent-popover' ? 120 : 0
    })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.dataset.testid === 'intent-popover' ? 50 : 0
    })
  })
  afterEach(() => vi.restoreAllMocks())

  const open = () => {
    renderBoard()
    selectHolder()
    fireEvent.click(cellAt(both()[0]))
    return screen.getByTestId('intent-popover')
  }

  it('slides in from the right edge, above the square', () => {
    square = { left: 270, top: 150, width: 30, height: 30 }
    const choice = open()
    // Centred it would start at 225 and end past 300: it slides to end at 296.
    expect(choice.style.marginLeft).toBe('-49px')
    expect(choice.className).toMatch(/\bbottom-full\b/)
  })

  it('slides in from the left edge', () => {
    square = { left: 0, top: 150, width: 30, height: 30 }
    expect(open().style.marginLeft).toBe('49px')
  })

  it('opens below a square with no room above it', () => {
    square = { left: 135, top: 2, width: 30, height: 30 }
    const choice = open()
    expect(choice.style.marginLeft).toBe('0px')
    expect(choice.className).toMatch(/\btop-full\b/)
  })
})

// Story 8.6 (RI-38): a piece that already passed this turn is offered no pass, and
// the board says why next to it. Real positions, reached by real actions.
describe('GameBoard on a real position — a pass already used is explained, not offered', () => {
  const act3 = (fn: () => void) => act(() => { fn() })
  const store = () => useGameStore.getState()
  // The queen passes to F6 (a loose ball) and moves onto it: passed and moved, with the ball.
  const passedAndMoved = (side: 'white' | 'black' = 'white') => {
    const s = getInitialBoardState(side)
    useGameStore.setState({ boardState: s, selectedPieceId: null, interactionMode: null, authority: 'local' })
    const queen = s.ball.holderId!
    const f = { x: 5, y: side === 'white' ? 5 : 6 }
    act3(() => store().passBall(f))
    act3(() => store().movePiece(queen, f))
    expect(board().ball.holderId).toBe(queen)
    return queen
  }
  // The rook goes up to A6, the queen passes to it and it passes back: the queen holds
  // the ball again, has passed and has not moved.
  const passedOnly = () => {
    const s = getInitialBoardState('white')
    useGameStore.setState({ boardState: s, selectedPieceId: null, interactionMode: null, authority: 'local' })
    const queen = s.ball.holderId!
    act3(() => store().movePiece('white_rook_0_1', { x: 0, y: 5 }))
    act3(() => store().passBall({ x: 0, y: 5 }))
    act3(() => store().passBall({ x: 4, y: 5 }))
    expect(board().ball.holderId).toBe(queen)
    return queen
  }
  const select = (id: string) => fireEvent.click(document.querySelector(`[data-piece-id="${id}"]`)!.firstElementChild!)
  const status = () => screen.getByTestId('pass-used-status').textContent
  const offeredPasses = () => screen.getAllByRole('gridcell')
    .filter(c => /square\.(passTarget|moveOrPassTarget)/.test(c.getAttribute('aria-label')!)).length

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    useGameStore.setState({ passUsedNudge: 0 })
  })
  afterEach(() => vi.useRealTimers())

  it('says why next to the selection, and offers no pass: passed and moved', () => {
    const queen = passedAndMoved()
    renderBoard()
    select(queen)
    expect(store().selectedPieceId).toBe(queen)
    expect(screen.getByTestId('pass-used-reason')).toHaveTextContent('passUsed.passedAndMoved')
    expect(status()).toBe('passUsed.passedAndMoved')
    expect(document.querySelectorAll('[data-testid="pass-marker"], [data-testid="move-marker"]')).toHaveLength(0)
    // Not even to a teammate's square, where a pass is offered by its name, not a marker.
    expect(offeredPasses()).toBe(0)
    expect(cellAt(store().boardState!.pieces.find(p => p.id === queen)!.pos).getAttribute('aria-label')).toContain('square.passUsed')
  })

  it('keeps the reason under a dialog opened meanwhile: the board layers its own', () => {
    const queen = passedAndMoved()
    renderBoard()
    select(queen)
    expect(screen.getByTestId('pass-used-reason').closest('.isolate')).toBe(screen.getByTestId('board-root'))
  })

  it('offers passes to a holder that has not passed (the control of the above)', () => {
    renderBoard()
    selectHolder()
    expect(offeredPasses()).toBeGreaterThan(0)
  })

  it('keeps the moves it still has: passed only, said as soon as the ball comes back', () => {
    const queen = passedOnly()
    // The pass back leaves the receiver selected, with no pass mode: it already passed.
    expect(store().selectedPieceId).toBe(queen)
    expect(store().interactionMode).toBeNull()
    renderBoard()
    expect(screen.getByTestId('pass-used-reason')).toHaveTextContent('passUsed.passed')
    expect(screen.getAllByTestId('move-marker').length).toBeGreaterThan(0)
    expect(screen.queryAllByTestId('pass-marker')).toHaveLength(0)
    expect(offeredPasses()).toBe(0)
    // The rook that passed back has passed too: its square says so, but without the
    // ball it could not pass anyway, so selecting it explains nothing.
    const rook = cellAt({ x: 0, y: 5 })
    expect(rook.getAttribute('aria-label')).toContain('square.passUsed')
    select('white_rook_0_1')
    expect(store().selectedPieceId).toBe('white_rook_0_1')
    expect(screen.queryByTestId('pass-used-reason')).toBeNull()
    expect(status()).toBe('')
    // A knight has not passed: nothing either, and its moves are there.
    select('white_knight_2_4')
    expect(screen.queryByTestId('pass-used-reason')).toBeNull()
    expect(screen.getAllByTestId('move-marker').length).toBeGreaterThan(0)
  })

  it('leaves the squares after a while, and says it again at each try with P: nothing spent', () => {
    const queen = passedAndMoved()
    renderBoard()
    select(queen)
    act(() => { vi.advanceTimersByTime(4_000) })
    expect(screen.queryByTestId('pass-used-reason')).toBeNull()
    // Gone from the live region too: nothing is said after it leaves.
    expect(status()).toBe('')
    const before = board()
    const grid = screen.getByRole('grid')
    fireEvent.keyDown(grid, { key: 'p' })
    expect(screen.getByTestId('pass-used-reason')).toHaveTextContent('passUsed.passedAndMoved')
    expect(store().passUsedNudge).toBe(1)
    // The same words, made news again for a screen reader.
    expect(status()).toBe('passUsed.passedAndMoved\u00a0')
    fireEvent.keyDown(grid, { key: 'P' })
    expect(status()).toBe('passUsed.passedAndMoved')
    expect(store().passUsedNudge).toBe(2)
    // Cmd+P is the browser's, and a key held down says it once.
    fireEvent.keyDown(grid, { key: 'p', metaKey: true })
    fireEvent.keyDown(grid, { key: 'p', repeat: true })
    expect(store().passUsedNudge).toBe(2)
    expect(board()).toBe(before)
    // Each try gives the bubble its whole time again.
    act(() => { vi.advanceTimersByTime(3_999) })
    fireEvent.keyDown(grid, { key: 'p' })
    act(() => { vi.advanceTimersByTime(3_999) })
    expect(screen.getByTestId('pass-used-reason')).toBeInTheDocument()
  })

  it('says it again when the piece is selected again, after it left', () => {
    const queen = passedAndMoved()
    renderBoard()
    select(queen)
    act(() => { vi.advanceTimersByTime(4_000) })
    fireEvent.keyDown(screen.getByRole('grid'), { key: 'Escape' })
    expect(store().selectedPieceId).toBeNull()
    select(queen)
    expect(screen.getByTestId('pass-used-reason')).toHaveTextContent('passUsed.passedAndMoved')
    // News again for a screen reader: not the very same text as the first time.
    expect(status()).toBe('passUsed.passedAndMoved\u00a0')
  })

  it('explains nothing with no AP left', () => {
    const queen = passedAndMoved()
    useGameStore.setState({ boardState: { ...board(), actionPoints: 0 }, selectedPieceId: queen })
    renderBoard()
    expect(screen.queryByTestId('pass-used-reason')).toBeNull()
    fireEvent.keyDown(screen.getByRole('grid'), { key: 'p' })
    expect(store().passUsedNudge).toBe(0)
  })

  it('says nothing for a piece that has not passed, and nothing of the rival\'s pieces', () => {
    renderBoard()
    selectHolder()
    expect(screen.queryByTestId('pass-used-reason')).toBeNull()
    fireEvent.keyDown(screen.getByRole('grid'), { key: 'p' })
    expect(store().passUsedNudge).toBe(0)
  })

  it('says nothing of a rival piece that passed, even selected from outside', () => {
    // Black's turn, a black queen that passed, selected by the host: the white player's
    // board has nothing to explain about it.
    passedAndMoved('black')
    const queen = board().ball.holderId!
    useGameStore.setState({ selectedPieceId: queen })
    renderBoard('white')
    expect(screen.queryByTestId('pass-used-reason')).toBeNull()
    expect(status()).toBe('')
    const at = board().pieces.find(p => p.id === queen)!.pos
    expect(cellAt(at).getAttribute('aria-label')).not.toContain('square.passUsed')
  })

  it('with no side of its own (both sides on one screen) says it for the side to play', () => {
    passedAndMoved('black')
    const queen = board().ball.holderId!
    useGameStore.setState({ selectedPieceId: queen })
    render(<GameI18nProvider t={t}><GameBoard userSide={null} /></GameI18nProvider>)
    expect(screen.getByTestId('pass-used-reason')).toHaveTextContent('passUsed.passedAndMoved')
    expect(cellAt(board().pieces.find(p => p.id === queen)!.pos).getAttribute('aria-label')).toContain('square.passUsed')
  })

  it('works the same on the black side', () => {
    const queen = passedAndMoved('black')
    expect(queen).toMatch(/^black_queen/)
    renderBoard('black')
    select(queen)
    expect(screen.getByTestId('pass-used-reason')).toHaveTextContent('passUsed.passedAndMoved')
    expect(document.querySelectorAll('[data-testid="pass-marker"]')).toHaveLength(0)
  })
})

describe('GameBoard — the reason a pass is used stays inside the pitch', () => {
  const rect = (r: { left: number, top: number, width: number, height: number }) =>
    ({ ...r, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top, toJSON: () => r }) as DOMRect
  let square = { left: 0, top: 0, width: 30, height: 30 }
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.hasAttribute('data-board-pitch')) return rect({ left: 0, top: 0, width: 300, height: 300 })
      if (this.dataset.testid === 'pass-used-reason') return rect({ left: 0, top: 0, width: 160, height: 40 })
      if (this.querySelector(':scope > [data-testid="pass-used-reason"]')) return rect(square)
      return rect({ left: 0, top: 0, width: 0, height: 0 })
    })
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.dataset.testid === 'pass-used-reason' ? 160 : 0
    })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.dataset.testid === 'pass-used-reason' ? 40 : 0
    })
    const s = getInitialBoardState('white')
    const queen = s.ball.holderId!
    useGameStore.setState({ boardState: s, selectedPieceId: null, interactionMode: null, authority: 'local' })
    act(() => { useGameStore.getState().passBall({ x: 5, y: 5 }) })
    act(() => { useGameStore.getState().movePiece(queen, { x: 5, y: 5 }) })
    useGameStore.setState({ selectedPieceId: queen })
  })
  afterEach(() => vi.restoreAllMocks())

  it('slides in from the right edge, above the piece', () => {
    square = { left: 270, top: 150, width: 30, height: 30 }
    renderBoard()
    const reason = screen.getByTestId('pass-used-reason')
    // Centred it would start at 205 and end past 300: it slides to end at 296.
    expect(reason.style.marginLeft).toBe('-69px')
    expect(reason.className).toMatch(/\bbottom-full\b/)
    expect(reason.className).toMatch(/\bpointer-events-none\b/)
  })

  it('goes below a piece with no room above it', () => {
    square = { left: 135, top: 2, width: 30, height: 30 }
    renderBoard()
    const reason = screen.getByTestId('pass-used-reason')
    expect(reason.style.marginLeft).toBe('0px')
    expect(reason.className).toMatch(/\btop-full\b/)
  })
})
