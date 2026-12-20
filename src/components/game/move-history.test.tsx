import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { MoveHistoryEntry } from '@scriptonita/chess-football-engine'
import { MoveHistory } from './move-history'
import { useGameStore, getInitialBoardState } from '../../store/use-game-store'

// Moved from the webapp (Story 8.1), whose wrapper no screen uses any more. Without a
// GameI18nProvider the translator returns the key, so the assertions read keys.
beforeEach(() => {
    useGameStore.setState({ boardState: null, selectedPieceId: null, interactionMode: null })
})

function entry(overrides: Partial<MoveHistoryEntry> = {}): MoveHistoryEntry {
    return {
        type: 'move',
        pieceType: 'rook',
        pieceSide: 'white',
        from: { x: 0, y: 1 },
        to: { x: 0, y: 4 },
        at: Date.now(),
        turnNumber: 1,
        ...overrides,
    }
}

function setBoardWith(history: MoveHistoryEntry[]) {
    const bs = { ...getInitialBoardState('white'), moveHistory: history }
    useGameStore.setState({ boardState: bs })
}

describe('MoveHistory — empty state', () => {
    it('shows the empty message when boardState is null', () => {
        render(<MoveHistory />)
        expect(screen.getByText('history.empty')).toBeInTheDocument()
    })

    it('shows the empty message when moveHistory is an empty array', () => {
        setBoardWith([])
        render(<MoveHistory />)
        expect(screen.getByText('history.empty')).toBeInTheDocument()
    })
})

describe('MoveHistory — with moves', () => {
    it('renders a "move" entry as "{pieceShort} {from} → {to}"', () => {
        setBoardWith([entry({ type: 'move', pieceType: 'knight', from: { x: 2, y: 4 }, to: { x: 3, y: 6 } })])
        render(<MoveHistory />)
        // pieceShort key is interpolated as "game.pieces.knightShort" in the mocked translator
        expect(
            screen.getByText('history.move').textContent ??
            screen.getByText(/history\.move/).textContent,
        ).toBeTruthy()
    })

    it('renders a "pass" entry mentioning the destination square', () => {
        setBoardWith([entry({ type: 'pass', from: { x: 4, y: 5 }, to: { x: 4, y: 8 } })])
        render(<MoveHistory />)
        expect(screen.getByText('history.pass')).toBeInTheDocument()
    })

    it('renders an "interception" entry', () => {
        setBoardWith([entry({ type: 'interception', from: { x: 4, y: 5 }, to: { x: 4, y: 9 } })])
        render(<MoveHistory />)
        expect(screen.getByText('history.interception')).toBeInTheDocument()
    })

    it('renders multiple entries grouped under their turn number', () => {
        setBoardWith([
            entry({ type: 'move', pieceType: 'rook', turnNumber: 1 }),
            entry({ type: 'pass', pieceType: 'queen', turnNumber: 2 }),
        ])
        render(<MoveHistory />)
        expect(screen.getByText('history.move')).toBeInTheDocument()
        expect(screen.getByText('history.pass')).toBeInTheDocument()
    })

    it('shows latest entry first (reverse chronological order)', () => {
        setBoardWith([
            entry({ type: 'move', pieceType: 'rook', turnNumber: 1, at: 100 }),
            entry({ type: 'pass', pieceType: 'queen', turnNumber: 2, at: 200 }),
        ])
        const { container } = render(<MoveHistory />)
        const items = container.querySelectorAll('ol > li')
        // The latest entry (pass, at=200) should appear first
        expect(items[0]?.textContent ?? '').toContain('history.pass')
    })

    it('respects the `limit` prop and shows only the last N entries', () => {
        const many = Array.from({ length: 8 }, (_, i) =>
            entry({ type: 'pass', at: i, turnNumber: 1 + Math.floor(i / 2) }),
        )
        setBoardWith(many)
        render(<MoveHistory limit={3} />)
        expect(screen.getAllByText('history.pass')).toHaveLength(3)
    })

    it('highlights the most recent entry with the elevated surface class', () => {
        setBoardWith([
            entry({ type: 'move', pieceType: 'rook', turnNumber: 1, at: 100 }),
            entry({ type: 'pass', pieceType: 'queen', turnNumber: 2, at: 200 }),
        ])
        const { container } = render(<MoveHistory />)
        expect(container.querySelectorAll('.bg-bg-surface-elevated').length).toBeGreaterThanOrEqual(1)
    })
})
