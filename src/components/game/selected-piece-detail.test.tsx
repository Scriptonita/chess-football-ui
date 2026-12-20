import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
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

    const queen = useGameStore.getState().boardState!.pieces.find(p => p.side === 'white' && p.type === 'queen')!
    useGameStore.setState({ selectedPieceId: queen.id })
    rerender(<SelectedPieceDetail isMyTurn />)
    const selected = (container.firstElementChild as HTMLElement).className.match(/(?:^|\s)h-\[\d+px\]/)?.[0]
    expect(screen.getByRole('status')).toBeInTheDocument()

    expect(empty).toBeDefined()
    expect(selected).toBe(empty)
  })
})
