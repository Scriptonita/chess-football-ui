import { describe, expect, it } from 'vitest'
import type { TournamentTeamId } from './tournament-teams'
import {
    TOURNAMENT_ROUNDS, nextTournamentMatch, tournamentPath, tournamentRound,
    type TournamentParticipant, type TournamentResult, type TournamentRound, type TournamentStatus, type TournamentView,
} from './tournament-view'

const player: TournamentParticipant = { kind: 'player' }
const bot = (botId: string): TournamentParticipant => ({ kind: 'bot', botId })
const team = (teamId: TournamentTeamId): TournamentParticipant => ({ kind: 'team', teamId })
const home = (h = 3, a = 1): TournamentResult => ({ home: h, away: a, winner: 'home' })
const away = (h = 1, a = 3): TournamentResult => ({ home: h, away: a, winner: 'away' })

// The player's rivals, round by round: bot-1, bot-2, bot-3 and bot-4. The app knows every
// result but the player's from the start.
const slots = [
    player, bot('bot-1'), bot('bot-2'), team('f1'), team('f2'), bot('bot-3'), team('f3'), team('f4'),
    bot('bot-4'), team('f5'), team('f6'), team('f7'), team('f8'), team('f9'), team('f10'), team('f11'),
]
function view(currentRound: TournamentRound, status: TournamentStatus = 'active', own: Partial<Record<TournamentRound, TournamentResult>> = {}): TournamentView {
    const past = TOURNAMENT_ROUNDS.slice(0, TOURNAMENT_ROUNDS.indexOf(currentRound))
    const mine = (r: TournamentRound) => own[r] ?? (past.includes(r) ? home() : null)
    return {
        status, currentRound, slots,
        results: {
            round16: [mine('round16'), home(), away(), home(), home(), home(), home(), home()],
            quarter: [mine('quarter'), home(), home(), home()],
            semi: [mine('semi'), home()],
            final: [mine('final')],
        },
    }
}

describe('nextTournamentMatch', () => {
    it.each([['round16', 'bot-1'], ['quarter', 'bot-2'], ['semi', 'bot-3'], ['final', 'bot-4']] as const)(
        'in the %s the rival is the one who won the neighbouring matches', (round, botId) => {
            expect(nextTournamentMatch(view(round))).toEqual({ round, rival: bot(botId) })
        })

    it('follows the results, not a fixed list: another winner is another rival', () => {
        const v = view('quarter')
        const upset = { ...v, results: { ...v.results, round16: v.results.round16.map((r, i) => i === 1 ? away() : r) } }
        expect(nextTournamentMatch(upset)?.rival).toEqual(team('f1'))
    })

    it('finds the player in any slot', () => {
        const v = view('quarter')
        // The player swaps halves with bot-4, as the away side of match 5 (slot 9).
        const moved = slots.map((s, i) => i === 0 ? bot('x') : i === 9 ? player : s)
        const results = { ...v.results, round16: v.results.round16.map((r, i) => i === 4 ? away(2, 3) : r) }
        const w = { ...v, slots: moved, results }
        expect(nextTournamentMatch(w)?.rival).toEqual(team('f6'))
        expect(tournamentPath(w)[0]).toEqual({ round: 'round16', state: 'won', rival: bot('bot-4'), score: { player: 3, rival: 2 } })
    })

    it.each(['eliminated', 'champion'] as const)('there is none once the player is %s', (status) => {
        expect(nextTournamentMatch(view('final', status))).toBeNull()
    })

    it('has no rival while the match that decides it is unresolved', () => {
        const v = view('quarter')
        const open = { ...v, results: { ...v.results, round16: v.results.round16.map((r, i) => i === 1 ? null : r) } }
        expect(nextTournamentMatch(open)).toEqual({ round: 'quarter', rival: null })
    })
})

describe('tournamentPath', () => {
    it('keeps the earlier results and reveals no rival beyond the current round', () => {
        expect(tournamentPath(view('semi', 'active', { quarter: home(3, 2) }))).toEqual([
            { round: 'round16', state: 'won', rival: bot('bot-1'), score: { player: 3, rival: 1 } },
            { round: 'quarter', state: 'won', rival: bot('bot-2'), score: { player: 3, rival: 2 } },
            { round: 'semi', state: 'current', rival: bot('bot-3'), score: null },
            { round: 'final', state: 'upcoming', rival: null, score: null },
        ])
    })

    it('ends in the round that was lost', () => {
        const path = tournamentPath(view('quarter', 'eliminated', { quarter: away(0, 3) }))
        expect(path.map(s => s.state)).toEqual(['won', 'lost', 'upcoming', 'upcoming'])
        expect(path[1].score).toEqual({ player: 0, rival: 3 })
    })

    it('is won four times by the champion', () => {
        expect(tournamentPath(view('final', 'champion', { final: home(3, 2) })).map(s => s.state)).toEqual(['won', 'won', 'won', 'won'])
    })

    // Saves older than the score field know who won, not by how much.
    it('a round won with no score stays won', () => {
        const path = tournamentPath(view('quarter', 'active', { round16: { home: null, away: null, winner: 'home' } }))
        expect(path[0]).toEqual({ round: 'round16', state: 'won', rival: bot('bot-1'), score: null })
    })

    // Being in a round is proof enough of having won the ones before.
    it('a missing earlier result does not lose the player', () => {
        const v = view('semi')
        const gap = { ...v, results: { ...v.results, round16: [null, ...v.results.round16.slice(1)], quarter: [null, ...v.results.quarter.slice(1)] } }
        expect(tournamentPath(gap).map(s => s.state)).toEqual(['won', 'won', 'current', 'upcoming'])
        expect(nextTournamentMatch(gap)?.rival).toEqual(bot('bot-3'))
        expect(tournamentRound(gap, 'semi')[0].home).toEqual(player)
    })

    it('is empty in a tournament without the player', () => {
        expect(tournamentPath({ ...view('round16'), slots: slots.map((s, i) => i === 0 ? bot('x') : s) })).toEqual([])
    })
})

describe('a save that contradicts itself', () => {
    it.each([
        ['a round behind the player kept as lost', view('quarter', 'active', { round16: away() }), 'round16', 'won'],
        ['a round that knocked them out kept as won', view('quarter', 'eliminated', { quarter: home() }), 'quarter', 'lost'],
        ['a final that crowned them kept as lost', view('final', 'champion', { final: away() }), 'final', 'won'],
    ] as const)('%s: their place counts, and that result is left out', (_name, v, round, state) => {
        expect(tournamentPath(v).find(s => s.round === round)).toMatchObject({ state, score: null })
        expect(tournamentRound(v, round)[0].result).toBeNull()
    })
})

describe('tournamentRound', () => {
    // What is left of a lost match they are playing again.
    it('leaves out a result of the match still to play', () => {
        const v = view('quarter', 'active', { quarter: away() })
        expect(tournamentRound(v, 'quarter')[0].result).toBeNull()
        expect(tournamentPath(v)[1].score).toBeNull()
    })

    // They may retry the round: who won next to them would be who waits after it.
    it('keeps the other results of the round hidden from an eliminated player, until the app says it is final', () => {
        const v = view('quarter', 'eliminated', { quarter: away() })
        for (const unsaid of [v, { ...v, eliminationIsFinal: false }]) {
            expect(tournamentRound(unsaid, 'quarter').map(m => m.result)).toEqual([away(), null, null, null])
        }
        expect(tournamentRound({ ...v, eliminationIsFinal: true }, 'quarter').map(m => m.result)).toEqual(v.results.quarter)
        // It says nothing of a round still to be played.
        expect(tournamentRound({ ...view('quarter'), eliminationIsFinal: true }, 'quarter').every(m => m.result === null)).toBe(true)
    })

    it('has 8, 4, 2 and 1 matches, in bracket order, one of them the player’s', () => {
        const v = view('final')
        expect(TOURNAMENT_ROUNDS.map(r => tournamentRound(v, r).length)).toEqual([8, 4, 2, 1])
        for (const r of TOURNAMENT_ROUNDS) {
            expect(tournamentRound(v, r).map(m => m.isPlayerMatch)).toEqual(tournamentRound(v, r).map((_, i) => i === 0))
        }
        expect(tournamentRound(v, 'quarter')[1]).toEqual({ round: 'quarter', index: 1, home: bot('bot-3'), away: team('f3'), result: home(), isPlayerMatch: false })
    })

    // Who won the match next to the player's is who waits in the next round.
    it.each(TOURNAMENT_ROUNDS)('in the %s, still to be played, shows who meets whom and no result that gives the next rival away', (round) => {
        const now = tournamentRound(view(round), round)
        expect(now.every(m => m.home && m.away)).toBe(true)
        expect(now.map(m => m.result)).toEqual(now.map(() => null))
    })

    it('tells how the round ended once the player has played it, won or lost', () => {
        const v = view('quarter')
        expect(tournamentRound(v, 'round16').map(m => m.result)).toEqual(v.results.round16)
        const lost = { ...view('quarter', 'eliminated', { quarter: away() }), eliminationIsFinal: true }
        expect(tournamentRound(lost, 'quarter').map(m => m.result)).toEqual(lost.results.quarter)
        const won = view('final', 'champion', { final: home(3, 2) })
        expect(tournamentRound(won, 'final')[0].result).toEqual(home(3, 2))
    })

    it('hides who plays, and how it ended, in every round after the player’s', () => {
        const v = view('quarter')
        expect(tournamentRound(v, 'quarter').every(m => m.home && m.away)).toBe(true)
        for (const r of ['semi', 'final'] as const) {
            for (const m of tournamentRound(v, r)) expect([m.home, m.away, m.result]).toEqual([null, null, null])
        }
    })

    it('after an elimination the later rounds have no match of the player’s', () => {
        const v = view('quarter', 'eliminated', { quarter: away() })
        expect(tournamentRound(v, 'quarter')[0].isPlayerMatch).toBe(true)
        expect(tournamentRound(v, 'semi').some(m => m.isPlayerMatch)).toBe(false)
        expect(tournamentRound(view('quarter'), 'semi')[0].isPlayerMatch).toBe(true)
    })
})
