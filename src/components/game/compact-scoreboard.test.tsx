import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { CompactScoreboard } from './compact-scoreboard'
import { TurnStatus } from './turn-status'
import { GameI18nProvider } from '../../i18n'
import { useGameStore, getInitialBoardState, DEFAULT_MAX_AP } from '../../store/use-game-store'

// A translator that shows the key and its values, so a test can read both.
const t = (key: string, values?: Record<string, unknown>) =>
  values ? `${key}(${Object.entries(values).map(([k, v]) => `${k}=${v}`).join(',')})` : key
const withI18n = (ui: React.ReactElement) => render(<GameI18nProvider t={t}>{ui}</GameI18nProvider>)
const setBoard = (patch: Record<string, unknown> = {}) =>
  useGameStore.setState({ boardState: { ...getInitialBoardState('white'), ...patch } as never })

beforeEach(() => useGameStore.setState({ boardState: null }))

describe('CompactScoreboard (UX-DR-I1)', () => {
  it('renders nothing without a board', () => {
    const { container } = withI18n(<CompactScoreboard userSide="white" goalTarget={3} />)
    expect(container.firstChild).toBeNull()
  })

  it('keeps «Tú» left and «Rival» right whatever colour the player has', () => {
    setBoard({ score: { white: 2, black: 1 } })
    for (const side of ['white', 'black'] as const) {
      const { unmount } = withI18n(<CompactScoreboard userSide={side} goalTarget={3} />)
      const labels = screen.getAllByText(/^scoreboard\.(you|rival)$/).map(el => el.textContent)
      expect(labels).toEqual(['scoreboard.you', 'scoreboard.rival'])
      // Each label carries its own team colour.
      const discs = screen.getAllByTestId(/^team-/).map(el => el.dataset.testid)
      expect(discs).toEqual(side === 'white' ? ['team-white', 'team-black'] : ['team-black', 'team-white'])
      unmount()
    }
  })

  it('shows the player\'s goals first, from the side they play', () => {
    setBoard({ score: { white: 2, black: 1 } })
    withI18n(<CompactScoreboard userSide="black" goalTarget={3} />)
    const score = screen.getByText('–').parentElement!
    expect(score.textContent).toBe('1–2')
  })

  it('shows a score the client passes in place of the board\'s, such as the deciding goal', () => {
    setBoard({ score: { white: 2, black: 1 } })
    withI18n(<CompactScoreboard userSide="white" goalTarget={3} score={{ white: 3, black: 1 }} />)
    expect(screen.getByText('–').parentElement!.textContent).toBe('3–1')
  })

  it('shows the goal target under the score', () => {
    setBoard()
    withI18n(<CompactScoreboard userSide="white" goalTarget={5} />)
    expect(screen.getByText('scoreboard.firstTo(goals=5)')).toBeInTheDocument()
  })

  it('reads as one sentence to a screen reader, with the visual cells hidden', () => {
    setBoard({ score: { white: 0, black: 2 } })
    withI18n(<CompactScoreboard userSide="white" goalTarget={3} />)
    expect(screen.getByText('scoreboard.summary(you=0,rival=2,youTeam=teamWhite,rivalTeam=teamBlack,goals=3)')).toHaveClass('sr-only')
    expect(screen.getByText('scoreboard.you').closest('[aria-hidden="true"]')).not.toBeNull()
  })
})

describe('TurnStatus (UX-DR-I1)', () => {
  it('renders nothing without a board', () => {
    const { container } = withI18n(<TurnStatus isMyTurn />)
    expect(container.firstChild).toBeNull()
  })

  it('shows the turn number and the action points once, on the player\'s turn', () => {
    setBoard({ turnNumber: 3, actionPoints: 4, maxActionPoints: 5 })
    withI18n(<TurnStatus isMyTurn />)
    expect(screen.getByText('turnStatus.yours(n=3)')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'actionPointsAriaLabel(remaining=4,total=5)' })).toHaveTextContent('4/5 actionPointsShort')
  })

  it('hides the action points on the rival\'s turn and names it', () => {
    setBoard({ turnNumber: 2 })
    withI18n(<TurnStatus isMyTurn={false} />)
    expect(screen.getByText('turnStatus.rival(n=2)')).toBeInTheDocument()
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('takes the client\'s label for the rival\'s turn (the bot is playing)', () => {
    setBoard()
    withI18n(<TurnStatus isMyTurn={false} waitingLabel="Bot playing" />)
    expect(screen.getByText('Bot playing')).toBeInTheDocument()
  })

  it('announces the turn politely and atomically', () => {
    setBoard()
    withI18n(<TurnStatus isMyTurn />)
    const live = screen.getByRole('status')
    expect(live).toHaveAttribute('aria-live', 'polite')
    expect(live).toHaveAttribute('aria-atomic', 'true')
  })

  it('marks the action points with a crown when the king must release the ball', () => {
    setBoard()
    const { rerender } = withI18n(<TurnStatus isMyTurn />)
    expect(screen.queryByTestId('king-must-release')).toBeNull()
    rerender(<GameI18nProvider t={t}><TurnStatus isMyTurn kingMustRelease /></GameI18nProvider>)
    expect(screen.getByTestId('king-must-release')).toBeInTheDocument()
  })

  it('falls back to the default action-point cap on an old board', () => {
    setBoard({ actionPoints: 3, maxActionPoints: undefined })
    withI18n(<TurnStatus isMyTurn />)
    expect(screen.getByRole('img')).toHaveTextContent(`3/${DEFAULT_MAX_AP}`)
  })
})
