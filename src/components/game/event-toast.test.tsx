import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'

vi.mock('framer-motion', () => ({
  motion: new Proxy({}, {
    get: () => ({ children, animate: _a, initial: _i, exit: _e, transition: _t, ...rest }: {
      children?: React.ReactNode; [k: string]: unknown
    }) => <div {...rest}>{children}</div>,
  }),
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

import { EventToast } from './event-toast'
import { useGameStore, getInitialBoardState } from '../../store/use-game-store'
import type { BoardState, MoveHistoryType } from '@scriptonita/chess-football-engine'

function withLastMove(type: MoveHistoryType, at = Date.now(), to = { x: 4, y: 10 }) {
  const base = getInitialBoardState('white')
  useGameStore.setState({
    boardState: {
      ...base,
      lastMove: { type, at, playerId: 'white_queen_4_5', to },
    },
  })
}

beforeEach(() => {
  useGameStore.setState({ boardState: null })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('EventToast', () => {
  it('announces the toast politely', () => {
    withLastMove('tackle')
    render(<EventToast />)
    const region = screen.getByRole('status')
    expect(region).toHaveAttribute('aria-live', 'polite')
  })

  it('toasts a tackle', () => {
    withLastMove('tackle')
    render(<EventToast />)
    expect(screen.getByText('eventToast.tackle')).toBeInTheDocument()
  })

  it('has a ground of its own, and shows over the pieces and the ball (z-50)', () => {
    withLastMove('tackle')
    render(<EventToast />)
    expect(screen.getByText('eventToast.tackle')).toHaveClass('bg-bg-surface')
    expect(screen.getByRole('status')).toHaveClass('relative', 'z-50')
  })

  // Story 8.7: the panel's notice tells them, until the next action. Story 8.8: the
  // host's goal announcement says who scored, and the kick-off notice who kicks off.
  it.each(['interception', 'offside', 'goal'] as const)('leaves %s to the match notice', (type) => {
    withLastMove(type)
    render(<EventToast />)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('stays silent for an ordinary move', () => {
    withLastMove('move')
    render(<EventToast />)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('distinguishes different moves with the same timestamp and ignores rehydration of the same event', () => {
    vi.useFakeTimers()
    withLastMove('tackle', 10)
    render(<EventToast />)
    expect(screen.getByText('eventToast.tackle')).toBeInTheDocument()

    act(() => vi.advanceTimersByTime(2000))
    // Another tackle at the same moment, elsewhere: a new toast, with its own 2.5 s.
    act(() => withLastMove('tackle', 10, { x: 3, y: 10 }))
    act(() => vi.advanceTimersByTime(1000))
    expect(screen.getByText('eventToast.tackle')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1500))
    const restored = JSON.parse(JSON.stringify(useGameStore.getState().boardState)) as BoardState
    act(() => useGameStore.setState({ boardState: restored }))
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })
})
