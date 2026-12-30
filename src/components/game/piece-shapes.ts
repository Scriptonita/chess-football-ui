import type { PieceType } from '@scriptonita/chess-football-engine'

/**
 * The outline of each piece's chip, on a 100 × 100 box. A piece is told apart by its shape
 * before its figure is read, and the sides of the shape face the way the piece moves: the
 * rook's square to the ranks and files, the bishop's diamond to the diagonals, the queen's
 * octagon to all eight. The king, who is the goal, is a shield; the knight, who jumps, a circle.
 */
export const CHIP_SHAPE: Record<PieceType, string> = {
    king: 'M50 2C62 9 76 12 91 12 94 50 84 82 50 99 16 82 6 50 9 12 24 12 38 9 50 2z',
    queen: 'M94.35 68.37 68.37 94.35 31.63 94.35 5.65 68.37 5.65 31.63 31.63 5.65 68.37 5.65 94.35 31.63z',
    rook: 'M14.36 8.64h71.28a5.64 5.64 0 0 1 5.64 5.64v71.44a5.64 5.64 0 0 1-5.64 5.64h-71.28a5.64 5.64 0 0 1-5.64-5.64v-71.44a5.64 5.64 0 0 1 5.64-5.64z',
    // Its sides swell, or the figure would have no room.
    bishop: 'M46-1a6 6 0 0 1 8 0Q83 17 101 46a6 6 0 0 1 0 8Q83 83 54 101a6 6 0 0 1-8 0Q17 83-1 54a6 6 0 0 1 0-8Q17 17 46-1z',
    knight: 'M50 3a47 47 0 1 0 .01 0z',
}

/**
 * The figures, solid so they read at 20 px, on a 48 × 48 box. `cut` is a line drawn over the
 * figure in the colour of the chip.
 */
export const FIGURE: Record<PieceType, { d: string, cut?: string }> = {
    king: {
        d: 'M22 2.5h4v4h4v4h-4v4.6c2.4-2.6 6-3.6 9.6-2.8 5 1.1 8 5.2 7 10.2-.8 3.9-3.8 6-5 9.5H10.4c-1.2-3.5-4.2-5.6-5-9.5-1-5 2-9.1 7-10.2 3.6-.8 7.2.2 9.6 2.8v-4.6h-4v-4h4zM10.5 35h27l2.5 8.5H8z',
        cut: 'M24 19v10',
    },
    queen: {
        d: 'M4.5 13.5 12.5 32h23l8-18.5-8.7 7.5L33.5 8.5 28 20 24 6l-4 14-5.5-11.5L13.2 21zM12 35h24l3 8.5H9zM4.5 9a3 3 0 1 0 .01 0zM14.3 4a3 3 0 1 0 .01 0zM24 1.5a3 3 0 1 0 .01 0zM33.7 4a3 3 0 1 0 .01 0zM43.5 9a3 3 0 1 0 .01 0z',
    },
    rook: {
        d: 'M9.5 5h7v4.5h4V5h7v4.5h4V5h7v12.5L34 22v11H14V22l-4.5-4.5zM12 36h24l3 7.5H9z',
        cut: 'M14.5 22.5h19',
    },
    bishop: {
        d: 'M24 1.5a3.6 3.6 0 0 1 2.4 6.3C32.5 12 37 18.5 37 24.5c0 4-1.8 7-4.5 8.5h-17C12.8 31.5 11 28.5 11 24.5c0-6 4.5-12.5 10.6-16.7A3.6 3.6 0 0 1 24 1.5zM12 36h24l3 7.5H9z',
        cut: 'M31 14.5 23 24',
    },
    knight: {
        d: 'M17 2.5l6 4.5c12 .5 19 9.5 19 22.5 0 5.5-.6 9.5-1.6 14H12.5c-.5-9 9.5-11.5 10.3-19.5-2.3 1.8-4.8 2.6-7.6 2.6-1.2 2.4-3.4 4.4-5.9 4.4-3.3 0-5.3-3.3-4.3-6.5 1.9-4.4 5.3-7.5 6.9-12 .8-2.3 2.3-4 4.6-4.9z',
        cut: 'M19 14.5h.01',
    },
}
