// The view contract of a championship. Each app keeps its own save (a store, a table) and
// serializes it to this shape; who meets whom, and what the player may already see, is
// worked out here, so no two apps can disagree about it.

import type { TournamentTeamId } from './tournament-teams'

/** The four rounds, in the order they are played. */
export const TOURNAMENT_ROUNDS = ['round16', 'quarter', 'semi', 'final'] as const
export type TournamentRound = (typeof TOURNAMENT_ROUNDS)[number]

export type TournamentStatus = 'active' | 'eliminated' | 'champion'

export type TournamentParticipant =
    | { kind: 'player' }
    /** A bot, by its id in the engine's roster. Older ids are translated by the app. */
    | { kind: 'bot'; botId: string }
    /** A fictional team of the package's catalog. It is never played against. */
    | { kind: 'team'; teamId: TournamentTeamId }

export interface TournamentResult {
    winner: 'home' | 'away'
    /** Null when the save knows who won but not by how much. */
    home: number | null
    away: number | null
}

export interface TournamentView {
    status: TournamentStatus
    /** The round the player is in: the next one to play, or the last one played. */
    currentRound: TournamentRound
    /**
     * Said by the app once an eliminated player cannot play that round again (no retry
     * left, or none offered). Left out, the other results of the round stay hidden: a
     * player who may come back must not know who waits next.
     */
    eliminationIsFinal?: boolean
    /** The sixteen places, top to bottom: 0 meets 1, 2 meets 3… */
    slots: readonly TournamentParticipant[]
    /**
     * 8, 4, 2 and 1 results, in bracket order: the winners of matches 0 and 1 meet in
     * match 0 of the next round. Null while a match has not been played. The app may
     * fill in results the player must not see yet.
     */
    results: Readonly<Record<TournamentRound, readonly (TournamentResult | null)[]>>
}

export interface TournamentMatch {
    round: TournamentRound
    /** Position in its round, from 0. */
    index: number
    /** Null while undecided, or not to be revealed yet. */
    home: TournamentParticipant | null
    away: TournamentParticipant | null
    /** Null while unplayed, or not to be told yet. */
    result: TournamentResult | null
    /** The player's own match, or the place it will have if they get there. */
    isPlayerMatch: boolean
}

export interface TournamentPathStep {
    round: TournamentRound
    state: 'won' | 'lost' | 'current' | 'upcoming'
    /** Null while undecided, or not to be revealed yet. */
    rival: TournamentParticipant | null
    score: { player: number; rival: number } | null
}

const roundIndex = (round: TournamentRound) => TOURNAMENT_ROUNDS.indexOf(round)

/** The player's place in a round, counted as `slots` are: halved with each win. */
const playerPlace = (view: TournamentView, round: number) => view.slots.findIndex(s => s.kind === 'player') >> round

/** Whether the player's round is closed for good: how all of it ended can be told. */
export const isRoundSettled = (view: TournamentView) =>
    view.status === 'champion' || (view.status === 'eliminated' && view.eliminationIsFinal === true)

/**
 * How the player's own match of a round ended. Where they stand is what counts: a result
 * that says otherwise (a save that contradicts itself) is left out, score included.
 */
function ownResult(view: TournamentView, round: number): TournamentResult | null {
    const current = roundIndex(view.currentRound)
    if (round > current || (round === current && view.status === 'active')) return null
    const place = playerPlace(view, round)
    const result = view.results[TOURNAMENT_ROUNDS[round]][place >> 1]
    const won = round < current || view.status === 'champion'
    return result && (result.winner === (place % 2 === 0 ? 'home' : 'away')) === won ? result : null
}

/** Who takes a place in a round, up to the player's: the winner of the match that leads to it. */
function occupant(view: TournamentView, round: number, place: number): TournamentParticipant | null {
    if (round === 0) return view.slots[place] ?? null
    // Being in a round proves the player won the ones before, whatever the save kept of them.
    if (place === playerPlace(view, round)) return { kind: 'player' }
    const result = view.results[TOURNAMENT_ROUNDS[round - 1]][place]
    return result ? occupant(view, round - 1, place * 2 + (result.winner === 'home' ? 0 : 1)) : null
}

/**
 * The matches of a round, as the player may see them, whatever the app already knows. After
 * the round they are in, neither who plays nor how it ended. In that round, who meets whom
 * but only their own result until it is closed: the winner next to them is their next rival.
 */
export function tournamentRound(view: TournamentView, round: TournamentRound): TournamentMatch[] {
    const at = roundIndex(round)
    const current = roundIndex(view.currentRound)
    const revealed = at <= current
    const told = at < current || (at === current && isRoundSettled(view))
    const mine = playerPlace(view, 0) < 0 ? -1 : playerPlace(view, at + 1)
    const own = revealed || view.status === 'active' ? mine : -1
    return Array.from({ length: 8 >> at }, (_, index) => ({
        round,
        index,
        home: revealed ? occupant(view, at, index * 2) : null,
        away: revealed ? occupant(view, at, index * 2 + 1) : null,
        result: index === mine ? ownResult(view, at) : told ? view.results[round][index] ?? null : null,
        isPlayerMatch: index === own,
    }))
}

/** The player's own matches, one per round. Empty when the player is not in the tournament. */
export function tournamentPath(view: TournamentView): TournamentPathStep[] {
    if (playerPlace(view, 0) < 0) return []
    const current = roundIndex(view.currentRound)
    return TOURNAMENT_ROUNDS.map((round, at): TournamentPathStep => {
        if (at > current) return { round, state: 'upcoming', rival: null, score: null }
        const place = playerPlace(view, at)
        const rival = occupant(view, at, place ^ 1)
        if (at === current && view.status === 'active') return { round, state: 'current', rival, score: null }
        const result = ownResult(view, at)
        const [mine, theirs] = place % 2 === 0 ? [result?.home, result?.away] : [result?.away, result?.home]
        return {
            round,
            state: at === current && view.status === 'eliminated' ? 'lost' : 'won',
            rival,
            score: mine == null || theirs == null ? null : { player: mine, rival: theirs },
        }
    })
}

/** The match the player has to play now, or null when there is none left. */
export function nextTournamentMatch(view: TournamentView): Pick<TournamentPathStep, 'round' | 'rival'> | null {
    const step = tournamentPath(view).find(s => s.state === 'current')
    return step ? { round: step.round, rival: step.rival } : null
}
