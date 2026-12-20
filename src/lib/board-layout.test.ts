import { describe, it, expect } from 'vitest'
import {
  boardSize, cellFor, computeGameLayout, COMPACT_BELOW, COMPACT_HYSTERESIS, MIN_CELL, type GameLayoutResult, type LayoutInput,
} from './board-layout'

const plain = { toolbar: false, coordinates: false }
// Heights of the compact scoreboard and the action panel as the apps render them.
const input = (width: number, height: number, over: Partial<LayoutInput> = {}): LayoutInput => ({
  width, height, chrome: plain, scoreboardHeight: 64, panelHeight: { side: 260, top: 180 }, ...over,
})
const play = (sizes: Array<[number, number]>, over: Partial<LayoutInput> = {}) => {
  let prev: GameLayoutResult | null = null
  return sizes.map(([w, h]) => (prev = computeGameLayout(input(w, h, over), prev)))
}

describe('boardSize / cellFor', () => {
  it('adds the frame and the 1 px grid lines to the squares', () => {
    expect(boardSize(40, plain)).toEqual({ width: 9 * 40 + 8 + 8, height: 12 * 40 + 11 + 8 })
  })

  it('adds the toolbar row and the coordinate guides when the board draws them', () => {
    const bare = boardSize(40, plain)
    expect(boardSize(40, { toolbar: true, coordinates: false })).toEqual({ ...bare, height: bare.height + 52 })
    expect(boardSize(40, { toolbar: false, coordinates: true })).toEqual({ width: bare.width + 48, height: bare.height + 36 })
  })

  it('returns the largest whole square that fits, limited by the tighter side', () => {
    const cell = cellFor(400, 600, plain)
    expect(boardSize(cell, plain).width).toBeLessThanOrEqual(400)
    expect(boardSize(cell, plain).height).toBeLessThanOrEqual(600)
    expect(boardSize(cell + 1, plain).width > 400 || boardSize(cell + 1, plain).height > 600).toBe(true)
  })

  it('never returns a negative square', () => {
    expect(cellFor(10, 10, plain)).toBe(0)
  })
})

describe('computeGameLayout — targets of Story 8.1 in the CrazyGames frame', () => {
  it('gives more than 320 px of board at 821 × 462 and more than 355 px at 907 × 510', () => {
    for (const [w, h, min] of [[821, 462, 320], [907, 510, 355]] as const) {
      const layout = computeGameLayout(input(w, h))
      expect(layout.mode).toBe('side')
      expect(boardSize(layout.cell, plain).width).toBeGreaterThan(min)
    }
  })

  it('keeps the side layout on a phone held sideways', () => {
    expect(computeGameLayout(input(844, 390, { panelHeight: { side: 250, top: 180 } })).mode).toBe('side')
  })

  it('stacks scoreboard, board and panel in a portrait container', () => {
    expect(computeGameLayout(input(390, 844)).mode).toBe('top')
    expect(computeGameLayout(input(768, 1024)).mode).toBe('top')
  })

  it('fits the board, the scoreboard and the panel inside the container in both layouts', () => {
    for (const [w, h] of [[821, 462], [907, 510], [1366, 768], [390, 844], [360, 740], [768, 1024]] as const) {
      const l = computeGameLayout(input(w, h))
      const board = boardSize(l.cell, plain)
      if (l.mode === 'side') {
        expect(board.width + 12 + l.columnWidth).toBeLessThanOrEqual(w - 16)
        expect(board.height).toBeLessThanOrEqual(h - 16)
      } else {
        expect(64 + 12 + board.height + 12 + 180).toBeLessThanOrEqual(h - 16)
        expect(Math.max(board.width, l.columnWidth)).toBeLessThanOrEqual(w - 16)
      }
    }
  })

  it('stacks the layout when the side column cannot hold the panel', () => {
    const layout = computeGameLayout(input(900, 700, { panelHeight: { side: 800, top: 120 } }))
    expect(layout).toMatchObject({ mode: 'top', fits: true })
    expect(layout.cell).toBeGreaterThanOrEqual(MIN_CELL)
  })

  it('keeps the bigger board when no layout can hold the panel, and says so', () => {
    // 907 × 510 with a panel too tall for the side column: stacking would leave a
    // board of a few pixels. The board stays beside the panel, which scrolls.
    const layout = computeGameLayout(input(907, 510, { panelHeight: { side: 520, top: 520 } }))
    expect(layout).toMatchObject({ mode: 'side', fits: false })
    expect(boardSize(layout.cell, plain).width).toBeGreaterThan(355)
  })

  it('does not count a stack with squares under the minimum as fitting', () => {
    const layout = computeGameLayout(input(900, 300, { panelHeight: { side: 400, top: 120 } }))
    expect(layout.mode).toBe('side')
    expect(layout.fits).toBe(false)
  })

  it('reports fits for every target container with the apps\' panels', () => {
    for (const [w, h] of [[821, 462], [907, 510], [1366, 768], [390, 844], [768, 1024]] as const) {
      expect(computeGameLayout(input(w, h)).fits).toBe(true)
    }
  })

  it('keeps the stacked column as wide whatever the square size, so the panel cannot feed back into it', () => {
    const short = computeGameLayout(input(700, 900))
    const tall = computeGameLayout(input(700, 1200))
    expect([short.mode, tall.mode]).toEqual(['top', 'top'])
    expect(tall.cell).toBeGreaterThan(short.cell)
    expect(tall.columnWidth).toBe(short.columnWidth)
  })

  it('keeps the current layout near the tie even when neither fits', () => {
    const big = { panelHeight: { side: 2000, top: 300 } }
    let tie: [number, number] | null = null
    for (let w = 100; w <= 700 && !tie; w += 2) {
      for (let h = 100; h <= 700 && !tie; h += 2) {
        const fresh = computeGameLayout(input(w, h, big))
        if (fresh.fits) continue
        const other = fresh.mode === 'side' ? 'top' : 'side'
        const kept = computeGameLayout(input(w, h, big), { ...fresh, mode: other, fits: false })
        if (kept.mode === other && !kept.fits) tie = [w, h]
      }
    }
    expect(tie).not.toBeNull()
  })

  it('leaves a layout that stopped fitting for one that fits, whatever the hysteresis', () => {
    const before = computeGameLayout(input(1000, 900))
    const other = before.mode === 'side' ? 'top' : 'side'
    const tall = other === 'top' ? { side: 2000, top: 120 } : { side: 260, top: 2000 }
    const after = computeGameLayout(input(1000, 900, { panelHeight: tall }), before)
    expect(after).toMatchObject({ mode: other, fits: true })
  })
})

describe('computeGameLayout — no jumps (UX-DR-I2)', () => {
  it('changes the board by at most a pixel per pixel across 719/720/721 and 1023/1024/1025', () => {
    for (const widths of [[719, 720, 721], [1023, 1024, 1025]]) {
      for (const height of [462, 768, 1024]) {
        const layouts = play(widths.map(w => [w, height] as [number, number]))
        expect(new Set(layouts.map(l => l.mode)).size).toBe(1)
        const cells = layouts.map(l => l.cell)
        for (let i = 1; i < cells.length; i++) expect(Math.abs(cells[i]! - cells[i - 1]!)).toBeLessThanOrEqual(1)
      }
    }
  })

  it('does not flip back and forth while a container resizes around the tie', () => {
    // Grow a square-ish container one pixel at a time: the layout may switch once.
    const sizes = Array.from({ length: 200 }, (_, i) => [600 + i, 760] as [number, number])
    const modes = play(sizes).map(l => l.mode)
    const switches = modes.filter((m, i) => i > 0 && m !== modes[i - 1]).length
    expect(switches).toBeLessThanOrEqual(1)
    const back = play([...sizes, ...[...sizes].reverse()]).map(l => l.mode)
    expect(back.filter((m, i) => i > 0 && m !== back[i - 1]).length).toBeLessThanOrEqual(2)
  })

  it('keeps the current layout unless the other one is clearly bigger', () => {
    // Find a container where both layouts fit and give squares within 3 % of each
    // other: whichever layout it is already in, it stays there.
    let tie: [number, number] | null = null
    for (let w = 500; w <= 1000 && !tie; w += 2) {
      for (let h = 500; h <= 1000 && !tie; h += 2) {
        const sideCell = computeGameLayout(input(w, h), { mode: 'side', cell: 0, columnWidth: 0, compact: false, fits: true })
        const topCell = computeGameLayout(input(w, h), { mode: 'top', cell: 0, columnWidth: 0, compact: false, fits: true })
        if (sideCell.mode === 'side' && topCell.mode === 'top' && sideCell.cell !== topCell.cell) tie = [w, h]
      }
    }
    expect(tie).not.toBeNull()
    const [w, h] = tie!
    const fresh = computeGameLayout(input(w, h))
    const other = fresh.mode === 'side' ? 'top' : 'side'
    expect(computeGameLayout(input(w, h), { ...fresh, mode: other }).mode).toBe(other)
  })

  it('switches on rotation, where the other layout is far bigger', () => {
    const [landscape, portrait] = play([[844, 390], [390, 844]], { panelHeight: { side: 250, top: 180 } })
    expect([landscape!.mode, portrait!.mode]).toEqual(['side', 'top'])
  })
})

describe('computeGameLayout — compact rival card (Story 8.3)', () => {
  it('is compact on a phone in either orientation and not on a tablet or the 907 × 510 frame', () => {
    expect(computeGameLayout(input(390, 844)).compact).toBe(true)
    expect(computeGameLayout(input(844, 390)).compact).toBe(true)
    expect(computeGameLayout(input(768, 1024)).compact).toBe(false)
    expect(computeGameLayout(input(907, 510)).compact).toBe(false)
  })

  it('needs to cross the threshold by the hysteresis margin to change', () => {
    const at = (shorter: number, prev: GameLayoutResult) => computeGameLayout(input(1200, shorter), prev).compact
    const notCompact = computeGameLayout(input(1200, 700))
    expect(at(COMPACT_BELOW - 1, notCompact)).toBe(false)
    expect(at(COMPACT_BELOW - COMPACT_HYSTERESIS - 1, notCompact)).toBe(true)
    const compact = { ...notCompact, compact: true }
    expect(at(COMPACT_BELOW + 1, compact)).toBe(true)
    expect(at(COMPACT_BELOW + COMPACT_HYSTERESIS, compact)).toBe(false)
  })
})
