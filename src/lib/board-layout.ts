// Board layout from the container's real size (UX-DR-I2, Story 8.1). Pure: the
// GameLayout component measures, this decides. No viewport breakpoints, so the board
// grows continuously with its container and only the side/top switch is a step,
// guarded by hysteresis.

export const BOARD_COLS = 9
export const BOARD_ROWS = 12

/** What the board draws around its squares, in CSS px. */
export interface BoardChrome {
    /** Toolbar row above the grid (ball holder, shortcuts). */
    toolbar: boolean
    /** A–I / 1–12 guides around the board. */
    coordinates: boolean
}

// Frame: 4 px border on each side. Grid: 1 px between squares. Toolbar: a 44 px
// button plus 4 px above and below. Coordinates: 20 px columns and 14 px rows, each
// with a 4 px gap. Kept in step with game-board.tsx.
const FRAME = 8
const TOOLBAR_HEIGHT = 52
const COORDS_WIDTH = 48
const COORDS_HEIGHT = 36

/** Outer size of a board whose squares measure `cell` px. */
export function boardSize(cell: number, chrome: BoardChrome) {
    return {
        width: BOARD_COLS * cell + (BOARD_COLS - 1) + FRAME + (chrome.coordinates ? COORDS_WIDTH : 0),
        height: BOARD_ROWS * cell + (BOARD_ROWS - 1) + FRAME + (chrome.toolbar ? TOOLBAR_HEIGHT : 0) + (chrome.coordinates ? COORDS_HEIGHT : 0),
    }
}

/** Largest whole-pixel square that fits a board in `width` × `height`. */
export function cellFor(width: number, height: number, chrome: BoardChrome): number {
    const empty = boardSize(0, chrome)
    const cell = Math.min((width - empty.width) / BOARD_COLS, (height - empty.height) / BOARD_ROWS)
    return Math.max(0, Math.floor(cell))
}

export type LayoutMode = 'side' | 'top'

export interface LayoutInput {
    /** Container content box (the client has already removed safe areas and frames). */
    width: number
    height: number
    chrome: BoardChrome
    /** Measured heights of the slots; the panel is measured per mode (it is narrower on the side). */
    scoreboardHeight: number
    panelHeight: { side: number, top: number }
    /** The panel has a rival card to place (Story 8.3); its height is not in `panelHeight`. */
    rivalCard?: boolean
}

export interface GameLayoutResult {
    mode: LayoutMode
    /** Square size in px; the board is boardSize(cell). */
    cell: number
    /** Width of the scoreboard + panel column (side), or of the scoreboard and panel stacked around the board (top). */
    columnWidth: number
    /** Short container: the panel leaves out the ball holder and the selected piece. */
    compact: boolean
    /**
     * Whether the rival card shows (Story 8.3). Not on a phone-sized container, nor
     * beside the board when the column has no room for it: then the scoreboard's
     * «Rival ⓘ» opens the same data.
     */
    rivalCard: boolean
    /**
     * Whether scoreboard, board and panel all fit. False only when no layout can hold
     * the panel: the board keeps its size and the column (side) or the stack (top)
     * scrolls inside itself. A client whose panel causes this should shorten it.
     */
    fits: boolean
}

export const LAYOUT_PADDING = 8
export const LAYOUT_GAP = 12
/** The other layout must give squares this much bigger before the board switches. */
export const MODE_HYSTERESIS = 1.06
/** Below this shorter side the container is a phone-sized one. */
export const COMPACT_BELOW = 480
export const COMPACT_HYSTERESIS = 16
/** Widest the scoreboard and panel get when stacked under the board. */
export const TOP_COLUMN_MAX = 480
/** A layout whose squares come out smaller than this does not count as fitting. */
export const MIN_CELL = 20

/** The rival card (48 px) and the gap under it. */
export const RIVAL_CARD_SPACE = 60
/**
 * A container this narrow or this short is a phone's, in either orientation: no rival
 * card. The CrazyGames desktop frames (821 × 462, 800 × 450) are short but not this
 * short, and keep the card (as in the mockup).
 */
export const PHONE_MAX_WIDTH = 600
export const PHONE_MAX_HEIGHT = 440

const sideColumnWidth = (width: number) => Math.round(Math.min(320, Math.max(240, width * 0.3)))

function option(mode: LayoutMode, input: LayoutInput, card: boolean) {
    const w = input.width - 2 * LAYOUT_PADDING
    const h = input.height - 2 * LAYOUT_PADDING
    if (mode === 'side') {
        const column = sideColumnWidth(input.width)
        const cell = cellFor(w - column - LAYOUT_GAP, h, input.chrome)
        const fits = cell >= MIN_CELL && input.scoreboardHeight + LAYOUT_GAP + input.panelHeight.side <= h
        return { cell, column, fits }
    }
    // Stacked, the card goes under the board and takes its height from it.
    const boardHeight = h - input.scoreboardHeight - input.panelHeight.top - (card ? RIVAL_CARD_SPACE : 0) - 2 * LAYOUT_GAP
    const cell = cellFor(w, boardHeight, input.chrome)
    // The stack's width does not follow the board: a panel as wide as the board would
    // change its own height with every square size, feeding back into the square size.
    return { cell, column: Math.min(w, TOP_COLUMN_MAX), fits: cell >= MIN_CELL }
}

/**
 * Side (board left, scoreboard over the panel on the right) or top (scoreboard,
 * board, panel stacked). A layout that fits beats one that does not; between two that
 * fit, or two that do not, the bigger board wins, so a panel too tall for the
 * container never shrinks the board to nothing. To leave the current layout the
 * other must beat it by MODE_HYSTERESIS, so a container resizing around the tie does
 * not flip.
 */
export function computeGameLayout(input: LayoutInput, previous?: GameLayoutResult | null): GameLayoutResult {
    const phone = input.width <= PHONE_MAX_WIDTH || input.height <= PHONE_MAX_HEIGHT
    const wantsCard = !!input.rivalCard && !phone
    // Beside the board the card never decides the layout: where the column has no room
    // for it, it gives way to «Rival ⓘ» rather than shrink the board.
    const side = option('side', input, false)
    const top = option('top', input, wantsCard)
    const better: LayoutMode = side.fits !== top.fits
        ? (side.fits ? 'side' : 'top')
        : (side.cell >= top.cell ? 'side' : 'top')

    let mode = better
    if (previous && previous.mode !== better) {
        const current = previous.mode === 'side' ? side : top
        const other = previous.mode === 'side' ? top : side
        // Stay unless the other layout fits where this one does not, or is clearly bigger.
        if ((current.fits || !other.fits) && other.cell < current.cell * MODE_HYSTERESIS) mode = previous.mode
    }
    const chosen = mode === 'side' ? side : top

    const shorter = Math.min(input.width, input.height)
    const compact = previous
        ? (previous.compact ? shorter < COMPACT_BELOW + COMPACT_HYSTERESIS : shorter < COMPACT_BELOW - COMPACT_HYSTERESIS)
        : shorter < COMPACT_BELOW

    const rivalCard = wantsCard && (mode === 'top'
        || input.scoreboardHeight + LAYOUT_GAP + input.panelHeight.side + RIVAL_CARD_SPACE <= input.height - 2 * LAYOUT_PADDING)

    return { mode, cell: chosen.cell, columnWidth: chosen.column, compact, rivalCard, fits: chosen.fits }
}
