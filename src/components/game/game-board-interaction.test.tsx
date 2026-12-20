import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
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
const renderBoard = () => render(<GameI18nProvider t={t}><GameBoard userSide="white" /></GameI18nProvider>)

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
    for (const [button, letter] of [[screen.getByRole('button', { name: /move/ }), 'M'], [screen.getByRole('button', { name: /pass/ }), 'P']] as const) {
      expect(button.className).toMatch(/\bmin-h-11\b/)
      expect(button).toHaveAttribute('aria-keyshortcuts', letter)
      expect(button.querySelector('kbd')!.textContent).toBe(letter)
    }
  })

  it('keeps the keyboard cursor where the player acted', () => {
    useGameStore.setState({ selectedPieceId: holderId })
    renderBoard()
    const grid = screen.getByRole('grid')
    const target = both()[0]
    fireEvent.keyDown(grid, { key: 'ArrowRight' })
    fireEvent.keyDown(grid, { key: 'Enter' })
    fireEvent.keyDown(grid, { key: 'Escape' })
    expect(screen.queryByTestId('intent-popover')).toBeNull()
    fireEvent.keyDown(grid, { key: 'ArrowRight' })
    expect(grid).toHaveAttribute('aria-activedescendant', cellAt({ x: target.x + 1, y: target.y }).id)
  })
})
