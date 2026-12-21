import { describe, it, expect, beforeEach, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { GAME_HINT_IDS, GameHints, type GameHintId } from './game-hints'
import { useGameStore, getInitialBoardState } from '../../store/use-game-store'
import { GameI18nProvider, GAME_I18N_KEYS } from '../../i18n'

const board = getInitialBoardState('white')
const holder = board.pieces.find(p => p.id === board.ball.holderId)!
const other = board.pieces.find(p => p.side === 'white' && p.id !== holder.id)!

const shown = () => screen.queryByTestId('game-hint')?.getAttribute('data-hint') ?? null

function setup(initialSeen: GameHintId[] = []) {
    const onSeen = vi.fn()
    function Host() {
        const [seen, setSeen] = useState<GameHintId[]>(initialSeen)
        return (
            <GameI18nProvider t={(key, v) => (v && Object.keys(v).length ? `${key}(${Object.values(v).join('|')})` : key)}>
                <GameHints userSide="white" seen={seen} onSeen={(id) => { onSeen(id); setSeen(s => [...s, id]) }} />
            </GameI18nProvider>
        )
    }
    render(<Host />)
    return onSeen
}

beforeEach(() => {
    useGameStore.setState({ boardState: board, selectedPieceId: null, interactionMode: null, hintAt: null })
})

describe('GameHints', () => {
    // Story 8.11 (RI-44): the first turn opens on the piece with the ball, named with
    // its square, and the board marks that square (the ball covers the symbol).
    it('opens on the piece with the ball: named, its square marked on the board', () => {
        expect(holder.type).toBe('queen')
        expect(holder.pos).toEqual({ x: 4, y: 5 })
        setup()
        expect(shown()).toBe('ballHolder')
        expect(screen.getByText('hints.ballHolder(pieces.queen|E6)')).toBeInTheDocument()
        expect(useGameStore.getState().hintAt).toEqual({ x: 4, y: 5 })
    })

    it('selecting the holder moves on to passing, and the square is no longer marked', () => {
        const onSeen = setup()
        act(() => { useGameStore.setState({ selectedPieceId: holder.id }) })
        expect(shown()).toBe('hasBall')
        expect(onSeen).toHaveBeenCalledExactlyOnceWith('ballHolder')
        expect(useGameStore.getState().hintAt).toBeNull()
    })

    it('marks nothing when it is unmounted while pointing', () => {
        const { unmount } = render(
            <GameI18nProvider t={(key) => key}>
                <GameHints userSide="white" seen={[]} onSeen={() => {}} />
            </GameI18nProvider>,
        )
        expect(useGameStore.getState().hintAt).toEqual({ x: 4, y: 5 })
        unmount()
        expect(useGameStore.getState().hintAt).toBeNull()
    })

    it('without the ball, the objective: tap one of your pieces', () => {
        const rivalHasBall = { ...board, ball: { ...board.ball, holderId: board.pieces.find(p => p.side === 'black' && p.type === 'queen')!.id } }
        useGameStore.setState({ boardState: rivalHasBall })
        setup()
        expect(shown()).toBe('start')
        expect(useGameStore.getState().hintAt).toBeNull()
    })

    it('moves on to the piece hint when a piece is selected, and marks the previous one seen', () => {
        const onSeen = setup(['ballHolder'])
        act(() => { useGameStore.setState({ selectedPieceId: other.id }) })
        expect(shown()).toBe('selectPiece')
        expect(onSeen).toHaveBeenCalledExactlyOnceWith('start')
    })

    it('after the first action, what an action costs and what is left', () => {
        setup(['ballHolder', 'start'])
        act(() => { useGameStore.setState({ boardState: { ...board, actionPoints: board.maxActionPoints - 1 } }) })
        expect(shown()).toBe('actionPoints')
        expect(screen.getByText(`hints.actionPoints(${board.maxActionPoints - 1})`)).toBeInTheDocument()
    })

    it('explains passing the first time the selected piece holds the ball', () => {
        setup(['start'])
        act(() => { useGameStore.setState({ selectedPieceId: holder.id }) })
        expect(shown()).toBe('hasBall')
    })

    it('does not explain passing to a holder that already passed: it has no rings (8.6)', () => {
        setup(['start'])
        const passed = { ...board, pieces: board.pieces.map(p => (p.id === holder.id ? { ...p, passUsedOnTurn: board.turnNumber ?? 1 } : p)) }
        act(() => { useGameStore.setState({ boardState: passed, selectedPieceId: holder.id }) })
        expect(shown()).toBe('selectPiece')
    })

    it('warns on the last action point', () => {
        setup(['start'])
        act(() => { useGameStore.setState({ boardState: { ...board, actionPoints: 1 } }) })
        expect(shown()).toBe('lastActionPoint')
    })

    it('can be dismissed, reports it once and does not come back', () => {
        const onSeen = setup(['ballHolder'])
        fireEvent.click(screen.getByRole('button', { name: 'hints.dismiss' }))
        expect(onSeen).toHaveBeenCalledExactlyOnceWith('start')
        expect(shown()).toBeNull()
    })

    it('never repeats a hint already seen', () => {
        setup([...GAME_HINT_IDS])
        expect(shown()).toBeNull()
        expect(useGameStore.getState().hintAt).toBeNull()
        act(() => { useGameStore.setState({ selectedPieceId: holder.id, boardState: { ...board, actionPoints: 1 } }) })
        expect(shown()).toBeNull()
        act(() => { useGameStore.setState({ selectedPieceId: null, boardState: { ...board, actionPoints: 3 } }) })
        expect(shown()).toBeNull()
    })

    it('stays silent on the rival\'s turn', () => {
        useGameStore.setState({ boardState: { ...board, turn: 'black' } })
        const onSeen = setup()
        expect(shown()).toBeNull()
        expect(onSeen).not.toHaveBeenCalled()
    })

    it('is a polite live region with a 44px dismiss target', () => {
        setup()
        expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite')
        const dismiss = screen.getByRole('button', { name: 'hints.dismiss' })
        expect(dismiss.className).toContain('w-11')
        expect(dismiss.className).toContain('h-11')
    })

    it('every hint text is part of the i18n manifest', () => {
        for (const key of [...GAME_HINT_IDS.map(id => `hints.${id}`), 'hints.dismiss']) {
            expect(GAME_I18N_KEYS).toContain(key)
        }
    })
})
