import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, Info } from 'lucide-react'
import type { BotPersona } from '@scriptonita/chess-football-engine'
import { useGameT, type GameTranslator } from '../../i18n'
import { useDialogA11y } from '../../lib/use-dialog-a11y'
import { cn } from '../../lib/utils'
import { useGameStore } from '../../store/use-game-store'
import { Button } from '../ui/button'
import { useGameLayout } from './game-layout'

export type BotDifficulty = BotPersona['difficulty']

/**
 * Who the player faces, as the rival card and its dialog show it (Story 8.3, AD-4).
 * The package composes the card; each client only fills this in from its own data.
 * A bot comes from the engine's catalog (`botRivalView`); a human carries what the
 * client knows of them.
 *
 * `history` is how it went before between the two, in the client's words: only one client
 * has human rivals, so the texts are not keys every client has to translate. The dialog
 * shows `text`, and the card `short` in place of the kind. Give it a `text` from the start,
 * also while it is being read: its place in the dialog is kept, so what comes late moves
 * nothing under the player's finger.
 *
 * `action` is something to do about a human rival, like resigning: only in the dialog,
 * after its close button and apart from it. Pressing it closes the dialog first, so the
 * host can ask before doing anything.
 */
export type RivalView =
    | { kind: 'bot', name: string, difficulty: BotDifficulty, description?: string, avatar?: string }
    | { kind: 'human', name: string, avatarUrl?: string | null, history?: { short?: string, text: string }, action?: { label: string, onClick: () => void } }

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

// An avatar that is an address is a picture; anything else (an emoji) is a glyph.
const isImage = (avatar: string) => /^(https?:\/\/|\/)/.test(avatar)

function RivalAvatar({ rival, className }: { rival: RivalView, className?: string }) {
    const t = useGameT()
    const [broken, setBroken] = useState<string | null>(null)
    const base = cn('shrink-0 rounded-full flex items-center justify-center bg-bg-surface-elevated overflow-hidden', className)
    const picture = rival.kind === 'human' ? rival.avatarUrl : rival.avatar && isImage(rival.avatar) ? rival.avatar : null
    if (picture && picture !== broken) {
        return <img src={picture} alt="" onError={() => setBroken(picture)} className={cn(base, 'object-cover')} />
    }
    // A whole character: the first code unit of an emoji is half of it.
    const glyph = rival.kind === 'bot' && rival.avatar && !isImage(rival.avatar)
        ? rival.avatar
        : (Array.from(displayName(rival, t))[0] ?? '?').toUpperCase()
    return <span aria-hidden="true" className={cn(base, 'font-inter font-semibold text-fg-primary')}>{glyph}</span>
}

/**
 * Whether the rival's dialog is open. Inside a GameLayout the layout keeps it, so a
 * resize that swaps the card for «Rival ⓘ» leaves it open; alone, each trigger keeps
 * its own.
 */
function useRivalDialogOpen(): [boolean, (open: boolean) => void] {
    const own = useState(false)
    const layout = useGameLayout()
    return layout ? [layout.rivalDialogOpen, layout.setRivalDialogOpen] : own
}

/** Goals scored so far: a new one ends what the dialog was showing. */
const useGoals = () => useGameStore(s => (s.boardState ? s.boardState.score.white + s.boardState.score.black : 0))

/**
 * The rival's dialog: the card's data in full, for the card and for the scoreboard's
 * «Rival ⓘ». Escape, its button or a press outside close it, and the focus goes back
 * to what opened it. It touches nothing of the match: selection, turn and AP stay.
 */
export function RivalDialog({ rival, open, onClose, returnFocus }: {
    rival: RivalView
    open: boolean
    onClose: () => void
    /** What gets the focus back; by default, what had it when the dialog opened. */
    returnFocus?: RefObject<HTMLElement | null>
}) {
    const t = useGameT()
    const panelRef = useDialogA11y({ open, onClose, returnFocus })
    const titleId = `${useId()}-rival`

    // A goal or the end of the match brings its own overlay: the rival's data closes
    // rather than wait hidden under it.
    const goals = useGoals()
    const goalsSeen = useRef(goals)
    useEffect(() => {
        if (goalsSeen.current === goals) return
        goalsSeen.current = goals
        if (open) onClose()
    }, [goals, open, onClose])

    if (!open || typeof document === 'undefined') return null
    const extra = rival.kind === 'bot' ? rival.description : undefined
    const { action, history } = rival.kind === 'human' ? rival : {}
    // On the page itself: inside the panel, an ancestor's transform or overflow would
    // clip a fixed overlay to the panel.
    return createPortal(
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
                {/* Two lines whatever it says. */}
                {history && <p role="status" className="min-h-[2.5rem] font-inter text-sm leading-5 text-fg-secondary">{history.text}</p>}
                <button
                    type="button"
                    onClick={onClose}
                    className="self-end h-11 px-4 rounded-md bg-bg-surface border border-border-subtle font-inter text-sm font-semibold text-fg-primary hover:bg-bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-green"
                >
                    {t('rivalCard.close')}
                </button>
                {action && (
                    <div className="mt-2 pt-4 border-t border-border-subtle">
                        <Button
                            data-testid="rival-action"
                            variant="destructive"
                            className="w-full h-auto py-2 whitespace-normal"
                            onClick={() => { onClose(); action.onClick() }}
                        >
                            {action.label}
                        </Button>
                    </div>
                )}
            </div>
        </div>,
        document.body,
    )
}

/**
 * The rival card, between the scoreboard and the actions beside the board, or under
 * the board when stacked (RI-36, UX-DR-I4). One fixed height: the name truncates and
 * the dialog it opens shows it whole.
 */
export function RivalCard({ rival, className }: { rival: RivalView, className?: string }) {
    const t = useGameT()
    const [open, setOpen] = useRivalDialogOpen()
    const ref = useRef<HTMLButtonElement>(null)
    const name = displayName(rival, t)
    const line = (rival.kind === 'human' && rival.history?.short) || rivalKind(rival, t)
    return (
        <>
            <button
                ref={ref}
                type="button"
                data-testid="rival-card"
                onClick={() => setOpen(true)}
                aria-haspopup="dialog"
                aria-expanded={open}
                // «Canterano · Bot · Principiante · Ver ficha»: starts with the visible text (WCAG 2.5.3).
                aria-label={`${name} · ${line} · ${t('rivalCard.viewCard')}`}
                title={name}
                className={cn(
                    'w-full h-12 min-w-0 overflow-hidden flex items-center gap-2.5 px-3 rounded-xl text-start',
                    'bg-bg-surface border border-border-subtle hover:bg-bg-surface-elevated transition-colors motion-reduce:transition-none',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-green',
                    className,
                )}
            >
                <RivalAvatar rival={rival} className="w-8 h-8 text-lg" />
                <span className="flex flex-col min-w-0 flex-1 leading-tight">
                    <bdi className="truncate font-inter text-sm font-semibold text-fg-primary">{name}</bdi>
                    <span className="truncate font-mono text-[11px] text-fg-muted">{line}</span>
                </span>
                <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-fg-muted" />
            </button>
            <RivalDialog rival={rival} open={open} onClose={() => setOpen(false)} returnFocus={ref} />
        </>
    )
}

/**
 * The scoreboard's «Rival ⓘ» where no card shows (a phone, or a column with no room
 * for it): a 44 × 44 button that opens the same dialog.
 */
export function RivalInfoButton({ rival, label, className }: { rival: RivalView, label: ReactNode, className?: string }) {
    const t = useGameT()
    const [open, setOpen] = useRivalDialogOpen()
    const ref = useRef<HTMLButtonElement>(null)
    return (
        <>
            <button
                ref={ref}
                type="button"
                data-testid="rival-info"
                onClick={() => setOpen(true)}
                aria-haspopup="dialog"
                aria-expanded={open}
                aria-label={`${t('scoreboard.rival')} · ${t('rivalCard.viewData')}`}
                className={cn(
                    'min-w-[44px] min-h-11 -my-2 px-[6px] flex items-center justify-end gap-1 rounded-md',
                    'hover:bg-bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-green',
                    className,
                )}
            >
                {label}
                <Info size={14} aria-hidden="true" className="shrink-0 text-fg-muted" />
            </button>
            <RivalDialog rival={rival} open={open} onClose={() => setOpen(false)} returnFocus={ref} />
        </>
    )
}
