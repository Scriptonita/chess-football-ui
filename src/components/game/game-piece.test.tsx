import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import GamePiece, { CHIP, MOVED_GLYPH_COLOR } from './game-piece'
import { CHIP_SHAPE } from './piece-shapes'
import { getInitialBoardState } from '../../store/use-game-store'

// Index 0 of the initial setup is a fixed, non-empty rook slot for either
// side — safe as a generic fixture; the tests below don't depend on piece type.
const piece = getInitialBoardState('white').pieces[0]

describe('GamePiece — prefers-reduced-motion', () => {
  it('disables the looping selection-ring pulse under motion-reduce', () => {
    const { container } = render(
      <GamePiece piece={piece} isSelected hasBall={false} onClick={() => {}} />,
    )
    const ring = container.querySelector('.animate-pulse')
    expect(ring).not.toBeNull()
    expect(ring).toHaveClass('motion-reduce:animate-none')
  })

  it('disables the selection scale transition under motion-reduce', () => {
    const { container } = render(
      <GamePiece piece={piece} isSelected hasBall={false} onClick={() => {}} />,
    )
    const root = container.firstElementChild
    expect(root?.className).toContain('transition-transform')
    expect(root?.className).toContain('motion-reduce:transition-none')
  })

  it('keeps the static outline + scale selection cue so state stays legible without animation', () => {
    // The pulse/scale-transition are decorative; the outline/scale VALUES themselves
    // are static and must survive regardless of motion-reduce (AC-1: no state
    // may be communicated solely by animation).
    const { container } = render(
      <GamePiece piece={piece} isSelected hasBall={false} onClick={() => {}} />,
    )
    const root = container.firstElementChild
    expect(container.querySelector('[data-testid="selected-outline"] > path:not(.animate-pulse)')).toHaveAttribute('stroke', 'var(--accent-green)')
    expect(root?.className).toContain('scale-110')
  })
})

describe('GamePiece — relief above the pitch', () => {
  it('casts a soft ground shadow that is a separate, decorative layer beneath the chip', () => {
    const { container } = render(
      <GamePiece piece={piece} isSelected={false} hasBall={false} onClick={() => {}} />,
    )
    const root = container.firstElementChild as HTMLElement
    const shadow = container.querySelector('[data-testid="piece-shadow"]') as HTMLElement
    const chip = container.querySelector('[data-testid="piece-chip"]') as HTMLElement
    expect(shadow).not.toBeNull()
    expect(chip).not.toBeNull()
    expect(shadow.getAttribute('aria-hidden')).toBe('true')
    // shadow paints before (i.e. under) the chip
    expect(Array.from(root.children).indexOf(shadow)).toBeLessThan(Array.from(root.children).indexOf(chip))
    // both have the piece's shape
    expect(shadow.querySelector('path')).toHaveAttribute('d', CHIP_SHAPE[piece.type])
    expect(chip.querySelector('path')).toHaveAttribute('d', CHIP_SHAPE[piece.type])
  })

  it('lifts the chip and pushes the shadow further away while moving', () => {
    const { container, rerender } = render(
      <GamePiece piece={piece} isSelected={false} hasBall={false} onClick={() => {}} />,
    )
    const root = container.firstElementChild as HTMLElement
    const shadow = container.querySelector('[data-testid="piece-shadow"]') as HTMLElement
    expect(root.className).not.toContain('scale-[1.08]')
    expect(shadow.getAttribute('data-lifted')).toBe('false')

    rerender(<GamePiece piece={piece} isSelected={false} hasBall={false} onClick={() => {}} isMoving />)
    expect(root.className).toContain('scale-[1.08]')
    expect(shadow.getAttribute('data-lifted')).toBe('true')
  })

  it('keeps the shadow transition off under motion-reduce', () => {
    const { container } = render(
      <GamePiece piece={piece} isSelected={false} hasBall={false} onClick={() => {}} />,
    )
    const shadow = container.querySelector('[data-testid="piece-shadow"]') as HTMLElement
    expect(shadow).toHaveClass('motion-reduce:transition-none')
  })
})

// ── "Already moved" ───────────────────────────────────────────────────────────

// WCAG relative luminance / contrast ratio for #rrggbb colours.
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// Every pitch green either app ships (`--field-green-1` / `--field-green-2`).
const PITCH_GREENS = ['#2d5a27', '#356a2d', '#4A9960', '#2E7040']
// The chip face is a gradient; its mid stop is the colour it reads as.
const BLACK_CHIP = CHIP.black.face[1]
const figureColor = (container: HTMLElement) => (container.querySelector('[data-testid="piece-figure"]') as SVGElement).style.color

describe('GamePiece — already moved this turn', () => {
  const blackPiece = { ...getInitialBoardState('white').pieces.find((p) => p.side === 'black')!, hasMovedThisTurn: true }

  it('says it one way: the glyph fades, the chip stays opaque and unfiltered', () => {
    const { container } = render(
      <GamePiece piece={blackPiece} isSelected={false} hasBall={false} onClick={() => {}} />,
    )
    const root = container.firstElementChild as HTMLElement
    expect(root.getAttribute('data-moved')).toBe('true')
    expect(root.className).not.toMatch(/opacity-/)
    expect(root.style.filter).toBe('')
    expect(root.style.opacity).toBe('')
    expect(figureColor(container)).toBe('rgb(189, 189, 195)')
  })

  it('leaves the glyph in the chip colour until the piece has moved', () => {
    const { container } = render(
      <GamePiece piece={{ ...blackPiece, hasMovedThisTurn: false }} isSelected={false} hasBall={false} onClick={() => {}} />,
    )
    expect((container.firstElementChild as HTMLElement).getAttribute('data-moved')).toBe('false')
    expect(figureColor(container)).toBe('rgb(250, 250, 250)')
  })

  it('keeps a moved black piece at 3:1 or better against every pitch green', () => {
    for (const green of PITCH_GREENS) {
      const best = Math.max(contrast(BLACK_CHIP, green), contrast(MOVED_GLYPH_COLOR.black, green))
      expect(best, `moved black piece on ${green}`).toBeGreaterThanOrEqual(3)
    }
  })

  it('keeps the faded glyph readable on its own chip, for both sides', () => {
    expect(contrast(MOVED_GLYPH_COLOR.black, BLACK_CHIP)).toBeGreaterThanOrEqual(3)
    expect(contrast(MOVED_GLYPH_COLOR.white, CHIP.white.face[1])).toBeGreaterThanOrEqual(3)
  })
})

// Selected and carrier, told apart by shape as well as colour (Story 8.4), with
// semantic tokens only (no raw palette colours).
describe('GamePiece — selected and ball carrier', () => {
  it('shows the carrier ring and the selection cues together, each its own', () => {
    const { container } = render(
      <GamePiece piece={piece} isSelected hasBall onClick={() => {}} />,
    )
    expect(container.querySelector('[data-testid="carrier-outline"]')).toHaveAttribute('stroke', 'var(--ball-holder)')
    expect(container.firstElementChild?.className).toContain('scale-110')
    expect(container.querySelector('.animate-pulse')).toHaveAttribute('stroke', 'var(--accent-green-light)')
    expect(container.innerHTML).not.toMatch(/(orange|yellow|sky|red|blue)-\d{3}/)
  })
})

describe('GamePiece — told apart by its shape', () => {
  it('gives each of the five pieces a shape of its own, the same for both sides', () => {
    const { pieces } = getInitialBoardState('white')
    const shapes = new Map<string, Set<string>>()
    for (const p of pieces) {
      const { container, unmount } = render(<GamePiece piece={p} isSelected={false} hasBall={false} onClick={() => {}} />)
      const d = container.querySelector('[data-testid="piece-chip"] clipPath path')!.getAttribute('d')!
      shapes.set(p.type, (shapes.get(p.type) ?? new Set()).add(d))
      unmount()
    }
    expect(shapes.size).toBe(5)
    expect(new Set([...shapes.values()].map(s => [...s].join())).size).toBe(5)
    for (const s of shapes.values()) expect(s.size).toBe(1)
  })

  it('outlines the piece, not a circle round it', () => {
    const { container } = render(<GamePiece piece={piece} isSelected hasBall onClick={() => {}} />)
    for (const path of container.querySelectorAll('[data-testid="selected-outline"] path, [data-testid="carrier-outline"]')) {
      expect(path).toHaveAttribute('d', CHIP_SHAPE[piece.type])
    }
  })
})
