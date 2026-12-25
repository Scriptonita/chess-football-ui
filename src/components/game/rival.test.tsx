import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { useState } from 'react'
import { act, render, screen, fireEvent } from '@testing-library/react'
import { STARTER_BOT } from '@scriptonita/chess-football-engine'
import { RivalCard, botRivalView, type RivalView } from './rival'
import { GameLayout } from './game-layout'
import { CompactScoreboard } from './compact-scoreboard'
import { MatchPanel } from './match-panel'
import { ConfirmDialog } from '../ui/confirm-dialog'
import { useGameStore, getInitialBoardState } from '../../store/use-game-store'
import { GameI18nProvider, type GameTranslator } from '../../i18n'

const t: GameTranslator = (key, values) => (values ? `${key}(${Object.values(values).join('|')})` : key)
const withI18n = (node: React.ReactNode) => <GameI18nProvider t={t}>{node}</GameI18nProvider>

const bot = botRivalView(STARTER_BOT)
const LONG = 'Un nombre de rival que pasa de veinticuatro caracteres'

// jsdom has no layout: the layout's box reports the size each test gives it.
let size = { width: 1366, height: 768 }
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
const originals = {
    offsetWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')!,
    offsetHeight: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!,
}
const sizeOf = (el: HTMLElement) => (el.dataset.testid === 'game-layout' ? size : { width: 0, height: 0 })

beforeEach(() => {
    size = { width: 1366, height: 768 }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get(this: HTMLElement) { return sizeOf(this).width } })
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get(this: HTMLElement) { return sizeOf(this).height } })
    useGameStore.setState({ boardState: getInitialBoardState('white'), selectedPieceId: null, interactionMode: null, authority: 'local' })
})
afterEach(() => {
    vi.unstubAllGlobals()
    observers.clear()
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', originals.offsetWidth)
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', originals.offsetHeight)
})

function renderMatch(rival: RivalView | null = bot) {
    return render(withI18n(
        <GameLayout
            scoreboard={<CompactScoreboard userSide="white" goalTarget={3} rival={rival} />}
            board={<div />}
            panel={<MatchPanel back={{ label: 'Menú', onClick: () => {} }} isMyTurn onEndTurn={() => {}} userSide="white" rival={rival} />}
        />,
    ))
}

describe('botRivalView', () => {
    it('takes the bot\'s card from the engine catalog', () => {
        expect(bot).toEqual({ kind: 'bot', name: STARTER_BOT.name, difficulty: 'beginner', description: STARTER_BOT.description, avatar: STARTER_BOT.avatar })
        expect(botRivalView(STARTER_BOT, 'Rookie').name).toBe('Rookie')
    })
})

describe('RivalCard and its dialog', () => {
    it('shows the name and the kind, and a name that holds the visible text', () => {
        render(withI18n(<RivalCard rival={bot} />))
        const card = screen.getByTestId('rival-card')
        expect(card).toHaveTextContent(STARTER_BOT.name)
        expect(card).toHaveTextContent('rivalCard.kind.bot(rivalCard.level.beginner)')
        expect(card).toHaveAccessibleName(`${STARTER_BOT.name} · rivalCard.kind.bot(rivalCard.level.beginner) · rivalCard.viewCard`)
        expect(card).toHaveAttribute('aria-expanded', 'false')
        expect(card.className).toMatch(/(?:^|\s)h-12(?:\s|$)/)
    })

    it('opens the bot\'s data, with no human figures, and closes with Escape back on the card', () => {
        render(withI18n(<RivalCard rival={bot} />))
        const card = screen.getByTestId('rival-card')
        card.focus()
        fireEvent.click(card)
        const dialog = screen.getByRole('dialog', { name: STARTER_BOT.name })
        // Avatar, kind, name, description and the close button: nothing else.
        expect(dialog.textContent).toBe(`${STARTER_BOT.avatar}rivalCard.kind.bot(rivalCard.level.beginner)${STARTER_BOT.name}${STARTER_BOT.description}rivalCard.close`)
        expect(card).toHaveAttribute('aria-expanded', 'true')
        // On the page itself, not inside whatever holds the card.
        expect(dialog.closest('[data-testid="rival-dialog-backdrop"]')).toBeNull()
        expect(dialog.parentElement!.parentElement).toBe(document.body)

        fireEvent.keyDown(document, { key: 'Escape' })
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(card).toHaveFocus()
    })

    it('closes with its button and with a press outside', () => {
        render(withI18n(<RivalCard rival={bot} />))
        fireEvent.click(screen.getByTestId('rival-card'))
        fireEvent.click(screen.getByRole('button', { name: 'rivalCard.close' }))
        expect(screen.queryByRole('dialog')).toBeNull()

        fireEvent.click(screen.getByTestId('rival-card'))
        fireEvent.click(screen.getByTestId('rival-dialog-backdrop'))
        expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('truncates a long name on the card and shows it whole, in its own direction, in the dialog', () => {
        render(withI18n(<RivalCard rival={{ kind: 'human', name: LONG }} />))
        const card = screen.getByTestId('rival-card')
        expect(card).toHaveAttribute('title', LONG)
        expect(card.querySelector('bdi')!.className).toMatch(/\btruncate\b/)
        fireEvent.click(card)
        const title = screen.getByRole('heading', { name: LONG })
        expect(title).toHaveAttribute('dir', 'auto')
        expect(title.className).toContain('[overflow-wrap:anywhere]')
        expect(screen.getByRole('dialog')).toHaveTextContent('rivalCard.kind.human')
    })

    it('says how it went before: in short on the card, in place of the kind, and whole in the dialog', () => {
        render(withI18n(<RivalCard rival={{ kind: 'human', name: 'Ana', history: { short: 'ganó 1 de 3', text: 'Ha jugado 3 y ha ganado 1.' } }} />))
        const card = screen.getByTestId('rival-card')
        expect(card.textContent).toBe('AAnaganó 1 de 3')
        expect(card).toHaveAccessibleName('Ana · ganó 1 de 3 · rivalCard.viewCard')
        fireEvent.click(card)
        expect(screen.getByRole('dialog').textContent).toBe('ArivalCard.kind.humanAnaHa jugado 3 y ha ganado 1.rivalCard.close')
    })

    it('says nothing of it when the client has nothing to say', () => {
        render(withI18n(<RivalCard rival={{ kind: 'human', name: 'Ana' }} />))
        fireEvent.click(screen.getByTestId('rival-card'))
        expect(screen.getByRole('dialog').textContent).toBe('ArivalCard.kind.humanAnarivalCard.close')
        expect(screen.queryByRole('status')).toBeNull()
    })

    it('announces what comes late in the place kept for it, and leaves the focus where it was', () => {
        const action = { label: 'Rendirse', onClick: () => {} }
        const view = (history: { short?: string, text: string }) => withI18n(<RivalCard rival={{ kind: 'human', name: 'Ana', history, action }} />)
        const { rerender } = render(view({ text: 'Buscando…' }))
        expect(screen.getByTestId('rival-card')).toHaveTextContent('rivalCard.kind.human')
        fireEvent.click(screen.getByTestId('rival-card'))
        const [line, resign] = [screen.getByRole('status'), screen.getByRole('button', { name: 'Rendirse' })]
        expect(line).toHaveTextContent('Buscando…')
        // Two lines from the start: jsdom has no layout, the client's browser tests measure it.
        expect(line.className).toMatch(/\bmin-h-/)
        resign.focus()
        rerender(view({ short: 'ganó 1 de 3', text: 'Ha jugado 3 y ha ganado 1.' }))
        expect(screen.getByRole('status')).toBe(line)
        expect(line).toHaveTextContent('Ha jugado 3 y ha ganado 1.')
        expect(resign).toHaveFocus()
    })

    it('keeps what can be done about the rival in the dialog, last, and closes before doing it', () => {
        const done: string[] = []
        const action = { label: 'Rendirse', onClick: () => done.push(screen.queryByTestId('rival-dialog') ? 'over the dialog' : 'asked') }
        render(withI18n(<RivalCard rival={{ kind: 'human', name: 'Ana', action }} />))
        expect(screen.queryByText('Rendirse')).toBeNull()
        const card = screen.getByTestId('rival-card')
        fireEvent.click(card)
        const buttons = [...screen.getByRole('dialog').querySelectorAll('button')]
        expect(buttons.map(b => b.textContent)).toEqual(['rivalCard.close', 'Rendirse'])
        expect(buttons[0]).toHaveFocus()
        expect(done).toEqual([])
        fireEvent.click(buttons[1])
        expect(done).toHaveLength(1)
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(card).toHaveFocus()
    })

    it('hands the keyboard over to the question the action opens, and gets the focus back after', () => {
        function Host() {
            const [asking, setAsking] = useState(false)
            return withI18n(<>
                <RivalCard rival={{ kind: 'human', name: 'Ana', action: { label: 'Rendirse', onClick: () => setAsking(true) } }} />
                <ConfirmDialog open={asking} safeDefault title="¿Rendirte?" confirmLabel="Sí" cancelLabel="No" onConfirm={() => {}} onCancel={() => setAsking(false)} />
            </>)
        }
        render(<Host />)
        fireEvent.click(screen.getByTestId('rival-card'))
        fireEvent.click(screen.getByRole('button', { name: 'Rendirse' }))
        expect(screen.getAllByRole('dialog')).toHaveLength(1)
        expect(screen.getByRole('button', { name: 'No' })).toHaveFocus()
        fireEvent.keyDown(document, { key: 'Escape' })
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(screen.getByTestId('rival-card')).toHaveFocus()
    })

    it('gives the focus back to the card even when a click did not focus it (Safari)', () => {
        render(withI18n(<RivalCard rival={bot} />))
        const card = screen.getByTestId('rival-card')
        fireEvent.click(card)
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'rivalCard.close' }))
        fireEvent.click(screen.getByRole('button', { name: 'rivalCard.close' }))
        expect(card).toHaveFocus()
    })

    it('draws a picture avatar as a picture, a broken one as the initial, and a whole emoji', () => {
        const { unmount } = render(withI18n(<RivalCard rival={{ ...bot, avatar: 'https://example.test/bot.png' } as RivalView} />))
        const img = screen.getByTestId('rival-card').querySelector('img')!
        expect(img).toHaveAttribute('src', 'https://example.test/bot.png')
        fireEvent.error(img)
        expect(screen.getByTestId('rival-card').querySelector('img')).toBeNull()
        expect(screen.getByTestId('rival-card')).toHaveTextContent(STARTER_BOT.name[0])
        unmount()
        render(withI18n(<RivalCard rival={{ kind: 'human', name: '🦊 Zorro' }} />))
        expect(screen.getByTestId('rival-card').querySelector('[aria-hidden="true"]')!.textContent).toBe('🦊')
    })

    it('names a blank rival «Rival»', () => {
        render(withI18n(<RivalCard rival={{ kind: 'human', name: '  ' }} />))
        expect(screen.getByTestId('rival-card')).toHaveTextContent('scoreboard.rival')
    })
})

describe('the rival in a match', () => {
    it('shows a card above the panel on a desktop or tablet container, and no «Rival ⓘ»', () => {
        renderMatch()
        const card = screen.getByTestId('rival-card')
        expect(card.compareDocumentPosition(screen.getByTestId('match-panel')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        expect(screen.queryByTestId('rival-info')).toBeNull()
    })

    it('has no card on a phone, in either orientation: «Rival ⓘ» opens the same data and keeps the match as it was', () => {
        for (const [w, h] of [[390, 844], [844, 390]] as const) {
            const { unmount } = renderMatch()
            resize(w, h)
            expect(screen.queryByTestId('rival-card')).toBeNull()
            const info = screen.getByRole('button', { name: 'scoreboard.rival · rivalCard.viewData' })
            expect(info.className).toContain('min-w-[44px]')
            expect(info.className).toMatch(/\bmin-h-11\b/)

            const holder = useGameStore.getState().boardState!.ball.holderId!
            useGameStore.setState({ selectedPieceId: holder })
            const before = useGameStore.getState()
            info.focus()
            fireEvent.click(info)
            expect(screen.getByRole('dialog', { name: STARTER_BOT.name })).toBeInTheDocument()
            fireEvent.keyDown(document, { key: 'Escape' })
            expect(screen.queryByRole('dialog')).toBeNull()
            expect(info).toHaveFocus()
            const after = useGameStore.getState()
            expect(after.selectedPieceId).toBe(before.selectedPieceId)
            expect(after.boardState).toBe(before.boardState)
            unmount()
        }
    })

    it('adds or drops the card on rotation without remounting the panel', () => {
        renderMatch()
        fireEvent.click(screen.getByTestId('match-history-button'))
        expect(screen.getByTestId('match-history-list')).toBeInTheDocument()
        const panel = screen.getByTestId('match-panel')
        resize(390, 844)
        expect(screen.queryByTestId('rival-card')).toBeNull()
        expect(screen.getByTestId('match-panel')).toBe(panel)
        expect(screen.getByTestId('match-history-list')).toBeInTheDocument()
    })

    it('keeps the card in the CrazyGames desktop frame, short as it is', () => {
        renderMatch()
        resize(821, 462)
        expect(screen.getByTestId('game-layout')).toHaveAttribute('data-compact', 'true')
        expect(screen.getByTestId('rival-card')).toBeInTheDocument()
        expect(screen.queryByTestId('rival-info')).toBeNull()
    })

    it('keeps the dialog open when a resize swaps the card for «Rival ⓘ», and gives the focus to the one that remains', () => {
        renderMatch()
        fireEvent.click(screen.getByTestId('rival-card'))
        resize(390, 844)
        expect(screen.getByRole('dialog', { name: STARTER_BOT.name })).toBeInTheDocument()
        fireEvent.keyDown(document, { key: 'Escape' })
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(screen.getByTestId('rival-info')).toHaveFocus()
    })

    it('closes when a goal is scored', () => {
        renderMatch()
        fireEvent.click(screen.getByTestId('rival-card'))
        const board = useGameStore.getState().boardState!
        act(() => useGameStore.setState({ boardState: { ...board, score: { white: 1, black: 0 } } }))
        expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('leaves Escape to the dialog over an open history, wherever the focus is', () => {
        renderMatch()
        fireEvent.click(screen.getByTestId('match-history-button'))
        fireEvent.click(screen.getByTestId('rival-card'))
        // A click on the dialog's text leaves the focus on the page.
        ;(document.activeElement as HTMLElement).blur()
        fireEvent.pointerDown(screen.getByRole('dialog'))
        fireEvent.keyDown(document.body, { key: 'Escape' })
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(screen.getByTestId('match-history-list')).toBeInTheDocument()
    })

    it('lets only the top dialog answer the keyboard', () => {
        const onCancel = vi.fn()
        const { rerender } = render(withI18n(<RivalCard rival={bot} />))
        fireEvent.click(screen.getByTestId('rival-card'))
        rerender(withI18n(<><RivalCard rival={bot} /><ConfirmDialog open title="Fin" confirmLabel="Sí" cancelLabel="No" onConfirm={() => {}} onCancel={onCancel} /></>))
        fireEvent.keyDown(document, { key: 'Escape' })
        expect(onCancel).toHaveBeenCalledTimes(1)
        expect(screen.getByRole('dialog', { name: STARTER_BOT.name })).toBeInTheDocument()
    })

    it('shows neither without a rival', () => {
        renderMatch(null)
        expect(screen.queryByTestId('rival-card')).toBeNull()
        resize(390, 844)
        expect(screen.queryByTestId('rival-info')).toBeNull()
    })
})
