import { useId } from 'react'
import type { Piece } from '@scriptonita/chess-football-engine'
import { cn } from '../../lib/utils'
import { CHIP_SHAPE, FIGURE } from './piece-shapes'

interface GamePieceProps {
    piece: Piece
    isSelected: boolean
    hasBall: boolean
    onClick: (e: React.MouseEvent) => void
    /**
     * True while the piece is travelling between squares. The chip lifts
     * slightly and its ground shadow drops away, so the move reads as the
     * piece being picked up and slid across the turf rather than dragged.
     */
    isMoving?: boolean
}

/**
 * "Already moved this turn" is said ONE way: the figure fades to grey, and the
 * chip is left alone. It used to be said three times at once — desaturate +
 * darken the whole piece, then 70 % opacity on top — and the opacity was the
 * problem: a translucent black chip takes on the green beneath it and all but
 * vanishes into the pitch. An opaque chip keeps the exact silhouette contrast of
 * a piece that has not moved; only its figure is muted.
 *
 * The black-side grey is as dark as it can go while the piece (chip or glyph,
 * whichever stands out more) stays at 3:1 or better on every pitch green either
 * app ships — see the contrast test.
 */
export const MOVED_GLYPH_COLOR: Record<Piece['side'], string> = {
    white: '#8b8b94',
    black: '#bdbdc3',
}

/** Light from the top left: the face, and the bevel round its edge, bright there and dark opposite. */
export const CHIP: Record<Piece['side'], { face: [string, string, string], bevel: [string, string, string], edge: number, figure: string }> = {
    white: { face: ['#ffffff', '#f4f4f5', '#d0d0d7'], bevel: ['#ffffff', '#d9d9e0', '#85858f'], edge: 0.35, figure: '#09090b' },
    black: { face: ['#4a4a53', '#1c1c1f', '#08080a'], bevel: ['#a2a2ae', '#3c3c44', '#000000'], edge: 0.8, figure: '#fafafa' },
}

interface PieceChipProps {
    type: Piece['type']
    side: Piece['side']
    /** Already moved this turn: only the figure fades. */
    moved?: boolean
    isSelected?: boolean
    hasBall?: boolean
}

/** A piece's chip, its shape and its figure: fills its box, which must be square and positioned. */
export function PieceChip({ type, side, moved = false, isSelected = false, hasBall = false }: PieceChipProps) {
    const id = useId()
    const shape = CHIP_SHAPE[type]
    const figure = FIGURE[type]
    const { face, bevel, edge, figure: ink } = CHIP[side]
    const outline = { d: shape, fill: 'none', strokeLinejoin: 'round' as const }
    return (
        <svg data-testid="piece-chip" data-shape={type} viewBox="0 0 100 100" className="absolute inset-0 w-full h-full overflow-visible" aria-hidden="true">
            <defs>
                <clipPath id={`${id}clip`}><path d={shape} /></clipPath>
                {([['face', face], ['bevel', bevel]] as const).map(([name, stops]) => (
                    <linearGradient key={name} id={id + name} x1="0.1" y1="0" x2="0.9" y2="1">
                        {stops.map((color, i) => <stop key={i} offset={i / 2} stopColor={color} />)}
                    </linearGradient>
                ))}
            </defs>

            {/* Round the shape, so it is still told by it: the selection outside, the ball inside. */}
            {isSelected && (
                <g data-testid="selected-outline" strokeWidth="26">
                    <path {...outline} stroke="var(--accent-green)" />
                    <path {...outline} stroke="var(--accent-green-light)" className="animate-pulse motion-reduce:animate-none" />
                </g>
            )}
            {hasBall && <path data-testid="carrier-outline" {...outline} stroke="var(--ball-holder)" strokeWidth="14" />}

            <path d={shape} fill={`url(#${id}face)`} stroke="#000" strokeOpacity={edge} strokeWidth="2" strokeLinejoin="round" />
            <path {...outline} clipPath={`url(#${id}clip)`} stroke={`url(#${id}bevel)`} strokeWidth="13" />

            <g data-testid="piece-figure" transform={type === 'bishop' ? FIGURE_AT.bishop : FIGURE_AT.other} style={{ color: moved ? MOVED_GLYPH_COLOR[side] : ink }}>
                <path d={figure.d} fill="currentColor" />
                {figure.cut && <path d={figure.cut} fill="none" stroke={face[1]} strokeWidth="3.4" strokeLinecap="round" />}
            </g>
        </svg>
    )
}

// The figure's 48 units over the chip's 100, centred.
const centred = (scale: number) => `translate(${50 - 24 * scale} ${50 - 24 * scale}) scale(${scale})`
const FIGURE_AT = { bishop: centred(1.26), other: centred(1.37) }

// A side's colour on its own, with no piece: the dots of the scoreboard.
export const WHITE_PIECE_STYLE: React.CSSProperties = {
    background: 'radial-gradient(circle at 30% 25%, #ffffff 0%, #f4f4f5 55%, #d4d4d8 100%)',
    boxShadow: [
        'inset 0 1.5px 1px rgba(255,255,255,0.95)',
        'inset 0 -2px 3px rgba(0,0,0,0.18)',
        '0 4px 6px rgba(0,0,0,0.45)',
        '0 1px 2px rgba(0,0,0,0.35)',
    ].join(', '),
    border: '1px solid rgba(0,0,0,0.18)',
    color: '#09090b',
}

export const BLACK_PIECE_STYLE: React.CSSProperties = {
    background: 'radial-gradient(circle at 30% 25%, #52525b 0%, #1c1c1f 55%, #050507 100%)',
    boxShadow: [
        'inset 0 1.5px 1px rgba(255,255,255,0.22)',
        'inset 0 -2px 3px rgba(0,0,0,0.6)',
        '0 4px 6px rgba(0,0,0,0.55)',
        '0 1px 2px rgba(0,0,0,0.4)',
    ].join(', '),
    border: '1px solid rgba(0,0,0,0.55)',
    color: '#fafafa',
}

export default function GamePiece({ piece, isSelected, hasBall, onClick, isMoving = false }: GamePieceProps) {
    return (
        <div
            onClick={onClick}
            data-moved={piece.hasMovedThisTurn ? 'true' : 'false'}
            className={cn(
                "relative w-[92%] h-[92%] cursor-pointer z-10 transition-transform duration-200 ease-out motion-reduce:transition-none",
                isSelected && "scale-110 z-30",
                isMoving && "scale-[1.08] z-40",
            )}
        >
            {/* Ground shadow — light comes from the top-left, so it falls to the
                bottom-right. While moving the chip is "lifted": the shadow drops
                further away, spreads and fades, then snaps back on landing. */}
            <svg
                viewBox="0 0 100 100"
                aria-hidden="true"
                data-testid="piece-shadow"
                data-lifted={isMoving ? 'true' : 'false'}
                className={cn(
                    "absolute inset-0 w-full h-full overflow-visible pointer-events-none transition-all duration-200 ease-out motion-reduce:transition-none",
                    isMoving
                        ? "translate-x-[9%] translate-y-[24%] scale-[1.04] opacity-35 blur-[5px]"
                        : "translate-x-[4%] translate-y-[9%] opacity-50 blur-[2px]",
                )}
            >
                <path d={CHIP_SHAPE[piece.type]} />
            </svg>
            <PieceChip type={piece.type} side={piece.side} moved={piece.hasMovedThisTurn} isSelected={isSelected} hasBall={hasBall} />
        </div>
    )
}
