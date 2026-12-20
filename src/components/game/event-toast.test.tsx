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

function withLastMove(type: MoveHistoryType, at = Date.now()) {
  const base = getInitialBoardState('white')
  useGameStore.setState({
    boardState: {
      ...base,
      lastMove: { type, at, playerId: 'white_queen_4_5', to: { x: 4, y: 10 } },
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

  it('toasts a goal — the event the whole game builds towards', () => {
    withLastMove('goal')
    render(<EventToast />)
    expect(screen.getByText('eventToast.goal')).toBeInTheDocument()
  })

  it('toasts a tackle', () => {
    withLastMove('tackle')
    render(<EventToast />)
    expect(screen.getByText('eventToast.tackle')).toBeInTheDocument()
  })

  // Story 8.7: the panel's notice tells them, until the next action.
  it.each(['interception', 'offside'] as const)('leaves %s to the match notice', (type) => {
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

    act(() => withLastMove('goal', 10))
    expect(screen.getByText('eventToast.goal')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(2500))
    const restored = JSON.parse(JSON.stringify(useGameStore.getState().boardState)) as BoardState
    act(() => useGameStore.setState({ boardState: restored }))
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })
})
