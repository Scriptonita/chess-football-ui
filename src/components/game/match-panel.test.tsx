import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, within, act, cleanup } from '@testing-library/react'
import { applyEndTurn, applyMove, applyPass, resolveGoal, type BoardState, type MoveHistoryEntry } from '@scriptonita/chess-football-engine'
import { MatchPanel, describeHistoryEntry } from './match-panel'
import { TurnStatus } from './turn-status'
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
        // The name says it leaves and holds the visible text (WCAG 2.5.3).
        const back = screen.getByRole('button', { name: 'back.verb · Menú' })
        expect(back).toHaveTextContent(/Menú$/)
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

describe('MatchPanel — whose turn it is', () => {
    const row = () => screen.getByTestId('turn-status').querySelector('[role="status"]')!

    it('says that the last action is not confirmed yet beside the turn, without announcing it', () => {
        renderPanel({ pendingLabel: 'Saving…' })
        expect(screen.getByTestId('turn-pending')).toHaveTextContent('Saving…')
        expect(row()).toHaveTextContent(/^turnStatus.yours/)
        expect(row()).not.toHaveTextContent('Saving…')
        cleanup()
        // The rival's turn has `waitingLabel` for it.
        renderPanel({ pendingLabel: 'Saving…', isMyTurn: false })
        expect(screen.queryByTestId('turn-pending')).toBeNull()
        cleanup()
        renderPanel()
        expect(screen.queryByTestId('turn-pending')).toBeNull()
    })

    // The rival's last action hands the turn over on the board, and the player gets it
    // once that action has landed: in between, the row must not count the player's turn
    // as the rival's, or a screen reader hears a turn that never was.
    it('keeps the number of the rival\'s turn until the player has theirs', () => {
        const start = useGameStore.getState().boardState!
        const rivals = applyEndTurn(start)
        const back = applyEndTurn(rivals)
        useGameStore.setState({ boardState: rivals })
        const { rerender } = renderPanel({ isMyTurn: false })
        expect(row()).toHaveTextContent('turnStatus.rival(2)')
        act(() => useGameStore.setState({ boardState: back }))
        expect(row()).toHaveTextContent('turnStatus.rival(2)')
        rerender(
            <GameI18nProvider t={t}>
                <MatchPanel back={{ label: 'Menú', onClick: () => {} }} isMyTurn onEndTurn={() => {}} userSide="white" rivalName="Rookie" />
            </GameI18nProvider>,
        )
        expect(row()).toHaveTextContent('turnStatus.yours(3)')
    })

    it('counts the first turn as it is, whoever waits for it', () => {
        renderPanel({ isMyTurn: false })
        expect(row()).toHaveTextContent('turnStatus.rival(1)')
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
        expect(screen.getByTestId('match-history-button')).toHaveTextContent('history.last.rival.interception(\u2068Rookie\u2069|')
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

        list.focus()
        fireEvent.keyDown(list, { key: 'Escape' })
        expect(screen.queryByTestId('match-history-list')).toBeNull()
        expect(button).toHaveFocus()
        expect(button).toHaveAttribute('aria-expanded', 'false')
    })

    it('closes with Escape wherever the focus is, and gives it back only if it was in the panel or nowhere', () => {
        const outside = document.createElement('button')
        document.body.appendChild(outside)
        renderPanel()
        const button = screen.getByTestId('match-history-button')

        // A click that did not focus the button (Safari): the focus is on the body.
        fireEvent.click(button)
        ;(document.activeElement as HTMLElement | null)?.blur()
        fireEvent.keyDown(document.body, { key: 'Escape' })
        expect(screen.queryByTestId('match-history-list')).toBeNull()
        expect(button).toHaveFocus()

        // The player went back to the board: it closes, and the focus stays there.
        fireEvent.click(button)
        outside.focus()
        fireEvent.keyDown(outside, { key: 'Escape' })
        expect(screen.queryByTestId('match-history-list')).toBeNull()
        expect(outside).toHaveFocus()
        outside.remove()
    })

    it('leaves an Escape aimed at a modal dialog to the dialog', () => {
        const dialog = document.createElement('div')
        dialog.setAttribute('aria-modal', 'true')
        const inside = document.createElement('button')
        dialog.appendChild(inside)
        document.body.appendChild(dialog)
        renderPanel()
        fireEvent.click(screen.getByTestId('match-history-button'))
        fireEvent.keyDown(inside, { key: 'Escape' })
        expect(screen.getByTestId('match-history-list')).toBeInTheDocument()
        dialog.remove()
    })

    it('takes the covered controls out of reach, and keeps the turn row in sight', () => {
        renderPanel()
        fireEvent.click(screen.getByTestId('match-history-button'))
        const list = screen.getByTestId('match-history-list')
        const covered = screen.getByRole('button', { name: 'endTurn', hidden: true }).closest('[inert]')
        expect(covered).not.toBeNull()
        expect(list.parentElement!.contains(covered)).toBe(true)
        expect(list.parentElement!.contains(screen.getByTestId('turn-status'))).toBe(false)
        expect(list).toHaveAttribute('tabindex', '0')

        fireEvent.click(screen.getByTestId('match-history-button'))
        expect(screen.getByRole('button', { name: 'endTurn' }).closest('[inert]')).toBeNull()
    })

    it('closes on a press outside, without taking the focus', () => {
        renderPanel()
        fireEvent.click(screen.getByTestId('match-history-button'))
        fireEvent.pointerDown(document.body)
        expect(screen.queryByTestId('match-history-list')).toBeNull()
    })

    it('closes when the turn changes: what it covered is not the same any more', () => {
        const { rerender } = renderPanel()
        fireEvent.click(screen.getByTestId('match-history-button'))
        rerender(
            <GameI18nProvider t={t}>
                <MatchPanel back={{ label: 'Menú', onClick: () => {} }} isMyTurn={false} onEndTurn={() => {}} userSide="white" />
            </GameI18nProvider>,
        )
        expect(screen.queryByTestId('match-history-list')).toBeNull()
    })

    it('says who scored and who kicks off after a goal, whose kick-off starts the history again', () => {
        const kickoff = resolveGoal(shot('white'), 3)!.boardState
        useGameStore.setState({ boardState: kickoff })
        renderPanel()
        expect(screen.getByTestId('match-history-button')).toHaveTextContent('history.kickoff.rival(\u2068Rookie\u2069|1 \u2212 0)')
        fireEvent.click(screen.getByTestId('match-history-button'))
        expect(screen.getByTestId('match-history-list')).toHaveTextContent('history.kickoff.rival(\u2068Rookie\u2069|1 \u2212 0)')
    })
})

/** A knight at an L from the rival king, on the ball, shoots: the board after the goal. */
function shot(scorer: 'white' | 'black'): BoardState {
    const s0 = getInitialBoardState(scorer)
    const knight = scorer === 'white' ? 'white_knight_2_4' : 'black_knight_2_7'
    const from = scorer === 'white' ? { x: 3, y: 8 } : { x: 3, y: 3 }
    const s: BoardState = {
        ...s0,
        pieces: s0.pieces.map(p => (p.id === knight ? { ...p, pos: from } : p)),
        ball: { pos: from, holderId: knight },
    }
    const king = s.pieces.find(p => p.type === 'king' && p.side !== scorer)!
    const after = applyPass(s, king.pos).boardState
    expect(after.lastMove?.type).toBe('goal')
    return after
}

// Story 8.8: after a goal the panel says who scored and who kicks off, with no confirmation.
describe('MatchPanel — the kick-off after a goal', () => {
    // Story 8.10: the result's board after a deciding goal on the kick-off turn tells
    // no kick-off, neither in the turn row nor in the history.
    it('tells no kick-off on the board of the goal that decides the match', () => {
        // The goal of a kick-off turn: still turn 1 when it lands.
        const final = resolveGoal({ ...shot('white'), score: { white: 2, black: 1 }, turnNumber: 1 }, 3)!
        expect(final.status).toBe('finished')
        expect(final.boardState.turnNumber).toBe(1)
        useGameStore.setState({ boardState: final.boardState, authority: 'local' })
        renderPanel({ userSide: 'white', isMyTurn: final.boardState.turn === 'white' })
        expect(screen.getByTestId('match-history-button')).not.toHaveTextContent(/history\.kickoff/)
        expect(screen.getByTestId('turn-status')).not.toHaveTextContent('turnStatus.yoursKickoff')
        fireEvent.click(screen.getByTestId('match-history-button'))
        expect(screen.queryByTestId('history-period')).toBeNull()
    })

    // The control: the same goal one short of the target is a kick-off, told in both.
    it('tells the kick-off on the board after a goal that does not decide the match', () => {
        const kickoff = resolveGoal({ ...shot('white'), score: { white: 1, black: 1 }, turnNumber: 1 }, 3)!
        expect(kickoff.status).toBe('kickoff')
        useGameStore.setState({ boardState: kickoff.boardState, authority: 'local' })
        renderPanel({ userSide: 'black', isMyTurn: kickoff.boardState.turn === 'black' })
        expect(screen.getByTestId('turn-status')).toHaveTextContent('turnStatus.yoursKickoff')
        expect(screen.getByTestId('match-history-button')).toHaveTextContent(/history\.kickoff/)
    })

    for (const [scorer, userSide, who, score] of [
        ['white', 'white', 'rival', '1 \u2212 0'],
        ['white', 'black', 'mine', '0 \u2212 1'],
        ['black', 'white', 'mine', '0 \u2212 1'],
        ['black', 'black', 'rival', '1 \u2212 0'],
    ] as const) {
        it(`${scorer} scores, the player is ${userSide}: the notice says it, and so does the history`, () => {
            const impact = shot(scorer)
            const goal = resolveGoal(impact, 3)!
            expect(goal.status).toBe('kickoff')
            useGameStore.setState({ boardState: impact, authority: 'local' })
            renderPanel({ userSide, isMyTurn: goal.boardState.turn === userSide })
            act(() => useGameStore.getState().setBoardState(goal.boardState))
            // The side that conceded kicks off, its queen on the ball.
            const serving = goal.boardState.turn
            expect(serving).toBe(scorer === 'white' ? 'black' : 'white')
            const queen = goal.boardState.pieces.find(p => p.type === 'queen' && p.side === serving)!
            expect(goal.boardState.ball.holderId).toBe(queen.id)
            const sq = String.fromCharCode(65 + queen.pos.x) + (queen.pos.y + 1)
            expect(screen.getByTestId('match-notice-line')).toHaveTextContent(`pieces.queen · ${sq}`)
            expect(screen.getByTestId('match-notice-status').textContent).toBe(`notice.kickoff.${who}(\u2068Rookie\u2069|${sq})`)
            expect(screen.getByTestId('match-history-button')).toHaveTextContent(`history.kickoff.${who}(\u2068Rookie\u2069|${score})`)
            // Nothing asks to be confirmed: no dialog, the focus where it was.
            expect(screen.queryByRole('dialog')).toBeNull()
            expect(screen.queryByRole('alertdialog')).toBeNull()
        })
    }

    it('keeps the kick-off at the start of the period in the history, right after an empty End turn too', () => {
        const kickoff = resolveGoal(shot('white'), 3)!.boardState
        useGameStore.setState({ boardState: kickoff, authority: 'local' })
        renderPanel({ isMyTurn: false })
        // Black ends its kick-off turn with no action: still white's goal, black's kick-off.
        act(() => useGameStore.getState().setBoardState(applyEndTurn(kickoff)))
        expect(screen.getByTestId('match-history-button')).toHaveTextContent('history.kickoff.rival(\u2068Rookie\u2069|1 \u2212 0)')
        // White acts: the open list keeps the kick-off as the period's first row.
        act(() => useGameStore.getState().movePiece('white_knight_2_4', { x: 1, y: 6 }))
        fireEvent.click(screen.getByTestId('match-history-button'))
        const list = screen.getByTestId('match-history-list')
        expect(within(list).getByTestId('history-period')).toHaveTextContent('history.kickoff.rival(\u2068Rookie\u2069|1 \u2212 0)')
        expect(list.querySelectorAll('ol > li')).toHaveLength(2)
    })

    it('says «your turn · kick-off» to the side that kicks off, and the turn number afterwards', () => {
        const kickoff = resolveGoal(shot('white'), 3)!.boardState
        useGameStore.setState({ boardState: kickoff, authority: 'local' })
        renderPanel({ userSide: 'black', isMyTurn: true })
        expect(screen.getByTestId('turn-status')).toHaveTextContent('turnStatus.yoursKickoff')
        cleanup()
        useGameStore.setState({ boardState: getInitialBoardState('white'), authority: 'local' })
        renderPanel()
        expect(screen.getByTestId('turn-status')).toHaveTextContent('turnStatus.yours(1)')
    })

    it('shows the plain empty history at the start of a match', () => {
        useGameStore.setState({ boardState: getInitialBoardState('white'), authority: 'local' })
        renderPanel()
        fireEvent.click(screen.getByTestId('match-history-button'))
        expect(screen.getByTestId('match-history-list')).toHaveTextContent('history.empty')
        expect(screen.queryByTestId('history-period')).toBeNull()
    })

    it('says no kick-off for a goal that ends the match (an objective of one goal)', () => {
        const impact = shot('white')
        const goal = resolveGoal(impact, 1)!
        expect(goal.status).toBe('finished')
        useGameStore.setState({ boardState: impact, authority: 'local' })
        renderPanel()
        act(() => useGameStore.getState().setBoardState(goal.boardState))
        expect(screen.queryByTestId('match-notice')).toBeNull()
        expect(screen.getByTestId('match-notice-status').textContent).toBe('')
    })
})

// Story 8.5: a failed bot turn is said in the turn row and retried in End turn's place.
describe('MatchPanel — a failed rival turn', () => {
    it('says the failure in the danger colour, and offers the retry where End turn was', () => {
        const retry = vi.fn()
        renderPanel({ isMyTurn: false, waitingLabel: 'thinking', turnError: 'Bot turn failed', offTurnAction: { label: 'Retry', onClick: retry } })
        const row = screen.getByTestId('turn-status').querySelector('[role="status"]')!
        expect(row).toHaveTextContent('Bot turn failed')
        expect(row).toHaveAttribute('data-tone', 'danger')
        expect(row.className).toContain('text-danger')
        const button = screen.getByTestId('end-turn')
        expect(button).toHaveTextContent('Retry')
        fireEvent.click(button)
        expect(retry).toHaveBeenCalledOnce()
    })

    it('says nothing of an error on the player\'s own turn', () => {
        renderPanel({ isMyTurn: true, turnError: 'Bot turn failed' })
        expect(screen.getByTestId('turn-status')).not.toHaveTextContent('Bot turn failed')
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

    // Story 8.6 (RI-38): a pass already used is not a dead button. It stays where it
    // is, reachable by pointer, touch and keyboard, and pressing it asks the board to
    // say why; the board does not change and no AP is spent.
    it('keeps Pass reachable for a piece that already passed, and pressing it explains instead of acting', () => {
        const s = getInitialBoardState('white')
        const queen = s.ball.holderId!
        useGameStore.setState({ boardState: s, authority: 'local', passUsedNudge: 0 })
        act(() => { useGameStore.getState().passBall({ x: 5, y: 5 }) })
        act(() => { useGameStore.getState().movePiece(queen, { x: 5, y: 5 }) })
        act(() => { useGameStore.setState({ selectedPieceId: queen }) })
        const before = useGameStore.getState().boardState
        renderPanel()
        const [move, pass] = within(screen.getByRole('group')).getAllByRole('button')
        expect(move).toBeDisabled()
        expect(pass).toBeEnabled()
        expect(pass).toHaveAttribute('aria-disabled', 'true')
        expect(pass).toHaveAttribute('aria-pressed', 'false')
        expect(pass.className).toMatch(/\bopacity-40\b/)
        expect(pass.className).toMatch(/\bcursor-not-allowed\b/)
        expect(pass.className).not.toMatch(/hover:/)
        fireEvent.click(pass)
        expect(useGameStore.getState().passUsedNudge).toBe(1)
        expect(useGameStore.getState().interactionMode).toBeNull()
        expect(useGameStore.getState().boardState).toBe(before)
    })

    it('keeps Pass disabled, not explained, for a piece that passed and no longer has the ball', () => {
        const s = getInitialBoardState('white')
        useGameStore.setState({ boardState: s, authority: 'local', passUsedNudge: 0 })
        act(() => { useGameStore.getState().movePiece('white_rook_0_1', { x: 0, y: 5 }) })
        act(() => { useGameStore.getState().passBall({ x: 0, y: 5 }) })
        act(() => { useGameStore.setState({ selectedPieceId: s.ball.holderId }) })
        renderPanel()
        const pass = within(screen.getByRole('group')).getAllByRole('button')[1]
        expect(pass).toBeDisabled()
        expect(pass).not.toHaveAttribute('aria-disabled')
    })

    it('keeps Pass disabled, not explained, for a piece that simply has no ball', () => {
        const s = getInitialBoardState('white')
        useGameStore.setState({ boardState: s, authority: 'local', selectedPieceId: 'white_knight_2_4', passUsedNudge: 0 })
        renderPanel()
        const pass = within(screen.getByRole('group')).getAllByRole('button')[1]
        expect(pass).toBeDisabled()
        expect(pass).not.toHaveAttribute('aria-disabled')
    })

    it('offers nothing to do on the rival\'s turn: the group and End turn stay, disabled', () => {
        useGameStore.setState({ selectedPieceId: holder().id })
        const { onEndTurn } = renderPanel({ isMyTurn: false })
        within(screen.getByRole('group')).getAllByRole('button').forEach(b => expect(b).toBeDisabled())
        const endTurn = screen.getByRole('button', { name: 'endTurn' })
        expect(endTurn).toHaveAttribute('aria-disabled', 'true')
        fireEvent.click(endTurn)
        expect(onEndTurn).not.toHaveBeenCalled()
    })

    it('keeps one End turn button through the turn change, so the keyboard focus stays in the panel', () => {
        const { rerender } = renderPanel()
        const endTurn = screen.getByTestId('end-turn')
        endTurn.focus()
        rerender(
            <GameI18nProvider t={t}>
                <MatchPanel back={{ label: 'Menú', onClick: () => {} }} isMyTurn={false} onEndTurn={() => {}} userSide="white"
                    offTurnAction={{ label: 'Skip', onClick: () => {} }} />
            </GameI18nProvider>,
        )
        expect(screen.getByTestId('end-turn')).toBe(endTurn)
        expect(endTurn).toHaveTextContent('Skip')
        expect(endTurn).toHaveFocus()
    })

    it('offers no move to a piece that already moved this turn', () => {
        const s = useGameStore.getState().boardState!
        const h = holder()
        useGameStore.setState({
            boardState: { ...s, pieces: s.pieces.map(p => (p.id === h.id ? { ...p, hasMovedThisTurn: true } : p)) },
            selectedPieceId: h.id,
        })
        renderPanel()
        const [move, pass] = within(screen.getByRole('group')).getAllByRole('button')
        expect(move).toBeDisabled()
        expect(pass).toBeEnabled()
    })

    it('offers no pass to a holder that already passed this turn: Pass only explains (8.6)', () => {
        const s = useGameStore.getState().boardState!
        const h = holder()
        useGameStore.setState({
            boardState: { ...s, pieces: s.pieces.map(p => (p.id === h.id ? { ...p, passUsedOnTurn: s.turnNumber } : p)) },
            selectedPieceId: h.id,
        })
        renderPanel()
        const [, pass] = within(screen.getByRole('group')).getAllByRole('button')
        expect(pass).toHaveAttribute('aria-disabled', 'true')
        fireEvent.click(pass)
        expect(useGameStore.getState().interactionMode).toBeNull()
    })

    it('puts the off-turn action in End turn\'s place', () => {
        const onSkip = vi.fn()
        renderPanel({ isMyTurn: false, offTurnAction: { label: 'Skip', onClick: onSkip } })
        expect(screen.queryByRole('button', { name: 'endTurn' })).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
        expect(onSkip).toHaveBeenCalledOnce()
    })

    it('says what to do meanwhile instead of move and pass, and asks for no piece', () => {
        const wait = { isMyTurn: false, offTurnNote: 'Play another match', offTurnAction: { label: 'Matches', onClick: vi.fn() } }
        renderPanel(wait)
        expect(screen.queryByRole('group')).toBeNull()
        expect(screen.getByText('Play another match')).toBeInTheDocument()
        const button = screen.getByRole('button', { name: 'Matches' })
        expect(button).not.toHaveAttribute('aria-disabled')
        fireEvent.click(button)
        expect(wait.offTurnAction.onClick).toHaveBeenCalledOnce()
        expect(screen.queryByText('selectedPiece.empty')).toBeNull()
        // Where the ball is still matters, and so does what has happened.
        expect(screen.getByTestId('ball-line-text')).toHaveTextContent('selectedPiece.ballAt(pieces.queen|E6)')
        fireEvent.click(screen.getByTestId('match-history-button'))
        expect(screen.getByTestId('match-history-list')).toBeInTheDocument()
    })

    it('puts the note, not the button, where End turn was, and the focus stays on the button', () => {
        const panel = (isMyTurn: boolean) => (
            <GameI18nProvider t={t}>
                <MatchPanel back={{ label: 'Menú', onClick: () => {} }} isMyTurn={isMyTurn} onEndTurn={() => {}} userSide="white"
                    offTurnNote="Play another match" offTurnAction={{ label: 'Matches', onClick: () => {} }} />
            </GameI18nProvider>
        )
        const { rerender } = render(panel(true))
        const button = screen.getByTestId('end-turn')
        button.focus()
        rerender(panel(false))
        expect(screen.getByRole('button', { name: 'Matches' })).toBe(button)
        expect(button).toHaveFocus()
        const note = screen.getByText('Play another match')
        expect(button.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        rerender(panel(true))
        expect(screen.getByRole('button', { name: 'endTurn' })).toBe(button)
        expect(button).toHaveFocus()
    })

    // The question's answer ends the turn, and this button may come up right under it.
    it('takes the second press of a double one for what it is, and any other as its own', () => {
        const onClick = vi.fn()
        renderPanel({ isMyTurn: false, offTurnNote: 'Play another match', offTurnAction: { label: 'Matches', onClick } })
        const button = screen.getByRole('button', { name: 'Matches' })
        let at = 10_000
        const press = (target: Element, after: number, { detail = 1, x = 100 } = {}) => {
            at += after
            const click = new MouseEvent('click', { bubbles: true, detail, clientX: x, clientY: 100 })
            Object.defineProperty(click, 'timeStamp', { value: at })
            fireEvent(target, click)
        }
        press(document.body, 0)
        press(button, 200, { x: 120 }) // a touch: near and soon
        press(button, 600, { detail: 2 }) // a mouse counts them
        expect(onClick).not.toHaveBeenCalled()
        press(button, 600)
        expect(onClick).toHaveBeenCalledTimes(1)
        press(document.body, 600)
        press(button, 200, { x: 300 }) // soon, but elsewhere
        expect(onClick).toHaveBeenCalledTimes(2)
        press(document.body, 600)
        press(button, 100, { detail: 0 }) // the keyboard, a screen reader
        expect(onClick).toHaveBeenCalledTimes(3)
    })

    it('takes no notice of a key that is held', () => {
        renderPanel({ isMyTurn: false, offTurnNote: 'Play another match', offTurnAction: { label: 'Matches', onClick: vi.fn() } })
        const button = screen.getByRole('button', { name: 'Matches' })
        // Not prevented, the browser presses the button.
        expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true)
        expect(fireEvent.keyDown(button, { key: 'Enter', repeat: true })).toBe(false)
        expect(fireEvent.keyDown(button, { key: 'Tab', repeat: true })).toBe(true)
    })

    it('keeps an action on its way in its place, with the focus, and does nothing when pressed', () => {
        const onClick = vi.fn()
        renderPanel({ isMyTurn: false, turnError: 'Not synced', offTurnNote: 'Check it', offTurnAction: { label: 'Sync again', onClick, busy: true } })
        const button = screen.getByRole('button', { name: 'Sync again' })
        expect(button).toHaveAttribute('aria-disabled', 'true')
        button.focus()
        expect(button).toHaveFocus()
        fireEvent.click(button)
        expect(onClick).not.toHaveBeenCalled()
        expect(screen.getByText('Check it')).toBeInTheDocument()
    })

    it('leaves the note out on the player\'s turn', () => {
        renderPanel({ offTurnNote: 'Play another match', offTurnAction: { label: 'Matches', onClick: vi.fn() } })
        expect(screen.queryByText('Play another match')).toBeNull()
        expect(screen.getByRole('group')).toBeInTheDocument()
        expect(screen.getByText('selectedPiece.empty')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'endTurn' })).toBeInTheDocument()
    })

    it('ends the turn on the player\'s turn, once asked with action points left', () => {
        const { onEndTurn } = renderPanel()
        fireEvent.click(screen.getByRole('button', { name: 'endTurn' }))
        fireEvent.click(screen.getByRole('button', { name: 'endTurnDialog.confirm' }))
        expect(onEndTurn).toHaveBeenCalledOnce()
        expect(screen.queryByRole('dialog')).toBeNull()
    })
})

// Story 8.9 (RI-42, UX-DR-I11): ending with action points left loses them.
describe('MatchPanel · ending the turn with action points left', () => {
    const withPoints = (actionPoints: number) => useGameStore.setState(s => ({ boardState: { ...s.boardState!, actionPoints } }))
    const indicators = () => screen.getAllByLabelText(/^actionPointsAriaLabel/)

    it('says how many are left, with keeping on first, focused and primary', () => {
        const { onEndTurn } = renderPanel()
        fireEvent.click(screen.getByTestId('end-turn'))
        const dialog = screen.getByRole('dialog', { name: 'endTurnDialog.title' })
        expect(dialog).toHaveAccessibleDescription('endTurnDialog.remaining.other(5)')
        const keep = within(dialog).getByRole('button', { name: 'endTurnDialog.keepPlaying' })
        expect(keep).toHaveFocus()
        expect(within(dialog).getAllByRole('button')[0]).toBe(keep)
        // The safe answer carries the primary look, ending the secondary one.
        expect(keep).toHaveClass('bg-accent-green-dark')
        expect(within(dialog).getByRole('button', { name: 'endTurnDialog.confirm' })).not.toHaveClass('bg-accent-green-dark')
        expect(onEndTurn).not.toHaveBeenCalled()
    })

    it('says one point in the singular', () => {
        withPoints(1)
        renderPanel()
        fireEvent.click(screen.getByTestId('end-turn'))
        expect(screen.getByRole('dialog')).toHaveAccessibleDescription('endTurnDialog.remaining.one(1)')
    })

    it('Escape keeps playing: nothing ends, the selection stays and End turn gets the focus back', () => {
        useGameStore.setState({ selectedPieceId: 'white_queen_4_5' })
        const { onEndTurn } = renderPanel()
        // A click does not focus a button in Safari: the focus comes back by reference.
        ;(document.activeElement as HTMLElement | null)?.blur()
        fireEvent.click(screen.getByTestId('end-turn'))
        fireEvent.keyDown(document, { key: 'Escape' })
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(onEndTurn).not.toHaveBeenCalled()
        expect(screen.getByTestId('end-turn')).toHaveFocus()
        expect(useGameStore.getState().selectedPieceId).toBe('white_queen_4_5')
        expect(useGameStore.getState().boardState!.actionPoints).toBe(5)
    })

    it('«keep playing» closes it too, and End turn gets the focus back', () => {
        const { onEndTurn } = renderPanel()
        fireEvent.click(screen.getByTestId('end-turn'))
        fireEvent.click(screen.getByRole('button', { name: 'endTurnDialog.keepPlaying' }))
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(onEndTurn).not.toHaveBeenCalled()
        expect(screen.getByTestId('end-turn')).toHaveFocus()
    })

    it('with no points left there is nothing to lose: no question', () => {
        withPoints(0)
        const { onEndTurn } = renderPanel()
        fireEvent.click(screen.getByTestId('end-turn'))
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(onEndTurn).toHaveBeenCalledOnce()
    })

    it('a turn that is no longer the player\'s closes the question', () => {
        const onEndTurn = vi.fn()
        const panel = (isMyTurn: boolean) => (
            <GameI18nProvider t={t}>
                <MatchPanel back={{ label: 'Menú', onClick: () => {} }} isMyTurn={isMyTurn} onEndTurn={onEndTurn} userSide="white" />
            </GameI18nProvider>
        )
        const { rerender } = render(panel(true))
        fireEvent.click(screen.getByTestId('end-turn'))
        expect(screen.getByRole('dialog')).toBeInTheDocument()
        rerender(panel(false))
        expect(screen.queryByRole('dialog')).toBeNull()
        rerender(panel(true))
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(onEndTurn).not.toHaveBeenCalled()
    })

    it('names the situation above the question', () => {
        renderPanel()
        fireEvent.click(screen.getByTestId('end-turn'))
        expect(within(screen.getByRole('dialog')).getByText('endTurnDialog.eyebrow')).toBeInTheDocument()
    })

    it('a board that jumps to a later turn of the player\'s drops the question unanswered', () => {
        const { onEndTurn } = renderPanel()
        fireEvent.click(screen.getByTestId('end-turn'))
        expect(screen.getByRole('dialog')).toBeInTheDocument()
        // A resync after the other device ended the turn and the rival played: the
        // player's turn again, two turns later, never seen off turn here.
        act(() => useGameStore.setState(s => ({ boardState: { ...s.boardState!, turnNumber: (s.boardState!.turnNumber ?? 1) + 2 } })))
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(onEndTurn).not.toHaveBeenCalled()
        // Asked again, it is about the new turn.
        fireEvent.click(screen.getByTestId('end-turn'))
        fireEvent.click(screen.getByRole('button', { name: 'endTurnDialog.confirm' }))
        expect(onEndTurn).toHaveBeenCalledOnce()
    })

    it.each([1, 5])('at %i action points the indicator shows once, with the question open too', (n) => {
        withPoints(n)
        renderPanel()
        expect(indicators()).toHaveLength(1)
        expect(indicators()[0]).toHaveAccessibleName(`actionPointsAriaLabel(${n}|5)`)
        fireEvent.click(screen.getByTestId('end-turn'))
        expect(indicators()).toHaveLength(1)
    })
})

describe('describeHistoryEntry', () => {
    it('tells the player\'s own moves as theirs', () => {
        expect(describeHistoryEntry(entry({ type: 'pass' }), t, 'white', 'Rookie')).toMatch(/^history\.last\.mine\.pass\(/)
        expect(describeHistoryEntry(entry({ type: 'goal', pieceSide: 'black' }), t, 'black', 'Rookie')).toMatch(/^history\.last\.mine\.goal\(/)
        expect(describeHistoryEntry(entry({ type: 'tackle', pieceSide: 'black' }), t, 'white', 'Rookie')).toMatch(/^history\.last\.rival\.tackle\(\u2068Rookie\u2069\|/)
    })

    it('tells an interception by the side that cut the pass', () => {
        expect(describeHistoryEntry(entry({ type: 'interception', pieceSide: 'black' }), t, 'white', 'Rookie')).toMatch(/^history\.last\.mine\.interception\(/)
        expect(describeHistoryEntry(entry({ type: 'interception', pieceSide: 'white' }), t, 'white', 'Rookie')).toMatch(/^history\.last\.rival\.interception\(\u2068Rookie\u2069\|/)
    })

    it('names the rival «Rival» without a name, and the teams without a side', () => {
        expect(describeHistoryEntry(entry({ pieceSide: 'black' }), t, 'white')).toMatch(/^history\.last\.rival\.pass\(\u2068scoreboard\.rival\u2069\|/)
        expect(describeHistoryEntry(entry({ pieceSide: 'black' }), t, null)).toMatch(/^history\.last\.rival\.pass\(\u2068teamBlack\u2069\|/)
    })

    it('never leaves a square blank: without a start square it names the arrival', () => {
        expect(describeHistoryEntry(entry({ type: 'offside', from: undefined, to: { x: 3, y: 1 } }), t, 'white')).toMatch(/\|—\|/)
    })

    it('names an unnamed rival «Rival», and isolates a name so right-to-left text keeps the squares in place', () => {
        expect(describeHistoryEntry(entry({ pieceSide: 'black' }), t, 'white', '  ')).toContain('\u2068scoreboard.rival\u2069')
        expect(describeHistoryEntry(entry({ pieceSide: 'black' }), t, 'white', 'سارة')).toContain('\u2068سارة\u2069')
    })
})

// Story 8.5 (RI-39): each action that reaches the board from outside is said as it lands.
describe('MatchPanel — the rival\'s actions are announced', () => {
    // Each action its own moment, as the engine stamps them.
    let clock = 100
    const add = (...entries: MoveHistoryEntry[]) => {
        const s = useGameStore.getState().boardState!
        return { ...s, moveHistory: [...s.moveHistory, ...entries.map(e => ({ ...e, at: clock++ }))] }
    }
    const said = () => screen.getByTestId('rival-actions')

    it('says each projected action once, in order, and nothing on load', () => {
        renderPanel({ isMyTurn: false })
        expect(said()).toHaveAttribute('role', 'status')
        expect(said().textContent).toBe('')

        act(() => useGameStore.getState().setBoardState(add(entry({ type: 'move', pieceSide: 'black' }))))
        expect(said().textContent).toMatch(/^history\.last\.rival\.move\(\u2068Rookie\u2069\|/)
        const first = said().textContent

        // The same words again, right after, are still news.
        act(() => useGameStore.getState().setBoardState(add(entry({ type: 'move', pieceSide: 'black' }))))
        expect(said().textContent!.trim()).toBe(first!.trim())
        expect(said().textContent).not.toBe(first)

        act(() => useGameStore.getState().setBoardState(add(entry({ type: 'pass', pieceSide: 'black' }))))
        expect(said().textContent).toMatch(/^history\.last\.rival\.pass\(/)
        expect(said().textContent).not.toContain('rival.move')
    })

    it('says several actions that arrived together, and none of the player\'s own', () => {
        renderPanel()
        act(() => useGameStore.getState().setBoardState(add(entry({ type: 'move', pieceSide: 'black' }), entry({ type: 'pass', pieceSide: 'black' }))))
        expect(said().textContent).toMatch(/rival\.move.*\. history\.last\.rival\.pass/)

        // An action of the player's own (local) is not said back.
        const before = said().textContent
        act(() => useGameStore.setState({ boardState: add(entry({ type: 'move', pieceSide: 'white' })), lastChangeOrigin: 'local' }))
        expect(said().textContent).toBe(before)
    })

    it('does not say the player\'s own actions echoed back from outside', () => {
        renderPanel()
        act(() => useGameStore.getState().setBoardState(add(entry({ type: 'move', pieceSide: 'white' }))))
        expect(said().textContent).toBe('')
        act(() => useGameStore.getState().setBoardState(add(entry({ type: 'move', pieceSide: 'white' }), entry({ type: 'pass', pieceSide: 'black' }))))
        expect(said().textContent).toMatch(/^history\.last\.rival\.pass\(/)
        expect(said().textContent).not.toContain('mine')
    })

    it('keeps saying actions once the engine\'s history is full and slides', () => {
        const full = Array.from({ length: 60 }, (_, i) => entry({ type: 'move', pieceSide: i % 2 ? 'black' : 'white', at: i }))
        useGameStore.setState({ boardState: { ...getInitialBoardState('white'), moveHistory: full } })
        renderPanel()
        const slid = [...full.slice(1), entry({ type: 'pass', pieceSide: 'black', at: 60 })]
        act(() => useGameStore.getState().setBoardState({ ...useGameStore.getState().boardState!, moveHistory: slid }))
        expect(said().textContent).toMatch(/^history\.last\.rival\.pass\(/)
    })

    it('says nothing for a goal\'s fresh history or for the first board loaded', () => {
        useGameStore.setState({ boardState: null })
        renderPanel()
        act(() => useGameStore.getState().setBoardState({ ...getInitialBoardState('white'), moveHistory: [entry({ pieceSide: 'black' })] }))
        expect(said().textContent).toBe('')
        act(() => useGameStore.getState().setBoardState(getInitialBoardState('white')))
        expect(said().textContent).toBe('')
    })
})

// Story 8.7 (RI-40, UX-DR-I5): what changed the possession or the turn is said in the
// panel, once, until the next action; a selection or a mode does not end it.
describe('MatchPanel — match notices', () => {
    const notice = () => screen.queryByTestId('match-notice')
    const status = () => screen.getByTestId('match-notice-status').textContent
    // White passes E6 → E8 through the black queen on E7: black cuts it.
    const cut = (s: BoardState) => applyPass(s, { x: 4, y: 7 }).boardState

    it('says which piece cut the pass and that the turn changes, in the card\'s place, once', () => {
        const s = getInitialBoardState('white')
        useGameStore.setState({ boardState: s, authority: 'local' })
        renderPanel({ isMyTurn: false })
        expect(notice()).toBeNull()
        act(() => useGameStore.getState().setBoardState(cut(s)))
        expect(screen.getByTestId('match-notice-line')).toHaveTextContent('pieces.queen · E7')
        expect(screen.getByTestId('match-notice-text')).toHaveTextContent('notice.interception.rival(\u2068Rookie\u2069|E7|pieces.queen)')
        expect(status()).toBe('notice.interception.rival(\u2068Rookie\u2069|E7|pieces.queen)')
        expect(screen.queryByTestId('selected-piece-detail')).toBeNull()
        // The card says it: the turn row keeps the turn.
        expect(screen.queryByTestId('turn-notice')).toBeNull()
    })

    it('stays through a selection, a mode and time, seen in the turn row meanwhile, and ends with the next action', () => {
        vi.useFakeTimers()
        try {
            // Black cuts white's pass: on black's (the player's) turn the notice is there.
            const s = getInitialBoardState('white')
            useGameStore.setState({ boardState: s, authority: 'local' })
            renderPanel({ userSide: 'black', isMyTurn: true })
            const after = cut(s)
            act(() => useGameStore.getState().setBoardState(after))
            const said = status()
            expect(said).toBe('notice.interception.mine(\u2068Rookie\u2069|E7|pieces.queen)')
            // Said by the notice only: the rival's actions region leaves it alone.
            expect(screen.getByTestId('rival-actions').textContent).toBe('')
            // A piece selected shows itself in the card; the notice moves to the turn row.
            act(() => useGameStore.setState({ selectedPieceId: 'black_queen_4_6' }))
            expect(notice()).toBeNull()
            expect(screen.getByTestId('selected-piece-detail')).toBeInTheDocument()
            expect(screen.getByTestId('turn-notice')).toHaveTextContent(said!)
            expect(status()).toBe(said)
            act(() => useGameStore.setState({ interactionMode: 'move' }))
            expect(screen.getByTestId('turn-notice')).toHaveTextContent(said!)
            expect(status()).toBe(said)
            // No clock ends it.
            act(() => { vi.advanceTimersByTime(30_000) })
            expect(status()).toBe(said)
            act(() => useGameStore.setState({ selectedPieceId: null, interactionMode: null }))
            expect(notice()).toBeInTheDocument()
            expect(screen.queryByTestId('turn-notice')).toBeNull()
            // An echo of the same board (a duel's save coming back) changes nothing.
            act(() => useGameStore.getState().setBoardState(structuredClone(after)))
            expect(notice()).toBeInTheDocument()
            expect(status()).toBe(said)
            // The next action ends it.
            act(() => useGameStore.getState().movePiece('black_knight_2_7', { x: 1, y: 5 }))
            expect(useGameStore.getState().boardState).not.toBe(after)
            expect(notice()).toBeNull()
            expect(status()).toBe('')
        } finally {
            vi.useRealTimers()
        }
    })

    it('stays while the rival plays the turn it won, and ends when the turn comes back', () => {
        const s = getInitialBoardState('white')
        useGameStore.setState({ boardState: s, authority: 'local' })
        renderPanel({ isMyTurn: false })
        const after = cut(s)
        act(() => useGameStore.getState().setBoardState(after))
        const said = status()
        expect(said).toBe('notice.interception.rival(\u2068Rookie\u2069|E7|pieces.queen)')
        // The bot's actions, played from outside, one by one.
        const one = applyMove(after, 'black_knight_2_7', { x: 1, y: 5 }).boardState
        act(() => useGameStore.getState().setBoardState(one))
        expect(status()).toBe(said)
        expect(notice()).toBeInTheDocument()
        const back = applyEndTurn(one)
        expect(back.turn).toBe('white')
        act(() => useGameStore.getState().setBoardState(back))
        expect(notice()).toBeNull()
        expect(status()).toBe('')
    })

    it('names the piece that cut the pass: a knight', () => {
        const s0 = getInitialBoardState('white')
        const s: BoardState = {
            ...s0,
            pieces: s0.pieces.map(p => p.id === 'black_queen_4_6' ? { ...p, pos: { x: 2, y: 7 } } : p.id === 'black_knight_2_7' ? { ...p, pos: { x: 4, y: 6 } } : p),
        }
        useGameStore.setState({ boardState: s, authority: 'local' })
        renderPanel({ isMyTurn: false })
        act(() => useGameStore.getState().setBoardState(cut(s)))
        expect(screen.getByTestId('match-notice-line')).toHaveTextContent('pieces.knight · E7')
        expect(status()).toBe('notice.interception.rival(\u2068Rookie\u2069|E7|pieces.knight)')
    })

    it('tells a rival\'s offside once: by the notice, not by the rival\'s actions too', () => {
        const s0 = getInitialBoardState('white')
        const s: BoardState = {
            ...s0,
            actionPoints: 1,
            pieces: s0.pieces.map(p => (p.id === 'white_knight_2_4' ? { ...p, pos: { x: 3, y: 8 } } : p)),
            ball: { pos: { x: 3, y: 8 }, holderId: 'white_knight_2_4' },
        }
        useGameStore.setState({ boardState: s, authority: 'local' })
        renderPanel({ userSide: 'black', isMyTurn: false })
        act(() => useGameStore.getState().setBoardState(applyMove(s, 'white_knight_2_4', { x: 2, y: 10 }).boardState))
        expect(status()).toBe('notice.offside.rival(\u2068Rookie\u2069|C11)')
        // The rival's actions region says the move, not the offside again.
        expect(screen.getByTestId('rival-actions').textContent).not.toMatch(/offside/)
    })

    it('tells an offside: who, where, and which king gets the ball', () => {
        const s0 = getInitialBoardState('white')
        const s: BoardState = {
            ...s0,
            actionPoints: 1,
            pieces: s0.pieces.map(p => (p.id === 'white_knight_2_4' ? { ...p, pos: { x: 3, y: 8 } } : p)),
            ball: { pos: { x: 3, y: 8 }, holderId: 'white_knight_2_4' },
        }
        useGameStore.setState({ boardState: s, authority: 'local' })
        renderPanel()
        act(() => useGameStore.getState().movePiece('white_knight_2_4', { x: 2, y: 10 }))
        expect(screen.getByTestId('match-notice-line')).toHaveTextContent('pieces.king · E11')
        expect(status()).toBe('notice.offside.mine(\u2068Rookie\u2069|C11)')
    })

    it('tells the king must pass only as its side\'s turn begins', () => {
        const s0 = getInitialBoardState('white')
        const s: BoardState = { ...s0, actionPoints: 1, ball: { pos: { x: 4, y: 1 }, holderId: 'white_king_4_1' } }
        useGameStore.setState({ boardState: s, authority: 'local' })
        renderPanel()
        act(() => useGameStore.getState().movePiece('white_rook_0_1', { x: 0, y: 2 }))
        expect(useGameStore.getState().boardState!.kingMustRelease).toBe('white')
        expect(status()).toBe('')
        act(() => useGameStore.getState().setBoardState(applyEndTurn(useGameStore.getState().boardState!)))
        expect(useGameStore.getState().boardState!.turn).toBe('white')
        expect(status()).toBe('notice.kingMustPass.mine(\u2068Rookie\u2069|E2)')
        expect(screen.getByTestId('match-notice-line')).toHaveTextContent('pieces.king · E2')
    })

    it('ends the king\'s duty notice with the player\'s first action, and tells a dropped ball', () => {
        const s0 = getInitialBoardState('white')
        const s: BoardState = { ...s0, actionPoints: 1, ball: { pos: { x: 4, y: 1 }, holderId: 'white_king_4_1' } }
        useGameStore.setState({ boardState: s, authority: 'local' })
        renderPanel()
        act(() => useGameStore.getState().movePiece('white_rook_0_1', { x: 0, y: 2 }))
        act(() => useGameStore.getState().setBoardState(applyEndTurn(useGameStore.getState().boardState!)))
        expect(status()).toBe('notice.kingMustPass.mine(\u2068Rookie\u2069|E2)')
        const turnStart = useGameStore.getState().boardState!
        act(() => useGameStore.getState().movePiece('white_rook_0_1', { x: 0, y: 3 }))
        expect(useGameStore.getState().boardState!.turn).toBe('white')
        expect(status()).toBe('')
        // Its turn ends with the king still on the ball: the engine drops it.
        const dropped = applyEndTurn(turnStart)
        act(() => useGameStore.getState().setBoardState(turnStart))
        act(() => useGameStore.getState().setBoardState(dropped))
        expect(dropped.ball.holderId).toBeNull()
        const sq = String.fromCharCode(65 + dropped.ball.pos.x) + (dropped.ball.pos.y + 1)
        expect(screen.getByTestId('match-notice-line')).toHaveTextContent(`selectedPiece.ballLoose(${sq})`)
        expect(status()).toBe(`notice.kingReleased.mine(\u2068Rookie\u2069|${sq})`)
    })

    it('says nothing for ordinary moves', () => {
        const s = getInitialBoardState('white')
        useGameStore.setState({ boardState: s, authority: 'local' })
        renderPanel()
        act(() => { useGameStore.getState().setBoardState(applyMove(s, 'white_knight_2_4', { x: 1, y: 6 }).boardState) })
        expect(notice()).toBeNull()
        expect(status()).toBe('')
    })
})

describe('TurnStatus — a notice where the panel has no card (compact)', () => {
    it('goes with what is not confirmed yet, on either turn, but not with an error', () => {
        const row = (props: object) => <GameI18nProvider t={t}><TurnStatus isMyTurn={false} pendingLabel="Saving…" {...props} /></GameI18nProvider>
        const { rerender } = render(row({ notice: 'Cut' }))
        expect(screen.getByTestId('turn-pending')).toHaveTextContent('Saving…')
        rerender(row({ notice: 'Cut', isMyTurn: true }))
        expect(screen.getByTestId('turn-pending')).toHaveTextContent('Saving…')
        rerender(row({ notice: 'Cut', error: 'Not synced' }))
        expect(screen.queryByTestId('turn-pending')).toBeNull()
    })

    it('shows the notice in the turn\'s place, seen only, and keeps the turn in its live region', () => {
        render(<GameI18nProvider t={t}><TurnStatus isMyTurn notice="Interceptaste el pase rival." /></GameI18nProvider>)
        const seen = screen.getByTestId('turn-notice')
        expect(seen).toHaveTextContent('Interceptaste el pase rival.')
        expect(seen).toHaveAttribute('aria-hidden', 'true')
        const live = screen.getByRole('status')
        expect(live).toHaveTextContent(/^turnStatus\.yours/)
        expect(live.className).toMatch(/\bsr-only\b/)
    })

    it('shows an error rather than a notice: the error is what must be seen', () => {
        render(<GameI18nProvider t={t}><TurnStatus isMyTurn={false} error="No se pudo guardar." notice="Interceptaste el pase rival." /></GameI18nProvider>)
        expect(screen.queryByTestId('turn-notice')).toBeNull()
        const live = screen.getByRole('status')
        expect(live).toHaveTextContent('No se pudo guardar.')
        expect(live.className).not.toMatch(/\bsr-only\b/)
    })

    it('shows the turn when there is no notice', () => {
        render(<GameI18nProvider t={t}><TurnStatus isMyTurn /></GameI18nProvider>)
        expect(screen.queryByTestId('turn-notice')).toBeNull()
        expect(screen.getByRole('status').className).not.toMatch(/\bsr-only\b/)
    })
})

// Story 8.12: a line of context under the first row, one line whatever it says.
describe('MatchPanel — context', () => {
    it('shows the host\'s context in one fixed-height line, and nothing without it', () => {
        useGameStore.setState({ boardState: getInitialBoardState('white'), authority: 'local' })
        const { unmount } = renderPanel({ userSide: 'white', isMyTurn: true, context: <span>Entrenamiento guardado · Guardado</span> })
        const line = screen.getByTestId('match-context')
        expect(line).toHaveTextContent('Entrenamiento guardado · Guardado')
        expect(line.className).toContain('h-5')
        expect(line.className).toContain('whitespace-nowrap')
        // Long context clips inside the panel instead of widening it.
        expect(line.className).toContain('min-w-0')
        expect(line.className).toContain('overflow-hidden')
        // Under the first row (the way back), above the turn row.
        expect(line.previousElementSibling).toContainElement(screen.getByRole('button', { name: /Menú$/ }))
        expect(line.compareDocumentPosition(screen.getByTestId('turn-status')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        unmount()
        const again = renderPanel({ userSide: 'white', isMyTurn: true })
        expect(screen.queryByTestId('match-context')).toBeNull()
        again.unmount()
        // A host's `cond && <X/>` that is false draws no empty row either.
        renderPanel({ userSide: 'white', isMyTurn: true, context: false })
        expect(screen.queryByTestId('match-context')).toBeNull()
    })
})
