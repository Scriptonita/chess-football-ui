import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { GameLayout } from './game-layout'
import GameBoard from './game-board'
import { CompactScoreboard } from './compact-scoreboard'
import { useGameStore, getInitialBoardState } from '../../store/use-game-store'
import { boardSize } from '../../lib/board-layout'

// jsdom has no layout: the container reports the size each test gives it, and
// ResizeObserver is driven by hand so a test can resize or rotate the container.
let size = { width: 907, height: 510 }
const observers = new Set<() => void>()
class FakeResizeObserver {
  constructor(private cb: () => void) {}
  observe() { observers.add(this.cb) }
  disconnect() { observers.delete(this.cb) }
  unobserve() {}
}
const resize = (width: number, height: number) => act(() => {
  size = { width, height }
  for (const cb of [...observers]) cb()
})

beforeEach(() => {
  size = { width: 907, height: 510 }
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const isRoot = this.dataset.testid === 'game-layout'
    // A slot holding the tall panel reports its height, as the browser would.
    const tall = (this.firstElementChild as HTMLElement | null)?.dataset.testid === 'tall-panel'
    return { width: isRoot ? size.width : 0, height: isRoot ? size.height : tall ? 600 : 0, top: 0, left: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON() {} } as DOMRect
  })
  useGameStore.setState({ boardState: getInitialBoardState('white'), selectedPieceId: null, interactionMode: null, authority: 'local' })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  observers.clear()
})

const renderLayout = (onLayoutChange?: (l: unknown) => void, boardProps: Partial<React.ComponentProps<typeof GameBoard>> = {}) => render(
  <GameLayout
    scoreboard={<CompactScoreboard userSide="white" goalTarget={3} />}
    board={<GameBoard userSide="white" {...boardProps} />}
    panel={<div data-testid="panel">panel</div>}
    onLayoutChange={onLayoutChange}
  />,
)
// The board's outer width: on the frame, or on the coordinates wrapper around it.
const boardWidth = () => {
  let el: HTMLElement | null = screen.getByTestId('board-root')
  while (el && !el.style.width) el = el.parentElement
  return parseFloat(el!.style.width)
}

describe('GameLayout (UX-DR-I2, Story 8.1)', () => {
  it('keeps the board beside a panel too tall for the frame and lets the column scroll', () => {
    render(
      <GameLayout
        scoreboard={<CompactScoreboard userSide="white" goalTarget={3} />}
        board={<GameBoard userSide="white" toolbar={false} />}
        panel={<div data-testid="tall-panel">panel</div>}
      />,
    )
    const root = screen.getByTestId('game-layout')
    expect(root).toHaveAttribute('data-layout', 'side')
    expect(root).toHaveAttribute('data-overflow', 'true')
    expect(screen.getByTestId('tall-panel').parentElement!.parentElement).toHaveClass('overflow-y-auto')
    expect(boardWidth()).toBeGreaterThan(355)
  })

  it('puts the board beside the scoreboard and panel in the 907 × 510 frame, wider than 355 px', () => {
    // As the SPA renders it: the holder chip and the shortcuts live in its panel.
    renderLayout(undefined, { toolbar: false })
    expect(screen.getByTestId('game-layout')).toHaveAttribute('data-layout', 'side')
    expect(boardWidth()).toBeGreaterThan(355)
  })

  it('gives more than 320 px of board in the 821 × 462 frame', () => {
    size = { width: 821, height: 462 }
    renderLayout(undefined, { toolbar: false })
    expect(boardWidth()).toBeGreaterThan(320)
  })

  it('pays for the toolbar row with smaller squares, so the twelve rows still fit', () => {
    const { unmount } = renderLayout(undefined, { toolbar: false })
    const without = boardWidth()
    unmount()
    renderLayout()
    const cell = (boardWidth() - 16) / 9
    expect(boardWidth()).toBeLessThan(without)
    expect(boardSize(cell, { toolbar: true, coordinates: false }).height).toBeLessThanOrEqual(510 - 16)
  })

  it('stacks scoreboard, board and panel, in that order, in a portrait container', () => {
    size = { width: 390, height: 844 }
    renderLayout()
    expect(screen.getByTestId('game-layout')).toHaveAttribute('data-layout', 'top')
    const order = [screen.getByTestId('compact-scoreboard'), screen.getByTestId('board-root'), screen.getByTestId('panel')]
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
  })

  it('follows its container, not the viewport: a rotation switches the layout', () => {
    const changes = vi.fn()
    renderLayout(changes)
    resize(390, 844)
    expect(screen.getByTestId('game-layout')).toHaveAttribute('data-layout', 'top')
    resize(844, 390)
    expect(screen.getByTestId('game-layout')).toHaveAttribute('data-layout', 'side')
    expect(changes.mock.calls.map(([l]) => (l as { mode: string }).mode)).toEqual(['side', 'top', 'side'])
  })

  it('sizes the board to whole squares that fit its box', () => {
    renderLayout()
    const width = boardWidth()
    const cell = (width - 16) / 9
    expect(Number.isInteger(cell)).toBe(true)
    expect(boardSize(cell, { toolbar: true, coordinates: false }).height).toBeLessThanOrEqual(510 - 16)
  })

  it('drops the board toolbar in a compact container and keeps it in a roomy one', () => {
    renderLayout()
    expect(screen.getByTestId('board-toolbar')).toBeInTheDocument()
    resize(390, 844)
    expect(screen.queryByTestId('board-toolbar')).toBeNull()
  })

  it('makes room for the coordinate guides when the board draws them', () => {
    const { unmount } = renderLayout(undefined, { toolbar: false })
    const plainCell = (boardWidth() - 16) / 9
    unmount()
    renderLayout(undefined, { toolbar: false, showCoordinates: true })
    const cell = (boardWidth() - 16 - 48) / 9
    expect(Number.isInteger(cell)).toBe(true)
    expect(cell).toBeLessThan(plainCell)
    expect(boardSize(cell, { toolbar: false, coordinates: true }).height).toBeLessThanOrEqual(510 - 16)
  })

  it('uses no viewport breakpoints or dvh heights on the board', () => {
    renderLayout(undefined, { showCoordinates: true })
    const classes = [...screen.getByTestId('game-layout').querySelectorAll('[class]')].map(el => el.getAttribute('class')).join(' ')
    expect(classes).not.toMatch(/\b(sm|md|lg|xl):|dvh|@container/)
  })
})
