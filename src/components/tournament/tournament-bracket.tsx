import { useId, useState } from 'react'
import { motion } from 'framer-motion'
import { Check, CircleDot, Trophy, User } from 'lucide-react'
import { getBotById } from '@scriptonita/chess-football-engine'
import { useGameT } from '../../i18n'
import { TOURNAMENT_TEAMS, type TournamentTeamId } from '../../lib/tournament-teams'
import {
    TOURNAMENT_ROUNDS, isRoundSettled, tournamentPath, tournamentRound,
    type TournamentMatch, type TournamentParticipant, type TournamentPathStep, type TournamentRound, type TournamentView,
} from '../../lib/tournament-view'
import { cn } from '../../lib/utils'

/** None for a team the catalog does not have: a stale save must not take the bracket down. */
const crestColor = (id: TournamentTeamId): string | undefined => (TOURNAMENT_TEAMS as Partial<Record<string, { color: string }>>)[id]?.color

const CREST = 'w-7 h-7 shrink-0 rounded-full flex items-center justify-center leading-none'

export interface TournamentBracketProps {
    view: TournamentView
    playerName: string
    /** The app's own name for a bot; by default, the engine's. */
    botName?: (botId: string) => string
    /** The draw: the first round comes in match by match, with nothing to press meanwhile. */
    drawing?: boolean
}

/**
 * The bracket of a championship, one round at a time, open on the player's. What it may
 * show is decided by the contract (`tournamentRound`), never by the app.
 */
export function TournamentBracket({ view, playerName, botName, drawing = false }: TournamentBracketProps) {
    const t = useGameT()
    const titleId = `${useId()}-round`
    // Null until the player picks one: meanwhile it follows the round they are in.
    const [picked, setPicked] = useState<TournamentRound | null>(null)
    const round = picked ?? view.currentRound
    const own = tournamentPath(view).find(step => step.round === round)
    const isCurrent = (r: TournamentRound) => view.status === 'active' && r === view.currentRound

    const pick = (r: TournamentRound) => (
        <button
            key={r}
            type="button"
            aria-pressed={r === round}
            onClick={() => setPicked(r)}
            className={cn(
                'min-h-11 px-2 flex items-center justify-center gap-1.5 rounded-md border font-inter text-sm font-semibold transition-colors motion-reduce:transition-none',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-green-light focus-visible:ring-offset-2 focus-visible:ring-offset-bg-primary',
                r === round
                    ? 'bg-accent-green-dark border-accent-green-light text-fg-primary'
                    : 'bg-bg-surface border-border-subtle text-fg-secondary hover:text-fg-primary',
            )}
        >
            {t(`bracket.rounds.${r}`)}
            {isCurrent(r) && (
                <>
                    {' '}
                    <CircleDot size={14} className="shrink-0" aria-hidden="true" />
                    <span className="sr-only">{t('bracket.currentRound')}</span>
                </>
            )}
        </button>
    )

    return (
        <div className="w-full max-w-4xl mx-auto flex flex-col gap-4">
            {/* Two pairs that wrap together: four in a row or two by two, never three and one. */}
            {!drawing && (
                <div role="group" aria-label={t('bracket.roundsLabel')} className="flex flex-wrap gap-2">
                    <div className="flex-[1_1_15rem] grid grid-cols-2 gap-2">{TOURNAMENT_ROUNDS.slice(0, 2).map(pick)}</div>
                    <div className="flex-[1_1_15rem] grid grid-cols-2 gap-2">{TOURNAMENT_ROUNDS.slice(2).map(pick)}</div>
                </div>
            )}

            {/* Focusable: past the buttons there is nothing else for the keyboard to land on,
                and the eight matches of the first round are taller than most screens. */}
            <section
                aria-labelledby={titleId}
                tabIndex={0}
                className="flex flex-col gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-green-light focus-visible:ring-offset-4 focus-visible:ring-offset-bg-primary"
            >
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <p id={titleId} className="flex items-center gap-2 font-anton text-xl uppercase tracking-wide text-fg-primary">
                        {round === 'final' && <Trophy size={20} className="shrink-0 text-move-highlight" aria-hidden="true" />}
                        {t(`bracket.rounds.${round}`)}
                    </p>
                    {!drawing && isCurrent(round) && (
                        <p className="flex items-center gap-1.5 font-inter text-xs text-fg-secondary">
                            <CircleDot size={14} className="shrink-0" aria-hidden="true" />
                            {t('bracket.currentRound')}
                        </p>
                    )}
                </div>
                {own?.state === 'upcoming' && !isRoundSettled(view) && (
                    <p className="font-inter text-sm text-fg-secondary">{t('bracket.waiting')}</p>
                )}
                {/* At most two columns, so each row holds the two matches whose winners meet next. */}
                <ol className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(min(100%,max(16rem,50%_-_0.5rem)),1fr))]">
                    {tournamentRound(view, round).map(match => (
                        <MatchCard
                            key={`${round}-${match.index}`}
                            match={match}
                            own={match.isPlayerMatch ? own : undefined}
                            toBePlayed={round === view.currentRound && !isRoundSettled(view)}
                            drawing={drawing}
                            playerName={playerName}
                            botName={botName}
                        />
                    ))}
                </ol>
            </section>
        </div>
    )
}

const OWN_STATE: Record<TournamentPathStep['state'], { label: string; className: string }> = {
    won: { label: 'bracket.won', className: 'text-accent-green-light' },
    // Not in the danger colour: at this size it is 4.4:1 on the card, under AA.
    lost: { label: 'bracket.lost', className: 'text-fg-primary' },
    current: { label: 'bracket.next', className: 'text-fg-primary' },
    upcoming: { label: 'bracket.undecided', className: 'text-fg-secondary' },
}

function MatchCard({ match, own, toBePlayed, drawing, playerName, botName }: Pick<TournamentBracketProps, 'playerName' | 'botName'> & {
    match: TournamentMatch
    /** The player's step in this round, when this is their match. */
    own?: TournamentPathStep
    toBePlayed: boolean
    drawing: boolean
}) {
    const t = useGameT()
    const { home, away, result } = match
    const undecided = !home && !away
    const state = own ? OWN_STATE[own.state]
        : undecided ? OWN_STATE.upcoming
        : toBePlayed ? { label: 'bracket.toBePlayed', className: 'text-fg-secondary' }
        : null
    // Their own match ended as their place in the bracket says, even if the save lost its result.
    const won = (side: 'home' | 'away') => own?.state === 'won' || own?.state === 'lost'
        ? !!match[side] && (match[side].kind === 'player') === (own.state === 'won')
        : result?.winner === side

    return (
        <motion.li
            initial={drawing ? { opacity: 0, y: 8 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: match.index * 0.08, duration: 0.25 }}
            className={cn(
                'min-w-0 flex flex-col gap-2 rounded-lg border-2 bg-bg-surface p-3',
                own ? 'border-accent-green-light' : 'border-border-subtle',
            )}
        >
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-inter text-xs">
                <span className={cn('flex items-center gap-1.5', own ? 'font-semibold text-fg-primary' : 'text-fg-secondary')}>
                    {own && <User size={14} className="shrink-0" aria-hidden="true" />}
                    {!own ? t('bracket.match', { n: match.index + 1 }) : undecided ? t('bracket.yourPlace') : t('bracket.yourMatch')}
                </span>
                {state && <span className={cn(own && 'font-semibold', state.className)}>{t(state.label)}</span>}
            </div>
            {!undecided && (['home', 'away'] as const).map(side => (
                <Place key={side} who={match[side]} winner={won(side)} score={result?.[side] ?? null} playerName={playerName} botName={botName} />
            ))}
        </motion.li>
    )
}

function Place({ who, winner, score, playerName, botName }: Pick<TournamentBracketProps, 'playerName' | 'botName'> & {
    who: TournamentParticipant | null
    winner: boolean
    score: number | null
}) {
    const t = useGameT()
    const name = !who ? t('bracket.undecided')
        : who.kind === 'player' ? playerName
        : who.kind === 'team' ? (crestColor(who.teamId) ? t(`bracket.teams.${who.teamId}`) : who.teamId)
        : botName?.(who.botId) ?? getBotById(who.botId)?.name ?? who.botId
    return (
        <div className="flex items-center gap-2 min-w-0">
            <Crest who={who} name={name} />
            <span
                dir="auto"
                className={cn('flex-1 min-w-0 font-inter text-sm [overflow-wrap:anywhere]', winner ? 'font-semibold text-fg-primary' : 'text-fg-secondary')}
            >
                {name}
            </span>
            {winner && (
                <>
                    <Check size={16} className="shrink-0 text-accent-green-light" aria-hidden="true" />
                    <span className="sr-only">{t('bracket.through')}</span>
                </>
            )}
            {score !== null && <span className="shrink-0 font-mono text-sm tabular-nums text-fg-primary">{score}</span>}
        </div>
    )
}

function Crest({ who, name }: { who: TournamentParticipant | null; name: string }) {
    if (who?.kind === 'bot') return <span className={cn(CREST, 'text-lg')} aria-hidden="true">{getBotById(who.botId)?.avatar ?? '🤖'}</span>
    if (who?.kind === 'team') {
        const initials = name.split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('')
        return (
            <span
                className={cn(CREST, 'border-2 bg-bg-secondary font-inter text-[10px] font-semibold uppercase text-fg-primary')}
                style={{ borderColor: crestColor(who.teamId) }}
                aria-hidden="true"
            >
                {initials}
            </span>
        )
    }
    return (
        <span className={cn(CREST, 'border border-border-subtle bg-bg-secondary text-fg-secondary')} aria-hidden="true">
            {who ? <User size={16} /> : '?'}
        </span>
    )
}
