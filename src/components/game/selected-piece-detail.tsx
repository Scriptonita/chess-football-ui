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
    className?: string
}

/**
 * The selection and the ball in one message (RI-37, UX-DR-I8): the selected piece and
 * its square, and where the ball is. When the selected piece carries it, one line
 * says so; when another piece does, that piece and its square; with nothing selected,
 * still where the ball is. It also says what the piece has used this turn.
 */
// Both states share one height (the 48 px piece disc plus padding and border), so
// selecting a piece never resizes a panel, and with it the board (Story 8.1).
// One fixed height in both states, whatever the column width: texts truncate rather
// than wrap, so selecting a piece never resizes the panel (Story 8.2).
const DETAIL_HEIGHT = 'h-[74px] overflow-hidden'

/** «Balón: Dama · E6», «Balón suelto · E5», or null when the selected piece has it. */
function ballLine(board: BoardState, selected: Piece | undefined, t: GameTranslator): string | null {
    const holder = board.pieces.find(p => p.id === board.ball.holderId)
    if (holder && holder.id === selected?.id) return null
    if (holder) return t('selectedPiece.ballAt', { piece: t(`pieces.${LONG_KEY[holder.type]}`), square: squareName(holder.pos) })
    return t('selectedPiece.ballLoose', { square: squareName(board.ball.pos) })
}

function BallLine({ text }: { text: string }) {
    return (
        <span data-testid="ball-line" className="flex items-center gap-1.5 min-w-0 font-mono text-[11px] text-fg-secondary">
            <span className="w-3 h-3 inline-flex shrink-0" aria-hidden="true"><Football /></span>
            <span className="truncate">{text}</span>
        </span>
    )
}

export function SelectedPieceDetail({ isMyTurn, className }: SelectedPieceDetailProps) {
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
                    'px-4 py-3 flex items-center gap-3', DETAIL_HEIGHT,
                    className,
                )}
                role="status"
                aria-live="polite"
            >
                <ShieldQuestion size={20} className="text-fg-muted shrink-0" aria-hidden="true" />
                <div className="flex flex-col gap-1 min-w-0">
                    <span className="font-mono text-[11px] text-fg-muted truncate">
                        {t('selectedPiece.empty')}
                    </span>
                    {ball && <BallLine text={ball} />}
                </div>
            </div>
        )
    }

    const Icon = PIECE_ICON[piece.type] ?? ShieldQuestion
    const longName = t(`pieces.${LONG_KEY[piece.type]}`)
    const square = squareName(piece.pos)
    const movedThisTurn = piece.hasMovedThisTurn && isMyTurn
    const passedThisTurn = hasPassedThisTurn(piece, boardState) && isMyTurn

    return (
        <div
            data-testid="selected-piece-detail"
            className={cn(
                'rounded-xl bg-bg-surface border border-border-subtle',
                'px-4 py-3 flex items-center gap-4', DETAIL_HEIGHT,
                className,
            )}
            role="status"
            aria-live="polite"
        >
            <div
                className={cn(
                    'w-12 h-12 shrink-0 rounded-full flex items-center justify-center',
                    piece.side === 'white' ? 'bg-white text-black' : 'bg-fg-primary/90 text-bg-primary',
                )}
            >
                <Icon size={26} strokeWidth={1.75} aria-hidden="true" />
            </div>

            <div className="flex flex-col min-w-0 flex-1 gap-1">
                <span className="font-anton text-base text-fg-primary leading-none uppercase tracking-[0.5px] truncate">
                    {longName}
                </span>
                <span className="font-mono text-[11px] text-fg-muted truncate">
                    {t('selectedPiece.atSquare', { square })}
                </span>
                {/* One message: the ball with this piece, or where it is. */}
                {ball
                    ? <BallLine text={ball} />
                    : (
                        <span data-testid="ball-line" className="flex items-center gap-1.5 min-w-0 font-mono text-[11px] font-semibold text-pass-highlight">
                            <span className="w-3 h-3 inline-flex shrink-0" aria-hidden="true"><Football /></span>
                            <span className="truncate">{t('selectedPiece.hasBall')}</span>
                        </span>
                    )}
            </div>

            {(movedThisTurn || passedThisTurn) && (
                <div className="flex flex-col items-end gap-1 shrink-0">
                    {movedThisTurn && (
                        <span className="font-mono text-[10px] text-fg-muted uppercase tracking-[0.5px] whitespace-nowrap">
                            {t('selectedPiece.alreadyMoved')}
                        </span>
                    )}
                    {passedThisTurn && (
                        <span className="font-mono text-[10px] text-fg-muted uppercase tracking-[0.5px] whitespace-nowrap">
                            {t('selectedPiece.alreadyPassed')}
                        </span>
                    )}
                </div>
            )}
        </div>
    )
}
