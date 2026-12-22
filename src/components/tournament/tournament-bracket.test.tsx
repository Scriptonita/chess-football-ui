import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { CHAMPIONSHIP_ROSTER } from '@scriptonita/chess-football-engine'
import { TournamentBracket } from './tournament-bracket'
import { GAME_I18N_KEYS, GameI18nProvider, type GameTranslator } from '../../i18n'
import { TOURNAMENT_TEAM_IDS } from '../../lib/tournament-teams'
import { TOURNAMENT_ROUNDS, type TournamentParticipant, type TournamentResult, type TournamentRound, type TournamentStatus, type TournamentView } from '../../lib/tournament-view'

const [B1, B2, B3, B4] = CHAMPIONSHIP_ROSTER
const LONG = 'Una delantera con más de veinticuatro letras'

const asked = new Set<string>()
const t: GameTranslator = (key, values) => {
    asked.add(key)
    return values ? `${key}(${Object.values(values).join('|')})` : key
}

const bot = (b: { id: string }): TournamentParticipant => ({ kind: 'bot', botId: b.id })
const team = (i: number): TournamentParticipant => ({ kind: 'team', teamId: TOURNAMENT_TEAM_IDS[i] })
const home: TournamentResult = { winner: 'home', home: 3, away: 1 }

const slots = [
    { kind: 'player' } as const, bot(B1), bot(B2), team(0), bot(B3), team(1), team(2), team(3),
    bot(B4), team(4), team(5), team(6), team(7), team(8), team(9), team(10),
]
/** The app knows every result but the player's from the start. */
function view(currentRound: TournamentRound, status: TournamentStatus = 'active', own: TournamentResult | null = null): TournamentView {
    const at = TOURNAMENT_ROUNDS.indexOf(currentRound)
    return {
        status, currentRound, slots,
        results: Object.fromEntries(TOURNAMENT_ROUNDS.map((r, i) => [
            r, Array.from({ length: 8 >> i }, (_, m) => m > 0 || i < at ? home : i === at ? own : null),
        ])) as unknown as TournamentView['results'],
    }
}

const show = (v: TournamentView, props: Partial<Parameters<typeof TournamentBracket>[0]> = {}) => {
    const ui = (w: TournamentView) => <GameI18nProvider t={t}><TournamentBracket view={w} playerName="Delantera" {...props} /></GameI18nProvider>
    const { rerender } = render(ui(v))
    return (w: TournamentView) => rerender(ui(w))
}
const rounds = () => within(screen.getByRole('group', { name: 'bracket.roundsLabel' })).getAllByRole('button')
const pick = (round: TournamentRound) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^bracket\\.rounds\\.${round}`) }))
const matches = () => screen.getAllByRole('listitem')
const teamKey = (i: number) => `bracket.teams.${TOURNAMENT_TEAM_IDS[i]}`

describe('TournamentBracket', () => {
    it.each(TOURNAMENT_ROUNDS)('opens on the player’s round (%s) and shows no other', (round) => {
        show(view(round))
        expect(matches()).toHaveLength(8 >> TOURNAMENT_ROUNDS.indexOf(round))
        expect(rounds().filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.textContent)).toEqual([`bracket.rounds.${round} bracket.currentRound`])
        expect(screen.getByRole('region', { name: `bracket.rounds.${round}` })).toBeInTheDocument()
    })

    it('shows the round that is picked, one at a time', () => {
        show(view('quarter'))
        expect(rounds()).toHaveLength(4)
        for (const [round, length] of [['round16', 8], ['final', 1], ['quarter', 4]] as const) {
            pick(round)
            expect(matches()).toHaveLength(length)
            expect(screen.getAllByRole('region')).toHaveLength(1)
            expect(screen.getByRole('region', { name: `bracket.rounds.${round}` })).toBeInTheDocument()
            const pressed = rounds().filter(b => b.getAttribute('aria-pressed') === 'true')
            expect(pressed.map(b => b.textContent)).toEqual([expect.stringContaining(`bracket.rounds.${round}`)])
        }
    })

    it('can be reached by keyboard past its buttons', () => {
        show(view('round16'))
        expect(screen.getByRole('region')).toHaveAttribute('tabindex', '0')
    })

    it('tells the player’s match in words, and how it stands', () => {
        show(view('quarter'))
        const [own, ...others] = matches()
        expect(own).toHaveTextContent(`bracket.yourMatchbracket.nextDelantera${B2.avatar}${B2.name}`)
        for (const [i, m] of others.entries()) {
            expect(m).toHaveTextContent(`bracket.match(${i + 2})bracket.toBePlayed`)
            expect(m).not.toHaveTextContent('bracket.yourMatch')
        }
    })

    it('says who went through in a round already played, not only by its colour', () => {
        show(view('quarter'))
        pick('round16')
        const [own, second] = matches()
        expect(own).toHaveTextContent(/^bracket\.yourMatchbracket\.won/)
        expect(within(own).getByText('Delantera').parentElement).toHaveTextContent('bracket.through3')
        expect(within(own).getByText(B1.name).parentElement).not.toHaveTextContent('bracket.through')
        expect(within(second).getByText(B2.name).parentElement).toHaveTextContent('bracket.through3')
        expect(second).not.toHaveTextContent('bracket.toBePlayed')
        expect(within(second).getByText(teamKey(0)).parentElement).toHaveTextContent(/1$/)
    })

    it('hides the results of the round to be played: they would give the next rival away', () => {
        show(view('round16'))
        expect(screen.queryByText('bracket.through')).toBeNull()
        expect(screen.queryByText('3')).toBeNull()
    })

    it('leaves the rounds after the player’s undecided, with the place they would take', () => {
        show(view('round16'))
        pick('quarter')
        expect(screen.getByText('bracket.waiting')).toBeInTheDocument()
        expect(matches().map(m => m.textContent)).toEqual([
            'bracket.yourPlacebracket.undecided', ...[2, 3, 4].map(n => `bracket.match(${n})bracket.undecided`),
        ])
        expect(screen.getByRole('region')).not.toHaveTextContent(B2.name)
    })

    it('tells the match that was lost, and no place in the rounds after it', () => {
        show({ ...view('quarter', 'eliminated', { winner: 'away', home: 1, away: 3 }), eliminationIsFinal: true })
        expect(matches()[0]).toHaveTextContent(/^bracket\.yourMatchbracket\.lost/)
        expect(within(matches()[0]).getByText(B2.name).parentElement).toHaveTextContent('bracket.through3')
        expect(matches()[1]).toHaveTextContent('bracket.through3')
        expect(screen.queryByText('bracket.currentRound')).toBeNull()
        pick('semi')
        expect(screen.queryByText('bracket.yourPlace')).toBeNull()
        // That round is over: nothing is left to wait for.
        expect(screen.queryByText('bracket.waiting')).toBeNull()
    })

    it('to a player who may retry, tells their defeat and nothing else of the round', () => {
        show(view('quarter', 'eliminated', { winner: 'away', home: 1, away: 3 }))
        expect(matches()[0]).toHaveTextContent('bracket.lost')
        for (const m of matches().slice(1)) {
            expect(m).toHaveTextContent('bracket.toBePlayed')
            expect(m).not.toHaveTextContent('bracket.through')
        }
        pick('semi')
        expect(screen.getByText('bracket.waiting')).toBeInTheDocument()
    })

    it('does not call to be played a match of a closed round whose result was lost', () => {
        const v = view('quarter', 'eliminated', { winner: 'away', home: 1, away: 3 })
        show({ ...v, eliminationIsFinal: true, results: { ...v.results, quarter: v.results.quarter.map((r, i) => i === 1 ? null : r) } })
        expect(matches()[1]).not.toHaveTextContent('bracket.toBePlayed')
    })

    it.each([
        ['won', 'round16', view('quarter')],
        ['lost', 'quarter', view('quarter', 'eliminated')],
    ] as const)('a match %s whose save says the opposite marks one winner, and no score', (state, round, v) => {
        show({ ...v, results: { ...v.results, [round]: [{ winner: state === 'won' ? 'away' : 'home', home: 7, away: 8 }, ...v.results[round].slice(1)] } })
        pick(round)
        const own = matches()[0]
        expect(own).toHaveTextContent(`bracket.${state}`)
        expect(own).not.toHaveTextContent(/[78]/)
        expect(within(own).getAllByText('bracket.through')).toHaveLength(1)
        const winner = state === 'won' ? 'Delantera' : B2.name
        expect(within(own).getByText(winner).parentElement).toHaveTextContent('bracket.through')
    })

    it('shows a team the catalog does not have by its id', () => {
        const v = view('round16')
        const stale = { kind: 'team', teamId: 'f99' } as unknown as TournamentParticipant
        show({ ...v, slots: v.slots.map((s, i) => i === 3 ? stale : s) })
        expect(screen.getByText('f99')).toBeInTheDocument()
    })

    it('can be told by eye without the colours: border, tick and current round; and the avatars are not read', () => {
        show(view('quarter'))
        const [own, other] = matches()
        expect(own).toHaveClass('border-accent-green-light')
        expect(other).not.toHaveClass('border-accent-green-light')
        const visible = screen.getAllByText('bracket.currentRound').filter(el => !el.classList.contains('sr-only'))
        expect(visible).toHaveLength(1)
        for (const avatar of [B2.avatar, B3.avatar]) expect(screen.getByText(avatar)).toHaveAttribute('aria-hidden', 'true')
        expect(own.querySelector('.lucide-check')).toBeNull()
        pick('round16')
        for (const m of matches()) expect(m.querySelectorAll('.lucide-check')).toHaveLength(1)
        expect(within(matches()[0]).getByText('Delantera').parentElement!.querySelector('.lucide-check')).not.toBeNull()
    })

    it('a win kept without its score is still a win', () => {
        const v = view('quarter')
        show({ ...v, results: { ...v.results, round16: [{ winner: 'home', home: null, away: null }, ...v.results.round16.slice(1)] } })
        pick('round16')
        expect(matches()[0]).toHaveTextContent('bracket.won')
        expect(matches()[0]).not.toHaveTextContent('null')
    })

    // Being in the round proves it, whatever the save lost.
    it('a round behind the player with no result kept is still won', () => {
        const v = view('quarter')
        show({ ...v, results: { ...v.results, round16: [null, ...v.results.round16.slice(1)] } })
        pick('round16')
        expect(matches()[0]).toHaveTextContent('bracket.won')
        expect(screen.getByText('Delantera').parentElement).toHaveTextContent('bracket.through')
    })

    it('names the bots as the app does, and lets any name keep its direction', () => {
        show(view('round16'), { playerName: LONG, botName: id => `«${id}»` })
        expect(screen.getByText(`«${B1.id}»`)).toHaveAttribute('dir', 'auto')
        expect(screen.getByText(LONG)).toHaveAttribute('dir', 'auto')
    })

    it('follows the player to a new round, until they pick one', () => {
        const update = show(view('round16'))
        update(view('quarter'))
        expect(matches()).toHaveLength(4)
        pick('round16')
        update(view('semi'))
        expect(matches()).toHaveLength(8)
    })

    it('while it is drawn, shows the first round and nothing to press', () => {
        show(view('round16'), { drawing: true })
        expect(matches()).toHaveLength(8)
        expect(screen.queryByRole('button')).toBeNull()
    })

    it('reads no text outside the manifest', () => {
        asked.clear()
        for (const v of [view('quarter'), view('final', 'champion', home), view('round16', 'eliminated', { ...home, winner: 'away' })]) {
            const { unmount } = render(<GameI18nProvider t={t}><TournamentBracket view={v} playerName="Delantera" /></GameI18nProvider>)
            for (const round of TOURNAMENT_ROUNDS) pick(round)
            unmount()
        }
        const manifest = GAME_I18N_KEYS.filter(k => k.startsWith('bracket.'))
        expect([...asked].sort()).toEqual([...manifest].sort())
    })
})
