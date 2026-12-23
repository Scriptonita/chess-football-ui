import type { Side } from '@scriptonita/chess-football-engine'
import { useGameStore } from '../../store/use-game-store'
import { cn } from '../../lib/utils'
import { useGameT } from '../../i18n'
import { WHITE_PIECE_STYLE, BLACK_PIECE_STYLE } from './game-piece'
import { useGameLayout } from './game-layout'
import { RivalInfoButton, type RivalView } from './rival'

interface CompactScoreboardProps {
    /** The local player's side; «Tú» is always this side, whatever its colour. */
    userSide: Side
    /** Goals that win the match. */
    goalTarget: number
    /**
     * The score to show instead of the board's, for a client that settles the deciding
     * goal outside the store (the board still shows the goal's source score).
     */
    score?: { white: number, black: number } | null
    /**
     * Who the rival is. Where the layout shows no rival card (a phone, or a column
     * with no room for it), «Rival» becomes «Rival ⓘ», a button that opens the card's
     * dialog (Story 8.3).
     */
    rival?: RivalView | null
    className?: string
}

/**
 * The one identification of the match (UX-DR-I1, RI-33): «Tú» and «Rival» as fixed
 * labels, each with its team's colour, and the score with the goal target centred
 * over the full width. Names, avatars and the turn live elsewhere: the rival card
 * (Story 8.3) and TurnStatus.
 */
export function CompactScoreboard({ userSide, goalTarget, score: scoreOverride, rival: rivalView, className }: CompactScoreboardProps) {
    const t = useGameT()
    // «Rival ⓘ» wherever the layout shows no card; outside a layout, the panel has it.
    const gameLayout = useGameLayout()
    const rivalButton = !!gameLayout && !gameLayout.layout.rivalCard
    const boardScore = useGameStore(s => s.boardState?.score)
    const score = scoreOverride ?? boardScore
    if (!score) return null

    const rivalSide: Side = userSide === 'white' ? 'black' : 'white'
    const you = score[userSide]
    const rival = score[rivalSide]
    const team = (side: Side) => (side === 'white' ? t('teamWhite') : t('teamBlack'))

    return (
        <div
            data-testid="compact-scoreboard"
            // Its gaps are px: with the text enlarged the words need that room.
            className={cn('w-full rounded-xl bg-bg-surface border border-border-subtle px-[16px] py-2', className)}
        >
            {/* Read as one sentence: cell by cell, "0" "–" "1" says nothing about whose
                goal is whose. */}
            <p className="sr-only">
                {t('scoreboard.summary', { you, rival, youTeam: team(userSide), rivalTeam: team(rivalSide), goals: goalTarget })}
            </p>
            {/* The sentence above says it all: each part is hidden, but for the rival
                button, which is a control of its own. */}
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-[12px]">
                <SideLabel label={t('scoreboard.you')} side={userSide} />
                <div className="flex flex-col items-center" aria-hidden="true">
                    <span className="font-anton text-2xl leading-none text-fg-primary tabular-nums whitespace-nowrap">
                        {you}<span className="mx-2 text-fg-muted">–</span>{rival}
                    </span>
                    <span className="font-mono text-[10px] text-fg-muted uppercase tracking-[0.5px] whitespace-nowrap">
                        {t('scoreboard.firstTo', { goals: goalTarget })}
                    </span>
                </div>
                {rivalButton && rivalView
                    ? (
                        <RivalInfoButton
                            rival={rivalView}
                            className="justify-self-end max-w-full"
                            label={<SideLabel label={t('scoreboard.rival')} side={rivalSide} align="end" />}
                        />
                    )
                    : <SideLabel label={t('scoreboard.rival')} side={rivalSide} align="end" />}
            </div>
        </div>
    )
}

function SideLabel({ label, side, align = 'start' }: { label: string, side: Side, align?: 'start' | 'end' }) {
    return (
        <span aria-hidden="true" className={cn('flex items-center gap-1.5 min-w-0 font-inter text-sm font-semibold text-fg-primary', align === 'end' && 'justify-self-end flex-row-reverse')}>
            {/* The team colour: the same chip as the pieces, whose border keeps white
                visible on a light surface and black on a dark one. */}
            <span
                data-testid={`team-${side}`}
                className="w-3 h-3 shrink-0 rounded-full"
                style={{ ...(side === 'white' ? WHITE_PIECE_STYLE : BLACK_PIECE_STYLE), boxShadow: 'none' }}
            />
            <span className="truncate">{label}</span>
        </span>
    )
}
