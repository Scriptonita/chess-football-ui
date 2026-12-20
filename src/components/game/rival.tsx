import { useId, useState, type ReactNode } from 'react'
import { ChevronRight, Info } from 'lucide-react'
import type { BotPersona } from '@scriptonita/chess-football-engine'
import { useGameT, type GameTranslator } from '../../i18n'
import { useDialogA11y } from '../../lib/use-dialog-a11y'
import { cn } from '../../lib/utils'

export type BotDifficulty = BotPersona['difficulty']

/**
 * Who the player faces, as the rival card and its dialog show it (Story 8.3, AD-4).
 * The package composes the card; each client only fills this in from its own data.
 * A bot comes from the engine's catalog (`botRivalView`); a human carries what the
 * client knows of them. Head-to-head figures arrive with Story 12.5: the field is
 * here so the card can take them, and nothing is shown without them.
 */
export type RivalView =
    | { kind: 'bot', name: string, difficulty: BotDifficulty, description?: string, avatar?: string }
    | { kind: 'human', name: string, avatarUrl?: string | null, headToHead?: { played: number, rivalWins: number } | null }

/** A bot's card straight from its catalog entry; `name` overrides a display name. */
export function botRivalView(bot: Pick<BotPersona, 'name' | 'difficulty' | 'description' | 'avatar'>, name?: string): RivalView {
    return { kind: 'bot', name: name ?? bot.name, difficulty: bot.difficulty, description: bot.description || undefined, avatar: bot.avatar }
}

/** «Bot · Principiante» or «Duelo en línea»: what kind of rival, in a few words. */
function rivalKind(rival: RivalView, t: GameTranslator): string {
    return rival.kind === 'bot'
        ? t('rivalCard.kind.bot', { level: t(`rivalCard.level.${rival.difficulty}`) })
        : t('rivalCard.kind.human')
}

/** A name that is blank shows as «Rival»; any name keeps its own direction. */
function displayName(rival: RivalView, t: GameTranslator): string {
    return rival.name.trim() || t('scoreboard.rival')
}

function RivalAvatar({ rival, className }: { rival: RivalView, className?: string }) {
    const base = cn('shrink-0 rounded-full flex items-center justify-center bg-bg-surface-elevated overflow-hidden', className)
    if (rival.kind === 'human' && rival.avatarUrl) {
        return <img src={rival.avatarUrl} alt="" className={cn(base, 'object-cover')} />
    }
    const glyph = rival.kind === 'bot' && rival.avatar ? rival.avatar : (rival.name.trim()[0] ?? '?').toUpperCase()
    return <span aria-hidden="true" className={cn(base, 'font-inter font-semibold text-fg-primary')}>{glyph}</span>
}

/**
 * The rival's dialog: the card's data in full, for the card and for the scoreboard's
 * «Rival ⓘ». Escape, its button or a press outside close it, and the focus goes back
 * to what opened it. It touches nothing of the match: selection, turn and AP stay.
 */
export function RivalDialog({ rival, open, onClose }: { rival: RivalView, open: boolean, onClose: () => void }) {
    const t = useGameT()
    const panelRef = useDialogA11y({ open, onClose })
    const titleId = `${useId()}-rival`
    if (!open) return null
    const extra = rival.kind === 'bot' ? rival.description : undefined
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div data-testid="rival-dialog-backdrop" className="absolute inset-0 bg-black/60" onClick={onClose} aria-hidden="true" />
            <div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                data-testid="rival-dialog"
                className="relative w-full max-w-sm rounded-xl bg-bg-secondary border border-border-subtle p-5 flex flex-col gap-3 shadow-xl focus:outline-none"
            >
                <div className="flex items-center gap-3 min-w-0">
                    <RivalAvatar rival={rival} className="w-12 h-12 text-2xl" />
                    <div className="flex flex-col min-w-0">
                        <span className="font-mono text-[11px] uppercase tracking-[0.5px] text-fg-muted">{rivalKind(rival, t)}</span>
                        {/* The whole name, wrapped wherever it must: the card truncates it. */}
                        <h2 id={titleId} dir="auto" className="font-inter text-lg font-semibold text-fg-primary [overflow-wrap:anywhere]">
                            {displayName(rival, t)}
                        </h2>
                    </div>
                </div>
                {extra && <p className="font-inter text-sm text-fg-secondary">{extra}</p>}
                <button
                    type="button"
                    onClick={onClose}
                    className="self-end h-11 px-4 rounded-md bg-bg-surface border border-border-subtle font-inter text-sm font-semibold text-fg-primary hover:bg-bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-green"
                >
                    {t('rivalCard.close')}
                </button>
            </div>
        </div>
    )
}

/**
 * The rival card, between the scoreboard and the actions beside the board, or under
 * the board when stacked (RI-36, UX-DR-I4). One fixed height: the name truncates and
 * the dialog it opens shows it whole.
 */
export function RivalCard({ rival, className }: { rival: RivalView, className?: string }) {
    const t = useGameT()
    const [open, setOpen] = useState(false)
    const name = displayName(rival, t)
    const kind = rivalKind(rival, t)
    return (
        <>
            <button
                type="button"
                data-testid="rival-card"
                onClick={() => setOpen(true)}
                aria-haspopup="dialog"
                // «Ver ficha de Canterano. Bot · Principiante»: holds the visible text (WCAG 2.5.3).
                aria-label={`${t('rivalCard.viewCard', { name })}. ${kind}`}
                title={name}
                className={cn(
                    'w-full h-12 min-w-0 flex items-center gap-2.5 px-3 rounded-xl text-left',
                    'bg-bg-surface border border-border-subtle hover:bg-bg-surface-elevated transition-colors motion-reduce:transition-none',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-green',
                    className,
                )}
            >
                <RivalAvatar rival={rival} className="w-8 h-8 text-lg" />
                <span className="flex flex-col min-w-0 flex-1 leading-tight">
                    <bdi className="truncate font-inter text-sm font-semibold text-fg-primary">{name}</bdi>
                    <span className="truncate font-mono text-[11px] text-fg-muted">{kind}</span>
                </span>
                <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-fg-muted" />
            </button>
            <RivalDialog rival={rival} open={open} onClose={() => setOpen(false)} />
        </>
    )
}

/**
 * The scoreboard's «Rival ⓘ» in a compact container, where no card fits: a 44 × 44
 * button that opens the same dialog.
 */
export function RivalInfoButton({ rival, label, className }: { rival: RivalView, label: ReactNode, className?: string }) {
    const t = useGameT()
    const [open, setOpen] = useState(false)
    return (
        <>
            <button
                type="button"
                data-testid="rival-info"
                onClick={() => setOpen(true)}
                aria-haspopup="dialog"
                aria-label={`${t('scoreboard.rival')} · ${t('rivalCard.viewData')}`}
                className={cn(
                    'min-w-11 min-h-11 -my-2 px-1.5 flex items-center justify-end gap-1 rounded-md',
                    'hover:bg-bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-green',
                    className,
                )}
            >
                {label}
                <Info size={14} aria-hidden="true" className="shrink-0 text-fg-muted" />
            </button>
            <RivalDialog rival={rival} open={open} onClose={() => setOpen(false)} />
        </>
    )
}
