import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { cn } from '../../lib/utils'
import {
    boardSize, computeGameLayout, LAYOUT_GAP, LAYOUT_PADDING,
    type BoardChrome, type GameLayoutResult, type LayoutMode,
} from '../../lib/board-layout'

/**
 * What the layout tells the pieces inside it: the decided layout, and a way for the
 * board to declare what it draws around its squares (toolbar, coordinates) so the
 * layout can size it exactly.
 */
interface GameLayoutContextValue {
    layout: GameLayoutResult
    chrome: BoardChrome
    setChrome: (chrome: BoardChrome) => void
}

const GameLayoutContext = createContext<GameLayoutContextValue | null>(null)

/** The layout around the board, or null outside a GameLayout. */
export function useGameLayout(): GameLayoutContextValue | null {
    return useContext(GameLayoutContext)
}

interface GameLayoutProps {
    /** The compact scoreboard (Tú · score · Rival). */
    scoreboard: ReactNode
    /** The GameBoard. It reads its size from this layout. */
    board: ReactNode
    /** Turn status, actions and history. */
    panel: ReactNode
    /** Notified when the layout changes (side/top, compact). */
    onLayoutChange?: (layout: GameLayoutResult) => void
    className?: string
}

// Until a slot has been measured, these stand in for it. They are the heights of the
// compact scoreboard and of the action panel as both apps render them.
const DEFAULT_SCOREBOARD_HEIGHT = 64
const DEFAULT_PANEL_HEIGHT: Record<LayoutMode, number> = { side: 260, top: 180 }

export const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

// Layout size (offsetWidth/offsetHeight), not getBoundingClientRect: a transform on an
// ancestor (a page transition scaling in) changes the latter without ResizeObserver
// ever firing again, and the board would keep a size measured mid-animation.
function observe(el: HTMLElement | null, onSize: (width: number, height: number) => void) {
    if (!el) return () => {}
    const read = () => onSize(el.offsetWidth, el.offsetHeight)
    read()
    if (typeof ResizeObserver === 'undefined') return () => {}
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
}

/**
 * Lays out the scoreboard, the board and the panel from the container's real size
 * (UX-DR-I2): side by side when that gives the bigger board, stacked otherwise. It
 * measures its own box with ResizeObserver, never the viewport, so it behaves the same
 * in a window, a portal iframe or a rotated phone. The client gives it a box that
 * already excludes safe areas and frames, and a definite height.
 */
export function GameLayout({ scoreboard, board, panel, onLayoutChange, className }: GameLayoutProps) {
    const rootRef = useRef<HTMLDivElement>(null)
    const scoreboardRef = useRef<HTMLDivElement>(null)
    const panelRef = useRef<HTMLDivElement>(null)

    const [box, setBox] = useState<{ width: number, height: number } | null>(null)
    const [scoreboardHeight, setScoreboardHeight] = useState(DEFAULT_SCOREBOARD_HEIGHT)
    const [panelHeight, setPanelHeight] = useState(DEFAULT_PANEL_HEIGHT)
    const [chrome, setChromeState] = useState<BoardChrome>({ toolbar: false, coordinates: false })
    const setChrome = useCallback((next: BoardChrome) => {
        setChromeState(prev => (prev.toolbar === next.toolbar && prev.coordinates === next.coordinates ? prev : next))
    }, [])

    const previous = useRef<GameLayoutResult | null>(null)
    const layout = useMemo(
        () => box && computeGameLayout({ ...box, chrome, scoreboardHeight, panelHeight }, previous.current),
        [box, chrome, scoreboardHeight, panelHeight],
    )
    useEffect(() => {
        if (!layout) return
        const changed = !previous.current || previous.current.mode !== layout.mode || previous.current.compact !== layout.compact
        previous.current = layout
        if (changed) onLayoutChange?.(layout)
    }, [layout, onLayoutChange])

    // A box with no area (a hidden iframe, a parent not laid out yet) decides nothing:
    // it would seed the hysteresis with a layout the player never sees.
    useIsomorphicLayoutEffect(() => observe(rootRef.current, (width, height) => {
        if (width <= 0 || height <= 0) return
        setBox(prev => (prev && prev.width === width && prev.height === height ? prev : { width, height }))
    }), [])

    const mode = layout?.mode
    useIsomorphicLayoutEffect(() => observe(scoreboardRef.current, (_, height) => {
        if (height > 0) setScoreboardHeight(height)
    }), [mode])
    useIsomorphicLayoutEffect(() => observe(panelRef.current, (_, height) => {
        if (height > 0 && mode) setPanelHeight(prev => (prev[mode] === height ? prev : { ...prev, [mode]: height }))
    }), [mode])

    const value = useMemo(() => layout && { layout, chrome, setChrome }, [layout, chrome, setChrome])
    const size = layout ? boardSize(layout.cell, chrome) : null

    return (
        <div
            ref={rootRef}
            data-testid="game-layout"
            data-layout={layout?.mode ?? 'measuring'}
            data-compact={layout?.compact ? 'true' : undefined}
            data-overflow={layout && !layout.fits ? 'true' : undefined}
            className={cn('relative w-full h-full min-h-0 min-w-0 overflow-hidden', className)}
        >
            {value && size && (
                <GameLayoutContext.Provider value={value}>
                    {/* One grid, three slots always in the same order: switching between
                        side and top only moves them between grid areas, so the panel and
                        the scoreboard are never remounted (focus, open sheets and the
                        turn's live region survive a rotation). */}
                    <div
                        data-testid="game-layout-grid"
                        className={cn('absolute inset-0 grid', !value.layout.fits && 'overflow-y-auto')}
                        style={gridStyle(value.layout, size.width)}
                    >
                        <div ref={scoreboardRef} className="min-w-0" style={{ gridArea: 'score', width: value.layout.columnWidth, justifySelf: 'center' }}>
                            {scoreboard}
                        </div>
                        <div
                            style={{
                                gridArea: 'board', width: size.width, height: size.height, alignSelf: 'center', justifySelf: 'center',
                                marginTop: value.layout.mode === 'top' ? LAYOUT_GAP : 0,
                            }}
                        >
                            {board}
                        </div>
                        <div ref={panelRef} className="min-w-0" style={{ gridArea: 'panel', width: value.layout.columnWidth, justifySelf: 'center', marginTop: LAYOUT_GAP }}>
                            {panel}
                        </div>
                    </div>
                </GameLayoutContext.Provider>
            )}
        </div>
    )
}

// Side: the board spans the whole height on the left; scoreboard and panel sit
// together in the middle of the right column, the empty `1fr` rows above and below
// centring them. Top: scoreboard, board and panel stacked and centred the same way.
// When nothing fits the `1fr` rows collapse and the grid scrolls from its top.
function gridStyle(layout: GameLayoutResult, boardWidth: number): CSSProperties {
    const common: CSSProperties = { padding: LAYOUT_PADDING, justifyContent: 'center' }
    if (layout.mode === 'side') {
        return {
            ...common,
            gridTemplateColumns: `${boardWidth}px ${layout.columnWidth}px`,
            gridTemplateRows: '1fr auto auto 1fr',
            gridTemplateAreas: '"board ." "board score" "board panel" "board ."',
            columnGap: LAYOUT_GAP,
        }
    }
    return {
        ...common,
        gridTemplateColumns: `${Math.max(boardWidth, layout.columnWidth)}px`,
        gridTemplateRows: '1fr auto auto auto 1fr',
        gridTemplateAreas: '"." "score" "board" "panel" "."',
    }
}
