import {
    ChessKing,
    ChessQueen,
    ChessRook,
    ChessBishop,
    ChessKnight,
    ShieldQuestion,
    type LucideIcon,
} from 'lucide-react'
import { useGameStore } from '../../store/use-game-store'
import { useShallow } from 'zustand/react/shallow'
import { Football } from './football'
import { cn } from '../../lib/utils'
import { LONG_KEY, squareName, hasPassedThisTurn } from '@scriptonita/chess-football-engine'
import type { BoardState, Piece, PieceType } from '@scriptonita/chess-football-engine'
import { useGameT, type GameTranslator } from '../../i18n'

const PIECE_ICON: Record<PieceType, LucideIcon> = {
    king: ChessKing,
    queen: ChessQueen,
    rook: ChessRook,
    bishop: ChessBishop,
    knight: ChessKnight,
}

interface SelectedPieceDetailProps {
    isMyTurn: boolean
    /** Whether to ask for a piece while none is selected. Not when none can be. */
    hint?: boolean
    className?: string
}

/**
 * The selection and the ball in one message (RI-37, UX-DR-I8): the selected piece and
 * its square, and where the ball is. When the selected piece carries it, one line
 * says so; when another piece does, that piece and its square; with nothing selected,
 * still where the ball is. It also says what the piece has used this turn.
 */
// Both states share one height, whatever the column width, so selecting a piece never
// resizes a panel, and with it the board (Stories 8.1 and 8.2): names truncate, and what
// asks for a piece wraps in the room the disc of a selected one takes.
const DETAIL_HEIGHT = 'h-[74px] overflow-hidden'

/** «Balón: Dama · E6», «Balón suelto · E5», or null when the selected piece has it. */
function ballLine(board: BoardState, selected: Piece | undefined, t: GameTranslator): string | null {
    const holder = board.pieces.find(p => p.id === board.ball.holderId)
    if (holder && holder.id === selected?.id) return null
    if (holder) return t('selectedPiece.ballAt', { piece: t(`pieces.${LONG_KEY[holder.type]}`), square: squareName(holder.pos) })
    if (!board.ball.pos) return null
    return t('selectedPiece.ballLoose', { square: squareName(board.ball.pos) })
}

// The piece (a 40 px disc, its name and square) over the ball line: 40 + 2 + 14 px
// fill the card's 56 px inside its padding and border.
const LINE = 'font-mono text-[11px] leading-tight'
const CARD = 'px-3 py-2 flex flex-col justify-center gap-0.5'

function BallLine({ text, own = false }: { text: string, own?: boolean }) {
    return (
        <span
            data-testid="ball-line"
            className={cn('flex items-center gap-1.5 min-w-0', LINE, own ? 'font-semibold text-pass-highlight' : 'text-fg-secondary')}
        >
            <span className="w-3 h-3 inline-flex shrink-0" aria-hidden="true"><Football /></span>
            <span data-testid="ball-line-text" className="truncate">{text}</span>
        </span>
    )
}

export function SelectedPieceDetail({ isMyTurn, hint = true, className }: SelectedPieceDetailProps) {
    const t = useGameT()
    const { boardState, selectedPieceId } = useGameStore(
        useShallow(s => ({ boardState: s.boardState, selectedPieceId: s.selectedPieceId })),
    )

    if (!boardState) return null

    const piece: Piece | undefined = boardState.pieces.find(p => p.id === selectedPieceId)
    const ball = ballLine(boardState, piece, t)

    if (!piece) {
        return (
            <div
                data-testid="selected-piece-detail"
                className={cn(
                    'rounded-xl bg-bg-surface/40 border border-dashed border-border-subtle',
                    CARD, DETAIL_HEIGHT,
                    className,
                )}
            >
                {hint && (
                    <div className="flex items-center gap-3 min-w-0 min-h-10">
                        <ShieldQuestion size={20} className="text-fg-muted shrink-0" aria-hidden="true" />
                        {/* An instruction is read whole or is no use: the row holds two lines. */}
                        <span data-testid="selected-piece-hint" className={cn(LINE, 'text-fg-muted min-w-0')}>
                            {t('selectedPiece.empty')}
                        </span>
                    </div>
                )}
                {ball && <BallLine text={ball} />}
            </div>
        )
    }

    const Icon = PIECE_ICON[piece.type] ?? ShieldQuestion
    const longName = t(`pieces.${LONG_KEY[piece.type]}`)
    const where = t('selectedPiece.atSquare', { square: squareName(piece.pos) })
    // What the piece has used this turn, in words (never by colour alone), on the
    // square's line.
    const moved = piece.hasMovedThisTurn && isMyTurn
    const passed = hasPassedThisTurn(piece, boardState) && isMyTurn
    const used = moved && passed ? t('selectedPiece.alreadyMovedAndPassed')
        : moved ? t('selectedPiece.alreadyMoved')
            : passed ? t('selectedPiece.alreadyPassed') : null

    return (
        <div
            data-testid="selected-piece-detail"
            className={cn(
                'rounded-xl bg-bg-surface border border-border-subtle',
                CARD, DETAIL_HEIGHT,
                className,
            )}
        >
            {/* Only the selection is announced: the ball line changes with every pass. */}
            <span className="sr-only" role="status" aria-live="polite">
                {[longName, where, used].filter(Boolean).join(' · ')}
            </span>
            <div className="flex items-center gap-3 min-w-0">
                <div
                    aria-hidden="true"
                    className={cn(
                        'w-10 h-10 shrink-0 rounded-full flex items-center justify-center',
                        piece.side === 'white' ? 'bg-white text-black' : 'bg-fg-primary/90 text-bg-primary',
                    )}
                >
                    <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
                </div>
                <div className="flex flex-col min-w-0 flex-1 gap-1">
                    <span className="font-anton text-base text-fg-primary leading-none uppercase tracking-[0.5px] truncate">
                        {longName}
                    </span>
                    {/* The square alone (the announcement says «Casilla C5»): the
                        narrowest column, 240 px, keeps «C5 · ya movió y pasó» whole. */}
                    <span data-testid="selected-piece-square" className={cn(LINE, 'text-fg-muted truncate')}>
                        {squareName(piece.pos)}
                        {used && <span data-testid="selected-piece-used" className="text-fg-secondary">{' · '}{used}</span>}
                    </span>
                </div>
            </div>
            {/* One message: the ball with this piece, or where it is; the card's whole
                width, so a 240 px column never cuts the square off. */}
            {ball
                ? <BallLine text={ball} />
                : <BallLine text={t('selectedPiece.hasBall')} own />}
        </div>
    )
}

interface MatchNoticeCardProps {
    /** «Caballo · C5»: the piece the notice is about and its square. */
    line: string
    /** What happened, and what it changes. */
    text: string
    pieceType: PieceType
    side: 'white' | 'black'
    className?: string
}

/**
 * A match notice in the selection's place (RI-40, UX-DR-I5): what changed the
 * possession or the turn, «Caballo · C5» over «Interceptaste el pase rival. Ahora
 * juegas tú.». The same height as the selection card, so it never moves the panel.
 * Announced by the panel's own live region, once: this card is only what is seen.
 */
export function MatchNoticeCard({ line, text, pieceType, side, className }: MatchNoticeCardProps) {
    const Icon = PIECE_ICON[pieceType] ?? ShieldQuestion
    return (
        <div
            data-testid="match-notice"
            className={cn('rounded-xl bg-bg-surface border border-warning/50', CARD, DETAIL_HEIGHT, className)}
        >
            <div className="flex items-center gap-3 min-w-0">
                <div
                    aria-hidden="true"
                    className={cn(
                        'w-10 h-10 shrink-0 rounded-full flex items-center justify-center',
                        side === 'white' ? 'bg-white text-black' : 'bg-fg-primary/90 text-bg-primary',
                    )}
                >
                    <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
                </div>
                <div className="flex flex-col min-w-0 flex-1 gap-1">
                    <span data-testid="match-notice-line" className="font-anton text-base text-fg-primary leading-none uppercase tracking-[0.5px] truncate">
                        {line}
                    </span>
                    <span data-testid="match-notice-text" className="font-inter text-xs leading-snug text-fg-secondary line-clamp-2">
                        {text}
                    </span>
                </div>
            </div>
        </div>
    )
}
