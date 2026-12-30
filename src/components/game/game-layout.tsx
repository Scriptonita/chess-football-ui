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
    /** The panel declares whether it has a rival card to place (Story 8.3). */
    setRivalCard: (present: boolean) => void
    /**
     * The rival's dialog, open or not. Kept here, not in the card or in «Rival ⓘ»: a
     * resize that swaps one for the other leaves it open on the one that remains.
     */
    rivalDialogOpen: boolean
    setRivalDialogOpen: (open: boolean) => void
    /** Whether the player opened the panel a phone folds under the board. */
    panelUnfolded: boolean
    /** Opens or folds it, the board growing or shrinking to its new size as the panel slides. */
    setPanelUnfolded: (unfolded: boolean) => void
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

/** The slots slide and scale for this long when the panel is folded or opened. */
const FOLD_MS = 280
const FOLD_ANIMATION = 'panel-fold'

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * Shows `el`, already in its new place, coming from where it was seen. Only a transform:
 * the layout is decided once, and nothing is measured again on the way.
 */
function slideFrom(el: HTMLElement, from: DOMRect, scaled: boolean) {
    const to = el.getBoundingClientRect()
    if (!to.width || !to.height) return
    const scale = scaled ? `scale(${from.width / to.width}, ${from.height / to.height})` : ''
    el.animate(
        [{ transformOrigin: '0 0', transform: `translate(${scaled ? from.left - to.left : 0}px, ${from.top - to.top}px) ${scale}` }, { transformOrigin: '0 0', transform: 'none' }],
        { id: FOLD_ANIMATION, duration: FOLD_MS, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' },
    )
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
    const boardRef = useRef<HTMLDivElement>(null)
    const panelRef = useRef<HTMLDivElement>(null)

    const [box, setBox] = useState<{ width: number, height: number } | null>(null)
    const [scoreboardHeight, setScoreboardHeight] = useState(DEFAULT_SCOREBOARD_HEIGHT)
    const [panelHeight, setPanelHeight] = useState(DEFAULT_PANEL_HEIGHT)
    const [chrome, setChromeState] = useState<BoardChrome>({ toolbar: false, coordinates: false })
    const setChrome = useCallback((next: BoardChrome) => {
        setChromeState(prev => (prev.toolbar === next.toolbar && prev.coordinates === next.coordinates ? prev : next))
    }, [])

    const [rivalCard, setRivalCard] = useState(false)
    const [rivalDialogOpen, setRivalDialogOpen] = useState(false)
    const [panelUnfolded, setUnfolded] = useState(false)
    // Where each slot was seen when the panel was folded or opened, half-way through a
    // previous slide included, until the new layout is in place.
    const seenAt = useRef<[HTMLElement, DOMRect][] | null>(null)
    const setPanelUnfolded = useCallback((next: boolean) => {
        const slots = [scoreboardRef.current, boardRef.current, panelRef.current].filter(el => el !== null)
        seenAt.current = slots.map(el => [el, el.getBoundingClientRect()])
        setUnfolded(next)
    }, [])

    const previous = useRef<GameLayoutResult | null>(null)
    const layout = useMemo(
        () => box && computeGameLayout({ ...box, chrome, scoreboardHeight, panelHeight, rivalCard }, previous.current),
        [box, chrome, scoreboardHeight, panelHeight, rivalCard],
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
    // The panel without its rival card: whether the card fits is the layout's call, and
    // measuring it in would make the card decide its own room.
    useIsomorphicLayoutEffect(() => observe(panelRef.current, (_, slot) => {
        const card = panelRef.current?.querySelector<HTMLElement>('[data-testid="rival-card"]')
        const height = slot - (card ? card.offsetHeight + LAYOUT_GAP : 0)
        if (height > 0 && mode) setPanelHeight(prev => (prev[mode] === height ? prev : { ...prev, [mode]: height }))
    }), [mode])

    // Folded or opened: its height is read now, not when ResizeObserver tells, so the board
    // has its new size before anything is painted.
    const [foldMeasured, setFoldMeasured] = useState(false)
    useIsomorphicLayoutEffect(() => {
        const height = panelRef.current?.offsetHeight ?? 0
        if (height > 0 && mode === 'top') setPanelHeight(prev => (prev.top === height ? prev : { ...prev, top: height }))
        setFoldMeasured(panelUnfolded)
    }, [panelUnfolded])
    useIsomorphicLayoutEffect(() => {
        const seen = seenAt.current
        if (!seen || foldMeasured !== panelUnfolded) return
        seenAt.current = null
        if (reducedMotion()) return
        for (const [el, from] of seen) {
            if (typeof el.animate !== 'function') return
            for (const a of el.getAnimations()) if (a.id === FOLD_ANIMATION) a.cancel()
            slideFrom(el, from, el === boardRef.current)
        }
    }, [foldMeasured, panelUnfolded])

    const value = useMemo(
        () => layout && { layout, chrome, setChrome, setRivalCard, rivalDialogOpen, setRivalDialogOpen, panelUnfolded, setPanelUnfolded },
        [layout, chrome, setChrome, rivalDialogOpen, panelUnfolded, setPanelUnfolded],
    )
    const size = layout ? boardSize(layout.cell, chrome) : null

    return (
        <div
            ref={rootRef}
            data-testid="game-layout"
            data-layout={layout?.mode ?? 'measuring'}
            data-compact={layout?.compact ? 'true' : undefined}
            data-rival-card={layout?.rivalCard ? 'true' : undefined}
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
                        className={cn('absolute inset-0 grid transition-none', !value.layout.fits && 'overflow-y-auto')}
                        style={gridStyle(value.layout, size.width)}
                    >
                        <div ref={scoreboardRef} className="min-w-0 transition-none" style={{ gridArea: 'score', width: value.layout.columnWidth, justifySelf: 'center' }}>
                            {scoreboard}
                        </div>
                        {/* `isolate`: the board and what the app lays over it (the first
                            match's hint, a toast) share one set of layers, so the choice on a
                            square stays over the hint; and none of it shows over a dialog. */}
                        <div
                            ref={boardRef}
                            data-testid="game-layout-board"
                            className="isolate transition-none"
                            style={{
                                gridArea: 'board', width: size.width, height: size.height, alignSelf: 'center', justifySelf: 'center',
                                marginTop: value.layout.mode === 'top' ? LAYOUT_GAP : 0,
                            }}
                        >
                            {board}
                        </div>
                        <div ref={panelRef} className="min-w-0 transition-none" style={{ gridArea: 'panel', width: value.layout.columnWidth, justifySelf: 'center', marginTop: LAYOUT_GAP }}>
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
