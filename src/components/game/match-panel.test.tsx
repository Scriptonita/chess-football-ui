import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import type { MoveHistoryEntry } from '@scriptonita/chess-football-engine'
import { MatchPanel, describeHistoryEntry } from './match-panel'
import { useGameStore, getInitialBoardState } from '../../store/use-game-store'
import { GameI18nProvider, type GameTranslator } from '../../i18n'

// Renders the key with its values, so a test can read which sentence was chosen.
const t: GameTranslator = (key, values) => (values ? `${key}(${Object.values(values).join('|')})` : key)

const entry = (over: Partial<MoveHistoryEntry>): MoveHistoryEntry => ({
    type: 'pass', pieceType: 'queen', pieceSide: 'white', from: { x: 4, y: 5 }, to: { x: 4, y: 3 }, at: 1, turnNumber: 1, ...over,
})

function renderPanel(props: Partial<React.ComponentProps<typeof MatchPanel>> = {}) {
    const onBack = vi.fn()
    const onEndTurn = vi.fn()
    const utils = render(
        <GameI18nProvider t={t}>
            <MatchPanel back={{ label: 'Menú', onClick: onBack }} isMyTurn onEndTurn={onEndTurn} userSide="white" rivalName="Rookie" {...props} />
        </GameI18nProvider>,
    )
    return { ...utils, onBack, onEndTurn }
}

const holder = () => {
    const s = useGameStore.getState().boardState!
    return s.pieces.find(p => p.id === s.ball.holderId)!
}

beforeEach(() => {
    useGameStore.setState({ boardState: getInitialBoardState('white'), selectedPieceId: null, interactionMode: null, authority: 'local' })
})

describe('MatchPanel — first row', () => {
    it('gathers the way back, named by its destination, with the history and the help, apart from End turn', () => {
        const { onBack } = renderPanel()
        const back = screen.getByRole('button', { name: 'Menú' })
        const row = back.parentElement!
        expect(within(row).getByTestId('match-history-button')).toBeInTheDocument()
        expect(within(row).getByRole('button', { name: 'shortcuts.buttonLabel' })).toBeInTheDocument()

        const endTurn = screen.getByRole('button', { name: 'endTurn' })
        expect(row.contains(endTurn)).toBe(false)
        expect(back.compareDocumentPosition(endTurn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

        fireEvent.click(back)
        expect(onBack).toHaveBeenCalledOnce()
    })
})

describe('MatchPanel — history', () => {
    it('shows the start of the match before any move, never an empty box', () => {
        renderPanel()
        expect(screen.getByTestId('match-history-button')).toHaveTextContent('history.start')
    })

    it('shows the last event folded, told by who did it', () => {
        const s = useGameStore.getState().boardState!
        useGameStore.setState({ boardState: { ...s, moveHistory: [entry({ type: 'interception', pieceSide: 'white', to: { x: 4, y: 5 } })] } })
        renderPanel()
        expect(screen.getByTestId('match-history-button')).toHaveTextContent('history.last.rival.interception(Rookie|')
    })

    it('opens over the panel, under the first row, without moving the controls; Escape closes it and returns the focus', () => {
        renderPanel()
        const button = screen.getByTestId('match-history-button')
        const endTurn = screen.getByRole('button', { name: 'endTurn' })
        expect(button).toHaveAttribute('aria-expanded', 'false')

        fireEvent.click(button)
        expect(button).toHaveAttribute('aria-expanded', 'true')
        const list = screen.getByTestId('match-history-list')
        expect(button).toHaveAttribute('aria-controls', list.id)
        // An absolute layer in the area under the first row: it pushes nothing, and
        // it is inside the panel, so it cannot cover the board.
        expect(list.className).toMatch(/\babsolute\b/)
        expect(list.parentElement!.contains(endTurn)).toBe(true)
        expect(list.parentElement!.contains(button)).toBe(false)
        expect(screen.getByRole('button', { name: 'endTurn' })).toBe(endTurn)

        within(list).getByText('history.empty').focus()
        fireEvent.keyDown(list, { key: 'Escape' })
        expect(screen.queryByTestId('match-history-list')).toBeNull()
        expect(button).toHaveFocus()
        expect(button).toHaveAttribute('aria-expanded', 'false')
    })

    it('closes on a click outside, without taking the focus', () => {
        renderPanel()
        fireEvent.click(screen.getByTestId('match-history-button'))
        fireEvent.mouseDown(document.body)
        expect(screen.queryByTestId('match-history-list')).toBeNull()
    })
})

describe('MatchPanel — actions', () => {
    const controls = () => screen.getAllByRole('button').map(b => b.textContent)

    it('keeps move and pass grouped and in place whether a piece is selected or not', () => {
        const { rerender } = renderPanel()
        const group = screen.getByRole('group')
        const [move, pass] = within(group).getAllByRole('button')
        expect(move).toBeDisabled()
        expect(pass).toBeDisabled()
        const before = controls()

        useGameStore.setState({ selectedPieceId: holder().id })
        rerender(
            <GameI18nProvider t={t}>
                <MatchPanel back={{ label: 'Menú', onClick: () => {} }} isMyTurn onEndTurn={() => {}} userSide="white" rivalName="Rookie" />
            </GameI18nProvider>,
        )
        expect(controls()).toEqual(before)
        expect(move).toBeEnabled()
        expect(pass).toBeEnabled()

        fireEvent.click(pass)
        expect(useGameStore.getState().interactionMode).toBe('pass')
        expect(pass).toHaveAttribute('aria-pressed', 'true')
        fireEvent.click(pass)
        expect(useGameStore.getState().interactionMode).toBeNull()
    })

    it('offers nothing to do on the rival\'s turn: the group and End turn stay, disabled', () => {
        useGameStore.setState({ selectedPieceId: holder().id })
        const { onEndTurn } = renderPanel({ isMyTurn: false })
        within(screen.getByRole('group')).getAllByRole('button').forEach(b => expect(b).toBeDisabled())
        const endTurn = screen.getByRole('button', { name: 'endTurn' })
        expect(endTurn).toBeDisabled()
        fireEvent.click(endTurn)
        expect(onEndTurn).not.toHaveBeenCalled()
    })

    it('puts the off-turn action in End turn\'s place', () => {
        const onSkip = vi.fn()
        renderPanel({ isMyTurn: false, offTurnAction: { label: 'Skip', onClick: onSkip } })
        expect(screen.queryByRole('button', { name: 'endTurn' })).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
        expect(onSkip).toHaveBeenCalledOnce()
    })

    it('ends the turn on the player\'s turn', () => {
        const { onEndTurn } = renderPanel()
        fireEvent.click(screen.getByRole('button', { name: 'endTurn' }))
        expect(onEndTurn).toHaveBeenCalledOnce()
    })
})

describe('describeHistoryEntry', () => {
    it('tells the player\'s own moves as theirs', () => {
        expect(describeHistoryEntry(entry({ type: 'pass' }), t, 'white', 'Rookie')).toMatch(/^history\.last\.mine\.pass\(/)
        expect(describeHistoryEntry(entry({ type: 'goal', pieceSide: 'black' }), t, 'black', 'Rookie')).toMatch(/^history\.last\.mine\.goal\(/)
        expect(describeHistoryEntry(entry({ type: 'tackle', pieceSide: 'black' }), t, 'white', 'Rookie')).toMatch(/^history\.last\.rival\.tackle\(Rookie\|/)
    })

    it('tells an interception by the side that cut the pass', () => {
        expect(describeHistoryEntry(entry({ type: 'interception', pieceSide: 'black' }), t, 'white', 'Rookie')).toMatch(/^history\.last\.mine\.interception\(/)
        expect(describeHistoryEntry(entry({ type: 'interception', pieceSide: 'white' }), t, 'white', 'Rookie')).toMatch(/^history\.last\.rival\.interception\(Rookie\|/)
    })

    it('names the rival «Rival» without a name, and the teams without a side', () => {
        expect(describeHistoryEntry(entry({ pieceSide: 'black' }), t, 'white')).toMatch(/^history\.last\.rival\.pass\(scoreboard\.rival\|/)
        expect(describeHistoryEntry(entry({ pieceSide: 'black' }), t, null)).toMatch(/^history\.last\.rival\.pass\(teamBlack\|/)
    })
})
