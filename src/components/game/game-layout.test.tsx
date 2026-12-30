import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { useEffect } from 'react'
import { cleanup, act, fireEvent, render, screen } from '@testing-library/react'
import { applyPass } from '@scriptonita/chess-football-engine'
import { GameLayout } from './game-layout'
import GameBoard from './game-board'
import { CompactScoreboard } from './compact-scoreboard'
import { MatchPanel } from './match-panel'
import { useGameStore, getInitialBoardState } from '../../store/use-game-store'
import { boardSize, computeGameLayout, type GameLayoutResult } from '../../lib/board-layout'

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

// jsdom has no layout: elements report the sizes a test gives them through the
// offsetWidth/offsetHeight the layout reads.
const sizeOf = (el: HTMLElement) => {
  if (el.dataset.testid === 'game-layout') return size
  // A slot holding the tall panel reports its height, as the browser would.
  const tall = (el.firstElementChild as HTMLElement | null)?.dataset.testid === 'tall-panel'
  return { width: 0, height: tall ? 600 : 0 }
}
const originals = {
  offsetWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')!,
  offsetHeight: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!,
}

beforeEach(() => {
  size = { width: 907, height: 510 }
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get(this: HTMLElement) { return sizeOf(this).width } })
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get(this: HTMLElement) { return sizeOf(this).height } })
  useGameStore.setState({ boardState: getInitialBoardState('white'), selectedPieceId: null, interactionMode: null, authority: 'local' })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', originals.offsetWidth)
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', originals.offsetHeight)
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
    expect(screen.getByTestId('game-layout-grid')).toHaveClass('overflow-y-auto')
    expect(boardWidth()).toBeGreaterThan(355)
  })

  it('gives the board and what the app lays over it one set of layers, apart from the rest', () => {
    render(
      <GameLayout
        scoreboard={<CompactScoreboard userSide="white" goalTarget={3} />}
        board={<div><GameBoard userSide="white" toolbar={false} /><p data-testid="hint">hint</p></div>}
        panel={<div data-testid="panel">panel</div>}
      />,
    )
    const slot = screen.getByTestId('game-layout-board')
    expect(slot).toHaveClass('isolate')
    // Shared: isolated on its own, the board's choice (z-60) would be under the hint.
    expect(screen.getByTestId('hint').closest('.isolate')).toBe(slot)
    expect(screen.getByRole('grid').closest('.isolate')).toBe(slot)
    // Not over a dialog, which is opened from the panel or over the whole layout.
    expect(screen.getByTestId('panel').closest('.isolate')).toBeNull()
  })

  it('keeps the panel and the scoreboard mounted, with the focus, across a side/top switch', () => {
    let mounts = 0
    function Panel() {
      useEffect(() => { mounts++ }, [])
      return <button data-testid="panel">End turn</button>
    }
    render(
      <GameLayout
        scoreboard={<CompactScoreboard userSide="white" goalTarget={3} />}
        board={<GameBoard userSide="white" toolbar={false} />}
        panel={<Panel />}
      />,
    )
    const button = screen.getByTestId('panel')
    const scoreboard = screen.getByTestId('compact-scoreboard')
    button.focus()
    resize(390, 844)
    expect(screen.getByTestId('game-layout')).toHaveAttribute('data-layout', 'top')
    resize(844, 390)
    expect(screen.getByTestId('game-layout')).toHaveAttribute('data-layout', 'side')
    expect(screen.getByTestId('panel')).toBe(button)
    expect(screen.getByTestId('compact-scoreboard')).toBe(scoreboard)
    expect(document.activeElement).toBe(button)
    expect(mounts).toBe(1)
  })

  it('decides nothing from a box with no area, such as a hidden frame', () => {
    size = { width: 0, height: 0 }
    renderLayout(undefined, { toolbar: false })
    expect(screen.getByTestId('game-layout')).toHaveAttribute('data-layout', 'measuring')
    resize(907, 510)
    expect(screen.getByTestId('game-layout')).toHaveAttribute('data-layout', 'side')
  })

  it('carries its previous layout into the next measurement (hysteresis)', () => {
    // A container where a fresh layout would stack, but one already side by side stays.
    const at = (width: number, height: number, previous: GameLayoutResult | null) => computeGameLayout({
      width, height, chrome: { toolbar: false, coordinates: false }, scoreboardHeight: 64, panelHeight: { side: 260, top: 180 },
    }, previous)
    const side = at(1200, 700, null)
    let tie: [number, number] | null = null
    for (let w = 400; w <= 1000 && !tie; w += 2) {
      for (let h = 400; h <= 1000 && !tie; h += 2) {
        if (at(w, h, null).mode === 'top' && at(w, h, side).mode === 'side') tie = [w, h]
      }
    }
    expect(tie).not.toBeNull()
    size = { width: 1200, height: 700 }
    const { unmount } = renderLayout(undefined, { toolbar: false })
    expect(screen.getByTestId('game-layout')).toHaveAttribute('data-layout', 'side')
    resize(...tie!)
    expect(screen.getByTestId('game-layout')).toHaveAttribute('data-layout', 'side')
    unmount()
    size = { width: tie![0], height: tie![1] }
    renderLayout(undefined, { toolbar: false })
    expect(screen.getByTestId('game-layout')).toHaveAttribute('data-layout', 'top')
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

describe('MatchPanel under the board on a phone: folded, so the board gets the height', () => {
  const renderMatch = (width: number, height: number, props: Partial<React.ComponentProps<typeof MatchPanel>> = {}) => {
    size = { width, height }
    return render(
      <GameLayout
        scoreboard={<CompactScoreboard userSide="white" goalTarget={3} />}
        board={<GameBoard userSide="white" />}
        panel={<MatchPanel back={{ label: 'Menú', onClick: () => {} }} isMyTurn onEndTurn={() => {}} userSide="white" context="Saved" {...props} />}
      />,
    )
  }
  const panel = () => screen.getByTestId('match-panel')
  const fold = () => screen.getByTestId('panel-fold')

  it('starts with the options, the turn and End turn, and nothing else', () => {
    renderMatch(375, 640)
    expect(panel()).toHaveAttribute('data-folded', 'true')
    expect(screen.getByTestId('turn-status')).toBeInTheDocument()
    expect(screen.getByTestId('end-turn')).toBeInTheDocument()
    expect(screen.queryByRole('group')).toBeNull()
    expect(screen.queryByTestId('match-context')).toBeNull()
    expect(screen.getByTestId('match-history-button')).toHaveClass('hidden')
  })

  it('opens and folds with the same button, which keeps the focus and says what it does', () => {
    renderMatch(375, 640)
    const button = fold()
    const live = screen.getByTestId('turn-status').querySelector('[role="status"]')
    button.focus()
    expect(button).toHaveAccessibleName('panel.open')
    fireEvent.click(button)
    expect(panel()).not.toHaveAttribute('data-folded')
    expect(screen.getByRole('group')).toBeInTheDocument()
    expect(screen.getByTestId('match-context')).toHaveTextContent('Saved')
    expect(screen.getByTestId('match-history-button')).not.toHaveClass('hidden')
    expect(fold()).toBe(button)
    expect(button).toHaveFocus()
    expect(button).toHaveAccessibleName('panel.fold')
    // The turn's live region is not remounted: it would be announced again.
    expect(screen.getByTestId('turn-status').querySelector('[role="status"]')).toBe(live)
    fireEvent.click(button)
    expect(panel()).toHaveAttribute('data-folded', 'true')
  })

  describe('the way there', () => {
    const animate = vi.fn()
    beforeEach(() => {
      animate.mockClear()
      Object.assign(HTMLElement.prototype, { animate, getAnimations: () => [] })
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 100))
    })
    afterEach(() => {
      Reflect.deleteProperty(HTMLElement.prototype, 'animate')
      Reflect.deleteProperty(HTMLElement.prototype, 'getAnimations')
    })

    it('slides the three slots when the panel opens and when it folds, not on a resize', () => {
      renderMatch(375, 640)
      resize(390, 664)
      expect(animate).not.toHaveBeenCalled()
      fireEvent.click(fold())
      expect(animate).toHaveBeenCalledTimes(3)
      fireEvent.click(fold())
      expect(animate).toHaveBeenCalledTimes(6)
    })

    it('changes at once with reduced motion', () => {
      vi.stubGlobal('matchMedia', () => ({ matches: true }))
      renderMatch(375, 640)
      fireEvent.click(fold())
      expect(panel()).not.toHaveAttribute('data-folded')
      expect(animate).not.toHaveBeenCalled()
    })
  })

  it('off turn, puts the turn where End turn was, and the way out away from it', () => {
    renderMatch(375, 640)
    expect(screen.getByTestId('turn-status')).not.toHaveClass('order-1')
    cleanup()
    renderMatch(375, 640, { isMyTurn: false, offTurnAction: { label: 'Other matches', onClick: () => {} } })
    expect(screen.getByTestId('turn-status')).toHaveClass('order-1')
    fireEvent.click(fold())
    expect(screen.getByTestId('turn-status')).not.toHaveClass('order-1')
  })

  it('folding closes the history', () => {
    renderMatch(375, 640)
    fireEvent.click(fold())
    fireEvent.click(screen.getByTestId('match-history-button'))
    expect(screen.getByTestId('match-history-list')).toBeInTheDocument()
    fireEvent.click(fold())
    expect(screen.queryByTestId('match-history-list')).toBeNull()
  })

  it('is whole beside the board and on a big container, with no button to fold it', () => {
    renderMatch(740, 360)
    expect(screen.getByTestId('game-layout')).toHaveAttribute('data-layout', 'side')
    expect(panel()).not.toHaveAttribute('data-folded')
    expect(screen.queryByTestId('panel-fold')).toBeNull()
    resize(768, 1024)
    expect(screen.getByTestId('game-layout')).toHaveAttribute('data-layout', 'top')
    expect(screen.queryByTestId('panel-fold')).toBeNull()
  })

  it('a notice takes the words of End turn, which stays as its icon and keeps its name', () => {
    const s = getInitialBoardState('white')
    renderMatch(375, 640, { isMyTurn: false })
    expect(screen.getByText('endTurn')).not.toHaveClass('sr-only')
    // White's pass E6 → E8 is cut by the black queen on E7.
    act(() => useGameStore.getState().setBoardState(applyPass(s, { x: 4, y: 7 }).boardState))
    expect(screen.getByTestId('turn-notice')).toBeInTheDocument()
    expect(screen.getByText('endTurn')).toHaveClass('sr-only')
    expect(screen.getByRole('button', { name: 'endTurn' })).toBe(screen.getByTestId('end-turn'))
  })

  it('off turn, still offers what stands in for End turn, and the reason', () => {
    renderMatch(375, 640, { isMyTurn: false, turnError: 'It failed', offTurnAction: { label: 'Retry', onClick: () => {} }, offTurnNote: 'A note' })
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    expect(screen.getByTestId('turn-status')).toHaveTextContent('It failed')
    expect(screen.queryByTestId('off-turn-note')).toBeNull()
  })
})
