import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { GameI18nProvider } from '../../i18n'
import { SelectedPieceDetail } from './selected-piece-detail'
import { useGameStore, getInitialBoardState } from '../../store/use-game-store'

beforeEach(() => {
  useGameStore.setState({ boardState: getInitialBoardState('white'), selectedPieceId: null, interactionMode: null })
})

describe('SelectedPieceDetail', () => {
  it('keeps one height with and without a piece, so selecting never resizes the panel', () => {
    const { container, rerender } = render(<SelectedPieceDetail isMyTurn />)
    const empty = (container.firstElementChild as HTMLElement).className.match(/(?:^|\s)h-\[\d+px\]/)?.[0]
    expect(screen.getByText('selectedPiece.empty')).toBeInTheDocument()
    // Nothing to announce while nothing is selected.
    expect(screen.queryByRole('status')).toBeNull()

    const queen = useGameStore.getState().boardState!.pieces.find(p => p.side === 'white' && p.type === 'queen')!
    useGameStore.setState({ selectedPieceId: queen.id })
    rerender(<SelectedPieceDetail isMyTurn />)
    const selected = (container.firstElementChild as HTMLElement).className.match(/(?:^|\s)h-\[\d+px\]/)?.[0]
    expect(screen.getByRole('status')).toBeInTheDocument()

    expect(empty).toBeDefined()
    expect(selected).toBe(empty)
  })
})

// The selection and the ball in one message (Story 8.4, RI-37).
describe('SelectedPieceDetail — the selection and the ball', () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    values ? `${key}(${Object.entries(values).map(([k, v]) => `${k}=${v}`).join(',')})` : key
  const show = () => render(<GameI18nProvider t={t}><SelectedPieceDetail isMyTurn /></GameI18nProvider>)
  const board = () => useGameStore.getState().boardState!

  it('says once that the selected piece carries the ball', () => {
    useGameStore.setState({ selectedPieceId: board().ball.holderId })
    show()
    expect(screen.getByTestId('ball-line')).toHaveTextContent('selectedPiece.hasBall')
    expect(screen.getAllByTestId('ball-line')).toHaveLength(1)
    expect(screen.getByRole('status')).toHaveTextContent('selectedPiece.atSquare(square=E6)')
  })

  it('names both squares when another piece carries it', () => {
    const knight = board().pieces.find(p => p.side === 'white' && p.type === 'knight')!
    useGameStore.setState({ selectedPieceId: knight.id })
    show()
    expect(screen.getByRole('status')).toHaveTextContent(`selectedPiece.atSquare(square=${String.fromCharCode(65 + knight.pos.x)}${knight.pos.y + 1})`)
    expect(screen.getByTestId('ball-line')).toHaveTextContent('selectedPiece.ballAt(piece=pieces.queen,square=E6)')
  })

  it('says where the ball is with nothing selected, and where it lies when loose', () => {
    const { unmount } = show()
    expect(screen.getByTestId('ball-line')).toHaveTextContent('selectedPiece.ballAt(piece=pieces.queen,square=E6)')
    unmount()
    useGameStore.setState({ boardState: { ...board(), ball: { holderId: null, pos: { x: 2, y: 6 } } } })
    show()
    expect(screen.getByTestId('ball-line')).toHaveTextContent('selectedPiece.ballLoose(square=C7)')
  })

  const withHolder = (patch: Record<string, unknown>) => {
    const holder = board().pieces.find(p => p.id === board().ball.holderId)!
    useGameStore.setState({ boardState: { ...board(), pieces: board().pieces.map(p => (p.id === holder.id ? { ...holder, ...patch } : p)) }, selectedPieceId: holder.id })
  }

  it('says what the piece has used this turn, in words, each on its own', () => {
    withHolder({ hasMovedThisTurn: true })
    const moved = show()
    expect(screen.getByRole('status')).toHaveTextContent('selectedPiece.alreadyMoved')
    expect(screen.getByRole('status')).not.toHaveTextContent('selectedPiece.alreadyPassed')
    expect(screen.getByTestId('selected-piece-square')).toHaveTextContent(/^E6 · selectedPiece\.alreadyMoved$/)
    moved.unmount()

    withHolder({ hasMovedThisTurn: false, passUsedOnTurn: board().turnNumber ?? 1 })
    show()
    expect(screen.getByRole('status')).toHaveTextContent('selectedPiece.alreadyPassed')
    expect(screen.getByRole('status')).not.toHaveTextContent('selectedPiece.alreadyMoved')
    expect(screen.getByTestId('selected-piece-used')).toHaveTextContent('selectedPiece.alreadyPassed')
  })

  it('says both in one short phrase, so the line fits the narrowest column', () => {
    withHolder({ hasMovedThisTurn: true, passUsedOnTurn: board().turnNumber ?? 1 })
    show()
    expect(screen.getByTestId('selected-piece-square')).toHaveTextContent(/^E6 · selectedPiece\.alreadyMovedAndPassed$/)
    expect(screen.getByRole('status')).toHaveTextContent('selectedPiece.atSquare(square=E6) · selectedPiece.alreadyMovedAndPassed')
  })

  it('says nothing of this turn on the rival\'s turn', () => {
    withHolder({ hasMovedThisTurn: true, passUsedOnTurn: board().turnNumber ?? 1 })
    render(<GameI18nProvider t={t}><SelectedPieceDetail isMyTurn={false} /></GameI18nProvider>)
    expect(screen.getByRole('status')).not.toHaveTextContent('selectedPiece.alreadyMoved')
    expect(screen.getByRole('status')).not.toHaveTextContent('selectedPiece.alreadyPassed')
    expect(screen.queryByTestId('selected-piece-used')).toBeNull()
  })

  it('announces the selection only, not the ball line', () => {
    const knight = board().pieces.find(p => p.side === 'white' && p.type === 'knight')!
    useGameStore.setState({ selectedPieceId: knight.id })
    show()
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('pieces.knight')
    expect(status).not.toHaveTextContent('selectedPiece.ballAt')
    expect(status.contains(screen.getByTestId('ball-line'))).toBe(false)
  })

  it('leaves the ball line out when a loose ball has no square', () => {
    useGameStore.setState({ boardState: { ...board(), ball: { holderId: null } as never } })
    show()
    expect(screen.queryByTestId('ball-line')).toBeNull()
    expect(screen.getByText('selectedPiece.empty')).toBeInTheDocument()
  })
})
