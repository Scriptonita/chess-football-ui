import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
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

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

function observe(el: Element | null, onSize: (width: number, height: number) => void) {
    if (!el) return () => {}
    const read = () => {
        const r = el.getBoundingClientRect()
        onSize(r.width, r.height)
    }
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

    useIsomorphicLayoutEffect(() => observe(rootRef.current, (width, height) => {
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
                    <div
                        className={cn(
                            'absolute inset-0 flex items-center justify-center',
                            value.layout.mode === 'top' && 'flex-col',
                            // Last resort, see GameLayoutResult.fits: the stack scrolls
                            // from its top instead of losing both ends to the centring.
                            value.layout.mode === 'top' && !value.layout.fits && 'justify-start overflow-y-auto',
                        )}
                        style={{ padding: LAYOUT_PADDING, gap: LAYOUT_GAP }}
                    >
                        {value.layout.mode === 'top' && (
                            <div ref={scoreboardRef} className="shrink-0" style={{ width: value.layout.columnWidth }}>{scoreboard}</div>
                        )}
                        <div className="shrink-0" style={{ width: size.width, height: size.height }}>{board}</div>
                        {value.layout.mode === 'side' ? (
                            <div
                                className={cn('shrink-0 flex flex-col', !value.layout.fits && 'max-h-full overflow-y-auto')}
                                style={{ width: value.layout.columnWidth, gap: LAYOUT_GAP }}
                            >
                                <div ref={scoreboardRef} className="shrink-0">{scoreboard}</div>
                                <div ref={panelRef} className="shrink-0">{panel}</div>
                            </div>
                        ) : (
                            <div ref={panelRef} className="shrink-0" style={{ width: value.layout.columnWidth }}>{panel}</div>
                        )}
                    </div>
                </GameLayoutContext.Provider>
            )}
        </div>
    )
}
